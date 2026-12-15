import fs from 'fs'
import path from 'path'
import readline from 'readline'
import ot from 'dayjs'
import get from 'lodash-es/get.js'
import isfun from 'wsemi/src/isfun.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import iseint from 'wsemi/src/iseint.mjs'
import getErrorMessage from 'wsemi/src/getErrorMessage.mjs'
import fsTreeFolder from 'wsemi/src/fsTreeFolder.mjs'
import filterVpfsByWindow from './filterVpfsByWindow.mjs'


//staLogsCore: staToken / staIp / staUserAccountLogin 三支統計之共用核心
//  1. 單趟掃描: 每個 log 檔只讀一次, 同時餵三個過濾器 (原三檔各掃一趟)
//  2. 逐行先比 event 再算時間: time 為 epoch ms 數值 (pino) 直接數值比較, 桶鍵以分鐘整數 memo 查表, 不逐行 dayjs
//  3. 檔級彙總快取: w-syslog 依寫入當下時鐘切檔, 整點跨過後舊檔不再被寫入 (transport 緩衝外溢會落新檔而非舊檔),
//     故每檔彙總以 (name, size, mtimeMs) 為鍵快取; 檔內最早可計入行 minTimeMs > tStartMs 時窗過濾為 no-op, 快取可直接沿用,
//     否則 (邊界檔) 重掃; 當前小時檔 size 持續變動自然每次重掃
//  4. single-flight: 同參數併發呼叫共用同一 in-flight promise
//  輸出形狀與原三檔一致 (golden test: test/unit-staLogs-golden.test.mjs 以改造前實作產出之 expected 深比較)
//  刻意差異: 無 time (或 time 無法解析) 之行不計入任何桶 (原實作 ot(undefined) 視為 now 而計入當前桶)
//  刻意差異 (R-STA-01, ADR-102): 輸出以「現在」所屬桶為上界, 晚於它之未來時間桶不輸出 (原實作只有下界, 未來桶併入輸出); 現在所屬桶內略晚於現在者保留; 只在輸出層過濾, 掃描與快取不動
//  token / ip 各桶之明細鍵為 log 之 userId / ip (ip 取自 X-Forwarded-For 標頭第一段, 未登入者可植入任意字串), 規則 R-KEY-01 / R-OBJ-ITER-01:
//    明細容器 (kp) 一律無原型 (constructor、__proto__、toString 等為一般鍵, 不致累加成字串或指派被忽略); 輸出之 count 為該桶總筆數 (保留字),
//    ip / userId 恰為 "count" 者之筆數已含於總數, 不另列、不覆寫總數; 其餘鍵 (含 length) 皆為一般鍵 (消費端迭代須依自有鍵, 見 procStaInfor)


let EV_TOKEN = 'fun-checkToken'
let EV_IP = 'verifyConn'
let EV_LOGIN_BEFORE = 'kpfun-loginByAccountAndPassword-before'
let EV_LOGIN_SUCCESS = 'kpfun-loginByAccountAndPassword-success'
let EV_LOGIN_ERROR = 'kpfun-loginByAccountAndPassword-error'


//快取: fdLog 絕對路徑 → Map(檔名 → { size, mtimeMs, minTimeMs, scanTStartMs, agg }); 沿用須「彙總完整 (minTimeMs > scanTStartMs)」且「整檔在新窗內 (minTimeMs > tStartMs)」, 否則 timeLength 變大時會沿用窄窗彙總而漏算
let kpCache = new Map()

//single-flight: key → promise
let kpInflight = new Map()


function normTimeInterval(timeInterval) {
    //非 'day' 一律視同 'hr' (原三檔以 ==='day' 決定 fmt、==='hr' 決定 unit, 傳其他值時兩者不一致, 此處收斂為單一判斷)
    return timeInterval === 'day' ? 'day' : 'hr'
}


//timeLength 上限(天): 10 年(同 w-web-api、w-web-perm). 超過此範圍之查詢無實務意義, 且 kpTime 長度為 timeLength×24 (hr 粒度), 再大單是建陣列即長時間阻塞主執行緒
const MAX_TIME_LENGTH_DAY = 3650

