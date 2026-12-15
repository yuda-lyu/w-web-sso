//staLogsCore golden / 快取 / 併發 / 失敗路徑 單元測試
//對應需求 (tmp/validate-plan.md R01–R12; 契約: 改造前三支掃描器之輸出語意):
//  fixture: test/staLogs-golden/logs/ (由 test/staLogs-golden/gen-expected.mjs 確定性產生, 173 檔)
//  expected: test/staLogs-golden/expected-{hr,day}.json —— 以「改造前」(git 5d341b8^) 之
//            test/staLogs-golden/legacy/{staToken,staIp,staUserAccountLogin}.mjs
//            在假時鐘 FIXED=1788150896789 (2026-08-31 12:34:56.789 +08:00) 下產出, 為本測試之真理來源
//            唯一之刻意差異 (R-STA-01, ADR-102; 2026-11-03): 輸出以「現在」所屬桶為上界, legacy 多出之未來時間桶 (fixture 之 7.7.7.7 行) 於產出時剔除 (gen-expected.mjs 之 dropFuture)
//  重產方式: node test/staLogs-golden/gen-expected.mjs fixture
//            → node --import ./test/staLogs-golden/fakeDate.mjs test/staLogs-golden/gen-expected.mjs expected
import './staLogs-golden/setTz.mjs'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import ot from 'dayjs'
import staToken from '../server/staLogs/staToken.mjs'
import staIp from '../server/staLogs/staIp.mjs'
import staUserAccountLogin from '../server/staLogs/staUserAccountLogin.mjs'
import staTokenWk from '../server/staLogs/staToken.callWorker.mjs'
import staIpWk from '../server/staLogs/staIp.callWorker.mjs'
import staUserAccountLoginWk from '../server/staLogs/staUserAccountLogin.callWorker.mjs'
import { staLogs, scanFiles, scanFile, genPlan, clearCache, getCacheSize } from '../server/staLogs/staLogsCore.mjs'
import { runWorker, staLogs as staLogsWk } from '../server/staLogs/staLogsCore.callWorker.mjs'
import srLogInit from '../server/srLog.mjs'
import procStaInfor from '../server/procStaInfor.mjs'
import { mkEnvSso } from './tools/unitEnv.mjs'


let __dirname = path.dirname(fileURLToPath(import.meta.url))
let fdGolden = path.resolve(__dirname, 'staLogs-golden')
let fdLog = path.join(fdGolden, 'logs')
//測試中介資料一律落 test/_tmp/ (gitignore, after() 清除), 不落專案 ./tmp/ (AI 代理暫存區, 隨時會被整個清除)
let fdCopy = path.resolve(__dirname, '_tmp', 'golden-copy') //快取/失敗路徑測試用之可寫副本
let fdTmp = path.resolve(__dirname, '_tmp', 'golden-tmp')

let FIXED = 1788150896789
let T_START = FIXED - 7 * 86400000

let expectedHr = JSON.parse(fs.readFileSync(path.join(fdGolden, 'expected-hr.json'), 'utf8'))
let expectedDay = JSON.parse(fs.readFileSync(path.join(fdGolden, 'expected-day.json'), 'utf8'))

function sumKey(rs, key) {
    return rs.reduce((a, r) => a + (r.data[key] || 0), 0)
}

function copyDir(src, dst) {
    fs.rmSync(dst, { recursive: true, force: true })
    fs.mkdirSync(dst, { recursive: true })
    for (let fn of fs.readdirSync(src)) {
        fs.copyFileSync(path.join(src, fn), path.join(dst, fn))
    }
}

//以 spy 包住 scanFiles, 記錄每次呼叫之檔名清單
function makeSpy() {
    let calls = []
    let fn = async (files, tStartMs, fmt) => {
        calls.push(files.map((f) => f.name))
        return scanFiles(files, tStartMs, fmt)
    }
    return { calls, fn }
}


