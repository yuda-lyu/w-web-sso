import get from 'lodash-es/get.js'
import isestr from 'wsemi/src/isestr.mjs'
import isErr from 'wsemi/src/isErr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import pm2resolve from 'wsemi/src/pm2resolve.mjs'
import { logResKey, logMsgKey } from './srLog.mjs'


//KEYS_FIXED: 權杖類路由之固定拒絕字串中非語系鍵者(對外契約, 內容不變), 與語系鍵同列為已知失敗
let KEYS_FIXED = [
    'invalid token',
    'duplicate tokens',
    'invalid timeEnd',
    'can not update timeEnd for token',
    'failed to delete token',
    'can not delete the token',
]

//KEY_UNEXPECTED: 非已知失敗(資料庫、檔案系統等錯誤之原文)一律改回之語系鍵
let KEY_UNEXPECTED = 'anUnexpectedErrorOccurred'

//KEY_BLOCKED: 來源 IP 封鎖中之語系鍵
let KEY_BLOCKED = 'ipBlocked'


/**
 * 建立 HTTP 路由之共用包裝(R-ROUTE-01, ADR-113): /api/* 各路由一律由此產生, 次序固定為 封鎖檢查 → 執行 → 計次(查得權杖者) → 失敗收斂
 *
 * - 封鎖檢查: 來源 IP 之取得與封鎖判定與資料通道(verifyConn)為同一組函數; 封鎖中者不執行 core(不查權杖), 失敗值為 'ipBlocked'. 不對 IP 計次:
 *   下游系統之後端以同一個 IP 代全部使用者查驗權杖, 計次會把整個系統封鎖
 * - 計次: core 查得呼叫者之權杖列時經 ctx.onToken 交出該列, 執行後(不論成敗)以列主鍵計次; 查無者不留任何紀錄(R-CNT-01)
 * - 失敗收斂: reject 值(Error 取 message)為語系鍵、KEYS_FIXED 或該路由 isKnown 認定者原樣回傳, 其餘一律改回 'anUnexpectedErrorOccurred', 原文不外送;
 *   srLog 記 api-error: 已知失敗記其字串, 其餘只記類別摘要
 *
 * @param {Object} p 輸入物件
 * @param {Object} p.srLog 輸入 srLog(須有 error 方法)
 * @param {Array} p.keysLang 輸入語系鍵陣列
 * @param {Function} p.getIpByHeaders 輸入取來源 IP 之函數(req)=>ip
 * @param {Function} p.getBlockedByConnIp 輸入封鎖檢查函數(ip)=>Promise, resolve 為是否拒絕
 * @param {Function} p.callApiByToken 輸入權杖計次函數(權杖列主鍵)
 * @returns {Function} 回傳 (name, core, opt)=>hapi 路由物件: name 為路由名稱(路徑為 /api/{name}), core 為 async (req, ctx) 之執行函數,
 *   opt.exemptBlock 為 true 時不做封鎖檢查(僅限自有連線位址白名單之維運路由), opt.isKnown(msg) 認定該路由自有之固定拒絕訊息, opt.render(r, req, res) 將結果 { state, msg } 轉為回應(未給者以 JSON 回傳結果)
 */
function createRouteWrap({ srLog, keysLang, getIpByHeaders, getBlockedByConnIp, callApiByToken }) {
    let keysKnown = new Set([...keysLang, ...KEYS_FIXED])

    //execute, 封鎖檢查與執行, 回傳 { state, msg }; 封鎖檢查之結果須恰為 false 才執行, 其他任何值與拋錯皆不執行(fail closed)
    let execute = pm2resolve(async (core, req, ctx, exemptBlock) => {
        if (exemptBlock !== true) {
            let ip = getIpByHeaders(req)
            let b = await getBlockedByConnIp(ip)
            if (b !== false) {
                srLog.error({ event: 'api-ipBlocked', key: KEY_BLOCKED, ip })
                return Promise.reject(KEY_BLOCKED)
            }
        }
        return await core(req, ctx)
    })

    //converge, 失敗收斂
    let converge = (r, isKnown) => {
        if (r.state !== 'error') {
            return r
        }
        let msg = isErr(r.msg) ? get(r.msg, 'message') : r.msg
        let known = isestr(msg) && (keysKnown.has(msg) || (isfun(isKnown) && isKnown(msg) === true))
        srLog.error({ event: 'api-error', key: known ? logResKey(r.msg) : logMsgKey(r.msg, keysKnown) }) //已知失敗之字串照記, 其餘(未知字串、Error、非字串)只寫摘要不寫原文(D6)
        return { state: 'error', msg: known ? msg : KEY_UNEXPECTED }
    }

    return (name, core, { exemptBlock = false, isKnown = null, render = null } = {}) => {
        return {
            method: 'GET',
            path: `/api/${name}`,
            handler: async (req, res) => {

                //tokenId, core 查得之呼叫者權杖列主鍵
                let tokenId = ''
                let ctx = {
                    onToken: (tk) => {
                        tokenId = get(tk, 'id', '')
                    },
                }

                let r = await execute(core, req, ctx, exemptBlock)

                if (isestr(tokenId)) {
                    await callApiByToken(tokenId)
                }

                r = converge(r, isKnown)

                return isfun(render) ? render(r, req, res) : r
            },
        }
    }
}


export default createRouteWrap
