import assert from 'assert'
import srEmail from '../server/srEmail.mjs'


//srEmail 之錯誤訊息為固定詞彙, 不回顯傳入之值(輸入參數之檢測機制 K9 / V20)
//  設定值(寄信帳密、主機、埠)與寄信參數(寄件名、主旨、內文、收件者)皆可為憑證或任意長字串, 訊息回顯即外洩
//  srEmail 之埠檢測(ispint 放行 '587' 卻把原字串交 WEmail)屬另案, 本檔只釘「訊息文字」與「不回顯」, 不釘埠之放行集合


let SECRET = 'SECRET-VALUE-xyz'

let okSt = { emSrcEmail: 'sender@example.com', emSrcPW: 'pw-synthetic', emSrcHost: 'smtp.example.com', emSrcPort: 587 }


//initErr: 回傳 init 拋出之 message(必拋)
let initErr = (st) => {
    try {
        srEmail(st)
    }
    catch (err) {
        return err.message
    }
    throw new Error('srEmail 未拋錯: 測試前提失效')
}


describe('srEmail 錯誤訊息(固定詞彙, 不回顯值)', function() {

    describe('init: 設定值', function() {

        let cases = [
            ['emSrcEmail', 'invalid srcEmail: must be a non-empty string', [['\'\'', ''], ['5', 5], ['null', null], ['[]', []], ['{}', {}], ['true', true]]],
            ['emSrcPW', 'invalid srcPW', [['\'\'', ''], ['5', 5], ['null', null], ['[]', []], ['{}', {}], ['true', true]]],
            ['emSrcHost', 'invalid srcHost: must be a non-empty string', [['\'\'', ''], ['5', 5], ['null', null], ['[]', []], ['{}', {}], ['true', true]]],
            ['emSrcPort', 'invalid srcPort: must be a positive integer', [['\'abc\'', 'abc'], ['0', 0], ['-1', -1], ['1.5', 1.5], ['\'\'', ''], ['null', null], ['[]', []], ['{}', {}], ['true', true], ['NaN', NaN]]],
        ]

        for (let [key, msg, invalid] of cases) {
            it(`SM-I ${key} 無效(${invalid.length} 種): 訊息固定為「${msg}」`, function() {
                for (let [label, v] of invalid) {
                    assert.strictEqual(initErr({ ...okSt, [key]: v }), msg, `${key}=${label}`)
                }
            })

            it(`SM-I ${key} 為帶特徵碼之值: 訊息不含該值`, function() {
                //字串型之無效值(emSrcPort 之 'SECRET-...' 非整數; 其餘三鍵給字串即有效, 故改給物件/陣列內含特徵碼者)
                let bad = key === 'emSrcPort' ? SECRET : { toString: () => SECRET, secret: SECRET }
                let m = initErr({ ...okSt, [key]: bad })
                assert.strictEqual(m, msg)
                assert.ok(!m.includes('SECRET'))
            })
        }

        it('SM-I 未給 st / st 為空物件: 依序拋 srcEmail(第一個檢測)', function() {
            assert.strictEqual(initErr({}), 'invalid srcEmail: must be a non-empty string')
            assert.strictEqual(initErr(undefined), 'invalid srcEmail: must be a non-empty string')
            assert.strictEqual(initErr(null), 'invalid srcEmail: must be a non-empty string')
        })

        it('SM-I 檢測順序: srcEmail → srcPW → srcHost → srcPort', function() {
            assert.strictEqual(initErr({ emSrcPort: 'x' }), 'invalid srcEmail: must be a non-empty string')
            assert.strictEqual(initErr({ emSrcEmail: 'a@b.co', emSrcPort: 'x' }), 'invalid srcPW')
            assert.strictEqual(initErr({ emSrcEmail: 'a@b.co', emSrcPW: 'p', emSrcPort: 'x' }), 'invalid srcHost: must be a non-empty string')
            assert.strictEqual(initErr({ emSrcEmail: 'a@b.co', emSrcPW: 'p', emSrcHost: 'h', emSrcPort: 'x' }), 'invalid srcPort: must be a positive integer')
        })

        it('SM-V 全部有效: 不拋錯並回傳 send', function() {
            let r = srEmail(okSt)
            assert.strictEqual(typeof r.send, 'function')
        })

    })

    describe('send: 寄信參數(於呼叫 WEmail 之前即拒絕, 不連外)', function() {

        //參數依序: srcName, emTitle, emContent, toEmails
        let base = ['SSO 寄信系統', '主旨', '內文', 'to@example.com']
        let cases = [
            [0, 'invalid srcName: must be a non-empty string'],
            [1, 'invalid emTitle: must be a non-empty string'],
            [2, 'invalid emContent: must be a non-empty string'],
            [3, 'invalid toEmails: must be a non-empty string or a non-empty array'],
        ]
        let bads = [['\'\'', ''], ['5', 5], ['null', null], ['undefined', undefined], ['{}', {}], ['true', true]]

        for (let [idx, msg] of cases) {
            it(`SM-S 第 ${idx + 1} 個參數無效(${bads.length} 種): reject 固定訊息「${msg}」`, async function() {
                let { send } = srEmail(okSt)
                for (let [label, v] of bads) {
                    let args = [...base]
                    args[idx] = v
                    let m = null
                    try {
                        await send(...args)
                    }
                    catch (err) {
                        m = err
                    }
                    assert.strictEqual(m, msg, `arg${idx + 1}=${label}`)
                }
            })

            it(`SM-S 第 ${idx + 1} 個參數為帶特徵碼之無效值: 訊息不含該值`, async function() {
                let { send } = srEmail(okSt)
                let args = [...base]
                //字串型參數給字串即有效, 故給「帶特徵碼之物件/陣列」(陣列對 toEmails 為有效型態之一, 改給空陣列內不含; 以含特徵碼之物件代替)
                args[idx] = { toString: () => SECRET, secret: SECRET }
                let m = null
                try {
                    await send(...args)
                }
                catch (err) {
                    m = err
                }
                assert.strictEqual(m, msg)
                assert.ok(!String(m).includes('SECRET'))
            })
        }

        it('SM-S toEmails 為空陣列: reject invalid toEmails', async function() {
            let { send } = srEmail(okSt)
            let m = null
            try {
                await send(...base.slice(0, 3), [])
            }
            catch (err) {
                m = err
            }
            assert.strictEqual(m, 'invalid toEmails: must be a non-empty string or a non-empty array')
        })

    })

})
