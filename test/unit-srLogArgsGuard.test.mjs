//unit-srLogArgsGuard.test.mjs — server/ 內寫入 srLog(server log)之全部站點, 引數不得含未經處置之資料值(守門測試; dspec〈診斷輸出與遮罩〉D6, 規則 R-LOG-03, ADR-111)
//
// 規則(D6): 後端與資料庫之錯誤原文不寫, 只寫 getDiagBriefErr 摘要; email、姓名、密碼等資料值不寫; 來源字串經 logText(maskDiagText)單行化限長; 權杖經 maskDiagToken
// 掃描: test/tools/srLogArgsScan.mjs(AST, 以專案直接相依之 eslint 解析), 站點 = srLog.<level>(...)、srLog[level](...)、procProtect 之 logError(...)
//   SG-001 掃描器自測: 各盲點寫法(簡寫屬性、計算鍵、CRLF、樣板字串、條件運算式、巢狀處置函數等)之正例與負例
//   SG-002 server/ 全部站點無違規(具名例外逐項有理由並以筆數釘住); 站點數依檔釘住, 並與另一種計法(去註解後之正規式)相符
//   SG-003 植入違規於真實檔案(記憶體中之複本)各一, 掃描須回報(先紅後綠之常駐版: 防掃描器與守門失效)
//   SG-004 srLog 不逸出: 無別名、無非呼叫式之取用(逸出者之後以他名呼叫不被掃描)
//   SG-005 各站點之鍵名清單(siteKeys): 鍵名詞彙釘住、禁用鍵(id、email、password 等)、敏感事件之鍵集合釘住、以展開或變數傳入物件之站點(鍵名無從得知)釘住(資料列主鍵 `.id` 不以名稱掃描判定, 改由此守門; 外審 sol#10)
//   處置函數分兩類: 摘要類(輸出不含引數內容, 掃描器略過其引數)、清理類(輸出含引數內容, 掃描器仍檢查其引數, `logText(err.message)` 仍違規)

import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { scanCode, scanDir, findEscapes, siteKeys, SAFE_CALLS, SUMMARY_CALLS, SANITIZE_CALLS } from './tools/srLogArgsScan.mjs'
import { stripComments } from './tools/diagWire.mjs'


let __dirname = path.dirname(fileURLToPath(import.meta.url))
let fdRoot = path.resolve(__dirname, '..')
let read = (rel) => fs.readFileSync(path.join(fdRoot, rel), 'utf8')

//具名例外: 引數內出現被禁名稱, 但經核對並非資料值者(逐項有理由, 以 file + kind + text 比對並釘住筆數; 新增例外須同步更新此表與規則帳本 R-LOG-03)
const EXCEPTIONS = [
    { file: 'server/staLogs/staLogsCore.mjs', kind: '.name', text: 'f.name', count: 1, reason: 'f 為 staLogs 掃描之 log 檔案(檔名如 2026-12-15T10.log), name 為檔案名稱, 非使用者姓名' },
]

//各檔之站點數(AST 計; 與另一種計法相符, 見 SG-002); 其餘檔 0
const SITES = {
    'server/WWebSso.mjs': 40,
    'server/procCore.mjs': 34,
    'server/procProtect.mjs': 9,
    'server/procStaInfor.mjs': 3,
    'server/routeWrap.mjs': 2,
    'server/staLogs/staLogsCore.mjs': 1,
}


