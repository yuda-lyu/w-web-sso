import { isIP, BlockList } from 'net'
import ot from 'dayjs'
import get from 'lodash-es/get.js'
import each from 'lodash-es/each.js'
import map from 'lodash-es/map.js'
import size from 'lodash-es/size.js'
import trim from 'lodash-es/trim.js'
import iseobj from 'wsemi/src/iseobj.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import istimemsTZ from 'wsemi/src/istimemsTZ.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import sep from 'wsemi/src/sep.mjs'
import haskey from 'wsemi/src/haskey.mjs'
import pmSeries from 'wsemi/src/pmSeries.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import maskDiagToken from 'wsemi/src/maskDiagToken.mjs'
import maskDiagText from 'wsemi/src/maskDiagText.mjs'
import ds from '../src/schema/index.mjs'
import wrapTimer from './wrapTimer.mjs'
import { LOG_ERR_OPT } from './srLog.mjs'


//來源 IP 取自 X-Forwarded-For 之值: 合法 IP 之長度上限(IPv6 文字最長 45 字元, 外加 zone 識別碼; net.isIP 對 zone 識別碼長度無上限,
//  單獨依 isIP 時 `::1%` 加萬字元仍被判為 IP)、非合法 IP 時之 warn 預覽長度 (R-IP-01)
let FORWARDED_IP_MAX_LEN = 64
let FORWARDED_PREVIEW_LEN = 64

//來源 IP 之帶 port 形式(去 port 取 IP 之唯一正規化, R-IP-01): IPv4:port 與括號形式 [IPv6]:port; port 為 1~5 位十進位數字且不得超過 FORWARDED_PORT_MAX
let FORWARDED_RE_V4_PORT = /^(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})$/
let FORWARDED_RE_V6_PORT = /^\[([^[\]]+)\]:(\d{1,5})$/
let FORWARDED_PORT_MAX = 65535

//每個請求皆可能觸發之 log 其限流間隔(ms), 見 mkLogGate
let LOG_GATE_INTERVAL_MS = 10 * 1000


