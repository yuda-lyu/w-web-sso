//api-cleanKpToken.test.mjs — 維運 API(/api/cleanKpIpCallApi、/api/cleanKpAccountLoginFailed)之識別 token 比對
//
// 依據: server/WWebSso.mjs 兩個維運路由以 timingSafePasswordEqual(token, <設定之 token>) 比對(常數時間, 防以回應時間逐字猜出);
//   比對手段由 `!==` 改為常數時間, 接受集合不變: 相同者通過, 不同(同長不同內容、不同長度、缺、空、陣列、多位元組)一律回 error「<路由> invalid token」, 且回應不含設定之 token
// 作法: 真後端; 設定之 token 自 ./settings.json 讀取(本專案測試用之合成值, 不印出、不寫入任何輸出); 單元層之行為與結構守門見 unit-tokenCompare.test.mjs
// 對照: 通過案(正確 token 自本機連入 → success)確認路由本身可用, 使「拒絕」之案不致因路由壞掉而假通過


import assert from 'assert'
import fs from 'fs'
import JSON5 from 'json5'
import { startServersOnce, apiUrl } from './tools/api-setup.mjs'


let st = JSON5.parse(fs.readFileSync('./settings.json', 'utf8'))


let routes = [
    ['cleanKpIpCallApi', st.cleanKpIpCallApiForToken],
    ['cleanKpAccountLoginFailed', st.cleanKpAccountLoginFailedForToken],
]


//call: 以原始查詢字串呼叫(不經 URLSearchParams, 以便送出重複之 token 參數)
let call = async (name, qs) => {
    let res = await fetch(`${apiUrl}/api/${name}${qs}`)
    return { status: res.status, body: await res.json() }
}


describe('維運 API 之識別 token 比對(常數時間)', function() {
    this.timeout(180000)

    before(async function() {
        await startServersOnce()
    })

    for (let [name, token] of routes) {

        describe(`/api/${name}`, function() {

            let MSG = `${name} invalid token`

            it('CT-0 前提: settings.json 內該 token 為非空字串', function() {
                assert.ok(typeof token === 'string' && token.length >= 2)
            })

            it('CT-1 正確 token(本機連入): success(對照: 路由可用)', async function() {
                let r = await call(name, `?token=${encodeURIComponent(token)}`)
                assert.strictEqual(r.status, 200)
                assert.strictEqual(r.body.state, 'success')
            })

            let wrongs = [
                ['末位不同(同長)', (t) => t.slice(0, -1) + (t.slice(-1) === 'x' ? 'y' : 'x')],
                ['首位不同(同長)', (t) => (t[0] === 'x' ? 'y' : 'x') + t.slice(1)],
                ['少一碼', (t) => t.slice(0, -1)],
                ['多一碼', (t) => `${t}x`],
                ['大小寫改變(同長)', (t) => (t === t.toUpperCase() ? t.toLowerCase() : t.toUpperCase())],
                ['前後加空白', (t) => ` ${t} `],
                ['多位元組字元', () => '密鑰'],
                ['僅單碼', () => 'x'],
            ]
            for (let [label, mk] of wrongs) {
                it(`CT-2 ${label}: error「${MSG}」, 回應不含設定之 token`, async function() {
                    let bad = mk(token)
                    assert.notStrictEqual(bad, token, '前提: 構造之值確實不同')
                    let r = await call(name, `?token=${encodeURIComponent(bad)}`)
                    assert.strictEqual(r.status, 200)
                    assert.deepStrictEqual(r.body, { state: 'error', msg: MSG })
                    assert.ok(!JSON.stringify(r.body).includes(token))
                })
            }

            it('CT-3 缺 token 參數: error', async function() {
                let r = await call(name, '')
                assert.deepStrictEqual(r.body, { state: 'error', msg: MSG })
            })

            it('CT-3 空 token: error', async function() {
                let r = await call(name, '?token=')
                assert.deepStrictEqual(r.body, { state: 'error', msg: MSG })
            })

            it('CT-4 重複之 token 參數(伺服端取得陣列): error, 不崩潰(即使其中之一為正確值)', async function() {
                let t = encodeURIComponent(token)
                let r1 = await call(name, `?token=${t}&token=${t}`)
                assert.deepStrictEqual(r1.body, { state: 'error', msg: MSG })
                let r2 = await call(name, `?token=a&token=b`)
                assert.deepStrictEqual(r2.body, { state: 'error', msg: MSG })
            })

            it('CT-5 錯誤嘗試之後正確 token 仍通過(錯誤嘗試不改變狀態)', async function() {
                await call(name, '?token=wrong')
                let r = await call(name, `?token=${encodeURIComponent(token)}`)
                assert.strictEqual(r.body.state, 'success')
            })

        })
    }

})
