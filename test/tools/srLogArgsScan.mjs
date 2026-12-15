//srLogArgsScan.mjs — 以 AST 掃描 server/ 內寫入 srLog(server log)之呼叫, 找出引數內未經處置之資料值(unit-srLogArgsGuard 用; dspec〈診斷輸出與遮罩〉D6, R-LOG-03)
//
// 站點: `srLog.<level>(...)`(含 `srLog[level](...)`)與 procProtect 之 `logError(...)`(其內轉 srLog.error)
// 違規(引數子樹內, 且不在處置函數之呼叫之內; 條件運算式之條件不算):
//   - getErrorMessage(...) 之呼叫: 錯誤原文(後端或資料庫之錯誤, 含欄位值)
//   - 讀取 `.message`: 同上
//   - 識別字 `email`、`name`、`password`、`token` 與 `.email`、`.name`、`.password`、`.token`(個資、密碼與權杖之原值; 物件字面值之鍵名不算, 只算值)
//   - 識別字 `err` / `error` / `e` 與 `err…` 開頭者(原始錯誤變數)
// 處置函數分兩類:
//   - 摘要類(SUMMARY_CALLS: 輸出不含引數之內容, 只有形狀、摘要、遮罩或名單內之 key): 其呼叫之引數不再檢查
//   - 清理類(SANITIZE_CALLS: 輸出含引數之內容, 只是單行化、限長、遮憑證樣式): 其呼叫之引數仍須檢查(`logText(err.message)` 仍違規; 外審 sol#10)
// 解析器: 專案直接相依之 eslint(Linter, 其 SourceCode.ast 與 visitorKeys), 不引用間接帶入之解析器(skill role-coder-for-test §11)
// 已知盲點(寫於此, 自測案見 unit-srLogArgsGuard): 只認名稱, 不追蹤變數來源(先存入他名之變數再放入引數者掃不到, 如 `let x = err.message; srLog.info({ x })` 之 `.message` 在站點之外; 以 `...spread` 展開之物件, 見 siteKeys 之 spread 旗標);
//   別名 srLog(如 `let l = srLog; l.info(...)`)不算站點——站點全集另由「srLog 之識別字出現處」之盤點核對(見測試); 以參數或物件屬性轉交之 srLog(`f(srLog)`、`{ srLog }`, 如 procProtect 之 logError、procStaInfor 之 staLogs 呼叫)於接收端以 `srLog.info(...)` 呼叫者才被掃到;
//   資料列主鍵(`.id`)不以名稱判定(`userId: t.id` 等為合法之使用者主鍵), 改以 siteKeys 列出各站點之鍵名, 由測試禁止 `id`、`email`、`password`、`phone`、`mobile` 等鍵名並釘住敏感事件之鍵集合。

import fs from 'fs'
import path from 'path'
import { Linter } from 'eslint'


export const LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'log']
export const SUMMARY_CALLS = ['getDiagBriefErr', 'getDiagShape', 'maskDiagToken', 'maskKv', 'logResKey', 'logMsgKey', 'logKey']
export const SANITIZE_CALLS = ['logText', 'maskDiagText', 'maskDiagCtrl', 'maskDiagHttpUrl']
export const SAFE_CALLS = [...SUMMARY_CALLS, ...SANITIZE_CALLS]
const RAW_NAMES = ['email', 'name', 'password', 'token']
const isErrName = (nm) => nm === 'e' || nm === 'error' || nm === 'err' || /^err[A-Z0-9_]/.test(nm)


//parse: 解析原始碼, 回 { ast, sourceCode, visitorKeys }; 語法錯誤拋錯
export function parse(code) {
    let linter = new Linter()
    let msgs = linter.verify(code, { parserOptions: { ecmaVersion: 'latest', sourceType: 'module' }, rules: {} }, { filename: 'x.mjs' })
    let fatal = msgs.filter((m) => m.fatal)
    if (fatal.length > 0) {
        throw new Error(`parse failed: ${fatal[0].message} (line ${fatal[0].line})`)
    }
    let sourceCode = linter.getSourceCode()
    return { ast: sourceCode.ast, sourceCode, visitorKeys: sourceCode.visitorKeys }
}


//walk: 深度優先走訪, fn(node, parent) 回 false 者不進其子樹
function walk(node, visitorKeys, fn, parent = null) {
    if (fn(node, parent) === false) {
        return
    }
    for (let k of visitorKeys[node.type] || []) {
        let c = node[k]
        if (Array.isArray(c)) {
            for (let x of c) {
                if (x && typeof x.type === 'string') {
                    walk(x, visitorKeys, fn, node)
                }
            }
        }
        else if (c && typeof c.type === 'string') {
            walk(c, visitorKeys, fn, node)
        }
    }
}


//isSite: 呼叫是否為 srLog 寫入站點
function isSite(node) {
    if (node.type !== 'CallExpression') {
        return false
    }
    let c = node.callee
    if (c.type === 'Identifier' && c.name === 'logError') {
        return true
    }
    if (c.type === 'MemberExpression' && c.object.type === 'Identifier' && c.object.name === 'srLog') {
        if (c.computed) {
            return true //srLog[level](...)
        }
        return c.property.type === 'Identifier' && LEVELS.includes(c.property.name)
    }
    return false
}