function proc(woItems, p, opt = {}) {

    //params
    //procOrm / withTabLocks: 取自 w-serv-orm 實例(與 procCore 同一組, 同表只由同一鎖管理器寫入, 規格 §12); 系統直寫 users / tokens / ips 一律在該表表鎖內、
    //經 procOrm 且 mustExist(只改不增), 更新者記常數 'system' (R-CONC-01, R-CONC-04, 決策 D7)
    let {
        procOrm,
        withTabLocks,
        srLog,
        minForAccountLoginFailed,
        numForAccountLoginFailed,
        minBlockForAccountLoginFailed,
        minForTokenCallApi,
        numForTokenCallApi,
        minBlockForTokenCallApi,
        minForIpCallApi,
        numForIpCallApi,
        minBlockForIpCallApi,
        ipsTrusted = [],
    } = opt

    //check
    if (!isfun(procOrm) || !isfun(withTabLocks)) {
        throw new Error('procProtect needs procOrm and withTabLocks from the WServOrm instance')
    }

    //SYSTEM_ID: 無使用者可歸屬之系統寫入(計時器、自動封鎖)記於 userIdUpdate 之常數
    let SYSTEM_ID = 'system'


    //logError: 封鎖寫入失敗之紀錄 (ADR-080); srLog 未給時略過, 同 blockAccountByToken 之 debug 守衛
    let logError = (o) => {
        if (srLog && isfun(srLog.error)) {
            srLog.error(o)
        }
    }


    //timerError: 計時器回呼之未預期錯誤(R-ERR-01, ADR-085); 記錄後由 wrapTimer 釋放, 下一輪照常執行
    let timerError = ({ timer, err }) => {
        logError({ event: 'timer-error', timer, err: getDiagBriefErr(err, LOG_ERR_OPT) }) //錯誤原文(可能含資料值)不入 log, 只寫類別與白名單代碼摘要(D6)
    }


    //mkKp: 計數容器(鍵為使用者主鍵、權杖列主鍵、來源 IP)一律無原型 (R-KEY-01):
    //  鍵為 constructor、__proto__、toString 等原型鍵名時, 一般物件之 kp[key] 取得繼承值而 .push 拋 TypeError (async 函數之 reject 未被接住, 行程結束),
    //  __proto__ 之指派被忽略; 無原型物件下皆為一般鍵. 查值一律 kp[key], 不經 lodash get (含 . 或 [ 之字串會被解析為路徑)
    let mkKp = () => Object.create(null)


    //pruneKpKey: 計數容器單一鍵之剪枝 (R-CNT-01, 單一擁有者): 取窗內紀錄; 窗內無紀錄則刪除該鍵(不留空陣列, 否則使用端可植入之互異字串使鍵數無上限成長),
    //  有則換成只含窗內紀錄之陣列; 回傳窗內紀錄. kp[key] 已不是讀取時之 times 者回 null 且不更動:
    //  計時器逐鍵 await 封鎖寫入之間, cleanKp* 可能已換掉整個容器(或該鍵已被重建 / 刪除), times 為舊快照——
    //  不得以之覆蓋 / 刪除新紀錄, 呼叫端亦不得以之作為封鎖依據 (清理即取消尚未處理之鍵的舊判定)
    let pruneKpKey = (kp, key, times, timeStart) => {
        if (kp[key] !== times) {
            return null
        }
        let recs = times.filter((timeRec) => {
            return timeRec >= timeStart //ot(t).isAfter(timeStart)
        })
        if (size(recs) === 0) {
            delete kp[key]
        }
        else {
            kp[key] = recs
        }
        return recs
    }


    //kpAccountLoginFailed, 鍵為使用者主鍵: 帳號查得使用者後才計次, 查無者不建立任何紀錄 (R-CNT-01)
    let kpAccountLoginFailed = mkKp()


    //cleanKpAccountLoginFailed
    let cleanKpAccountLoginFailed = async () => {
        kpAccountLoginFailed = mkKp()
    }


    //getBlockedByUser
    let getBlockedByUser = async(u) => {

        //check
        if (!iseobj(u)) {
            return Promise.reject(`invalid u`)
        }

        //timeBlocked
        let timeBlocked = get(u, 'timeBlocked', '')
        // console.log('timeBlocked', timeBlocked)

        //check
        if (istimemsTZ(timeBlocked)) {

            //tn
            let tn = ot().format('YYYY-MM-DDTHH:mm:ss.SSSZ')
            // console.log('tn', tn)
            // console.log('timeBlocked', timeBlocked)
            // console.log('tn < timeBlocked', tn < timeBlocked)

            //check
            if (tn <= timeBlocked) {
                // console.log(u.account, 'block', `tn[${tn}] <= timeBlocked[${timeBlocked}]`)
                return true //當前時間早於封鎖時間, 代表封鎖中
            }
            else {
                // console.log(u.account, 'unblock', `tn[${tn}] > timeBlocked[${timeBlocked}]`)
                return false //當前時間已超過封鎖時間, 代表未封鎖
            }

        }
        else if (timeBlocked === '') {
            return false //未有封鎖時間, 代表未封鎖
        }

        return Promise.reject(`invalid timeBlocked[${timeBlocked}]`)
    }


    //getBlockedByAccount
    let getBlockedByAccount = async(account) => {

        //getGenUserByAccount
        let u = await p.getGenUserByAccount(account)

        // //check, 不用檢測, 若resolve必定有, 若reject則由外部處理
        // if (!iseobj(u)) {
        // }

        //getBlockedByUser
        let b = await getBlockedByUser(u)

        return b
    }


    //blockAccount
    let blockAccount = async (account) => {

        //getGenUserByAccount, 取得使用者主鍵; 封鎖狀態於下方 [tokens, users] 鎖內重讀
        let u = await p.getGenUserByAccount(account)

        // //check, 不用檢測, 若resolve必定有, 若reject則由外部處理
        // if (!iseobj(u)) {
        // }

        //[tokens, users] 鎖內: 重讀使用者(新鮮) → 判斷是否已封鎖 → 寫 timeBlocked → 撤銷 token, 同一把鎖完成 (S15):
        //timeBlocked 為雙方欄位(後台可改、自動封鎖亦寫), 系統直寫須取表鎖, 持舊畫面之後台存檔才會被偵測而拒收 (V4); 讀到之使用者於寫入前不被刪除插隊 (X5)
        await withTabLocks(['tokens', 'users'], async () => {

            //帳號對應再驗: 失敗登入所針對之帳號於等鎖期間可能已被後台改名或停用, 該帳號已不屬於這位使用者則不封鎖(以鎖內新鮮狀態為準)
            let usAcc = await woItems.users.select({ account, isActive: 'y' })
            if (size(usAcc) !== 1 || get(usAcc[0], 'id', '') !== u.id) {
                return
            }

            //重讀使用者, 已被刪除則無從封鎖(其 token 已於刪除時同鎖撤銷)
            let us = await woItems.users.select({ id: u.id })
            if (size(us) !== 1) {
                return
            }

            //getBlockedByUser
            let b = await getBlockedByUser(us[0])

            //check
            if (b) {
                return //已封鎖, 禁止重複封鎖
            }

            //timeBlocked, 依照minBlockForAccountLoginFailed(min)更新封鎖時間
            let timeBlocked = ot().add(minBlockForAccountLoginFailed, 'minute').format('YYYY-MM-DDTHH:mm:ss.SSSZ')
            // console.log('timeBlocked', timeBlocked)

            //封鎖使用者, 須更新使用者timeBlocked; 經 procOrm 且 mustExist(只改不增), 更新者記 'system'; 逐筆檢查 (ADR-080)
            let errBlock = null
            await procOrm(SYSTEM_ID, 'users', 'save', [{
                id: u.id,
                timeBlocked,
            }], { mustExist: true })
                .catch((err) => {
                    errBlock = err
                })

            //封鎖使用者, 須刪除該 user 名下所有 token (multi-session 強制全部登出)
            //(原本走 p.getTokenByKV('userId', u.id) 取單筆, 但 ADR-001 接受同帳號多 active token,
            //getTokenByKV 之 nts>=2 reject 'duplicate token' 對 multi-session user 必觸發 → token
            //完全沒刪 → 帳號被鎖但既有 session 仍可用. 改用 select 直接取陣列後全部刪除,
            //對齊 spec/流程_自動封鎖機制.md A32「強制登出」契約 — Round-3 audit B-01 fix.)
            //撤銷與刪除 / 停用使用者共用 p.revokeTokensByUserIdLocked (持鎖版, 一次刪除並逐筆檢查); 封鎖寫入失敗仍撤銷 (依意圖 fail closed, ADR-080)
            let errRevoke = null
            await p.revokeTokensByUserIdLocked(u.id)
                .catch((err) => {
                    errRevoke = err
                })

            //check, 失敗記錄後 reject; 封鎖未寫入時, 下次登入失敗仍超過門檻即再嘗試封鎖
            if (errBlock !== null || errRevoke !== null) {
                logError({
                    event: 'fun-blockAccount',
                    userId: u.id,
                    errBlock: errBlock !== null ? getDiagBriefErr(errBlock, LOG_ERR_OPT) : '',
                    errRevoke: errRevoke !== null ? getDiagBriefErr(errRevoke, LOG_ERR_OPT) : '',
                })
                return Promise.reject(`failed to block account`)
            }

        })

    }


    //loginByAccountAndPassword
    let loginByAccountAndPassword = async(account, password) => {

        //blocked
        //getGenUserByAccount: 帳號不存在 (_getGenUserByKV reject 'can not find...') → 統一轉 key
        //'failedLoginForCatch' (anti-enum, 與密碼錯同訊息, 不洩漏帳號是否存在); 由 kpfun _tErr 翻譯.
        let blocked = false
        let accountId = ''
        try {
            let u = await p.getGenUserByAccount(account)
            blocked = await getBlockedByUser(u)
            accountId = u.id //失敗次數之鍵用使用者主鍵, 不用請求送來之帳號字串 (R-CNT-01)
        }
        catch (err) {
            return Promise.reject(`failedLoginForCatch`)
        }
        // console.log(account, 'blocked', blocked)

        //check
        //被封鎖一律回 generic key 'failedLoginForCatch' (anti-enum, D24): 與「密碼錯誤」「帳號不存在」
        //三者對外回應一致, 不洩漏帳號是否存在或是否被封鎖.
        if (blocked) {
            return Promise.reject(`failedLoginForCatch`)
        }

        //loginByAccountAndPassword
        let r = null
        await p.loginByAccountAndPassword(account, password)
            .then((u) => {
                // console.log('p.loginByAccountAndPassword then', u)

                //r
                r = {
                    state: 'success',
                    msg: u,
                }

                //清除帳號的登入失敗紀錄 (刪鍵, 不留空陣列: R-CNT-01)
                delete kpAccountLoginFailed[accountId]

            })
            .catch(async (err) => {
                // console.log('p.loginByAccountAndPassword catch', err)

                //default
                if (!kpAccountLoginFailed[accountId]) {
                    kpAccountLoginFailed[accountId] = []
                }

                //儲存帳號的登入失敗紀錄
                kpAccountLoginFailed[accountId].push(ot().format('YYYY-MM-DDTHH:mm:ss.SSSZ'))
                // console.log(accountId, `kpAccountLoginFailed[accountId]`, kpAccountLoginFailed[accountId])

                //即時封鎖判定 (D24-即時): 於失敗當下直接判斷, 不再依賴 2s timer.
                //window 計算沿用原 timer 邏輯: timeStart = 現在 - minForAccountLoginFailed 分鐘, 僅保留窗內紀錄.
                let timeStart = ot().add(-minForAccountLoginFailed, 'minute').format('YYYY-MM-DDTHH:mm:ss.SSSZ')
                let recs = kpAccountLoginFailed[accountId].filter((timeRec) => {
                    return timeRec >= timeStart
                })

                //更新, 僅保留窗內紀錄 (順便剪枝, 避免記憶體累積)
                kpAccountLoginFailed[accountId] = recs

                //nrecs
                let nrecs = size(recs)
                // console.log(account, 'nrecs', nrecs)

                //check (D07: 門檻由 >= 改為 >, 即「次數 > 上限」才封鎖)
                //blockAccount 為冪等 (重複寫 timeBlocked 由 getBlockedByUser 擋), 並發多次失敗各自觸發亦安全, 不需鎖.
                if (nrecs > numForAccountLoginFailed) {
                    //blockAccount, 封鎖使用者, 亦會直接刪除使用userId之token
                    await blockAccount(account)
                        .catch((err) => {
                            console.log('err', getDiagBriefErr(err)) //下層錯誤原文(含失敗筆主鍵、資料庫錯誤)不印, 只給錯誤摘要 (ADR-101)
                        })
                }

                //r
                r = {
                    state: 'error',
                    msg: err,
                }

            })
        // console.log('r', r)

        if (r.state === 'success') {
            return r.msg
        }
        return Promise.reject(r.msg)
    }


    //NB: 原「限制帳號最大登入失敗(密碼錯誤)次數」之封鎖判定 2s timer 已移除 (D24-即時),
    //封鎖判定改於登入失敗當下同步處理 (見上 loginByAccountAndPassword catch).
    //但只失敗過一次、之後未再嘗試登入的帳號, 其 kpAccountLoginFailed[accountId] 不會被上述 catch
    //再次觸發剪枝, 窗外過期紀錄與 key 本身會永久殘留 (記憶體緩慢累積, D24 回歸, 詳 z審計報告v3.md F-1).
    //保留一個純剪枝用途之輕量 timer(不含封鎖判定, 避免與即時路徑重複觸發 blockAccount): 定期把窗外
    //已無有效紀錄之帳號 key 整個 delete(而非僅設為 []), 真正歸零記憶體佔用, 防撒網式帳號列舉放大累積.
    //重入略過與錯誤收斂由 wrapTimer 負責(R-ERR-01), 以下各計時器同
    setInterval(wrapTimer('accountLoginFailedPrune', async () => {

        //timeStart
        let timeStart = ot().add(-minForAccountLoginFailed, 'minute').format('YYYY-MM-DDTHH:mm:ss.SSSZ')

        //逐帳號剪枝, 窗內仍有紀錄則保留壓縮後陣列, 窗內全無則整個 delete key (pruneKpKey, R-CNT-01)
        await pmSeries(kpAccountLoginFailed, async (times, accountId) => {
            pruneKpKey(kpAccountLoginFailed, accountId, times, timeStart)
        })

    }, timerError), 2000)


    //kpTokenCallApi, 鍵為權杖列主鍵(tokens.id): 權杖查得列後才計次, 查無者不建立任何紀錄 (R-CNT-01)
    let kpTokenCallApi = mkKp()


    //blockAccountByToken, tokenId 為權杖列主鍵
    let blockAccountByToken = async (tokenId) => {

        //getTokenByKV
        let t = await p.getTokenByKV('id', tokenId)

        // //check, 不用檢測, 若resolve必定有, 若reject則由外部處理
        // if (!iseobj(t)) {
        // }

        //token, 權杖字串, 僅供診斷紀錄(遮罩後)
        let token = get(t, 'token', '')

        //isApp, 應用系統 token (isApp='y') 為受信任之系統整合 token, 無對應使用者, 不套用個人 token 之速率封鎖 (ADR-052).
        //原先靠 getGenUserByUserId 查無使用者而 reject 達成隱性豁免 (每 2 秒 console 洗版 3 行), 此處改為明確跳過並記 debug
        if (get(t, 'isApp', '') === 'y') {
            if (srLog && isfun(srLog.debug)) {
                srLog.debug({ event: 'fun-blockAccountByToken', key: 'appTokenSkipRateLimit', token: maskDiagToken(token) })
            }
            return
        }

        //userId
        let userId = get(t, 'userId', '')

        //check
        if (!isestr(userId)) {
            // console.log('tokenId', tokenId)
            // console.log('t', t)
            return Promise.reject(`invalid userId`)
        }

        //getGenUserByUserId, 取得使用者主鍵; 封鎖狀態於下方 [tokens, users] 鎖內重讀
        let u = await p.getGenUserByUserId(userId)

        // //check, 不用檢測, 若resolve必定有, 若reject則由外部處理
        // if (!iseobj(u)) {
        // }

        //[tokens, users] 鎖內: 重讀使用者(新鮮) → 判斷是否已封鎖 → 寫 timeBlocked → 撤銷 token, 同一把鎖完成 (S16; 理由同 blockAccount)
        await withTabLocks(['tokens', 'users'], async () => {

            //重讀 token 並再驗身分: 鎖外判定其為使用者 token 與擁有者後, 等鎖期間後台存檔可能已將其升為應用系統金鑰(受信任, 不套用個人速率封鎖)、換擁有者, 或已被登出 / 撤銷;
            //身分已與鎖外判定不符則不封鎖(以鎖內新鮮狀態為準)
            let tn = null
            await p.getTokenByKV('id', tokenId)
                .then((r) => {
                    tn = r
                })
                .catch(() => {})
            if (tn === null || get(tn, 'isApp', '') === 'y' || get(tn, 'userId', '') !== u.id) {
                return
            }

            //重讀使用者, 已被刪除則無從封鎖(其 token 已於刪除時同鎖撤銷)
            let us = await woItems.users.select({ id: u.id })
            if (size(us) !== 1) {
                return
            }

            //getBlockedByUser
            let b = await getBlockedByUser(us[0])

            //check
            if (b) {
                return //已封鎖, 禁止重複封鎖
            }

            //timeBlocked, 依照minBlockForTokenCallApi(min)更新封鎖時間
            let timeBlocked = ot().add(minBlockForTokenCallApi, 'minute').format('YYYY-MM-DDTHH:mm:ss.SSSZ')
            // console.log('timeBlocked', timeBlocked)

            //封鎖使用者, 須更新使用者timeBlocked; 經 procOrm 且 mustExist(只改不增), 更新者記 'system'; 逐筆檢查 (ADR-080)
            let errBlock = null
            await procOrm(SYSTEM_ID, 'users', 'save', [{
                id: u.id,
                timeBlocked,
            }], { mustExist: true })
                .catch((err) => {
                    errBlock = err
                })

            //封鎖使用者, 須刪除該 user 名下所有 token (含所用 token; 與 blockAccount 同為 multi-session 強制全部登出, 共用 p.revokeTokensByUserIdLocked 持鎖版);
            //原只刪所用 token, 封鎖期間該使用者其他裝置之既有登入照常可用, 與 spec E2E-005 及登入失敗封鎖不一致 (2026-10-11 改, ADR-080)
            //封鎖寫入失敗仍撤銷 (依意圖 fail closed, ADR-080)
            let errRevoke = null
            await p.revokeTokensByUserIdLocked(u.id)
                .catch((err) => {
                    errRevoke = err
                })

            //check, 失敗記錄後 reject
            if (errBlock !== null || errRevoke !== null) {
                logError({
                    event: 'fun-blockAccountByToken',
                    userId: u.id,
                    token: maskDiagToken(token),
                    errBlock: errBlock !== null ? getDiagBriefErr(errBlock, LOG_ERR_OPT) : '',
                    errRevoke: errRevoke !== null ? getDiagBriefErr(errRevoke, LOG_ERR_OPT) : '',
                })
                return Promise.reject(`failed to block account by token`)
            }

        })

    }


    //callApiByToken, tokenId 為權杖列主鍵: 只由查得權杖列者呼叫, 不得以請求送來之權杖字串呼叫 (R-CNT-01)
    let callApiByToken = async(tokenId) => {

        //default
        if (!kpTokenCallApi[tokenId]) {
            kpTokenCallApi[tokenId] = []
        }

        //儲存token的調用API紀錄
        kpTokenCallApi[tokenId].push(ot().format('YYYY-MM-DDTHH:mm:ss.SSSZ'))
        // console.log(tokenId, `kpTokenCallApi[tokenId]`, kpTokenCallApi[tokenId])

    }


    //getInforsByTokenCallApi
    let getInforsByTokenCallApi = async(tokenId) => {
        let rs = kpTokenCallApi[tokenId]
        if (rs === undefined) {
            rs = []
        }
        return rs
    }


    //getCountsByTokenCallApi
    let getCountsByTokenCallApi = async(tokenId) => {
        let rs = await getInforsByTokenCallApi(tokenId)
        let nrs = size(rs)
        return nrs
    }


    //timer, 限制token最大調用API次數
    setInterval(wrapTimer('tokenCallApi', async () => {

        //timeStart
        let timeStart = ot().add(-minForTokenCallApi, 'minute').format('YYYY-MM-DDTHH:mm:ss.SSSZ')
        // console.log('timeStart', timeStart)

        //偵測token調用API次數
        await pmSeries(kpTokenCallApi, async (times, tokenId) => {

            //recs, 提取指定時間範圍內的紀錄, 並更新容器: 僅保留指定時間範圍內的紀錄, 窗內無紀錄則刪除該鍵 (pruneKpKey, R-CNT-01)
            let recs = pruneKpKey(kpTokenCallApi, tokenId, times, timeStart)
            // console.log(tokenId, 'recs', recs)

            //容器或該鍵已被換掉 (times 為舊快照): 略過本鍵, 不據舊紀錄封鎖
            if (recs === null) {
                return
            }

            //nrecs
            let nrecs = size(recs)
            // console.log(tokenId, 'nrecs', nrecs)

            //check (D07: 門檻由 >= 改為 >, 即「次數 > 上限」才封鎖)
            if (nrecs > numForTokenCallApi) {
                // console.log(`tokenId[${tokenId}]: nrecs[${nrecs}] > numForTokenCallApi[${numForTokenCallApi}]`)

                //blockAccountByToken, 沒封鎖token, 是通過封鎖使用者且直接刪除使用userId之token; 逐token攔下, 一筆失敗不中斷其他token
                await blockAccountByToken(tokenId)
                    .catch((err) => {
                        console.log('err', getDiagBriefErr(err))
                    })

            }

        })

    }, timerError), 2000)


    //kpIpCallApi
    let kpIpCallApi = mkKp()


    //cleanKpIpCallApi
    let cleanKpIpCallApi = async () => {
        kpIpCallApi = mkKp()
    }


    //mkLogGate: 每個請求皆可能觸發之 log 其限流: 至多每 LOG_GATE_INTERVAL_MS 一筆; 回傳函數於本筆應記時回傳先前略過之次數(供下一筆以 suppressed 帶出), 應略過時回傳 null
    let mkLogGate = () => {
        let ts = null
        let nSuppressed = 0
        return () => {
            let now = Date.now()
            if (ts !== null) {
                if (now < ts) {
                    //時鐘回撥: 以現時重設窗口起點並略過本筆 (連續回撥亦不致每筆皆記)
                    ts = now
                    nSuppressed++
                    return null
                }
                if (now - ts < LOG_GATE_INTERVAL_MS) {
                    nSuppressed++
                    return null
                }
            }
            let suppressed = nSuppressed
            ts = now
            nSuppressed = 0
            return suppressed
        }
    }


    //logSafe: 執行記錄函數, 其失敗(同步拋錯或回傳被 reject 之 Promise)不外傳: 使用端之請求即可觸發者, 記錄器故障不應放大為請求失敗
    let logSafe = (fn) => {
        try {
            let r = fn()
            if (r && isfun(r.catch)) {
                r.catch(() => {})
            }
        }
        catch (err) {
            //診斷輸出失敗, 略過
        }
    }


    //warnInvalidForwardedFor: X-Forwarded-For 之值非合法 IP 而退回連線位址時限流記 warn (R-IP-01):
    //  該值為使用端可植入之任意字串, 只記長度與前 FORWARDED_PREVIEW_LEN 字元, 不整段寫入 log; srLog 未給或無 warn 函式時略過
    let gateForwarded = mkLogGate()
    let warnInvalidForwardedFor = (raw, ipUsed) => {
        if (!(srLog && isfun(srLog.warn))) {
            return
        }
        let suppressed = gateForwarded()
        if (suppressed === null) {
            return
        }
        logSafe(() => srLog.warn({
            event: 'fun-getIpByHeaders',
            key: 'invalidForwardedFor',
            len: raw.length,
            preview: maskDiagText(raw, [], { oneline: true, maxLen: FORWARDED_PREVIEW_LEN }), //請求標頭之原值(使用端可植入): 單行化(控制字元與格式字元含雙向字元換成 ?)、限長、並遮憑證樣式(D6)
            ip: ipUsed,
            suppressed,
        }))
    }


    //pickForwardedIp: X-Forwarded-For 之一段(已 trim 且非空)可否採用為來源 IP (R-IP-01, 單一擁有者), 回採用之 IP 或空字串:
    //  合法 IP(isIP 為 4 或 6 且長度 ≤ FORWARDED_IP_MAX_LEN)→ 原字串, 不改寫(不剝 ::ffff:、不改大小寫、不去 zone; ips 表以原字串精確比對封鎖列, 改寫則既有列不再命中)
    //  唯一之正規化: IPv4:port、[IPv6]:port 去 port 取 IP(部分雲端閘道於標頭帶來源 port; 退回連線位址則多層反代下全部使用者被視為同一閘道位址,
    //  頻率限制與自動封鎖將誤封所有人), 去後之 IP 仍須通過上列檢查; 去後仍非 IP 或非此兩種形式者回空字串, 由呼叫端退回連線位址並記 warn
    let pickForwardedIp = (raw) => {
        let ip = raw
        if (isIP(raw) === 0) {
            ip = ''
            let m4 = FORWARDED_RE_V4_PORT.exec(raw)
            let m6 = FORWARDED_RE_V6_PORT.exec(raw)
            let m = m4 || m6
            if (m && Number(m[2]) <= FORWARDED_PORT_MAX && isIP(m[1]) === (m4 ? 4 : 6)) {
                ip = m[1]
            }
        }
        if (ip.length > FORWARDED_IP_MAX_LEN) {
            return ''
        }
        return ip
    }


    //getIpByHeaders
    let getIpByHeaders = (req) => {

        //本機local開發階段
        // 請求直接從瀏覽器送到server, 沒有Proxy會沒有x-forwarded-for
        // 須靠 req.socket.remoteAddress 或 req.info.remoteAddress 來取得真實IP, 通常是 127.0.0.1 或 ::1

        //外網直接連入(無Proxy)
        // 例如用ngrok, 公網IP, 或直接暴露port, 請求會直接到達server不會有x-forwarded-for
        // 須靠 req.socket.remoteAddress 取得用戶真實IP, 例如 123.45.xxx.xxx

        //外網經Proxy(如Nginx, Cloudflare, 或其他反向代理)
        // 通常為生產環境, 真實IP會寫入x-forwarded-for
        // 須優先讀x-forwarded-for, 再fallback到remoteAddress

        //headers
        let headers = get(req, 'headers')

        //ip
        let ip = ''

        //x-forwarded-for, 內容為client, proxy1, proxy2,...要取第1個
        //取得之值經 pickForwardedIp 須為合法 IP 才採用(原樣不改寫; 僅 IPv4:port、[IPv6]:port 去 port); 非 IP 者不採用, 由下列連線位址補上並限流記 warn (R-IP-01)
        //信任邊界: 該標頭之真實性由最外層受信任之反向代理 / 防火牆保證, 本套件不做防偽造, 維持取最左段之語意 (使用者 2026-10-20 裁示)
        let ipInvalid = ''
        if (!isestr(ip)) {
            let c = get(headers, 'x-forwarded-for', '')
            let s = sep(c, ',')
            ip = get(s, 0, '')
            ip = trim(ip)
            if (isestr(ip)) {
                let ipPicked = pickForwardedIp(ip)
                if (!isestr(ipPicked)) {
                    ipInvalid = ip
                }
                ip = ipPicked
            }
        }

        //info.remoteAddress
        if (!isestr(ip)) {
            if (req && req.info && req.info.remoteAddress) {
                ip = req.info.remoteAddress
                ip = trim(ip)
            }
        }

        //socket.remoteAddress
        if (!isestr(ip)) {
            if (req && req.socket && req.socket.remoteAddress) {
                ip = req.socket.remoteAddress
                ip = trim(ip)
            }
        }

        //connection.remoteAddress
        if (!isestr(ip)) {
            if (req && req.connection && req.connection.remoteAddress) {
                ip = req.connection.remoteAddress
                ip = trim(ip)
            }
        }

        //標頭值非 IP: 已退回連線位址, 限流記 warn
        if (ipInvalid !== '') {
            warnInvalidForwardedFor(ipInvalid, ip)
        }

        //logshow, 只印標頭名稱: 標頭值含 authorization(Bearer 權杖)、帶 ?token= 之 referer 等憑證 (ADR-068)
        if (!isestr(ip)) {
            console.log('headers(keys)', Object.keys(headers || {}))
            console.log('can not get ip of user')
        }

        return ip
    }


    //getBlockedByOip
    let getBlockedByOip = async(oip) => {

        //check
        if (!iseobj(oip)) {
            return Promise.reject(`invalid oip`)
        }

        //timeBlocked
        let timeBlocked = get(oip, 'timeBlocked', '')
        // console.log('timeBlocked', timeBlocked)

        //check
        if (istimemsTZ(timeBlocked)) {

            //tn
            let tn = ot().format('YYYY-MM-DDTHH:mm:ss.SSSZ')
            // console.log('tn', tn)
            // console.log('timeBlocked', timeBlocked)
            // console.log('tn < timeBlocked', tn < timeBlocked)

            //check
            if (tn <= timeBlocked) {
                // console.log(ip, 'block', `tn[${tn}] <= timeBlocked[${timeBlocked}]`)
                return true //當前時間早於封鎖時間, 代表封鎖中
            }
            else {
                // console.log(ip, 'unblock', `tn[${tn}] > timeBlocked[${timeBlocked}]`)
                return false //當前時間已超過封鎖時間, 代表未封鎖
            }

        }
        else if (timeBlocked === '') {
            return false //未有封鎖時間, 代表未封鎖
        }

        return Promise.reject(`invalid timeBlocked[${timeBlocked}]`)
    }


    //getBlockedByIp
    let getBlockedByIp = async(ip) => {
        let errTemp = null

        //check
        if (!isestr(ip)) {
            return Promise.reject(`invalid ip`)
        }

        //getIpByKV
        let oip = null
        await p.getIpByKV('ip', ip)
            .then((res) => {
                oip = res
            })
            .catch((err) => {
                // console.log(err)
                let m = 'can not find the ip by keyIp[ip]'
                if (err === m) {
                    oip = null
                }
                else {
                    errTemp = m
                }
            })

        //check
        if (errTemp !== null) {
            return Promise.reject(errTemp)
        }

        //check
        if (oip === null) {
            return false //無此ip代表未封鎖, 直接回傳未封鎖狀態
        }

        //getBlockedByOip
        let b = await getBlockedByOip(oip)

        return b
    }


    //blockIpByIp
    // blockIpByIp 由 timer 單一 caller 觸發, pmSeries 保證序列化, 無 race; 詳 audit F-052 verifier 結論
    // (計時器之間互不競態, 但與後台 IP 清單存檔 / 計時器登錄新 IP 並行: 讀取與寫入整段在 ips 表鎖內, 規格 §7; S17 / S18)
    let blockIpByIp = async (ip) => {
        return await withTabLocks(['ips'], () => _blockIpByIp(ip))
    }


    //_blockIpByIp, 須於 ips 表鎖內呼叫
    let _blockIpByIp = async (ip) => {
        let errTemp = null

        //genTimeBlocked
        let genTimeBlocked = () => {
            let timeBlocked = ot().add(minBlockForIpCallApi, 'minute').format('YYYY-MM-DDTHH:mm:ss.SSSZ')
            return timeBlocked
        }

        //getIpByKV
        let oip = null
        await p.getIpByKV('ip', ip)
            .then((res) => {
                oip = res
            })
            .catch((err) => {
                // console.log(err)
                let m = 'can not find the ip by keyIp[ip]'
                if (err === m) {
                    oip = null
                }
                else {
                    errTemp = m
                }
            })

        //check
        if (errTemp !== null) {
            return Promise.reject(errTemp)
        }

        //check
        if (oip === null) {
            //無此ip, 須插入封鎖狀態之oip

            //timeBlocked, 依照minBlockForIpCallApi(min)更新封鎖時間
            let timeBlocked = genTimeBlocked()
            // console.log('timeBlocked', timeBlocked)

            //使用funNew產生oip
            oip = ds.ips.funNew({
                ip,
                timeBlocked,
            })
            // console.log('funNew', oip)

            //insert, 經 procOrm 戳記更新者 'system' (R-CONC-04)
            await procOrm(SYSTEM_ID, 'ips', 'insert', [oip])
                .catch((err) => {
                    errTemp = err
                })

            //check, 封鎖寫入失敗記錄後 reject (ADR-080)
            if (errTemp !== null) {
                logError({ event: 'fun-blockIpByIp', ip, err: getDiagBriefErr(errTemp, LOG_ERR_OPT) })
                return Promise.reject(errTemp)
            }

            return //跳出
        }

        //getBlockedByOip
        let b = await getBlockedByOip(oip)

        //check
        if (b) {
            return //已封鎖, 禁止重複封鎖
        }

        //timeBlocked, 依照minBlockForIpCallApi(min)更新封鎖時間
        let timeBlocked = genTimeBlocked()
        // console.log('timeBlocked', timeBlocked)

        //封鎖ip, 須更新ip的timeBlocked; 經 procOrm 且 mustExist(只改不增), 更新者記 'system'; 逐筆檢查 (ADR-080)
        let errSave = null
        await procOrm(SYSTEM_ID, 'ips', 'save', [{
            id: oip.id,
            timeBlocked,
        }], { mustExist: true })
            .catch((err) => {
                errSave = err
            })

        //check, 封鎖寫入失敗記錄後 reject; 計時器下一輪仍超限時會再嘗試封鎖
        if (errSave !== null) {
            logError({ event: 'fun-blockIpByIp', ip, err: getDiagBriefErr(errSave, LOG_ERR_OPT) })
            return Promise.reject(errSave)
        }

    }


    //isTrustedIp: 來源 IP 是否列於 ipsTrusted(啟動時已驗為合法 IP). 以 net.BlockList 比對位址而非字串:
    //  '192.0.2.5' 與雙協定監聽時所見之 '::ffff:192.0.2.5'、IPv6 之大小寫與縮寫視為同一位址; 只影響本判定, 取得與登錄之 IP 仍不改寫 (R-IP-01)
    let listTrusted = new BlockList()
    each(ipsTrusted, (ip) => {
        listTrusted.addAddress(ip, isIP(ip) === 4 ? 'ipv4' : 'ipv6')
    })
    let isTrustedIp = (ip) => {
        return isestr(ip) && listTrusted.check(ip, isIP(ip) === 4 ? 'ipv4' : 'ipv6')
    }


    //logBlockUnknown: 無法判定是否封鎖(取不到 IP、封鎖表讀取失敗、該列之封鎖時間格式不正確)而拒絕時記 error, 各原因分別限流(每個請求皆可能觸發):
    //  對外之回應與封鎖中相同, 不留紀錄則部署方無從分辨; 只記固定之原因鍵與來源 IP, 不記錯誤原文(封鎖時間不正確者其原文含欄位值)
    let kpGateBlockUnknown = {
        invalidIp: mkLogGate(),
        invalidTimeBlocked: mkLogGate(),
        readFailed: mkLogGate(),
    }
    let logBlockUnknown = (ip, err) => {
        if (!(srLog && isfun(srLog.error))) {
            return
        }
        let key = 'readFailed'
        if (!isestr(ip)) {
            key = 'invalidIp'
        }
        else if (isestr(err) && err.startsWith('invalid timeBlocked[')) {
            key = 'invalidTimeBlocked'
        }
        let suppressed = kpGateBlockUnknown[key]()
        if (suppressed === null) {
            return
        }
        logSafe(() => srLog.error({ event: 'fun-getBlockedByConnIp', key, ip, suppressed }))
    }


    //getBlockedByConnIp: 來源 IP 之封鎖檢查, 資料通道(verifyConn)與 HTTP 路由(routeWrap)之單一擁有者 (R-IPBLOCK-01, ADR-113), resolve 為是否拒絕, 不 reject:
    //  列於 ipsTrusted 者不查封鎖表, 恆不拒絕; 取不到 IP、查詢失敗或封鎖時間格式不正確者一律拒絕(fail closed)並記 log
    let getBlockedByConnIp = async(ip) => {
        if (isTrustedIp(ip)) {
            return false
        }
        let b = true
        await getBlockedByIp(ip)
            .then((res) => {
                b = res !== false //恰為 false 才算未封鎖
            })
            .catch((err) => {
                b = true
                logBlockUnknown(ip, err)
            })
        return b
    }


    //callApiByIp, 列於 ipsTrusted 者不計次, 故不會被自動封鎖
    let callApiByIp = async(ip) => {

        //check
        if (isTrustedIp(ip)) {
            return
        }

        //default
        if (!kpIpCallApi[ip]) {
            kpIpCallApi[ip] = []
        }

        //儲存ip的調用API紀錄
        kpIpCallApi[ip].push(ot().format('YYYY-MM-DDTHH:mm:ss.SSSZ'))
        // console.log(ip, `kpIpCallApi[ip]`, kpIpCallApi[ip])

    }


    //getInforsByIpCallApi
    let getInforsByIpCallApi = async(ip) => {
        let rs = kpIpCallApi[ip]
        if (rs === undefined) {
            rs = []
        }
        return rs
    }


    //getCountsByIpCallApi
    let getCountsByIpCallApi = async(ip) => {
        let rs = await getInforsByIpCallApi(ip)
        let nrs = size(rs)
        return nrs
    }


    //timer, 偵測新ip出現儲存至ips; 讀取或新增失敗由 wrapTimer 記錄(timer-error), 下一輪重試(原讀取失敗時重入鎖不釋放而永久停擺, ADR-085)
    //讀取已登錄 IP 清單、比對與新增整段在 ips 表鎖內(S19): 與後台 IP 清單存檔、自動封鎖寫入互斥; 載入後才登錄之 IP 使持舊畫面存檔者被拒(先動先贏), 不致被整表存檔刪除 (X4)
    setInterval(wrapTimer('ipDetectNew', () => withTabLocks(['ips'], async () => {

        //getIpsList
        let oips = await p.getIpsList()
        // console.log('oips', oips)

        //ips, 鍵為使用端可植入之字串 (X-Forwarded-For), 以自有鍵取得 (R-KEY-01 / R-OBJ-ITER-01);
        //於讀完 ips 清單後才取鍵: 讀取等待期間已被剪枝刪除之鍵不再登錄 (R-CNT-01), 同期新出現者一併登錄
        let ips = Object.keys(kpIpCallApi)
        // console.log('ips', ips)

        //kpIpOld
        let kpIpOld = mkKp()
        each(oips, (oip) => {
            let ip = oip.ip
            kpIpOld[ip] = true
        })

        //kpIpNew
        let kpIpNew = mkKp()
        each(ips, (ip) => {
            kpIpNew[ip] = true
        })

        //ipsNew
        let ipsNew = []
        for (let ip of Object.keys(kpIpNew)) {
            if (!haskey(kpIpOld, ip)) {
                ipsNew.push(ip)
            }
        }
        // console.log('ipsNew', ipsNew)

        //oipsNew
        let oipsNew = map(ipsNew, (ip) => {

            //使用funNew產生oip
            let oip = ds.ips.funNew({
                ip,
            })
            // console.log('funNew', oip)

            return oip
        })
        // console.log('oipsNew', oipsNew)

        //insert, 經 procOrm 戳記更新者 'system' (R-CONC-04); 無新 IP 時不呼叫
        if (size(oipsNew) > 0) {
            await procOrm(SYSTEM_ID, 'ips', 'insert', oipsNew)
        }

    }), timerError), 2000)


    //timer, 限制ip最大調用API次數
    setInterval(wrapTimer('ipCallApi', async () => {

        //timeStart
        let timeStart = ot().add(-minForIpCallApi, 'minute').format('YYYY-MM-DDTHH:mm:ss.SSSZ')
        // console.log('timeStart', timeStart)

        //偵測ip調用API次數
        await pmSeries(kpIpCallApi, async (times, ip) => {

            //recs, 提取指定時間範圍內的紀錄, 並更新容器: 僅保留指定時間範圍內的紀錄, 窗內無紀錄則刪除該鍵 (pruneKpKey, R-CNT-01)
            let recs = pruneKpKey(kpIpCallApi, ip, times, timeStart)
            // console.log(ip, 'recs', recs)

            //容器或該鍵已被換掉 (times 為舊快照, 例: 計時器等待前一鍵之封鎖寫入時 cleanKpIpCallApi 清空計數): 略過本鍵, 不據舊紀錄封鎖
            if (recs === null) {
                return
            }

            //nrecs
            let nrecs = size(recs)
            // console.log(ip, 'nrecs', nrecs)

            //check (D07: 門檻由 >= 改為 >, 即「次數 > 上限」才封鎖)
            if (nrecs > numForIpCallApi) {
                // console.log(`ip[${ip}]: nrecs[${nrecs}] > numForIpCallApi[${numForIpCallApi}]`)

                //blockIpByIp, 逐ip攔下, 一筆失敗不中斷其他ip
                await blockIpByIp(ip)
                    .catch((err) => {
                        console.log('err', getDiagBriefErr(err))
                    })

            }

        })

    }, timerError), 2000)


    //getKpKeyCounts: 三個計數容器目前之鍵數 (診斷用; 例: 確認剪枝後鍵確實退場, R-CNT-01)
    let getKpKeyCounts = async () => {
        return {
            accountLoginFailed: Object.keys(kpAccountLoginFailed).length,
            tokenCallApi: Object.keys(kpTokenCallApi).length,
            ipCallApi: Object.keys(kpIpCallApi).length,
        }
    }


    //pp
    let pp = {

        loginByAccountAndPassword,

        cleanKpAccountLoginFailed,
        cleanKpIpCallApi,
        getKpKeyCounts,

        // getEndByToken, //等同於p._checkToken(此未提供外部使用), 類似p.checkToken(resolve只回傳true, reject代表無效token與錯誤)
        getBlockedByAccount,
        getBlockedByIp,

        callApiByToken,
        getInforsByTokenCallApi,
        getCountsByTokenCallApi,

        getIpByHeaders,
        getBlockedByConnIp,

        callApiByIp,
        getInforsByIpCallApi,
        getCountsByIpCallApi,

    }


    return pp
}


export default proc
