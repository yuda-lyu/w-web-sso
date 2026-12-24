# w-web-sso
A web service for SSO.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-web-sso.svg?style=flat)](https://npmjs.org/package/w-web-sso) 
[![license](https://img.shields.io/npm/l/w-web-sso.svg?style=flat)](https://npmjs.org/package/w-web-sso) 
[![npm download](https://img.shields.io/npm/dt/w-web-sso.svg)](https://npmjs.org/package/w-web-sso) 
[![npm download](https://img.shields.io/npm/dm/w-web-sso.svg)](https://npmjs.org/package/w-web-sso) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-web-sso.svg)](https://www.jsdelivr.com/package/npm/w-web-sso)

## 定位
提供使用者登入、帳號後台與權杖查驗之單一登入(SSO)網站服務

## 何時用 / 不適用
- 適用:多個系統要共用一套帳號與登入頁(登入、自助註冊與 email 驗證、變更密碼);登入後轉往後台為各使用者設定之網址(呼叫端不能指定返回網址),忘記密碼由管理者代為重設(無自助重設)
- 適用:外部系統要以權杖查驗使用者身分或讀使用者資料(HTTP API;Node.js 伺服端可用 `src/getUserByToken.mjs`、`src/getUserByUserId.mjs`、`src/getUsersByToken.mjs`);呼叫端須持有 SSO 後台建立之應用系統金鑰(系統服務用途,或綁系統管理者之使用者用途)
- 適用:要於後台管理使用者、應用系統金鑰與 IP 清單,並查看統計
- 不適用:不管理各系統內之功能權限(權限群組、權限標的),請用 w-web-perm
- 不適用:不是 OAuth 2.0、OpenID Connect 或 SAML 之身分提供者,外部系統以本套件自有之 HTTP API 查驗權杖

## API 一覽
<!-- wpt:api:start files=../server/WWebSso.mjs,getUserByToken.mjs,getUserByUserId.mjs,getUsersByToken.mjs -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WWebSso | WOrm, url, db, [pathSettings], [optExt], [optExt.serverPort], [optExt.useCheckUser], [optExt.getUserById], [optExt.useExcludeWhenNotAdmin], [optExt.webName], [optExt.webDescription], [optExt.webLogo], [optExt.webBackgoundGradientColors], [optExt.webKey], [optExt.salt], [optExt.minExpired], [optExt.minForAccountLoginFailed], [optExt.numForAccountLoginFailed], [optExt.minBlockForAccountLoginFailed], [optExt.minForTokenCallApi], [optExt.numForTokenCallApi], [optExt.minBlockForTokenCallApi], [optExt.minForIpCallApi], [optExt.numForIpCallApi], [optExt.minBlockForIpCallApi], [optExt.ipsTrusted], [optExt.sizeMsg], [optExt.userLogo], [optExt.subfolder], [optExt.mappingBy], [optExt.kpLangExt], [optExt.logFd], [optExt.logInterval], [optExt.logNumKeep], [optExt.emSrcEmail], [optExt.emSrcPW], [optExt.emSrcHost], [optExt.emSrcPort], [optExt.allowUserRegistration], [optExt.siteUrl], [optExt.verifyBaseUrl], [optExt.passwordPolicy], [optExt.cleanKpIpCallApiForIps], [optExt.cleanKpIpCallApiForToken], [optExt.cleanKpAccountLoginFailedForIps], [optExt.cleanKpAccountLoginFailedForToken], [optExt.pathTemplate], [optExt.chpwEmTitle], [optExt.chpwEmContent], [optExt.regVerifyEmTitle], [optExt.regVerifyEmContent], [optExt.resetPwEmTitle], [optExt.resetPwEmContent], [optExt.userRegistrationVerifySuccess], [optExt.verifyEmailAlreadyVerified], [optExt.verifyEmailInvalidToken], [optExt.verifyEmailFailed], [optExt.verifyEmailResultContent] | WWebSso 單一登入(SSO)伺服器 |

<!-- wpt:api:end -->

## Installation

### Using npm(ES6 module):
```alias
npm i w-web-sso
```

#### Example for server:
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-web-sso/blob/master/srv.mjs)]
```alias

```

## 用法
最小範例:於自己的專案根目錄存成 `.mjs` 並以 Node.js 執行。需另安裝資料庫轉接器 `npm i w-orm-lmdb`,並把 `node_modules/w-web-sso/settings.json` 複製到專案根目錄後依部署修改(`salt` 等範例值正式環境必改);前端檔由 `./node_modules/w-web-sso/dist` 供應,故須在專案根目錄執行。新建之資料庫沒有任何帳號,自助註冊者不是系統管理者,首位系統管理者須由部署方自行寫入資料庫。

```js
import WOrm from 'w-orm-lmdb/src/WOrmLmdb.mjs'
import getDiagShape from 'wsemi/src/getDiagShape.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import WWebSso from 'w-web-sso/dist/w-web-sso.umd.js'
import getUserByToken from 'w-web-sso/src/getUserByToken.mjs'

//WWebSso(WOrm, 資料庫連線字串, 資料庫名稱, 設定檔路徑, 覆寫設定)
let inst = WWebSso(WOrm, './db', 'wsso', './settings.json', { serverPort: 11007 })
inst.on('error', (err) => {
    console.log('error', getDiagBriefErr(err)) //只印錯誤類別, 不印訊息與內容
})
await inst.ready()

//外部系統(伺服端)查驗權杖: 第2引數為呼叫端系統持有之應用系統金鑰(由 SSO 後台建立), 第3引數為待查驗之使用者權杖; 失敗一律 reject 固定鍵
let url = 'http://localhost:11007/api/getSsoUserInfor?token={sysToken}&key=token&value={token}'
await getUserByToken(url, 'your-app-token', 'token-to-verify')
    .then((user) => console.log('verified', getDiagShape(user))) //診斷輸出只印形狀, 不印使用者資料
    .catch((err) => console.log('rejected', getDiagBriefErr(err)))
//=> rejected { errType: 'string' } (新資料庫尚無此金鑰, err 為固定鍵 cannotGetUserDataByUrl)

//伺服器持續服務, 登入頁為 http://localhost:11007/
//inst.stop() 只停 HTTP 服務, 不停背景計時器與資料庫連線, 要結束行程須另行 process.exit()
```

## Security: token 入口與呼叫者(2026-10-24)

後端以 token 授權之入口，依呼叫者之通過（✓）與拒絕（✗；對外一律固定鍵 `tokenExpired`，除註明者）整理如下。呼叫者：**無**＝未帶 token；**使用者**＝一般使用者之登入 token；**系統管理者**＝系統管理者之登入 token；**用途·使用者**＝使用者用途之應用系統金鑰（綁一般使用者／綁系統管理者，授權同所綁使用者之登入 token）；**用途·系統**＝系統服務用途之應用系統金鑰（依 `perms`；基本權限 `readUsers` 恆具備）。使用者目前之狀態（已驗證、未封鎖、帳號未到期、未停用）於每次使用時判定；系統服務用途不受建立者狀態影響。

| 入口 | 無 | 使用者 | 系統管理者 | 用途·使用者(綁一般) | 用途·使用者(綁系統管理者) | 用途·系統(具 perm) | 用途·系統(缺 perm) |
|---|---|---|---|---|---|---|---|
| `checkToken`、`logoutByToken`、`logoutSsoUser`（HTTP／函數） | ✗ | ✓ 本人 | ✓ 本人 | ✓ 本 token | ✓ 本 token | ✓ 本 token | ✓ 本 token |
| `refreshToken` | ✗ | ✓ | ✓ | ✗ `tokenAppNoRefresh` | ✗ `tokenAppNoRefresh` | ✗ `tokenAppNoRefresh` | ✗ `tokenAppNoRefresh` |
| `getUserByToken`（查自己） | ✗ | ✓ | ✓ | ✓ 所綁使用者 | ✓ 所綁使用者 | ✓ 應用系統身分 | ✓ 應用系統身分 |
| `changeUserPassword` | ✗ | ✓ 本人（須舊密碼） | ✓ 本人 | ✓ 所綁使用者（須舊密碼） | ✓ 所綁使用者 | ✗ `tokenUserOnly` | ✗ `tokenUserOnly` |
| 讀使用者：`/api/getSsoUserInfor`（`key=id\|account\|email\|name\|token`）、`/api/getSsoUsersList`、`getUserInfor`、`getUsersList`（`readUsers`） | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ | ✓ |
| 寫使用者：`updateUsersList`、`adminResetUserPassword`（`writeUsers`） | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ | ✗ |
| 金鑰：`getTokensList`（`readTokens`）；`updateTokensList`、`createAppToken`（`writeTokens`） | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ | ✗ |
| IP：`getIpsList`（`readIps`）；`updateIpsList`（`writeIps`） | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ | ✗ |
| 統計：`getStaUserSummary`、`getStaTokenSummary`、`getStaIpSummary`、`getStaUserAccountLogin`、`getStaToken`、`getStaIp`（`readStats`） | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ | ✗ |
| 系統函數 `[sys:getFuncList]`（只回函數名稱清單） | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| 系統函數 `[sys:polling]`（前端連線輪詢；本套件無同步表、不廣播，恆回空陣列） | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| 系統函數 `[sys:getTableTags]`（同步表時間戳；本套件無同步表） | ✗ `permission denied` | ✗ `permission denied` | ✗ `permission denied` | ✗ `permission denied` | ✗ `permission denied` | ✗ `permission denied` | ✗ `permission denied` |

- 公開入口（不讀 token）：靜態頁、`getWebInfor`、`checkUserPassword`、`loginByAccountAndPassword`、`[sys:getFuncList]`、`[sys:polling]`；`createUser`、`verifyEmail`（HTTP 連結與函數）、`resendVerifyEmail` 另受 `allowUserRegistration` 開關約束（關閉時一律回 `userRegistrationNotAllowed`）。
- 系統函數（框架提供，非本套件 kpfun）：本套件顯式設定 `sysFuncsPublic: ['[sys:getFuncList]', '[sys:polling]']`，只列未登入之登入頁確實需要且無敏感內容者（ADR-096）；`[sys:getTableTags]` 登入頁不需要，且本套件 `getUserIdByToken` 恆回空字串（各 kpfun 自行以明確 token 參數驗證），故對任何呼叫者（含帶有效 token 者）恆被拒絕。`[sys:polling]` 公開以「無同步表、不使用廣播（恆回空）」為前提。
- 失效之 token（未知字串、已逾期之登入 token）一律同於「無」（對外 `tokenExpired`）；**例外**：登出入口讓持有者清理自己已逾期之登入 token。
- 本表以 `test/api-accessmatrix.test.mjs` 逐格驗證（token 入口 27 個 × 呼叫者 7 類，另失效 token 子類與公開入口），修改任何入口之授權時須同步更新該檔之 `entries`；系統函數三列由 `test/api-sysfuncs.test.mjs` 逐格驗證（修改 `sysFuncsPublic` 時須同步）。

## Server log（srLog）：記錄什麼、不記錄什麼、保留多久

本套件之 server log（`logFd` 資料夾，預設 `./logs`，依 `logInterval` 每小時或每日一檔，每行一筆 JSON，由 w-syslog 寫出）依跨套件規格〈診斷輸出與遮罩〉D6 處理（規則 R-LOG-03，`spec/設計要點與取捨.md` ADR-111）。**此 log 內含使用者帳號與來源 IP**（用於稽核與統計），請依貴單位之個資與資安政策管理該資料夾之存取權限與保存期限。

| 類別 | 處置 | 例（欄位） |
|---|---|---|
| 帳號（操作者、目標帳號）、來源 IP、使用者主鍵（`userId`、`targetUserId`）、事件名、結果 key | **可原文**；請求端自填之字串先單行化（換行、定位字元與連續空白收斂為一個空白並去頭尾空白；其他控制字元、格式字元與雙向控制字元換成 `?`）並限 256 字元（超過接 `...`） | `account`、`ip`、`userId`、`event`、`key`、`lang`、`origin`、`referer` |
| 權杖 | 只留前後各 k 字與長度（`a...h(len=N)`），不寫完整值；重複之參數逐元素處理 | `token` |
| 以 email 或姓名查詢之值 | 只寫形狀 `(string)`，不寫值；以 `id`／`account` 查詢者照記 | `value`、`valueUser` |
| 其他資料值（email、姓名、電話、欄位內容、重複列之值） | 只寫欄位名、列號或形狀，不寫值；欄位名含 `mail`、`name`、`pass`、`pwd`、`phone`、`tel`、`mobile` 者，其值一律只寫形狀 | — |
| 後端與資料庫之錯誤（含統計讀取失敗之 `err`、計時器之 `err`） | 不寫錯誤原文（原文可含欄位值），只寫類別與白名單代碼摘要，如 `(Error)`、`(Error 23505)`、`(string)` | `err` |
| 結果 key（api、kpfun 之失敗原因） | 為 key 之形狀（英數字起頭與結尾，其間為英數字、空白與 `_ . : - [ ]`，至多 128 字元）者照記；其餘字串（長句、含引號、`@`、`=`、括號、非 ASCII 字元者）與 `Error` 只寫摘要。**殘餘風險**：上游元件若以僅含英數字與空白之字串 reject 夾帶資料，仍會照記（形狀判定為縱深防禦，不保證字串必為固定 key） | `key`、`msg` |
| `lang`、`X-Forwarded-For` 預覽 | `lang` 為本套件支援之語系碼才照記，否則只寫形狀；`X-Forwarded-For` 預覽經單行化、限長並遮憑證樣式 | `lang`、`preview` |
| 列主鍵（使用者主鍵除外） | 不寫 | — |
| 密碼 | 永不寫 | — |

- **已知限制**：使用者若把密碼誤打進「帳號」欄再登入，該字串依上表單行化後原樣寫入 `account`（本套件無法判斷帳號欄之內容是否為密碼）；請把 log 資料夾視為含敏感資訊處理。
- **保留**：由 `logInterval`（預設 `'hr'`，亦可 `'day'`）與 `logNumKeep` 決定。未給 `logNumKeep` 時採 w-syslog 預設：`hr` 保留 365×24 個檔（約一年）、`day` 保留 365 個檔，超出者自最舊刪除。本套件隨附之 `settings.json` 已明填 `logInterval: 'hr'`、`logNumKeep: 8760`（等同上述預設，約一年）；**改 `logInterval` 為 `'day'` 時須同步調整或移除 `logNumKeep`**（8760 於 `day` 模式為約 24 年）。要縮短保留期限，於 `settings.json` 或 `optExt` 設 `logNumKeep`（1～1000000000 之整數；如 `hr` 模式保留 30 天為 `720`，`day` 模式為 `30`）。**log 之保存期限與清除屬部署方（專案主責）之責任**，本套件只依上述設定自動刪除最舊之檔。
- **範圍**：本節只規範伺服端自身之 log 檔；前端之錯誤訊息與瀏覽器／後端 console 之輸出另依 ADR-101、ADR-107，亦不輸出資料值。
- **統計不受影響**：`getStaIp`、`getStaToken`、`getStaUserAccountLogin` 只讀 `event`、`time`、`userId`、`ip` 四欄；改版前後格式之 log 可混放於同一資料夾，統計結果正確（`test/api-consoleNoLeak.test.mjs` LOG-D6-07）。

## Upgrade Notes

### HTTP routes are now covered by IP blocking; new option `ipsTrusted` (behavior change, later than 1.1.129)

**Action required if other systems verify tokens through the HTTP API (`/api/checkToken`, `/api/getSsoUserInfor`, etc.)**: list the IP address of every downstream backend in `ipsTrusted` (in `settings.json` or the `optExt` argument):

```json
{ "ipsTrusted": ["192.0.2.10", "2001:db8::10"] }
```

- **Why**: IP blocking used to apply only to the data channel used by the web pages. A blocked IP could still call the HTTP routes. The block is now checked on both paths, so if a downstream backend shares an IP address with blocked browser traffic (same host, or same outbound address), its token verification is refused as well until the block expires.
- **What a listed IP gets**: its requests are not counted towards `numForIpCallApi`, it is never blocked automatically, and it is not checked against the block list.
- **Accepted values**: an array of IPv4 or IPv6 addresses. CIDR ranges, host names and addresses with a port are not accepted. If the option is given and any item is not a valid IP address, startup fails with `invalid opt.ipsTrusted: must be an array of IPv4 or IPv6 addresses`. The default is `[]`.
- **Behind a reverse proxy**: the address compared is the client IP described in "來源 IP 之信任邊界" below. The outermost proxy must overwrite `X-Forwarded-For`.
- **Response while blocked**: `{ state: 'error', msg: 'ipBlocked' }` with the usual status code, for `logoutSsoUser`, `checkToken`, `refreshToken`, `logoutByToken`, `getSsoUsersList` and `getSsoUserInfor`. `verifyEmail` returns its usual HTML result page (status 200, no redirect) showing the text of that key. The token is not looked up. The same response is returned when the block state cannot be determined (for example, the `ips` table cannot be read); the server log then has a `fun-getBlockedByConnIp` entry with the reason, at most one every 10 seconds per reason. `ipBlocked` is a new language key (eng and cht), which `kpLangExt` can override.
- **Browser pages that call `/api/checkToken` directly** (for example through the `detect` function of `w-ui-loginout`): treat `msg` `'ipBlocked'` as a temporary state and keep polling. A check that only accepts `state === 'success'` logs users out of the page while their token is still valid; with `detect`, return `true` from `procCheckToken` for `ipBlocked` as well. We recommend that browser pages verify tokens through their own backend, with that backend listed in `ipsTrusted`. Logging out while the IP is blocked does not delete the token on the server; it stays valid until it expires or is logged out again after the block ends.
- **Not blocked**: `cleanKpIpCallApi` and `cleanKpAccountLoginFailed` keep their own address allow list and token. They only clear the in-memory counters; they do not lift a block that is already in place (`timeBlocked`).
- **Not counted**: HTTP routes still do not count towards `numForIpCallApi`, because one downstream backend verifies tokens for all of its users from a single address.

Other changes in the same release:

- **Token call counts**: only requests whose token exists are counted, and the count is kept per token record. `logoutSsoUser` is now counted like the other token routes. Login failure counts are kept per user record.
- **Unexpected errors on HTTP routes**: when a route fails for a reason that is not one of the documented messages, `msg` is now `anUnexpectedErrorOccurred` instead of the original error text. A summary is written to the server log (`api-error`). Documented messages are unchanged.
- **Unknown tokens**: lookups that need to read a whole table are now merged, and `refreshToken` / `logoutByToken` / `verifyEmail` no longer wait for the table lock when the token does not exist. Results are the same as before. An ORM passed in as `WOrm` must settle every read within a finite time (set a connection or query timeout in the ORM or its driver), because later lookups on the same table wait for the read in progress.

### Request body limit of the data channel: 100 MB → 20 MB; new option `sizeMsg` (behavior change, later than 1.1.129)

The data channel used by the web pages (`/api/main`) used to accept request bodies of up to 100 MB, the default of the transport layer. The default is now 20 MB (20,971,520 bytes) and can be changed with `sizeMsg`, in bytes, in `settings.json` or the `optExt` argument:

```json
{ "sizeMsg": 41943040 }
```

- **Do I need to change it?** The largest legitimate request is saving a list in the admin pages, which sends the whole list. Measured body sizes (1 MB = 1,048,576 bytes):

  | List | Shortest fields | Typical fields | Longest fields |
  | --- | --- | --- | --- |
  | 1,000 users | 0.53 MB | | |
  | 5,000 users | 2.65 MB | | |
  | 10,000 users | 5.31 MB | 6.28 MB | 9.85 MB |

  Saving a list of 10,000 tokens takes 4.18 MB (login tokens) or 4.79 MB (application keys).

  The size grows with the number of rows. With 10,000 users or fewer the default is enough; above roughly 20,000 users with long fields, raise it.
- **What happens above the limit**: the server answers with HTTP status 413 and nothing is saved. The page shows its save-failed message followed by `Payload Too Large`, and the request is not retried.
- **Accepted values**: a positive integer (a number, not a string). Any other value makes startup fail with `invalid opt.sizeMsg: must be a positive integer`. If the option is missing, `undefined` or `null`, the default is used.
- **Not affected**: the HTTP routes such as `/api/checkToken`, which are all GET requests.
- A reverse proxy in front of this service may have its own, smaller limit.

### Server log（srLog）寫入規則對齊診斷輸出規格 D6（行為變更，R-LOG-03、ADR-111）

升級 `wsemi` 至 `^1.9.114`（共用函數 `maskDiagText`、`maskDiagToken`、`maskDiagHttpUrl`、`maskDiagCtrl`、`getDiagBriefErr`、`getDiagShape`）。srLog（server log 檔）之寫入處置收斂到 wsemi 共用函數，自寫之文字單行化與限長、權杖遮罩、網址遮罩三個函數（及 `src/` 下之網址遮罩檔）退場（`maskKv`、`logKey` 保留，規則更新；`srLog.mjs` 不再轉出 wsemi 函數，各站點直接引用）。**只改 log 檔之內容**：HTTP 與函數介面之回傳與 reject 值、語系 key、console 輸出、登入／封鎖／限流／權限之判定、統計數字、前端畫面與 `settings.json` 之鍵與預設皆不變。〈行為改變清單〉：

- 字串內之空白與控制字元：原將 `< 32`、`127` 之字元（含換行、定位字元）逐字置換為 `?`；現換行、定位字元與連續空白收斂為一個空白並去頭尾空白，其他控制字元、格式字元（如零寬字元 U+200B）、雙向控制字元（如 U+202E）與 C1 控制字元（如 U+0085）置換為 `?`（防以換行或雙向字元偽造 log 紀錄）。
- 超長字串：原截斷後接 `...(len=N)`，現限 256 字元（以碼點計）並接 `...`（不帶長度）。
- 非字串值（`undefined`、數字、陣列、物件）：原原樣交給 log 序列化，現只寫形狀（如 `(undefined)`、`(number)`、`(array, length=2)`、`(keys: a, b)`）。
- 以 `email`、`name` 查詢之值（`getUserInfor`、`/api/getSsoUserInfor` 及 `_getGenUserByKV` 之 debug 紀錄）：原寫原文，現只寫 `(string)`；以 `id`、`account` 查詢者照記（單行化、限長）。
- 後端與資料庫之錯誤：原寫錯誤訊息原文（可含欄位值、主鍵、路徑），現只寫類別與白名單代碼摘要（`(Error)`、`(Error 23505)`，字串為 `(string)`）；影響欄位 `err`（含計時器 `timer-error`、封鎖 IP、統計 `getStaDataFailed`）、`errBlock`、`errRevoke`，以及 `api-error`、`kpfun-error` 之 `key`、登入事件之 `msg`（非本套件內建語系 key 者；部署方自訂之語系 key 不在內建清單，亦只寫摘要）。`api-error`、`kpfun-error` 之 `key` 若為字串，僅在其為 key 之形狀（見上表）時照記，長句、含引號、`@`、`=`、括號或非 ASCII 字元之字串只寫摘要；殘餘風險見上表。
- `lang`：原原樣寫入（`kpfun-createUser`、`kpfun-resendVerifyEmail`、`kpfun-checkUserPassword`、`kpfun-changeUserPassword` 等於驗證前即記，可能夾帶任意值），現僅本套件支援之語系碼照記，其餘只寫形狀（如 `(string)`）。
- `targetUserId`（管理者代為操作之目標使用者主鍵）：原原樣寫入，現經單行化與限長（值不變，使用者主鍵可原文）；非字串者只寫形狀。
- 以指定欄位查使用者之 `maskKv` 紀錄：欄位名不屬查詢欄位（`id`、`account`、`email`、`name`）而含 `mail`、`name`、`pass`、`pwd`、`phone`、`tel`、`mobile` 者（如 `password`、`phone`、大小寫變體 `Name`、`EMAIL`），其值原依權杖樣式留前後字元與長度，現只寫形狀（個資與密碼不留任何片段）；其餘欄位（`token`、`tokenVerify` 等憑證）仍依權杖樣式遮罩。
- `X-Forwarded-For` 之預覽（`preview`，前 64 字元）：原僅把控制字元換成 `?`，現單行化、遮憑證樣式（`maskDiagText`），截斷者接 `...`。
- `verifyConn.origin`：原樣寫入請求標頭，現只留 origin（含主機名；控制字元不入 log）並單行化、限長 256；`referer` 仍留 origin 加 path（path 限長 256，超過接 `...`），http(s) 之一般輸出相同。
- `createAppToken` 之 info 紀錄不再寫列主鍵 `id`；`fun-staLogs` 警告不再寫 `err`(單檔掃描之錯誤訊息可能含檔案內容片段或路徑；仍保留於統計結果之 `stat.errors`)。
- 權杖遮罩之輸出形式不變（`a...h(len=N)`）。

受影響者：以 log 欄位之文字解析（如依 `err` 內之錯誤訊息、以 `value` 比對 email）之維運腳本或告警規則（本套件內無此類消費者）。新舊格式之 log 可混放，統計正確。log 內容、保留與調整見上〈Server log（srLog）〉。測試：`test/unit-maskLog.test.mjs`（輸出與結果 key 之形狀判定）、`test/unit-srLogArgsGuard.test.mjs`（SG-001～005：`srLog.*` 引數之掃描守門，含逐站點之鍵清單，植入違規時轉紅）、`test/api-consoleNoLeak.test.mjs` 之 LOG-D6-01～07（真後端寫出之 log 檔逐筆斷言，含登入、登出之後端原文錯誤路徑與統計混合格式）、`test/api-srlog-noleak.test.mjs` 之 LOG-001、006、007、008（verifyConn 之 origin／referer、已知使用者之 userId、`lang` 欄）、`test/unit-ormWriteFail.test.mjs`、`test/unit-appUsage.test.mjs`、`test/unit-staLogs-golden.test.mjs`（各寫入與統計失敗站點之 `err` 摘要）。

### 輸入參數檢測收斂：註冊 email 改用 wsemi `isEmail`、`serverPort` 與數值鍵給了而無效即拋錯、`opt` 只讀自身屬性（修正，R-OPT-01）

**註冊 email 格式檢查之回溯爆炸（缺陷修正）**：`createUser` 原以自寫正規式 `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` 檢查 email，其「`[^\s@]+` 接 `@` 接 `[^\s@]+` 接 `\.`」之分隔符可省略，對 `'a@'` 接大量 `.` 再接空白之輸入為二次方回溯（實測 1 MB 約 7.6 分鐘，期間阻塞主執行緒）；同時放行 `a@b..c`、`a@b.c`（單碼頂級網域）與任意超長輸入。可達性：僅 `allowUserRegistration=true` 時之公開註冊入口（關閉時於入口即回 `userRegistrationNotAllowed`）；請求大小上限當時為通訊層之 100 MB 預設（本套件未覆寫；晚於 1.1.129 之版本改為 20 MB，見上〈Request body limit of the data channel〉），故單一請求即可達到分鐘級阻塞。本版起 email 格式一律經 wsemi `isEmail`（全長 ≤254、`@` 之前 ≤64、dot-atom、至少一層主機名標籤加 2 碼以上頂級網域，對任意長度輸入皆為線性時間）：

- **收緊（原放行、現回 `userRegistrationEmailFormatInvalid`）**：`a@b..c`、`a@b..com`、`a@b.c`、`a@.example.com`、`a@-b.example.com`、`@` 之前首尾或連續之 `.`、`@` 之前超過 64 字、全長超過 254 字、含控制字元、`a@1.2.3.4`（IP 位址）。含 `<`、`>`、`"` 之輸入且全長 ≤254 者（如 `<x>@example.com`）維持回 `htmlMarkupNotAllowed`（ADR-081，與 account／name 同一個鍵，不因改用 `isEmail` 而改變回應鍵）。
- **對使用端之影響**：一般 email 不受影響；修前以上述畸形格式註冊成功之帳號不受追溯（既有資料不動），僅其新註冊被拒。
- 測試：`test/unit-registerEmail.test.mjs`（格式全集、回溯形狀之長度閘與耗時上限、含標記者之全長界線 254／255、回應鍵）。

**`serverPort` 與十個數值鍵「給了而無效」改為啟動即拋錯（安全相關鍵，fail-closed；行為變更）**：原 `serverPort` 給 `'abc'`、`0`、`70000`、`1.5`、`'0x10'` 等時靜默改用 11007（監聽埠與設定不符而無任何訊息）；十個數值鍵（`minExpired`、`minForAccountLoginFailed`、`numForAccountLoginFailed`、`minBlockForAccountLoginFailed`、`minForTokenCallApi`、`numForTokenCallApi`、`minBlockForTokenCallApi`、`minForIpCallApi`、`numForIpCallApi`、`minBlockForIpCallApi`）原直接透傳，`'Infinity'`、`'0x10'`、`0`、負值等使限流與有效期靜默失效。本版起：

- `serverPort` 須為 1～65535 之整數或其數字字串（`'11007'`、`' 8080 '` 收下），否則拋 `invalid opt.serverPort: must be an integer from 1 to 65535`（訊息不含傳入之值）；`undefined`、`null` 視為未給，用 11007。
- 時間類七鍵（`minExpired` 與各 `min…`，單位分鐘）須為大於 0 且不超過 100000000 之數值（小數可，數字字串收下；`'0x10'`、`'Infinity'`、`'1,000'`、`''`、`true`、`[]`、`{}` 皆拒），次數類三鍵（各 `num…`）須為 1～1000000000 之整數（`1.5`、`0.1` 亦拒）；無效者拋 `invalid opt.<鍵>: must be …`。每鍵只讀一次、轉換後之值即實際使用之值。
- `logNumKeep` 須為 1～1000000000 之整數或其數字字串，未給（`undefined`、`null`、`''`）採 w-syslog 預設；給了而無效拋 `invalid opt.logNumKeep: must be an integer from 1 to 1000000000`（原 `ispint` 對 `Infinity` 等亦收下）。
- 以上檢測皆在建立 log 與連線資源之前，拋錯時不殘留背景寫檔。
- **對使用端之影響**：設定檔中此十一鍵若填了無效值，升版後啟動即報錯（原靜默退回預設）；合法值與未填者行為不變。

**`opt`（`optExt` 與 `settings.json` 合併後）只讀自身屬性、非一般物件之處置（行為變更）**：`WWebSso` 入口與 `srLog`、`getIgnoredOrmKeys`、`procLang`、`getUserByToken`／`getUserByUserId`／`getUsersByToken`（`funConvertUser`）等讀 opt 處，一律經 wsemi `getOptReader`：只讀物件自身屬性（不讀原型鏈上繼承之鍵）、每鍵只讀一次（存取器拋錯視為無效）、一般鍵無效退回預設且不拋錯；`optExt` 給了而非一般物件（陣列、字串、數字、類別實例）時，一般鍵取預設、上述嚴格鍵拋 `invalid opt: must be a readable object`。`y`／`n` 旗標（`showLanguage`、`showModeEditUsers`、`modeEditUsers`、`showModeEditTokens`、`modeEditTokens`、`showModeEditIps`、`modeEditIps` 七鍵）與 `mappingBy`（`id`／`email`／`name`）改為列舉檢測，無效值退回預設（`n`／`email`）。

- **對使用端之影響**：以繼承屬性（如把設定放在原型上）傳入 opt 者不再生效；七個 `y`／`n` 旗標原為任意值直接透傳至前端（填 `'Y'`、`true` 等時前端之判斷不得而知），現填非 `'y'`／`'n'` 者一律退回 `'n'`。
- 測試：`test/unit-optStrict.test.mjs`、`test/unit-readOpt.test.mjs`、`test/unit-optOwnProps.test.mjs`、`test/api-optNormalize.test.mjs`、`test/api-serverport.test.mjs`（SP-001～007）；規則見 `sgud/rule/rulebook_opt.md`。

**其餘同批收斂（行為不變或僅訊息調整）**：

- `srEmail` 之引數檢測訊息改為固定詞彙（`invalid srcEmail: must be a non-empty string` 等，不回顯傳入值；測試 `test/unit-srEmailMessage.test.mjs`）。
- 清除快取用之權杖（`cleanKpIpCallApiForToken`、`cleanKpAccountLoginFailedForToken`）之比對由 `!==` 改為 `timingSafePasswordEqual`（`crypto.timingSafeEqual` 常數時間比對；長度不同直接判不符，僅洩漏長度；測試 `test/unit-tokenCompare.test.mjs`、`test/api-cleanKpToken.test.mjs`）。
- `checkUserPassword` 之錯誤歸類：捕捉到之錯誤非 `key…` 形式之固定鍵時一律回 `keyInvalidPassword`（fail-closed，原僅 `err.message` 缺漏時會被視為通過）；測試 `test/unit-checkUserPassword.test.mjs`。
- `getErrorMessage` 取代 `err.message`／`String(err)`：`createUser` 依錯誤文字辨識帳號／email 重複處，與 `staLogs` 掃檔之逐檔錯誤文字，對無 `message` 之拋出物（`null` 原型物件、`null`、字串）不再拋第二層錯誤（原 `String(err)` 對 `null` 原型物件會拋 `TypeError`，使 `createUser` 以非語系鍵之錯誤結束、`staLogs` 之單檔失敗中斷整批），無訊息者回 `unknown error`（測試 `test/unit-staLogs-scanErr.test.mjs`；`createUser` 之唯一性檢查拋出無法判讀之值見 `test/unit-registerEmail.test.mjs` 之 ERRMSG 案）。
- 舊版應用權杖到期時刻（`appUsage` 之 `timeEnd`／`tn`）改以 wsemi `timeTZ2ms` 解析：僅接受帶時區之時間字串，不帶時區者回無效，不再依執行環境所在時區解讀（測試 `test/unit-appUpgrade.test.mjs` UP-25）。

### 統計核心之 `timeLength`／`opt.timeNow` 入口檢測（修正，R-STA-TIMELENGTH-01）

**後台統計之核心函數（`server/staLogs/staLogsCore.mjs` 之 `genPlan`／`staLogs`，三支統計共用）對無效之 `timeLength` 原會陷入同步無窮迴圈（缺陷修正）**：`timeLength`（往回統計之天數）為 `NaN`、`±Infinity`、`'abc'`、`{}`、`1e20`、`100000` 等時，建桶迴圈永不結束（佔死主執行緒，後端停止回應）；`-1`、`1.5`、`''`、`null`、`true`、`[]` 則被悄悄當成 0／1 天處理，且無上限（`3651` 天建出約 8.8 萬桶）。`opt.timeNow`（測試掛鉤）為 `NaN`、`±Infinity` 或 Date 之極值亦同。本版起：

- **`timeLength` 須為 0～3650 之整數或其數字字串**（`'7'`、`' 7 '` 收下並以轉換後之數值為準）；其餘一律拒絕：`genPlan` 同步 `throw new Error('errTimeLengthInvalid')`，`staLogs`（回傳 Promise）`reject('errTimeLengthInvalid')`（固定鍵字串，不回顯輸入值）；語系鍵 `errTimeLengthInvalid` 已入 `procLang`（eng／cht）。
- **負值由「回空輸出」改為「被拒」**（行為變更，取代 ADR-102 第 4 點）。
- **`opt.timeNow` 須為 1970～2100 年內之毫秒時刻**，其餘視為未給、退回現在。
- **對使用端之影響**：本套件之後台統計只經 `procStaInfor`，其呼叫統計時 `timeLength` 恆為常數 7，**無任何遠端或使用者可傳入之路徑**，合法輸入之輸出與修前逐位元相同，無須調整；只有直接呼叫 `staLogs`／`genPlan`（本套件之內部函數，非對外 API）並傳入上列無效值者受影響。
- 測試：`test/unit-staLogs-timeLength.test.mjs`（TL-001～007，含子行程逾時保護之各層實測）、`test/unit-staLogs-futureBucket.test.mjs` FUT-005；設計見 spec/設計要點與取捨.md ADR-106。

### 前端瀏覽器 console 不再輸出資料值（R-LOG-02）

承「console 診斷不再輸出資料值」（伺服端，ADR-101），**前端（瀏覽器端）之 console 亦改為只印固定詞彙、型別、筆數、鍵名與錯誤類別**（ADR-107；畫面與功能不變）：

- 原印出之內容：後台三清單之選取列陣列與整列資料、後端回應物件、錯誤本體、網址參數 `view` 與圖示名、`$alert` 之訊息文字與選項等共 48 處（13 個檔）；現改為 wsemi 共用函數 `getDiagShape`（形狀：`(array, length=N)`、`(keys: a,b,c)`、`(string)`）與 `getDiagBriefErr`（錯誤：物件 `{ errType, errCode? }`，直接作為 console 引數）之摘要；伺服端 console 之形狀摘要亦同改用 `getDiagShape`（`(string)`、物件列鍵名 `(keys: a,b)`；原為 `(typeof string)`、`(typeof object)`）。前端 catch 之錯誤多為伺服端回傳之語系鍵，現只印 `{ errType: 'string' }`；需要時請查伺服端 srLog 之固定詞彙事件。
- **對使用端之影響**：只影響瀏覽器開發者工具與伺服器標準輸出之 console 內容（以 console 輸出作自動化判斷或蒐集者須改：字樣由 `(typeof string)` 改為 `(string)`、錯誤由字串 `(Error)` 改為物件 `{ errType: 'Error' }`、伺服端物件值由 `(typeof object)` 改為 `(keys: …)`）；第三方前端函式庫自身之 console 不在本套件控制內。
- 測試：`test/unit-consoleNoValuesFront.test.mjs`（站點全集、掃描器、wsemi 摘要契約與呼叫數，CNVF-001～006）、`test/unit-consoleNoLeak.test.mjs`（伺服端，含單一實作 CNL-H01～H03）、`test/e2e-consoleNoValues.test.mjs`（真瀏覽器登入並逐頁瀏覽，收集全部 console 並斷言不含使用者資料、密碼與權杖；另有資料通道請求失敗之錯誤摘要案）。

### Breaking changes（存檔 rows 元素層級檢查）

為避免 wsemi 1.9.58 起 `dtmapping`／`ltdtmapping` 對非物件元素行為改變所衍生之歧義，後台三清單存檔（`updateUsersList`／`updateTokensList`／`updateIpsList` 之底層 `updateTabItems`）新增元素層級檢查：

- **存檔之 `rows` 含非物件或空物件之列（`null`、`{}`、字串、數字、陣列，含稀疏陣列之洞）改為整次拒收，回 `invalidRows`，資料表零變更**；沿用既有鍵，訊息不帶輸入值。檢查在 `ltdtmapping`、取鎖與任何寫入之前。
- 修改前：僅含單一此類元素之陣列（`[null]`、`[{}]`、`['']`、`[[]]`）經 `ltdtmapping` 化為空陣列，直呼 procCore 時會使舊表全數歸為刪除（wsemi 新舊版皆然）；經 RPC 入口原已被拒（入口守門），故正常使用與前端操作不受影響。
- 受影響者：直呼 procCore 之存檔函數或繞過入口守門送出此類 `rows` 者（本套件內無此類呼叫）；`rows` 非陣列之處置不變。
- 測試：`test/unit-ormWriteFail.test.mjs` A21b／A21c、`test/api-saverows.test.mjs` SAVEROWS-A-001～004。

### 信件內文之置換值逐字代入（修正，R-VAL-03）

**重設密碼信中之新密碼與資料庫不一致（缺陷修正）**：信件內文以語系鍵為字串模板，發信時將 `{sender}`、`{name}`、`{account}`、`{newPassword}`、`{verifyUrl}` 等置換符代入值（值先經 HTML 跳脫）。原以字串作為 `replaceAll` 之替換值，而替換字串中之 `$&`、`` $` ``、`$'`、`$$`、`$<name>` 是特殊樣式、會被展開成比對到之文字或前後文。隨機新密碼之特殊字元池含 `$`、`&`、`<`、`>`，`$` 後接經 HTML 跳脫成 `&…;` 之字元（如 `$>` → `$&gt;`）或 `$$`、`$'` 時，信中之密碼即與寫入資料庫之密碼不同（實測：`'…{newPassword}'.replaceAll('{newPassword}', 'FbA$&gt;bHv42=D')` 得 `…FbA{newPassword}gt;bHv42=D`），收信者無法以信中密碼登入。本版起替換值改以函數回傳（`replaceAll(token, () => 值)`），信中之值逐字等於 HTML 跳脫後之結果；註冊驗證信、重寄驗證信、變更密碼通知信之置換值（`{sender}`、`{name}`、`{verifyUrl}`）同形問題一併修復。後台「重設密碼」之確認對話框與成功訊息（前端）代入 `{account}`、`{email}` 亦同（帳號、email 含 `$&` 等字樣時原顯示錯誤文字）。

- **對使用端之影響**：不含 `$` 之置換值（絕大多數）輸出與修前逐位元相同，無須調整；修前發出之重設信若因新密碼含上述樣式而信中密碼不可用，須由系統管理者再次重設。客製之信件模板（`resetPwEmContent` 等）不須修改，置換符與跳脫規則不變。
- 注意：置換為逐鍵依序進行，值內若恰含後面鍵之置換符（如姓名填 `{newPassword}`）仍會被其後之置換展開，此行為未變（值為使用者自填文字時，信件收件者即本人）。
- 測試：`test/unit-emailRender.test.mjs`（ER-01～06：四個寄信點以含 `$&`、`$'`、`` $` ``、`$$`、`$<x>` 之值代入，斷言內文逐字等於 HTML 跳脫後之值；以 `$` 為唯一特殊字元之密碼策略走一次重設流程，及字元池 `$ & < >` 重設 20 次，信中密碼皆為資料庫可登入之密碼）、`test/unit-replaceSites.test.mjs`（`server/`、`src/` 字串替換站點全集守護）。

### 統計之時間桶輸出不含未來時間桶（修正，R-STA-01）

**後台統計之時間桶輸出以「現在」所屬桶為上界（修正）**：後台統計（`getStaToken`、`getStaIp`、`getStaUserAccountLogin`，各以小時桶輸出近 7 天）原只限制時間下界，紀錄時間晚於「現在」所屬之桶者會多出一個窗外之桶：紀錄之 `time` 取寫入當下之真實時鐘，而統計之「現在」若被釘住（測試以假時鐘或 `opt.timeNow`）或系統時鐘回撥，兩者不一致，圖表因此多出一格刻度、Y 軸被該桶主導，`getStaIpSummary` 之近 24 小時連線數（`conn24h`）亦併入該桶之筆數。本版起三種輸出（權杖、IP、登入）之最末桶為「現在」所屬之桶，晚於它之桶不輸出；「現在」所屬桶內略晚於現在之紀錄照計；輸出形狀與參數不變。

- **對使用端之影響**：正式環境（時鐘未回撥）輸出與修前逐位元相同，無須調整；時鐘回撥期間寫入之紀錄，於時間走到該桶時才計入（紀錄不被丟棄）。以假時鐘釘住「現在」之測試，其統計圖不再因測試自身之事件多出未來日期之一格，須把統計區移出像素比對者可改為納入比對；已凍入未來時間桶之標準圖須重產。
- 測試：`test/unit-staLogs-futureBucket.test.mjs`（FUT-001～008：hr／day、三種輸出、現在所屬桶與桶邊界、快取、窗為空、垃圾年份、`conn24h`）、`test/unit-staLogs-golden.test.mjs`（golden 之 `ip` 各少該未來列）；設計見 spec/設計要點與取捨.md ADR-102。

### Upgrading from 1.1.19 and earlier

**w-serv-orm 診斷輸出導入 srLog（log 行為變更，R-ORM-04）**：升級 `w-serv-orm` 至 `^1.1.20`。1.1.20 起 w-serv-orm 的診斷輸出（寫入失敗、輸入被拒等）預設只在 console 列標籤與不含個資之摘要，完整細節（失敗列主鍵、ORM 錯誤原文）只交 `opt.funLog`；沒有接上者，console 雖不再洩漏主鍵，卻也失去寫入失敗之原因（ORM 錯誤原文）。本版 `WWebSso` 以 wsemi 之 `genDiagFunLog` 產生之 `funLog` 接管（`WServOrm` 之 opt 只給此一項，其餘行為不變；診斷輸出之選項與規則見 wsemi 之 `getDiag`／`genDiagFunLog` 說明與跨套件規格，本套件不另提供 `logDetail`／`funLog` 選項）：

- **srLog**：每則診斷寫一筆 warn 層級之 `{ event: 'orm-diag', label, safe }`。`label` 為標籤（含表名與操作，如 `users.save fail`、`tokens.save row not found`；控制字元換為 `?`）；`safe` 為筆數、失敗位置、錯誤類別等不含個資之摘要（如 `{ n: 1, ks: [0] }`、`{ ok: 0 }`、`{ errType: 'Error' }`）。**只寫安全摘要，不含失敗列主鍵、資料值與 ORM 錯誤原文（無 `detail`）**。
- **console**：傳入 `funLog` 後 w-serv-orm 不寫 console，本套件亦不補寫，診斷只進 srLog。
- **不影響流程**：srLog 寫入拋錯或回傳 rejected promise 皆被吞下（不產生 unhandled rejection），不改變任何寫入之結果；`procOrm` 之 resolve／reject 內容與時機不變。
- 回前端之文字不變（仍為語系鍵）。
- 測試：`test/unit-diaglog.test.mjs`（真實 w-serv-orm 搭配可注入失敗之資料表驗證轉接；wsemi 共用語料 A01／A07／T01／T07／R01／R02／R04／R07／R11／R12 以本套件之呼叫點重跑；站點全集守門）、`test/api-ormdiag.test.mjs`（獨立後端經自助註冊、登入 RPC 與 HTTP 端點觸發故障，驗證 srLog、回應與 stdout）。

### Breaking changes（診斷輸出遷移至 wsemi 共用模組）

依跨套件規格〈診斷輸出與遮罩〉（遮罩與診斷輸出一律用 wsemi 之共用函數，不再各套件自寫），相對於 1.1.20 之行為變化（依賴：`wsemi ^1.9.31`、`w-serv-orm ^1.1.22`）：

- **srLog 不再有 `detail`**：w-serv-orm 診斷（`orm-diag`）只寫安全摘要，不再寫遮罩後之細節（失敗列主鍵、ORM 錯誤原文）。需要錯誤原文排障者，請在資料庫端或以 w-serv-orm 之 `logDetail` 於測試環境重現（本套件不開放）。
- **等級 `error` → `warn`**：依 `event: 'orm-diag'` 或日誌等級 50 過濾告警者，須改為等級 40。
- **不再 console 雙寫**：stdout 不再有 `users.save fail { n: 1, ks: [ 0 ] }` 之診斷行。
- **刪除 `server/ormDiagLog.mjs`**（`maskOrmDetail`、`wrapProcOrm`、`AsyncLocalStorage` 脈絡一併移除）；`procOrm` 不再包裝，引數、回傳與時機不變。
- **外來值進入本套件時遮罩憑證**：本套件直接呼叫資料表（`select`／`save`／`del` 等）所收到之後端／驅動錯誤，與寄信（`srEmail`）之 SMTP 錯誤，若夾帶資料庫連線字串或寄信帳密（`emSrcPW`、`emSrcEmail` 之帳密並列形式），遮罩為 `***` 後才進入本套件，故其後之 console、srLog 的 `err`／`msg`／`key` 欄位、回遠端之 `msg`、HTML 結果頁皆不含該憑證；含憑證者之 reject 值為保型副本（`Error` 類別與 `code` 保留、診斷文字保留）、無憑證者原物件。本套件以固定詞彙組成之 reject（如 `tokenExpired`、`failedLoginForCatch`）不經遮罩。限制：遮罩清單不含長度少於 4 字元之密碼、不遮單獨帳號與儲存路徑（依規格 Q3，對外錯誤值不遮路徑）。
- **建構期輸出**：`url` 型別無效時 console 只印型別（不印值）；資料庫連線初始化失敗（`WServOrm init failed`）之輸出與重拋之錯誤已遮罩連線字串與密碼；寄信密碼（`emSrcPW`）型別無效時，錯誤訊息為 `invalid srcPW`（不回顯其值）。
- 受影響者：以 `orm-diag` 之 `detail`、等級 50 或 stdout 診斷行為依據之日誌分析／告警規則（本套件內無此類消費者）。

### Breaking changes（ORM 診斷日誌只保留白名單鍵）

依賴升級：`wsemi ^1.9.33`（`genDiagFunLog` 新增 `opt.safeKeys`）、`w-serv-orm ^1.1.23`（公開 `SAFE_KEYS`）。`WWebSso` 改以 `genDiagFunLog((o) => srLog.warn(o), { safeKeys: SAFE_KEYS })` 接管 w-serv-orm 之 `funLog`（`SAFE_KEYS` 自 `w-serv-orm/src/safeKeys.mjs` 匯入，本套件不手寫名單）：

- **`orm-diag` 之 `safe` 只保留白名單鍵**：srLog 為診斷輸出的最後出口，寫入前只留 `SAFE_KEYS` 內之頂層鍵（目前為 `n`、`ks`、`skipped`、`ok`、`type`、`reason`、`msgs`、`table`、`tables`、`keys`、`nOther`）加上恆保留之 `errType`、`errCode`；名單外之頂層鍵（如 `password`、`token`、整個物件）一律丟棄，事件本身與 `label` 照寫。
- **對現行日誌內容無差異**：w-serv-orm 1.1.23 自身產出之鍵皆在名單內（本套件既有之 ORM 失敗情境，如 `{ n: 1, ks: [0] }`、`{ ok: 0 }`、`{ errType: 'Error', errCode: '23505' }`、`{ reason }`，轉接前後完全相同）；此為第二道防線，防止日後 w-serv-orm 換版或擴充時多帶出名單外之鍵而被寫進日誌。
- **名單隨 w-serv-orm 版本更新**：w-serv-orm 新增 `safe` 鍵時須升級至公告該鍵之版本，否則該鍵會被丟棄（寧缺勿洩）。
- 限制：名單只過濾 `safe` 之**頂層**鍵，名單內之鍵其巢狀值不再依鍵名過濾（由 wsemi 與 w-serv-orm 負責其內容安全）。
- 受影響者：依賴 `orm-diag` 之 `safe` 內名單外之鍵作排障或告警者（本套件內無此類消費者）。
- 測試：`test/unit-diaglog.test.mjs` 之 DGS（白名單外之鍵不入日誌、名單內之鍵逐一保留、既有 ORM 失敗情境轉接後鍵不丟失）、SITE-DG-010／011（接線與 w-serv-orm 匯入全表，出貨碼不匯入其內部檔）；接線取樣自 `server/WWebSso.mjs` 原始碼求值（`test/tools/diagWire.mjs`），不手寫第二份轉接器。

### Breaking changes（console 診斷不再輸出資料值）

依跨套件規格〈診斷輸出與遮罩〉D2「預設不輸出資料值」與〈輸入參數之檢測機制〉V20「訊息與 throw／reject 前之 console 皆不含輸入值」，**本套件伺服端 console 診斷只印鍵名、型別、固定詞彙與錯誤摘要**，不再印使用者物件、請求本體、傳入參數值、資料表與後端之回傳值（含錯誤原文）。console 內容之變化（ADR-101；取代 ADR-068 之 console 遮罩規則）：

- **查詢值一律不印**：`_getGenUserByKV`／`getIpByKV` 之錯誤分支原印出查詢值（識別欄 `id`／`account`／`email`／`name` 與 IP 原樣、其他欄位以 `maskKv` 形式）；現只印 `valueUser (typeof string)` 之型別。欄位名在本套件資料表之欄位名單內才照印（如 `keyUser account`），名單外（使用端自填者）只給型別。
- **錯誤只印安全摘要 `{ errType, errCode }`**：資料表、寄信（SMTP）、`procOrm` 寫入等之錯誤，原印出錯誤物件（經遮罩者只遮憑證，仍可夾帶主鍵、收件者、列內容等資料值）；現如 `err { errType: 'Error' }`、`checkToken inner reject { errType: 'Error' }`、`send verify email error { errType: 'Error', errCode: 'ECONNREFUSED' }`。需要原文者請查資料庫端或 srLog 之固定詞彙事件。
- **權杖列欄位與建構參數不印值**：`timeEnd`（無效或已過期）、`minExpired` 只印型別；`WWebSso` 建構參數 `WOrm`、`db` 無效時只印型別（原印出傳入值，`WOrm` 為物件時含其內容）。
- **語系值與整本語系字典不印**：改密碼寄信前置檢查失敗（取不到寄件者名稱或信件標題）時，原印出 `get(kpLang, lang)`（整本語系字典）與請求之 `lang`；現只印型別。
- **被封鎖之來源 IP 不印**：verifyConn 封鎖分支之 console 由 `block ip[<ip>]` 改為 `block ip`；來源 IP 仍由 verifyConn 之 `srLog.info { event: 'verifyConn', ip }` 記錄。
- **啟動期設定警告不印設定值**：`settings.<鍵>` 指定之路徑不存在等警告只列 settings 鍵名（如 `settings.pathTemplate 指定之資料夾不存在, 改採套件內建模板`），不再列路徑值；升級遷移失敗之警告只列錯誤摘要。
- **`srv.mjs` 範例之 `on('error')` 只印摘要**（`error { errType: 'object' }` 等）：框架 `error` 事件之內容（如 `{ msg: 'permission denied', func: '[sys:getTableTags]' }`，`func` 為使用端自填之函數名）不再於範例 console 出現，事件本身之內容與部署方自設之 `on('error')` 不受影響。
- **對外查詢 helper（`getUserByToken`／`getUserByUserId`／`getUsersByToken`）之診斷行不再印網址範本**：原 `[w-web-sso] <helper> <key> { url: <origin + pathname>, errName, ... }` 之 `url` 欄位移除，其餘（錯誤類別名與代碼、HTTP 狀態、key 形狀之 SSO state／msg、本體型別）不變；部署方自知其設定之網址。
- **離線種子腳本**（`g_initialData.mjs`、`g_initialTestData.mjs`）：`catch` 只印錯誤摘要，不再印例外物件。
- **不變**：固定詞彙（如 `invalid token`、`duplicate tokens`、`failed to find user`）、標頭名稱（取不到來源 IP 時之 `headers(keys)`，值不印）、權杖之 `maskDiagToken` 遮罩（srLog）、對外 reject 之固定 key（K 契約）、對外 reject／throw 之遮罩副本。
- 受影響者：以 stdout 擷取錯誤原文、被封鎖 IP、查詢值之維運腳本或告警規則（本套件內無此類消費者）；請改讀 srLog。
- 範圍：本輪只改伺服端 console；srLog 欄位（如 `err` 記 procOrm 之 reject 訊息）、reject／throw 訊息帶值之處不在此列（見 `spec/設計要點與取捨.md` ADR-101 範圍外觀察）；瀏覽器端 console 已於其後之版本處理（見上〈前端瀏覽器 console 不再輸出資料值〉，ADR-107）。
- 測試：`test/unit-consoleNoLeak.test.mjs`（同一組識別值置於使用者物件、請求本體、建構參數與錯誤原文，觸發各站點並斷言 console 不含；站點全集守門 SITE-CNL）、`test/api-consoleNoLeak.test.mjs`（獨立後端真行程之 stdout／stderr）。

### Upgrading from 1.1.15 and earlier

**框架系統函數之身分關卡（行為變更，ADR-096）**：升級 `w-serv-hapi` 至 `^1.1.8`（連帶 `w-serv-webdata` 1.1.16、`w-serv-broadcast` 1.1.12），並重建前端（前端元件輪詢改帶 token 鍵）。框架預設三個系統函數皆公開；本版起本套件顯式設定 `sysFuncsPublic: ['[sys:getFuncList]', '[sys:polling]']`，只列未登入之登入頁確實需要且無敏感內容者。以真瀏覽器擷取登入頁、註冊畫面、重寄驗證信畫面與登入後各頁之請求，開機流程相同（第 3 欄為擷取所見）：

| 系統函數 | 前端何時呼叫 | 回傳內容 | 決定 |
|---|---|---|---|
| `[sys:polling]` | 前端連線建立後以計時器輪詢（約 2 秒後首輪，其後約每 2 秒一次）；第一輪完成才會取函數清單並觸發前端函數綁定 | 恆為空陣列（本套件無同步表、不使用廣播）；不回資料、不改使用者資料（伺服端僅在記憶體登記該連線，約 10 秒無輪詢即解除） | **公開**：不列則前端永遠停在「Connecting...」，登入頁不可用（實測） |
| `[sys:getFuncList]` | 輪詢通過後第一個 | 函數名稱字串清單（含管理函數之名稱；無資料） | **公開** |
| `[sys:getTableTags]` | 函數綁定完成後立即送出（與 `getWebInfor` 並行，無人等待其結果） | 同步表時間戳；本套件無同步表（公開時回空物件） | **不公開**：登入頁不需要其結果；對任何呼叫者恆回 `permission denied` |

- **`[sys:getTableTags]` 對任何呼叫者恆被拒絕**：本套件 `getUserIdByToken` 恆回空字串（各 kpfun 自行以明確 token 參數驗證，未改變），無從以身分放行；前端元件開機流程仍會呼叫一次（開機時尚無 token），被拒絕不影響已擷取之頁面（登入、申請帳號、重寄驗證信畫面與登入後後台各頁；瀏覽器主控台無錯誤）。依賴此函數取得同步表資訊者（本套件無同步表，預期無人）將收到 `permission denied`。`sysFuncsPublic` 只管這三個系統函數，不影響 kpfun。
- **伺服端每個前端連線開機會多一則 `error` 事件**（內容 `{ msg: 'permission denied', func: '[sys:getTableTags]' }`；匿名者直接呼叫可超過此數）：範例 `srv.mjs` 之 `on('error')` 會 `console.log` 印出錯誤摘要（ADR-101 起不印事件內容，見〈Breaking changes（console 診斷不再輸出資料值）〉）；未掛 `error` 監聽者時 `w-serv-hapi` 改以 `console.error` 輸出，故任何部署都會有輸出，屬預期。過濾請同時比對 `msg` 與 `func`，勿一律略過 `permission denied`。此事件不進 `srLog`。
- **`[sys:polling]` 公開之前提是本套件不廣播**：`WWebSso` 回傳之實例可經 `getInstWConverServer().broadcast(...)` 推送內容，該內容會送到所有（含未登入）輪詢者；嵌入端不得以此推送非公開內容。
- **已發布之舊版前端元件照常可用**：舊元件輪詢不帶 token 鍵，視為無身分，`[sys:polling]` 公開故放行；其 `[sys:getTableTags]` 同樣被拒。以真舊版框架用戶端（w-serv-hapi 1.1.7／w-serv-webdata 1.1.15／w-serv-broadcast 1.1.10）對本版後端開機實測（未登入與帶系統管理者 token 各一次）：開機完成、`getWebInfor` 與帶明確 token 之 `getUsersList` 可用，用戶端僅收到一則 `[sys:getTableTags]` 之 `permission denied` 事件（尚未以已發布之舊版建置檔跑整頁瀏覽器擷取）。
- **下游專案**（w-web-perm／w-web-api／w-web-task 等）：本套件提供之 helper（`getUserByToken` 等）以 HTTP GET `/api/getSsoUserInfor` 反查，不經框架用戶端，不受影響；自行以框架用戶端連線本套件者，僅 `[sys:getFuncList]`、`[sys:polling]` 可用，且每次開機會收到一則 `[sys:getTableTags]` 之拒絕（未逐一檢視各下游之原始碼）。
- 日後若新增同步表或廣播內容，須重新評估 `[sys:polling]` 之公開（`test/unit-sysfuncs-premise.test.mjs` 靜態守護此前提）。新增測試：`test/api-sysfuncs.test.mjs`（SF-01~06，`sysFuncsPublic` 之變異守護）、`test/unit-sysfuncs-premise.test.mjs`（SP-01~05）。

### Upgrading from 1.1.13 and earlier

**應用系統金鑰之兩種用途與反查身分（行為變更，ADR-095）**：應用系統金鑰（`isApp='y'`）依用途分為兩種，tokens 表新增 `appUsage`（`user`／`system`）與 `appName`（金鑰名稱）兩欄（既有資料不需遷移）：

| | 使用者用途（`appUsage='user'`） | 系統服務用途（`appUsage='system'`） |
|---|---|---|
| 代表 | 所綁定之一位既有啟用使用者本人（`userId` 即所綁使用者，可綁系統管理者） | 外部應用系統本身，不綁使用者（`userId` 僅記建立者供稽核） |
| 授權 | 同該使用者之登入權杖（含管理入口之系統管理者判準），不適用 `perms` | 依 `perms`（ADR-069，預設只有 `readUsers`） |
| 可用性 | 每次使用即時依所綁使用者目前狀態判定（存在、啟用、未封鎖、帳號未到期、已驗證），不符即不可用，狀態恢復後可再用 | 不隨建立者之停用、刪除、封鎖而失效；由系統管理者於後台撤銷 |
| `getUserByToken`／`/api/getSsoUserInfor?key=token` 回傳 | 所綁使用者之真實資料，`isApp='y'` | 應用系統身分：`id=app:<金鑰主鍵>`、`name=金鑰名稱`、`isApp='y'`、`isAdmin='y'`，其餘為占位字串 |
| `changeUserPassword` | 可（仍須舊密碼，作用於所綁使用者） | 不可（`tokenUserOnly`） |

- **對下游專案（w-web-perm／w-web-api／w-web-task 等）之反查變更**：系統服務用途金鑰過去反查回之 `id` 為金鑰擁有者欄（建立者）之使用者主鍵，與真實使用者主鍵相同而無法區分；本版起為 `app:<金鑰主鍵>`（後台清單拒收 `app:` 開頭之使用者主鍵，故不與任何使用者相撞）且 `name` 為金鑰名稱。下游若以反查之 `id` 對應自家資料（角色、權限、稽核），須改以 `app:` 前綴辨識應用系統身分。使用者用途金鑰反查回所綁使用者本人（與其登入權杖同一身分，另帶 `isApp='y'`）。
- **反查之目標權杖須此刻可用**：以 `key=token` 反查之目標權杖已逾期、查無，或其使用者目前不可用（停用、封鎖、帳號到期、未驗證），一律回固定鍵（`tokenNoPermission`），不分原因。
- **不設期限、不續期**：兩種用途皆不給到期時間（後台列表顯示「不設期限」）；對應用系統金鑰呼叫 `refreshToken` 一律拒收（`tokenAppNoRefresh`）。
- **升級前既有之應用系統金鑰列（無用途欄）於升級後第一次啟動一次性定案；升級前已失效者維持失效，不會因「不設期限」而復活**（升級預設相容：可用者照常可用，已失效者不得變成可用）。判準＝升級前之判定（`timeEnd` 須為合法時間且現在早於 `timeEnd` 才可用）且以時刻比較亦未逾期（從嚴；本套件寫入之 `timeEnd` 兩者一致，只有手動寫入之非本機偏移時間字串〔如 `Z`、`+14:00`〕或升級同時更換伺服器時區才會不一致，一律判為已失效）：
  - **升級前可用**（`timeEnd` 合法且未逾期）→ 寫入 `appUsage='system'`，視為系統服務用途、不設期限，整合不中斷（授權依 `perms`，反查為 `app:<金鑰主鍵>`）；
  - **升級前不可用**（已逾期、無 `timeEnd`、`timeEnd` 格式錯）→ 寫入 `appUsage='retired'`（已失效），**永不可用**，作為呼叫者時各入口回 `tokenExpired`（`refreshToken` 維持 `tokenAppNoRefresh`；登出為持有者清理自己之權杖，放行並刪該列）；列**保留不刪**，後台金鑰清單仍可檢視（用途欄顯示「已失效（升級前）」、到期欄顯示原到期時間、權限欄「不適用」）並可刪除，統計計入「已到期」而不計入「有效」；
  - 只寫 `appUsage`（伺服器專有欄位，不入清單存檔基準，開啟中之後台清單不因而過期）；`timeEnd` 與其他欄位不動、不刪列；於 `tokens` 表鎖內以系統身分寫入（更新者記 `system`）。**冪等**：重啟只處理仍缺 `appUsage` 者，第二次起零寫入；已定案者不因日後 `timeEnd` 成為過去值而改判。
  - 為何須在啟動時定案：「升級前已逾期」是升級當下的時間點事實，事後無法由欄位推回，且金鑰改為不設期限後 `timeEnd` 不再生效；定案寫入持久標記後，升級時尚未逾期者不會因日後經過 `timeEnd` 而失效。
  - 遷移失敗（極少見；記錄 `tokenAppLegacyMigrateFailed`）不阻擋啟動：尚未定案之舊列讀取時依升級前規則判定（已逾期者仍失效、未逾期者依其 `timeEnd`，尚未改為不設期限），永不比升級前更寬，後台金鑰清單與統計即顯示該判定之用途；修復後重啟即重試。啟動後才由外部直寫資料庫之無用途欄舊格式列亦同，待下次啟動定案。作為「被查詢之目標」（`getSsoUserInfor` 之 `key=token`）時，已失效之金鑰與逾期、查無同樣回固定鍵 `tokenNoPermission`。
  - **升級後仍需要某把已失效之舊金鑰者，請於後台以「新增應用系統金鑰」重新核發**（不提供復原已失效之列）。
- **新增方式改為 `createAppToken`（後台「金鑰清單」之「新增應用系統金鑰」鈕）**：填名稱（1～60 字）、選用途；使用者用途須選一位啟用中之使用者，系統服務用途勾選權限；權杖字串由伺服端產生。金鑰清單存檔（`updateTokensList`）**不再能新增應用系統金鑰**（`tokenAppAddNotAllowed`），**不再能把登入權杖勾選升級為應用系統金鑰**（`tokenSessionUpgradeNotAllowed`；後台「是否為應用系統金鑰」欄改為唯讀），應用系統金鑰之金鑰字串、所綁使用者、用途、名稱、到期時間建立後不可變更（`tokenAppLocked`），使用者用途不可帶 `perms`（`tokenAppPermsNotForUser`）；清單存檔仍可修改系統服務用途之權限與刪除金鑰。**直打 API 以清單鑄造應用系統金鑰之舊用法須改為呼叫 `createAppToken`**。
- **停用或刪除使用者時之撤銷範圍**：撤銷該使用者之登入權杖與**綁定該使用者之使用者用途金鑰**（刪列，重新啟用後不恢復，須重新核發）；系統服務用途金鑰（含建立者欄為該使用者者）不撤銷。使用者被封鎖（含自動封鎖）、帳號到期、未驗證時，使用者用途金鑰不刪列，只是即時不可用，狀態恢復後可再用。
- **對外查詢之授權判準**：以使用者用途金鑰呼叫對外查詢、後台入口者，授權同所綁使用者（綁一般使用者者不具管理服務）；使用者用途金鑰綁系統管理者時，同樣受「不得停用／降權／刪除自己」之保護（作用於所綁系統管理者）。
- 保留字：使用者主鍵不得以 `app:` 開頭（後台清單新增使用者時拒收，`invalidRows`）。**既有使用者若主鍵已以 `app:` 開頭，其與系統服務用途金鑰之應用系統身分同名**（`app:<金鑰主鍵>`），下游依 `id` 對應資料時會混同；升級前請檢查 `users` 表並更換此類主鍵（正常產生之主鍵為 UUID，不會如此）。
- 登出（`logoutByToken`、`logoutSsoUser`）為持有者清理自己權杖之入口：**已逾期之登入權杖仍可登出（只刪本權杖、不回任何資料、不行使任何能力）**，其餘各入口對逾期、使用者不可用之權杖一律回 `tokenExpired`。
- 統計之「權杖調用」以系統服務用途金鑰之應用系統身分記錄（顯示金鑰名稱），不再併入建立者名下。

**登入權杖之即時有效性（行為變更，S-4）**：登入權杖（session 權杖）原只檢查到期時間；本版起每次使用另依其使用者目前狀態判定（與登入同一判準：已驗證、帳號未到期、未被封鎖、啟用），不符即與到期同樣回 `tokenExpired`。**未驗證信箱、被封鎖、帳號到期或已停用使用者所持有之既有登入權杖因此立即失效**（原可使用至權杖到期）；狀態恢復後權杖照常可用（未被撤銷者）。

**後台重設他人密碼之系統管理者判準（S-2，語系鍵移除）**：`adminResetUserPassword` 原僅判 `isAdmin==='y'` 並對非系統管理者回 `adminResetPasswordForbidden`；本版起與其他管理入口同一判準（`funCheckAdmin`：已驗證、帳號未到期、未被封鎖、啟用、系統管理者），非系統管理者、狀態不符或權杖無效一律回 `tokenExpired`。語系鍵 `adminResetPasswordForbidden` 已移除，呼叫端若以該鍵判斷須改判 `tokenExpired`。

**自助註冊關閉時之驗證入口（S-6）**：`allowUserRegistration` 為 `false`（預設）時，`verifyEmail`（HTTP 驗證連結與 kpfun）與 `resendVerifyEmail` 一律回 `userRegistrationNotAllowed`（驗證連結失效、不寄信、不改資料）；登入頁之「重寄驗證信」連結同步隱藏。已開啟註冊之部署不受影響。

- 新增語系鍵：`tokenAppAddNotAllowed`、`tokenSessionUpgradeNotAllowed`、`tokenAppLocked`、`tokenAppPermsNotForUser`、`tokenAppUsageInvalid`、`tokenAppNameInvalid`、`tokenAppUserInvalid`、`tokenAppUserNotForSystem`、`tokenAppCreateFailed`、`tokenAppNoRefresh`、`tokenUserOnly` 及後台畫面用之文字鍵（eng／cht）；移除 `adminResetPasswordForbidden`。
- 本節取代 1.1.12 節中「金鑰清單新增列僅限應用系統金鑰」「將既有 session 列升級為應用系統金鑰」之敘述。

**改密碼後之 session 處置（行為變更）**：依 OWASP ASVS「改密碼後提供終止其他所有 session」，本版起改密碼會撤銷該使用者的登入權杖（session 權杖，`isApp` 非 `'y'`）：

- **系統管理者重設他人密碼**（後台「重設密碼」鈕，或具 `writeUsers` 之 app 權杖呼叫 `adminResetUserPassword`）→ 撤銷**對方全部** session 權杖；該使用者所有裝置立即登出（下次呼叫回登入頁），須以新密碼重新登入。強制下次登入改密碼（`isForceChangePw='y'`）之行為不變。
- **使用者自行改密碼**（`changeUserPassword`）→ **保留發出此請求之目前 session**，撤銷該使用者**其他所有** session 權杖；其他裝置須重新登入。
- **app 權杖（應用系統金鑰，`isApp='y'`）不是 session，不撤銷**（含以該使用者為擁有者者）；疑似被盜之 app 權杖仍須由後台「金鑰清單」處置。以 app 權杖呼叫 `changeUserPassword`（作用於其擁有者，仍須提供舊密碼）時無「目前 session」可保留，該使用者全部 session 撤銷。
- 密碼寫入與撤銷在 `[tokens, users]` 兩把表鎖內完成；驗證全數通過後先撤銷、後寫密碼：撤銷失敗則整次拒絕（`adminResetPasswordFailed`／`userChangePasswordFail`）且密碼不變；撤銷成功而密碼寫入失敗時拒絕、密碼不變、session 已撤銷（以原密碼重新登入）。不會出現「密碼已變更但舊 session 仍有效」。舊密碼錯、新密碼不合策略、目標不存在等驗證未過之情形不撤銷任何權杖。
- 被撤銷之權杖立即無效（`checkToken`／`refreshToken` 皆拒）。無新增語系鍵、RPC 簽章不變。本套件無「忘記密碼、經 email 重設」之未登入入口；日後若新增，須同樣撤銷全部 session。
- 影響：多裝置使用者自行改密碼後，其他裝置須重新登入（原本可使用至權杖到期）；系統管理者重設後目標使用者所有裝置皆登出。

**後台使用者清單之「登入後轉址（redir）」檢查範圍（修正）**：自助註冊之使用者其 `redir` 為空（註冊流程不收轉址，預設空字串；以 `view=user`／`view=backstage` 登入不需轉址），過去前端對清單全部列檢查「redir 不可空」，只要清單中有這類使用者，系統管理者儲存任何變更都被擋（「尚未給予有效登入後轉址」）。本版起只攔下系統管理者**本次新增**之列與**由非空改為空**之既有列；載入時即為空之既有列不擋存檔、不標警示（欲讓其以預設 `view=login` 轉址登入，請系統管理者於清單補上 redir）。後端本就不驗 redir，無變更。

### Upgrading from 1.1.12 and earlier

**多人同時編輯之寫入契約（行為變更）**：多位系統管理者可同時開啟後台使用者／金鑰／IP 清單，過去先存者之修改會被持舊畫面者整份蓋回（含系統另行寫入之驗證時間、封鎖時間、強制變更密碼旗標、密碼雜湊、續期後之到期時間），載入後新增之使用者／IP／登入中之 session 金鑰會被誤刪，已登出或被封鎖撤銷之 session 金鑰會復活。本版起（依 w-serv-orm 1.1.17，部署前提：單一行程、同表只由同一個 ORM 實例寫入）：

- **先動先贏、整次拒收、零寫入**：後台三個清單頁於載入時以畫面所見之列自算基準（`buildBaseline`，前後端共用 `src/writeContracts/` 之寫入契約），存檔時連同送出；後端於該表之表鎖內新鮮讀取並比對，不符整次拒收（不部分寫入），草稿保留並提示重新載入，回語系鍵 `saveStale`（載入後資料已被更動）、`saveRowNotFound`（要改或刪之資料已不存在）、`saveBaselineFormat`（基準格式或版本不識；不會降級為不帶基準）。存檔成功後前端重新讀取清單作為新基準（不以自己送出之值當基準）。基準比對之欄位為契約 `fields`（使用者清單另含列序名次）；伺服器專有欄位不入基準。
- **RPC 簽章**：`updateUsersList`／`updateIpsList` 新增選用第 4 參數 `{ baseline }`，`updateTokensList` 為 `{ baseline, baselineSession }`（`baseline`：應用系統金鑰列〔`isApp='y'`〕嚴格整表比對；`baselineSession`：session 列逐列寬鬆比對）。第 4 參數只接受此白名單鍵；不是純物件、多餘鍵、缺鍵或格式不識皆回 `saveBaselineFormat`。回傳形狀不變。
- **金鑰清單之 session 列（選項 P）**：session 列由登入新增、續期改 `timeEnd`、登出或封鎖刪除，變動頻繁，不採整表比對。只比對系統管理者有修改或刪除之列；載入後才登入之 session 不被刪；載入後已登出或被封鎖撤銷者不復活；系統續期而系統管理者未動之列不寫（到期時間不被舊值蓋回）；系統管理者有動而庫內已變者（如刪除或修改一個剛被續期之 session）整次拒收，重新載入後再操作。
- **不帶基準之寫入**（app 權杖直呼、升級前已開啟而未重新載入之舊版頁面）本 major 仍允許，後者蓋前者，但：一律取表鎖、修改只改不增、伺服器專有欄位（`password`、`tokenVerify`、`userId`、`timeCreate`、稽核欄、tokens 之 `timeUpdate`）不採用客戶端值（舊版頁面整列送回之舊值不再回寫）；金鑰清單只刪／改應用系統金鑰列，**session 列不刪、不以送入值覆蓋**（原會刪除載入後才登入者、以舊到期時間蓋回續期）；新增列僅限應用系統金鑰（`isApp='y'`，含直打 API 鑄造應用系統金鑰）。若要刪除某 session 以強制登出，請用後台頁（帶基準）。**下一個 major 起後台一律必帶基準，未帶者拒收。**
- **金鑰清單存檔不得新增 session 列（行為變更；帶或不帶基準皆然）**：session 金鑰（`isApp` 非 `'y'`）只由登入產生。`updateTokensList` 送出之列若庫內不存在且 `isApp` 非 `'y'`，整次拒收（零寫入，同批之其他變更亦不寫），回語系鍵 `tokenSessionAddNotAllowed`（「不可新增登入權杖」），不回顯值。因此以 app 權杖直呼、或升級前已開啟而未重新載入之舊版頁面，送回已被登出或自動封鎖撤銷之 session 列時，不會使其復活（繞過自動封鎖）；舊版頁面遇此情形須重新載入。不受影響：新增應用系統金鑰列、系統管理者（帶基準）對既有 session 列之刪除（強制登出）、將既有 session 列升級為應用系統金鑰、帶基準時基準內而系統管理者未動且已被撤銷之 session 列（略過、不復活）。原先「直打 API 以清單鑄造使用者 session 金鑰」之能力一併收回；需要以應用系統身分呼叫者請鑄造應用系統金鑰。
- **雙方欄位**（後台可改、系統亦會寫）入基準：`timeVerified`、`timeBlocked`、`isForceChangePw`、金鑰之 `timeEnd`、IP 之 `timeBlocked`。系統於持舊畫面者載入後改動這些欄位（驗證信、自動封鎖、重設密碼、app 權杖續期、IP 封鎖），其存檔即被拒。IP 清單另有：自動偵測計時器每 2 秒登錄新 IP，繁忙系統上舊畫面存檔較常需重新載入。
- **表鎖**：users／tokens／ips 每表一把；server 端全部 19 個寫入站點（後台存檔、登入新增金鑰、續期、登出、自助註冊、驗證信、改密碼、重設密碼、自動封鎖帳號／權杖、計時器登錄與封鎖 IP 等）皆在該表表鎖內執行，系統直寫改為只改不增（讀到後該列被刪，不再把只含被寫欄位之殘缺列新增回庫）；使用者清單存檔與帳號封鎖在 `[tokens, users]` 兩把鎖內同鎖撤銷名下金鑰；自助註冊與後台清單新增同帳號不再可同時成功（帳號唯一性檢查與新增同在 users 表鎖內）；登入於 tokens 表鎖內重讀使用者狀態，已被停用、刪除或封鎖、密碼已被變更（如系統管理者重設）、驗證被清除或已到期者不再鑄出金鑰，登入回傳之使用者資料取自該次新鮮讀取；自動封鎖（登入失敗、權杖呼叫超限）於鎖內再驗帳號仍屬該使用者、token 仍是其名下使用者 token，等鎖期間已被改名、升為應用系統金鑰或登出者不封鎖。
- **最後修改者**：tokens、ips 新增欄位 `userIdUpdate`（既有資料不回填，無須遷移）；後台存檔記操作系統管理者，app 權杖記其虛擬使用者 id，使用者自助流程（驗證信、改密碼）記該使用者，登入／續期記金鑰擁有者，系統計時器與自動封鎖記常數 `system`。tokens 新增列之擁有者 `userId` 保留送入值（擁有者為空者以操作者補），不被操作者覆寫。
- **`getUsersList` 不再回傳 `tokenVerify`（憑證類欄位收回）**：後台使用者清單原連同註冊驗證用 token 一併回傳並整列存回；契約生效後它屬伺服器專有欄位（存檔取庫內值），前端不再需要。對外 `getSsoUsersList` 原即不輸出。
- **log／錯誤文字**：基準不符等拒收於 srLog 記 warn（`fun-updateTabItems-reject`，帶語系鍵）；庫內列主鍵重複或缺漏（`rowsInvalid`，屬資料錯誤）回 `anUnexpectedErrorOccurred` 並記 error。帳號封鎖寫入失敗之 log 因改經 w-serv-orm 寫入，錯誤文字為其固定字串（如 `failed to save data`），原例外文字當時只進 console（w-serv-orm 1.1.20 起改為進 srLog 之 `orm-diag`，遮罩後，見 Upgrading from 1.1.19 and earlier）。
- 新增語系鍵：`saveStale`、`saveRowNotFound`、`saveBaselineFormat`、`tokenSessionAddNotAllowed`（eng／cht）。

### Upgrading from 1.1.11 and earlier

**來源 IP 須為合法 IP（行為變更）**：資料通道的來源 IP 仍取請求標頭 `X-Forwarded-For` 以逗號分隔之第一個非空段（最左），但取得之值現須通過 `net.isIP`（IPv4 或 IPv6；帶 zone 識別碼者總長度不得超過 64 字元）才採用，且**原樣使用、不改寫**（不剝除 `::ffff:` 前綴、不改大小寫），因此以原字串寫入 `ips` 表之既有封鎖列照常命中。唯一之正規化是去除 port：`IPv4:port`（如 `203.0.113.9:8080`）與括號形式 `[IPv6]:port`（如 `[2001:db8::1]:443`）取其 IP 本身（部分雲端閘道會在標頭附帶來源 port；同一 IP 不同 port 計為同一 IP，不會退回連線位址而使全部使用者呈現為閘道位址），port 須為 1～5 位數字且不超過 65535，去除後之 IP 同樣原樣使用。去除後仍非 IP（如 `256.1.1.1:80`、`1.2.3.4:abc`）或標頭值本身非 IP（如 `length`、`constructor`、含標記之字串、`unknown`、超長字串）時不採用，改取連線位址並記一筆 `warn`（`event` 為 `fun-getIpByHeaders`、`key` 為 `invalidForwardedFor`，至多每 10 秒一筆，`suppressed` 為期間被略過之次數，只記長度與前 64 字元）；標頭不存在或為空時仍靜默取連線位址。退回連線位址者，其 IP 封鎖與頻率限制一併改以連線位址計算：若該位址（例如反向代理 IP）已被封鎖，這些請求將被拒；`ips` 表中既有的非 IP 字串列（修改前由任意標頭值登錄而來，含其封鎖列；帶 port 者如 `203.0.113.9:8080` 亦同，新請求改以去 port 後之 `203.0.113.9` 判定並另登新列）不會再被命中，建議管理端檢視並清除。

**計數容器之鍵於窗口過後清除（修正）**：權杖與來源 IP 的調用次數紀錄原只在剪枝時移除窗外之紀錄，鍵本身永久殘留；未登入請求每換一個權杖參數或標頭值就多一個永久殘留之空鍵（長時間運行記憶體無上限成長，且每 2 秒的剪枝與偵測計時器都要走訪全部鍵）。本版起 `minForTokenCallApi`／`minForIpCallApi` 窗口內無新請求之鍵即刪除（登入失敗紀錄原即如此）。連帶行為：系統管理者自 IP 清單刪除某 IP 後，窗口（預設 10 分鐘）過後不再被偵測計時器自動復活（修改前每 2 秒復活一次）；偵測新 IP 之計時器若連續失敗超過整個窗口，窗內只請求過一次之 IP 不會補登，該 IP 再次請求即重新登錄。

**來源 IP 之信任邊界（維持；不提供 `trustProxy`）**：本套件信任 `X-Forwarded-For` 最左段且不做防偽造——線上系統常有多層反向代理、使用者 IP 由反代提供，能經跳板偽造者，反代拿到的也是偽造值，此類防護屬防火牆／反向代理之責。部署於反向代理後時，請由最外層受信任之代理覆寫（而非附加）該標頭；直接對外提供服務（前方無反向代理）時，用戶端可填寫任意合法格式之 IP 以規避 IP 封鎖與頻率限制、冒用他人 IP（可使他人 IP 遭自動封鎖），大量互異之合法 IP 亦會使 `ips` 表列數成長。`/api/cleanKpIpCallApi`、`/api/cleanKpAccountLoginFailed` 不讀標頭，只取連線位址。

**查詢使用者之欄位名限 `id`／`account`／`email`／`name`（行為變更）**：`/api/getSsoUserInfor`（`key` 參數）與後台 `getUserInfor`（第 3 個參數）原由呼叫端任意指定欄位名並直接作為資料庫查詢欄位，誤用 `key=userId`（建立者欄）不報錯而查到建立者，亦可對憑證欄（如 `tokenVerify`）探測值是否存在。本版起欄位名須為 `id`、`account`、`email`、`name` 其一，其餘（含大小寫不同者）回 `invalidUserQueryKey`（不回顯欄位名與查詢值，權限檢查仍在先：無權限者先得 `tokenExpired`）；欄位名或查詢值為空字串、重複參數（陣列）等格式不符者，仍由既有的入口檢查先回 `tokenExpired`。HTTP `key=token`（以權杖查使用者）不受影響；後台 `getUserInfor` 傳 `key='token'` 亦屬白名單外而被拒（原即無此用法，以權杖查請走 HTTP `key=token` 或 `getUserByToken`）。被拒之查詢仍寫一筆稽核紀錄（`api/getSsoUserInfor`／`kpfun-getUserInfor`，查詢值已遮罩；使用端可自填之欄位名與識別欄查詢值寫入 log 前置換控制字元，超過 256 字元者截斷並附 `...(len=原長)`）。對外查詢 helper（`getUserByToken`、`getUserByUserId`、`getUsersByToken`）之網址範本檢查改為完整參數比對：`key=tokenVerify`、`xkey=token`、`token={sysToken}x` 等僅子字串相符者不再通過（回 `noTokenKeyValueInUrl`／`noTokenKeyUserIdInUrl`／`noTokenInUrl`）；`token={sysToken}`、`key=token`（或 `key=id`）、`value={token}`（或 `value={userId}`）須各為網址查詢字串中恰出現一次的完整參數（以 `?`、`&` 定界；出現在路徑、片段、參數值內或重複者不算，如 `key=token&key=id`、`#key=token`、`key=token+`），順序與其他參數不限。

### Upgrading from 1.1.10 and earlier

**未登入請求可使後端結束（修正）**：來源 IP（`X-Forwarded-For` 標頭第一段）、權杖參數與登入帳號原以一般物件為鍵記錄調用／失敗次數；值為 `constructor`、`__proto__`、`toString` 等原型鍵名時，記錄函數拋出 `TypeError`（`verifyConn` 與 HTTP 路由內未被接住之 async 呼叫），在 Node 預設設定下使後端行程結束（`X-Forwarded-For: constructor` 或 `/api/checkToken?token=constructor` 單一請求即可）；帳號為該類名稱之既存使用者，登入失敗亦不計次、不會被封鎖。本版起以無原型容器記錄，這些字串與其他字串同為一般鍵。

**統計頁之 IP／使用者鍵為 `length` 時失真（修正）**：統計 log 以 IP（標頭可植入）或 userId 為鍵累計，鍵為 `length` 時，後台統計（`getStaIp`、`getStaToken`）與統計頁原以陣列樣方式走訪，真實鍵被略過（該小時桶之全部 IP／使用者計數與總數消失），且每個時間桶多出數字假鍵；原型鍵名之計數另累加成字串，鍵為 `count` 者蓋掉該桶總數。本版起一律依自有鍵處理：`count` 為該桶總筆數（保留字，IP／userId 恰為 `count` 者、以及權杖統計中使用者名稱恰為 `count` 者，其筆數已含於總數、不另列），其餘字串（含 `length`）皆為一般鍵。

**統計頁逐 IP 圖表與時間分組恆為 0（修正）**：前端以 `data.<IP>` 字串取值，含 `.` 之 IPv4 被當作路徑，選擇「逐一顯示」IP 或 4／8 小時、1 日分組時數值恆為 0（使用者／IP 用量表不經路徑取值，遇 `length` 鍵之缺陷同上一點）。本版起不再把名稱或 IP 當路徑。

**後台清單儲存之主鍵／帳號為原型鍵名（修正）**：主鍵或帳號為 `constructor`、`__proto__`、`toString` 等時，原誤判為重複（`invalidRows`／`accountDuplicate`）；新增之使用者其明文密碼被清為空。本版起照常驗證與儲存；後台使用者清單頁之前端預檢（帳號／email 重複、空值）原亦以一般物件判重，帳號為 `constructor` 等時誤判重複而擋下整份清單儲存，一併修正。`checkTokenAndUpdateUsersList`、`checkTokenAndUpdateTokensList` 之 `rows` 非陣列時回 `invalidRows`（資料通道入口原已以陣列檢查拒絕；原權杖清單遇非陣列於內部拋 `TypeError`）。

**來源 IP 之信任邊界（2026-10-20 更正）**：本條原載「後續版本擬提供 `trustProxy` 設定與 IP 格式驗證」。IP 格式驗證已於上一節（Upgrading from 1.1.11 and earlier）實作；`trustProxy` 經使用者裁示不提供——偽造防護屬防火牆／反向代理之責，本套件維持信任 `X-Forwarded-For` 最左段。

### Upgrading from 1.1.8 and earlier

**寫入前驗證（行為變更）**：後台清單儲存（`updateUsersList` / `updateTokensList` / `updateIpsList`，含以具寫入權限之 app token 呼叫者）與自助註冊（`createUser`）改於任何寫入之前驗證下列輸入；拒絕時資料庫無任何變更（同批之刪除不會先落地、不撤銷令牌、不清快取）：

| 輸入 | 新回應 key | 原本行為 |
|---|---|---|
| 欄位值（含主鍵；明文密碼除外）含會被 XSS 清除改寫之 HTML 標記（如 `<` 後接英文字母、白名單外之屬性；白名單標籤與不構成標記之 `<` 如 `a < b` 照常） | `htmlMarkupNotAllowed` | 一般欄位存成 `&lt;` 之形式（帳號因此無法以所輸入之值登入、唯一性可被繞過）；主鍵則於寫入中段被拒，回 `saveWriteFail` 而同批刪除已落地 |
| rows 非陣列；主鍵非字串、本批重複，或 UTF-8 超過 1978 位元組（LMDB 鍵長上限） | `invalidRows` | 重複主鍵後列覆蓋前列；超長主鍵於寫入中段失敗（同上部分寫入） |
| 使用者清單之 email 為空 / 本批重複 | `userEmailEmpty` / `userEmailDuplicate` | 含 email 值之英文字串 |

- 既有資料不回溯：已存成 `&lt;` 形式之值維持原樣。
- 依賴：`w-serv-orm ^1.1.11`、`w-serv-hapi ^1.1.6`、`w-data-collector ^1.0.46`、`w-syslog ^1.0.33`、`w-orm-lmdb ^1.0.39`、`wsemi ^1.9.16`；w-serv-orm 自身之錯誤訊息改為英文（只寫入 srLog，不回前端）。

**停用 `useCheckUser` / `getUserById` / `useExcludeWhenNotAdmin`（行為變更）**：此三鍵原透傳給 w-serv-orm 之使用者檢查；w-serv-orm 1.1.9 起已移除此三鍵（1.1.10 起給予 `undefined`、`null`、`false` 以外之值即於建構時拋錯）。本套件不再轉交，寫入皆於各功能內以權杖授權（使用者須為系統管理者、app token 須具對應寫入權限），自助註冊為公開流程。舊設定若仍給予（如 `useCheckUser: true`），後端照常啟動並於啟動時記警告（console 與 srLog 之 `boot` 事件，只列出給予之鍵）；`null`、`false` 視同未給、不警告；請自 settings / optExt 移除。停用前之行為：開啟 `useCheckUser` 時自助註冊必回 `userRegistrationFailed`、金鑰與 IP 清單之儲存必回 `saveWriteFail`（未給 `getUserById` 時使用者清單亦然；有給時以 app token 儲存使用者清單仍然失敗），`useExcludeWhenNotAdmin` 則從未作用。

**`serverPort` 未給或無效時監聽 11007（修正）**：原後端把未正規化之 `serverPort` 交給 w-serv-hapi，settings 未給或給非正整數時實際監聽 8080，與文件所載之預設 11007、註冊驗證信連結之回退網址 `http://localhost:11007` 不一致；本版起一律監聽正規化後之值。

**背景計時器之錯誤不再中斷後端（修正）**：w-serv-hapi 1.1.6 起不再於行程層攔截未處理之錯誤（本套件亦不註冊，全域錯誤政策由部署方決定）。本版起帳號登入失敗紀錄剪枝、權杖與 IP 之調用次數封鎖、新 IP 偵測等計時器之內部錯誤一律記入 srLog（`event: 'timer-error'`）並於下一輪照常執行，不會使後端行程結束；原新 IP 偵測於讀取 IP 清單失敗後即永久停止偵測。

**統計之 log 掃描 worker 改於首次統計時定位（修正）**：原於模組載入時以模組所在位置組出 worker 檔之路徑，經打包（本套件之 `dist`，即 `main` 所指之 `dist/w-web-sso.umd.js`，或被下游專案再打包）後載入即拋 `ReferenceError: Cannot access '…' before initialization`，且打包後之位置下沒有 worker 檔。本版起於第一次統計時依序由本套件根目錄、bundle 所在位置之 `node_modules`、工作目錄之 `node_modules` 定位 `server/staLogs/staLogsCore.shellWorker.mjs` 並快取；找不到時該次統計回 `getStaDataFailed`（srLog 記錄已試之位置），不影響其他功能。安裝時須保留套件之 `server/` 資料夾（預設即保留）。bundle 內之 w-syslog 原亦有同型問題，已隨其 1.0.33 修正，本版之 `dist` 可正常載入。

**log（依賴 w-syslog 1.0.33，行為變更）**：`logFd` 之資料夾不可建立（例如上層為檔案）時啟動即拋錯（早於建立資料庫）；寫檔失敗與 log 背景執行緒之錯誤不再使後端行程結束（改輸出至 stderr）；`logFd` 為連結（junction／symlink）時亦依 `logNumKeep`（未給採 w-syslog 預設）刪除最舊之 log 檔，原本不刪；log 資料夾於執行中被刪除時，切檔時自動重建。

**回傳物件**：`WWebSso(...)` 回傳 w-serv-hapi 之伺服器事件物件（可監聽 `error`）；w-serv-hapi 1.1.6 起另有 `ready()`、`stop()`，其中 `stop()` 只停止 HTTP 與通訊層，不停止本套件之背景計時器與資料庫連線，呼叫後行程仍持續（完整停止尚未提供）。

**金鑰清單經 API 新增之列保留擁有者（修正）**：直打 `updateTokensList` 新增列（鑄造金鑰；後台介面無新增列）時，擁有者（`userId`）原被改寫為空字串而使該金鑰不可用；本版起依送入值寫入。

### Upgrading from 1.1.4 and earlier

**修正說明**：1.1.4（含）以前，對外查詢 helper 失敗時會把已代入權杖之完整網址放進 reject 值與 console；消費端若把錯誤原樣回應，送出無效權杖即可取得該系統向 SSO 介接用之 app token。本版起 helper 之 reject 值與 console 皆不含權杖（下述），且 app token 改為依權限授權、預設只能查使用者（見下方「應用系統金鑰權限」）。

**應用系統金鑰（app token，`isApp='y'`）改為依權限授權（破壞性變更）**：原本 app token 通過全部需系統管理者之功能（視同系統管理者），本版起依 tokens 表新增之 `perms` 欄（權限字串陣列，多元素即多權限聯集）授權，**預設只提供查使用者**：

| 權限字串 | 名稱 | 可呼叫之功能 |
|---|---|---|
| `readUsers` | 讀使用者（基本權限，恆具備） | HTTP `/api/getSsoUserInfor`、`/api/getSsoUsersList`；後台 `getUserInfor`、`getUsersList` |
| `writeUsers` | 寫使用者 | 後台 `updateUsersList`、`adminResetUserPassword` |
| `readTokens` | 讀金鑰 | 後台 `getTokensList` |
| `writeTokens` | 寫金鑰 | 後台 `updateTokensList` |
| `readIps` | 讀IP | 後台 `getIpsList` |
| `writeIps` | 寫IP | 後台 `updateIpsList` |
| `readStats` | 讀統計 | 後台 `getStaUserSummary`、`getStaTokenSummary`、`getStaIpSummary`、`getStaUserAccountLogin`、`getStaToken`、`getStaIp` |

- 升級前既有之 app token 無 `perms` 欄，升級後只具 `readUsers`。本套件之對外查詢 helper 只用 `readUsers`，不受影響；介接系統若呼叫其他後台功能，請系統管理者於後台「金鑰清單」之「應用系統權限」欄勾選授予。
- `writeUsers`、`readTokens`、`writeTokens` 可讓持有者取得系統管理者層級之能力（讀取系統管理者之 session 金鑰、改寫金鑰或使用者後接管帳號），後台以「等同系統管理者權限」標註，請僅授予確有需要之系統。
- 缺權限時對外回 `tokenExpired`（與非系統管理者相同），SSO 之 srLog 記 `appTokenPermDenied`（含所需權限）供排錯。
- 以 API 寫入 `perms` 時須為權限字串陣列（未設定視同空陣列），含未登錄之字串則整批 reject `tokenPermsInvalid`。
- 使用者 token 不受 `perms` 影響，仍依使用者之 `isAdmin` 判斷；app token 之速率豁免（不受 token 調用次數封鎖）不變。

**對外查詢 helper（`src/getUserByToken.mjs` / `getUserByUserId.mjs` / `getUsersByToken.mjs`）之 reject 值改為固定 key（破壞性變更）**：reject 值不再含網址與權杖，詞彙與 w-web-perm 之 helper 一致；各 key 之 eng / cht 文字見 `server/procLang.mjs`。

| 舊 reject 字串 | 新 key |
|---|---|
| `invalid url` / `invalid tokenSelf` / `invalid tokenTar` / `invalid userIdTar` | `invalidUrl` / `invalidTokenSelf` / `invalidTokenTar` / `invalidUserIdTar` |
| `no 'token={sysToken}', 'key=token', 'value={token}' in url` | `noTokenKeyValueInUrl` |
| `no 'token={sysToken}', 'key=id', 'value={userId}' in url` | `noTokenKeyUserIdInUrl` |
| `no 'token={sysToken}' in url` | `noTokenInUrl` |
| `can not get user by url[...]` / `can not get users by url[...]` | `cannotGetUserByUrl` / `cannotGetUsersByUrl` |
| `can not get user data by url[...]` / `can not get users data by url[...]` | `cannotGetUserDataByUrl` / `cannotGetUsersDataByUrl` |
| `no user data by url[...]` / `no users data by url[...]` | `noUserDataByUrl` / `noUsersDataByUrl` |
| `no user data after funConvertUser`（含 `funConvertUser` 拋錯或 reject） | `noUserDataAfterConvert` |

- 呼叫端請以 key 判斷，並映射為自家語系之錯誤 key 後再回前端；helper 之 reject 值不得原樣回前端。
- `tokenSelf` 為 app token 時，helper 只可在伺服端呼叫（放進瀏覽器即等於公開 app token）。
- 代入值改經 `encodeURIComponent`（對 UUID、英數與 `-_.~` 不變），`getUsersByToken` 之清單須為非空陣列。
- 失敗時之 console 由多行改為一行 `[w-web-sso] <helper> <key> {...}`，不含任何權杖字元。

**`/api/getSsoUsersList`（及 `getUsersByToken`）不再輸出 `tokenVerify`**（憑證欄；`password` 原即不輸出）。後台使用者清單不受影響。

**log**：權杖遮罩對 16 字元以下之權杖露出更少字元（36 字元 session token 格式不變），陣列與非字串一律遮罩；資料通道之 `referer` 只記 origin + pathname；`getSsoUserInfor` 以非識別欄（id / account / email / name 以外）查詢時之查詢值遮罩（欄位名限白名單後，此類查詢被拒，稽核紀錄之查詢值仍遮罩）。

### Upgrading from 1.0.3x / 1.0.5x

**Settings (啟動契約)**: 舊版 settings 原封不動即可啟動——新增之設定鍵皆有內建預設：

- `allowUserRegistration` 預設 `false`（自助註冊為 opt-in 新功能，明確設 `true` 才啟用；正式機須給 `verifyBaseUrl` 使驗證信連結可自外部連通）。`siteUrl` 為選填（目前保留供未來使用，尚無功能讀取，不強制提供）。
- `passwordPolicy` 未給採程式內建預設密碼政策（同套件自帶 settings.json 之預設組）；有給則以內建預設為底淺層 merge——可只給欲調整之欄位（如 `{ minLength: 10 }`），未給欄位沿用內建（黑名單等隨套件更新），merge 後逐欄驗證（給了就必須給對）。
- 信件文字鍵**全數繼續生效**（各欄位逐語系物件，語意同舊版）：`chpwEmTitle` / `chpwEmContent`（變更密碼通知信，`{sender}`/`{name}` 置換符）、`regVerifyEmTitle` / `regVerifyEmContent`（註冊驗證信，`{sender}`/`{name}`/`{verifyUrl}` 置換符）；另新增 `resetPwEmTitle` / `resetPwEmContent`（重設密碼通知信，`{sender}`/`{name}`/`{account}`/`{newPassword}` 置換符）與 `verifyEmailResultContent`（驗證結果頁，`{title}`/`{message}` 置換符）；2026-09-15 起結果頁之三則訊息 `userRegistrationVerifySuccess` / `verifyEmailAlreadyVerified` / `verifyEmailInvalidToken` 亦可以同名 settings 鍵逐語系覆寫（代入 `{message}`；部署方須點名自家系統時於此覆寫，不改套件內建）；2026-10-11 起另含驗證時寫入資料庫失敗之 `verifyEmailFailed`（連結仍有效，可再點一次）。各值可直接給文字，**亦可給檔案路徑**（絕對或基於啟動路徑之相對，檔案存在即讀檔作為內容，不存在則原樣視為文字）。既有客製不需任何搬移；未給時採內建語系文字（結果頁採內建模板，另可用 `pathTemplate` 指定自訂結果頁模板資料夾）。套件自帶 `settings.json` 已含全部鍵與預設文字可直接參考。
- settings 內 `salt` 為伺服器端 pepper（範例值 `'{salt}'`，正式部署請自行改為高熵字串；亦可以環境變數 `SALT` 覆寫）；套件不檢查其內容。

**API (授權收緊, 1.0.5x 起)**: `/api/getSsoUserInfor` 與 `/api/getSsoUsersList` 由「任何有效 token」收緊為須 **admin token 或 app token（`isApp='y'`；1.1.4 之後之版本改為具 `readUsers` 之 app token，此為其基本權限）**。以 app token 做系統介接者不受影響；若既有整合以一般使用者 token 呼叫這兩支，請改用 app token。錯誤訊息字串已改為 i18n key（呼叫端請以 `state==='success'` 判斷成敗，勿比對錯誤字串）。

**Database (資料契約, 1.0.5x 起之破壞性變更)**: 密碼雜湊改為 `scrypt:{saltHex}:{hashHex}` 自描述格式且**不相容舊格式**，並新增 `timeVerified` 必填欄位（為空視為未完成信箱驗證、拒絕登入）。舊 DB 之使用者（含 admin）升級後將全數無法登入——請重建 DB 並重匯入使用者資料（以新版 `hashPassword` 產生密碼並補 `timeVerified`），或自行撰寫一次性遷移（重設密碼＋補 `timeVerified`＋可標 `isForceChangePw='y'` 要求使用者改密）。

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-web-sso/WWebSso.html).