//opt.timeNow 之有效範圍(ms): 1970-01-01T00:00:00.000Z(epoch 0; log 之 time 為 epoch ms 非負數值) ～ 2100-01-01T00:00:00.000Z(含); 實務範圍, 遠小於 Date 之 ±8.64e15, 使其後 subtract(3650 天)／逐桶 add 皆不溢位, 且標籤年份恆為四位數(任何時區)
const TIME_NOW_MIN = 0
const TIME_NOW_MAX = 4102444800000


/**
 * 檢測並轉換 timeLength (往回統計之天數; 規格〈輸入參數之檢測機制〉: 個數類之必須參數, N2 非負整數, 範圍 0～MAX_TIME_LENGTH_DAY; 單一擁有者, genPlan 為其唯一呼叫點)
 * - 有效: 0～3650 之整數, 或其數字字串(含頭尾空白, 如 '7'、' 7 '; 其後只用轉換後之數值, K4); 回傳轉換後之 number
 * - 無效(回傳 null): NaN、±Infinity、負數、小數、超過上限、非數字字串、null、布林、物件、陣列、包裝物件、BigInt 等
 * - 為什麼須在 dayjs subtract 之前擋: dayjs 對 NaN、±Infinity、非數字字串、超出 Date 範圍之值回 Invalid Date, 其 isAfter 恆為 false,
 *   使 genPlan 之 `while (!tCurr.isAfter(tEnd))` 成為同步無窮迴圈(佔死主執行緒, 整個後端停止回應); 過大之有效值(如 100000)則建出數百萬筆 kpTime 而長時間阻塞
 * - 永不拋錯、不回顯輸入值; 呼叫端依回傳 null 以固定鍵 errTimeLengthInvalid 失敗(K9)
 *
 * @param {*} timeLength 輸入待檢測之值
 * @returns {Number|null} 回傳有效之天數(number), 無效回傳 null
 */
function parseTimeLength(timeLength) {
    try {
        if (!iseint(timeLength, { min: 0, max: MAX_TIME_LENGTH_DAY })) {
            return null
        }
        return (typeof timeLength === 'string' ? Number(timeLength.trim()) : timeLength) + 0 //+ 0: -0 與 '-0' 正規化為 +0(0 天), 不讓 -0 滲入其後之計算與快取鍵
    }
    catch (err) {
        return null //讀取即拋錯之值(已撤銷之 Proxy 等)視為無效, 本函數永不拋錯(規格 V11)
    }
}


function genPlan(timeLength = 7, timeInterval = 'hr', opt = {}) {

    //timeLength 驗證, 須先於任何以之計算(下方 subtract 與 kpTime 迴圈); 其後一律用轉換後之 nDay(K4)
    let nDay = parseTimeLength(timeLength)
    if (nDay === null) {
        throw new Error('errTimeLengthInvalid')
    }

    //fdLog
    let fdLog = get(opt, 'fdLog')
    if (!isestr(fdLog)) {
        fdLog = './logs'
    }

    //timeInterval, fmt, unit
    let ti = normTimeInterval(timeInterval)
    let fmt = ti === 'day' ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH'
    let unit = ti === 'day' ? 'day' : 'hour'

    //now, 測試可由 opt.timeNow (epoch ms) 釘住; 須為 1970～2100 年內之有限毫秒時刻(TIME_NOW_MIN～TIME_NOW_MAX), 其餘(NaN、±Infinity、超出範圍、非 number)視為未給改用現在(規格 K3).
    //  why 範圍而非只檢 isValid: timeNow 本身為有效 Date(如 8.64e15)時, 其後之 subtract(nDay)／add(1, unit) 仍會溢位成 Invalid Date, isAfter 恆為 false, 使下方 kpTime 迴圈無窮
    let timeNow = get(opt, 'timeNow')
    let isNowOk = typeof timeNow === 'number' && timeNow >= TIME_NOW_MIN && timeNow <= TIME_NOW_MAX
    let now = isNowOk ? ot(timeNow) : ot()

    //tStart
    let tStart = now.subtract(nDay, 'day')
    let tStartMs = tStart.valueOf()

    //kpTime, 產生完整的時間區間
    let tCurr = tStart.startOf(unit)
    let tEnd = now.startOf(unit)
    let kpTime = []
    while (!tCurr.isAfter(tEnd)) {
        kpTime.push(tCurr.format(fmt))
        tCurr = tCurr.add(1, unit)
    }

    //labelEnd, 「現在」所屬桶之標籤 (輸出之上界, 見 buildOutputs); 取自 tEnd 而非 kpTime 末項: 不依賴 kpTime 非空 (2026-11-23 起 timeLength 於入口限為 >= 0, kpTime 恆非空; 原 timeLength 為負時窗起點在未來而 kpTime 為空, 上界仍須存在, 此取法保留不動)
    let labelEnd = tEnd.format(fmt)

    return { fdLog, timeInterval: ti, fmt, unit, tStart, tStartMs, kpTime, labelEnd, timeNow: now.valueOf(), timeNowPinned: isNowOk, timeLength: nDay }
}