describe('unit-staLogs-golden', function() {
    this.timeout(300000)

    before(function() {
        assert.strict.equal(new Date().getTimezoneOffset(), -480, '本測試需於 Asia/Taipei 時區執行 (setTz.mjs 已設 TZ)')
        clearCache()
    })

    after(function() {
        fs.rmSync(fdCopy, { recursive: true, force: true })
        fs.rmSync(fdTmp, { recursive: true, force: true })
        //測完即刪: test/_tmp/ 本身若已空也移除 (其他測試可能同時使用, 非空則留)
        try {
            let d = path.dirname(fdTmp)
            if (fs.existsSync(d) && fs.readdirSync(d).length === 0) fs.rmdirSync(d)
        }
        catch (err) { /* ignore */ }
        clearCache()
    })


    //GOLD-001 (R01, R-STA-01): hr 輸出與舊實作 expected 深比較 (token / ip / login 皆 169 桶; legacy 之 ip 為 170 桶, 多出之未來時間桶 2026-09-01T13 已於 expected 剔除)
    //  fixture 確含該未來行 (7.7.7.7, FIXED 之隔日 13 時), 且現在所屬桶 (2026-08-31T12) 內有晚於 FIXED 之紀錄 (須保留, 見 expected 之該桶計數)
    it('GOLD-001-hr-outputs-deep-equal-legacy-expected', async function() {
        clearCache()
        assert.ok(fs.readFileSync(path.join(fdLog, '2026-08-31T12.log'), 'utf8').includes('"ip":"7.7.7.7"'), 'fixture 須含未來時間行, 否則上界斷言為空洞')
        let opt = { fdLog, timeNow: FIXED }
        let token = await staToken(7, 'hr', opt)
        let ip = await staIp(7, 'hr', opt)
        let login = await staUserAccountLogin(7, 'hr', opt)
        assert.deepStrictEqual(token, expectedHr.token, 'staToken hr 應與舊實作 expected 一致')
        assert.deepStrictEqual(ip, expectedHr.ip, 'staIp hr 應與舊實作 expected 一致')
        assert.deepStrictEqual(login, expectedHr.login, 'staUserAccountLogin hr 應與舊實作 expected 一致')
        //R-STA-01: 最末桶為現在所屬桶, 無晚於它之桶
        for (let rs of [token, ip, login]) {
            assert.strict.equal(rs.length, 169)
            assert.strict.equal(rs[rs.length - 1].time, '2026-08-31T12')
        }
    })


    //GOLD-002 (R01, R-STA-01): day 輸出與舊實作 expected 深比較 (legacy 之 ip 多出之未來時間桶 2026-09-01 已於 expected 剔除)
    it('GOLD-002-day-outputs-deep-equal-legacy-expected', async function() {
        clearCache()
        let opt = { fdLog, timeNow: FIXED }
        let token = await staToken(7, 'day', opt)
        let ip = await staIp(7, 'day', opt)
        let login = await staUserAccountLogin(7, 'day', opt)
        assert.deepStrictEqual(token, expectedDay.token)
        assert.deepStrictEqual(ip, expectedDay.ip)
        assert.deepStrictEqual(login, expectedDay.login)
        for (let rs of [token, ip, login]) {
            assert.strict.equal(rs.length, 8)
            assert.strict.equal(rs[rs.length - 1].time, '2026-08-31')
        }
    })


    //GOLD-003 (R02): ISO 字串 time (非 w-syslog 來源) 仍以 dayjs 解析計入; 'garbage' time 不計入; tStart 恰等不計、+1ms 計
    it('GOLD-003-iso-string-time-counted-garbage-and-boundary-excluded', async function() {
        let ip = await staIp(7, 'hr', { fdLog, timeNow: FIXED })
        assert.strict.equal(sumKey(ip, '9.9.9.9'), 1, 'ISO 字串 time 之 verifyConn 應計入 1 筆')
        assert.strict.equal(sumKey(ip, '8.8.8.8'), 0, 'time 為 garbage 之行不計入')
        assert.strict.equal(sumKey(ip, '1.1.1.1'), 1, '恰等 tStart 不計, tStart+1ms 計 → 1 筆')
        assert.strict.equal(sumKey(ip, '7.7.7.7'), 0, '未來時間桶不輸出 (R-STA-01; 修前為 1: 以聯集保留)')
    })


    //GOLD-004 (R07): 無 time 之行不計入任何桶 (刻意差異: 舊實作 ot(undefined) 視為 now 計入當前桶)
    it('GOLD-004-line-without-time-not-counted', async function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
        fs.mkdirSync(fdTmp, { recursive: true })
        let t = ot(FIXED).subtract(3, 'hour')
        let lines = [
            JSON.stringify({ level: 30, event: 'fun-checkToken', userId: 'no-time' }),
            JSON.stringify({ level: 30, time: t.valueOf(), event: 'fun-checkToken', userId: 'has-time' }),
        ]
        fs.writeFileSync(path.join(fdTmp, t.format('YYYY-MM-DDTHH') + '.log'), lines.join('\n') + '\n')
        let token = await staToken(7, 'hr', { fdLog: fdTmp, timeNow: FIXED })
        assert.strict.equal(sumKey(token, 'no-time'), 0, '無 time 之行不計入')
        assert.strict.equal(sumKey(token, 'has-time'), 1)
        assert.strict.equal(sumKey(token, 'count'), 1)
    })


    //GOLD-005 (R12): timeInterval 非法值一律視同 'hr' (fmt 與 unit 一致)
    it('GOLD-005-invalid-timeInterval-treated-as-hr', async function() {
        let plan = genPlan(7, 'xx', { fdLog, timeNow: FIXED })
        assert.strict.equal(plan.timeInterval, 'hr')
        assert.strict.equal(plan.fmt, 'YYYY-MM-DDTHH')
        assert.strict.equal(plan.unit, 'hour')
        assert.strict.equal(plan.kpTime.length, 169)
        let token = await staToken(7, 'xx', { fdLog, timeNow: FIXED })
        assert.deepStrictEqual(token, expectedHr.token, '非法 timeInterval 輸出應等同 hr')
    })


    //GOLD-006 (R04): hr 與 day 交替呼叫, 快取依 fmt 分開 (桶標籤依 fmt 產生, 不可互用); 兩者輸出各自等於 expected
    //  殷鑑: 首版快取只以 fdLog 為鍵, day 之彙總被 hr 沿用 → hr 桶全為 0 (由本測試前身 GOLD-005 抓到)
    it('GOLD-006-hr-and-day-caches-are-separate', async function() {
        clearCache()
        let opt = { fdLog, timeNow: FIXED }
        let d1 = await staToken(7, 'day', opt)
        let h1 = await staToken(7, 'hr', opt)
        let d2 = await staIp(7, 'day', opt)
        let h2 = await staIp(7, 'hr', opt)
        assert.deepStrictEqual(d1, expectedDay.token)
        assert.deepStrictEqual(h1, expectedHr.token)
        assert.deepStrictEqual(d2, expectedDay.ip)
        assert.deepStrictEqual(h2, expectedHr.ip)
        assert.strict.equal(getCacheSize(fdLog, 'hr'), 171)
        assert.strict.equal(getCacheSize(fdLog, 'day'), 173, 'day fmt 之檔名層窗過濾以日期比較, 08-24T10/T11 兩檔保留 (行內窗判斷仍剔除其內容)')
    })


    //GOLD-010 (R03/R04): 第一次全掃; 第二次 (同 now, 檔案未變) 只重掃邊界檔 (minTimeMs ≤ tStart 之檔)
    it('GOLD-010-second-call-rescans-only-boundary-file', async function() {
        clearCache()
        let spy = makeSpy()
        let opt = { fdLog, timeNow: FIXED, scanFiles: spy.fn }
        let r1 = await staLogs(7, 'hr', opt)
        let r2 = await staLogs(7, 'hr', opt)
        assert.strict.equal(spy.calls.length, 2)
        assert.strict.equal(spy.calls[0].length, r1.stat.nFiles, '第一次應掃全部窗內檔')
        assert.strict.equal(r1.stat.nFiles, 171, '窗內檔 = 169 hr 檔 + day 檔 + 非 ISO 檔 (窗外 2 檔已剔)')
        assert.deepStrictEqual(spy.calls[1], ['2026-08-24T12.log'], '第二次只重掃邊界檔')
        assert.strict.equal(r2.stat.nCached, 170)
        assert.deepStrictEqual(r2.token, r1.token)
        assert.deepStrictEqual(r2.ip, r1.ip)
        assert.deepStrictEqual(r2.login, r1.login)
        assert.deepStrictEqual(r2.token, expectedHr.token, '快取路徑輸出仍等於 expected')
    })


    //GOLD-011 (R04): 封閉檔被補寫 (size/mtime 變) → 重掃該檔且計數反映新行
    it('GOLD-011-modified-closed-file-is-rescanned', async function() {
        copyDir(fdLog, fdCopy)
        clearCache()
        let spy = makeSpy()
        let opt = { fdLog: fdCopy, timeNow: FIXED, scanFiles: spy.fn }
        let r1 = await staLogs(7, 'hr', opt)
        let fn = '2026-08-27T03.log'
        let t = ot('2026-08-27T03:30:00')
        fs.appendFileSync(path.join(fdCopy, fn), JSON.stringify({ level: 30, time: t.valueOf(), event: 'verifyConn', ip: '5.5.5.5' }) + '\n')
        let r2 = await staLogs(7, 'hr', opt)
        assert.ok(spy.calls[1].includes(fn), '被補寫之封閉檔應重掃')
        assert.ok(spy.calls[1].includes('2026-08-24T12.log'), '邊界檔照常重掃')
        assert.strict.equal(spy.calls[1].length, 2)
        assert.strict.equal(sumKey(r2.ip, '5.5.5.5'), 1)
        assert.strict.equal(sumKey(r2.ip, 'count'), sumKey(r1.ip, 'count') + 1)
    })


    //GOLD-012 (R04): now 前進 → 窗移動: 舊邊界檔被檔名層剔除、新邊界檔 (minTimeMs ≤ tStart) 重掃; 快取路徑輸出 = 無快取全掃
    it('GOLD-012-window-advance-cached-equals-fresh', async function() {
        copyDir(fdLog, fdCopy)
        clearCache()
        let spy = makeSpy()
        let now2 = FIXED + 2 * 3600000 //2026-08-31 14:34:56.789 → tStart 2026-08-24 14:34:56.789
        await staLogs(7, 'hr', { fdLog: fdCopy, timeNow: FIXED, scanFiles: spy.fn })
        let rCached = await staLogs(7, 'hr', { fdLog: fdCopy, timeNow: now2, scanFiles: spy.fn })
        let rFresh = await staLogs(7, 'hr', { fdLog: fdCopy, timeNow: now2, useCache: false })
        assert.deepStrictEqual(spy.calls[1], ['2026-08-24T14.log'], '窗前進後只重掃新邊界檔')
        assert.deepStrictEqual(rCached.token, rFresh.token)
        assert.deepStrictEqual(rCached.ip, rFresh.ip)
        assert.deepStrictEqual(rCached.login, rFresh.login)
        assert.strict.equal(rCached.token[0].time, '2026-08-24T14')
    })


    //GOLD-013 (R04): cleanLogs 刪舊檔 → 快取項淘汰, 輸出 = 全掃
    it('GOLD-013-deleted-file-evicted-from-cache', async function() {
        copyDir(fdLog, fdCopy)
        clearCache()
        let opt = { fdLog: fdCopy, timeNow: FIXED }
        await staLogs(7, 'hr', opt)
        let n1 = getCacheSize(fdCopy, 'hr')
        fs.rmSync(path.join(fdCopy, '2026-08-25T00.log'))
        let rCached = await staLogs(7, 'hr', opt)
        let rFresh = await staLogs(7, 'hr', { ...opt, useCache: false })
        assert.strict.equal(getCacheSize(fdCopy, 'hr'), n1 - 1, '刪除之檔應自快取淘汰')
        assert.deepStrictEqual(rCached.token, rFresh.token)
        assert.deepStrictEqual(rCached.ip, rFresh.ip)
    })


    //GOLD-014 (R05): 併發呼叫共用同一 in-flight promise, 只掃一趟
    it('GOLD-014-concurrent-calls-single-flight', async function() {
        clearCache()
        let spy = makeSpy()
        let opt = { fdLog, timeNow: FIXED, scanFiles: spy.fn }
        let p1 = staLogs(7, 'hr', opt)
        let p2 = staLogs(7, 'hr', opt)
        let p3 = staToken(7, 'hr', opt)
        assert.strict.equal(p1, p2, '併發呼叫應回同一 promise')
        let [r1, r2, token] = await Promise.all([p1, p2, p3])
        assert.strict.equal(spy.calls.length, 1, '只掃一趟')
        assert.deepStrictEqual(r1.token, r2.token)
        assert.deepStrictEqual(token, expectedHr.token)
    })


    //GOLD-020 (R06): logs/ 下子資料夾略過, 不 throw, 輸出不變
    it('GOLD-020-subfolder-ignored', async function() {
        copyDir(fdLog, fdCopy)
        fs.mkdirSync(path.join(fdCopy, 'sub'))
        fs.writeFileSync(path.join(fdCopy, 'sub', '2026-08-28T01.log'), JSON.stringify({ level: 30, time: ot('2026-08-28T01:10:00').valueOf(), event: 'verifyConn', ip: '6.6.6.6' }) + '\n')
        clearCache()
        let ip = await staIp(7, 'hr', { fdLog: fdCopy, timeNow: FIXED })
        assert.deepStrictEqual(ip, expectedHr.ip, '子資料夾內容不掃、資料夾項目不致 throw')
        assert.strict.equal(sumKey(ip, '6.6.6.6'), 0)
    })


    //GOLD-021 (R06): 單檔讀取失敗 → 略過該檔 (stat.errors 記錄)、其他檔照常, 且該檔不入快取
    it('GOLD-021-single-file-error-skipped-not-cached', async function() {
        copyDir(fdLog, fdCopy)
        clearCache()
        let warns = []
        let srLog = { warn: (o) => warns.push(o) }
        let badName = '2026-08-25T00.log'
        let scanFilesBad = async (files, tStartMs, fmt) => {
            let fs2 = files.map((f) => (f.name === badName ? { ...f, path: path.join(fdCopy, 'not-exist.log') } : f))
            return scanFiles(fs2, tStartMs, fmt)
        }
        let r = await staLogs(7, 'hr', { fdLog: fdCopy, timeNow: FIXED, scanFiles: scanFilesBad, srLog })
        assert.strict.equal(r.stat.errors.length, 1)
        assert.strict.equal(r.stat.errors[0].name, badName)
        //stat.errors 仍保留原訊息(回傳值不變: 呼叫端與測試可據以診斷; 只有 srLog 之 warn 不寫錯誤原文, D6)
        assert.ok(typeof r.stat.errors[0].err === 'string' && r.stat.errors[0].err.length > 0, 'stat.errors[0].err 保留原訊息')
        assert.strict.equal(warns.length, 1)
        //srLog 之 warn: 恰為 { event, key, name }(檔名為 log 檔案名稱, 可原文), 不含 err 與其他任何鍵, 原訊息之文字亦不入
        assert.deepStrictEqual(warns[0], { event: 'fun-staLogs', key: 'staLogsFileSkipped', name: badName })
        assert.ok(!JSON.stringify(warns[0]).includes(r.stat.errors[0].err), 'warn 不含 stat.errors 之原訊息')
        assert.strict.equal(r.token.length, 169, '其他檔照常, 桶數不變')
        assert.strict.equal(getCacheSize(fdCopy, 'hr'), 170, '失敗檔不入快取 (171-1)')
        //scanFile 對不存在路徑應 reject 而非懸置
        await assert.rejects(scanFile(path.join(fdCopy, 'not-exist.log'), T_START, 'YYYY-MM-DDTHH'))
    })


    //GOLD-022 (D6 第 17 行、外審 sl207): 統計整體失敗(以檔案充作 logFd, 使掃描拋錯)時, 三個統計函數之失敗紀錄 err 只留錯誤類別摘要,
    //  不寫錯誤原文(含路徑); 對外 reject 值(getStaDataFailed)不變
    it('GOLD-022-sta-failed-log-brief-only', async function() {
        let fpFile = fileURLToPath(import.meta.url) //一般檔案: readdir 失敗, 原文含此路徑
        let env = mkEnvSso()
        let pf = procStaInfor(env.woItems, env.p, { srLog: env.srLog, logFd: fpFile })
        let cases = [['getStaIp', 'fun-getStaIp'], ['getStaToken', 'fun-getStaToken'], ['getStaUserAccountLogin', 'fun-getStaUserAccountLogin']]
        for (let [fn, ev] of cases) {
            await assert.rejects(pf[fn](), (e) => e === 'getStaDataFailed', fn)
            let es = env.srLog.logs.error.filter((o) => o.event === ev)
            assert.deepStrictEqual(es, [{ event: ev, key: 'getStaDataFailed', err: '(Error)' }], fn)
        }
        assert.ok(!JSON.stringify(env.srLog.logs).includes('unit-staLogs-golden'), '錯誤原文(含路徑)不得出現在任何 srLog 呼叫')
    })


    //WORKER-001 (R03/R08): worker 版 (procStaInfor 實際使用路徑) 輸出等於 expected
    it('WORKER-001-callWorker-outputs-deep-equal-expected', async function() {
        clearCache()
        let opt = { fdLog, timeNow: FIXED }
        let [token, ip, login] = await Promise.all([
            staTokenWk(7, 'hr', opt),
            staIpWk(7, 'hr', opt),
            staUserAccountLoginWk(7, 'hr', opt),
        ])
        assert.deepStrictEqual(token, expectedHr.token)
        assert.deepStrictEqual(ip, expectedHr.ip)
        assert.deepStrictEqual(login, expectedHr.login)
        //第二次 (只重掃邊界檔) 亦一致
        let token2 = await staTokenWk(7, 'hr', opt)
        assert.deepStrictEqual(token2, expectedHr.token)
    })


    //SRLOG-001 (R10): logNumKeep opt-in; 未給 → 不傳 numKeep (w-syslog 預設); 給錯 → throw; 給正整數 → cleanLogs 依此保留
    it('SRLOG-001-logNumKeep-opt-in', async function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
        fs.mkdirSync(fdTmp, { recursive: true })
        assert.throws(() => srLogInit({ logFd: fdTmp, logInterval: 'hr', logNumKeep: 'abc' }), /logNumKeep/)
        for (let fn of ['2000-01-01T00.log', '2000-01-01T01.log', '2000-01-01T02.log', '2000-01-01T03.log']) {
            fs.writeFileSync(path.join(fdTmp, fn), '')
        }
        let srLog = srLogInit({ logFd: fdTmp, logInterval: 'hr', logNumKeep: 2 })
        srLog.cleanLogs()
        let left = fs.readdirSync(fdTmp).filter((fn) => fn.startsWith('2000-01-01T'))
        assert.deepStrictEqual(left.sort(), ['2000-01-01T02.log', '2000-01-01T03.log'], 'numKeep=2 應只留最新 2 檔 (當前小時檔名更新, 不影響最舊者被刪)')
        await srLog.clear()
        let srLog2 = srLogInit({ logFd: fdTmp, logInterval: 'hr' }) //未給鍵 → 可啟動
        await srLog2.clear()
    })


    //GOLD-030: 檔級快取跨 timeLength: 先以較小 timeLength 查詢 (窄窗, 檔內有行被窗過濾), 再以較大 timeLength 查詢, 結果須與清快取後直接查詢全等
    //  述語對應 ADR-051 修正紀錄 P1: 沿用須同時滿足「彙總完整 (minTimeMs > scanTStartMs)」與「整檔在新窗內」
    it('GOLD-030-cache-not-reused-when-timeLength-widens', async function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
        fs.mkdirSync(fdTmp, { recursive: true })
        //同一檔 (非 ISO 檔名, 不被檔名層窗過濾) 內含 20 天前 5 筆 verifyConn(1.1.1.1) 與 2 天前 3 筆 verifyConn(2.2.2.2)
        let lines = []
        for (let i = 0; i < 5; i++) {
            lines.push(JSON.stringify({ level: 30, time: ot(FIXED).subtract(20, 'day').valueOf() + i * 1000, event: 'verifyConn', ip: '1.1.1.1' }))
        }
        for (let i = 0; i < 3; i++) {
            lines.push(JSON.stringify({ level: 30, time: ot(FIXED).subtract(2, 'day').valueOf() + i * 1000, event: 'verifyConn', ip: '2.2.2.2' }))
        }
        fs.writeFileSync(path.join(fdTmp, 'mixed.log'), lines.join('\n') + '\n')
        clearCache()
        let r7 = await staLogs(7, 'hr', { fdLog: fdTmp, timeNow: FIXED })
        assert.strict.equal(sumKey(r7.ip, '1.1.1.1'), 0)
        assert.strict.equal(sumKey(r7.ip, '2.2.2.2'), 3)
        assert.strict.equal(r7.stat.nScanned, 1)
        //窗變寬: 該檔 minTimeMs (20 天前) > 30 天窗起點, 但掃描時曾被 7 天窗過濾 → 不得沿用, 須重掃
        let r30 = await staLogs(30, 'hr', { fdLog: fdTmp, timeNow: FIXED })
        let r30f = await staLogs(30, 'hr', { fdLog: fdTmp, timeNow: FIXED, useCache: false })
        assert.strict.equal(r30.stat.nScanned, 1, '窗變寬時不得沿用窄窗彙總')
        assert.strict.equal(sumKey(r30.ip, '1.1.1.1'), 5)
        assert.strict.equal(sumKey(r30.ip, '2.2.2.2'), 3)
        assert.deepStrictEqual(r30.ip, r30f.ip)
        //窗變寬後彙總完整 → 同窗可沿用; 再變窄時該檔含窗外行 (整檔不在新窗內) → 仍須重掃, 結果與首次窄窗查詢全等
        let r30b = await staLogs(30, 'hr', { fdLog: fdTmp, timeNow: FIXED })
        assert.strict.equal(r30b.stat.nCached, 1)
        assert.deepStrictEqual(r30b.ip, r30f.ip)
        let r7b = await staLogs(7, 'hr', { fdLog: fdTmp, timeNow: FIXED })
        assert.strict.equal(r7b.stat.nScanned, 1, '窗變窄且檔含窗外行時不得沿用寬窗彙總')
        assert.deepStrictEqual(r7b.ip, r7.ip)
    })


    //WORKER-002: worker 未回傳訊息即退出 → promise 須 reject (非 pending), 且同 key 之後續呼叫可正常重試
    //  述語對應 ADR-051 修正紀錄 P2
    it('WORKER-002-worker-exit-without-message-rejects-and-retry-ok', async function() {
        let fpExit = path.join(fdGolden, 'exitWorker.mjs')
        let settled = false
        let pm = runWorker({ files: [], tStartMs: 0, fmt: 'YYYY-MM-DDTHH' }, fpExit)
            .then(() => {
                settled = 'resolved'
            }, (err) => {
                settled = String(err.message)
            })
        await Promise.race([pm, new Promise((resolve) => setTimeout(resolve, 3000))])
        assert.ok(settled && settled !== 'resolved', `worker exit 後 promise 須 reject, 實際: ${settled}`)
        assert.match(settled, /exited without result, code=0/)
        //single-flight 釋放: 同參數呼叫改走正常 worker 可正常取得結果
        clearCache()
        let scanFilesExit = () => runWorker({ files: [], tStartMs: 0, fmt: 'YYYY-MM-DDTHH' }, fpExit)
        let bad = await staLogs(7, 'hr', { fdLog, timeNow: FIXED, scanFiles: scanFilesExit }).then(() => 'resolved', (err) => String(err.message))
        assert.match(bad, /exited without result/)
        let ok = await staLogsWk(7, 'hr', { fdLog, timeNow: FIXED })
        assert.deepStrictEqual(ok.token, expectedHr.token, '同 key 於 reject 後重試須正常')
    })

})
