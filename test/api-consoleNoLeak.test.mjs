import assert from 'assert'
import fs from 'fs'
import net from 'net'
import path from 'path'
import { spawn } from 'child_process'
import obj2u8arr from 'wsemi/src/obj2u8arr.mjs'
import u8arr2obj from 'wsemi/src/u8arr2obj.mjs'


//
// console 診斷不輸出資料值之端到端 (R-LOG-01; spec: spec/設計要點與取捨.md ADR-101; 跨套件規格 dspec〈診斷輸出與遮罩〉D2、〈輸入參數之檢測機制〉V20; 單元層見 unit-consoleNoLeak)
//
// 規則: 真行程之 stdout / stderr 皆不含識別值 SECRET、後端錯誤原文標記 ERRTXT 與被封鎖之來源 IP; 只出現鍵名、型別、固定詞彙與錯誤摘要。
// 作法: 獨立後端(test/tools/srvConsoleLeak.mjs: 私有埠 11309、私有 lmdb 與 log 資料夾於 test/_tmp/api-consoleNoLeak/, 不碰 11007 與 ./db),
//   正式 WWebSso 搭配包裝 w-orm-lmdb 之 WOrm; 選項把 SECRET 置於設定值(pathTemplate、verifyEmailResultContent 之路徑、寄信主機), 請求把 SECRET 置於權杖、使用者姓名,
//   開關檔存在時 users / tokens 之 select 以含 ERRTXT 與 SECRET 之 Error reject, ips 表遇指定 IP 時回封鎖中之虛擬列。
//   觸發: 啟動期(設定值警告)、GET /api/checkToken(內層 reject)、資料通道 POST /api/main 帶 X-Forwarded-For(verifyConn 封鎖分支)、RPC createUser(寄信失敗)。
//   後端 stdout 與 stderr 合併收集, 於各步驟之前後取增量斷言。
//   LOG-D6-*: 同一個後端之 srLog 檔(server log)內容(dspec〈診斷輸出與遮罩〉D6, R-LOG-03, ADR-111): 帳號含換行與雙向字元、過長帳號、以 email / name 查詢、資料庫錯誤原文、
//   重複之 token 參數、來源 IP 原文; 讀 LOG_FD 之 log 檔逐筆斷言(w-syslog 非同步落檔, 以輪詢至紀錄出現為同步點)。
//

let PORT = 11309
let TMP = path.resolve('./test/_tmp/api-consoleNoLeak')
let DB_URL = path.join(TMP, 'db')
let LOG_FD = path.join(TMP, 'logs')
let REJECT_FILE = path.join(TMP, 'reject.flag')
let SECRET = 'ZZ-secret-9317'
let ERRTXT = 'ZZ-errtext-4408'
let BLOCK_IP = '203.0.113.77'
let PW = 'Zq#8765Wm'
let apiUrl = `http://127.0.0.1:${PORT}`

let child = null
let out = ''
let exited = false


function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms))
}


//canConnect: 埠是否有人監聽
function canConnect() {
    return new Promise((resolve) => {
        let s = net.connect({ port: PORT, host: '127.0.0.1' })
        s.once('connect', () => {
            s.destroy()
            resolve(true)
        })
        s.once('error', () => {
            resolve(false)
        })
    })
}


//rmTmp: 刪 test/_tmp/api-consoleNoLeak(lmdb 檔案於行程結束後才釋放, 重試)
async function rmTmp() {
    for (let k = 0; k < 20; k++) {
        try {
            fs.rmSync(TMP, { recursive: true, force: true })
            if (!fs.existsSync(TMP)) {
                return
            }
        }
        catch (err) {
            //重試
        }
        await sleep(250)
    }
}


//callRpc: 直打 POST /api/main(同 api-ormdiag); 回傳 { ok, msg }
async function callRpc(funcName, args, token = 'dummy') {
    let payload = { func: funcName, input: { __sysInputArgs__: args, __sysToken__: token } }
    let r = await fetch(`${apiUrl}/api/main`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
        body: Buffer.from(obj2u8arr(payload)),
    })
    let respObj = u8arr2obj(new Uint8Array(await r.arrayBuffer()))
    let o = respObj && respObj.success ? respObj.success.output : null
    if (o && o.state === 'success') {
        return { ok: true, msg: o.msg }
    }
    return { ok: false, msg: o ? o.msg : null }
}