function listFiles(fdLog, tStart, fmt) {

    //vpfs, 只列 fdLog 下第 1 層 (wsemi 1.9.80 起列舉函數第 2 參數為 opt, 未給 opt.levelLimit 即窮舉全部層級, 故須明給 levelLimit: 1 以保留既有只掃第 1 層之語意)
    let vpfs = fsTreeFolder(fdLog, { levelLimit: 1 })

    //剔除資料夾項目 (fsTreeFolder 會列出子資料夾, 對其開讀取串流會 throw)
    vpfs = vpfs.filter((vpf) => {
        return !get(vpf, 'isFolder', false)
    })

    //開檔前剔除窗外檔, 見該模組註解
    vpfs = filterVpfsByWindow(vpfs, tStart, fmt)

    //stat
    let files = []
    for (let vpf of vpfs) {
        try {
            let st = fs.statSync(vpf.path)
            if (!st.isFile()) {
                continue
            }
            files.push({ path: vpf.path, name: vpf.name, size: st.size, mtimeMs: st.mtimeMs })
        }
        catch (err) {
            //列出後即被移除 (cleanLogs) → 略過
        }
    }

    return files
}


function createBucketLabeler(fmt) {
    //以分鐘整數為 memo 鍵 (任何整分鐘偏移之時區皆與逐行 format 等價), 標籤仍由 dayjs 產生
    let kp = new Map()
    return (tms) => {
        let k = Math.floor(tms / 60000)
        let s = kp.get(k)
        if (s === undefined) {
            s = ot(k * 60000).format(fmt)
            kp.set(k, s)
        }
        return s
    }
}


function toMs(t) {
    if (typeof t === 'number') {
        return t
    }
    if (isestr(t)) {
        return ot(t).valueOf() //ISO 字串 (非 w-syslog 之來源) 走慢路徑; 無法解析回 NaN
    }
    return NaN
}


function readLines(fp, onLine) {
    return new Promise((resolve, reject) => {
        let errTemp = null
        let stream = fs.createReadStream(fp, { encoding: 'utf8' })
        let rl = readline.createInterface({
            input: stream,
            crlfDelay: Infinity,
        })
        rl.on('line', onLine)
        let onError = (err) => {
            errTemp = err
            rl.close()
        }
        stream.on('error', onError)
        rl.on('error', onError) //readline Interface 會把 input 之 error 再拋一次, 未監聽即 unhandled
        stream.on('close', () => {
            if (errTemp) {
                reject(errTemp)
            }
            else {
                resolve()
            }
        })
    })
}


