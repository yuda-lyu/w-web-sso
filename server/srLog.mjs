import isestr from 'wsemi/src/isestr.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import iseint from 'wsemi/src/iseint.mjs'
import getDiagShape from 'wsemi/src/getDiagShape.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import maskDiagText from 'wsemi/src/maskDiagText.mjs'
import maskDiagToken from 'wsemi/src/maskDiagToken.mjs'
import WSyslog from 'w-syslog/src/WSyslog.mjs'


let init = (opt = {}) => {

    //rd, opt 之讀取函數(wsemi getOptReader: 只讀自有鍵、每鍵只取一次, 輸入參數之檢測機制 V4 / V11)
    let rd = getOptReader('srLog', opt)

    let fdLog = rd('logFd', './logs', isestr, 'a non-empty string', `'./logs'`)

    let interval = rd('logInterval', 'hr', isestr, 'a non-empty string', `'hr'`)

    //numKeep, settings 之 logNumKeep (opt-in; 決定 log 之保留份數即刪除時機, 屬安全相關鍵, 輸入參數之檢測機制 K3 例外): 未給(含 null、'')採 w-syslog 預設 (hr: 365*24, day: 365),
    //有給但非 1 ~ 1e9 之整數視為設定錯誤而拋錯(訊息 invalid opt.logNumKeep: must be an integer from 1 to 1000000000, 不含傳入之值, K9);
    //判定用 iseint(原 ispint 放行 Infinity、'0x10'、'1e400', 其後由 w-syslog 以另一鍵名 invalid opt.numKeep 拒絕, 或進位字串被轉成非預期之值); 有效者以 Number 轉值(同 iseint 之轉值規則, 檢測值即使用值, K4)
    let numKeep = rd.strict('logNumKeep', null, (v) => v === '' || iseint(v, { min: 1, max: 1e9 }), 'an integer from 1 to 1000000000')
    let o = { fdLog, interval }
    if (numKeep !== null && numKeep !== '') {
        o.numKeep = Number(numKeep)
    }

    let srLog = WSyslog(o)
    // srLog.info({ event: 'runner', msg: 'start' })
    // srLog.warn({ event: 'monitor-memory', msg: 'usage-high', ratio: 85.4 })
    // srLog.error({ event: 'crash', msg: 'db connection', code: 500 })

    return srLog
}


//本檔為 server 端 log 檔(srLog, w-syslog)寫入內容之單一處置點, 規格為主控 dspec〈診斷輸出與遮罩〉D6(2026-12-15; 規則見 sgud/rule/rulebook_security.md R-LOG-03, ADR 見 spec/設計要點與取捨.md ADR-111):
//- 可原文: 操作者與目標帳號、來源 IP、使用者主鍵(userId、targetUserId)、事件名、結果 key(請求來源之字串仍須單行化並限長)
//- 須遮罩: 以 email、name 查詢之值只給形狀; 其餘資料值(email、姓名、電話、欄位內容、重複列之值)不寫, 只寫欄位名、列號或 getDiagShape 形狀
//- 後端或資料庫之錯誤原文不寫, 只寫 getDiagBriefErr 摘要; 不寫資料列主鍵(使用者主鍵除外); 密碼不寫, 權杖經 maskDiagToken
//- 一律直接以 wsemi 之 maskDiagCtrl / maskDiagText / maskDiagToken / maskDiagHttpUrl / getDiagBriefErr / getDiagShape 處理, 本檔不轉出(不再匯出)這些函數, 只留本套件語意之組合(見下)


//LOG_TEXT_OPT: 請求來源之字串(帳號、欄位名、lang、origin 等)寫入 log 前之 maskDiagText 設定: 單行化(控制字元、格式字元含雙向字元換成 ?)並限長 256(code point), 超過者截斷接 ...
export const LOG_TEXT_OPT = Object.freeze({ oneline: true, maxLen: 256 })


//LOG_ERR_OPT: 錯誤原文改寫摘要(getDiagBriefErr)之設定, 與 w-serv-orm 之診斷宣告同一組(本套件可搭配任一 w-orm-*, 故宣告 wsemi 之全部資料庫代碼集合; 巢狀錯誤鍵為 sequelize 之 original、parent), 輸出行內字串 '(errType errCode)'
//  與 WWebSso.mjs 之 diag(console 用, getDiag)為不同設定, 互不影響
export const LOG_ERR_OPT = Object.freeze({
    format: 'text',
    codes: Object.freeze(['sqlstate', 'sqlite', 'mysql', 'mssql', 'mongo', 'mongoServer', 'lmdb', 'level']),
    nested: Object.freeze(['original', 'parent']),
})


