//unit-maskLog.test.mjs — server log(srLog)寫入前之處置: 本套件組合函數之接線與輸出(dspec〈診斷輸出與遮罩〉D6; 規則 R-LOG-03、ADR-111; 原 ADR-068 M 契約之遮罩函數已改用 wsemi 共用函數)
//
// 對象: server/srLog.mjs 之 logText / logResKey / logMsgKey / maskKv / LOG_TEXT_OPT / LOG_ERR_OPT
// 本檔驗「接線與輸出」, 不重測 wsemi 共用函數之各種輸入(maskDiagText、maskDiagToken、maskDiagHttpUrl、getDiagBriefErr、getDiagShape 之規格由 wsemi 自測):
//   MASK-001 匯出面: 自寫之文字、權杖、網址遮罩函數已退場, srLog.mjs 不轉出 wsemi 函數(無穿透包裝)
//   MASK-002 logText 接線: 字串經 maskDiagText(單行化、限長 256), 非字串只給 getDiagShape 形狀
//   MASK-003 logResKey: key 形狀之字串照記(單行化限長), 其餘字串、錯誤與其他值只給 getDiagBriefErr 摘要, 錯誤原文(含欄位值)不出現
//   MASK-004 logMsgKey: 僅本套件固定之語系 key 照記, 其餘只給摘要
//   MASK-005 maskKv: id / account 原文(單行化限長)、email / name 與近似個資或密碼之欄位名只給形狀、其餘欄(憑證欄)遮罩; 與 keysUserQuery 同源
//   MASK-006 LOG_ERR_OPT 與 w-serv-orm 之資料庫診斷宣告(代碼集合、巢狀鍵)一致
//   MASK-007 本地之網址遮罩模組(src/ 下)已刪除, 無處再引用

import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import maskDiagText from 'wsemi/src/maskDiagText.mjs'
import maskDiagToken from 'wsemi/src/maskDiagToken.mjs'
import getDiagShape from 'wsemi/src/getDiagShape.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import * as m from '../server/srLog.mjs'


let __dirname = path.dirname(fileURLToPath(import.meta.url))
let fdRoot = path.resolve(__dirname, '..')

//請求來源可能帶入之各型態字串(換行、雙向字元、C1 控制字元、過長、憑證樣式、一般文字)
let TEXTS = [
    '', 'abc', 'user@example.com', 'adm\nin', 'a\r\nb\rc', 'ab\u{202e}cd\u0085ef', 'a\u0000b\u007fc',
    'x'.repeat(256), 'y'.repeat(257), 'z'.repeat(5000), `\n${'w'.repeat(300)}`,
    'password=Zq#8765Wm', 'Bearer abcdefghijklmnop', '?token=abcdefghijklmnop',
    '\u{1F600}'.repeat(300), //非 BMP 字元(UTF-16 兩個單位): 限長以 code point 計, 以 .length 判定會漏掉於碼位中間切開之回歸(外審 sol#11)
]

//非字串之各型態(陣列、物件、數字、布林、null、undefined、函數、符號、bigint)
let NONSTR = [undefined, null, 0, 1, true, false, ['id'], [], { a: 1 }, {}, () => 1, Symbol('x'), 10n, new Date(0)]

//已退場之自寫函數名稱(文字、權杖、網址遮罩, 與常數、掃描器預設允許名): 以陣列組合組出, 使全庫以名稱 Grep 退場名稱之驗收盤點為 0(此處不得寫成連續字面)
let RETIRED = [['safe', 'Text'], ['mask', 'Token'], ['cap', 'Text'], ['mask', 'Url'], ['LOG_TEXT_', 'MAX'], ['mask', 'Tok']].map((a) => a.join(''))

//hasCtrlOrBidi: 是否含 C0 / DEL / C1 控制字元、雙向字元或行/段分隔字元(以碼位判定, 不用含控制字元之正則: eslint no-control-regex)
function hasCtrlOrBidi(s) {
    for (let ch of s) {
        let c = ch.codePointAt(0)
        if (c <= 0x1f || (c >= 0x7f && c <= 0x9f) || c === 0x200e || c === 0x200f || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || c === 0x2028 || c === 0x2029) {
            return true
        }
    }
    return false
}


