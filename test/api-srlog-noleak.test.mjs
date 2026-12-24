//api-srlog-noleak.test.mjs — sso 後端寫入 srLog 前之權杖遮罩 (ADR-068)
//
// 對象 (server/WWebSso.mjs):
//   - 資料通道 verifyConn 記錄之 referer: 前端以 ?token= 開站, 同源請求依瀏覽器預設政策帶完整網址 → 只可記 origin + pathname
//   - HTTP 路由記錄之 token 欄: Hapi 對重複之 query 參數 (?token=a&token=b) 給陣列 → 須逐元素遮罩 (7 處在型別檢查前記 log)
//   - getSsoUserInfor(HTTP 路由與 kpfun 兩站點)記錄之 value 欄: key 為憑證欄 (如 tokenVerify) 時其值即憑證 → 非 id/account/email/name 一律遮罩
//     (R-QKEY-01: 欄位名白名單 id/account/email/name 置於 srLog.info 之後——白名單外之查詢被 reject, 但稽核紀錄仍留且 value 已遮罩;
//      故以 tokenVerify 探測仍可由真後端觀察 log 遮罩, 並同時驗 reject 為固定 key、回應不回顯查詢值)
// 作法: 以含時間戳之唯一合成值打真後端 (startServersOnce: 11007), 待 log 落檔後讀本次後端之 srLog 檔
//   (settings.json 之 logFd = './logs'; w-syslog 每行一筆 JSON), 斷言合成值不出現. 本檔不寫 DB.

import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { woItems } from '../g_mOrm.mjs'
import ds from '../src/schema/index.mjs'
import hashPassword from '../server/hashPassword.mjs'
import { startServersOnce, apiUrl, callFapi } from './tools/api-setup.mjs'


let logFd = './logs' //與 settings.json 之 logFd 一致 (backend 以專案根為 cwd 啟動)
let stamp = Date.now()
let REF = `SYNTH-REF-${stamp}-aaaa`
let ARR1 = `SYNTH-ARR1-${stamp}-bbbb`
let ARR2 = `SYNTH-ARR2-${stamp}-cccc`
let TV = `SYNTH-TV-${stamp}-dddd`
let TVK = `SYNTH-TVK-${stamp}-eeee`
let LONGK = `LK${stamp}`.padEnd(3000, 'q') //3000 字元之欄位名
let LONGV = `LV${stamp}`.padEnd(3000, 'w') //3000 字元之查詢值
let REFPATH = `SYNTH-REFPATH-${stamp}` //referer 之唯一 pathname(以此精確取出該次 verifyConn 之紀錄, 不被同檔較早或他檔之紀錄滿足)
let ORGTK = `SYNTH-ORGTK-${stamp}-ffff` //origin 之 query 權杖
let REF2 = `SYNTH-REF2-${stamp}-gggg` //另一請求之 referer 之 query 權杖
let REF3 = `SYNTH-REF3-${stamp}-hhhh` //過長 pathname 之 referer 之 query 權杖
let ORG_URL = `https://user:pw@app-${stamp}.example.com:8443/a/b?token=${ORGTK}` //使用端自填之 Origin: 含帳密、路徑與 query(標準 Origin 不含, 但請求端可任填)
let ORG_LONG = `https://${'h'.repeat(300)}.example.com` //解析後之 origin 仍超過 256 字元(主機名無長度上限): 須限長 256 並接 ...
let LANGX = `LANG-SECRET-${stamp}-zz` //createUser 之 lang(請求端自填, 驗證前即記): 非本套件支援之語系碼, 只許給形狀
let LANGY = `LANG2-SECRET-${stamp}-zz` //checkUserPassword 之 lang, 同上
let ACCL = `ac-lang-${stamp}`
let ACCL2 = `ac-lang2-${stamp}`


//讀取 t0 之後有寫入之 log 檔全文 (跨整點時可能分屬兩檔)
function readLogsSince(t0) {
    let text = ''
    for (let f of fs.readdirSync(logFd)) {
        let p = path.join(logFd, f)
        if (fs.statSync(p).mtimeMs >= t0 - 1000) {
            text += fs.readFileSync(p, 'utf8')
        }
    }
    return text
}