//logText: 請求來源之值寫入 log 前之處置(取代原自寫之控制字元置換與限長函數): 字串經 maskDiagText(單行化、限長、順帶遮憑證樣式), 非字串(陣列、物件、數字、undefined 等)只給 getDiagShape 形狀, 不原樣回傳
//  maskDiagText 對非字串原樣回傳(不處理), 故須先分型別, 這是本函數存在之唯一理由
export function logText(v) {
    return typeof v === 'string' ? maskDiagText(v, [], LOG_TEXT_OPT) : getDiagShape(v)
}


//RE_RES_KEY: 結果 key 之形狀(語系 key 與本套件固定之英文詞彙: 英數字起頭, 其後為英數字、空白與 _ . : - [ ], 不以空白結尾, 至多 128 字元); 含引號、@、=、括號、逗號、斜線、非 ASCII 字元(信箱、姓名、欄位值、資料庫訊息常見者)之字串不是 key
let RE_RES_KEY = /^[A-Za-z0-9](?:[A-Za-z0-9 _.:\-[\]]{0,126}[A-Za-z0-9_.:\-[\]])?$/


//logResKey: 結果 key(api 或 kpfun 之失敗原因, 即回給前端之語系 key 或本套件之固定字面值)寫入 log 前之處置(D6: 結果鍵為固定字串, 可原文):
//  字串且為 key 之形狀(RE_RES_KEY)者經 logText 單行化與限長後照記; 其餘之字串(長句、含引號、@、=、括號或非 ASCII 字元者, 如上游以字串 reject 夾帶之資料庫訊息或資料值)、Error 與其他非字串之值, 不寫原文, 只給 getDiagBriefErr 摘要
//  形狀判定為縱深防禦之啟發式, 不保證「字串必為固定 key」: 以字串 reject 之上游元件若夾帶僅含英數字與空白之文字, 仍會照記(殘餘風險見 ADR-111)
export function logResKey(msg) {
    return (typeof msg === 'string' && RE_RES_KEY.test(msg)) ? logText(msg) : getDiagBriefErr(msg, LOG_ERR_OPT)
}


//logMsgKey: 登入失敗等「訊息」寫入 log 前之處置: 為本套件固定之語系 key(keys 為其 Set)才照記, 否則(後端或資料庫之錯誤、未預期之值)只給 getDiagBriefErr 摘要
export function logMsgKey(msg, keys) {
    if (isestr(msg) && keys instanceof Set && keys.has(msg)) {
        return msg
    }
    return getDiagBriefErr(msg, LOG_ERR_OPT)
}


//keysUserQuery: 以使用端給定之欄位名查使用者時允許之欄位名(識別欄白名單, R-QKEY-01), 單一定義; maskKv 以同一組判定識別欄
export let keysUserQuery = ['id', 'account', 'email', 'name']


//RE_KEY_PII: 欄位名(不分大小寫)含此類字樣者, 其值屬個資或密碼(信箱、姓名、密碼、電話), 只給形狀, 不給 maskDiagToken 之頭尾字元與長度(D6: 其他資料值只寫欄名、列號或形狀, 密碼不寫)
let RE_KEY_PII = /mail|name|pass|pwd|phone|tel|mobile/i


//maskKv: 以指定欄位查使用者時之查詢值寫入 log 前處理(D6):
//  id、account 為使用者主鍵與帳號, 可原文(經 logText 單行化與限長); email、name 屬個資, 只給形狀(getDiagShape); 白名單外之欄位名若近似個資或密碼(Name、EMAIL、password、phone 等, RE_KEY_PII)亦只給形狀;
//  其餘欄位(token / tokenVerify 等)之值即憑證, 經 maskDiagToken
export function maskKv(key, value) {
    if (keysUserQuery.includes(key)) {
        return (key === 'email' || key === 'name') ? getDiagShape(value) : logText(value)
    }
    if (isestr(key) && RE_KEY_PII.test(key)) {
        return getDiagShape(value)
    }
    return maskDiagToken(value)
}


//值寫入 console 前之處置(ADR-101, 取代 ADR-068 M 契約中 console 之 maskKv 規則; 依 dspec〈診斷輸出與遮罩〉D2 預設不輸出資料值):
//使用者物件、請求本體、傳入參數值、資料表與後端之回傳值一律不輸出其值, 只給形狀摘要——一律經 wsemi getDiagShape(單一實作, 規格 D1; 2026-11-23 起取代本檔原自寫之 logType, ADR-109), 本檔不再定義形狀摘要函數


//logKey: 欄位名寫入 console 前之處置(ADR-101): 只在 allowed(本套件資料表欄位名單)內才照印, 使用端可自填之欄位名不在名單內者只給形狀摘要(getDiagShape)
//  名單內才照印為本套件之判定(欄位名單屬本套件之資料表), wsemi 無等價函數, 故保留於本檔
export function logKey(key, allowed) {
    if (isestr(key) && isarr(allowed) && allowed.includes(key)) {
        return key
    }
    return getDiagShape(key)
}


export default init
