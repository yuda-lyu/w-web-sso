import path from 'path'
import fs from 'fs'
import get from 'lodash-es/get.js'
import size from 'lodash-es/size.js'
import every from 'lodash-es/every.js'
import iseobj from 'wsemi/src/iseobj.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isstr from 'wsemi/src/isstr.mjs'
import ispint from 'wsemi/src/ispint.mjs'
import isearr from 'wsemi/src/isearr.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import isErr from 'wsemi/src/isErr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import cint from 'wsemi/src/cint.mjs'
import strleft from 'wsemi/src/strleft.mjs'
import strright from 'wsemi/src/strright.mjs'
import strdelright from 'wsemi/src/strdelright.mjs'
import pm2resolve from 'wsemi/src/pm2resolve.mjs'
import fsIsFolder from 'wsemi/src/fsIsFolder.mjs'
import fsIsFile from 'wsemi/src/fsIsFile.mjs'
import replace from 'wsemi/src/replace.mjs'
import WServHapiServer from 'w-serv-hapi/src/WServHapiServer.mjs'
import WServOrm from 'w-serv-orm/src/WServOrm.mjs'
import { SAFE_KEYS } from 'w-serv-orm/src/safeKeys.mjs'
import getDiag from 'wsemi/src/getDiag.mjs'
import getDiagSecrets from 'wsemi/src/getDiagSecrets.mjs'
import getDiagShape from 'wsemi/src/getDiagShape.mjs'
import genDiagFunLog from 'wsemi/src/genDiagFunLog.mjs'
import maskDiagToken from 'wsemi/src/maskDiagToken.mjs'
import maskDiagHttpUrl from 'wsemi/src/maskDiagHttpUrl.mjs'
import ds from '../src/schema/index.mjs'
import * as s from '../src/plugins/mShare.mjs'
import srLogInit, { logText, logKey, logResKey, logMsgKey, maskKv } from './srLog.mjs'
import srEmailInit from './srEmail.mjs'
import guardOrm from './guardOrm.mjs'
import procCore, { timingSafePasswordEqual } from './procCore.mjs'
import procLang from './procLang.mjs'
import procProtect from './procProtect.mjs'
import procStaInfor from './procStaInfor.mjs'
import procSettings from './procSettings.mjs'
import { readOpt } from './readOpt.mjs'
import getIgnoredOrmKeys from './getIgnoredOrmKeys.mjs'
import { defaultPasswordPolicy } from './defaultPasswordPolicy.mjs'


/**
 * WWebSso 單一登入(SSO)伺服器
 *
 * 建立SSO web服務: 使用者登入/自動登入/登出, 自助註冊與email驗證, 變更/重設密碼與通知信,
 * token發放/驗證/更新, 後台使用者/金鑰/IP管理與統計資訊, 以及供外部系統查驗token與使用者資訊之API
 *
 * 來源IP(IP封鎖、調用頻率限制、新IP登錄與統計)取自資料通道請求標頭X-Forwarded-For之第一段(最左)：須為合法IP(net.isIP)才採用且原樣不改寫，
 * 非IP字串(含標記、超長等)退回連線位址並限流記一筆warn；無此標頭或為空亦取連線位址。
 * 信任邊界：本套件信任該標頭且不做防偽造(偽造防護屬防火牆/反向代理之責)——直接對外提供服務(前方無反向代理)時，用戶端可任意填寫合法格式之IP(規避封鎖、冒用他人IP)；
 * 部署於反向代理後時，請由最外層受信任之代理覆寫(而非附加)該標頭。僅/api/cleanKpIpCallApi與/api/cleanKpAccountLoginFailed取連線位址，不受影響
 *
 * @class
 * @param {Function} WOrm 輸入資料庫ORM函數
 * @param {String} url 輸入資料庫連線字串，例如w-orm-lmdb為'./db'，或w-orm-mongodb為'mongodb://username:password@$127.0.0.1:27017'
 * @param {String} db 輸入資料庫名稱字串
 * @param {String} [pathSettings='./settings.json'] 輸入設定檔案路徑字串，檔案為json5格式，非既存檔案則回退'./settings.json'，預設'./settings.json'
 * @param {Object} [optExt={}] 輸入額外設定物件，與設定檔內容合併且同名鍵以optExt為準，以下各鍵亦可直接寫於設定檔(各鍵之預設值與範例詳套件自帶settings.json)，預設{}。設定檔與optExt皆只讀自有屬性、每鍵只取一次(不讀原型鏈、不受Object.prototype汙染)；optExt須為一般物件(undefined、null視為未給)，給了而非一般物件(陣列、字串、數字、class實例等)者啟動時拋錯'invalid opt: must be a readable object'。一般鍵(語系、顯示、y/n旗標、mappingBy、信件模板等)給了而無效者取預設；serverPort、數值限制鍵(minExpired與各minFor、numFor、minBlockFor鍵)與logNumKeep給了而無效者啟動時拋錯(錯誤訊息只含鍵名與合法範圍，不含傳入之值)，未給(undefined、null)取預設
 * @param {Integer} [optExt.serverPort=11007] 輸入伺服器通訊port整數，須為1至65535之整數(數字字串如'8080'亦收)，未給(undefined、null)取預設，給了而無效(含''、0、'abc'、小數、超出範圍)啟動時拋錯'invalid opt.serverPort: must be an integer from 1 to 65535'，預設11007
 * @param {Boolean} [optExt.useCheckUser] 已停用(w-serv-orm 1.1.9 已移除)，本套件不轉交；給予undefined、null、false以外之值即忽略並於啟動時記警告。寫入之授權由各功能自行負責(清單儲存須為系統管理者或具對應權限之應用系統金鑰，自助註冊為公開流程)
 * @param {Function} [optExt.getUserById] 已停用(w-serv-orm 1.1.9 已移除)，本套件不轉交；給予undefined、null、false以外之值即忽略並於啟動時記警告
 * @param {Boolean} [optExt.useExcludeWhenNotAdmin] 已停用(w-serv-orm 1.1.9 已移除)，本套件不轉交；給予undefined、null、false以外之值即忽略並於啟動時記警告
 * @param {Object} [optExt.webName={}] 輸入站台名稱物件，至少包含語系eng與cht鍵的名稱，預設{}
 * @param {Object} [optExt.webDescription={}] 輸入站台描述物件，至少包含語系eng與cht鍵的名稱，預設{}
 * @param {String} [optExt.webLogo=''] 輸入站台logo字串，採base64格式，預設''
 * @param {Array} [optExt.webBackgoundGradientColors=['#FFE0B2', '#FFCC80', '#FFF59D', '#F2D6A2', '#F0CC88']] 輸入使用者登入頁顏色陣列，前3色為背景線性linear-gradient，第4色為登入區塊背景色，第5色為站台logo背景色，若不給則預設白色。預設['#FFE0B2', '#FFCC80', '#FFF59D', '#F2D6A2', '#F0CC88']
 * @param {String} [optExt.webKey=''] 輸入站台識別字串，預設''
 * @param {String} [optExt.salt=''] 輸入密碼加鹽字串，預設''
 * @param {Number} [optExt.minExpired=30] 輸入創建或更新金鑰有效時間，單位分鐘(min)，須為大於0且不超過100000000之數值(數字字串亦收；不收'0x10'、'Infinity'等)，給了而無效啟動時拋錯，預設30
 * @param {Number} [optExt.minForAccountLoginFailed=10] 輸入限制帳號最大登入失敗(密碼錯誤)次數之判準時間，單位分鐘(min)，值域同minExpired，預設10
 * @param {Integer} [optExt.numForAccountLoginFailed=3] 輸入限制帳號最大登入失敗(密碼錯誤)之次數整數，須為1至1000000000之整數(數字字串亦收)，給了而無效啟動時拋錯，預設3
 * @param {Number} [optExt.minBlockForAccountLoginFailed=30] 輸入限制帳號最大登入失敗(密碼錯誤)次數之觸發後封鎖時間，單位分鐘(min)，值域同minExpired，預設30
 * @param {Number} [optExt.minForTokenCallApi=10] 輸入限制token最大調用API次數之判準時間，單位分鐘(min)，值域同minExpired，預設10
 * @param {Integer} [optExt.numForTokenCallApi=1000] 輸入限制token最大調用API之次數整數，值域同numForAccountLoginFailed，預設1000
 * @param {Number} [optExt.minBlockForTokenCallApi=30] 輸入限制token最大調用API次數之觸發後封鎖時間，單位分鐘(min)，值域同minExpired，預設30
 * @param {Number} [optExt.minForIpCallApi=10] 輸入限制IP最大調用API次數之判準時間，單位分鐘(min)，值域同minExpired，預設10
 * @param {Integer} [optExt.numForIpCallApi=10000] 輸入限制IP最大調用API之次數整數，值域同numForAccountLoginFailed，預設10000
 * @param {Number} [optExt.minBlockForIpCallApi=30] 輸入限制IP最大調用API次數之觸發後封鎖時間，單位分鐘(min)，值域同minExpired，預設30
 * @param {String} [optExt.userLogo=''] 輸入使用者logo字串，採base64格式，預設''
 * @param {String} [optExt.subfolder=''] 輸入站台所在子目錄字串，提供站台位於內網採反向代理進行服務時，故需支援位於子目錄情形，預設''
 * @param {String} [optExt.mappingBy='email'] 輸入外部系統識別使用者token後所提供之資料物件，與權限系統之使用者資料物件，兩者間查找之對應欄位，可選'id'、'email'、'name'，預設'email'
 * @param {Object} [optExt.kpLangExt={}] 輸入擴充前端語系物件，預設{}
 * @param {String} [optExt.logFd='./logs'] 輸入log紀錄儲存位置字串，相對路徑以工作目錄解析，資料夾不可建立時(例如上層為檔案)於啟動時拋錯(w-syslog 1.0.33起，早於建立資料庫)，預設'./logs'
 * @param {String} [optExt.logInterval='hr'] 輸入log紀錄檔案拆檔時長字串，預設'hr'
 * @param {Integer} [optExt.logNumKeep=null] 輸入log檔保留數上限整數，須為1至1000000000之整數(數字字串亦收)，超出者自最舊刪除，未給(undefined、null、'')採w-syslog預設(hr模式365*24、day模式365)，給了而無效啟動時拋錯'invalid opt.logNumKeep: must be an integer from 1 to 1000000000'，預設null
 * @param {String} [optExt.emSrcEmail=null] 輸入email寄信用email字串，預設null
 * @param {String} [optExt.emSrcPW=null] 輸入email寄信用密碼字串，預設null
 * @param {String} [optExt.emSrcHost=null] 輸入email寄信用host字串，預設null
 * @param {String} [optExt.emSrcPort=null] 輸入email寄信用port整數，預設null
 * @param {Boolean} [optExt.allowUserRegistration=false] 輸入是否開放使用者自助註冊布林值，新功能採opt-in，須明確給true才啟用，預設false
 * @param {String} [optExt.siteUrl=''] 輸入站台前端網址字串，選填(目前僅保留供未來使用，尚無功能讀取)，預設''
 * @param {String} [optExt.verifyBaseUrl=''] 輸入後端API base URL字串，用於組出註冊驗證信內之連結，當allowUserRegistration=true且部署於非本機環境時必填，不給則回退'http://localhost:{serverPort}'(僅本機開發可用)，預設''
 * @param {Object} [optExt.passwordPolicy={詳見server/defaultPasswordPolicy.mjs}] 輸入密碼政策物件，不給則採程式內建預設；有給則以內建預設為底淺層merge(可只給欲調整之欄位如minLength，未給欄位沿用內建)，merge後13個子欄位(minLength、maxLength、requireLetter、requireUppercase、requireLowercase、requireDigit、requireSpecial、noSpace、onlyAscii、forbiddenChars、noConsecutiveCharsFromAccount、consecutiveCharsMinMatch、commonPasswordBlacklist)逐欄驗證，型別錯即啟動時throw，預設內建政策
 * @param {Array} [optExt.cleanKpIpCallApiForIps=['127.0.0.1','::1','::ffff:127.0.0.1']] 輸入允許呼叫/api/cleanKpIpCallApi的連線IP白名單陣列，預設本機IP
 * @param {String} [optExt.cleanKpIpCallApiForToken=''] 輸入呼叫/api/cleanKpIpCallApi須附帶之識別token字串，預設''
 * @param {Array} [optExt.cleanKpAccountLoginFailedForIps=['127.0.0.1','::1','::ffff:127.0.0.1']] 輸入允許呼叫/api/cleanKpAccountLoginFailed的連線IP白名單陣列，預設本機IP
 * @param {String} [optExt.cleanKpAccountLoginFailedForToken=''] 輸入呼叫/api/cleanKpAccountLoginFailed須附帶之識別token字串，預設''
 * @param {String} [optExt.pathTemplate=''] 輸入自訂結果頁模板資料夾路徑字串，內放verifyEmailResult.html即覆寫內建結果頁模板(缺檔回退套件內建)，不給則採內建模板，預設''
 * @param {Object} [optExt.chpwEmTitle={}] 輸入變更密碼通知信標題物件，逐語系鍵(eng、cht)各自給文字，或給檔案路徑(絕對或基於啟動路徑之相對，檔案存在即讀檔作為文字，不存在則原樣視為文字)，未給之語系採內建語系文字，預設{}
 * @param {Object} [optExt.chpwEmContent={}] 輸入變更密碼通知信內容物件，逐語系鍵(eng、cht)各自給HTML字串或檔案路徑(檔案存在即讀檔作為內容)，支援{sender}與{name}置換符，未給之語系採內建語系文字，預設{}
 * @param {Object} [optExt.regVerifyEmTitle={}] 輸入註冊驗證信標題物件，逐語系鍵(eng、cht)各自給文字或檔案路徑(檔案存在即讀檔作為文字)，未給之語系採內建語系文字，預設{}
 * @param {Object} [optExt.regVerifyEmContent={}] 輸入註冊驗證信內容物件，逐語系鍵(eng、cht)各自給HTML字串或檔案路徑(檔案存在即讀檔作為內容)，支援{sender}、{name}與{verifyUrl}置換符，未給之語系採內建語系文字，預設{}
 * @param {Object} [optExt.resetPwEmTitle={}] 輸入重設密碼通知信標題物件，逐語系鍵(eng、cht)各自給文字或檔案路徑(檔案存在即讀檔作為文字)，未給之語系採內建語系文字，預設{}
 * @param {Object} [optExt.resetPwEmContent={}] 輸入重設密碼通知信內容物件，逐語系鍵(eng、cht)各自給HTML字串或檔案路徑(檔案存在即讀檔作為內容)，支援{sender}、{name}、{account}與{newPassword}置換符，未給之語系採內建語系文字，預設{}
 * @param {Object} [optExt.userRegistrationVerifySuccess={}] 輸入註冊驗證結果頁「驗證成功」訊息物件，逐語系鍵(eng、cht)各自給文字或檔案路徑(檔案存在即讀檔作為文字)，代入verifyEmailResultContent之{message}，未給之語系採內建語系文字，預設{}
 * @param {Object} [optExt.verifyEmailAlreadyVerified={}] 輸入註冊驗證結果頁「帳號已完成驗證」訊息物件，逐語系鍵(eng、cht)各自給文字或檔案路徑，代入{message}，未給之語系採內建語系文字，預設{}
 * @param {Object} [optExt.verifyEmailInvalidToken={}] 輸入註冊驗證結果頁「驗證連結無效或已失效」訊息物件，逐語系鍵(eng、cht)各自給文字或檔案路徑，代入{message}，未給之語系採內建語系文字，預設{}
 * @param {Object} [optExt.verifyEmailFailed={}] 輸入註冊驗證結果頁「驗證失敗(寫入驗證時間失敗，連結仍有效可再點)」訊息物件，逐語系鍵(eng、cht)各自給文字或檔案路徑，代入{message}，未給之語系採內建語系文字，預設{}
 * @param {String} [optExt.verifyEmailResultContent=''] 輸入註冊驗證結果頁HTML字串或檔案路徑(檔案存在即讀檔作為內容)，支援{title}與{message}置換符({message}依請求lang代入對應語系文字故單一模板即可)，未給採pathTemplate之verifyEmailResult.html(缺檔回退套件內建模板)，預設''
 * @returns {Object} 回傳w-serv-hapi之伺服器事件物件(WServHapiServer)：可監聽error事件(啟動失敗與執行期錯誤，內容依來源層而異，未監聽時由w-serv-hapi以console.error輸出)；ready()回傳promise，伺服器啟動成功時resolve為hapi伺服器實體、失敗時以原錯誤reject；stop()回傳promise，停止hapi伺服器與其通訊層資源，恆resolve，惟不停止本套件之背景計時器(帳號、權杖與IP之封鎖偵測)與資料庫連線，呼叫後行程仍持續(本套件尚未提供完整停止)；getServer()與getInstWConverServer()回傳promise，分別resolve為hapi伺服器實體與通訊實體
 */