async function scanFile(fp, tStartMs, fmt, labeler = null) {
    if (!isfun(labeler)) {
        labeler = createBucketLabeler(fmt)
    }

    //agg, 各桶: token/ip → { count, kp:{id:n} }, login → { attempt, success, error }
    let agg = { minTimeMs: null, token: {}, ip: {}, login: {} }

    await readLines(fp, (line) => {

        //v
        let v = null
        try {
            v = JSON.parse(line)
        }
        catch (err) {
            return
        }
        if (v === null || typeof v !== 'object') {
            return
        }

        //kind, 先以 event 分類, 不命中即 return (不做任何時間運算)
        let e = v.event
        let kind = 0
        if (e === EV_TOKEN) {
            kind = 1
        }
        else if (e === EV_IP) {
            kind = 2
        }
        else if (e === EV_LOGIN_BEFORE) {
            kind = 3
        }
        else if (e === EV_LOGIN_SUCCESS) {
            kind = 4
        }
        else if (e === EV_LOGIN_ERROR) {
            kind = 5
        }
        if (kind === 0) {
            return
        }

        //tms
        let tms = toMs(v.time)
        if (Number.isNaN(tms)) {
            return //無 time 或無法解析: 不計入 (刻意差異, 見檔頭)
        }

        //minTimeMs, 對所有可計入之行取最小值 (不論是否在窗內), 供快取有效性判斷
        if (agg.minTimeMs === null || tms < agg.minTimeMs) {
            agg.minTimeMs = tms
        }

        //窗判斷, 對齊原 t.isAfter(tStart)
        if (!(tms > tStartMs)) {
            return
        }

        //label
        let label = labeler(tms)

        //accumulate
        if (kind === 1) {
            let b = agg.token[label]
            if (b === undefined) {
                b = { count: 0, kp: Object.create(null) }
                agg.token[label] = b
            }
            b.count += 1
            let id = v.userId
            b.kp[id] = (b.kp[id] || 0) + 1
        }
        else if (kind === 2) {
            let b = agg.ip[label]
            if (b === undefined) {
                b = { count: 0, kp: Object.create(null) }
                agg.ip[label] = b
            }
            b.count += 1
            let ip = v.ip
            b.kp[ip] = (b.kp[ip] || 0) + 1
        }
        else {
            let b = agg.login[label]
            if (b === undefined) {
                b = { attempt: 0, success: 0, error: 0 }
                agg.login[label] = b
            }
            if (kind === 3) {
                b.attempt += 1
            }
            else if (kind === 4) {
                b.success += 1
            }
            else {
                b.error += 1
            }
        }

    })

    return agg
}


//掃描一批檔案, 回傳 [{ name, ok, agg | err }]; 單檔失敗不影響其他檔 (worker 端亦呼叫此函式)
async function scanFiles(files, tStartMs, fmt) {
    let labeler = createBucketLabeler(fmt)
    let rs = []
    for (let f of files) {
        try {
            let agg = await scanFile(f.path, tStartMs, fmt, labeler)
            rs.push({ name: f.name, ok: true, agg })
        }
        catch (err) {
            //getErrorMessage 永不拋錯(含無 message 之 Error、null、無原型物件; 原 String(...) 對無原型物件會於此 catch 內再拋 TypeError, 使整批掃描中斷而非「單檔失敗不影響其他檔」), 無資訊時回 '' 而改用固定字串
            rs.push({ name: f.name, ok: false, err: getErrorMessage(err) || 'unknown error' })
        }
    }
    return rs
}


function mergeAgg(target, agg) {
    for (let label in agg.token) {
        let s = agg.token[label]
        let b = target.token[label]
        if (b === undefined) {
            b = { count: 0, kp: Object.create(null) }
            target.token[label] = b
        }
        b.count += s.count
        for (let id in s.kp) {
            b.kp[id] = (b.kp[id] || 0) + s.kp[id]
        }
    }
    for (let label in agg.ip) {
        let s = agg.ip[label]
        let b = target.ip[label]
        if (b === undefined) {
            b = { count: 0, kp: Object.create(null) }
            target.ip[label] = b
        }
        b.count += s.count
        for (let id in s.kp) {
            b.kp[id] = (b.kp[id] || 0) + s.kp[id]
        }
    }
    for (let label in agg.login) {
        let s = agg.login[label]
        let b = target.login[label]
        if (b === undefined) {
            b = { attempt: 0, success: 0, error: 0 }
            target.login[label] = b
        }
        b.attempt += s.attempt
        b.success += s.success
        b.error += s.error
    }
    return target
}


//桶標籤是否不晚於上界桶 labelEnd (規則 R-STA-01): 標籤為定寬 4 位數年之字串 (YYYY-MM-DDTHH / YYYY-MM-DD), 字典序即時間序;
//  年份達 5 位數以上 (垃圾 time) 者字典序會錯置 (如 '12000-…' < '2026-…'), 一律視為晚於上界; labelEnd 非字串 (呼叫端未給且 kpTime 為空) 時不設上界
function isLabelNotAfter(label, labelEnd) {
    if (typeof labelEnd !== 'string') {
        return true
    }
    return /^\d{4}-/.test(label) && label <= labelEnd
}