//scanCode: 掃描一份原始碼, 回 { sites, findings }; sites 為站點數, findings 為 [{ line, kind, text }]
export function scanCode(code) {
    let { ast, sourceCode, visitorKeys } = parse(code)
    let sites = 0
    let findings = []
    let inspect = null
    let check = (n, parent) => {
        //摘要類處置函數之呼叫: 其引數不再檢查(輸出不含引數內容); 清理類(logText 等)之引數仍須檢查, 故不在此列
        if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && SUMMARY_CALLS.includes(n.callee.name)) {
            return false
        }
        //條件運算式之條件(test)只用於判斷、不寫入, 只檢查兩個分支(如 `errX !== null ? getDiagBriefErr(errX) : ''`)
        if (n.type === 'ConditionalExpression') {
            inspect(n.consequent)
            inspect(n.alternate)
            return false
        }
        let hit = (kind) => findings.push({ line: n.loc.start.line, kind, text: sourceCode.getText(n) })
        if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'getErrorMessage') {
            hit('getErrorMessage()')
            return false
        }
        if (n.type === 'MemberExpression') {
            let nm = (!n.computed && n.property.type === 'Identifier') ? n.property.name : ((n.computed && n.property.type === 'Literal') ? String(n.property.value) : '')
            if (nm === 'message') {
                hit('.message')
                return false
            }
            if (RAW_NAMES.includes(nm)) {
                hit(`.${nm}`)
                return false
            }
            return true
        }
        if (n.type === 'Identifier') {
            //物件字面值之鍵名(非計算鍵)不算; 簡寫屬性之值算(其 key 與 value 為同名識別字, 只於 value 位置檢查)
            if (parent && parent.type === 'Property' && parent.key === n && !parent.computed && parent.value !== n) {
                return true
            }
            if (RAW_NAMES.includes(n.name)) {
                hit(`identifier ${n.name}`)
            }
            else if (isErrName(n.name)) {
                hit('raw error variable')
            }
        }
        return true
    }
    inspect = (n) => walk(n, visitorKeys, check, null)
    walk(ast, visitorKeys, (node) => {
        if (isSite(node)) {
            sites++
            for (let arg of node.arguments) {
                inspect(arg)
            }
        }
        return true //站點之引數內若再有站點(巢狀)亦計入
    })
    return { sites, findings }
}


//siteKeys: 各站點之物件字面值引數之鍵名, 回 [{ line, event, keys, spread }]
//  event: 鍵 event 之字串字面值(無則 ''); keys: 其餘字面鍵名(含 event); spread: 鍵名無從得知者(`...x` 展開、計算鍵、引數非物件字面值)為 true——此類站點之鍵由測試另行判定
export function siteKeys(code) {
    let { ast, visitorKeys } = parse(code)
    let out = []
    walk(ast, visitorKeys, (node) => {
        if (isSite(node)) {
            let o = node.arguments.find((a) => a.type === 'ObjectExpression')
            let rec = { line: node.loc.start.line, event: '', keys: [], spread: !o }
            if (o) {
                for (let p of o.properties) {
                    if (p.type !== 'Property' || p.computed) {
                        rec.spread = true
                        continue
                    }
                    let k = p.key.type === 'Identifier' ? p.key.name : String(p.key.value)
                    rec.keys.push(k)
                    if (k === 'event' && p.value.type === 'Literal' && typeof p.value.value === 'string') {
                        rec.event = p.value.value
                    }
                }
            }
            out.push(rec)
        }
        return true
    })
    return out
}


//findEscapes: srLog 逸出站點掃描之處: 別名(`let l = srLog`、`l = srLog`、`const { info } = srLog`)與非呼叫式之取用(`srLog.info` 作回調或存入變數)
//  回 [{ line, kind, text }]; 站點(`srLog.info(...)`)與以參數傳遞(`f(srLog)`、`{ srLog }`)不算——逸出者之後以他名呼叫即不被 scanCode 視為站點
//  `isfun(srLog.warn)`(守衛式之型別檢查, 只判斷不取用)不算逸出
export function findEscapes(code) {
    let { ast, sourceCode, visitorKeys } = parse(code)
    let out = []
    let isLog = (n) => n && n.type === 'Identifier' && n.name === 'srLog'
    let isTypeCheck = (n, parent) => !!parent && parent.type === 'CallExpression' && parent.callee.type === 'Identifier' && parent.callee.name === 'isfun' && parent.arguments.includes(n)
    walk(ast, visitorKeys, (n, parent) => {
        let hit = (kind) => out.push({ line: n.loc.start.line, kind, text: sourceCode.getText(n) })
        if (n.type === 'VariableDeclarator' && isLog(n.init)) {
            hit('alias (declarator)')
        }
        else if (n.type === 'AssignmentExpression' && isLog(n.right)) {
            hit('alias (assignment)')
        }
        else if (n.type === 'MemberExpression' && isLog(n.object) && !(parent && parent.type === 'CallExpression' && parent.callee === n) && !isTypeCheck(n, parent)) {
            hit('non-call member of srLog')
        }
        return true
    })
    return out
}


//listMjs: 遞迴列出資料夾內之 .mjs(相對於 root, 以 / 分隔, 已排序)
export function listMjs(root, rel) {
    let out = []
    let fd = path.join(root, rel)
    for (let ent of fs.readdirSync(fd, { withFileTypes: true })) {
        let r = `${rel}/${ent.name}`
        if (ent.isDirectory()) {
            out.push(...listMjs(root, r))
        }
        else if (ent.name.endsWith('.mjs')) {
            out.push(r)
        }
    }
    return out.sort()
}


//scanDir: 掃描 root 下之 rel(如 'server')內全部 .mjs, 回 { files: Map<檔, { sites, findings }> }
export function scanDir(root, rel) {
    let files = new Map()
    for (let f of listMjs(root, rel)) {
        files.set(f, scanCode(fs.readFileSync(path.join(root, f), 'utf8')))
    }
    return { files }
}