describe('sso srLog 權杖遮罩 — referer / 陣列 token / 憑證欄查詢值 (ADR-068)', function() {
    this.timeout(60000)

    let text = ''
    let textNew = '' //本次 t0 之後才寫出之 log 行: log 檔含該整點內歷次執行之記錄, 遮罩形式(只露前後字元與長度)又與歷次相同, 故「記錄存在」類斷言須以 time 欄過濾
    let respHttp = null //HTTP 探測之回應本體
    let respFapi = null //kpfun 探測之結果

    before(async function() {
        this.timeout(180000)
        await startServersOnce()
        let t0 = Date.now()

        //資料通道: verifyConn 先記 log 再解析本體, 本體無效不影響記錄
        await fetch(`${apiUrl}/api/main`, {
            method: 'POST',
            headers: { 'Referer': `${apiUrl}/${REFPATH}/?view=x&token=${REF}`, 'Content-Type': 'application/octet-stream' },
            body: 'x',
        }).catch(() => {})

        //verifyConn 之 origin / referer 精確值: 完整網址(含帳密、路徑、query 權杖)之落檔值各為 origin 與 origin + pathname; 過長之 pathname 限長
        await fetch(`${apiUrl}/api/main`, {
            method: 'POST',
            headers: { 'Origin': ORG_URL, 'Referer': `${apiUrl}/${REFPATH}-b/page?view=x&token=${REF2}`, 'Content-Type': 'application/octet-stream' },
            body: 'x',
        }).catch(() => {})
        await fetch(`${apiUrl}/api/main`, {
            method: 'POST',
            headers: { 'Referer': `${apiUrl}/${REFPATH}-c/${'p'.repeat(400)}/z?token=${REF3}`, 'Content-Type': 'application/octet-stream' },
            body: 'x',
        }).catch(() => {})

        await fetch(`${apiUrl}/api/main`, {
            method: 'POST',
            headers: { 'Origin': ORG_LONG, 'Referer': `${apiUrl}/${REFPATH}-d/`, 'Content-Type': 'application/octet-stream' },
            body: 'x',
        }).catch(() => {})

        //lang 欄(請求端自填、驗證前即記): 非支援之語系碼只給形狀, 支援者(eng)照記; 帳號為已知原文(D6 可原文); 密碼不一致使註冊於驗證即被拒(不寫 DB)
        await callFapi('createUser', [LANGX, ACCL, 'Pw@1aaaaa', 'Pw@2bbbbb', 'n', 'e@test.com'])
        await callFapi('createUser', ['eng', ACCL2, 'Pw@1aaaaa', 'Pw@2bbbbb', 'n', 'e@test.com'])
        await callFapi('checkUserPassword', [LANGY, 'Pw@1aaaaa'])

        //重複 token 參數 → Hapi 解析為陣列
        await fetch(`${apiUrl}/api/checkToken?token=${ARR1}&token=${ARR2}`).catch(() => {})

        //key 為憑證欄之查詢: HTTP 路由與 kpfun 各記一筆 value (同一規則之兩個站點)
        //(白名單置於 srLog.info 之後: 兩者皆被 reject, 但記錄在 reject 之前寫出)
        respHttp = await fetch(`${apiUrl}/api/getSsoUserInfor?token=token-for-app&key=tokenVerify&value=${TV}`).then((r) => r.json()).catch(() => null)
        respFapi = await callFapi('getUserInfor', ['token-for-app', 'tokenVerify', TVK])

        //使用端可控之長字串(R-QKEY-01 規則 6): 3000 字元之欄位名(白名單外、被拒)與白名單內欄位之 3000 字元查詢值, 兩入口各一
        await fetch(`${apiUrl}/api/getSsoUserInfor?token=token-for-app&key=${LONGK}&value=short`).catch(() => {})
        await fetch(`${apiUrl}/api/getSsoUserInfor?token=token-for-app&key=account&value=${LONGV}`).catch(() => {})
        await callFapi('getUserInfor', ['token-for-app', LONGK, 'short'])
        await callFapi('getUserInfor', ['token-for-app', 'account', LONGV])

        //等 w-syslog 落檔
        await new Promise((resolve) => setTimeout(resolve, 2500))
        text = readLogsSince(t0)
        textNew = text.split('\n').filter((l) => {
            try {
                return JSON.parse(l).time >= t0
            }
            catch (err) {
                return false
            }
        }).join('\n')
    })

    //recsNew: 本次(t0 之後)寫出之 verifyConn 紀錄(逐行解析)
    let verifyConnNew = () => textNew.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l)).filter((o) => o.event === 'verifyConn')

    it('LOG-001-referer: verifyConn 之 referer 只記 origin + pathname, 不含 query 之權杖(以該次請求之唯一 pathname 精確取出該筆紀錄, 欄位值逐字比對)', function() {
        assert.strict.equal(text.includes(REF), false, 'srLog 不得含 referer 之權杖')
        let hit = verifyConnNew().filter((o) => typeof o.referer === 'string' && o.referer.includes(REFPATH) && !o.referer.includes(`${REFPATH}-`))
        assert.strictEqual(hit.length, 1, `應恰有一筆 referer 含 ${REFPATH} 之 verifyConn 紀錄`)
        assert.strictEqual(hit[0].referer, `${apiUrl}/${REFPATH}/`, 'referer 為 origin + pathname')
        assert.strictEqual(hit[0].origin, '', '該請求未帶 Origin 標頭, origin 為空字串')
        assert.ok(typeof hit[0].ip === 'string' && hit[0].ip.length > 0, '同筆紀錄帶來源 IP')
    })

    it('LOG-006-origin-referer-exact: verifyConn 之 origin 只留 origin(去帳密、路徑、query 權杖), referer 為 origin + pathname, 過長之 pathname 限長 256 字元並接 ...; 完整權杖皆不入 log', function() {
        for (let x of [ORGTK, REF2, REF3, 'user:pw']) {
            assert.strict.equal(text.includes(x), false, `srLog 不得含 ${x}`)
        }
        let rs = verifyConnNew()
        let b = rs.filter((o) => typeof o.referer === 'string' && o.referer.includes(`${REFPATH}-b/`))
        assert.strictEqual(b.length, 1)
        assert.strictEqual(b[0].origin, `https://app-${stamp}.example.com:8443`, 'origin 為解析後之 origin(去帳密、路徑與 query)')
        assert.strictEqual(b[0].referer, `${apiUrl}/${REFPATH}-b/page`)
        let c = rs.filter((o) => typeof o.referer === 'string' && o.referer.includes(`${REFPATH}-c/`))
        assert.strictEqual(c.length, 1)
        let full = `${apiUrl}/${REFPATH}-c/${'p'.repeat(400)}/z`
        assert.ok(full.length > 256, '前提: 完整 referer 超過 256 字元')
        assert.strictEqual(c[0].referer, `${full.slice(0, 256)}...`, 'referer 之 pathname 過長時限長 256 字元並接 ...')
        //origin 之主機名過長(解析後仍超過 256 字元): 限長 256 並接 ...(變異 M37: origin 不經 logText 則為完整 300+ 字元)
        let d = rs.filter((o) => typeof o.referer === 'string' && o.referer.includes(`${REFPATH}-d/`))
        assert.strictEqual(d.length, 1)
        assert.ok(ORG_LONG.length > 256, '前提: 完整 origin 超過 256 字元')
        assert.strictEqual(d[0].origin, `${ORG_LONG.slice(0, 256)}...`, 'origin 過長時限長 256 字元並接 ...')
    })

    it('LOG-008-lang-shape: kpfun createUser／checkUserPassword 之 lang 欄: 非支援之語系碼只記形狀 (string), 支援之語系碼 eng 照記; 帳號照記; 原值不入 log (D6, 外審 sl207#7)', function() {
        assert.strict.equal(text.includes(LANGX), false, 'srLog 不得含 createUser 之非支援 lang 原值')
        assert.strict.equal(text.includes(LANGY), false, 'srLog 不得含 checkUserPassword 之非支援 lang 原值')
        let recs = textNew.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l))
        let c1 = recs.filter((o) => o.event === 'kpfun-createUser' && o.account === ACCL)
        assert.strictEqual(c1.length, 1)
        assert.strictEqual(c1[0].lang, '(string)', JSON.stringify(c1[0]))
        let c2 = recs.filter((o) => o.event === 'kpfun-createUser' && o.account === ACCL2)
        assert.strictEqual(c2.length, 1)
        assert.strictEqual(c2[0].lang, 'eng', JSON.stringify(c2[0]))
        //checkUserPassword 之紀錄不帶其他可辨識欄, 以「本次(t0 之後)出現至少一筆 lang 為 (string) 者」證其站點被觸發且為形狀; 原值不在 log 內已於上方驗
        let c3 = recs.filter((o) => o.event === 'kpfun-checkUserPassword')
        assert.ok(c3.some((o) => o.lang === '(string)'), `checkUserPassword 應有 lang 為 (string) 之紀錄: ${JSON.stringify(c3.slice(0, 3))}`)
    })

    it('LOG-002-array-token: 重複 token 參數 (陣列) 逐元素遮罩', function() {
        assert.strict.equal(text.includes(ARR1), false, 'srLog 不得含陣列 token 之第 1 個元素')
        assert.strict.equal(text.includes(ARR2), false, 'srLog 不得含陣列 token 之第 2 個元素')
    })

    it('LOG-003-credential-key-value: getSsoUserInfor 之 key 為 tokenVerify 時, value 遮罩 (HTTP 路由與 kpfun 兩站點)', function() {
        assert.strict.equal(text.includes(TV), false, 'srLog 不得含憑證欄查詢值 (HTTP /api/getSsoUserInfor)')
        assert.strict.equal(text.includes(TVK), false, 'srLog 不得含憑證欄查詢值 (kpfun getUserInfor)')
        assert.ok(textNew.includes('"event":"kpfun-getUserInfor"'), 'kpfun getUserInfor 應有記錄 (確認該站點確實被觸發)')
        assert.ok(textNew.includes('"event":"api/getSsoUserInfor"'), 'HTTP getSsoUserInfor 應有記錄 (確認該站點確實被觸發)')
        //兩站點之記錄皆帶 key=tokenVerify 與已遮罩之 value(只留前後字元與長度)
        //(len= 須為各自查詢值之長度: 遮罩的是 value 而非 token 等他欄)
        for (let [ev, v] of [['api/getSsoUserInfor', TV], ['kpfun-getUserInfor', TVK]]) {
            //(同一次 mocha 行程內他檔之測試亦可能寫出同 event 同 key 之記錄, 故以本檔合成值之遮罩形式精確比對)
            let lines = textNew.split('\n').filter((l) => l.includes(`"event":"${ev}"`) && l.includes('"key":"tokenVerify"'))
            assert.ok(lines.length > 0, `${ev} 之記錄應帶 key=tokenVerify`)
            //maskDiagToken 規則(wsemi): 露出前後各 k=min(4, floor(n/8)) 字元與長度(R-SEC-01 / ADR-068)
            let k = Math.min(4, Math.floor(v.length / 8))
            let mask = `"value":"${v.slice(0, k)}...${v.slice(-k)}(len=${v.length})"`
            assert.ok(lines.some((l) => l.includes(mask)), `${ev} 之 value 應為 maskKv 形式(前後各 ${k} 字元與長度 ${v.length}): ${mask}`)
        }
    })

    it('LOG-005-long-user-strings-capped: 使用端可控之長欄位名與識別欄長查詢值入 log 前截斷(256 字元 + ...; wsemi maskDiagText), 兩入口皆然 (R-QKEY-01 規則 6, D6)', function() {
        let cap = (s) => `${s.slice(0, 256)}...`
        //完整長字串(或其超過 256 字元之部分)不得入 log
        assert.strict.equal(textNew.includes(LONGK.slice(0, 300)), false, 'log 不得含欄位名超過 256 字元之部分')
        assert.strict.equal(textNew.includes(LONGV.slice(0, 300)), false, 'log 不得含識別欄查詢值超過 256 字元之部分')
        for (let ev of ['api/getSsoUserInfor', 'kpfun-getUserInfor']) {
            let lines = textNew.split('\n').filter((l) => l.includes(`"event":"${ev}"`))
            assert.ok(lines.some((l) => l.includes(`"key":"${cap(LONGK)}"`)), `${ev} 之 key 應為截斷形式`)
            assert.ok(lines.some((l) => l.includes('"key":"account"') && l.includes(`"value":"${cap(LONGV)}"`)), `${ev} 之識別欄 value 應為截斷形式`)
        }
    })

    it('LOG-004-whitelist-after-log: 白名單外之查詢被 reject(固定 key invalidUserQueryKey), 回應不回顯查詢值; 記錄先於 reject 寫出 (R-QKEY-01)', function() {
        assert.ok(respHttp && respHttp.state === 'error', `HTTP 探測應被拒: ${JSON.stringify(respHttp)}`)
        assert.strict.equal(respHttp.msg, 'invalidUserQueryKey')
        assert.strict.equal(JSON.stringify(respHttp).includes(TV), false, 'HTTP 回應不得回顯查詢值')
        assert.ok(respFapi && respFapi.ok === false, `kpfun 探測應被拒: ${JSON.stringify(respFapi)}`)
        assert.ok(String(respFapi.err).includes('invalidUserQueryKey'), JSON.stringify(respFapi))
        assert.strict.equal(String(respFapi.err).includes(TVK), false, 'kpfun 回應不得回顯查詢值')
        //HTTP 路徑之錯誤 key 亦入 log(原則3: 後端錯誤 log error key)
        assert.ok(textNew.includes('"key":"invalidUserQueryKey"'), 'log 應有 invalidUserQueryKey 之 error key')
    })

    it('LOG-007-known-user-events: 已知帳號成功登入、以其權杖查驗(HTTP 與 kpfun): 紀錄之 account、userId 為已知原文(D6 可原文), token 為遮罩形式, 完整權杖不入 log; 統計所讀之欄位(event、userId)皆精確', async function() {
        this.timeout(120000)
        let acc = `ac-srlog-${stamp}`
        let uid = `id-srlog-${stamp}`
        let PW = 'Pw@SrLog1x'
        let u = ds.users.funNew({ order: 905, account: acc, password: hashPassword(PW, '{salt}'), name: `srlog ${stamp}`, email: `${acc}@test.com`, description: '', from: 'test', redir: '', isAdmin: 'n', timeVerified: '2025-01-01T00:00:00.000+08:00', timeExpired: '2030-01-01T00:00:00.000+08:00', timeBlocked: '', isActive: 'y' })
        u.id = uid
        u.timeVerified = '2025-01-01T00:00:00.000+08:00'
        await woItems.users.insert([u])
        let t1 = Date.now()
        let token = ''
        try {
            let lg = await callFapi('loginByAccountAndPassword', ['eng', acc, PW])
            assert.strictEqual(lg.ok, true, `登入應成功: ${JSON.stringify(lg).slice(0, 200)}`)
            token = lg.val.token
            assert.ok(typeof token === 'string' && token.length >= 16, '登入回傳之權杖')
            let r1 = await fetch(`${apiUrl}/api/checkToken?token=${token}`).then((r) => r.json())
            assert.strictEqual(r1.state, 'success', `HTTP checkToken: ${JSON.stringify(r1)}`)
            let r2 = await callFapi('checkToken', [token])
            assert.strictEqual(r2.ok, true, `kpfun checkToken: ${JSON.stringify(r2)}`)

            //以事件為同步點: 等至 fun-checkToken 紀錄(至少兩筆, HTTP 與 kpfun 各一)與登入成功紀錄落檔
            let k = Math.min(4, Math.floor(token.length / 8))
            let maskTk = `${token.slice(0, k)}...${token.slice(-k)}(len=${token.length})`
            let recs = []
            let t0 = Date.now()
            while (Date.now() - t0 < 20000) {
                recs = readLogsSince(t1).split('\n').filter((l) => l !== '').map((l) => JSON.parse(l)).filter((o) => o.time >= t1)
                if (recs.filter((o) => o.event === 'fun-checkToken' && o.token === maskTk).length >= 2 && recs.some((o) => o.event === 'kpfun-loginByAccountAndPassword-success' && o.account === acc)) {
                    break
                }
                await new Promise((resolve) => setTimeout(resolve, 100))
            }
            let ck = recs.filter((o) => o.event === 'fun-checkToken' && o.token === maskTk)
            assert.ok(ck.length >= 2, `fun-checkToken 應有紀錄(HTTP 與 kpfun 各一): ${ck.length}`)
            for (let o of ck) {
                assert.strictEqual(o.userId, uid, 'fun-checkToken 之 userId 為該使用者之主鍵原文(統計 staToken 依此欄分組)')
            }
            for (let ev of ['kpfun-loginByAccountAndPassword-before', 'kpfun-loginByAccountAndPassword-success']) {
                let hit = recs.filter((o) => o.event === ev && o.account === acc)
                assert.strictEqual(hit.length, 1, `${ev} 應恰一筆(account 為已知原文)`)
            }
            assert.strictEqual(recs.filter((o) => o.event === 'kpfun-loginByAccountAndPassword-error' && o.account === acc).length, 0, '成功登入不得有 error 紀錄')
            assert.strictEqual(recs.filter((o) => JSON.stringify(o).includes(token)).length, 0, '完整權杖不得入 log')
        }
        finally {
            for (let t of await woItems.tokens.select({ userId: uid })) {
                await woItems.tokens.del({ id: t.id })
            }
            await woItems.users.del({ id: uid })
        }
    })

})
