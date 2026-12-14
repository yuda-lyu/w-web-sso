import assert from 'assert'
import { buildProc, passwordPolicy } from './tools/unitProc.mjs'


//checkUserPassword 之 catch 為 fail-closed: 任何無法判讀為「政策鍵」之拋出物一律視為密碼不通過(原寫法取 err.message,
//拋出物為字串、null、無訊息之 Error 時 message 為 undefined 或 '' 而被當成通過 = fail-open), 且不把內部錯誤文字經 key 回給前端(K9)
//  政策鍵 = wsemi isUserPw 於 useKeyForError + useOnlyOneError 下所拋之 key(皆為 key 開頭之英數字, 例 keyLimNumLenMin)
//  現行 isUserPw 只拋 new Error(<政策鍵>), 故此缺陷於現版為潛在: 以 try 內讀取之 passwordPolicy 存取器注入非預期拋出物, 走到同一個 catch


let KEY_FIXED = 'userPassword_keyInvalidPassword'


//mk: 建立 checkUserPassword 之受測物件; policy 之 minLength 為存取器, 建構完成後才「武裝」(建構階段不拋), 回傳 { p, arm }
let mk = (thrower) => {
    let armed = false
    let pol = { ...passwordPolicy }
    Object.defineProperty(pol, 'minLength', {
        get() {
            if (armed && thrower) {
                throw thrower()
            }
            return 8
        },
        enumerable: true,
        configurable: true,
    })
    let p = buildProc({ users: {}, ips: {}, tokens: {} }, {}, { passwordPolicy: pol })
    return {
        p,
        arm: () => {
            armed = true
        },
    }
}


let check = (p, pw = 'Abcd@1234') => p.checkUserPassword('eng', pw, { account: 'newuser' })


describe('checkUserPassword - 政策判定與 fail-closed', function() {

    describe('正常路徑(政策鍵原樣回傳)', function() {

        it('CP-1 合法密碼: success', function() {
            let { p } = mk(null)
            assert.deepStrictEqual(check(p), { state: 'success', msg: 'ok' })
        })

        let cases = [
            ['長度不足', 'Sh@1', 'userPassword_keyLimNumLenMin'],
            ['非字串', 5, 'userPassword_keyInvalidPassword'],
            ['常見弱密碼', 'P@ssw0rd', 'userPassword_keyLimCommonPassword'],
            ['含空白', 'Abcd @1234', 'userPassword_keyLimHasSpace'],
            ['缺數字', 'Abcdefg@h', 'userPassword_keyLimRequireDigit'],
            ['含帳號連續字元', 'xnewuser@1', 'userPassword_keyLimConsecutiveCharsFromAccount'],
        ]
        for (let [name, pw, key] of cases) {
            it(`CP-2 ${name}: error 帶政策鍵 ${key}`, function() {
                let { p } = mk(null)
                assert.deepStrictEqual(check(p, pw), { state: 'error', key })
            })
        }

    })

    describe('非預期拋出物一律不通過(fail-closed)', function() {

        //拋出物 → 一律歸為固定 key; 其中「無訊息或非 Error」者原為 fail-open(success), 「內部錯誤文字」者原被原樣接進 key
        let throwers = [
            ['字串', () => 'SECRET-INTERNAL'],
            ['空字串', () => ''],
            ['空訊息之 Error', () => new Error('')],
            ['null', () => null],
            ['undefined', () => undefined],
            ['空物件', () => ({})],
            ['數字', () => 0],
            ['無 message 之 Error 子類', () => new (class E extends Error {})()],
            ['非政策鍵訊息之 Error(內部錯誤文字)', () => new Error('SECRET-INTERNAL boom')],
            ['含空白與符號之訊息', () => new Error('key bad | key other')],
            ['key 開頭但含非英數字', () => new Error('key-LimX')],
        ]
        for (let [name, th] of throwers) {
            it(`CP-F ${name}: error + 固定 key, 不通過、不回顯拋出物`, function() {
                let { p, arm } = mk(th)
                arm()
                let r = check(p)
                assert.deepStrictEqual(r, { state: 'error', key: KEY_FIXED })
                assert.ok(!JSON.stringify(r).includes('SECRET'))
            })
        }

        it('CP-F 拋出物為政策鍵形式之 Error: 原樣接進 key(與 isUserPw 之契約一致)', function() {
            let { p, arm } = mk(() => new Error('keyLimCommonPassword'))
            arm()
            assert.deepStrictEqual(check(p), { state: 'error', key: 'userPassword_keyLimCommonPassword' })
        })

        it('CP-F 拋出物為政策鍵形式之字串: 以字串本身為訊息接進 key(取訊息經 wsemi getErrorMessage: 字串回自身; 不讀 .message, 對字串為 undefined)', function() {
            let { p, arm } = mk(() => 'keyLimCommonPassword')
            arm()
            assert.deepStrictEqual(check(p), { state: 'error', key: 'userPassword_keyLimCommonPassword' })
        })

        it('CP-F 武裝前同一物件之合法密碼仍通過(對照: 拋出物造成的是「不通過」而非全面拒絕)', function() {
            let { p, arm } = mk(() => 'SECRET-INTERNAL')
            assert.deepStrictEqual(check(p), { state: 'success', msg: 'ok' })
            arm()
            assert.deepStrictEqual(check(p), { state: 'error', key: KEY_FIXED })
        })

    })

})
