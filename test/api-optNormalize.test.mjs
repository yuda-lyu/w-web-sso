//api-optNormalize.test.mjs — 一般設定鍵給了而無效時之正規化(輸入參數之檢測機制 K3 / B3): 真後端 getWebInfor 回傳之值
//
// 依據: server/WWebSso.mjs 之 opt 讀取(rd / rd.enum), 規則帳本〈opt 讀取〉
//   - y/n 旗標(showLanguage、showModeEditUsers/Tokens/Ips、modeEditUsers/Tokens/Ips): 給了而非 'y'、'n' 者取 'n'(原樣回傳, 前端把 'Y'、true 當 truthy 而誤開)
//   - 文字鍵(language、webLogo、webKey、userLogo): 給了而型別無效取預設('eng'、''; 原樣回傳數字、陣列等, 前端以字串使用而出錯)
//   - allowUserRegistration: 須恰為 true 才啟用('true' 字串、'y'、1 皆為 false; 本鍵原即嚴格, 此處納入同一輪對照)
//   - webBackgoundGradientColors: 非非空陣列取內建 5 色
// 作法: 以 genTempSettings 帶無效值重啟真後端一次, 經 callFapi('getWebInfor') 取回, 逐鍵斷言; 檔尾以預設 settings 重啟.
//   有效值對照: 以第二組有效設定(七個 y/n 旗標皆 'y' 等)重啟驗有效值原樣回傳(ON-005)
//   subfolder 只影響後端啟動時由 dist/index.tmp 產生之 dist/index.html(取代 {sfd}): 給了而非字串者取 '', 以該檔之資源網址驗(ON-006)


import assert from 'assert'
import fs from 'fs'
import { startServersOnce, callFapi } from './tools/api-setup.mjs'
import { restartBackend, genTempSettings } from './tools/e2e-setup.mjs'


let DEFAULT_COLORS = ['#FFE0B2', '#FFCC80', '#FFF59D', '#F2D6A2', '#F0CC88']


//getInfor: 取 getWebInfor 之回傳值(callFapi 包為 { ok, val })
let getInfor = async () => {
    let r = await callFapi('getWebInfor', [])
    assert.strictEqual(r.ok, true, `getWebInfor 失敗: ${r.err}`)
    return r.val
}


describe('一般設定鍵給了而無效時之正規化(getWebInfor)', function() {
    this.timeout(180000)

    before(async function() {
        await startServersOnce()
    })

    after(async function() {
        await restartBackend('./settings.json') //還原預設 settings
    })

    describe('無效值', function() {

        let r = null

        before(async function() {
            await restartBackend(genTempSettings({
                showLanguage: 'Y', //大小寫不符
                showModeEditUsers: true, //布林
                modeEditUsers: 'yes', //非 'y'
                showModeEditTokens: 'Y', //大小寫不符
                modeEditTokens: 1, //數字
                showModeEditIps: 5, //數字
                modeEditIps: ['y'], //陣列
                language: 5, //非字串 → 'eng'
                webLogo: 5, //非字串 → ''
                webKey: ['k'], //非字串 → ''
                userLogo: 7, //非字串 → ''
                subfolder: 7, //非字串 → ''
                allowUserRegistration: 'true', //須恰為 true
                webBackgoundGradientColors: 'red', //非陣列 → 內建 5 色
            }))
            r = await getInfor()
        })

        it('ON-001 y/n 旗標七鍵: 各鍵給了而無效(大小寫不符、布林、數字、陣列、非 y/n 字串)者一律取 \'n\'(逐鍵給無效值, 使任一鍵改回不檢測即被抓到)', function() {
            assert.strictEqual(r.showLanguage, 'n', 'showLanguage=\'Y\'')
            assert.strictEqual(r.showModeEditUsers, 'n', 'showModeEditUsers=true')
            assert.strictEqual(r.modeEditUsers, 'n', 'modeEditUsers=\'yes\'')
            assert.strictEqual(r.showModeEditTokens, 'n', 'showModeEditTokens=\'Y\'')
            assert.strictEqual(r.modeEditTokens, 'n', 'modeEditTokens=1')
            assert.strictEqual(r.showModeEditIps, 'n', 'showModeEditIps=5')
            assert.strictEqual(r.modeEditIps, 'n', 'modeEditIps=[\'y\']')
        })

        it('ON-002 文字鍵: language 無效取 eng; webLogo、webKey、userLogo 無效取空字串', function() {
            assert.strictEqual(r.language, 'eng')
            assert.strictEqual(r.webLogo, '')
            assert.strictEqual(r.webKey, '')
            assert.strictEqual(r.userLogo, '')
        })

        it('ON-006 subfolder 非字串(7): 取空字串, 產生之 dist/index.html 資源網址為根路徑(/js/…), 不帶 "7"', function() {
            let html = fs.readFileSync('./dist/index.html', 'utf8')
            assert.ok(!html.includes('{sfd}'), '{sfd} 已被取代')
            assert.ok(/["']\/js\/app\.[0-9a-f]+\.js/.test(html), '資源網址以 /js/app.<hash>.js 起(subfolder 為空字串)')
            assert.ok(!/["']7\/js\//.test(html), '不帶 7')
        })

        it('ON-003 allowUserRegistration 為字串 \'true\': 視為 false(須恰為布林 true)', function() {
            assert.strictEqual(r.allowUserRegistration, false)
        })

        it('ON-004 webBackgoundGradientColors 非陣列: 取內建 5 色', function() {
            assert.deepStrictEqual(r.webBackgoundGradientColors, DEFAULT_COLORS)
        })

    })

    describe('有效值(對照: 正規化不影響有效設定)', function() {

        let r = null

        before(async function() {
            await restartBackend(genTempSettings({
                showLanguage: 'y',
                showModeEditUsers: 'y',
                modeEditUsers: 'y',
                showModeEditTokens: 'y',
                modeEditTokens: 'y',
                showModeEditIps: 'y',
                modeEditIps: 'y',
                language: 'cht',
                webLogo: 'logo-x.png',
                webKey: 'key-x',
                userLogo: 'user-x.png',
                allowUserRegistration: true,
                webBackgoundGradientColors: ['#111111', '#222222'],
            }))
            r = await getInfor()
        })

        it('ON-005 有效之設定原樣回傳(y/n 旗標七鍵皆為 \'y\')', function() {
            assert.strictEqual(r.showLanguage, 'y')
            assert.strictEqual(r.showModeEditUsers, 'y')
            assert.strictEqual(r.modeEditUsers, 'y')
            assert.strictEqual(r.showModeEditTokens, 'y')
            assert.strictEqual(r.modeEditTokens, 'y')
            assert.strictEqual(r.showModeEditIps, 'y')
            assert.strictEqual(r.modeEditIps, 'y')
            assert.strictEqual(r.language, 'cht')
            assert.strictEqual(r.webLogo, 'logo-x.png')
            assert.strictEqual(r.webKey, 'key-x')
            assert.strictEqual(r.userLogo, 'user-x.png')
            assert.strictEqual(r.allowUserRegistration, true)
            assert.deepStrictEqual(r.webBackgoundGradientColors, ['#111111', '#222222'])
        })

    })

})