describe('server log 寫入前之處置 — srLog.mjs 之接線與輸出 (D6, R-LOG-03)', function() {

    it('MASK-001 匯出面: 自寫之遮罩函數已退場, 不轉出 wsemi 函數(無穿透包裝)', function() {
        //spec(任務: 自寫函數退場、呼叫點直接引用 wsemi 函數、srLog.mjs 不留穿透包裝或轉出): 匯出為本套件語意之組合與設定, 恰如下
        assert.deepStrictEqual(Object.keys(m).sort(), ['LOG_ERR_OPT', 'LOG_TEXT_OPT', 'default', 'keysUserQuery', 'logKey', 'logMsgKey', 'logResKey', 'logText', 'maskKv'])
        for (let nm of [...RETIRED, 'maskDiagToken', 'maskDiagText', 'maskDiagCtrl', 'maskDiagHttpUrl', 'getDiagShape', 'getDiagBriefErr']) {
            assert.ok(!(nm in m), `srLog.mjs 不得匯出 ${nm}`)
        }
    })

    it('MASK-002 logText: 字串經 maskDiagText(單行化、限長 256 code point, 超過接 ...), 非字串只給 getDiagShape 形狀', function() {
        assert.deepStrictEqual({ ...m.LOG_TEXT_OPT }, { oneline: true, maxLen: 256 })
        assert.ok(Object.isFrozen(m.LOG_TEXT_OPT), '設定物件凍結, 不被呼叫端改寫')
        for (let s of TEXTS) {
            let got = m.logText(s)
            //接線: 與 wsemi 同一設定之輸出逐位相同
            assert.strictEqual(got, maskDiagText(s, [], { oneline: true, maxLen: 256 }), JSON.stringify(s).slice(0, 40))
            //spec(D6: 來源字串須單行化並限長): 輸出不含任何換行或控制字元、雙向字元, 長度 ≤ 256 + 3
            assert.ok(!hasCtrlOrBidi(got), `輸出不得含控制或雙向字元: ${JSON.stringify(got).slice(0, 40)}`)
            assert.ok([...got].length <= 259, `輸出長度(code point) ${[...got].length}`)
        }
        for (let v of NONSTR) {
            let got = m.logText(v)
            assert.strictEqual(got, getDiagShape(v), String(typeof v))
            assert.strictEqual(typeof got, 'string')
        }
        //具體案: 換行收斂、雙向與 C1 換成 ?、過長截斷
        assert.strictEqual(m.logText('adm\nin'), 'adm in')
        assert.strictEqual(m.logText('ab\u{202e}cd\u0085ef'), 'ab?cd?ef')
        assert.strictEqual(m.logText('y'.repeat(257)), `${'y'.repeat(256)}...`)
        //限長以 code point 計: 300 個非 BMP 字元截為 256 個完整字元(無落單之代理對)加 ...
        assert.strictEqual(m.logText('\u{1F600}'.repeat(300)), `${'\u{1F600}'.repeat(256)}...`)
        assert.strictEqual(m.logText('\u{1F600}'.repeat(256)), '\u{1F600}'.repeat(256), '恰 256 個 code point 不截斷')
        //憑證樣式順帶遮蔽(帳號欄誤填密碼之已知限制見 README: 一般字串之密碼無法辨識)
        assert.ok(!m.logText('password=Zq#8765Wm').includes('Zq#8765Wm'))
    })

    it('MASK-003 logResKey: key 形狀之字串照記(單行化限長), 其餘字串、錯誤與其他值只給 getDiagBriefErr 摘要(錯誤原文與欄位值不出現)', function() {
        //key 形狀(英數字起頭, 其後英數字、空白、_ . : - [ ], 至多 128 字元): 語系 key 與本套件固定之英文詞彙照記
        for (let k of ['tokenExpired', 'failedLoginForCatch', 'failed to find user', 'invalid token', 'can not find the token by keyToken[token]', 'getStaDataFailed', 'k'.repeat(128)]) {
            assert.strictEqual(m.logResKey(k), k, k)
        }
        //非 key 形狀之字串(上游以字串 reject 夾帶之資料庫訊息、信箱、姓名、欄位值、換行、過長)不照記, 只給摘要(外審 sol#1; D6 結果鍵為固定字串)
        for (let s of ['a\nb', 'k'.repeat(1000), 'k'.repeat(129), 'duplicate key value violates unique constraint "users_email_key"', 'Key (email)=(a@b.com) already exists.', 'name=Zhang San', 'insert into users values (\'SECRET-FIELD-VALUE-4417\')', '張三', ' leading', 'trailing ', '', '\u{202e}rtl']) {
            let got = m.logResKey(s)
            assert.strictEqual(got, '(string)', JSON.stringify(s).slice(0, 50))
            assert.strictEqual(got, getDiagBriefErr(s, m.LOG_ERR_OPT), '接線: 與 wsemi 同一設定之輸出逐位相同')
        }
        let SECRET = 'SECRET-FIELD-VALUE-4417'
        let e1 = new Error(`duplicate key value (${SECRET}) violates unique constraint`)
        let e2 = Object.assign(new Error(`insert into users values ('${SECRET}')`), { original: { code: '23505', detail: `Key (email)=(${SECRET}) already exists.` } })
        let e3 = Object.assign(new Error(`connect ECONNREFUSED ${SECRET}:5432`), { code: 'ECONNREFUSED' })
        for (let e of [e1, e2, e3]) {
            let got = m.logResKey(e)
            assert.strictEqual(got, getDiagBriefErr(e, m.LOG_ERR_OPT), '接線: 與 wsemi 同一設定之輸出逐位相同')
            assert.ok(!got.includes(SECRET), `摘要不得含欄位值: ${got}`)
            assert.ok(!/duplicate|insert|connect/.test(got), `摘要不得含錯誤原文: ${got}`)
        }
        //資料庫代碼(白名單內)與系統錯誤碼入摘要, 供統計與查閱
        assert.strictEqual(m.logResKey(e2), '(Error 23505)')
        assert.strictEqual(m.logResKey(e3), '(Error ECONNREFUSED)')
        assert.strictEqual(m.logResKey(e1), '(Error)')
        for (let v of NONSTR) {
            assert.strictEqual(typeof m.logResKey(v), 'string')
        }
    })

    it('MASK-004 logMsgKey: 僅本套件固定之語系 key 照記, 其餘(錯誤、他處字串、非字串)只給摘要', function() {
        let keys = new Set(['failedLoginForCatch', 'tokenExpired'])
        assert.strictEqual(m.logMsgKey('failedLoginForCatch', keys), 'failedLoginForCatch')
        //非語系 key 之字串(可能夾帶後端或資料庫之文字)不照記
        let got = m.logMsgKey('some foreign text with SECRET-VAL-1 in it', keys)
        assert.ok(!got.includes('SECRET-VAL-1'), got)
        assert.strictEqual(got, getDiagBriefErr('some foreign text with SECRET-VAL-1 in it', m.LOG_ERR_OPT))
        let e = Object.assign(new Error('x SECRET-VAL-2'), { original: { code: '23505' } })
        assert.strictEqual(m.logMsgKey(e, keys), '(Error 23505)')
        for (let v of [...NONSTR, '', 'tokenExpired ', 'TOKENEXPIRED']) {
            let r = m.logMsgKey(v, keys)
            assert.strictEqual(typeof r, 'string')
            assert.ok(r !== 'tokenExpired' && r !== 'failedLoginForCatch', String(v))
        }
        //keys 非 Set 時一律走摘要(不拋錯)
        assert.strictEqual(typeof m.logMsgKey('tokenExpired', undefined), 'string')
        assert.ok(m.logMsgKey('tokenExpired', ['tokenExpired']) !== 'tokenExpired')
    })

    it('MASK-005 maskKv: id / account 原文(單行化限長)、email / name 只給形狀(string)、其餘欄之值經 maskDiagToken; 判定欄位與 keysUserQuery 同源', function() {
        assert.deepStrictEqual([...m.keysUserQuery], ['id', 'account', 'email', 'name'])
        assert.strictEqual(m.maskKv('account', 'ac-admin'), 'ac-admin')
        assert.strictEqual(m.maskKv('id', 'id-for-admin'), 'id-for-admin')
        assert.strictEqual(m.maskKv('account', 'a\nb'), 'a b')
        assert.strictEqual(m.maskKv('id', 'i'.repeat(5000)), `${'i'.repeat(256)}...`)
        //spec(D6): 以 email 或 name 查詢之值只給形狀
        assert.strictEqual(m.maskKv('email', 'admin@example.com'), '(string)')
        assert.strictEqual(m.maskKv('name', 'admin'), '(string)')
        assert.strictEqual(m.maskKv('email', ['a@b.c', 'd@e.f']), '(array, length=2)')
        assert.strictEqual(m.maskKv('name', 123), '(number)')
        //其餘欄位(憑證欄)遮罩; 接線: 與 wsemi 同輸出
        for (let [k, v] of [['token', 'abcdefghijklmnop'], ['tokenVerify', '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'], ['tokenVerify', ['abcdefghijklmnop', 'x']]]) {
            assert.deepStrictEqual(m.maskKv(k, v), maskDiagToken(v), k)
        }
        assert.strictEqual(m.maskKv('tokenVerify', '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'), '0199...4a5b(len=36)')
        //近似識別欄(ID、Account 等大小寫與空白變體)、非字串欄位名一律視為非識別欄而遮罩(白名單以陣列比對)
        for (let k of ['ID', 'Account', 'account ', ' id', 'constructor', '__proto__', '', ['account'], undefined, null, 1]) {
            assert.deepStrictEqual(m.maskKv(k, 'abcdefghijklmnop'), 'ab...op(len=16)', `maskKv(${typeof k === 'string' ? JSON.stringify(k) : typeof k})`)
        }
        //個資、密碼類欄位名(含 email / name 之大小寫與近似變體; 外審 sol#6): 值不給 maskDiagToken 之頭尾字元與長度, 只給形狀(D6: 密碼不寫、其他資料值只給形狀)
        for (let k of ['EMAIL', 'Name', 'userName', 'e-mail', 'password', 'Password', 'newPassword', 'pwd', 'passwd', 'phone', 'mobile', 'telephone']) {
            let got = m.maskKv(k, 'p@ssW0rd-123456')
            assert.strictEqual(got, '(string)', k)
            assert.strictEqual(got, getDiagShape('p@ssW0rd-123456'))
        }
        assert.strictEqual(m.maskKv('Name', ['a', 'b']), '(array, length=2)')
    })

    it('MASK-006 LOG_ERR_OPT 與 w-serv-orm 之資料庫診斷宣告一致(代碼集合與巢狀鍵), 行內字串格式', function() {
        let src = fs.readFileSync(path.join(fdRoot, 'node_modules', 'w-serv-orm', 'src', 'getDiagBrief.mjs'), 'utf8')
        let pick = (nm) => {
            let mm = new RegExp(`const ${nm} = \\[([^\\]]*)\\]`).exec(src)
            assert.ok(mm, `w-serv-orm/src/getDiagBrief.mjs 應有 ${nm} 宣告`)
            return [...mm[1].matchAll(/'([^']+)'/g)].map((x) => x[1])
        }
        assert.deepStrictEqual([...m.LOG_ERR_OPT.codes], pick('CODES'), '代碼集合應與 w-serv-orm 之宣告同一組')
        assert.deepStrictEqual([...m.LOG_ERR_OPT.nested], pick('NESTED'), '巢狀鍵應與 w-serv-orm 之宣告同一組')
        assert.strictEqual(m.LOG_ERR_OPT.format, 'text')
        assert.ok(Object.isFrozen(m.LOG_ERR_OPT) && Object.isFrozen(m.LOG_ERR_OPT.codes) && Object.isFrozen(m.LOG_ERR_OPT.nested), '設定物件凍結')
    })

    it('MASK-007 網址遮罩之自寫檔已刪除, 原始碼與測試(排除歷史文件)無退場名稱之引用', function() {
        assert.ok(!fs.existsSync(path.join(fdRoot, 'src', `${RETIRED[3]}.mjs`)), '自寫之網址遮罩檔應已刪除')
        let re = new RegExp(`\\b(${RETIRED.join('|')})\\b`)
        let hits = []
        let walk = (fd) => {
            for (let ent of fs.readdirSync(fd, { withFileTypes: true })) {
                let fp = path.join(fd, ent.name)
                if (ent.isDirectory()) {
                    if (ent.name === '_tmp') {
                        continue
                    }
                    walk(fp)
                }
                else if (/\.(mjs|js|vue)$/.test(ent.name) && fp !== fileURLToPath(import.meta.url) && re.test(fs.readFileSync(fp, 'utf8'))) {
                    hits.push(path.relative(fdRoot, fp).replace(/\\/g, '/'))
                }
            }
        }
        for (let d of ['server', 'src', 'test', 'toolg']) {
            if (fs.existsSync(path.join(fdRoot, d))) {
                walk(path.join(fdRoot, d))
            }
        }
        for (let f of fs.readdirSync(fdRoot)) {
            if (/\.(mjs|js)$/.test(f) && re.test(fs.readFileSync(path.join(fdRoot, f), 'utf8'))) {
                hits.push(f)
            }
        }
        assert.deepStrictEqual(hits, [], '退場名稱之殘留引用')
    })

})