//cut: 取 out 自 from 起之增量
let cut = (from) => out.slice(from)


//assertNoLeak: 文字不含識別值、後端錯誤原文與被封鎖之 IP
function assertNoLeak(text, label) {
    for (let x of [SECRET, SECRET.toLowerCase(), ERRTXT, BLOCK_IP]) {
        assert.ok(!text.includes(x), `${label}: stdout/stderr 不得含 ${x}:\n${text}`)
    }
}


describe('api-consoleNoLeak console 診斷不輸出資料值之端到端 (R-LOG-01, ADR-101)', function() {

    before(async function() {
        this.timeout(120000)
        if (await canConnect()) {
            throw new Error(`port ${PORT} 已被佔用, api-consoleNoLeak 需要專屬埠(請先確認並釋放)`)
        }
        await rmTmp()
        fs.mkdirSync(LOG_FD, { recursive: true })
        child = spawn(process.execPath, ['test/tools/srvConsoleLeak.mjs'], {
            stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true,
            env: {
                ...process.env,
                CNL_PORT: String(PORT),
                CNL_DB_URL: DB_URL,
                CNL_LOG_FD: LOG_FD,
                CNL_REJECT_FILE: REJECT_FILE,
                CNL_SECRET: SECRET,
                CNL_ERRTXT: ERRTXT,
                CNL_BLOCK_IP: BLOCK_IP,
            },
        })
        child.stdout.on('data', (d) => {
            out += d.toString()
        })
        child.stderr.on('data', (d) => {
            out += d.toString()
        })
        child.on('exit', () => {
            exited = true
        })
        let t0 = Date.now()
        // eslint-disable-next-line no-unmodified-loop-condition
        while (!(await canConnect())) {
            if (exited) {
                throw new Error(`srvConsoleLeak 提前結束: ${out.slice(-1000)}`)
            }
            if (Date.now() - t0 > 90000) {
                throw new Error(`srvConsoleLeak 啟動逾時: ${out.slice(-1000)}`)
            }
            await sleep(300)
        }
    })

    after(async function() {
        this.timeout(30000)
        if (child !== null && !exited) {
            child.kill()
            let t0 = Date.now()
            // eslint-disable-next-line no-unmodified-loop-condition
            while (!exited && Date.now() - t0 < 15000) {
                await sleep(100)
            }
        }
        //回驗: 行程已結束且埠已釋放
        assert.ok(exited, '後端行程已結束')
        assert.strictEqual(await canConnect(), false, `port ${PORT} 已釋放`)
        await rmTmp()
        assert.ok(!fs.existsSync(TMP), 'test/_tmp/api-consoleNoLeak 已清除')
    })

    it('CNL-A01 啟動期: 設定值(路徑、寄信主機)含識別值時, 警告只列 settings 鍵名與固定詞彙, 不輸出設定值; 已忽略之設定鍵只列鍵名', async function() {
        //spec(dspec D2 / V20): 傳入參數值(含設定值)不輸出. 啟動期之 logBoot 為 console 與 srLog 雙寫, 兩處皆不含設定值
        assertNoLeak(out, '啟動期')
        assert.ok(out.includes('settings.pathTemplate 指定之資料夾不存在, 改採套件內建模板'), `pathTemplate 警告(固定詞彙): ${out}`)
        assert.ok(out.includes('settings.verifyEmailResultContent 疑似檔案路徑但檔案不存在, 將原樣視為文字'), `verifyEmailResultContent 警告(只列鍵名): ${out}`)
        assert.ok(out.includes('useCheckUser'), `已忽略之設定鍵只列鍵名: ${out}`)
        //srLog(boot 事件之 msg)亦不含設定值
        await sleep(1500)
        let logs = ''
        for (let f of fs.readdirSync(LOG_FD)) {
            logs += fs.readFileSync(path.join(LOG_FD, f), 'utf8')
        }
        assert.ok(logs.includes('boot'), 'srLog 有 boot 事件')
        for (let x of [SECRET, SECRET.toLowerCase()]) {
            assert.ok(!logs.includes(x), `srLog 之 boot 事件不得含 ${x}`)
        }
    })

    it('CNL-A02 GET /api/checkToken: 無效權杖(固定詞彙)與資料表錯誤(含原文與識別值)之 console 皆不含識別值與原文, 只印錯誤摘要; 回應為固定 key', async function() {
        this.timeout(60000)
        let from = out.length
        let r = await fetch(`${apiUrl}/api/checkToken?token=${SECRET}`)
        let j = await r.json()
        assert.strictEqual(j.state, 'error')
        await sleep(300)
        assert.ok(cut(from).includes('invalid token'), `固定詞彙: ${cut(from)}`)
        assertNoLeak(cut(from), 'checkToken 無效權杖')

        //資料表錯誤原文(含 ERRTXT 與 SECRET)
        fs.writeFileSync(REJECT_FILE, 'on')
        from = out.length
        try {
            r = await fetch(`${apiUrl}/api/checkToken?token=${SECRET}`)
            j = await r.json()
            await sleep(300)
        }
        finally {
            fs.rmSync(REJECT_FILE, { force: true })
        }
        assert.strictEqual(j.state, 'error')
        let s = cut(from)
        assert.ok(s.includes('checkToken inner reject') && s.includes('errType'), `只印錯誤摘要: ${s}`)
        assertNoLeak(s, 'checkToken 資料表錯誤')
        assert.ok(!JSON.stringify(j).includes(ERRTXT), '回應不含後端錯誤原文')
    })

    it('CNL-A03 verifyConn 封鎖分支: 被封鎖之來源 IP(請求之值)不輸出於 console, 只印事件; 請求被拒', async function() {
        this.timeout(60000)
        let from = out.length
        let r = await fetch(`${apiUrl}/api/main`, { method: 'POST', headers: { 'X-Forwarded-For': BLOCK_IP }, body: 'x' })
        assert.ok(r.status >= 400 || (r.headers.get('return-msg') || '') === 'permission denied', `被封鎖之請求被拒: status=${r.status} msg=${r.headers.get('return-msg')}`)
        await sleep(300)
        let s = cut(from)
        assert.ok(s.includes('block ip'), `應印封鎖事件(固定詞彙): ${s}`)
        assertNoLeak(s, 'verifyConn 封鎖')
    })

    it('CNL-A04 RPC createUser 寄信失敗(寄信主機名稱解析失敗, 錯誤原文含識別值): console 只印錯誤摘要, 不含原文、主機、姓名、收件者', async function() {
        this.timeout(120000)
        let from = out.length
        let r = await callRpc('createUser', ['eng', 'zzcnl9317', PW, PW, SECRET, 'zz9317@example.com'])
        assert.strictEqual(r.ok, true, `createUser: ${JSON.stringify(r)}`) //寄信失敗不中斷註冊(ADR-018)
        await sleep(500)
        let s = cut(from)
        assert.ok(s.includes('send verify email error') && s.includes('errType'), `只印錯誤摘要: ${s}`)
        assertNoLeak(s, 'createUser 寄信失敗')
        assert.ok(!s.includes('zz9317@example.com'), `console 不得含收件者: ${s}`)
        assert.ok(!s.includes('getaddrinfo'), `console 不得含錯誤原文: ${s}`)
    })

    //以下 LOG-D6-* 驗同一個後端之 srLog 檔(server log)內容, 規格為主控 dspec〈診斷輸出與遮罩〉D6(規則 R-LOG-03, ADR-111):
    //  可原文: 操作者與目標帳號、來源 IP、使用者主鍵、事件名、結果 key(請求來源之字串須單行化並限長); 以 email / name 查詢之值只給形狀;
    //  後端與資料庫之錯誤原文不寫(只寫 getDiagBriefErr 摘要); 權杖經 maskDiagToken. 作法: 對真後端發請求, 待 w-syslog 落檔後讀 LOG_FD 之檔(每行一筆 JSON)逐筆斷言.
    let kpLangKeys = null //本套件固定之語系 key 全集(結果 key 屬可原文之類別)

    //readLog: 讀 LOG_FD 全部 log 檔, 回 { recs, bad, text }; recs 為各行 JSON, bad 為無法解析之非空行(單行化失敗時, 換行會使一筆 log 變兩行)
    function readLog() {
        let text = ''
        for (let f of fs.readdirSync(LOG_FD)) {
            text += fs.readFileSync(path.join(LOG_FD, f), 'utf8')
        }
        let recs = []
        let bad = []
        for (let ln of text.split(/\r?\n/)) {
            if (ln === '') {
                continue
            }
            try {
                recs.push(JSON.parse(ln))
            }
            catch (err) {
                bad.push(ln)
            }
        }
        return { recs, bad, text }
    }

    //waitLog: 輪詢至有符合 pred 之紀錄(以事件為同步點, 不以固定延時; w-syslog 之寫檔為非同步), 回符合之紀錄陣列; 逾時回目前之空陣列並使斷言失敗
    async function waitLog(pred, label) {
        let t0 = Date.now()
        let hit = []
        while (Date.now() - t0 < 20000) {
            hit = readLog().recs.filter(pred)
            if (hit.length > 0) {
                return hit
            }
            await sleep(100)
        }
        assert.fail(`逾時未見 srLog 紀錄: ${label}`)
    }

    //maskTk: 權杖之遮罩形式(M 契約, 與 wsemi maskDiagToken 之規格同; 此處自寫以獨立驗證輸出): 取 k=min(4, floor(n/8)), k=0 只給長度, 否則前 k 後 k 加長度
    let maskTk = (s) => {
        let k = Math.min(4, Math.floor(s.length / 8))
        return k === 0 ? `(len=${s.length})` : `${s.slice(0, k)}...${s.slice(-k)}(len=${s.length})`
    }

    it('LOG-D6-01 帳號含換行與雙向字元: 登入事件之 account 為單行化後之原文(換行收斂成空白、雙向字元換成 ?), 每筆 log 仍為單行 JSON, 不被偽造出另一筆', async function() {
        this.timeout(60000)
        kpLangKeys = new Set()
        let { default: procLang } = await import('../server/procLang.mjs')
        let kp = procLang()
        for (let d of Object.values(kp)) {
            for (let k of Object.keys(d)) {
                kpLangKeys.add(k)
            }
        }
        //account 含換行、U+202E(雙向覆寫)與一段偽造之 JSON 記錄文字
        let acc = 'adm\nin\u{202e}x{"event":"forged-by-account"}'
        let r = await callRpc('loginByAccountAndPassword', ['eng', acc, PW])
        assert.strictEqual(r.ok, false, '不存在之帳號登入失敗')
        let want = 'adm in?x{"event":"forged-by-account"}'
        let before = await waitLog((o) => o.event === 'kpfun-loginByAccountAndPassword-before' && o.account === want, 'login before(account 單行化)')
        assert.strictEqual(before.length, 1)
        let err1 = await waitLog((o) => o.event === 'kpfun-loginByAccountAndPassword-error' && o.account === want, 'login error')
        //結果 key 屬可原文: 為本套件之語系 key
        assert.ok(kpLangKeys.has(err1[0].msg), `msg 應為語系 key: ${err1[0].msg}`)
        let { recs, bad, text } = readLog()
        assert.deepStrictEqual(bad, [], 'account 之換行不得使一筆 log 斷成兩行')
        assert.ok(!recs.some((o) => o.event === 'forged-by-account'), 'account 內之 JSON 不得成為獨立之紀錄')
        assert.ok(!text.includes('\u{202e}'), 'log 不得含雙向覆寫字元')
    })

    it('LOG-D6-02 過長之帳號: 登入事件之 account 限長 256 字元並接 ...(完整帳號不入 log)', async function() {
        this.timeout(60000)
        let acc = `LA${'q'.repeat(5000)}`
        let r = await callRpc('loginByAccountAndPassword', ['eng', acc, PW])
        assert.strictEqual(r.ok, false)
        let want = `${acc.slice(0, 256)}...`
        let hit = await waitLog((o) => o.event === 'kpfun-loginByAccountAndPassword-before' && o.account === want, 'login before(account 限長)')
        assert.strictEqual(hit[0].account.length, 259)
        assert.ok(!readLog().text.includes('q'.repeat(300)), '超過上限之部分不得入 log')
    })

    it('LOG-D6-03 以 email / name 查詢: 兩個入口(kpfun 與 HTTP)之 value 皆只給形狀 (string), 完整 email 與姓名不入 log; 以 account 查詢則照記', async function() {
        this.timeout(60000)
        let EM = 'zz-lookup-6025@example.com'
        let NM = 'Zz Lookup Name 6025'
        //記錄先於白名單與權杖檢查寫出(R-QKEY-01), 故以無效權杖即可觸發
        await callRpc('getUserInfor', ['no-such-token', 'email', EM])
        await callRpc('getUserInfor', ['no-such-token', 'name', NM])
        await callRpc('getUserInfor', ['no-such-token', 'account', 'acc-lookup-6025'])
        await fetch(`${apiUrl}/api/getSsoUserInfor?token=no-such-token&key=email&value=${encodeURIComponent(EM)}`)
        await fetch(`${apiUrl}/api/getSsoUserInfor?token=no-such-token&key=name&value=${encodeURIComponent(NM)}`)
        let isRec = (ev, key, value) => (o) => o.event === ev && o.key === key && o.value === value
        for (let ev of ['kpfun-getUserInfor', 'api/getSsoUserInfor']) {
            await waitLog(isRec(ev, 'email', '(string)'), `${ev} email 之 value 為形狀`)
            await waitLog(isRec(ev, 'name', '(string)'), `${ev} name 之 value 為形狀`)
        }
        await waitLog(isRec('kpfun-getUserInfor', 'account', 'acc-lookup-6025'), 'account 之 value 照記')
        let text = readLog().text
        assert.ok(!text.includes(EM), 'log 不得含查詢之 email')
        assert.ok(!text.includes(NM), 'log 不得含查詢之姓名')
    })

    it('LOG-D6-04 後端資料庫錯誤(Error 與字串型, 原文含欄位值與識別值): 於各出口逐一注入(其前之檢查照常通過), 登入失敗之 msg、HTTP 之 api-error、kpfun 之 kpfun-error 皆為精確之摘要 (Error) 或 (string), 錯誤原文不入 log', async function() {
        this.timeout(180000)
        //inject: 寫開關檔(模式, 見 test/tools/srvConsoleLeak.mjs)後執行 fn, 結束必移除
        let inject = async (mode, fn) => {
            fs.writeFileSync(REJECT_FILE, mode)
            try {
                return await fn()
            }
            finally {
                fs.rmSync(REJECT_FILE, { force: true })
            }
        }
        //waitNext: 等至有符合 pred 之紀錄, 且其後有符合 pred2 之紀錄(請求逐一等待完成, w-syslog 依序寫檔; 以先後取出同一請求所產生之紀錄), 回後者
        let waitNext = async (pred, pred2, label) => {
            let t0 = Date.now()
            while (Date.now() - t0 < 20000) {
                let recs = readLog().recs
                let i = recs.findIndex(pred)
                if (i >= 0) {
                    let o = recs.slice(i + 1).find(pred2)
                    if (o) {
                        return o
                    }
                }
                await sleep(100)
            }
            assert.fail(`逾時未見 srLog 紀錄: ${label}`)
        }
        let stamp = Date.now()
        //帳號只含字母: 密碼政策(consecutiveCharsMinMatch=2)禁止密碼含帳號之連續 2 字元, 帳號含時間戳數字時偶爾與 PW 之 87、76、65 相撞而註冊被拒; 數字改以 a～j 代換
        let tag = String(stamp).replace(/\d/g, (d) => 'abcdefghij'[Number(d)])
        let ACC = `zzexit${tag}`
        let n0 = readLog().recs.length //本案之前已有之紀錄筆數(各摘要之筆數只計本案新增者)

        //前置: 以真註冊建立一個使用者(帳號存在, 其後之登入才會通過封鎖檢查而走到查使用者之第二道資料庫存取)
        let rc = await callRpc('createUser', ['eng', ACC, PW, PW, 'Name Exit 6025', 'zz-exit-6025@example.com'])
        assert.strictEqual(rc.ok, true, `前置註冊: ${JSON.stringify(rc)}`)

        //出口一: RPC 登入 — users.select({ account })(procCore.loginByAccountAndPassword)reject; 封鎖檢查之查詢(另含 isActive)照常通過, 故 msg 與 kpfun-error 皆源於資料庫錯誤
        for (let [mode, want] of [['login-error', '(Error)'], ['login-string', '(string)']]) {
            let r = await inject(mode, () => callRpc('loginByAccountAndPassword', ['eng', ACC, PW]))
            assert.strictEqual(r.ok, false, `${mode}: 登入失敗`)
            let o = await waitNext((x) => x.event === 'kpfun-loginByAccountAndPassword-error' && x.account === ACC && x.msg === want, (x) => x.event === 'kpfun-error' && x.fun === 'loginByAccountAndPassword', `${mode}: login error 之 msg 為 ${want}`)
            assert.strictEqual(o.key, want, `${mode}: kpfun-error.key 為 ${want}(登入回前端之 reject 值不改, log 只寫摘要)`)
        }

        //出口二: HTTP 登出 — tokens.select 為第一道資料庫存取, reject 後 api-error.key 為摘要
        for (let [mode, want] of [['tokens-error', '(Error)'], ['tokens-string', '(string)']]) {
            let T = `SYNTH-LGO-${mode}-${stamp}-bb`
            await inject(mode, () => fetch(`${apiUrl}/api/logoutSsoUser?token=${T}`))
            let o = await waitNext((x) => x.event === 'api/logoutSsoUser' && x.token === maskTk(T), (x) => x.event === 'api-error', `${mode}: HTTP 登出之 api-error`)
            assert.strictEqual(o.key, want, `${mode}: api-error.key 為 ${want}`)
        }

        //出口三: RPC 註冊 — users.select 第一道即 reject, kpfun-error.key 為摘要
        for (let [mode, want] of [['on', '(Error)'], ['on-string', '(string)']]) {
            let acc = `zzexitc${mode === 'on' ? 'x' : 'y'}${tag}`
            await inject(mode, () => callRpc('createUser', ['eng', acc, PW, PW, 'Name Exit 6025', `zz-exit-${mode.length}-6025@example.com`]))
            let o = await waitNext((x) => x.event === 'kpfun-createUser' && x.account === acc, (x) => x.event === 'kpfun-error' && x.fun === 'createUser', `${mode}: createUser 之 kpfun-error`)
            assert.strictEqual(o.key, want, `${mode}: createUser 之 kpfun-error.key 為 ${want}`)
        }

        let { recs, bad, text } = readLog()
        assert.deepStrictEqual(bad, [], '每筆 log 皆為單行 JSON')
        //結果 key 欄(api-error.key、kpfun-error.key、login msg)皆為語系 key、摘要或本套件之固定詞彙, 無一含錯誤原文
        let isBrief = (v) => typeof v === 'string' && (kpLangKeys.has(v) || /^\(\w+( [\w-]+)?\)$/.test(v) || /^[A-Za-z][\w ./-]{0,60}$/.test(v))
        for (let o of recs) {
            if (o.event === 'api-error' || o.event === 'kpfun-error') {
                assert.ok(isBrief(o.key), `${o.event}.key 為語系 key 或摘要: ${o.key}`)
            }
            if (o.event === 'kpfun-loginByAccountAndPassword-error') {
                assert.ok(isBrief(o.msg), `login error 之 msg 為語系 key 或摘要: ${o.msg}`)
            }
        }
        for (let x of [ERRTXT, SECRET, SECRET.toLowerCase(), 'driver failed', 'zz-exit-6025@example.com', 'Name Exit 6025']) {
            assert.ok(!text.includes(x), `srLog 不得含 ${x}`)
        }
        //各摘要各恰一筆(兩種型別 × 三個出口, 每個出口一筆; 不被前面之案之記錄混淆)
        let cnt = (ev, key, fun) => recs.slice(n0).filter((o) => o.event === ev && o.key === key && (fun === undefined || o.fun === fun)).length
        assert.strictEqual(cnt('kpfun-error', '(Error)', 'loginByAccountAndPassword'), 1)
        assert.strictEqual(cnt('kpfun-error', '(string)', 'loginByAccountAndPassword'), 1)
        assert.strictEqual(cnt('kpfun-error', '(Error)', 'createUser'), 1)
        assert.strictEqual(cnt('kpfun-error', '(string)', 'createUser'), 1)
        assert.strictEqual(cnt('api-error', '(Error)'), 1)
        assert.strictEqual(cnt('api-error', '(string)'), 1)
    })

    it('LOG-D6-05 重複之 token 參數(?token=a&token=b): 逐元素遮罩, 兩個權杖之完整值皆不入 log', async function() {
        this.timeout(60000)
        let stamp = Date.now()
        let A1 = `SYNTH-ARR1-${stamp}-bbbb`
        let A2 = `SYNTH-ARR2-${stamp}-cccc`
        await fetch(`${apiUrl}/api/checkToken?token=${A1}&token=${A2}`)
        let hit = await waitLog((o) => o.event === 'api/checkToken' && Array.isArray(o.token) && o.token.length === 2 && o.token[0] === maskTk(A1), 'api/checkToken 之陣列 token')
        assert.deepStrictEqual(hit[0].token, [maskTk(A1), maskTk(A2)])
        let text = readLog().text
        assert.ok(!text.includes(A1) && !text.includes(A2), 'log 不得含陣列 token 之完整值')
    })

    it('LOG-D6-06 可原文之類別: 來源 IP 與事件名照記(verifyConn.ip); 密碼不入 log; 全部紀錄皆為單行 JSON', async function() {
        let { recs, bad, text } = readLog()
        assert.deepStrictEqual(bad, [], '每筆 log 皆為單行 JSON')
        //spec(D6): 來源 IP 可原文(被封鎖之 IP 於 CNL-A03 以 X-Forwarded-For 送入)
        assert.ok(recs.some((o) => o.event === 'verifyConn' && o.ip === BLOCK_IP), 'verifyConn 之 ip 為原文')
        assert.ok(!text.includes(PW), '密碼不得入 log')
        assert.ok(!text.includes('cnl-smtp-pw-unused'), '寄信密碼不得入 log')
    })

    it('LOG-D6-07 統計不受 log 格式改變影響(規格 Part 3): 舊格式檔與真後端寫出之新格式檔混放同一資料夾, staIp / staToken / staUserAccountLogin 之各鍵筆數 = 舊檔已知筆數 + 新檔(以另一路徑逐筆重算)筆數', async function() {
        this.timeout(120000)
        let { default: staToken } = await import('../server/staLogs/staToken.mjs')
        let { default: staIp } = await import('../server/staLogs/staIp.mjs')
        let { default: staUserAccountLogin } = await import('../server/staLogs/staUserAccountLogin.mjs')
        let { clearCache } = await import('../server/staLogs/staLogsCore.mjs')
        let { default: dayjs } = await import('dayjs')
        let FD = path.join(TMP, 'logs-mixed')
        fs.rmSync(FD, { recursive: true, force: true })
        fs.mkdirSync(FD, { recursive: true })
        for (let f of fs.readdirSync(LOG_FD)) {
            fs.copyFileSync(path.join(LOG_FD, f), path.join(FD, f))
        }
        //舊格式檔: 本次改版前之寫法(token 之 (len=N) 遮罩、origin 帶路徑、msg 為錯誤原文); 統計只讀 event / time / userId / ip 四欄, 其餘欄位之寫法不得影響結果
        let tOld = Date.now() - 3 * 3600 * 1000
        let rec = (dt, o) => JSON.stringify({ level: 30, time: tOld + dt, pid: 1, hostname: 'h', ...o })
        let oldLines = [
            rec(1, { event: 'verifyConn', origin: 'https://app.example.com/app/index.html', referer: 'https://app.example.com/app/', ip: '10.20.30.1' }),
            rec(2, { event: 'verifyConn', origin: 'https://app.example.com/app/index.html', referer: 'https://app.example.com/app/', ip: '10.20.30.1' }),
            rec(3, { event: 'verifyConn', ip: '10.20.30.2' }),
            rec(4, { event: 'fun-checkToken', token: 'abcd...wxyz(len=36)', userId: 'id-old-1' }),
            rec(5, { event: 'fun-checkToken', token: 'abcd...wxyz(len=36)', userId: 'id-old-1' }),
            rec(6, { event: 'fun-checkToken', token: 'efgh...stuv(len=36)', userId: 'id-old-2' }),
            rec(7, { event: 'kpfun-loginByAccountAndPassword-before', account: 'old-acc-1' }),
            rec(8, { event: 'kpfun-loginByAccountAndPassword-before', account: 'old-acc-2' }),
            rec(9, { event: 'kpfun-loginByAccountAndPassword-before', account: 'old-acc-3' }),
            rec(10, { event: 'kpfun-loginByAccountAndPassword-before', account: 'old-acc-4' }),
            rec(11, { event: 'kpfun-loginByAccountAndPassword-success', account: 'old-acc-1' }),
            rec(12, { event: 'kpfun-loginByAccountAndPassword-error', account: 'old-acc-2', msg: 'SequelizeUniqueConstraintError: Validation error: email=old@example.com' }),
            rec(13, { event: 'kpfun-loginByAccountAndPassword-error', account: 'old-acc-3', msg: 'errorAccountOrPassword' }),
            rec(14, { event: 'api-error', key: 'Error: connect ECONNREFUSED 10.0.0.9:5432' }), //非統計事件(含錯誤原文之舊寫法)須被忽略
        ]
        fs.writeFileSync(path.join(FD, `${dayjs(tOld).format('YYYY-MM-DDTHH')}.log`), oldLines.join('\n') + '\n', 'utf8')
        //新格式紀錄(真後端寫出)之各鍵筆數, 以另一路徑(直接解析 log JSON)重算
        let { recs } = readLog()
        let now = Date.now()
        let tally = (ev, key) => {
            let kp = new Map()
            for (let o of recs) {
                if (o.event === ev && typeof o.time === 'number' && o.time > now - 24 * 3600 * 1000 && o.time <= now) {
                    let k = String(o[key])
                    kp.set(k, (kp.get(k) || 0) + 1)
                }
            }
            return kp
        }
        let nIpNew = tally('verifyConn', 'ip')
        let nTkNew = tally('fun-checkToken', 'userId')
        let nBf = [...tally('kpfun-loginByAccountAndPassword-before', 'event').values()].reduce((a, b) => a + b, 0)
        let nOk = [...tally('kpfun-loginByAccountAndPassword-success', 'event').values()].reduce((a, b) => a + b, 0)
        let nEr = [...tally('kpfun-loginByAccountAndPassword-error', 'event').values()].reduce((a, b) => a + b, 0)
        assert.ok(nIpNew.get(BLOCK_IP) >= 1, '新格式檔須含 verifyConn(來源 IP 原文), 否則混合統計為空洞')
        assert.ok(nBf >= 2 && nEr >= 2, '新格式檔須含登入事件(LOG-D6-01、02 之 before / error)')
        //統計(1 日窗, 小時桶; 逐桶累加為整窗各鍵筆數)
        clearCache()
        let opt = { fdLog: FD, timeNow: now }
        let sumKp = (rs) => {
            let kp = new Map()
            for (let r of rs) {
                for (let k of Object.keys(r.data)) {
                    if (k !== 'count') {
                        kp.set(k, (kp.get(k) || 0) + r.data[k])
                    }
                }
            }
            return kp
        }
        let sumKey = (rs, key) => rs.reduce((a, r) => a + r.data[key], 0)
        let merge = (oldKp, newKp) => {
            let m = new Map(newKp)
            for (let [k, v] of oldKp) {
                m.set(k, (m.get(k) || 0) + v)
            }
            return m
        }
        let toObj = (m) => Object.fromEntries([...m.entries()].sort())
        let rsIp = await staIp(1, 'hr', opt)
        let rsTk = await staToken(1, 'hr', opt)
        let rsLg = await staUserAccountLogin(1, 'hr', opt)
        let oldIp = new Map([['10.20.30.1', 2], ['10.20.30.2', 1]])
        let oldTk = new Map([['id-old-1', 2], ['id-old-2', 1]])
        assert.deepStrictEqual(toObj(sumKp(rsIp)), toObj(merge(oldIp, nIpNew)), 'ip 各鍵筆數 = 舊 + 新')
        assert.deepStrictEqual(toObj(sumKp(rsTk)), toObj(merge(oldTk, nTkNew)), 'userId 各鍵筆數 = 舊 + 新')
        assert.strictEqual(sumKey(rsIp, 'count'), 3 + [...nIpNew.values()].reduce((a, b) => a + b, 0), 'ip 總數')
        assert.strictEqual(sumKey(rsTk, 'count'), 3 + [...nTkNew.values()].reduce((a, b) => a + b, 0), 'token 總數')
        assert.strictEqual(sumKey(rsLg, 'attempt'), 4 + nBf, '登入 attempt = 舊 4 + 新')
        assert.strictEqual(sumKey(rsLg, 'success'), 1 + nOk, '登入 success = 舊 1 + 新')
        assert.strictEqual(sumKey(rsLg, 'error'), 2 + nEr, '登入 error = 舊 2 + 新')
        //舊檔之筆數確實落在舊檔所屬之桶(三小時前), 新檔之筆數落在現在所屬之桶: 兩種格式各被計入, 非只算到其一
        let bOld = rsIp.find((r) => r.data['10.20.30.1'] === 2)
        assert.ok(bOld, '舊格式檔之 ip 應計入其所屬時間桶')
        assert.ok(rsIp.slice(-2).some((r) => r.data[BLOCK_IP] >= 1), '新格式檔之 ip 應計入現在所屬之桶(跨整點時為其前一桶)')
        fs.rmSync(FD, { recursive: true, force: true })
    })

    it('CNL-A05 全程對照: 後端 stdout / stderr 自啟動起全文不含識別值、後端錯誤原文與被封鎖之 IP', async function() {
        assertNoLeak(out, '全文')
    })

})
