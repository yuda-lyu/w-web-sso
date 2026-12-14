//api-serverport.test.mjs — 部署設定之 serverPort: 未給時後端於預設 11007 就緒 (ADR-085), 給了而無效時啟動即失敗 (ADR-085 修訂, 2026-12-14)
//
// 依據: server/WWebSso.mjs 之 JSDoc「optExt.serverPort=11007」; spec/設計要點與取捨.md ADR-085
//   - serverPort 未給(undefined、null、設定檔缺鍵)時, 後端監聽 11007(與驗證信連結之回退網址 http://localhost:11007 為同一個值)
//   - serverPort 給了而非 1 ~ 65535 之整數(如 'abc'、'0x10'、70000、-1、1.5)時, 啟動即拋 invalid opt.serverPort: must be an integer from 1 to 65535
//     (輸入參數之檢測機制 K3 例外: 監聽埠決定服務位置與驗證信網址, 無效時不得靜默改聽預設埠; 與 w-web-api 一致). 原行為(靜默改用 11007)已於 2026-12-14 廢止, 舊 SP-002 同號改寫為本契約
//   - 修改前(ADR-085 原始缺陷): hapi 收到未正規化之 opt.serverPort, 未給或無效時改聽 w-serv-hapi 之預設 8080
//     (api 測試期間 8080 為前端 dev server, 後端綁定失敗; 11007 永不就緒)
// 作法: SP-001 以真後端與缺 serverPort 鍵之臨時 settings 重啟;
//   SP-002 起以「另起 node srv.mjs <臨時 settings>」(隱藏視窗)驗啟動失敗: 離開碼非 0、輸出含固定訊息且不含傳入之值, 於綁埠之前即失敗, 故不影響本實例之後端;
//   genTempSettings 只能改值不能缺鍵(CLAUDE_experience.md 套件身分第 5 條), 故自寫 settings 至 test/_tmp/api-serverport/;
//   檔尾以預設 settings 重啟並刪除該目錄.

import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { spawn } from 'child_process'
import { fileURLToPath } from 'url'
import JSON5 from 'json5'
import { startServersOnce, apiUrl } from './tools/api-setup.mjs'
import { restartBackend } from './tools/e2e-setup.mjs'
import { BACKEND_PORT, reservation } from './tools/e2ePorts.mjs'


let fdTmp = path.join(path.dirname(fileURLToPath(import.meta.url)), '_tmp', 'api-serverport')


//writeSettings: 以 ./settings.json(JSON5)為底, 經 mutate 改寫後寫出純 JSON
function writeSettings(name, mutate) {
    let st = JSON5.parse(fs.readFileSync('./settings.json', 'utf8'))
    mutate(st)
    fs.mkdirSync(fdTmp, { recursive: true })
    let fp = path.join(fdTmp, `${name}.json`)
    fs.writeFileSync(fp, JSON.stringify(st, null, 4))
    return fp
}


//runSrv: 另起 node srv.mjs <settings>(隱藏視窗, 不進 shell), 收集輸出至行程結束; 逾時(預設 60 秒)則結束該行程並標記 timeout
//  srv.mjs 於 WWebSso 建構時拋錯(未攔截)即以非 0 離開; 若竟未結束(服務已啟動)代表檢測沒擋下, 本函數結束該行程並回報 timeout
function runSrv(fp, ms = 60000) {
    return new Promise((resolve) => {
        let child = spawn(process.execPath, ['srv.mjs', fp], { cwd: process.cwd(), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
        let out = ''
        child.stdout.on('data', (d) => {
            out += d
        })
        child.stderr.on('data', (d) => {
            out += d
        })
        let timer = setTimeout(() => {
            child.kill()
        }, ms)
        let timedOut = false
        timer.unref?.()
        child.on('close', (code, signal) => {
            clearTimeout(timer)
            timedOut = code === null && signal !== null
            resolve({ code, signal, out, timedOut })
        })
    })
}


describe('部署設定之 serverPort 缺省 / 無效時之行為 (ADR-085)', function() {
    this.timeout(180000)

    before(async function() {
        await startServersOnce()
    })

    after(async function() {
        await restartBackend('./settings.json') //還原預設 settings
        fs.rmSync(fdTmp, { recursive: true, force: true })
    })

    it('SP-001 未給 serverPort: 後端於 11007 就緒並回應', async function() {
        //本案斷言產品之預設埠 11007 本身(缺鍵時後端須聽 11007): 前提是 11007 為本實例所有。基準埠被他人占用而整組位移(ws309 自動換埠)、
        //或多開實例位移時, 本實例之後端埠不是 11007——預設埠無從驗起(強行啟動會綁到別人的 11007 或逾時), 且不得為此下殺占用者(規格 E4)。
        //明確略過並寫明原因(不靜默通過); 沒有位移(全套之 rest 段、單開且 11007 空閒)時照常驗, 此為環境前提而非常態略過。
        if (reservation.portOf(BACKEND_PORT) !== BACKEND_PORT) {
            this.skip()
        }
        let fp = writeSettings('SP-001', (st) => {
            delete st.serverPort
        })
        //spec: 後端監聽 11007——restartBackend 等 11007 就緒, 逾時即拋錯(修改前後端改聽 8080 而逾時)
        await restartBackend(fp)
        //spec: 於 11007 回應 HTTP 端點; 不存在之權杖 → checkToken 之錯誤 key(ADR-006)
        let r = await fetch(`${apiUrl}/api/checkToken?token=sp-no-such-token`)
        assert.strictEqual(r.status, 200)
        assert.deepStrictEqual(await r.json(), { state: 'error', msg: 'tokenExpired' })
    })

    //給了而無效: 啟動即失敗(不依賴 11007 是否為本實例所有, 於綁埠之前即拋錯, 不需略過)
    let MSG = 'invalid opt.serverPort: must be an integer from 1 to 65535'
    let bad = [
        ['SP-002', '\'abc\'', 'abc'],
        ['SP-003', '\'0x10\'', '0x10'],
        ['SP-004', '70000', 70000],
        ['SP-005', '-1', -1],
        ['SP-006', '1.5', 1.5],
    ]
    for (let [id, label, v] of bad) {
        it(`${id} 給非 1~65535 整數之 serverPort(${label}): 啟動失敗(離開碼非 0), 輸出含「${MSG}」`, async function() {
            let fp = writeSettings(id, (st) => {
                st.serverPort = v
            })
            let r = await runSrv(fp)
            assert.strictEqual(r.timedOut, false, `不應啟動成功而持續執行: ${r.out.slice(0, 300)}`)
            assert.ok(r.code !== 0 && r.code !== null, `離開碼應非 0, 實得 ${r.code}`)
            assert.ok(r.out.includes(MSG), `輸出應含固定訊息: ${r.out.slice(0, 600)}`)
        })
    }

    it('SP-007 訊息不回顯傳入之值(serverPort 帶特徵碼)', async function() {
        let fp = writeSettings('SP-007', (st) => {
            st.serverPort = 'SECRET-PORT-xyz'
        })
        let r = await runSrv(fp)
        assert.strictEqual(r.timedOut, false)
        assert.ok(r.out.includes(MSG), r.out.slice(0, 600))
        assert.ok(!r.out.includes('SECRET'), '輸出不得含傳入之值')
    })

})