describe('srLog 寫入站點之引數守門 (D6, R-LOG-03)', function() {

    it('SG-001 掃描器自測: 各盲點寫法皆被抓到, 處置後之寫法不誤報', function() {
        let kinds = (code) => scanCode(code).findings.map((f) => f.kind).sort()
        //正例: 必須回報
        let bad = [
            ['srLog.info({ err: getErrorMessage(err) })', ['getErrorMessage()']],
            ['srLog.error({ m: err.message })', ['.message']],
            ['srLog.error({ m: e[\'message\'] })', ['.message']],
            ['srLog.info({ email })', ['identifier email']], //簡寫屬性: 值為同名識別字
            ['srLog.info({ who: user.name })', ['.name']],
            ['srLog.info({ who: user.email })', ['.email']],
            ['srLog.info({ pw: password })', ['identifier password']],
            ['srLog.info({ pw: req.password })', ['.password']],
            ['srLog.warn({ err })', ['raw error variable']],
            ['srLog.warn({ x: errTemp })', ['raw error variable']],
            ['srLog.warn({ x: error })', ['raw error variable']],
            ['srLog.warn({ x: e })', ['raw error variable']],
            ['srLog[\'info\']({ x: err.message })', ['.message']], //括號存取之站點(計算鍵為字面值)
            ['srLog[level]({ event: \'boot\', x: err })', ['raw error variable']], //計算鍵之站點(logBoot 形式)
            ['logError({ event: \'x\', err: e })', ['raw error variable']], //procProtect 之 logError 站點
            ['srLog.info({ msg: `bad $' + '{err.message}` })', ['.message']], //樣板字串之插值(拆開書寫以免觸發 eslint no-template-curly-in-string)
            ['srLog.info({ a: { b: { c: getErrorMessage(err) } } })', ['getErrorMessage()']], //巢狀物件
            ['srLog.info({ a: [err.message] })', ['.message']], //陣列
            ['srLog.info({ a: ok ? err.message : \'\' })', ['.message']], //條件運算式之分支
            ['srLog.info({ a: x || err.message })', ['.message']], //邏輯運算式
            ['srLog.info(err.message)', ['.message']], //直接以字串為引數
            ['srLog.info({ a: logText(x), b: err.message })', ['.message']], //處置函數旁之違規
            ['srLog.info({ a: logText(err.message) })', ['.message']], //清理類處置函數(logText)不消除其引數內之錯誤原文(外審 sol#10)
            ['srLog.info({ a: maskDiagText(user.email, [], { oneline: true }) })', ['.email']], //同上: maskDiagText 只單行化、限長、遮憑證樣式
            ['srLog.info({ a: logText(name) })', ['identifier name']],
            ['srLog.info({ a: maskDiagHttpUrl(password) })', ['identifier password']],
            ['srLog.info({ t: token })', ['identifier token']], //權杖原值(須經 maskDiagToken)
            ['srLog.info({ t: req.token })', ['.token']],
            ['srLog.info({ t: logText(token) })', ['identifier token']], //logText 不遮整串權杖之全文, 權杖須走 maskDiagToken
            ['srLog.info({ a: getErrorMessage(err), b: u.name, c: err })', ['.name', 'getErrorMessage()', 'raw error variable']], //同一站點多項
            ['srLog.info({ event: \'a\' })\r\nsrLog.info({ x: err.message })\r\n', ['.message']], //CRLF 之檔
        ]
        for (let [code, want] of bad) {
            assert.deepStrictEqual(kinds(code), [...want].sort(), code.slice(0, 60))
            assert.ok(scanCode(code).sites >= 1, `應計為站點: ${code.slice(0, 60)}`)
        }
        //負例: 不得誤報
        let good = [
            'srLog.info({ err: getDiagBriefErr(err, OPT) })',
            'srLog.info({ key: logResKey(err) })',
            'srLog.info({ msg: logMsgKey(msg, keys) })',
            'srLog.info({ account: logText(account), lang: logKey(lang, codes) })',
            'srLog.info({ value: maskKv(key, value), token: maskDiagToken(token) })',
            'srLog.info({ referer: logText(maskDiagHttpUrl(referer, { keepPath: true })) })',
            'srLog.warn({ preview: maskDiagText(raw, [], { oneline: true, maxLen: 64 }) })',
            'srLog.info({ targetUserId: logText(targetUserId), userId: logText(userId) })', //使用者主鍵(可原文, 來自請求故單行化限長)
            'srLog.info({ shape: getDiagShape(email) })',
            'srLog.info({ name: \'fixed\', email: \'fixed\', message: \'fixed\' })', //鍵名為 name、email、message 之字面值屬性
            'srLog.info({ event: \'a\', userId, ip })',
            'srLog.error({ errBlock: errBlock !== null ? getDiagBriefErr(errBlock, OPT) : \'\' })', //條件運算式之條件不算
            'srLog.error({ a: err ? getDiagBriefErr(err, OPT) : \'\' })',
            'let m = err.message\r\nconsole.log(err.message, email, name)\r\n', //站點之外(不歸本守門管)
            'srLogger.info({ err })', //名稱相近之他物件
            'log.info({ err })',
            'srLog.timeout({ err })', //非等級方法
        ]
        for (let code of good) {
            assert.deepStrictEqual(scanCode(code).findings, [], code.slice(0, 60))
        }
        //站點計數: 與違規無關, 含巢狀
        assert.strictEqual(scanCode('srLog.info({ a: 1 })\nsrLog.warn({ b: 2 })\nlogError({ c: 3 })\nsrLog[l]({})\nsrLogger.info({})').sites, 4)
        assert.strictEqual(scanCode('srLog.info(srLog.warn({ x: err.message }))').sites, 2)
        //處置函數清單, 皆為 wsemi 共用函數或本套件 srLog.mjs 之組合函數; 摘要類(掃描器略過其引數)與清理類(仍檢查其引數)分列
        assert.deepStrictEqual([...SUMMARY_CALLS].sort(), ['getDiagBriefErr', 'getDiagShape', 'logKey', 'logMsgKey', 'logResKey', 'maskDiagToken', 'maskKv'])
        assert.deepStrictEqual([...SANITIZE_CALLS].sort(), ['logText', 'maskDiagCtrl', 'maskDiagHttpUrl', 'maskDiagText'])
        assert.deepStrictEqual([...SAFE_CALLS].sort(), [...SUMMARY_CALLS, ...SANITIZE_CALLS].sort())
        //語法錯誤須拋錯(不得靜默回空)
        assert.throws(() => scanCode('srLog.info({ x: '), /parse failed/)
    })

    it('SG-002 server/ 全部站點無違規: 引數不含 getErrorMessage()、.message、email、name、password 之原值與原始錯誤變數(具名例外逐項釘住); 站點數依檔釘住', function() {
        let { files } = scanDir(fdRoot, 'server')
        //掃描範圍: 檔數不得為 0 或偏少
        assert.ok(files.size >= 20, `server/ 之 .mjs 檔數 ${files.size}`)
        let sites = {}
        let left = []
        let used = new Map()
        for (let [f, r] of files) {
            if (r.sites > 0) {
                sites[f] = r.sites
            }
            for (let fd of r.findings) {
                let ex = EXCEPTIONS.find((x) => x.file === f && x.kind === fd.kind && x.text === fd.text)
                if (ex) {
                    used.set(ex, (used.get(ex) || 0) + 1)
                }
                else {
                    left.push(`${f}:${fd.line} ${fd.kind}: ${fd.text}`)
                }
            }
        }
        assert.deepStrictEqual(left, [], '引數含未經處置之資料值或錯誤原文(請改用 getDiagBriefErr / logResKey / logText / maskKv 等, 或於 EXCEPTIONS 具名並寫理由)')
        for (let ex of EXCEPTIONS) {
            assert.strictEqual(used.get(ex) || 0, ex.count, `例外 ${ex.file} ${ex.text} 之筆數(例外已失效或新增)`)
        }
        assert.deepStrictEqual(sites, SITES, '各檔站點數(新增或移除站點須同步本表與站點表)')
        //另一種計法: 去註解後以正規式計 `srLog.<等級>(`、`srLog[…](`、`logError(`(不含其定義)
        let re = /\b(?:srLog\.(?:fatal|error|warn|info|debug|trace|log)|srLog\[\w+\]|logError)\(/g
        let byRegex = {}
        for (let f of files.keys()) {
            let n = (stripComments(read(f)).match(re) || []).length
            if (n > 0) {
                byRegex[f] = n
            }
        }
        assert.deepStrictEqual(byRegex, SITES, 'AST 與正規式兩種計法之站點數應相同')
    })

    it('SG-003 植入違規於真實檔案(記憶體中之複本)各一: 掃描須回報恰一項新違規(錨點須存在)', function() {
        //[檔, 錨點(原文, 須存在; 出現多處者取首個出現處), 取代文, 預期之違規類別, 預期之違規文字]
        let plants = [
            ['server/procStaInfor.mjs', 'err: getDiagBriefErr(err, LOG_ERR_OPT)', 'err: getErrorMessage(err)', 'getErrorMessage()', 'getErrorMessage(err)'],
            ['server/procStaInfor.mjs', 'err: getDiagBriefErr(err, LOG_ERR_OPT)', 'err: err.message', '.message', 'err.message'], //統計三處之 err 改回錯誤原文即違規
            ['server/procStaInfor.mjs', 'err: getDiagBriefErr(err, LOG_ERR_OPT)', 'err: logText(err.message)', '.message', 'err.message'], //清理類包住錯誤原文仍違規(外審 sol#10)
            ['server/procCore.mjs', 'err: getDiagBriefErr(errTemp, LOG_ERR_OPT)', 'err: errTemp.message', '.message', 'errTemp.message'],
            ['server/WWebSso.mjs', 'key: logResKey(err)', 'key: err', 'raw error variable', 'err'],
            ['server/procCore.mjs', 'userId: logText(userId)', 'userId: name', 'identifier name', 'name'],
            ['server/procCore.mjs', 'targetUserId: logText(targetUserId)', 'targetUserId: token', 'identifier token', 'token'], //權杖原值
            ['server/procProtect.mjs', 'key: \'appTokenSkipRateLimit\', token: maskDiagToken(token)', 'key: \'appTokenSkipRateLimit\', token: password', 'identifier password', 'password'],
            ['server/procProtect.mjs', 'key: \'appTokenSkipRateLimit\', token: maskDiagToken(token)', 'key: \'appTokenSkipRateLimit\', token: token', 'identifier token', 'token'], //權杖未經 maskDiagToken
            ['server/procProtect.mjs', 'err: getDiagBriefErr(errSave, LOG_ERR_OPT)', 'err: errSave', 'raw error variable', 'errSave'],
            ['server/procProtect.mjs', 'preview: maskDiagText(raw, [], { oneline: true, maxLen: FORWARDED_PREVIEW_LEN })', 'preview: maskDiagText(user.email, [], { oneline: true, maxLen: FORWARDED_PREVIEW_LEN })', '.email', 'user.email'],
            ['server/staLogs/staLogsCore.mjs', 'key: \'staLogsFileSkipped\', name: f.name }', 'key: \'staLogsFileSkipped\', name: f.name, err: err.message }', '.message', 'err.message'],
            ['server/WWebSso.mjs', 'lang: logKey(lang, kpLangCodes), account: logText(account)', 'lang: logKey(lang, kpLangCodes), account: email', 'identifier email', 'email'],
        ]
        for (let [f, anchor, repl, kind, text] of plants) {
            let code = read(f)
            let i = code.indexOf(anchor)
            assert.ok(i >= 0, `${f} 之錨點不存在: ${anchor}`)
            let base = scanCode(code).findings.length
            let planted = scanCode(code.slice(0, i) + repl + code.slice(i + anchor.length))
            assert.strictEqual(planted.findings.length, base + 1, `${f}: 植入「${repl}」應多回報一項`)
            assert.ok(planted.findings.some((x) => x.kind === kind && x.text === text), `${f}: 應回報 ${kind} ${text}`)
        }
    })

    it('SG-004 srLog 不逸出: server/ 內無別名、解構、非呼叫式之取用(逸出者之後以他名呼叫不被掃描); 逸出掃描器自測', function() {
        //自測: 正例
        for (let code of ['let l = srLog', 'l = srLog', 'const { info } = srLog', 'let f = srLog.info', 'p.catch(srLog.error)', 'let f = srLog[\'info\']']) {
            assert.ok(findEscapes(code).length >= 1, code)
        }
        //負例: 站點、以參數傳遞、物件簡寫、函數參數、守衛式之型別檢查(只判斷不取用)
        for (let code of ['srLog.info({})', 'f(srLog)', 'g({ srLog, a: 1 })', 'function f({ srLog }) { srLog.info({}) }', 'srLog[level]({})', 'if (srLog && isfun(srLog.debug)) { srLog.debug({}) }', 'function f() { if (!(srLog && isfun(srLog.warn))) { return } }']) {
            assert.deepStrictEqual(findEscapes(code), [], code)
        }
        //型別檢查以外之非呼叫式取用仍為逸出(即使寫在 isfun 附近)
        for (let code of ['if (srLog && isfun(srLog.debug)) { let f = srLog.debug }', 'isfun(x, srLog.debug) && p.catch(srLog.error)', 'other(srLog.warn)']) {
            assert.ok(findEscapes(code).length >= 1, code)
        }
        let { files } = scanDir(fdRoot, 'server')
        let esc = []
        for (let f of files.keys()) {
            for (let x of findEscapes(read(f))) {
                esc.push(`${f}:${x.line} ${x.kind}: ${x.text}`)
            }
        }
        assert.deepStrictEqual(esc, [], 'srLog 逸出(別名、解構、非呼叫式之取用)')
    })

    it('SG-005 各站點之鍵名: 詞彙釘住、禁用鍵(id/email/password 等)不得出現、敏感事件之鍵集合釘住、鍵名無從得知之站點釘住(外審 sol#10)', function() {
        //siteKeys 自測
        assert.deepStrictEqual(siteKeys('srLog.info({ event: \'a\', x, \'y\': 1, ...z, [k]: 2 })'), [{ line: 1, event: 'a', keys: ['event', 'x', 'y'], spread: true }])
        assert.deepStrictEqual(siteKeys('srLog.warn(o)\nlogError({ event: \'t\', timer })\r\nsrLog[l]({ id })'), [
            { line: 1, event: '', keys: [], spread: true },
            { line: 2, event: 't', keys: ['event', 'timer'], spread: false },
            { line: 3, event: '', keys: ['id'], spread: false },
        ])
        assert.deepStrictEqual(siteKeys('let a = { id: 1 }\nfoo({ email: 2 })'), [], '站點之外不算')

        //收集: 逐檔取各站點之鍵名, 彙整為 { 檔|事件 → 鍵集合 }
        let collect = (codeOf) => {
            let ev = new Map()
            let spread = {}
            let used = new Set()
            for (let f of Object.keys(SITES)) {
                for (let r of siteKeys(codeOf(f))) {
                    if (r.spread) {
                        spread[f] = (spread[f] || 0) + 1
                    }
                    let k = `${f}|${r.event}`
                    if (!ev.has(k)) {
                        ev.set(k, new Set())
                    }
                    for (let x of r.keys) {
                        if (x !== 'event') {
                            ev.get(k).add(x)
                        }
                        used.add(x)
                    }
                }
            }
            return { ev, spread, used }
        }

        //詞彙: 站點可用之全部鍵名(新增鍵名須同步本表與規則帳本 R-LOG-03, 並逐一確認其值經處置)
        const VOCAB = ['account', 'err', 'errBlock', 'errRevoke', 'event', 'fun', 'ip', 'key', 'keyUser', 'lang', 'len', 'marked', 'msg', 'nRevoked', 'name', 'operatorId', 'origin', 'perm', 'preview', 'realIp', 'referer', 'res', 'retired', 'suppressed', 'system', 'targetUserId', 'timer', 'token', 'usage', 'userId', 'value', 'valueUser', 'woName']
        //禁用鍵: 個資、密碼之鍵名與資料列主鍵之裸鍵名(使用者主鍵一律以 userId / targetUserId / operatorId 命名, 權杖主鍵不寫)
        const FORBIDDEN = ['id', 'email', 'mail', 'password', 'passwd', 'pwd', 'newPassword', 'oldPassword', 'phone', 'tel', 'mobile', 'userName', 'fullName', 'displayName', 'content', 'data', 'row', 'rows', 'detail', 'message', 'stack']
        //鍵名 name 只許出現在 staLogs 之略過警告(其值為 log 檔案名稱, 見 SG-002 之具名例外)
        const NAME_ONLY = 'server/staLogs/staLogsCore.mjs|fun-staLogs'
        //敏感事件之鍵集合(同一檔同一事件之全部站點之聯集; event 不列)
        const PINNED = {
            'server/procCore.mjs|fun-createAppToken': ['err', 'key', 'operatorId', 'usage'],
            'server/WWebSso.mjs|verifyConn': ['ip', 'origin', 'referer'],
            'server/procCore.mjs|fun-checkToken': ['key', 'perm', 'res', 'token', 'userId'],
            'server/WWebSso.mjs|kpfun-createUser': ['account', 'lang'],
            'server/procCore.mjs|fun-createUser-insert': ['account', 'err', 'key'],
            'server/WWebSso.mjs|kpfun-loginByAccountAndPassword-before': ['account'],
            'server/WWebSso.mjs|kpfun-loginByAccountAndPassword-success': ['account'],
            'server/WWebSso.mjs|kpfun-loginByAccountAndPassword-error': ['account', 'msg'],
            'server/WWebSso.mjs|kpfun-getUserInfor': ['key', 'token', 'value'],
            'server/WWebSso.mjs|kpfun-adminResetUserPassword': ['lang', 'targetUserId', 'token'],
            'server/procCore.mjs|fun-adminResetUserPassword-sendEmail': ['err', 'targetUserId', 'token'],
            'server/procCore.mjs|fun-getGenUserByKV': ['key', 'keyUser', 'valueUser'],
            'server/procProtect.mjs|fun-getIpByHeaders': ['ip', 'key', 'len', 'preview', 'suppressed'],
            'server/procStaInfor.mjs|fun-getStaUserAccountLogin': ['err', 'key'],
            'server/procStaInfor.mjs|fun-getStaToken': ['err', 'key'],
            'server/procStaInfor.mjs|fun-getStaIp': ['err', 'key'],
            [NAME_ONLY]: ['key', 'name'],
        }
        //鍵名無從得知之站點(以展開、計算鍵或變數傳入物件): 恰兩處——orm-diag 之 genDiagFunLog 轉寫(srLog.warn(o), 其 safeKeys 名單另由 R-ORM-04 之測試釘住)與 procProtect 之 logError(o)(其呼叫端皆為物件字面值, 各自受 SG-002 掃描)
        const SPREAD = { 'server/WWebSso.mjs': 1, 'server/procProtect.mjs': 1 }

        let bad = ({ ev, spread, used }) => {
            let out = []
            for (let x of used) {
                if (FORBIDDEN.includes(x)) {
                    out.push(`禁用鍵 ${x}`)
                }
                if (!VOCAB.includes(x)) {
                    out.push(`詞彙外之鍵 ${x}`)
                }
            }
            for (let [k, set] of ev) {
                if (set.has('name') && k !== NAME_ONLY) {
                    out.push(`${k}: 鍵 name 只許出現在 ${NAME_ONLY}`)
                }
            }
            for (let [k, want] of Object.entries(PINNED)) {
                let got = ev.has(k) ? [...ev.get(k)].sort() : null
                if (JSON.stringify(got) !== JSON.stringify([...want].sort())) {
                    out.push(`${k}: 鍵集合 ${JSON.stringify(got)} 不等於 ${JSON.stringify(want)}`)
                }
            }
            if (JSON.stringify(spread) !== JSON.stringify(SPREAD)) {
                out.push(`鍵名無從得知之站點 ${JSON.stringify(spread)} 不等於 ${JSON.stringify(SPREAD)}`)
            }
            return out
        }

        //真實檔案: 無違規
        let real = collect((f) => read(f))
        assert.deepStrictEqual(bad(real), [], 'server/ 之站點鍵名')
        assert.deepStrictEqual([...real.used].sort(), [...VOCAB].sort(), '詞彙表之鍵皆有站點使用(移除站點後同步刪除本表之鍵)')

        //植入(記憶體中之複本): 各須回報
        let plantsKeys = [
            ['server/procCore.mjs', 'srLog.info({ event: \'fun-createAppToken\', usage', 'srLog.info({ event: \'fun-createAppToken\', id: row.id, usage', '禁用鍵 id'],
            ['server/procCore.mjs', 'targetUserId: logText(targetUserId), nRevoked', 'targetUserId: logText(targetUserId), email: u.email, nRevoked', '禁用鍵 email'],
            ['server/WWebSso.mjs', 'srLog.info({ event: \'kpfun-checkUserPassword\', lang: logKey(lang, kpLangCodes) })', 'srLog.info({ event: \'kpfun-checkUserPassword\', lang: logKey(lang, kpLangCodes), password: pw })', '禁用鍵 password'],
            ['server/procProtect.mjs', 'key: \'appTokenSkipRateLimit\', token: maskDiagToken(token)', 'key: \'appTokenSkipRateLimit\', token: maskDiagToken(token), foo: 1', '詞彙外之鍵 foo'],
            ['server/procStaInfor.mjs', 'key: \'getStaDataFailed\', err: getDiagBriefErr(err, LOG_ERR_OPT) })', 'key: \'getStaDataFailed\', err: getDiagBriefErr(err, LOG_ERR_OPT), name: u })', '鍵 name 只許出現在'],
            ['server/WWebSso.mjs', 'let { funLog } = genDiagFunLog((o) => srLog.warn(o), { safeKeys: SAFE_KEYS })', 'let { funLog } = genDiagFunLog((o) => { srLog.warn(o); srLog.warn(o) }, { safeKeys: SAFE_KEYS })', '鍵名無從得知之站點'],
        ]
        for (let [f, anchor, repl, want] of plantsKeys) {
            let code = read(f)
            let i = code.indexOf(anchor)
            assert.ok(i >= 0, `${f} 之錨點不存在: ${anchor}`)
            let planted = collect((x) => (x === f ? code.slice(0, i) + repl + code.slice(i + anchor.length) : read(x)))
            let got = bad(planted)
            assert.ok(got.some((m) => m.includes(want)), `${f}: 植入「${repl.slice(0, 60)}」應回報「${want}」, 實得 ${JSON.stringify(got)}`)
        }
    })

})