//buildOutputs, labelEnd 為輸出之上界桶 (「現在」所屬之桶), 省略時取 kpTime 之最末桶
function buildOutputs(merged, kpTime, labelEnd = kpTime[kpTime.length - 1]) {

    //窗內桶補零, 資料桶以 labelEnd 為上界 (R-STA-01): 晚於「現在」所屬桶之未來時間桶不輸出 (紀錄之 time 取寫入當下之真實時鐘, 而「現在」可由 opt.timeNow 或程序級假時鐘釘住,
    //  或時鐘回撥, 兩者不一致時會多出窗外之桶, 使圖表多出刻度並主導 Y 軸); 「現在」所屬桶內略晚於現在者保留 (上界以桶為單位, 統計執行期間新寫入之紀錄不被丟棄).
    //  只在輸出層過濾, 掃描與快取不動 (彙總照存, timeNow 前進到該桶時即輸出). 原重構時對齊 merge({}, kpTime, gsLog) 而保留之「資料桶聯集」並非功能需求 (ADR-102)

    let toRs = (kpZero, kpData, toData) => {
        let kp = {}
        for (let label of kpTime) {
            kp[label] = kpZero()
        }
        for (let label in kpData) {
            if (!isLabelNotAfter(label, labelEnd)) {
                continue
            }
            kp[label] = toData(kpData[label])
        }
        return Object.keys(kp)
            .sort()
            .map((time) => ({
                time,
                data: kp[time],
            }))
    }

    //toKpData: { count: 總筆數, ...各 userId / ip 之筆數 }; count 為保留字, kp 內鍵為 "count" 者不覆寫總數 (R-KEY-01); 展開 (spread) 以自有屬性定義, __proto__ 亦為自有資料屬性
    let toKpData = (b) => {
        let d = { count: b.count, ...b.kp }
        d.count = b.count
        return d
    }
    let token = toRs(
        () => ({ count: 0 }),
        merged.token,
        toKpData,
    )
    let ip = toRs(
        () => ({ count: 0 }),
        merged.ip,
        toKpData,
    )
    let login = toRs(
        () => ({ attempt: 0, success: 0, error: 0 }),
        merged.login,
        (b) => ({ attempt: b.attempt, success: b.success, error: b.error }),
    )

    return { token, ip, login }
}


function getCacheDir(fdLogAbs) {
    let m = kpCache.get(fdLogAbs)
    if (!m) {
        m = new Map()
        kpCache.set(fdLogAbs, m)
    }
    return m
}


function clearCache() {
    kpCache.clear()
}


function getCacheKey(fdLog, fmt) {
    //快取鍵含 fmt: 每檔彙總之桶標籤依 fmt 產生, hr/day 不可互用
    return `${path.resolve(fdLog)}|${fmt}`
}


function getCacheSize(fdLog = './logs', timeInterval = 'hr') {
    let fmt = normTimeInterval(timeInterval) === 'day' ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH'
    let m = kpCache.get(getCacheKey(fdLog, fmt))
    return m ? m.size : 0
}