function WWebSso(WOrm, url, db, pathSettings, optExt = {}) {
    let instWServHapiServer = null

    //check WOrm
    if (!isfun(WOrm)) {
        console.log('invalid WOrm', getDiagShape(WOrm)) //建構參數之傳入值一律不輸出, 只給型別 (ADR-101)
        throw new Error('invalid WOrm')
    }

    //check url
    if (!isestr(url)) {
        console.log('invalid url', typeof url) //url 為連線字串(含帳密), 不輸出其值
        throw new Error('invalid url')
    }

    //check db
    if (!isestr(db)) {
        console.log('invalid db', getDiagShape(db))
        throw new Error('invalid db')
    }

    //check pathSettings
    if (!fsIsFile(pathSettings)) {
        pathSettings = './settings.json'
    }

    //setFilepath
    procSettings.setFilepath(pathSettings)

    //opt 與 rd, 設定檔內容(getSettings)與外部傳入之 optExt 疊合(只取自有可列舉鍵、每鍵只取一次、不讀繼承鍵與點路徑, optExt 之鍵覆寫設定檔), rd 為其讀取函數(wsemi getOptReader, 輸入參數之檢測機制 V4 / V11);
    //optExt 給了而非一般物件(陣列、字串、數字、類別實例等)時 opt 原樣為該值: 一般之鍵取預設, 嚴格之鍵(如 serverPort)拋 invalid opt: must be a readable object. 本函數內所有 opt 之讀取皆經 rd(內部傳遞之物件如 procCore / procProtect 之參數不在此列)
    let { opt, rd } = readOpt('WWebSso', procSettings.getSettings(), optExt)

    //serverPort, 監聽埠決定服務位置與註冊驗證信之網址(verifyBaseUrl 之預設), 屬安全相關鍵(輸入參數之檢測機制 K3 例外, 同 w-web-api): 給了而無效(非 1~65535 之整數, 如 '0x10'、70000、-1、'abc'、1.5)即拋錯,
    //未給(undefined、null)用 11007; 有效之數字字串(如 '11007')於此轉為數值(檢測之值即使用之值, K4)
    let serverPort = rd.strictInt('serverPort', 11007, { use: 'port' }, 'an integer from 1 to 65535')

    //以下十個數值鍵皆為安全相關(限制登入失敗與 API 調用頻率、權杖有效時間; 輸入參數之檢測機制 K3 例外), 給了而無效即拋錯(fail-closed, 不靜默退回預設), 未給(undefined、null)用預設; 有效者於此轉為數值(檢測之值即使用之值, K4),
    //下游(procCore、procProtect)一律拿到 number. 原寫法只以 ispnum 判斷而不轉值, '0x10'、'Infinity' 等通過判斷、其後靠 JS 隱含轉型(minExpired 為 'Infinity' 時 dayjs 產生 Invalid Date 寫入權杖到期時間, numFor* 為 'Infinity' 等於關閉封鎖);
    //無效 = 非有限數、非正數(0、負數)、超過上限; 分鐘類鍵允許小數(可小於 1 分鐘, 測試與演練用)、上限 1e8 分鐘(約 190 年, 使 Date 運算不溢位); 次數類鍵須為整數(1 ~ 1e9).
    //與 serverPort 同置於 srLog 初始化之前: 嚴格檢測全數完成後才建立任何資源(w-syslog 之背景寫檔與計時器), 無效即拋時不留殘餘
    let specMin = { gt: 0, max: 1e8 }
    let descMin = 'a number greater than 0 and at most 100000000'
    let specNum = { min: 1, max: 1e9 }
    let descNum = 'an integer from 1 to 1000000000'

    //minExpired, 使用者成功登入後產生token之有效時間(分鐘)
    let minExpired = rd.strictNum('minExpired', 30, specMin, descMin)

    //minForAccountLoginFailed, 限制帳號最大登入失敗(密碼錯誤)次數之判準時間(分鐘)
    let minForAccountLoginFailed = rd.strictNum('minForAccountLoginFailed', 10, specMin, descMin)

    //numForAccountLoginFailed, 限制帳號最大登入失敗(密碼錯誤)之次數
    let numForAccountLoginFailed = rd.strictInt('numForAccountLoginFailed', 3, specNum, descNum)

    //minBlockForAccountLoginFailed, 限制帳號最大登入失敗(密碼錯誤)次數之觸發後封鎖時間(分鐘)
    let minBlockForAccountLoginFailed = rd.strictNum('minBlockForAccountLoginFailed', 30, specMin, descMin)

    //minForTokenCallApi, 限制token最大調用API次數之判準時間(分鐘)
    let minForTokenCallApi = rd.strictNum('minForTokenCallApi', 10, specMin, descMin)

    //numForTokenCallApi, 限制token最大調用API之次數
    let numForTokenCallApi = rd.strictInt('numForTokenCallApi', 1000, specNum, descNum)

    //minBlockForTokenCallApi, 限制token最大調用API次數之觸發後封鎖時間(分鐘)
    let minBlockForTokenCallApi = rd.strictNum('minBlockForTokenCallApi', 30, specMin, descMin)

    //minForIpCallApi, 限制IP最大調用API次數之判準時間(分鐘)
    let minForIpCallApi = rd.strictNum('minForIpCallApi', 10, specMin, descMin)

    //numForIpCallApi, 限制IP最大調用API之次數
    let numForIpCallApi = rd.strictInt('numForIpCallApi', 10000, specNum, descNum)

    //minBlockForIpCallApi, 限制IP最大調用API次數之觸發後封鎖時間(分鐘)
    let minBlockForIpCallApi = rd.strictNum('minBlockForIpCallApi', 30, specMin, descMin)

    //srLog, 提前初始化(僅依賴opt之logFd/logInterval), 使後續啟動期訊息可雙寫入log
    let srLog = srLogInit(opt)

    //logBoot, 啟動期訊息: console 與 srLog 雙寫(stdout 供互動可見, srLog 供與其他事件同源查閱)
    let logBoot = (level, msg) => {
        console.log(`[${level.toUpperCase()}] ${msg}`)
        srLog[level]({ event: 'boot', msg })
    }

    //ignoredOrmKeys, w-serv-orm 已移除之使用者檢查設定: 本套件不轉交(WServOrm 之 opt 只給 funLog); settings / optExt 仍給予且其值會被上游拒絕者忽略並記警告,
    //使舊設定照常啟動(若轉交, w-serv-orm 1.1.10 起於建構時拋錯). 寫入之授權由各功能自行負責(清單儲存先經 checkToken, 自助註冊為公開流程) (ADR-083 / ADR-085)
    //警告只寫出被列出之鍵名, 理由文字不含其他鍵名(R-ORM-02)
    let ignoredOrmKeys = getIgnoredOrmKeys(opt)
    if (size(ignoredOrmKeys) > 0) {
        logBoot('warn', `settings / optExt 之 ${ignoredOrmKeys.join('、')} 已忽略: w-serv-orm 1.1.9 起已移除此類使用者檢查設定, 本套件之寫入皆於各功能內以權杖授權(使用者須為系統管理者、應用系統金鑰須具對應權限), 自助註冊為公開流程, 請自設定移除`)
    }

    //webName(逐語系物件, 非物件取 {}, procLang 內亦以 iseobj 把關)
    let webName = rd('webName', {}, iseobj, 'a non-empty object', '{}')

    //webDescription(同 webName)
    let webDescription = rd('webDescription', {}, iseobj, 'a non-empty object', '{}')

    //webLogo
    let webLogo = rd('webLogo', '', isstr, 'a string', `''`)

    //webBackgoundGradientColors
    let webBackgoundGradientColors = rd('webBackgoundGradientColors', ['#FFE0B2', '#FFCC80', '#FFF59D', '#F2D6A2', '#F0CC88'], isearr, 'a non-empty array', 'the built-in colors')

    //webKey
    let webKey = rd('webKey', '', isstr, 'a string', `''`)

    //salt (作為 per-user scrypt 之伺服器端 pepper; per-user 隨機 salt 已在 hashPassword 內處理)
    //值由引用方於 settings 自行決定 (settings.json 之 '{salt}' 僅為範例值), 亦可經環境變數 SALT 覆寫; 套件不檢查、不限制其內容(故以 rd.read 取原值: 只讀自有鍵且只取一次, 不加型別檢查, 未給者為 '')
    let salt = rd.read('salt')
    if (salt === undefined || salt === null) {
        salt = ''
    }
    if (isestr(process.env.SALT)) {
        salt = process.env.SALT
    }

    //diag, 本套件之診斷遮罩實例(wsemi getDiag, R-DIAG-01 / R-ORM-04; 規格見 dspec〈診斷輸出與遮罩〉): 只宣告秘密來源並使用其 err / mask, 不自寫任何遮罩;
    //秘密 = 資料庫連線字串 url、寄信帳密(emSrcEmail / emSrcPW). 外來值(資料庫驅動、寄信之 reject 原文)於進入本套件時一次遮罩(guardOrm 包 woItems、srEmail.send 內 catch),
    //本套件自身以固定詞彙組成之 reject(如 tokenExpired)不經遮罩. 診斷輸出之 funLog 另由 genDiagFunLog 轉寫(只寫安全摘要), 不經本實例之出口
    let diag = getDiag({}, {
        secrets: getDiagSecrets({
            urls: [url],
            username: rd('emSrcEmail', '', isstr, 'a string', `''`),
            password: rd('emSrcPW', '', isstr, 'a string', `''`),
        }),
    })

    //(serverPort 與十個數值鍵之嚴格讀取已前移至 srLog 初始化之前, 見上)

    //cleanKpIpCallApiForIps, 允許呼叫 /api/cleanKpIpCallApi 的連線 IP 白名單(無效退回僅本機之預設, 為最嚴之集合, 故不須拋錯)
    let cleanKpIpCallApiForIps = rd('cleanKpIpCallApiForIps', ['127.0.0.1', '::1', '::ffff:127.0.0.1'], isearr, 'a non-empty array', 'the loopback addresses')

    //cleanKpIpCallApiForToken, 呼叫 /api/cleanKpIpCallApi 須附帶之識別 token(非字串視為未設定, 該 API 一律拒絕)
    let cleanKpIpCallApiForToken = rd('cleanKpIpCallApiForToken', '', isstr, 'a string', `''`)

    //cleanKpAccountLoginFailedForIps, 允許呼叫 /api/cleanKpAccountLoginFailed 的連線 IP 白名單(同上)
    let cleanKpAccountLoginFailedForIps = rd('cleanKpAccountLoginFailedForIps', ['127.0.0.1', '::1', '::ffff:127.0.0.1'], isearr, 'a non-empty array', 'the loopback addresses')

    //cleanKpAccountLoginFailedForToken, 呼叫 /api/cleanKpAccountLoginFailed 須附帶之識別 token(同上)
    let cleanKpAccountLoginFailedForToken = rd('cleanKpAccountLoginFailedForToken', '', isstr, 'a string', `''`)

    //allowUserRegistration, 是否開放使用者自助註冊, 新功能採opt-in, 未給預設false, 引用方明確設true才啟用(===true嚴格判定, 免'y'等字串誤開)
    let allowUserRegistration = rd('allowUserRegistration', false, (v) => v === true, 'true', 'false')

    //siteUrl, 站台前端網址, 選填(目前僅保留傳遞供未來使用, 尚無功能讀取, 不強制安裝方提供)
    let siteUrl = rd('siteUrl', '', isestr, 'a non-empty string', `''`)

    //passwordPolicy, 未給時採程式內建預設; 有給時以內建預設為底做淺層merge(只給部分欄位如minLength亦可, 未給欄位沿用內建, 未來新增欄位不構成破壞性變更), merge後逐欄嚴格驗證(給了就必須給對)
    let passwordPolicy = rd.read('passwordPolicy') //保留原判斷(非非空物件即採內建預設並記 info): 以 rd.read 取原值(只讀自有鍵、只取一次), 欄位內容由下方逐欄嚴格驗證(拋錯)
    if (!iseobj(passwordPolicy)) {
        passwordPolicy = defaultPasswordPolicy
        logBoot('info', 'settings 未提供 passwordPolicy, 採用程式內建預設密碼政策')
    }
    else {
        passwordPolicy = {
            ...defaultPasswordPolicy,
            ...passwordPolicy,
        }
    }
    let ppMinLength = get(passwordPolicy, 'minLength')
    if (!ispint(ppMinLength) || cint(ppMinLength) < 1) {
        throw new Error('invalid passwordPolicy.minLength: must be a positive integer >= 1')
    }
    let ppMaxLength = get(passwordPolicy, 'maxLength')
    if (!ispint(ppMaxLength) || cint(ppMaxLength) < cint(ppMinLength)) {
        throw new Error('invalid passwordPolicy.maxLength: must be a positive integer >= minLength')
    }
    let ppRequireLetter = get(passwordPolicy, 'requireLetter')
    if (!isbol(ppRequireLetter)) {
        throw new Error('invalid passwordPolicy.requireLetter: must be a boolean')
    }
    let ppRequireUppercase = get(passwordPolicy, 'requireUppercase')
    if (!isbol(ppRequireUppercase)) {
        throw new Error('invalid passwordPolicy.requireUppercase: must be a boolean')
    }
    let ppRequireLowercase = get(passwordPolicy, 'requireLowercase')
    if (!isbol(ppRequireLowercase)) {
        throw new Error('invalid passwordPolicy.requireLowercase: must be a boolean')
    }
    let ppRequireDigit = get(passwordPolicy, 'requireDigit')
    if (!isbol(ppRequireDigit)) {
        throw new Error('invalid passwordPolicy.requireDigit: must be a boolean')
    }
    let ppRequireSpecial = get(passwordPolicy, 'requireSpecial')
    if (!isbol(ppRequireSpecial)) {
        throw new Error('invalid passwordPolicy.requireSpecial: must be a boolean')
    }
    let ppNoSpace = get(passwordPolicy, 'noSpace')
    if (!isbol(ppNoSpace)) {
        throw new Error('invalid passwordPolicy.noSpace: must be a boolean')
    }
    let ppOnlyAscii = get(passwordPolicy, 'onlyAscii')
    if (!isbol(ppOnlyAscii)) {
        throw new Error('invalid passwordPolicy.onlyAscii: must be a boolean')
    }
    let ppForbiddenChars = get(passwordPolicy, 'forbiddenChars')
    if (!isarr(ppForbiddenChars)) {
        throw new Error('invalid passwordPolicy.forbiddenChars: must be an array')
    }
    for (let i = 0; i < size(ppForbiddenChars); i++) {
        if (!isstr(ppForbiddenChars[i]) || size(ppForbiddenChars[i]) !== 1) {
            throw new Error(`invalid passwordPolicy.forbiddenChars[${i}]: each element must be a single character string`)
        }
    }
    let ppNoConsecutiveCharsFromAccount = get(passwordPolicy, 'noConsecutiveCharsFromAccount')
    if (!isbol(ppNoConsecutiveCharsFromAccount)) {
        throw new Error('invalid passwordPolicy.noConsecutiveCharsFromAccount: must be a boolean')
    }
    if (ppNoConsecutiveCharsFromAccount) {
        let ppConsecutiveCharsMinMatch = get(passwordPolicy, 'consecutiveCharsMinMatch')
        if (!ispint(ppConsecutiveCharsMinMatch) || cint(ppConsecutiveCharsMinMatch) < 2) {
            throw new Error('invalid passwordPolicy.consecutiveCharsMinMatch: must be a positive integer >= 2')
        }
    }
    let ppCommonPasswordBlacklist = get(passwordPolicy, 'commonPasswordBlacklist')
    if (!isarr(ppCommonPasswordBlacklist)) {
        throw new Error('invalid passwordPolicy.commonPasswordBlacklist: must be an array')
    }
    if (!every(ppCommonPasswordBlacklist, (v) => isstr(v))) {
        throw new Error('invalid passwordPolicy.commonPasswordBlacklist: each element must be a string')
    }

    //userLogo
    let userLogo = rd('userLogo', '', isstr, 'a string', `''`)

    //subfolder
    let subfolder = rd('subfolder', '', isstr, 'a string', `''`)
    if (isestr(subfolder)) {
        if (strright(subfolder, 1) === '/') { //右邊不需要給「/」
            subfolder = strdelright(subfolder, 1)
        }
        if (strleft(subfolder, 1) !== '/') { //左邊需要給「/」
            subfolder = `/${subfolder}`
        }
    }

    //params, y/n 旗標(給了而非 'y'、'n' 者取 'n', 輸入參數之檢測機制 B3)
    let listYn = ['y', 'n']
    let descYn = `'y' or 'n'`
    let showLanguage = rd.enum('showLanguage', 'n', listYn, descYn)
    let language = rd('language', 'eng', isestr, 'a non-empty string', `'eng'`)
    let showModeEditUsers = rd.enum('showModeEditUsers', 'n', listYn, descYn)
    let modeEditUsers = rd.enum('modeEditUsers', 'n', listYn, descYn)
    let showModeEditTokens = rd.enum('showModeEditTokens', 'n', listYn, descYn)
    let modeEditTokens = rd.enum('modeEditTokens', 'n', listYn, descYn)
    let showModeEditIps = rd.enum('showModeEditIps', 'n', listYn, descYn)
    let modeEditIps = rd.enum('modeEditIps', 'n', listYn, descYn)

    //mappingBy, 使用者對映之鍵(給了而不在清單內取 'email'); 本套件內無下游使用者(修前亦然: 讀取後只經自身之清單檢查, 其值未被任何處使用), 故不保留變數(避免新增 no-unused-vars), 仍經 rd.enum 檢測使 opt.debug 時對無效值有警告
    rd.enum('mappingBy', 'email', ['id', 'email', 'name'], `one of 'id', 'email', 'name'`)

    //kpLangExt(逐語系整鍵覆寫之物件, 非物件取 {}, procLang 內亦以 iseobj 把關)
    let kpLangExt = rd('kpLangExt', {}, iseobj, 'a non-empty object', '{}')

    //srEmail
    let srEmail = srEmailInit(opt, diag)

    //readTextIfFile, 值若為既存檔案路徑(絕對或基於啟動路徑之相對)則於初始化讀檔內容作為模板或文字, 否則原樣視為文字
    let readTextIfFile = (v, label = '') => {
        if (!isestr(v)) {
            return v
        }
        let fp = path.resolve(v)
        if (fsIsFile(fp)) {
            return fs.readFileSync(fp, 'utf8')
        }
        //疑似檔案路徑(相對/絕對/磁碟機開頭或常見模板副檔名)但檔案不存在: 印WARN(只含 settings 鍵名, 不含路徑值: 設定值屬傳入值, ADR-101), 仍原樣視為文字
        if (/^(\.{1,2}[\\/]|[\\/]|[A-Za-z]:[\\/])/.test(v) || /\.(html|txt)$/i.test(v)) {
            logBoot('warn', `settings.${label} 疑似檔案路徑但檔案不存在, 將原樣視為文字`) //設定值(路徑)不輸出, 部署方自查該鍵 (ADR-101)
        }
        return v
    }

    //getEmText, 讀取信件文字 settings 鍵(逐語系物件), 各語系值可為文字或檔案路徑(檔案存在即讀檔)
    let getEmText = (key) => {
        let kp = rd(key, null, iseobj, 'a non-empty object', 'none')
        if (!iseobj(kp)) {
            return {}
        }
        let r = {}
        Object.keys(kp).forEach((k) => {
            r[k] = readTextIfFile(kp[k], `${key}.${k}`)
        })
        return r
    }

    //kpLangExtEmail, 後端專用文字之 settings 鍵(逐語系物件), 為安裝方於設定檔客製信件與註冊驗證結果頁文字之正式介面;
    //讀到才逐語系覆寫 kpLang 內建同名鍵(未給之語系回退內建), 其後 kpLangExt 仍可全面覆寫(最終覆寫層, 整鍵取代, 供測試/CI)
    //chpwEmTitle/chpwEmContent: 變更密碼通知信({sender}/{name} 置換)
    //regVerifyEmTitle/regVerifyEmContent: 註冊驗證信({sender}/{name}/{verifyUrl} 置換)
    //resetPwEmTitle/resetPwEmContent: 重設密碼通知信({sender}/{name}/{account}/{newPassword} 置換)
    //userRegistrationVerifySuccess/verifyEmailAlreadyVerified/verifyEmailInvalidToken/verifyEmailFailed: 註冊驗證結果頁(server-rendered)之四則訊息, 代入 verifyEmailResultContent 之 {message}
    //  (2026-09-15 部署方需求: 訊息須點名部署系統, 不宜改內建預設; 沿用本機制得逐語系回退與檔案路徑支援, kpLangExt 雖亦可覆寫但為整鍵取代須兩語系皆給;
    //   verifyEmailFailed 為 2026-10-11 新增之寫入失敗訊息, 同屬結果頁故比照, ADR-080)
    let kpLangExtEmail = {}
    let emTextKeys = [
        'chpwEmTitle', 'chpwEmContent', 'regVerifyEmTitle', 'regVerifyEmContent', 'resetPwEmTitle', 'resetPwEmContent',
        'userRegistrationVerifySuccess', 'verifyEmailAlreadyVerified', 'verifyEmailInvalidToken', 'verifyEmailFailed',
    ]
    emTextKeys.forEach((k) => {
        let kp = getEmText(k)
        if (size(kp) > 0) {
            kpLangExtEmail[k] = kp
        }
    })

    //kpLang, 語系字典: 內建(procLang) → settings 信件文字鍵(逐語系覆寫) → kpLangExt(整鍵覆寫, 最終層)
    let kpLang = procLang({ kpLangExtEmail, kpLangExt, webName, webDescription })

    //kpLangKeys, 本套件內建之語系 key 全集(log 寫入登入失敗訊息時, 只有屬於此集合者才照記, 其餘只寫錯誤摘要, D6; 取自未套用 settings 信件文字鍵與 kpLangExt 之內建字典,
    //  登入失敗之結果 key 皆為內建者, 部署方自訂之新增鍵不入名單, 名單不隨部署內容擴大; 覆寫內建同名鍵之文字不影響鍵名)
    let kpLangKeys = new Set()
    Object.values(procLang()).forEach((dict) => {
        Object.keys(dict).forEach((k) => {
            kpLangKeys.add(k)
        })
    })

    //kpLangCodes, 本套件支援之語系代碼(log 寫入 lang 時, 只有屬於此陣列者才照記, 其餘(公開 RPC 於驗證前即記, 可能夾帶資料值)只給形狀, D6)
    let kpLangCodes = Object.keys(kpLang)

    //kpLangWeb, 傳送前端之語系字典: 剔除僅後端使用之文字鍵(信件文字與 server-rendered 結果頁訊息; 前端零使用, 避免外洩後端內部文字與增肥前端酬載)
    let kpLangWeb = {}
    Object.keys(kpLang).forEach((lang) => {
        let kp = { ...kpLang[lang] }
        emTextKeys.forEach((k) => {
            delete kp[k]
        })
        kpLangWeb[lang] = kp
    })

    //WServOrm, opt 只給 funLog(診斷輸出導入 srLog, R-ORM-04 / ADR-098 / ADR-099 / ADR-100): 以 wsemi genDiagFunLog 轉寫, 只寫 label 與安全摘要至 srLog.warn(event: 'orm-diag'), 不讀細節(funLog 帶 noDetail, w-serv-orm 不取細節);
    //safeKeys 傳 w-serv-orm 公開之 SAFE_KEYS(其 funLog 所產生 safe 之頂層鍵名單): srLog 為最後出口, 名單外之頂層鍵(密碼、憑證、整個物件)於寫入前丟棄, errType / errCode 恆保留; 名單不手寫, 不匯入 w-serv-orm 內部檔取名單;
    //已移除之使用者檢查設定仍不轉交(w-serv-orm 1.1.9 起無此設定鍵, 見上方 ignoredOrmKeys, ADR-085). 本套件未提供停止, 故不呼叫其 close
    let { funLog } = genDiagFunLog((o) => srLog.warn(o), { safeKeys: SAFE_KEYS })
    let wp = {}
    try {
        wp = WServOrm(ds, WOrm, url, db, { funLog })
    }
    catch (err) {
        let errMasked = diag.err(err) //建構錯誤(資料庫連線初始化)可含連線字串, 重拋前經遮罩(對外錯誤值只遮憑證, dspec D3)
        console.log('WServOrm init failed', diag.brief(err)) //console 只印錯誤摘要, 不印原文 (ADR-101, dspec D2)
        throw errMasked
    }
    let { woItems: woItemsRaw, procOrm, withTabLocks, guardWrite } = wp //withTabLocks / guardWrite: 每表一鍵之表鎖(多人同時編輯之寫入契約, 原則 10), procCore 與 procProtect 共用同一組

    //woItems, 本套件直接呼叫資料表(select / save / del 等)之 reject 為資料庫驅動之外來值(可夾帶連線字串與帳密), 進入本套件前經 diag.err 遮罩憑證(guardOrm);
    //procOrm / withTabLocks / guardWrite 之 reject 為 w-serv-orm 以固定詞彙組成(R-DIAG-01), 不另包
    let woItems = guardOrm(diag, woItemsRaw)

    //getWebInfor
    let getWebInfor = () => {
        return {

            // webName, //已併入kpLang
            // webDescription, //已併入kpLang
            webLogo,
            webBackgoundGradientColors,
            webKey,
            userLogo,

            showLanguage,
            language,
            kpLang: kpLangWeb, //前端字典(已剔除後端寄信專用鍵)

            showModeEditUsers,
            modeEditUsers,
            showModeEditTokens,
            modeEditTokens,
            showModeEditIps,
            modeEditIps,

            allowUserRegistration,
            passwordPolicyInfo: {
                minLength: passwordPolicy.minLength,
                maxLength: passwordPolicy.maxLength,
                requireLetter: passwordPolicy.requireLetter,
                requireUppercase: passwordPolicy.requireUppercase,
                requireLowercase: passwordPolicy.requireLowercase,
                requireDigit: passwordPolicy.requireDigit,
                requireSpecial: passwordPolicy.requireSpecial,
                consecutiveCharsMinMatch: passwordPolicy.consecutiveCharsMinMatch,
            },

        }
    }

    //procCore, procProtect, procStaInfor, procLang
    //verifyBaseUrl, 後端 API base URL，用於驗證信內連結; 可由settings提供, 未給回退本機網址(僅本機開發可用)
    let verifyBaseUrl = rd('verifyBaseUrl', '', isstr, 'a string', `''`)
    if (!isestr(verifyBaseUrl)) {
        verifyBaseUrl = `http://localhost:${serverPort}`
        if (allowUserRegistration) {
            logBoot('warn', `settings 未提供 verifyBaseUrl, 註冊驗證信連結將採 ${verifyBaseUrl}, 非本機部署時收信人將無法完成驗證, 請於 settings 提供對外可連之後端 base URL`)
        }
    }

    //pathTemplateDefault 內建模板資料夾路徑（dev / npm 兩種來源）, 現僅存放複雜模板 verifyEmailResult.html(驗證結果頁); 信件文字內建預設在 procLang.mjs
    //供本檔 /api/verifyEmail handler 渲染結果頁
    let pathTemplateDefault = './server/template'
    let npmPathTemplate = './node_modules/w-web-sso/server/template'
    if (fsIsFolder(npmPathTemplate)) {
        pathTemplateDefault = npmPathTemplate
    }

    //pathTemplate, 可由settings提供自訂模板資料夾供客製結果頁(verifyEmailResult.html), 缺檔回退內建模板; 未給則直接採內建
    let pathTemplate = rd('pathTemplate', '', isstr, 'a string', `''`)
    if (!isestr(pathTemplate) || !fsIsFolder(pathTemplate)) {
        if (isestr(pathTemplate)) {
            logBoot('warn', 'settings.pathTemplate 指定之資料夾不存在, 改採套件內建模板')
        }
        pathTemplate = pathTemplateDefault
    }

    //verifyEmailResultContent, 註冊驗證結果頁HTML(內含{title}/{message}置換符), 可由settings直接提供文字或檔案路徑(優先);
    //未給則於初始化解析模板檔一次(自訂資料夾缺檔回退內建), 供 /api/verifyEmail handler 置換使用
    let verifyEmailResultContent = readTextIfFile(rd('verifyEmailResultContent', '', isstr, 'a string', `''`), 'verifyEmailResultContent')
    if (!isestr(verifyEmailResultContent)) {
        let fpTpl = path.resolve(pathTemplate, 'verifyEmailResult.html')
        if (!fsIsFile(fpTpl)) {
            fpTpl = path.resolve(pathTemplateDefault, 'verifyEmailResult.html')
        }
        verifyEmailResultContent = fs.readFileSync(fpTpl, 'utf8')
    }

    let p = procCore(woItems, procOrm, { srLog, diag, srEmail, salt, minExpired, kpLang, passwordPolicy, allowUserRegistration, siteUrl, verifyBaseUrl, withTabLocks, guardWrite })

    //升級遷移 (ADR-095 補記): 啟動時對升級前建立之應用系統金鑰列一次性定案——升級前可用者視為系統服務用途(不設期限), 升級前即不可用者(已逾期、無 timeEnd、timeEnd 格式錯)標為已失效(retired), 不因「不設期限」而復活, 列不刪.
    //冪等(已定案者不再處理); 不阻擋啟動——尚未定案之舊列(遷移進行中或失敗)讀取時依升級前規則判定, 永不比升級前更寬(已逾期者仍失效), 失敗者重啟後重試
    p.migrateLegacyAppTokens()
        .then((r) => {
            logBoot('info', `應用系統金鑰升級遷移完成: 本次定案 ${r.marked} 筆(視為系統服務用途 ${r.system}、已失效 ${r.retired})`)
        })
        .catch((err) => {
            logBoot('error', `應用系統金鑰升級遷移失敗(${JSON.stringify(diag.brief(err))}): 尚未定案之舊列在重啟成功前依升級前規則判定(已逾期者仍失效, 未逾期者尚未改為不設期限)`) //錯誤原文可含失敗筆主鍵, 只印摘要 (ADR-101)
        })

    let pp = procProtect(woItems, p, {
        procOrm, //系統直寫(自動封鎖、計時器登錄 IP)經 procOrm 且在表鎖內, 更新者記 'system'
        withTabLocks,
        srLog, //app token 跳過速率封鎖時記 debug (ADR-052)
        minForAccountLoginFailed,
        numForAccountLoginFailed,
        minBlockForAccountLoginFailed,
        minForTokenCallApi,
        numForTokenCallApi,
        minBlockForTokenCallApi,
        minForIpCallApi,
        numForIpCallApi,
        minBlockForIpCallApi,
    })
    //D43: 統計子系統(staLogs worker)之 log 掃描目錄須承接設定值, 不可硬讀預設 './logs'(與 srLog 實際寫入位置不一致)
    let logFd = rd('logFd', '', isstr, 'a string', `''`)
    let pf = procStaInfor(woItems, p, { srLog, logFd })

    //kpfun 入口統一 user-input string guard, 防 NoSQL operator injection
    //(w-orm-lmdb 之 select 內部用 mingo.Query, 接受 {$ne: null} 等 operator object
    //→ 全表 scan + log 噪音; 雖被 _getGenUserByKV duplicate check + verifyPassword
    //+ hashPassword 三層防住無 auth bypass, 但 DoS 風險仍存. 詳 ADR-003 Consequences.)
    //錯訊統一映射至 ADR-006 'token expired' (token 系) / ADR-003 'incorrect user account or password'
    //(login 系) / 'invalid rows' (admin batch update 系), 不洩 type check 失敗 vs business 失敗.
    let _strictStr = (...vals) => vals.every((v) => isestr(v))

    //錯誤契約 (key-only): kpfun 邊界層一律 reject 後端 key 字串 (= procLang 字典 key 名), 前端以 $t(key)
    //顯示 (字典查無則回 key 本身) + 以字串值判斷錯誤種類 (如 err === 'userRegistrationNotVerified').
    //內層 (procCore/procProtect) 本就 reject key 字串, 邊界層不再包成 { key, msg } / 不在後端翻譯.

    //funCheckAdmin
    let funCheckAdmin = (tk, u) => {
        // console.log('tk', tk, 'u', u)
        let b = s.checkUserAdmin(u)
        // console.log('checkUserAdmin', b)
        return b
    }

    //pathStaticFiles
    let pathStaticFiles = 'dist'
    let npmPathStaticFiles = './node_modules/w-web-sso/dist'
    if (fsIsFolder(npmPathStaticFiles)) {
        pathStaticFiles = npmPathStaticFiles
    }
    // console.log('pathStaticFiles', pathStaticFiles)

    //subfolder
    let fnEntryIn = 'index.tmp'
    let fnEntryOut = 'index.html'
    try {
        let fpEntryIn = path.resolve(pathStaticFiles, fnEntryIn)
        if (!fsIsFile(fpEntryIn)) {
            fpEntryIn = path.resolve(pathStaticFiles, fnEntryOut) //本機開發另使用html替代tmp
        }
        if (!fsIsFile(fpEntryIn)) {
            console.log('fpEntryIn', fpEntryIn)
            throw new Error(`invalid fpEntryIn`)
        }
        let fpEntryOut = path.resolve(pathStaticFiles, fnEntryOut)
        let c = fs.readFileSync(fpEntryIn, 'utf8')
        c = replace(c, '/msso/', '{sfd}/') //方法同genEntry
        c = replace(c, '{sfd}', subfolder)
        c = replace(c, '{language}', language)
        fs.writeFileSync(fpEntryOut, c, 'utf8')
    }
    catch (err) {
        console.log('err', diag.brief(err))
        console.log(`can not generate ${fnEntryOut}`)
    }

    //apis
    let apis = [

        //sso不使用w-ui-loginout
        // {
        //     method: 'GET',
        //     path: '/api/getUserByToken', //未登入主頁時需先檢測token, getUserByToken為w-ui-loginout預設值, 若要更改兩邊須同時修改
        // },

        {
            method: 'GET',
            path: '/api/cleanKpIpCallApi',
            handler: async function (req, res) {
                // console.log('cleanKpIpCallApi', req)

                async function core() {

                    //token
                    let token = get(req, 'query.token', '')
                    // console.log('token', token)

                    //比對 token 是否為 settings 的 cleanKpIpCallApiForToken, 未設定或不符一律拒絕
                    if (!isestr(cleanKpIpCallApiForToken)) {
                        return Promise.reject(`invalid cleanKpIpCallApiForToken`)
                    }

                    //比對 token 是否為 settings 的 cleanKpIpCallApiForToken, 未設定或不符一律拒絕
                    if (!timingSafePasswordEqual(token, cleanKpIpCallApiForToken)) { //常數時間比對(兩者皆須為字串, 否則視為不符), 避免以回應時間逐字猜出識別 token
                        return Promise.reject(`cleanKpIpCallApi invalid token`)
                    }

                    //檢測ip須為 127.0.0.1 或 localhost
                    //realIp, 取 socket 真實連線位址 (不讀 x-forwarded-for, 該 header 可偽造會繞過本機限制)
                    let realIp = get(req, 'info.remoteAddress', '')
                    if (!isestr(realIp)) {
                        realIp = get(req, 'socket.remoteAddress', '')
                    }
                    if (!isestr(realIp)) {
                        realIp = get(req, 'connection.remoteAddress', '')
                    }

                    //僅放行 settings 的 cleanKpIpCallApiForIps 白名單內之連入 IP (供 e2e 防禦性清理 in-memory IP 計數器使用), 其餘一律拒絕
                    if (!cleanKpIpCallApiForIps.includes(realIp)) {
                        return Promise.reject(`cleanKpIpCallApi only allowed from cleanKpIpCallApiForIps, got realIp[${realIp}]`)
                    }

                    //info
                    srLog.info({ event: 'api/cleanKpIpCallApi', realIp })

                    //cleanKpIpCallApi, 清空 server in-memory 的 kpIpCallApi (所有 IP 的調用 API 計數)
                    await pp.cleanKpIpCallApi()

                    return true
                }

                //pm2resolve core
                let r = await pm2resolve(core)()
                let keyLog = r.state === 'error' ? logResKey(r.msg) : '' //log 之 key 取自 reject 原值(轉為 .message 之前): 字串須為結果 key 之形狀才照記, 其餘字串、Error 與非字串只寫摘要不寫原文(D6)
                if (isErr(r.msg)) {
                    r.msg = r.msg.message
                }
                if (r.state === 'error') {
                    srLog.error({ event: 'api-error', key: keyLog }) //原則3: 後端錯誤 log error key
                }
                // console.log('cleanKpIpCallApi', r)

                return r
            },
        },

        {
            method: 'GET',
            path: '/api/cleanKpAccountLoginFailed',
            handler: async function (req, res) {
                // console.log('cleanKpAccountLoginFailed', req)

                async function core() {

                    //token
                    let token = get(req, 'query.token', '')
                    // console.log('token', token)

                    //比對 token 是否為 settings 的 cleanKpAccountLoginFailedForToken, 未設定或不符一律拒絕
                    if (!isestr(cleanKpAccountLoginFailedForToken)) {
                        return Promise.reject(`invalid cleanKpAccountLoginFailedForToken`)
                    }

                    //比對 token 是否為 settings 的 cleanKpAccountLoginFailedForToken, 未設定或不符一律拒絕
                    if (!timingSafePasswordEqual(token, cleanKpAccountLoginFailedForToken)) { //常數時間比對(同上)
                        return Promise.reject(`cleanKpAccountLoginFailed invalid token`)
                    }

                    //檢測ip須為 127.0.0.1 或 localhost
                    //realIp, 取 socket 真實連線位址 (不讀 x-forwarded-for, 該 header 可偽造會繞過本機限制)
                    let realIp = get(req, 'info.remoteAddress', '')
                    if (!isestr(realIp)) {
                        realIp = get(req, 'socket.remoteAddress', '')
                    }
                    if (!isestr(realIp)) {
                        realIp = get(req, 'connection.remoteAddress', '')
                    }

                    //僅放行 settings 的 cleanKpAccountLoginFailedForIps 白名單內之連入 IP (供 e2e 防禦性清理 in-memory 失敗計數器使用), 其餘一律拒絕
                    if (!cleanKpAccountLoginFailedForIps.includes(realIp)) {
                        return Promise.reject(`cleanKpAccountLoginFailed only allowed from cleanKpAccountLoginFailedForIps, got realIp[${realIp}]`)
                    }

                    //info
                    srLog.info({ event: 'api/cleanKpAccountLoginFailed', realIp })

                    //cleanKpAccountLoginFailed, 清空 server in-memory 的 kpAccountLoginFailed (所有帳號的登入失敗計數)
                    await pp.cleanKpAccountLoginFailed()

                    return true
                }

                //pm2resolve core
                let r = await pm2resolve(core)()
                let keyLog = r.state === 'error' ? logResKey(r.msg) : '' //log 之 key 取自 reject 原值(轉為 .message 之前): 字串須為結果 key 之形狀才照記, 其餘字串、Error 與非字串只寫摘要不寫原文(D6)
                if (isErr(r.msg)) {
                    r.msg = r.msg.message
                }
                if (r.state === 'error') {
                    srLog.error({ event: 'api-error', key: keyLog }) //原則3: 後端錯誤 log error key
                }
                // console.log('cleanKpAccountLoginFailed', r)

                return r
            },
        },

        {
            method: 'GET',
            path: '/api/logoutSsoUser',
            handler: async function (req, res) {
                // console.log('logoutSsoUser', req)

                async function core() {

                    //token
                    let token = get(req, 'query.token', '')
                    // console.log('token', token)

                    //info
                    srLog.info({ event: 'api/logoutSsoUser', token: maskDiagToken(token) })

                    //logoutByToken
                    let b = await p.logoutByToken(token)
                    // console.log('b', b)

                    return b
                }

                //pm2resolve core
                let r = await pm2resolve(core)()
                let keyLog = r.state === 'error' ? logResKey(r.msg) : '' //log 之 key 取自 reject 原值(轉為 .message 之前): 字串須為結果 key 之形狀才照記, 其餘字串、Error 與非字串只寫摘要不寫原文(D6)
                if (isErr(r.msg)) {
                    r.msg = r.msg.message
                }
                if (r.state === 'error') {
                    srLog.error({ event: 'api-error', key: keyLog }) //原則3: 後端錯誤 log error key
                }
                // console.log('logoutSsoUser', r)

                return r
            },
        },

        {
            method: 'GET',
            path: '/api/checkToken',
            handler: async function (req, res) {
                // console.log('checkToken', req)

                async function core() {

                    //token
                    let token = get(req, 'query.token', '')
                    // console.log('token', token)

                    //info
                    srLog.info({ event: 'api/checkToken', token: maskDiagToken(token) })

                    //callApiByToken
                    pp.callApiByToken(token)

                    //checkToken
                    let b = await p.checkToken(token)
                    // console.log('b', b)

                    return b
                }

                //pm2resolve core
                let r = await pm2resolve(core)()
                let keyLog = r.state === 'error' ? logResKey(r.msg) : '' //log 之 key 取自 reject 原值(轉為 .message 之前): 字串須為結果 key 之形狀才照記, 其餘字串、Error 與非字串只寫摘要不寫原文(D6)
                if (isErr(r.msg)) {
                    r.msg = r.msg.message
                }
                if (r.state === 'error') {
                    srLog.error({ event: 'api-error', key: keyLog }) //原則3: 後端錯誤 log error key
                }
                // console.log('checkToken', r)

                return r
            },
        },

        {
            method: 'GET',
            path: '/api/refreshToken',
            handler: async function (req, res) {
                // console.log('refreshToken', req)

                async function core() {

                    //token
                    let token = get(req, 'query.token', '')
                    // console.log('token', token)

                    //info
                    srLog.info({ event: 'api/refreshToken', token: maskDiagToken(token) })

                    //callApiByToken
                    pp.callApiByToken(token)

                    //refreshToken
                    let b = await p.refreshToken(token)
                    // console.log('b', b)

                    return b
                }

                //pm2resolve core
                let r = await pm2resolve(core)()
                let keyLog = r.state === 'error' ? logResKey(r.msg) : '' //log 之 key 取自 reject 原值(轉為 .message 之前): 字串須為結果 key 之形狀才照記, 其餘字串、Error 與非字串只寫摘要不寫原文(D6)
                if (isErr(r.msg)) {
                    r.msg = r.msg.message
                }
                if (r.state === 'error') {
                    srLog.error({ event: 'api-error', key: keyLog }) //原則3: 後端錯誤 log error key
                }
                // console.log('refreshToken', r)

                return r
            },
        },

        {
            method: 'GET',
            path: '/api/logoutByToken',
            handler: async function (req, res) {
                // console.log('logoutByToken', req)

                async function core() {

                    //token
                    let token = get(req, 'query.token', '')
                    // console.log('token', token)

                    //info
                    srLog.info({ event: 'api/logoutByToken', token: maskDiagToken(token) })

                    //callApiByToken
                    pp.callApiByToken(token)

                    //logoutByToken
                    let b = await p.logoutByToken(token)
                    // console.log('b', b)

                    return b
                }

                //pm2resolve core
                let r = await pm2resolve(core)()
                let keyLog = r.state === 'error' ? logResKey(r.msg) : '' //log 之 key 取自 reject 原值(轉為 .message 之前): 字串須為結果 key 之形狀才照記, 其餘字串、Error 與非字串只寫摘要不寫原文(D6)
                if (isErr(r.msg)) {
                    r.msg = r.msg.message
                }
                if (r.state === 'error') {
                    srLog.error({ event: 'api-error', key: keyLog }) //原則3: 後端錯誤 log error key
                }
                // console.log('logoutByToken', r)

                return r
            },
        },

        {
            method: 'GET',
            path: '/api/getSsoUsersList',
            handler: async function (req, res) {
                // console.log('getSsoUsersList', req)

                async function core() {

                    //token
                    let token = get(req, 'query.token', '')
                    // console.log('token', token)

                    //info
                    srLog.info({ event: 'api/getSsoUsersList', token: maskDiagToken(token) })

                    //callApiByToken
                    pp.callApiByToken(token)

                    //getSsoUsersList: 收緊為 admin-only (對齊 ADR-004 同款 IDOR 收緊 + 下方 kpfun 版本帶 funCheckAdmin).
                    //app token (isApp='y') 不執行 fun, 改依 perm 判斷 (ADR-069); readUsers 為基本權限, 系統介接不影響.
                    let us = await p.checkTokenAndGetUsersList(token, { fun: funCheckAdmin, perm: 'readUsers' })
                    // console.log('us', us)

                    //對外介接契約不輸出憑證欄(ADR-068): 介接端常以本清單同步使用者, 憑證會擴散至其資料庫與 log;
                    //只在對外路由剝除(後台 kpfun getUsersList 同樣不回傳 tokenVerify, T3; 存檔時伺服器專有欄位取庫內值, 不再依賴前端整列存回)
                    us = us.map(p.omitUserCredential)

                    return us
                }

                //pm2resolve core
                let r = await pm2resolve(core)()
                let keyLog = r.state === 'error' ? logResKey(r.msg) : '' //log 之 key 取自 reject 原值(轉為 .message 之前): 字串須為結果 key 之形狀才照記, 其餘字串、Error 與非字串只寫摘要不寫原文(D6)
                if (isErr(r.msg)) {
                    r.msg = r.msg.message
                }
                if (r.state === 'error') {
                    srLog.error({ event: 'api-error', key: keyLog }) //原則3: 後端錯誤 log error key
                }
                // console.log('getSsoUsersList', r)

                return r
            },
        },

        {
            method: 'GET',
            path: '/api/getSsoUserInfor',
            handler: async function (req, res) {
                // console.log('getSsoUserInfor', req)

                async function core() {

                    //token
                    let token = get(req, 'query.token', '')
                    // console.log('token', token)

                    //key
                    let key = get(req, 'query.key', '')
                    // console.log('key', key)

                    //value
                    let value = get(req, 'query.value', '')
                    // console.log('value', value)

                    //check(入口一致性, 對齊 kpfun getUserInfor 之 guard)
                    if (!_strictStr(token, key, value)) return Promise.reject('tokenExpired')

                    //valueLog: id / account 為主鍵與帳號可原文(單行化、限長), email / name 為個資只記形狀, 其餘 key 之 value 可能即憑證(token / tokenVerify 等)經 maskDiagToken (D6, ADR-068 之 M 契約修正)
                    let valueLog = maskKv(key, value)

                    //info, 先於欄位名白名單 (R-QKEY-01: 白名單於 p.checkTokenAndGetUserInfor 內、checkToken 之後, 被拒之查詢仍留稽核紀錄且 value 已遮罩)
                    srLog.info({ event: 'api/getSsoUserInfor', token: maskDiagToken(token), key: logText(key), value: valueLog })

                    //callApiByToken
                    pp.callApiByToken(token)

                    //userTarget
                    let userTarget = null
                    if (key === 'token') {
                        userTarget = await p.checkTokenAndGetUserByToken(token, value, { fun: funCheckAdmin, perm: 'readUsers' })
                        // console.log('checkTokenAndGetUserByToken userTarget', userTarget)
                    }
                    else {
                        userTarget = await p.checkTokenAndGetUserInfor(token, key, value, { fun: funCheckAdmin, perm: 'readUsers' })
                        // console.log('checkTokenAndGetUserInfor userTarget', userTarget)
                    }

                    //check
                    if (!iseobj(userTarget)) {
                        // console.log('token', token)
                        // console.log('key', key, 'value', value)
                        console.log(`token does not have permission`)
                        return Promise.reject('tokenNoPermission') //原則5: 外部 API 錯誤回乾淨 key
                    }

                    return userTarget
                }

                //pm2resolve core
                let r = await pm2resolve(core)()
                let keyLog = r.state === 'error' ? logResKey(r.msg) : '' //log 之 key 取自 reject 原值(轉為 .message 之前): 字串須為結果 key 之形狀才照記, 其餘字串、Error 與非字串只寫摘要不寫原文(D6)
                if (isErr(r.msg)) {
                    r.msg = r.msg.message
                }
                if (r.state === 'error') {
                    srLog.error({ event: 'api-error', key: keyLog }) //原則3: 後端錯誤 log error key
                }
                // console.log('getSsoUserInfor', r)

                return r
            },
        },

        {
            method: 'GET',
            path: '/api/verifyEmail',
            handler: async function (req, res) {

                async function core() {

                    //token
                    let token = get(req, 'query.token', '')

                    //info
                    srLog.info({ event: 'api/verifyEmail', token: maskDiagToken(token) })

                    //verifyEmail
                    let r = await p.verifyEmail(token)

                    return r
                }

                //pm2resolve core
                let r = await pm2resolve(core)()
                let keyLog = r.state === 'error' ? logResKey(r.msg) : '' //log 之 key 取自 reject 原值(轉為 .message 之前): 字串須為結果 key 之形狀才照記, 其餘字串、Error 與非字串只寫摘要不寫原文(D6)
                if (isErr(r.msg)) {
                    r.msg = r.msg.message
                }
                if (r.state === 'error') {
                    srLog.error({ event: 'api-error', key: keyLog }) //原則3: 後端錯誤 log error key
                }

                //lang from query (依語系直接渲染結果頁，避免轉址回 SPA 後 lang 重置)
                let lang = get(req, 'query.lang', '')
                if (lang !== 'eng' && lang !== 'cht') {
                    lang = 'eng'
                }

                //pick message key
                let msgKey
                if (r.state === 'success') {
                    msgKey = 'userRegistrationVerifySuccess'
                }
                else {
                    msgKey = (r.msg && typeof r.msg === 'string') ? r.msg : 'verifyEmailInvalidToken'
                }

                //render (verifyEmailResultContent 已於初始化解析: settings 直接提供優先, 否則模板檔)
                let title = get(kpLang, `${lang}.webName`, '')
                let message = get(kpLang, `${lang}.${msgKey}`, msgKey)

                let html = verifyEmailResultContent
                html = replace(html, '{title}', title)
                html = replace(html, '{message}', message)

                return res.response(html).type('text/html; charset=utf-8')
            },
        },

    ]

    //WServHapiServer
    let optHapi = {
        port: serverPort, //已正規化之值(未給或無效即 11007); 原交未正規化之 opt.serverPort, 未給時 w-serv-hapi 改用其預設 8080 (ADR-085)
        pathStaticFiles,
        apiName: 'api',
        apis,
        tokenType: 'Bearer',
        verifyConn: async ({ apiType, authorization, query, headers, req }) => {
            // console.log('headers', headers)

            //getIpByHeaders
            let ip = pp.getIpByHeaders(req)
            // console.log('ip', ip)

            //origin, 請求標頭之值由請求端自填: 經 maskDiagHttpUrl(只留 origin)再經 logText(單行化、限長 256; 解析後之 origin 含主機名, 無長度上限)
            let origin = logText(maskDiagHttpUrl(get(headers, 'origin', '')))

            //referer, 只記 origin + pathname: 前端以 ?token= 開站, 同源請求依瀏覽器預設政策帶完整網址, 原樣記錄即每個請求都把權杖寫進 log (ADR-068)
            let referer = logText(maskDiagHttpUrl(get(headers, 'referer', ''), { keepPath: true })) //pathname 無長度上限, 故再經 logText 單行化與限長 256(D6)

            //info
            srLog.info({ event: 'verifyConn', ip, origin, referer })

            //callApiByIp
            pp.callApiByIp(ip)

            //getBlockedByIp
            let b = true
            await pp.getBlockedByIp(ip)
                .then((res) => {
                    // console.log('pp.getBlockedByIp(ip) then', res)
                    b = res
                })
                .catch(() => {
                    // console.log('pp.getBlockedByIp(ip) catch', err)
                    b = true
                })
            // console.log('pp.getBlockedByIp(ip)', b)

            //b改為代表通行(未封鎖)狀態
            b = !b

            // //getInforsByIpCallApi
            // let rs = await pp.getInforsByIpCallApi(ip)
            // console.log('getInforsByIpCallApi', [
            //     rs[0],
            //     rs[rs.length - 1],
            // ], rs.length)

            //logshow
            if (!b) {
                console.log('block ip') //來源 IP 為請求之值, 不輸出(verifyConn 之 srLog.info 已記 ip 供稽核); [tag:測試:顯示被封鎖ip] 改為只顯示事件 (ADR-101)
            }

            return b
        },
        //身分驗證責任(跨套件原則, 見自有套件庫主控之 dspec「使用者身分驗證原則」): 框架(w-converhp、w-serv-hapi、w-serv-webdata)不驗證token, 一律由本套件負責.
        //本套件為token簽發方且資料通道不開表操作(useDbOrm:false): verifyConn只做IP封鎖與頻率, getUserIdByToken固定回空字串(不以本體token決定執行身分);
        //故kpFunExt各函數一律以明確之token參數自行驗證(含系統管理者與細部權限), 查詢他人時以tokenSelf驗查詢方、tokenTarget只解析對象(checkTokenAndGetUserByToken);
        //不帶token之公開入口只限列名者(登入、自助註冊〔須開啟〕、驗證信、重寄驗證信〔隨註冊開關〕、網站顯示資訊、密碼政策預檢), 新增函數不得省略token驗證.
        getUserIdByToken: async (token) => { //可使用async或sync函數
            return '' //不檢核, 查找與變更數據皆由kpFunExt內各函數各自檢核
        },
        //系統函數之身分關卡(w-serv-hapi 1.1.8 / w-serv-webdata 1.1.16 起; 跨套件原則: 框架預設三者皆公開以相容, 使用方須顯式設定): 只列未登入之登入頁確實需要且無敏感內容者.
        //因getUserIdByToken恆回空字串, 未列於此者對任何呼叫者(含帶有效token者)恆被拒絕, 故此清單即「sso可呼叫之系統函數全集」, 逐一以真瀏覽器擷取確認(spec/設計要點與取捨.md ADR-096):
        //(1)[sys:getFuncList]: 只回函數名稱清單(無資料); 前端連線後取得可呼叫函數清單, 無之則$fapi不可用.
        //(2)[sys:polling]: 前端元件開機流程之必經呼叫(第1次輪詢完成才取函數清單並觸發getServerMethods), 登入頁與註冊/重寄畫面皆須; 本套件無同步表(tableNamesSync為空)、不使用廣播, 恆回空陣列, 不含資料; 若不列則前端永遠停在連線中、登入頁不可用.
        //(3)[sys:getTableTags]: 回同步表時間戳, 本套件無同步表故無頁面需要其結果; 前端元件開機流程雖會呼叫, 被拒絕只使該次呼叫回permission denied(伺服端發出一則error事件), 不影響頁面; 不得為免此事件而列入.
        //若日後本套件新增同步表或廣播內容, 須重新評估(2)為公開之前提(輪詢經getUserIdByToken恆回空身分, 無從依身分過濾廣播); 嵌入端亦不得經本函數回傳之實例(getInstWConverServer().broadcast)推送非公開內容(其內容會送到所有輪詢者, 含未登入者).
        //前提由test/unit-sysfuncs-premise.test.mjs靜態守護(無broadcast呼叫、無同步表、getUserIdByToken恆回空且不拋錯、本設定恰為上列兩者), 行為由test/api-sysfuncs.test.mjs守護; 此設定只管三個系統函數, 不影響kpFunExt.
        sysFuncsPublic: ['[sys:getFuncList]', '[sys:polling]'],
        corsOrigins: ['*'],
        useDbOrm: false,
        // kpOrm: woItems,
        // operOrm: procOrm, //procOrm的輸入為: userId, tableName, methodName, input
        tableNamesExec: [],
        methodsExec: [], //['select', 'insert', 'save', 'del', 'delAll'],
        tableNamesSync: [],
        kpFunExt: { //接收參數第1個為userId, 之後才是前端給予參數

            getWebInfor: async (_t) => {
                return getWebInfor()
            },

            checkToken: async (_t, token) => { //sso前端通過$fapi.checkToken調用
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                srLog.info({ event: 'kpfun-checkToken', token: maskDiagToken(token) })
                let r = await p.checkToken(token)
                return r
            },

            refreshToken: async (_t, token) => { //sso前端通過$fapi.refreshToken調用
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                srLog.info({ event: 'kpfun-refreshToken', token: maskDiagToken(token) })
                let r = await p.refreshToken(token)
                return r
            },

            loginByAccountAndPassword: async (_t, lang, account, password) => {
                if (!_strictStr(account, password)) return Promise.reject('failedLoginForCatch')

                //accountLog, 帳號可原文入 log(D6), 為請求來源之字串故單行化並限長
                let accountLog = logText(account)

                //info, 使用者登入前
                srLog.info({ event: 'kpfun-loginByAccountAndPassword-before', account: accountLog })

                let u = null
                let msg = ''
                await pp.loginByAccountAndPassword(account, password) //記得不能使用p.loginByAccountAndPassword, 此未提供保護機制
                    .then((res) => {
                        u = res
                    })
                    .catch((err) => {
                        msg = err
                    })

                //info, 使用者登入成功或失敗
                if (iseobj(u)) {
                    srLog.info({ event: 'kpfun-loginByAccountAndPassword-success', account: accountLog })
                }
                else {
                    //msg 為本套件固定之語系 key 才照記, 後端或資料庫之錯誤(Error、字串)只寫摘要, 不寫原文(D6)
                    srLog.info({ event: 'kpfun-loginByAccountAndPassword-error', account: accountLog, msg: logMsgKey(msg, kpLangKeys) })
                }

                if (iseobj(u)) {
                    return u
                }
                //msg 為 procCore/procProtect reject 之 key (failedLoginForCatch / userRegistrationNotVerified
                /// loginAccountExpired / loginAccountBlocked), 直接以 key 字串 reject 回前端 (前端 $t 顯示)
                return Promise.reject(msg)
            },

            logoutByToken: async (_t, token) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                srLog.info({ event: 'kpfun-logoutByToken', token: maskDiagToken(token) })
                let r = await p.logoutByToken(token)
                return r
            },

            createUser: async (_t, lang, account, password, confirmPassword, name, email) => {
                srLog.info({ event: 'kpfun-createUser', lang: logKey(lang, kpLangCodes), account: logText(account) }) //lang、account 皆為請求來源之值(可能非字串), 經 logText 單行化、限長; 非字串只給形狀
                let data = { lang, account, password, confirmPassword, name, email }
                let r = await p.createUser(lang, data)
                return r
            },

            verifyEmail: async (_t, token) => {
                srLog.info({ event: 'kpfun-verifyEmail', token: maskDiagToken(token) })
                let r = await p.verifyEmail(token)
                return r
            },

            resendVerifyEmail: async (_t, lang, account, email) => {
                srLog.info({ event: 'kpfun-resendVerifyEmail', lang: logKey(lang, kpLangCodes), account: logText(account) }) //同 createUser
                let r = await p.resendVerifyEmail(lang, account, email)
                return r
            },

            getUserByToken: async (_t, token) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                srLog.info({ event: 'kpfun-getUserByToken', token: maskDiagToken(token) })
                //console.log('call getUserByToken...')
                let r = await p.checkTokenAndGetUserByToken(token, token)
                //console.log('call getUserByToken end')
                return r
            },

            getUserInfor: async (_t, token, key, value) => {
                if (!_strictStr(token, key, value)) return Promise.reject('tokenExpired')
                //valueLog: 與 HTTP getSsoUserInfor 同規則(id / account 可原文, email / name 只記形狀, 其餘 key 之 value 可能即憑證經 maskDiagToken; D6)
                let valueLog = maskKv(key, value)
                //(欄位名白名單於 p.checkTokenAndGetUserInfor 內、checkToken 之後, 見 R-QKEY-01; 此記錄先於白名單)
                srLog.info({ event: 'kpfun-getUserInfor', token: maskDiagToken(token), key: logText(key), value: valueLog })
                //console.log('call getUserInfor...')
                let r = await p.checkTokenAndGetUserInfor(token, key, value, { fun: funCheckAdmin, perm: 'readUsers' })
                //console.log('call getUserInfor end')
                return r
            },

            checkUserPassword: async (_t, lang, pw) => {
                //僅記 event / lang, 不記任何密碼明文 (對齊 ADR-014 + adminResetUserPassword 之記法).
                srLog.info({ event: 'kpfun-checkUserPassword', lang: logKey(lang, kpLangCodes) })
                //console.log('call checkUserPassword...')
                let r = await p.checkUserPassword(lang, pw)
                //console.log('call checkUserPassword end')
                return r
            },

            changeUserPassword: async (_t, token, lang, pwOld, pwNew) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                //僅記 event / token / lang, 不記任何密碼明文 (對齊 ADR-014 + adminResetUserPassword 之記法).
                srLog.info({ event: 'kpfun-changeUserPassword', token: maskDiagToken(token), lang: logKey(lang, kpLangCodes) })
                //console.log('call checkTokenAndChangePassword...')
                let r = await p.checkTokenAndChangePassword(token, lang, pwOld, pwNew)
                //console.log('call checkTokenAndChangePassword end')
                return r
            },

            adminResetUserPassword: async (_t, token, lang, targetUserId) => {
                if (!_strictStr(token, targetUserId)) return Promise.reject('tokenExpired')
                //僅記 event / token / targetUserId, 不記任何密碼明文
                srLog.info({ event: 'kpfun-adminResetUserPassword', token: maskDiagToken(token), lang: logKey(lang, kpLangCodes), targetUserId: logText(targetUserId) }) //targetUserId 為使用者主鍵可原文, 來自請求故單行化、限長
                let r = await p.adminResetUserPassword(token, lang, targetUserId)
                return r
            },

            getUsersList: async (_t, token) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                srLog.info({ event: 'kpfun-getUsersList', token: maskDiagToken(token) })
                //console.log('call getUsersList...')
                let rs = await p.checkTokenAndGetUsersList(token, { fun: funCheckAdmin, perm: 'readUsers' })
                //console.log('call getUsersList end')
                return rs
            },

            //optSave: 選用之第 4 參數 { baseline }(前端以 buildBaseline 對載入時畫面所見之列自算, 多人同時編輯之寫入契約 R-CONC-05); 未給即不帶基準(app 權杖直呼、已開啟之舊版頁面, 本 major 允許),
            //格式 / 白名單由 procCore.parseSaveOpt 驗證, 不識者 reject saveBaselineFormat, 不降級為不帶基準; 此處只轉交, 不展開給 procOrm
            updateUsersList: async (_t, token, lang, rows, optSave) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                if (!isearr(rows) || !rows.every((r) => isestr(get(r, 'id', '')))) return Promise.reject('invalidRows')
                srLog.info({ event: 'kpfun-updateUsersList', token: maskDiagToken(token), lang: logKey(lang, kpLangCodes) })
                //console.log('call updateUsersList...')
                //內層 reject key 字串 (含 checkToken 之 tokenExpired) 直接透出回前端 (前端 $t 顯示)
                let rs = await p.checkTokenAndUpdateUsersList(token, lang, rows, { fun: funCheckAdmin, perm: 'writeUsers' }, optSave)
                //console.log('call updateUsersList end')
                return rs
            },

            getTokensList: async (_t, token) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                srLog.info({ event: 'kpfun-getTokensList', token: maskDiagToken(token) })
                //console.log('call getTokensList...')
                let rs = await p.checkTokenAndGetTokensList(token, { fun: funCheckAdmin, perm: 'readTokens' })
                //console.log('call getTokensList end')
                return rs
            },

            //optSave: { baseline, baselineSession }(app 列嚴格整表基準、session 列逐列寬鬆基準; 見 users 同名參數說明)
            updateTokensList: async (_t, token, lang, rows, optSave) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                if (!isearr(rows) || !rows.every((r) => isestr(get(r, 'id', '')))) return Promise.reject('invalidRows')
                srLog.info({ event: 'kpfun-updateTokensList', token: maskDiagToken(token), lang: logKey(lang, kpLangCodes) })
                //console.log('call updateTokensList...')
                let rs = await p.checkTokenAndUpdateTokensList(token, rows, { fun: funCheckAdmin, perm: 'writeTokens' }, optSave)
                //console.log('call updateTokensList end')
                return rs
            },

            //createAppToken: 鑄造應用系統金鑰(ADR-095); data: { name, usage: 'user' | 'system', userId(使用者用途), perms(系統服務用途) }, 權杖字串由伺服端產生並於回傳值給予;
            //權限閘同 updateTokensList(系統管理者或具 writeTokens 之系統服務用途金鑰); 後台清單存檔不再新增列
            createAppToken: async (_t, token, lang, data) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                srLog.info({ event: 'kpfun-createAppToken', token: maskDiagToken(token), lang: logKey(lang, kpLangCodes) })
                let r = await p.checkTokenAndCreateAppToken(token, data, { fun: funCheckAdmin, perm: 'writeTokens' })
                return r
            },

            getIpsList: async (_t, token) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                srLog.info({ event: 'kpfun-getIpsList', token: maskDiagToken(token) })
                //console.log('call getIpsList...')
                let rs = await p.checkTokenAndGetIpsList(token, { fun: funCheckAdmin, perm: 'readIps' })
                //console.log('call getIpsList end')
                return rs
            },

            //optSave: { baseline }(見 users 同名參數說明)
            updateIpsList: async (_t, token, lang, rows, optSave) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                if (!isearr(rows) || !rows.every((r) => isestr(get(r, 'id', '')))) return Promise.reject('invalidRows')
                srLog.info({ event: 'kpfun-updateIpsList', token: maskDiagToken(token), lang: logKey(lang, kpLangCodes) })
                //console.log('call updateIpsList...')
                let rs = await p.checkTokenAndUpdateIpsList(token, rows, { fun: funCheckAdmin, perm: 'writeIps' }, optSave)
                //console.log('call updateIpsList end')
                return rs
            },

            getStaUserSummary: async (_t, token) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                srLog.info({ event: 'kpfun-getStaUserSummary', token: maskDiagToken(token) })
                //console.log('call getStaUserSummary...')
                let r = await pf.checkTokenAndGetStaUserSummary(token, { fun: funCheckAdmin, perm: 'readStats' })
                //console.log('call getStaUserSummary end')
                return r
            },

            getStaTokenSummary: async (_t, token) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                srLog.info({ event: 'kpfun-getStaTokenSummary', token: maskDiagToken(token) })
                //console.log('call getStaTokenSummary...')
                let r = await pf.checkTokenAndGetStaTokenSummary(token, { fun: funCheckAdmin, perm: 'readStats' })
                //console.log('call getStaTokenSummary end')
                return r
            },

            getStaIpSummary: async (_t, token) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                srLog.info({ event: 'kpfun-getStaIpSummary', token: maskDiagToken(token) })
                //console.log('call getStaIpSummary...')
                let r = await pf.checkTokenAndGetStaIpSummary(token, { fun: funCheckAdmin, perm: 'readStats' })
                //console.log('call getStaIpSummary end')
                return r
            },

            getStaUserAccountLogin: async (_t, token) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                srLog.info({ event: 'kpfun-getStaUserAccountLogin', token: maskDiagToken(token) })
                //console.log('call getStaUserAccountLogin...')
                let r = await pf.checkTokenAndGetStaUserAccountLogin(token, { fun: funCheckAdmin, perm: 'readStats' })
                //console.log('call getStaUserAccountLogin end')
                return r
            },

            getStaToken: async (_t, token) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                srLog.info({ event: 'kpfun-getStaToken', token: maskDiagToken(token) })
                //console.log('call getStaToken...')
                let r = await pf.checkTokenAndGetStaToken(token, { fun: funCheckAdmin, perm: 'readStats' })
                //console.log('call getStaToken end')
                return r
            },

            getStaIp: async (_t, token) => {
                if (!_strictStr(token)) return Promise.reject('tokenExpired')
                srLog.info({ event: 'kpfun-getStaIp', token: maskDiagToken(token) })
                //console.log('call getStaIp...')
                let r = await pf.checkTokenAndGetStaIp(token, { fun: funCheckAdmin, perm: 'readStats' })
                //console.log('call getStaIp end')
                return r
            },

        },
        fpTableTags: 'tableTags-web-sso.json', //w-serv-hapi 1.0.87 起之正式鍵名(舊名 fnTableTags 於該版前傳下去無效, 現雖有相容處理但屬 deprecated)
    }

    //原則3: 後端錯誤統一 log error key. 集中包一層 kpFunExt — 任一 kpfun reject 時記 { fun, key } 再原樣
    //re-throw (不改既有行為/回傳契約). key 為字串時直接記(單行化、限長); 非字串 (Error/物件, 內部 invariant) 只記 getDiagBriefErr 摘要, 不記錯誤原文 (D6).
    optHapi.kpFunExt = Object.fromEntries(Object.entries(optHapi.kpFunExt).map(([fnName, fn]) => [
        fnName,
        async (...args) => {
            try {
                return await fn(...args)
            }
            catch (err) {
                srLog.error({ event: 'kpfun-error', fun: fnName, key: logResKey(err) }) //logResKey 永不拋錯(字串經 maskDiagText, 其餘經 getDiagBriefErr 取類別與白名單代碼, 不含訊息原文)
                throw err
            }
        },
    ]))

    instWServHapiServer = new WServHapiServer(optHapi)

    return instWServHapiServer
}


export default WWebSso