async function run(plan, opt = {}) {

    //useCache
    let useCache = get(opt, 'useCache') !== false

    //scanFilesFn, callWorker 注入 worker 版
    let scanFilesFn = get(opt, 'scanFiles')
    if (!isfun(scanFilesFn)) {
        scanFilesFn = scanFiles
    }

    //srLog
    let srLog = get(opt, 'srLog', null)

    //files
    let files = listFiles(plan.fdLog, plan.tStart, plan.fmt)

    //cacheDir
    let cacheDir = getCacheDir(getCacheKey(plan.fdLog, plan.fmt))

    //分流: 快取可沿用 vs 需重掃
    let toScan = []
    let kpAgg = {} //name → agg (依 files 順序合併)
    for (let f of files) {
        let c = useCache ? cacheDir.get(f.name) : undefined
        //沿用條件: 檔未變 + 彙總完整 (掃描時無行被窗過濾: minTimeMs > scanTStartMs) + 整檔仍在新窗內 (minTimeMs > 新 tStartMs)
        //  只檢查後者時, timeLength 由小變大 (tStart 後退) 會沿用以窄窗掃出之不完整彙總 → 靜默漏算
        let b = c !== undefined &&
            c.size === f.size &&
            c.mtimeMs === f.mtimeMs &&
            (c.minTimeMs === null || (c.minTimeMs > c.scanTStartMs && c.minTimeMs > plan.tStartMs))
        if (b) {
            kpAgg[f.name] = c.agg
        }
        else {
            toScan.push(f)
        }
    }

    //淘汰已不存在之檔 (cleanLogs 刪舊檔)
    if (useCache) {
        let kpName = new Set(files.map((f) => f.name))
        for (let name of cacheDir.keys()) {
            if (!kpName.has(name)) {
                cacheDir.delete(name)
            }
        }
    }

    //scan
    let errors = []
    if (toScan.length > 0) {
        let rs = await scanFilesFn(toScan.map((f) => ({ path: f.path, name: f.name })), plan.tStartMs, plan.fmt)
        let kpRs = {}
        for (let r of rs) {
            kpRs[r.name] = r
        }
        for (let f of toScan) {
            let r = kpRs[f.name]
            if (r && r.ok) {
                kpAgg[f.name] = r.agg
                if (useCache) {
                    cacheDir.set(f.name, { size: f.size, mtimeMs: f.mtimeMs, minTimeMs: r.agg.minTimeMs, scanTStartMs: plan.tStartMs, agg: r.agg })
                }
            }
            else {
                //單檔失敗: 略過該檔且不入快取 (下次再試), 不整體失敗
                let err = get(r, 'err', 'no result')
                errors.push({ name: f.name, err })
                if (useCache) {
                    cacheDir.delete(f.name)
                }
                if (srLog && isfun(srLog.warn)) {
                    srLog.warn({ event: 'fun-staLogs', key: 'staLogsFileSkipped', name: f.name }) //err 原文(單檔掃描之錯誤訊息, 可能含檔案內容片段或路徑)不入 log, 仍留於回傳之 stat.errors (D6; scanFiles 之回傳形狀不改, 故無法在此取得錯誤類別摘要)
                }
            }
        }
    }

    //merge
    let merged = { token: {}, ip: {}, login: {} }
    for (let f of files) {
        let agg = kpAgg[f.name]
        if (agg) {
            mergeAgg(merged, agg)
        }
    }

    //outputs
    let r = buildOutputs(merged, plan.kpTime, plan.labelEnd)
    r.stat = {
        nFiles: files.length,
        nScanned: toScan.length,
        nCached: files.length - toScan.length,
        errors,
    }

    return r
}


function staLogs(timeLength = 7, timeInterval = 'hr', opt = {}) {
    //非 async: 併發呼叫須回傳同一個 promise 物件 (async 包裝會另建 promise)

    //plan (genPlan 對無效 timeLength 同步 throw Error('errTimeLengthInvalid'); 本入口回傳 Promise, 依規格〈輸入參數之檢測機制〉§5.1 一律 reject 固定鍵字串, 不同步 throw、不回顯值,
    //使呼叫端(procStaInfor 之 srLog 記錄)可依固定鍵記 err key)
    let plan
    try {
        plan = genPlan(timeLength, timeInterval, opt)
    }
    catch (err) {
        return Promise.reject(get(err, 'message') === 'errTimeLengthInvalid' ? 'errTimeLengthInvalid' : err)
    }

    //single-flight (key 全用 genPlan 檢測並轉換後之值, K4: timeLength 之 7 與 '7' 為同一查詢; timeNow 只在被採用(isNowOk)時入鍵——
    //  無效之 timeNow 已退回現在, 與未給同鍵, 且 BigInt、循環物件等原值不會使 JSON.stringify 同步拋錯(複審採納, 2026-11-23))
    let key = JSON.stringify([path.resolve(plan.fdLog), plan.timeLength, plan.timeInterval, plan.timeNowPinned ? plan.timeNow : null])
    if (kpInflight.has(key)) {
        return kpInflight.get(key)
    }
    let pm = run(plan, opt)
        .finally(() => {
            kpInflight.delete(key)
        })
    kpInflight.set(key, pm)

    return pm
}


export { staLogs, genPlan, parseTimeLength, MAX_TIME_LENGTH_DAY, listFiles, scanFile, scanFiles, mergeAgg, buildOutputs, clearCache, getCacheSize, normTimeInterval }
export default staLogs
