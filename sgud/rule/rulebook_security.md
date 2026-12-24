# 規則帳本(分冊: 憑證 / 權限 / 來源 IP / 查詢欄位規則)

本檔為規則帳本之分冊(2026-10-22 自 `sgud/rule/rulebook.md` 依類型拆出, 節號與標題不變、內容只搬不刪); 總索引見 `rulebook.md`.

### R-SEC-01: 權杖(憑證)不得進入任何輸出——回應、reject 值、srLog、console(2026-09-24, ADR-068)

> 🔁 2026-10-31 補記(ADR-101 / R-LOG-01): 本規則中關於 **console** 之處置已取代——console 一律不輸出值(只給型別 / 鍵名 / 固定詞彙 / 錯誤摘要; helper 診斷行不再印網址範本之 origin + pathname; `maskKv` 不再用於 console); 對回應、reject 值之規則(K 契約)不變. 下文保留為歷史脈絡.
>
> 🔁 2026-12-15 補記(ADR-111 / R-LOG-03): **srLog 側之處置**改由 R-LOG-03 規範——自寫之權杖、網址、文字遮罩函數退場, 一律用 wsemi 共用函數(`maskDiagToken`、`maskDiagHttpUrl`、`maskDiagText`); 規則 2 與站點全集已改寫為現行寫法, 錯誤原文不再寫入 log.

- **規則**:
  1. 對外 helper(`src/getUserByToken|getUserByUserId|getUsersByToken.mjs`, 核心 `src/fetchSsoMsg.mjs`):
     - reject 只能是固定 key;
     - console 只能經 `fetchSsoMsg` 之 `logFail` 印一行(範本之 origin + pathname、錯誤 name / code / status、key 形狀之 SSO msg);
     - 代入一律 split / join + `encodeURIComponent`.
  2. 後端寫 srLog / console 時:
     - 權杖類值一律經 wsemi `maskDiagToken`;
     - 網址(含 referer)一律經 wsemi `maskDiagHttpUrl`;
     - 以任意欄位查詢之值一律經 `maskKv`(2026-12-15 起 `email` / `name` 只給形狀, R-LOG-03);
     - 不得印整包 headers / query / request / 錯誤物件.
  3. 對外介接輸出之使用者列一律經 `omitUserCredential`; 新增憑證欄時登錄於 procCore 之 `keysUserCredential`.
  4. 新增或更名 helper key 時, 同步以下三處(同步點):
     - `server/procLang.mjs`;
     - README 對照表;
     - 消費端 `server/wrapInjected.mjs` 之白名單(w-web-perm / w-web-api / w-web-task).
- **理由**: 見 ADR-068(helper 之 reject 原含已代入權杖之網址; referer / 陣列 / 憑證欄查詢值三通道把權杖寫入 srLog).
- **盤點指令**(以規則為軸, 不以單一站點為軸; 2026-09-24 kpfun `getUserInfor` 之 valueLog 即因只看 HTTP 路由而一度漏改):
  - Grep `Promise\.reject\(` 於上列 helper 與核心 → 每筆參數為字面 key 或 `keyRequest` / `keyData` / `keyNoData` / `'noUserDataAfterConvert'`.
  - Grep `console\.log` 於同上 → 只有 `src/fetchSsoMsg.mjs` 之 `logFail`.
  - Grep `replaceAll\('\{` 於 `src/` → 0.
  - Grep `srLog\.(info|warn|error)\(\{[^}]*\b(token|value|referer|url|href|query|headers|authorization)\b` 於 `server/` → 每筆該欄之值皆經遮罩函數.
  - Grep `console\.log\([^)]*\b(req|headers|query|url|href|authorization|referer|token|value|valueUser)\b` 於 `server/` → 未註解者不得輸出上述原值.
- **站點全集(2026-09-24)**:
  - helper:
    - `Promise.reject` 16 處, 皆為 key;
    - console 1 處(`logFail`).
  - server:
    - `maskDiagToken` 43 處(2026-12-15; `WWebSso.mjs` 28、`procCore.mjs` 12、`procProtect.mjs` 2、`srLog.mjs` 1〔`maskKv`〕; 2026-09-24 原為自寫 33 處);
    - `maskDiagHttpUrl` 2 處(verifyConn 之 origin 與 referer; 2026-09-24 原為 referer 1 處);
    - `maskKv` 4 處(2026-12-15; `getSsoUserInfor` HTTP 與 kpfun 之 valueLog、`_getGenUserByKV` 之兩處 debug; 2026-09-24 原含 DB 錯誤 console 1 處, 2026-10-31 起 console 不用);
    - `procProtect` 取不到 IP 時只印標頭名稱;
    - `omitUserCredential` 1 處(`/api/getSsoUsersList`; 後台 kpfun `getUsersList` 刻意不套用, 見 ADR-068).

### R-LOG-01: console 診斷不輸出資料值——只印鍵名、型別、固定詞彙與錯誤摘要(2026-10-31, ADR-101; 取代 R-SEC-01 規則 1、2 中 console 之處置與 R-QKEY-01 規則 4 之 console 部分)

- **依據**: 跨套件規格 〈診斷輸出與遮罩〉 D2「預設不輸出資料值」(使用者 2026-10-29 裁示)、`輸入參數之檢測機制.md` §6 V20「訊息與 throw / reject 前之 console 皆不含輸入值」; 主控 2026-10-31 裁定(第 191 項): console 診斷只印**鍵名、型別或固定詞彙**, 不印使用者物件、請求本體、傳入參數值、資料表與後端之回傳值; 四套件(sso / perm / api / task)寫法一致.
- **規則**(適用 `server/` 與 `srv.mjs` 之全部 console 呼叫, 及引用方後端執行之 `src/` 模組):
  1. console 之引數只能是五類: ①固定詞彙(程式內字面字串); ②鍵名——欄位名經 `logKey(key, 名單)`(`server/srLog.mjs`), 名單為本套件資料表欄位名單(users 查詢鍵 `keysUserQuery`、`ds.tokens.keys`、`ds.ips.keys`), 名單外或非字串只給形狀摘要(`getDiagShape`); ③形狀摘要——值經 wsemi `getDiagShape(v)`(`'(string)'`、`'(array, length=N)'`、`'(keys: a,b)'` 等, 只給型別、筆數或鍵名, 不印值), 不論長短、是否識別欄、是否曾遮罩(〔🔁 2026-11-23 第 603 項, ADR-109: 原自寫之 `logType` 〔`(typeof x)`〕已刪, 一律 wsemi; 本套件不得另寫等價實作, 由 CNL-H02 守護〕); ④錯誤摘要——`diag.brief(err)`(`procCore`、`WWebSso`)或 wsemi `getDiagBriefErr(err)`(`procProtect`、`srv.mjs`), 即 `{ errType, errCode }`, **不自寫**; ⑤程式自產之值(伺服器時鐘、計數、由已驗證之正整數埠推導之預設網址).
  2. 其餘值一律不印: 使用者物件與其欄位(含識別欄 id / account / email / name)、請求本體與查詢值、來源 IP、權杖列欄位(`timeEnd` 等)、建構參數與設定值(含路徑)、語系值與語系字典、後端 / 驅動 / SMTP 錯誤原文(**遮罩只遮憑證, 不遮主鍵、信箱、列內容**, 故經 `diag.err` 之錯誤仍不得印)、框架 `error` 事件之內容.
  3. 啟動期 `logBoot`(console 與 srLog 雙寫)之訊息, 插值只能是: settings 鍵名(`label`)、被忽略之設定鍵名清單、程式自算之計數與預設網址、`diag.brief` 摘要(`SITE-CNL-005` 鎖定全集).
  4. 新增 console 呼叫時, 引數須屬上列五類; 輸出原始變數(`err`、`user`、`row`、`payload`、`body`、`res`、`input`)者 `SITE-CNL-001 / 003` 失敗. 確有需要直接輸出之程式自產值, 於 `unit-consoleNoLeak` 之 `DYN_ARGS` 登錄並附判定理由.
- **不在本規則內**(派工限定 console, 未改; 待主控裁示): srLog 欄位(`err` 記 procOrm 之 reject 訊息含失敗筆主鍵約 21 處; `srLog.debug` 之 `valueUser` 識別欄照記; `srLog.info` 之 `account`、`userId`、`key` / `value`、verifyConn 之 `ip`)、reject / throw 訊息帶值之處(`invalid timeBlocked[...]`、`srEmail` 之 `invalid toEmails[...]` 等)、瀏覽器端 console(54 處, 其中 47 處輸出列物件、後端回傳值、錯誤值或 URL 參數值; 〔🔁 2026-11-23 tws1 已處置: 逐站重新盤點為 48 處印值, 全數改摘要, 見 R-LOG-02 / ADR-107〕).
- **理由**: 見 ADR-101. 原 ADR-068 M 契約以 `maskKv` 遮罩 console 之查詢值(識別欄照記, 其餘露首尾字元), ADR-098 / 099 將 `console.log(errTemp)` 列為範圍外觀察; D2 要求預設不輸出資料值, 且錯誤原文可夾帶主鍵(`refreshToken` 寫入失敗之 reject 訊息含 `id[...]`)、收件者(SMTP 錯誤)、列內容.
- **盤點指令**(可重跑; 以規則為軸):
  - Grep `console\.(log|warn|error|info|debug)\(` 於 `server/`、`srv.mjs`、`g_initialData.mjs`、`g_initialTestData.mjs` 並去註解(測試內以 `SITE-CNL` 之 `consoleCalls` 求得) → 63 + 1 + 4 站(`procCore` 48、`procProtect` 5、`WWebSso` 10、`srv.mjs` 1、`g_initialData` 2、`g_initialTestData` 2; `SITE-CNL-002` 鎖定); 每站之每個引數屬上列五類(`SITE-CNL-001`).
  - Grep `console\.(log|warn|error|info|debug)\([^)]*\b(err|errTemp|errMasked|user|row|payload|body|res|input)\)` 於 `server/` → 0(`SITE-CNL-003`; `SITE-DG-008` 鎖定零處).
  - `src/` 去除僅瀏覽器執行之 `baselineOf.mjs`、`plugins/mUI.mjs` 後恰一站: `fetchSsoMsg.mjs` 之 `logFail`, 其明細不含 `url`(`SITE-CNL-004`).
- **站點全集與判定(2026-10-31; 修前活碼 125 站, 逐站表見該輪〔20261031 sso〕修正報告)**:

  | 範圍 | 站數 | 輸出資料值而已改 | 不輸出資料值(不改) | 不改而列待裁示 |
  |---|---|---|---|---|
  | `server/procCore.mjs` | 48 | 27(查詢值 / IP / `timeEnd` / `minExpired` / 語系值 → `getDiagShape`〔原 `logType`, ADR-109〕; 欄位名 → `logKey`; 錯誤 → `diag.brief`) | 21(固定詞彙 20、伺服器時鐘 1) | — |
  | `server/procProtect.mjs` | 5 | 3(封鎖三處之下層錯誤 → `getDiagBriefErr`) | 2(標頭名稱、固定詞彙) | — |
  | `server/WWebSso.mjs` | 10 | 6(`WOrm` / `db` → `getDiagShape`〔原 `logType`〕; 初始化失敗、入口檔錯誤 → `diag.brief`; 封鎖分支 → `block ip`; `logBoot` 3 個呼叫點不含值) | 4(`typeof url`、入口檔路徑、固定詞彙 2) | — |
  | `srv.mjs` | 1 | 1(error 事件 → `getDiagBriefErr`) | — | — |
  | `src/fetchSsoMsg.mjs`(helper, 引用方後端) | 1 | 1(診斷明細移除 `url`) | — | — |
  | `src/**/*.vue`、`src/main.js`、`src/plugins/mUI.mjs`、`src/baselineOf.mjs`(瀏覽器端) | 54 | — | 7(固定詞彙、內部值) | 47(錯誤值、列物件、URL 參數) |
  | `g_initialData.mjs`、`g_initialTestData.mjs`(離線種子腳本) | 4 | 2(`catch` 之例外物件 → `getDiagBriefErr`; 與 w-web-task 同處置) | 2(`finish.`) | — |
  | `g.mjs`(時間字串試算之草稿腳本) | 2 | — | 2(只印試算用之時間值) | — |

- **對應測試**: `test/unit-consoleNoLeak.test.mjs`(CNL-C01~C09 `procCore`、CNL-P01~P04 `procProtect`、CNL-W01~W02 `WWebSso` 建構期、CNL-F01 helper、CNL-H01 輔助函數、SITE-CNL-001~005 站點全集)、`test/api-consoleNoLeak.test.mjs`(CNL-A01~A05, 獨立後端 `test/tools/srvConsoleLeak.mjs` 埠 11309); 既有測試之調整: `unit-queryKey` QK-008、`unit-diaglog` DGX-04 與 SITE-DG-008. 識別值 `ZZ-secret-9317`(置於使用者物件、請求本體、建構參數)與後端錯誤標記 `ZZ-errtext-4408`(置於資料表 / 寄信之 reject); 斷言 console 五個方法之輸出皆不含.
- **既知限制**: 第三方套件自身之 console(如 `w-serv-hapi` 於無 `error` 監聽者時 `console.error('[w-serv-hapi]', maskDiagErr(err))`、啟動時之 `Server running at`)不在本套件之站點內; `checkTokenByObj`(含一處 console 站點)全庫無呼叫者, 行為不可達, 僅由 `SITE-CNL` 鎖定其引數形態.

### R-LOG-02: 前端瀏覽器 console 不輸出資料值——只印固定字面值、`typeof`、wsemi `getDiagShape`(鍵名／筆數／型別)與 `getDiagBriefErr`(錯誤類別物件)(2026-11-23 tws1, 排程第 206 項, ADR-107; 補 R-LOG-01 範圍外之瀏覽器端; 同日 tws2 第 603 項 ADR-109 起摘要函數改用 wsemi, 本地模組刪除)

- **依據**: 規格〈診斷輸出與遮罩〉D2「預設不輸出資料值」、〈輸入參數之檢測機制〉V20; 承 R-LOG-01 之「不在本規則內: 瀏覽器端 console(54 處)」, 本輪補.
- **規則**(適用 `src/` 下全部可執行之 console 呼叫: `.vue` 之 `<script>`、`main.js`、`.mjs`; **不含**引用方後端執行之 `src/fetchSsoMsg.mjs`, 其由 R-LOG-01 與 SITE-CNL-004 涵蓋):
  1. console 之引數只能是四類: ①固定字面值(無插值之字串或樣板字串); ②`typeof 識別字`; ③`getDiagShape(v)`(wsemi)——物件只列鍵名(至多 20 個、單鍵至多 32 字, 控制字元與格式字元換 `?`)、陣列只列筆數、字串只標 `(string)`、其他標 `(型別)`; ④`getDiagBriefErr(err)`(wsemi)——**物件** `{ errType, errCode? }`(錯誤類別與白名單內之機器代碼, 不印訊息文字; 字串錯誤〔含伺服端回傳之語系鍵〕為 `{ errType: 'string' }`), **直接作為 console 引數, 不內插於樣板字串**(內插物件得 `[object Object]`; CNVF-006 守護). 樣板字串之插值只能是②③(④之物件不內插).
  2. 不印: 選取列(`vo.itemsCheck`)與整列資料(`row`)、後端回應物件(`res`)、錯誤本體、網址參數(`view`)、`$alert` 之訊息文字與選項、圖示名、授權字串.
  3. **單一實作**(規格 D1; 2026-11-23 第 603 項, ADR-109 起): 前端與伺服端之形狀摘要與錯誤摘要一律 wsemi `getDiagShape`／`getDiagBriefErr`(伺服端另有 `diag.brief` 實例方法, 即 wsemi `getDiagBriefErr` 帶本套件之代碼集合); **本套件不得有本地摘要函數**(`describeShape`／`describeErr`／`safeCtl`／`logType` 之定義、匯出、匯入或殘留名稱皆禁止; `src/describeShape.mjs` 已刪, 不得復活; CNVF-003、CNL-H02 守護); 依賴閉包不含 Node 內建模組(瀏覽器可載入, 由 CNVF-003 守護). 伺服端 `logKey`(名單內才照印)為本套件之判定, wsemi 無等價函數, 保留於 `server/srLog.mjs`, 名單外 fallback 為 `getDiagShape`.
  4. 新增前端 console 呼叫時: 引數須屬上列四類, 並更新 `unit-consoleNoValuesFront` 之 `SITES` 站點數、`CALLS` 呼叫數(前端現共 `getDiagShape` 12、`getDiagBriefErr` 37)與本條; 使用 `console` 之別名、解構、括號存取、傳遞(`.catch(console.log)`)、`console.table` 等其他方法者 CNVF-002b 失敗.
- **站點全集(2026-11-23)**: 55 站(`src/**` 去註解): `fetchSsoMsg.mjs` 1(範圍外, SITE-CNL-004); 前端 54 站——**48 站印出值而已改**(13 檔; 逐站修前／修後逐字見 `spec/evidence/tws1-20261123/206-inventory.tsv`)、6 站固定詞彙不動(`Layout.vue:696`、`LayoutContentIps.vue:708`、`LayoutContentTokens.vue:1136`、`LayoutContentUsers.vue:1463`、`PageLogin.vue:804`、`PageUser.vue:563`). 各檔站點數: `App.vue` 2、`baselineOf.mjs` 1、`AppTokenAddDialog.vue` 3、`Layout.vue` 3、`LayoutContentIps.vue` 5、`LayoutContentStaInfor.vue` 8、`LayoutContentTokens.vue` 5、`LayoutContentUserInfor.vue` 1、`LayoutContentUsers.vue` 9、`PageLogin.vue` 6、`PageUser.vue` 6、`main.js` 2、`plugins/mUI.mjs` 3(`unit-consoleNoValuesFront` CNVF-002 鎖定).
- **權杖字串之核實**: `LayoutContentTokens.vue:1120` 原印 `vo.itemsCheck`(金鑰清單選取列, 列物件含 `token` 字串), 該站只在 `size(vo.itemsCheck) === 0` 分支執行, 執行當下為空集合, 不外洩實值; 判準為站點之引數形態, 一併改為形狀摘要(當時 `describeShape`, 第 603 項起 wsemi `getDiagShape`). 同型之 `LayoutContentUsers.vue:1378`(`size !== 1` 分支, 可印多列使用者資料)為實際可外洩之站.
- **盤點指令**: `node spec/evidence/tws1-20261123/inv206.mjs`(輸出每站 `檔:行 / FRONT|SRV / VALUE|ok / 文字`, 修後 `VALUE` 只剩 `fetchSsoMsg.mjs`); `Grep -n "console\." src --glob "*.{vue,js,mjs}"` 去註解.
- **測試**: `test/unit-consoleNoValuesFront.test.mjs`(CNVF-001 站點不變式、002 站點全集、002b 掃描盲點、002c 掃描器自測、003 單一實作與閉包、004 摘要行為、005 範圍外例外; 修前碼鏡像根 CNVF-001 紅〔48 處違規〕)、`test/e2e-consoleNoValues.test.mjs`(E2E-CN-001, 真瀏覽器以登入表單〔先錯誤密碼再正確密碼〕登入後逐頁瀏覽, 收集全部 console 含物件引數展開, 斷言摘要形與不含使用者 email／主鍵、輸入之密碼、登入後之權杖; 純語意, 無標準圖)、`test/tools/srcScan.mjs`(掃描工具).
- **已知限制**: ①`getDiagShape` 對「以資料為鍵名之物件」會印鍵名(現行 54 站皆非此類; 此類資料不得交給本函數); ②字串錯誤只印 `{ errType: 'string' }`(診斷取捨); ③第三方前端函式庫自身之 console 本套件無法關閉; ④`dist/`、`docs/` 為建置產物, 發布時重建(本輪未建).

### R-LOG-03: srLog(server log 檔)之內容——可原文與須遮罩之類別逐鍵判定、遮罩一律用 wsemi 共用函數、錯誤原文不入 log(2026-12-15, 主控 sl207, ADR-111; 取代 R-SEC-01 規則 2 之自寫遮罩函數與 R-QKEY-01 規則 6 之舊寫法; 補 R-LOG-01「不在本規則內」之 srLog 欄位)

- **依據**: 跨套件規格〈診斷輸出與遮罩〉D6(2026-12-15 新增: server log 檔之內容)與 D1(單一實作); wsemi 1.9.114 起之 `maskDiagText`、`maskDiagToken`、`maskDiagHttpUrl`、`maskDiagCtrl`、`getDiagBriefErr`、`getDiagShape`.
- **規則**(適用 `server/` 全部寫入 srLog 之站點: `srLog.<level>(…)`、`procProtect` 之 `logError(…)`、啟動訊息之 `logBoot` 與 `orm-diag` 轉寫; 只及 server log 檔, 前端訊息與 console 另依 R-LOG-01 / R-LOG-02):
  1. **可原文**(請求端自填之字串先經 `logText` 或 `logResKey`: wsemi `maskDiagText` 單行化、限 256 字元〔`LOG_TEXT_OPT`〕): 操作者與目標帳號(`account`)、來源 IP(`ip`、`realIp`; 非法 `X-Forwarded-For` 之預覽經 `maskDiagText(raw, [], { oneline: true, maxLen })`: 單行化、限長並遮憑證樣式)、使用者主鍵(`userId`、`targetUserId`〔經 `logText`〕、`operatorId`; 程式端自資料庫或權杖取得者原樣)、事件名、結果 key(`key`、登入事件 `msg` 之語系 key); `lang` 經 `logKey(lang, kpLangCodes)`(僅本套件支援之語系碼照記, 其餘給形狀).
  2. **只給形狀**: 以 `email`、`name` 查詢之值(`maskKv` 之 `getDiagShape`, 輸出 `(string)`); 其他資料值(email、姓名、電話、欄位內容、重複列之值)只寫欄位名、列號或形狀; 非查詢欄之查詢值: 欄位名含 `mail`、`name`、`pass`、`pwd`、`phone`、`tel`、`mobile`(不分大小寫, `RE_KEY_PII`)者只給形狀, 其餘(憑證類)經 `maskDiagToken`.
  3. **錯誤不寫原文**: 後端與資料庫之錯誤(含計時器、封鎖 IP、統計讀取失敗之 `err`)一律 `getDiagBriefErr(x, LOG_ERR_OPT)`(輸出 `(Error)`、`(Error 23505)`、`(string)`; 代碼集合與巢狀鍵同 w-serv-orm 之資料庫診斷宣告); 站點引數不得含 `getErrorMessage()`、`.message` 與原始錯誤變數(`SG-002`). 結果 key 欄位(`api-error`、`kpfun-error` 之 `key`、登入 `msg`)經 `logResKey`／`logMsgKey`: `logResKey` 對字串以形狀閘 `RE_RES_KEY`(英數字起訖, 其間 `_ . : - [ ]` 與空白, ≤128 字元)判定, 通過者經 `logText` 照記, 其餘字串、`Error` 與其他值只給摘要; `logMsgKey` 只認 `procLang()` 內建字典之 key(部署方自訂者不照記).
  4. **列主鍵不寫**(使用者主鍵除外; 如 `createAppToken` 之 info 只寫 `usage` 與 `operatorId`). **例外(待裁示)**: 應用系統金鑰之操作者身分 `app:<tokens.id>` 於 `userId`、`operatorId` 原文寫入(應用主體之識別, 統計分組依此; 見 ADR-111〈需裁示〉).
  5. **權杖**一律 `maskDiagToken`(陣列逐元素); **網址**經 `maskDiagHttpUrl`(`verifyConn.origin` 只留 origin、`referer` 留 origin 加 path, 兩者再經 `logText` 限長 256); 密碼與完整權杖永不寫.
  6. **單一實作**: 自寫之文字單行化與限長、權杖遮罩、網址遮罩函數與 `src/` 下之網址遮罩檔退場; `srLog.mjs` 不得有穿透包裝、不得轉出 wsemi 函數(站點直接引用 wsemi); 組合輔助(`logText`、`logResKey`、`logMsgKey`、`maskKv`、`logKey`、`LOG_TEXT_OPT`、`LOG_ERR_OPT`)允許——它們把兩個以上 wsemi 函數與本套件之固定選項組成判定, 不是單一函數之改名. `srLog` 不得別名、解構或非呼叫式取用(`SG-004`; 逸出者之後以他名呼叫不被站點掃描).
  7. **格式與統計**: 每筆仍為單行 JSON(pino); 統計(`staLogsCore`)只讀 `event`、`time`、`userId`、`ip` 四欄, 這四欄之寫法不得改變意義; 新舊格式混放之統計須正確(`LOG-D6-07`).
  8. **README** 須載明: log 含帳號與 IP、預設保留(`hr` 365×24 檔、`day` 365 檔; 隨附 `settings.json` 已明填 `logNumKeep: 8760`, 改 `logInterval` 為 `day` 須同步調整)、以 `logNumKeep`／`logInterval` 調整、保存期限屬部署方責任、已知限制(密碼誤打進帳號欄者原樣寫入).
- **盤點指令**(可重跑; 以規則為軸):
  - `node node_modules/mocha/bin/mocha.js test/unit-srLogArgsGuard.test.mjs --no-parallel`: AST 掃描(`test/tools/srLogArgsScan.mjs`, 專案直接相依之 eslint `Linter`)`server/` 全部站點——**89 站**(2026-12-23 起; `WWebSso` 40、`routeWrap` 2、`procCore` 34、`procProtect` 9、`procStaInfor` 3、`staLogsCore` 1; 原 95 站, 九條路由各自之錯誤紀錄收斂至 `routeWrap`; `SG-002` 釘住站點數), 引數不含 `getErrorMessage()`、`.message`、識別字 `email`／`name`／`password`／`token`、原始錯誤變數; 呼叫分**摘要類**(`getDiagBriefErr`、`getDiagShape`、`logKey`、`logMsgKey`、`logResKey`、`maskDiagToken`、`maskKv`: 輸出已為摘要, 引數不檢)與**處置類**(`logText`、`maskDiagText`、`maskDiagCtrl`、`maskDiagHttpUrl`: 輸出仍含原文, 引數仍檢; 兩份名單由 `SG-001` 釘住); **具名例外 1 項**: `staLogsCore` 之 `name: f.name`(本機 log 檔名, 非請求來源). `SG-003` 對真實錨點植入違規須各多回報一項; `SG-004` 掃別名與非呼叫式取用(`isfun(srLog.warn)` 之型別檢查不算); `SG-005` 逐站點之鍵清單(詞彙表、禁用鍵、敏感事件之精確鍵集、展開與變數引數站點數依檔釘住, 植入違規轉紅).
  - 退場名稱歸零: Grep `\b(safeText|maskToken|capText|maskUrl|LOG_TEXT_MAX)\b` 於 `server/`、`src/`、`test/`、`toolg/`、根目錄 `*.mjs` → 0; `src/maskUrl.mjs` 不存在(`MASK-007`). 歷史說明性文件(`spec/設計要點與取捨.md` 舊 ADR 原文、`sgud/exp/`、`spec/evidence/`)內之舊名不計.
  - 共用函數之站點數(2026-12-15; Grep `name\(` 於 `server/`): `maskDiagToken(` 43(`WWebSso` 28、`procCore` 12、`procProtect` 2、`srLog` 1); `maskDiagHttpUrl(` 2(`verifyConn`); `maskKv(` 4(`WWebSso` 兩入口之 `valueLog`、`procCore._getGenUserByKV` 兩處 debug).
  - 逐站逐鍵判定表: 以 AST 抽出站點(`parse` 見 `test/tools/srLogArgsScan.mjs`)後逐鍵歸類(本輪 102 列 = 95 站 + 7 啟動訊息之 `logBoot` 呼叫; 另 `logBoot` 之 wrapper 與 `orm-diag` 轉寫各 1), 本輪之表見主控報告; 新增站點時先歸類再寫入, 並更新 `SG-002` 之站點數.
- **對應測試**: `test/unit-maskLog.test.mjs`(MASK-001～007: 匯出面、`logText`／`logResKey`〔形狀閘, 含不以空白結尾〕／`logMsgKey`／`maskKv`〔含 PII 欄位名〕之接線與輸出、`LOG_ERR_OPT` 與 w-serv-orm 宣告一致、網址遮罩檔已刪; 不重測 wsemi 之各種輸入)、`test/unit-srLogArgsGuard.test.mjs`(SG-001～005)、`test/api-consoleNoLeak.test.mjs`(LOG-D6-01～07: 真後端寫出之 log 檔逐筆斷言——帳號含換行與雙向字元、過長帳號、email／name 查詢、資料庫錯誤原文〔登入、登出之後端原文與字串 reject 六情境之精確筆數〕、重複 token 參數、來源 IP 原文與單行 JSON、新舊格式混放之統計)、`test/unit-queryKey.test.mjs`(QK-007〔含重複 email 與缺 email 之形狀〕、QK-009、SITE-QK-003)、`test/unit-ormWriteFail.test.mjs`(各寫入失敗站點之 `err` 為 `(string)` 且權杖遮罩;C3b 新增列分支之 `err`、B4b `targetUserId` 單行化限長)、`test/unit-appUsage.test.mjs`(AU-13 用途值未登錄之權杖遮罩、AU-24 `createAppToken` 失敗之 `err`)、`test/api-srlog-noleak.test.mjs`(LOG-001〔verifyConn 精確一筆〕、LOG-005、LOG-006〔origin／referer 逐字與 256 上限〕、LOG-007〔已知使用者登入與 checkToken 之 `userId`〕、LOG-008〔`lang` 欄只給形狀,支援之語系碼照記〕)、`test/unit-consoleNoLeak.test.mjs`(CNL-H03 釘住 `getDiagShape` 呼叫數 `srLog` 4)、`test/unit-staLogs-golden.test.mjs`(統計輸出不變; GOLD-021 釘住 `fun-staLogs` 警告記錄精確鍵集、GOLD-022 釘住統計整體失敗時三函數之 `err` 為摘要).
- **修前紅(2026-12-15)**: 修前版之 `server/` 覆回後, 新測試: `unit-maskLog` 7 案全紅、`unit-queryKey` 載入即失敗(缺新匯出)、`unit-srLogArgsGuard` SG-002 與 SG-003 紅、`unit-consoleNoLeak` CNL-H03 紅、`api-consoleNoLeak` LOG-D6-01～04 紅、`api-srlog-noleak` LOG-005 紅; 修後全綠. 另於修後版植入真實違規(`procStaInfor` 之 `err` 改為 `getErrorMessage(err)`)→ SG-002 紅, 還原後綠.
- **既知限制**: ①密碼誤打進帳號欄者, 該字串(單行化後)原樣寫入 `account`(D6 已知限制, README 載明); ②結果 key 欄位對**字串**型 reject 以形狀閘判定, 含引號、`@`、`=`、括號、逗號、斜線與非 ASCII 字元者只給摘要, 但**僅含英數字與空白之字串**(上游元件若以此類字串 reject 夾帶資料)仍會照記(形狀閘為縱深防禦之啟發式; 消除須改固定詞彙集合白名單, 見 ADR-111〈需裁示〉); ③站點守門只認名稱, 不追蹤變數來源(先存入他名變數再放入引數者掃不到), 已寫於掃描器檔頭; ④保留與清除屬部署方責任.

### R-PERM-01: 需系統管理者之權限閘須同時宣告 app token 所需權限 `perm`(2026-09-25, ADR-069)

- **規則**:
  1. 凡以 `{ fun: funCheckAdmin }` 守門之呼叫點, 同一 opt 須帶 `perm: '<權限字串>'`; 只給 `fun` 者 app token 一律不通過(fail closed), 屬漏宣告.
  2. 授權寫在 procCore 內之功能(如 `adminResetUserPassword` 以操作者 `isAdmin` 判斷), app 權限閘亦寫在 procCore(`checkToken(token, { perm })`), 因 app 之虛擬使用者恆為 `isAdmin='y'`.
  3. `perm` 之值須為 `src/appPerms.mjs` 之 `keysAppPerm` 成員; 新增權限時同步: `keysAppPerm`(及是否列入 `keysAppPermHigh`)、`server/procLang.mjs` 之 `appPerm_<權限>`(eng + cht)、README 權限表、`api-apptoken-perms` 之 ops 與 `unit-appPerms` 之 PERM-U-001.
  4. 自身權杖操作(`checkToken` / `refreshToken` / `logoutByToken` / kpfun `getUserByToken` / `checkTokenAndChangePassword`)不帶 `fun` 亦不帶 `perm`.
- **理由**: ADR-005 之 bypass 使 app token 通過全部需系統管理者之閘(ADR-069 Context); 改為逐閘宣告後, 漏宣告者以 fail closed 收斂.
- **盤點指令**:
  - Grep `fun: funCheckAdmin` 於 `server/` → 每筆同行含 `perm: '`(兩者計數相等).
  - Grep `perm: '` 於 `server/` → 值皆在 `keysAppPerm`.
  - Grep `checkToken\(` 於 `server/` → 未帶 opt 者只能是上列自身權杖操作與 `adminResetUserPassword`(帶 `{ perm: 'writeUsers' }`).
- **站點全集(2026-09-25)**: 17 閘 —— `WWebSso.mjs` 16(HTTP `getSsoUsersList`、`getSsoUserInfor` 兩分支; kpfun `getUserInfor`、`getUsersList`、`updateUsersList`、`getTokensList`、`updateTokensList`、`getIpsList`、`updateIpsList`、`getSta*` 6 支)+ `procCore.mjs` 1(`adminResetUserPassword`); 皆已套.

### R-SESS-01: 改密碼後須撤銷 session 權杖——系統管理者重設撤銷對方全部; 自行改密碼保留目前 session、撤銷其他; app 權杖不撤銷(2026-10-23, sso-run04 第 117 項; ADR-093; 使用者裁示, OWASP ASVS)

- **規則**:
  1. **改密碼入口全集**(以 Grep 取得, 2026-10-23): `adminResetUserPassword`(系統管理者 session 或具 `writeUsers` 之 app 權杖; 對象為他人)、`checkTokenAndChangePassword`(session 權杖; app 權杖亦通過 `checkToken`, 作用於其擁有者並須舊密碼)——這兩個是**既有使用者密碼之唯一寫入點**; 其餘「寫 password」者為新帳號(`createUser` 自助註冊、`updateTabItems` users 新增列、離線 `g_initialData.mjs`), 無 session 可撤; 「忘記密碼 / email 重設」入口不存在(日後若新增, 須撤銷全部 session); HTTP 路由無改密碼端點. 新增任何改既有使用者密碼之站點, 須同時加撤銷並補本規則測試.
  2. **撤銷範圍**: 只撤銷 `tokens.userId = 目標` 且 `isApp !== 'y'` 之列(session 權杖); app 權杖(`isApp === 'y'`, 含擁有者為該使用者者)不是 session, 不撤銷. 系統管理者重設撤銷全部; 自行改密碼以呼叫所用之權杖字串(`token`)為 `exceptToken` 保留其餘撤銷(app 權杖呼叫者無目前 session, 全撤); 實作為 `revokeSessionTokensLocked(userId, exceptToken)`, 與刪除 / 停用 / 封鎖用之 `revokeTokensByUserIdLocked`(名下一切權杖皆撤, ADR-037)分開, 不共用、不加旗標.
  3. **鎖與次序**: 驗證、撤銷、密碼寫入全在 `withTabLocks(['tokens', 'users'])` 內(`kmx` 在外層); 驗證全通過後**先撤銷、後寫密碼**——撤銷失敗整體拒絕且密碼不變(`adminResetPasswordFailed` / `userChangePasswordFail`, 不寄信、不記節流); 撤銷成功而密碼寫入失敗則拒絕、密碼不變、session 已撤銷(fail closed); 不變式: 絕不出現「密碼已變更但舊 session 仍有效」. 驗證未過(舊密碼錯、新密碼不合策略、非系統管理者、對自己重設、目標不存在)不撤銷任何權杖.
  4. 被撤銷之權杖立即無效(`checkToken` 查庫無快取, 回 `tokenExpired`); 不新增語系鍵; `isForceChangePw` 行為不變(重設 `'y'`、自行改密碼 `'n'`).
  5. **自行改密碼於鎖內再驗呼叫權杖**(外審 sol#1): 鎖外 `checkToken` 通過後、等鎖期間該 session 可能已被撤銷, 被撤銷之權杖不得再改密碼(`tokenExpired`, 密碼不變、不撤銷他人); `checkToken` 只讀不取鎖可於鎖內呼叫. 系統管理者重設不加此再驗(操作者等鎖期間被撤銷屬 HEAD 既有之檢查後行為, 未改).
  6. **撤銷失敗以布林旗標判定**(外審 sol#2), 不以「錯誤值是否為 null」: reject 值可能為 `null` / `undefined`.
- **理由**: 改密碼的目的之一是讓外洩憑證換來之登入態失效(ASVS); 舊決定 ADR-009「不清除既有 token」被使用者 2026-10-23 裁示取代. 先撤銷後寫密碼是因無交易(ADR-044): 反過來撤銷失敗會留下「新密碼生效、舊 session 仍有效」之最壞狀態且補償回滾本身可失敗; 先撤銷之最壞狀態只是「多登出一次」.
- **盤點指令**:
  - Grep `revokeSessionTokensLocked` 於 `server/procCore.mjs` → 定義 1(外加其說明註解 1 行)、`checkTokenAndChangePassword` 呼叫 1(帶 `token`)、`adminResetUserPassword` 呼叫 1(不帶 exceptToken); 共 4 行命中.
  - Grep `withTabLocks\(\['tokens', 'users'\]` 於 `server/procCore.mjs` → 恰 2 行, 即此二站點(procProtect 之封鎖站點另在 `procProtect.mjs`).
  - Grep `password: |row\.password` 於 `server/procCore.mjs` → 恰 5 行: `createUser`(新帳號)、`checkTokenAndChangePassword`、`adminResetUserPassword`、`updateTabItems` 新增列之 `row.password` 兩行(新帳號); 寫入既有使用者 `password` 者只有 `checkTokenAndChangePassword` 與 `adminResetUserPassword`.
- **站點全集(2026-10-23)**: 2 站點(`checkTokenAndChangePassword`、`adminResetUserPassword`), 皆已套; 新帳號寫 password 之 4 處不適用.
- **測試**: `unit-passwordSession`(PS-U-001～021: 兩入口 × 呼叫者種類(系統管理者 session / writeUsers app 權杖 / 使用者 session / app 權杖呼叫改密碼)× app 權杖不撤銷 × 失敗點(驗證未過 / 撤銷失敗含 reject(null) / 密碼寫入失敗)× 鎖與競態(登入交錯、撤銷進行中插入登入、重設與自行改密碼並行、兩 session 並行改密碼、等鎖期間權杖被撤銷))、`api-passwordsession`(PSA-001～006, 真後端 / 真登入 / 真 `checkToken`)、`api-resetpassword` API-008(改斷言新規則)、`unit-tablock` SITE-LOCK-S07 / S08(兩把鎖任一被占用皆等待).
- **修前紅**: 換入 HEAD 版 `server/procCore.mjs`(sha256 回驗還原): `api-passwordsession` 6 案 5 紅(PSA-001、002、003、005、006; PSA-004 為驗證未過不撤銷之對照組, 修前後皆綠); `unit-passwordSession` 17 案 11 紅(修前版 server).
- **變異驗證(2026-10-23, 外審修補後最終版)**: unit 層 15 項全數被抓到(對照組 45 案全綠; 在 `tmp` 內之 repo 子集副本施作, 逐項還原並驗 sha256): S1 拿掉系統管理者重設之撤銷、S2 拿掉自行改密碼之撤銷、S3 撤銷到目前 session、S4 撤銷到 app 權杖、S5 / S6 撤銷失敗被吞(仍寫密碼)、S7 驗證未過即撤銷、S8～S11 表鎖只取單表(各站點 × users / tokens)、S12 保留者比對欄位錯、S13 / S14 失敗判定回退為 `errRevoke !== null`(reject(null) 被當成功)、S15 拿掉鎖內再驗呼叫權杖. S1～S4 另於真後端(`api-passwordsession` + `api-resetpassword`)重驗, 結果見報告(sso-run04-修正報告.md).

### R-APPTOK-01: 應用系統金鑰之兩種用途——「權杖代表誰」只經 `loadActor` / `getActorByToken` 解析、即時判準與登入同謂詞、金鑰只經 `createAppToken` 鑄造、不給期限不續期(2026-10-24, sso-run01; ADR-095; 使用者裁示, 存取管控表 S-1~S-6)

- **規則**:
  1. **身分單一咽喉**: 凡需要「這個權杖代表誰」(本人入口、管理入口之操作者、稽核欄、改密碼對象、反查身分)一律經 `getActorByToken(token)`(= `loadActor` + `isActorLive`); **不得直接讀 `tokens.userId` 當身分**——系統服務用途金鑰之 `userId` 只記建立者(稽核), 建立者被停用 / 刪除 / 為空皆不影響; 使用者用途之 `userId` 才是所綁使用者. 允許直接讀 `tk.userId` 之處僅: `loadActor`(解析用)、log 欄位、`refreshToken` 之稽核操作者(只對登入 token, 應用系統金鑰已先拒)、`tokenAppLocked` 之比對、`createAppToken` 之輸入驗證.
  2. **即時判準(S-4)**: 登入 token = 未逾期且 `isUserUsable(使用者)`; 使用者用途 = 不看 `timeEnd` 且所綁使用者 `isUserUsable`; 系統服務用途 = 恆可用. `isUserUsable` 與登入(`loginByAccountAndPassword` / `createToken` 鎖內重讀)同謂詞——`timeVerified` 為非空字串(**不要求 timemsTZ 格式**)、`tn > timeExpired` 才算到期、`tn <= timeBlocked` 為封鎖中、`isActive === 'n'` 為停用——**不得改回 `mShare.checkUserBasic`**(其 `getIsVerified` 要求 timemsTZ、`isActive` 須為 `'y'`, 舊格式驗證時間者可登入卻立即被判失效, 外審 sol#4). 管理入口之系統管理者判準 `funCheckAdmin`(= `checkUserAdmin`)維持原樣.
  3. **授權**: 使用者 token 與使用者用途以 `fun(tk, 使用者)` 判斷、perms 不適用; 系統服務用途以 `perm` 判斷(只給 `fun` 未宣告 `perm` 者 fail closed, 沿 R-PERM-01); 用途值未登錄 fail closed.
  4. **鑄造唯一入口 `createAppToken`**: 權杖字串與主鍵伺服端產生; 於 `[tokens, users]` 表鎖內驗證(綁定者存在且啟用、綁定值不含會被 XSS 清除改寫之標記)並**再驗操作者仍有權**(`recheck`)再寫入; `lockSave('createAppToken', 操作者)` 雙擊防護; 失敗以旗標判定. 清單存檔(`updateTabItems` tokens 路徑)只改不增: 新增應用系統金鑰列 → `tokenAppAddNotAllowed`、升級登入 token → `tokenSessionUpgradeNotAllowed`、改字串 / 綁定者 / 啟用旗標 / 期限 → `tokenAppLocked`、使用者用途設 perms → `tokenAppPermsNotForUser`; 皆整批零寫入.
  5. **撤銷範圍**: 刪除 / 停用使用者(清單存檔)撤銷其登入 token 與綁其之使用者用途金鑰(`revokeTokensByUserIdLocked(userId, { includeAppUser: true })`); 自動封鎖只撤登入 token(預設); 系統服務用途金鑰(含 `userId` 欄為該使用者之既有列)一律不撤銷. 測試以直寫庫改狀態(不經清單存檔、故不撤銷)驗「即時失效 / 恢復」, 經清單存檔驗「撤銷範圍」, 兩者分開.
  6. **不給期限**: 應用系統金鑰不看 `timeEnd`; `refreshToken` 一律 `tokenAppNoRefresh`; 統計之「已到期」「24 小時內到期」不計應用系統金鑰(升級前即不可用之 `retired` 舊列例外: 計入「已到期」、不計入「有效」, 見第 11 點).
  7. **本人入口僅限代表使用者本人者**: `changeUserPassword` 對系統服務用途回 `tokenUserOnly`; 鎖內重新解析身分須與鎖外相同.
  8. **S-2 / S-5 / S-6**: `adminResetUserPassword` 以 `funCheckAdmin` 授權、對外同為 `tokenExpired`(`adminResetPasswordForbidden` 已移除); `key=token` 查他人之目標權杖須此刻可用(逾期 / 查無 / 其使用者不可用 → 固定鍵 `tokenNoPermission`); `allowUserRegistration` 非 true 時 `verifyEmail`(HTTP、函數)與 `resendVerifyEmail` 固定拒絕 `userRegistrationNotAllowed`.
  9. **保留前綴 `app:`**: 後台清單新增使用者之主鍵不得以 `app:` 開頭(`invalidRows`); 呼叫統計以 `app:<金鑰主鍵>` 記系統服務用途之呼叫者.
  10. **登出入口刻意不判逾期與使用者狀態**(持有者清理自己之權杖: 只刪本權杖、不回資料、不行使能力); 以 `api-accessmatrix` MX-DEAD 鎖定此例外.
  11. **升級不得使已失效之應用系統金鑰復活(2026-10-24 sso-run02; 主控裁定, `dspec` 二.8; ADR-095 補記)**: 升級前之應用系統金鑰列(`isApp='y'` 且 `appUsage` 缺欄 / null / `''`)只由 `procCore.migrateLegacyAppTokens`(`WWebSso` 啟動時呼叫一次)於 `tokens` 表鎖內一次性定案, 判準單一擁有者 `src/appUsage.mjs:classifyLegacyAppToken`(= 升級前 `_checkTokenByObj` 之判定: `timeEnd` 須為合法時間且現在 < `timeEnd`):
      - 升級前可用 → `appUsage='system'`(不設期限); 升級前不可用(已逾期、恰等於現在、無 `timeEnd`、`timeEnd` 格式錯)→ `appUsage='retired'`(已失效, 永不可用, `loadActor` 回 `appRetired`、`isActorLive` 恆 false); **列保留不刪**, 只寫 `appUsage`(`serverOnly` 欄, 不入基準), 不動 `timeEnd` 與其他欄位.
      - **冪等**: 只處理仍缺 `appUsage` 者, 第二次起零寫入; 已定案者不因日後 `timeEnd` 成為過去值而改判(這是須持久標記而非讀取時推導之理由).
      - **判準 = 升級前判定 ∧ 時刻未逾期**(外審 sol F1 / F7): 升級前判定為字串逐字比較 `tn < timeEnd`(不是時刻比較; 舊碼對 `Z`、`+14:00` 等非本機偏移之字串序與時刻序不一致); 另加 `Date.parse` 時刻比較亦未逾期。伺服器產生之 `timeEnd` 與 `tn` 同偏移, 兩者一致、不改變任何伺服器資料之結果, 且**升級時更換伺服器時區不致改判**(UP-23: 舊 Taipei 判已逾期之 `11:00+08:00`, 新 UTC 行程字串序判可用而時刻已逾期 → 仍 `retired`); 兩者不一致者(手動寫入之非本機偏移字串, 或換時區)一律從嚴。**與舊碼唯一之差異**: 字串序判可用而時刻已逾期者(實跑例: `12:00:00.000+14:00`, 時刻上已逾期 6h)舊碼可用、本輪 `retired`。**殘餘風險**(不處理): 手動寫入之 `Z` 形式資料 ∧ 升級同時更換伺服器時區, 可能使舊碼判不可用者定案為 `system`(UP-23 之 c4 於 UTC 行程); 此組合不屬本套件任何寫入路徑。
      - **未定案之舊列(遷移進行中 / 失敗 / 啟動後才直寫庫)後端於 `loadActor` 依同一判準即時判定, 永不比升級前更寬; `getTokensList` 對此類列回傳即時判定之用途(`system` / `retired`)**, 後台顯示與統計(`getTokensListCache`)皆取回傳值, **前端不以瀏覽器時間重新推算**(瀏覽器時區 / 時鐘與伺服器不同、舊清單於存檔後被保留, 皆會使前端推算與授權判定不一致; 外審 sol F3 / F4)。不在鎖內等待遷移(遷移持 `tokens` 表鎖, 等待它會與已持鎖之站點互鎖); 遷移失敗不阻擋啟動、記 `tokenAppLegacyMigrateFailed`、重啟重試; 遷移寫入後不論成敗皆清權杖清單快取(部分落地時 reject 亦然, F5)、寫入帶 `mustExist` 且全表讀取在鎖內(UP-21 / UP-22)。**不得**把「缺欄」一律視同 `system`(sso-run01 之作法, 使已逾期者復活)、**不得**在遷移前後用不同判準。
      - `retired` 列: 呼叫者為已失效金鑰時各入口(含 `getUserByToken`、各管理入口、統計)回 `tokenExpired`; **作為被查詢之目標時**(`getSsoUserInfor` 之 `key=token`、`checkTokenAndGetUserByToken`)內層回 `null`、對外回固定鍵 `tokenNoPermission`(S-5 契約, 與逾期 / 查無同鍵, 不洩漏原因; 外審 sol F6); `refreshToken` 維持 `tokenAppNoRefresh`、登出類放行並刪本列; 清單存檔無法復活(用途伺服器專有、`tokenAppLocked`)但可刪除; 統計計入已到期不計入有效; 後台顯示「已失效(升級前)」(英文須短於約 19 字元, 用途欄寬 150px; E2E-011 以幾何斷言〔`scrollWidth ≤ clientWidth`〕攔截截斷, 不依賴標準圖).
- **理由**: 原實作以 `tokens.userId` 當身分, 且 `isAdmin='y'` 之虛擬使用者混用建立者 id, 使系統服務金鑰之反查與建立者無法區分、建立者被停用即波及、`isApp` 勾選可把登入 token 升級為永久金鑰; 即時判準只看權杖到期, 被封鎖 / 到期 / 未驗證者之既有 token 照常可用. 單一咽喉使「新增入口時忘記用途判斷」變成缺少一個函數呼叫而非一整套判斷.
- **盤點指令**:
  - Grep `get\(tk, 'userId'|get\(tks, '0\.userId'` 於 `server/` → 命中皆為上列允許之處(`loadActor` 2、log 欄位 2、`refreshToken` 稽核 1、`tokenAppLocked` 比對 1〔`get(row, 'userId'`〕、`createAppToken` 輸入 2、`procProtect` 封鎖站點 2〔限 `isApp !== 'y'` 之登入 token〕).
  - Grep `getActorByToken\(|loadActor\(|isActorLive\(` 於 `server/procCore.mjs` → 站點: `_checkToken` / `_checkTokenByObj`(2)、`_refreshToken`(1, 經 loadActor + isActorLive)、`checkTokenAndChangePassword`(外 1 + 鎖內 1)、`adminResetUserPassword`、`getUserByToken`、`checkTokenAndUpdateUsersList` / `TokensList` / `IpsList`、`checkTokenAndCreateAppToken`.
  - Grep `checkUserBasic` 於 `server/` → 0 命中(不得回用於即時判準).
  - Grep `classifyLegacyAppToken|isLegacyAppToken|migrateLegacyAppTokens` 於 `server/ src/` → 判準單一定義於 `src/appUsage.mjs`; 使用處僅 `procCore.loadActor`(授權即時判定)、`procCore.getTokensList`(清單回傳即時判定之用途)、`procCore.migrateLegacyAppTokens`(定案)、`WWebSso`(啟動呼叫一次); `src/components/` 與 `src/*.vue` 內 **0 命中**(前端不得自行推算, 見第 11 點); Grep `Date\.parse` 於 `src/appUsage.mjs` → 僅判準內之時刻比較一處.
  - Grep `getAppUsage\(` 於 `server/` → 授權判定(`loadActor`)先經 `isLegacyAppToken` 分流; 其餘(`_checkToken` log 身分、`procStaInfor` 命名 / 已到期)只用於顯示與統計.
  - Grep `kpfun-` 於 `server/WWebSso.mjs` → 28 行(25 個資料通道函數之事件名, 登入另有 2 行, `kpfun-error` 1 行; 公開之 `getWebInfor` 不記事件故不在內); Grep `route\('` 於同檔 → 7 行(7 條 HTTP 路由; 兩條維運路由由 `routeClean` 產生). 此二者只供定位; 受 token 入口全集(27 個)以 `test/api-accessmatrix.test.mjs` 之 `entries` 為準, 其完整性由 MX01 / MX02 對執行中後端核對(R-ACCESS-01; 新增入口須同時補 entries).
- **站點全集(2026-10-24)**: token 入口 27 個 × 呼叫者 7 類 = 189 格, 另失效 token 子類(未知字串、已逾期登入 token; sso-run02 增已失效之舊應用系統金鑰〔retired, perms 全開〕)27 × 3 = 81 格(原 54); 公開入口(1.2 前段)與註冊開關格見 `api-accessmatrix` 尾端統計行. 刻意未測: `[sys:getTableTags]`、`[sys:polling]`(2026-10-25 起由 `api-sysfuncs` 逐格驗證, 見 R-SYS-01)、通訊路由 ulctr / slc / dwgfn / dwgf / dw(未註冊監聽)、`/api/cleanKp*`(固定權杖 + 本機白名單, 不屬 token 呼叫者)、UI 頁面格(由 e2e 覆蓋).
- **測試**: `api-accessmatrix`(入口 × 呼叫者全矩陣 + 失效 token 子類 + 公開入口 + 註冊關閉)、`api-apptoken-usage`(ST 狀態即時失效 / 恢復 × 4 種身分、舊格式驗證時間、不看 timeEnd; REV 撤銷範圍; S-2、S-5; SELF 自我保護與 `app:` 前綴; LIST 清單存檔規則; MINT 鑄造驗證、雙擊、同鎖; LEGACY 升級前可用之舊列相容; SESSION 不變)、`unit-appUsage`(AU-01~23)、**`unit-appUpgrade`(UP-01~19: 判準、定案與資料、升級前後可用性 = 升級前舊碼之判定、冪等、時間流逝、表鎖、失敗不放寬、未定案即時判定、已失效列各入口、後台處置、與鑄造共存、統計)、`api-apptoken-upgrade`(UPG-01~06: 真後端重啟之定案、可用性 HTTP + kpfun、後台清單、重啟冪等、清單處置)**、`unit-tablock`(S11 / S11b / S11c)、`unit-saveBaseline` / `unit-ormWriteFail` / `unit-writeContract` 之改寫、`e2e-tokens`(E2E-008~010 + 既有案例之改寫)、`e2e-register` E2E-017(S-6 前端).
- **驗證結果(2026-10-24 sso-run01; 全文見該輪〔20261024 sso-run01〕修正報告)**:
  - **修前紅**(以 `tmp/sso-run01/swap.mjs` 暫時換入 HEAD 版 `server/procCore.mjs`、`procLang.mjs`、`procStaInfor.mjs`、`WWebSso.mjs`, 跑完回驗 sha256 還原): `unit-appUsage` + `unit-tablock` 25 過 / **18 敗**; `api-accessmatrix` 33 過 / **28 敗**; `api-apptoken-usage` 3 過 / **36 敗**(失敗皆為斷言差異: 封鎖 / 到期 / 未驗證者之 token 全數仍可用、`fapi.createAppToken not found`、`isApp` 升級照常成功等, 非環境錯誤). 修後: unit 全 389 過、api 全 262 過、`e2e-tokens` 18 / 18.
  - **變異驗證**(單點變異, 還原後 sha256 相符): M1 使用者用途不判所綁使用者當前狀態(`isActorLive` 對 `appUser` 恆真)→ `unit-appUsage` AU-11 敗、`api-apptoken-usage` ST 6 格敗(封鎖 / 到期 / 未驗證 × AU-U / AU-A; 停用格因取使用者時即過濾 `isActive` 而另有一道防線, 未被單獨抓到屬預期); M2 撤銷範圍含系統服務用途(`return includeAppUser`)→ AU-16 敗、api REV 3 案敗; M3 `refreshToken` 不拒應用系統金鑰 → AU-14 敗、`api-accessmatrix` MX[HTTP / kpfun refreshToken] 敗(使用者用途得 `invalid timeEnd` 而非 `tokenAppNoRefresh`); M4 S-6 前端: **單拿掉一處不被抓到**(`showResendVerify = vo.allowUserRegistration` 與模板 `allowUserRegistration &&` 為互為備援之兩道, 單變異 E2E-017 仍綠, 屬刻意備援), 兩處同時還原為 HEAD 版 `PageLogin.vue` → `e2e-register` E2E-017 eng + cht 皆敗(語意斷言「註冊關閉時不應顯示重寄驗證信連結, 實際 1 個」).
  - **外審**: sol 15 條逐條核對(13 屬實 / 部分屬實並處置、1 誤報、1 既存缺口待裁示), 見報告〈五〉; nemotron、beam 額度用盡未審.
  - **sso-run02(第 11 點; 全文見該輪〔20261024 sso-run02〕修正報告)**:
    - **修前紅**(`tmp/sso-run02/mutate.mjs` 之 `head` 模式暫時換入 HEAD 版 `procCore` / `WWebSso` / `procStaInfor` / `procLang` / `appUsage` / `LayoutContentTokens.vue`, 跑完 sha256 回驗還原): `api-apptoken-upgrade` 0 過 / **6 敗**(UPG-02 `l-past(逾期) true !== false`、UPG-03 `l-past: 統計 true !== false` 為實質缺陷——升級前已逾期之金鑰升級後可用; 其餘因啟動時未定案而逾時); `unit-appUpgrade` 於 HEAD 載入即失敗(`classifyLegacyAppToken` 不存在).
    - **變異驗證**(單點變異, 還原後 sha256 相符): m1 判準不判退役(逾期者一律 `system`, 即「拿掉已逾期舊列維持失效」)→ `unit-appUpgrade` / `unit-appUsage` 13 敗(UP-01、UP-10~15…); m2 遷移不寫入 → 9 敗; m3 拿掉讀取時即時判定 → UP-14 / 15 / 15b / 15c 4 敗; m4 已失效列視為可用 → 10 敗; m5 只標已失效、不持久標記未逾期者 → 7 敗(UP-10、UP-12、UP-13…); m6 遷移不取 `tokens` 表鎖 → UP-14 敗; m7 統計不計已失效 → UP-19 敗; m8 `WWebSso` 不呼叫遷移(接線)→ `api-apptoken-upgrade` 6 / 6 敗; m9 後台到期欄對已失效列顯示「不設期限」→ `e2e-tokens` E2E-011 eng + cht 敗.

### R-SYS-01: 框架系統函數之身分關卡——`sysFuncsPublic` 顯式設定、只列未登入之前端確實必需且無敏感內容者; `getUserIdByToken` 恆回空 ⇒ 未列者對任何呼叫者恆拒(2026-10-25, sso-run01; ADR-096; 跨套件原則 使用者身分驗證原則.md 二.7、二.8)

- **規則**:
  1. `server/WWebSso.mjs` 傳給 `WServHapiServer` 之選項須**顯式**含 `sysFuncsPublic`, 不依賴框架預設(預設三者皆公開, 二.8); 現值 `['[sys:getFuncList]', '[sys:polling]']`.
  2. 列入須同時滿足: ① 未登入之前端頁面開機流程確實必需(以真瀏覽器擷取證明; 不列則頁面不可用); ② 回傳內容無敏感資料、不改變使用者資料. `[sys:polling]` 另以「無同步表(`tableNamesSync: []`)且不使用廣播(恆回空陣列)」為前提——新增同步表或廣播內容之前必須重評; **前提含嵌入者**: `WWebSso` 回傳之實例可經 `getInstWConverServer().broadcast(...)` 推送內容並送到所有匿名輪詢者, 嵌入端不得以此推送非公開內容(README Upgrade Notes 已載).
  3. 本套件 `getUserIdByToken` 恆回空字串(ADR-083; 各 kpfun 自行以明確 token 參數驗證)⇒ **未列入者對任何呼叫者(含帶有效 token 者)恆被拒絕, 不得因無法區分登入前後而放寬**; 開機呼叫(`[sys:getFuncList]`、`[sys:getTableTags]`)之 `__sysToken__` 登入前後皆為空字串(框架用戶端先於前端取得 token 開機), 故頁面資料內容一律經 kpfun 以明確 token 參數取得(開機本身仍依賴 `[sys:polling]` 與 `[sys:getFuncList]` 成功, 但不依賴 `[sys:getTableTags]`).
  4. `getUserIdByToken` 不得改為回真實使用者 id(1.1.15 行為不變; 且輪詢之 clientId 與身分綁定, 匿名 → 登入之切換會被拒; 登入頁匿名仍須 `[sys:polling]`), **亦不得拋錯或 reject**(框架對拋錯 / reject 一律拒絕該次呼叫, 含列於 `sysFuncsPublic` 者與全部 kpfun). 日後若要用真實身分, 前端須在取得 token 後重建用戶端(新 clientId).
  5. 框架升版新增前端會呼叫之系統函數時, 先以真瀏覽器擷取確認其作用, 再決定列入與否, 並同步 `api-sysfuncs`、README Security 入口表與本條站點全集.
  6. `sysFuncsPublic` 只管三個系統函數, 不管 kpfun; 設定值 `null` / `undefined` / 鍵名打錯 ⇒ 框架退回全公開(fail-open), `[]` ⇒ 全須身分(本套件即全拒), 非陣列或未知名稱 ⇒ 建構拋錯(後端起不來). 「公開」不表示可省略框架封裝鍵(缺 `__sysToken__` → `invalid token`、缺或非陣列 `__sysInputArgs__` → `invalid input`).
- **理由**: 預設全公開使 `[sys:getTableTags]`(同步表時間戳)與 `[sys:polling]`(廣播)對匿名者開放(C4); 但 sso 之登入頁匿名, 且框架用戶端開機必經 `[sys:polling]`(第一輪完成才取函數清單), 故只能收窄到確實必需者(E1 實測: 只公開 `[sys:getFuncList]` ⇒ 前端永遠停在「Connecting...」).
- **盤點指令**:
  - Grep `sysFuncsPublic` 於 `server/ src/` → 僅 `server/WWebSso.mjs` 一處設定(含註解); `src/` 0 命中(前端無對應設定, 傳播靠升級 `w-serv-hapi` 並重建).
  - Grep `broadcast\(` 於 `server/` → 0 命中(`src/` 之 `broadcast` 為 `mUI.mjs` 內無關之 Vue 輔助函數); Grep `tableNamesSync|useDbOrm|getUserIdByToken` 於 `server/WWebSso.mjs` → `[]` / `false` / 恆 `return ''`. 以上五項由 `unit-sysfuncs-premise` SP-01~05 靜態守護.
  - 發布產物: Grep `sysFuncsPublic:` 於 `dist/w-web-sso.umd.js` → 含設定(umd 內嵌之框架版本 ≥ 1.1.16 才認得該選項; 以 `invalid opt.sysFuncsPublic` 檢核碼存在確認).
  - Grep `"version"` 於 `node_modules/w-serv-hapi/package.json`、`w-serv-webdata`、`w-serv-broadcast` → 1.1.8 / 1.1.16 / 1.1.12 以上(`package.json` 之 `w-serv-hapi` ≥ `^1.1.8`).
  - 真瀏覽器擷取(暫存腳本, 作法見 `experience.md`「系統函數逐一確認」): 預載攔截 `chromium.launch`, 解碼 `/api/main` 請求本體(XHR 二進位本體 `postDataBuffer()` 為 null, 改於頁面端攔截 `XMLHttpRequest.send`), 彙整情境 × 函數 × `__sysToken__` 狀態 × 回應; 情境: 登入頁冷載入、申請帳號畫面、登入失敗、未驗證使用者之重寄驗證信畫面、驗證信結果頁(HTTP)、系統管理者登入後後台各頁.
- **站點全集(2026-10-25)**: 系統函數 3 個——`[sys:polling]` 公開(必需; 恆空)、`[sys:getFuncList]` 公開(必需; 僅名稱)、`[sys:getTableTags]` 拒絕(不需要; 無同步表); 通訊路由 `ulctr`/`slc`/`dwgfn`/`dwgf`/`dw` 未註冊監聽(前端不呼叫, 呼叫即拒). 前端擷取所見之其餘請求皆為 kpfun(`getWebInfor`、`loginByAccountAndPassword`、`checkToken`、`getUserByToken`、`getUsersList`、`getTokensList`、`getIpsList`、`getSta*`、`changeUserPassword` 等), 不屬本條.
- **測試**: `api-sysfuncs`(SF-01 `[sys:getFuncList]` × 7 類 + 未知 / 已逾期 token、SF-02 `[sys:polling]` × 同呼叫者 × 新 / 舊協定 + 同一 clientId 之 token 序列 + 非法 clientId、SF-03 `[sys:getTableTags]` × 同呼叫者恆拒、SF-04 token 值形態與封裝鍵缺漏〔公開 / 非公開皆然〕、SF-05 真 `WServHapiClient` 一開始即帶系統管理者 token 開機、SF-06 真用戶端貼近 `src/main.js`〔先空後帶 token〕)、`unit-sysfuncs-premise`(SP-01~05)、各 `e2e-*` 之登入流程(輪詢被拒則前端停在連線中, 全部轉紅)、`api-accessmatrix` 公開入口 MX-PUB-02.
- **驗證結果(2026-10-25 sso-run01; 全文見該輪〔20261025 sso-run01〕修正報告; 證據 `spec/evidence/2026-10-25-sysfuncs/`)**:
  - **修前紅**: M1(註解掉 `sysFuncsPublic` = 框架預設 = 修前行為): `api-sysfuncs` 2 過 / 4 敗(SF-03 無 token 格收到 `success`〔`{ mode: 'syncKpTable', data: {} }`〕).
  - **變異**(暫改一處 → 跑測試 → 立即還原; 還原後 sha256 相符): M1 預設 / M4 明列三者 / M6 `null` ⇒ SF-03、04、05、06 紅; M2 只列 getFuncList ⇒ SF-02、05、06 紅; M3 只列 polling ⇒ SF-01、05、06 紅; M5 `[]` ⇒ SF-01、02、05、06 紅; U1 `broadcast(` 呼叫 ⇒ SP-01; U2 `tableNamesSync` 非空 ⇒ SP-02; U3 / U4 `getUserIdByToken` 回非空 / 拋錯 ⇒ SP-03; U5 明列三者(靜態)⇒ SP-04.
  - **真瀏覽器實驗**: E1 只列 getFuncList ⇒ 前端停在「Connecting...」; E3 只列 polling ⇒ 同; E2 / 最終 ⇒ 登入頁、申請帳號、登入失敗、重寄畫面、後台各頁照常, 0 筆主控台錯誤; 真舊版框架用戶端(1.1.7 / 1.1.15 / 1.1.10)對最終後端開機正常.
  - **修後綠**: unit 全 415、api 全 275、e2e 全 15 檔 290 案(`e2e-concurrency` E2E-CC-003 cht 一次性計時器相位失敗已改偵測等待, 見 `rulebook_test.md` R-E2E-ISO ④); 既有標準圖 0 改變.
  - **外審**: sol(`gpt-6.1-sol` max)35 條 + claude-api(`claude-opus-5-5` xhigh)34 條, 合併 38 列、誤報 0, 全數處置.

### R-IP-01: 來源 IP 之取值——`X-Forwarded-For` 最左段須為合法 IP 才採用, 否則退回連線位址並限流記 warn; 合法 IP 原樣不改寫(2026-10-20, 主控第 93 項; 使用者裁示: SSO 不做防偽造)

- **規則**:
  1. 單一擁有者 `server/procProtect.mjs` 之 `getIpByHeaders(req)`(全套件唯一取「來源 IP」之處; `WWebSso` 之 `verifyConn` 與 HTTP 路由之 `routeWrap` 呼叫): 取 `x-forwarded-for` 之**第一個非空段**(以 `,` 分段、各段 `trim` 後略過空段〔沿用 wsemi `sep`, 修改前即如此〕, 即最左).
     - 無值(無標頭、空值、空白、僅逗號)→ 靜默退回連線位址, 不記 warn.
     - 該段非空 → 以 `net.isIP`(回 4 或 6)驗證, 且長度不得超過 `FORWARDED_IP_MAX_LEN`(64; IPv6 文字最長 45 字元, 外加 zone 識別碼——`net.isIP` 對 zone 識別碼長度無上限, 2026-10-20 實測 `::1%` 加 15000 字元仍回 6, 單獨依 isIP 會放行萬字元「IP」). 通過 → **原字串採用、不改寫**(不剝 `::ffff:`、不改大小寫 / 壓縮、不去 zone; 否則 `ips` 表既有列——封鎖查詢 `getIpByKV('ip', ip)` 為精確字串比對——不再命中而回未封鎖). 不通過(`length`、`constructor`、`<img src=x>`、`unknown`、超長字串等)→ 不採用, 退回連線位址並記 warn. 只驗被選中的那一段, 後段不影響(首段合法則後段為任何內容皆採首段、不記 warn; 首段非 IP 不改取後段).
     - **去 port(唯一之正規化; run02 裁示 1, 2026-10-20)**: 首段本身不是合法 IP 時, 若為 `IPv4:port`(`d.d.d.d:port`)或括號形式 `[IPv6]:port`, 取其 IP 部分(部分雲端閘道 / 反代於標頭帶來源 port; 不去 port 而退回連線位址, 多層反代下全部使用者會被視為同一閘道位址, 頻率限制與自動封鎖將誤封所有人). 判準: port 為 1~5 位十進位數字且 ≤ 65535; 去後之 IP 須 `isIP` 為 4(IPv4 形式)/ 6(括號形式)且長度 ≤ 64; 去後之 IP 仍**原樣**(不改大小寫、不剝 `::ffff:`、不去 zone). 去後仍非 IP(`256.1.1.1:80`、`[::g]:80`、`1.2.3.4:abc`、`1.2.3.4:65536`、`1.2.3.4:`、`1.2.3.4:80:90`)或非此兩種形式(`[::1]` 無 port、`[1.2.3.4]:80` 括號 IPv4)→ 才退回連線位址並記 warn(`len` / `preview` 為整段原值). 裸 IPv6 本身即合法(`2001:db8::1:80` 為合法 IPv6, 不視為帶 port, 原樣採用). port `0` 與前導零(`:0`、`:00080`)採納(輸出只取 IP, port 值不影響結果); 括號 IPv4(`[1.2.3.4]:80`)與 IPv4-mapped 帶 port 之裸形式(`::ffff:203.0.113.9:5678`)不屬兩種形式而退回連線位址(外審 agy-opus F-A1 提出、依裁示僅此兩種形式去 port, 不採); 裸 IPv6 帶 zone 者(`fe80::1%eth0:80`)`isIP` 為 6, 依「合法 IP 原樣」採用(不與括號形式對稱, 外審 agy-opus F-A2; zone 識別碼僅見於連結本地位址, 不採). **升級影響(外審 minimax MM-A-01)**: `ips` 表中修前版本以帶 port 之原字串登錄之列(如 `203.0.113.9:8080`, 含其封鎖列)不再被命中——新請求以去 port 後之 `203.0.113.9` 判定並由偵測計時器另登新列; 不遷移(各 port 為短暫連接埠, 列本身即屬登錄雜訊), README Upgrade Notes 載明, 建議管理端檢視並清除. 實作單一擁有者 `procProtect.mjs` 之 `pickForwardedIp(raw)`(回合法 IP 或空字串), `getIpByHeaders` 只呼叫它.
  2. 退回順序: `req.info.remoteAddress` → `req.socket.remoteAddress` → `req.connection.remoteAddress`(空白 / 缺席者續往下; 連線位址由 Node 提供, 不再驗證); 皆無 → 空字串並維持原有 `can not get ip of user` 診斷. 因此非 IP 標頭之請求其封鎖與頻率限制一併改以連線位址計算(連線位址已被封鎖則這些請求被拒; 多個不同非 IP 標頭值共用連線位址之計數).
  3. warn: `srLog.warn({ event: 'fun-getIpByHeaders', key: 'invalidForwardedFor', len, preview, ip, suppressed })`.
     - 限流: 至多每 `FORWARDED_WARN_INTERVAL_MS`(10 秒)一筆, 期間被略過之次數於下一筆以 `suppressed` 帶出; 時鐘回撥(`Date.now()` 小於前次)時以現時重設窗口起點並略過本筆, 連續回撥亦不致每筆皆記.
     - `len` 為被選中那一段之長度, `preview` 為其前 64 字元且控制字元(< 32、127)置換為 `?`(wsemi `maskDiagCtrl`; 2026-12-15 前為 `srLog` 自寫之函數), `ip` 為實際採用之連線位址.
     - 記錄失敗不得使取 IP 失敗: `srLog.warn` 同步拋錯或回傳被 reject 之 Promise 一律吞下(使用端以非 IP 標頭即可觸發此路徑, 記錄器故障不應放大為請求失敗). `srLog` 未給或無 `warn` 函式時略過(同 `logError` 之守衛).
  4. 信任邊界(**使用者 2026-10-20 裁示**): 線上系統常有多層反向代理, 使用者 IP 由反代提供; 能經跳板自填者, 反代拿到的也是自填值, 此類防護屬防火牆 / 反代之責, **SSO 不做防偽造系統**. 故維持「取最左段」語意: 不預設不信任標頭、不改取最右(多層反代下最右為上一層代理 IP)、不提供 `trustProxy`. 部署時請由最外層受信任之代理**覆寫**(而非附加)該標頭. 本規則只做不改語意之衛生(格式驗證), 不解: 合法格式之自填(使他人 IP 遭計次封鎖、以標頭輪替規避 IP 封鎖、以大量互異合法 IP 填充 `ips` 表). 外審若提出取最右 / 預設不信任 / `trustProxy`, 依裁示不採.
  5. 兩個本機放行端點(`/api/cleanKpIpCallApi`、`/api/cleanKpAccountLoginFailed`)取 socket 位址、不讀標頭, 不變.
- **理由**: 修前(HEAD `4480264`, 經真後端)標頭首段原樣成為 `verifyConn` 之 `ip`——寫入 `verifyConn` log、`ips` 表(管理端顯示面)、`kpIpCallApi` 之鍵與統計之鍵. 非 IP 字串(含標記、超長)可任意登錄; 格式驗證使這類值不再進入任何持久面, 合法 IP 之行為完全不變.
- **盤點指令**:
  - `git grep -n -i -E "x-forwarded-for|remoteAddress|getIpByHeaders" -- server src` → 取值只在 `procProtect.getIpByHeaders`; `WWebSso.mjs` 之 `verifyConn`(呼叫 `pp.getIpByHeaders`)與兩個本機放行端點(自取 socket 位址, 註解載明不讀標頭); 其餘為註解 / JSDoc.
  - 可執行版: `unit-sourceIp` 之 `SITE-IP-001`(除 `getIpByHeaders` 外 `server/` 不讀 `x-forwarded-for`)、`SITE-IP-002`(`pickForwardedIp` 以 `isIP` 驗證、不通過者回空字串, `pickForwardedIp` 與 `getIpByHeaders` 皆未對採用值做改寫, `getIpByHeaders` 不自行驗證).
- **站點全集(2026-10-20)**: ①`procProtect.getIpByHeaders`——已套. ②`WWebSso` 之 `verifyConn`——經 `pp.getIpByHeaders`, 無自取. ③`/api/cleanKpIpCallApi`、`/api/cleanKpAccountLoginFailed` 之 `realIp`——取 socket 位址、不讀標頭, 刻意不套(本機放行判定不得受標頭影響). ④`staLogs` 之 IP 統計——讀 `verifyConn` log 之 `ip`(已為驗證後之值; 修前之歷史 log 仍可含任意字串, 統計端以 R-OBJ-ITER-01 / R-KEY-01 處理, 不依賴本規則).
- **測試**: `test/unit-sourceIp.test.mjs`(IP-U-001～011 含 006b、SITE-IP-001～002 共 14 案; 真實 `procProtect` 工廠)、`test/api-sourceip.test.mjs`(IP-A-001～007, 經真後端 / 真 HTTP; 以臨時 settings 之 `logFd` 隔離統計 log): 非 IP 標頭 → `ips` 表與統計皆記連線位址、log 有限流之 warn 且超長值只留 64 字元預覽; 合法 IPv4 / IPv6 / `::ffff:` / 大寫 IPv6 原樣登錄; 以原字串寫入之封鎖列仍命中; 不同非 IP 標頭值共用連線位址之計數並封鎖該位址; 帶 port 者去 port 取 IP(IP-A-006: 同一 IP 不同 port 為同一 IP、不退回連線位址;IP-A-007: 帶 port 之請求以 IP 本身計次封鎖、封鎖列對帶 port 之請求命中、連線位址不受牽連). 既有 `api-iterclient` IT-A-001 / 003a / 003b 之前提(標頭值成為統計鍵)隨本規則改為「標頭值不成為統計鍵」: IT-A-001 改以臨時 logFd 內植入歷史 log 維持 R-OBJ-ITER-01 之端到端覆蓋, 原型鍵名防護由 `unit-iterClientObj` IT-K / IT-S / IT-P 與 IT-A-003c / d(權杖參數)守.
- **修前紅(2026-10-20, 定稿測試對 HEAD `4480264` 之 `server/procProtect.mjs` + `server/srLog.mjs`; 腳本 `tmp/ledger/head-red.mjs`, 暫存區可能已清, 依此重建)**: unit 新兩檔 24 案中 21 案失敗(對照案 IP-U-001、IP-U-003、SITE-IP-001 原即通過); api 層 `api-sourceip` + `api-iterclient` 11 案中 6 案失敗(經真後端: IP-A-001 `ips` 表出現 `"length"`、IP-A-004 被刪之列復活、IP-A-005 非 IP 標頭未計入連線位址故不封鎖、IT-A-001 `length` 鍵計 6 而非 3、IT-A-003a / b 標頭值成為統計鍵), IP-A-002 / 003 與 IT-A-002 / 003c / d 為對照案原即通過.
- **變異驗證(2026-10-20, 每項植入後還原並以 sha1 核對相同; 腳本 `tmp/ledger/mutate.mjs`、清單 `mutations-sso.mjs`, 暫存區可能已清, 依此重建〔副本已存於主控 `dnow/20261020151326/agent-out/run01-evidence/`〕; 23 項全數轉紅, 含 M16 / M17 計時器只處理第一鍵 → CNT-001 / 002 / 003 / 005 / 006)**: M1 移除格式驗證 → `unit-sourceIp` + IP-A-001 / IP-A-005; M1b 移除 zone 長度上限 → IP-U-002; M1c 上限邊界 `>` 改 `>=` → IP-U-001(64 字元合法); M2a 合法字串轉小寫 → IP-U-001 / SITE-IP-002 + IP-A-002; M2b 剝除 `::ffff:` → 同; M3 不記 warn → IP-U-002 / 004 / 006 + IP-A-001; M4 warn 不限流 → IP-U-006; M5 時鐘回撥不處理 → IP-U-006b; M6 改取最右段(違反裁示)→ IP-U-004; M7 吞錯改回外拋 → IP-U-008; M7b 不承接 reject → IP-U-008; M7c preview 不置換控制字元 → IP-U-009. 計數容器相關見 R-CNT-01. 白名單(查詢欄位名)未採, 無變異.
- **外審(2026-10-20; sol `gpt-6.1-sol` max + minimax `minimax-m3.1-flash-free` xhigh)採納項**: `srLog.warn` 失敗不得中斷取 IP(規則 3)、時鐘回撥(規則 3)、preview 控制字元(規則 3)、長度邊界 63 / 64 / 65 與 `getIpByHeaders` 邊界輸入之測試、IP-A-001 改為以 1000 字元者打頭並依實際經過時間計 warn 上限、IP-A-004 窗口放大為 6 秒、IP-A-005(封鎖與合併計數之 HTTP 案)、`SITE-IP-002` 改取完整函式本體、`withFakeClock` 禁巢狀. 不採: 重複標頭陣列形態不記 warn(真 Node 以 `, ` 合併為字串, 陣列僅見手製請求物件)、取最右 / trustProxy(使用者裁示).

### R-IPBLOCK-01: 來源 IP 之封鎖檢查只有一個擁有者 `procProtect.getBlockedByConnIp`, 資料通道與 HTTP 路由皆呼叫它; `ipsTrusted` 列入者不計次、不封鎖、不檢查(2026-12-23 ss1529, ADR-113)

- **規則**:
  1. `verifyConn` 與 `routeWrap` 皆以 `getIpByHeaders(req)` 取 IP、以 `getBlockedByConnIp(ip)` 判定; 不得另寫判定. 取不到 IP 或查詢失敗者一律拒絕(fail closed). 兩處收到之 `req` 為同一種 hapi 請求物件, 故位於反向代理之後時所得相同.
  2. HTTP 路由於封鎖中回語系鍵 `ipBlocked`, 不查權杖; 資料通道維持連線層拒絕.
  3. IP 次數上限只計資料通道(`callApiByIp` 只由 `verifyConn` 呼叫), 不套到 HTTP 路由; 理由見 R-ROUTE-01 規則 3.
  4. `opt.ipsTrusted`: IPv4／IPv6 位址陣列, 預設 `[]`; 給了而非陣列、或任一項不是合法 IP 者啟動拋錯(K3 例外, `rd.strict`), 不略過該項. 不收 CIDR、主機名稱、帶 port 者. 以 `net.BlockList` 比對位址(`192.0.2.5` 與 `::ffff:192.0.2.5`、IPv6 縮寫與大小寫視為同一), 只影響本判定, 取得與登錄之 IP 仍不改寫(R-IP-01).
  5. 信任邊界同 R-IP-01 規則 4(最外層代理須覆寫 `X-Forwarded-For`): `ipsTrusted` 比對者亦為該來源 IP.
  6. 無法判定而拒絕者須留紀錄: `srLog.error`, event `fun-getBlockedByConnIp`, `key` 為 `invalidIp`／`invalidTimeBlocked`／`readFailed`, 依原因各 10 秒至多 1 筆並帶 `suppressed`; 不記錯誤原文. 記錄失敗不影響判定.
  7. 兩條維運路由只清空行程內之計數, 不解除既有封鎖(`timeBlocked`); 解除誤封之步驟見〈流程_自動封鎖機制〉C2.
- **盤點指令**: `git grep -n -E "getBlockedByIp\(|getBlockedByConnIp\(|callApiByIp\(" -- server` → `getBlockedByIp` 之呼叫只在 `getBlockedByConnIp` 內; `getBlockedByConnIp` 之呼叫只在 `verifyConn` 與 `routeWrap`; `callApiByIp` 之呼叫只在 `verifyConn`.
- **測試**: `test/api-routeguard.test.mjs`(RG-02 路由 9 條 × 未封鎖／已封鎖／`ipsTrusted` 三態、RG-03 兩條路徑所得 IP 相同、RG-04 路由不計 IP 次數與受信任者不被自動封鎖)、`test/unit-ipsTrusted.test.mjs`(IT-O-001～002 啟動檢測、IT-P-001～005 判定與計次、IT-P-006～008 無法判定者之紀錄、限流與記錄失敗).

### R-ACCESS-01: 存取矩陣與路由矩陣須涵蓋實際註冊之全部入口, 漏列即測試失敗(2026-12-23 ss1529)

- **規則**: `test/api-accessmatrix.test.mjs` 之清單與執行中後端之實際入口須完全相符(多列、漏列皆失敗): 函數取自 `[sys:getFuncList]` 之回應(MX01), 路由取自伺服器之路由表(MX02). `test/api-routeguard.test.mjs` 之路由 × 封鎖狀態矩陣亦以路由表核對(RG-01). 新增 kpfun 函數或 HTTP 路由者須同時補兩份清單.
- **測試**: 即上列三案; 以獨立後端 `test/tools/srvChild.mjs` 執行, 不影響 11007.

### R-QKEY-01: 以使用端給定之欄位名查使用者, 欄位名須在白名單 `id / account / email / name`; 白名單外 reject 且不回顯; 查詢值之 log 一律遮罩(2026-10-20, 主控第 93 項 run02 裁示 2)

- **規則**:
  1. 單一擁有者 `server/procCore.mjs` 之 `getUserInfor(key, value)`: `key` 非字串或不在 `keysUserQuery`(`server/srLog.mjs` 匯出之 `['id', 'account', 'email', 'name']`, `maskKv` 同用)者 → `Promise.reject('invalidUserQueryKey')`, 不查資料庫. reject 值為固定 key(procLang 有 eng + cht), **不含 key 與 value 之任何內容**. 白名單以陣列比對(非物件鍵查詢): `constructor`、`__proto__`、`toString` 等一律在外.
  2. 順序: 檢查置於 `checkToken` **之後**(未授權者先得 `tokenExpired`, 不得藉此回應探測白名單); 且置於 `WWebSso` 兩個入口(HTTP `/api/getSsoUserInfor`、kpfun `getUserInfor`)之 `srLog.info` **之後**——被拒之查詢仍留稽核痕跡(記 `key` 與已遮罩之 `value`), `maskKv` 對白名單外欄位之遮罩因此仍可由真後端觀察(`api-srlog-noleak` LOG-003).
  3. HTTP `key=token` 在 `WWebSso` 上游分流至 `checkTokenAndGetUserByToken`, 不經欄位選擇器, 不受白名單影響; kpfun `getUserInfor` 無此分支, `key='token'` 屬白名單外 → 被拒(全庫無任何呼叫端以 kpfun 傳 `key='token'`).
  4. `procCore._getGenUserByKV` 的 `srLog.debug`(`userNotFound` / `userDuplicate`)之 `valueUser` 以 `maskKv(keyUser, valueUser)` 遮罩(2026-12-15 起 `email` / `name` 只給形狀, 見規則 6; 與同函式 console 一致〔🔁 2026-10-31 ADR-101 / R-LOG-01: 同函式 console 已改為不輸出查詢值, 只給型別; srLog 側維持本條〕); 內部呼叫端固定傳 `account` / `id`, 此為縱深防禦.
  5. 對外 helper(`getUserByToken` / `getUserByUserId` / `getUsersByToken`)之網址範本檢查改為「恰一個完整參數」比對: `src/fetchSsoMsg.mjs` 之 `hasUrlParam(url, name, value)` ——參數名之前須為字串起點或 `?` `&` `"` 空白、參數值之後須為字串終點或 `& # "` 空白(以參數分隔字元定界; `"` 與空白供單元測試以 `data:` 網址〔佔位符在 JSON 字串內、無 `?`〕模擬 SSO), 且同名參數恰出現一次. 原 `indexOf('key=token')` 子字串檢查使 `key=tokenVerify`、`xkey=token`、`token={sysToken}x` 皆通過; 初版(run02 前半)改以「前後不得為參數字元 `[A-Za-z0-9_.~%-]`」排除, 外審(minimax MM-C-01 / 02、agy-opus F-C1 / F-C2)指出仍通過 `key=token+`〔server 實得 `token `〕、`key=token;x`、`a=key=token`、`&amp;key=token`、路徑 `/key=token`、片段 `#key=token`、重複參數 `key=token&key=id` 等偽陽性, 改為分隔字元定界 + 恰一個.
  6. log 衛生(外審 minimax MM-B-01 / 02、MM-D-02 提出; 2026-12-15 依 R-LOG-03 / ADR-111 改寫): 使用端給定之欄位名 `key` 與識別欄之查詢值 `value` 寫入 `srLog` 前一律經 `srLog.mjs` 之 `logText`(wsemi `maskDiagText`: 換行與控制字元收斂為空白、雙向與格式字元換 `?`、超過 256 字元〔`LOG_TEXT_OPT`〕截斷並附 `...`; 短字串原樣; 非字串經 `getDiagShape` 只給形狀). `id` / `account` 之 `value` 原文記供追查(D6 可原文), **`email` / `name` 之 `value` 只給形狀 `(string)`**(D6), 非識別欄之值仍一律 wsemi `maskDiagToken`(規則 4). 站點: `WWebSso` 兩入口 `srLog.info` 之 `key`、`maskKv`(識別欄分支)、`procCore._getGenUserByKV` `srLog.debug` 之 `keyUser`. 測試: `unit-queryKey` QK-007(`valueUser` 經 `maskKv`)、QK-009(單行化限長與形狀)、SITE-QK-003(站點接線)、`api-consoleNoLeak` LOG-D6-03(兩入口之 email / name 只給形狀)、`api-srlog-noleak` LOG-005(長欄位名與長查詢值截斷). (2026-12-15 前之寫法: 控制字元置換為 `?`、超長附 `...(len=N)`、email / name 原文記; 行為差異見 README Upgrade Notes〈行為改變清單〉.)
- **理由**: 修前欄位名由呼叫者(系統管理者或具 `readUsers` 之應用系統金鑰)任意指定並直接作為資料庫選擇器鍵: ①誤用 `key=userId`(`users.userId` 為建立者主鍵欄)不報錯而查到建立者; ②可對憑證欄(`tokenVerify`、`password`)以值探測存在性; ③非識別欄之值可能即憑證, 需靠 log 遮罩補救(R-SEC-01). 全庫正式用法僅 `token`(上游分流)、`id`、`account`、`name`(srv.mjs 註解範例).
- **盤點指令**:
  - `git grep -n -E "checkTokenAndGetUserInfor|getUserInfor|_getGenUserByKV|getGenUserByKV\(" -- server` → 欄位名只在 `procCore.getUserInfor`(使用端給定)與內部固定常數呼叫(`account` / `id`).
  - `git grep -n -E "indexOf\('(key|token|value)=" -- src` → 應為 0(helper 範本檢查一律經 `hasUrlParam`).
  - 可執行版: `unit-queryKey` 之 `SITE-QK-001`(`getUserInfor` 先驗白名單後查庫、`keysUserQuery` 單一定義且與 `maskKv` 同源)、`SITE-QK-002`(`src/` 無 `indexOf('key=` 子字串檢查).
- **站點全集(2026-10-20)**:

| # | 站點 | 欄位名來源 | 判定 |
|---|---|---|---|
| Q1 | `procCore.getUserInfor`(`checkTokenAndGetUserInfor` 之唯一呼叫) | 使用端 | **已套**(單一擁有者) |
| Q2 | `WWebSso` HTTP `/api/getSsoUserInfor` 之 `key !== 'token'` 分支 | 使用端 `query.key` | **已套**(經 Q1; `srLog.info` 在前) |
| Q3 | `WWebSso` HTTP `key === 'token'` 分支 → `checkTokenAndGetUserByToken` | 固定語意(以權杖查) | 刻意不套(不經欄位選擇器) |
| Q4 | `WWebSso` kpfun `getUserInfor` | 使用端 `key` | **已套**(經 Q1; `srLog.info` 在前) |
| Q5 | `procCore._getGenUserByKV` / `getGenUserByKV` / `getGenUserByUserId` 之內部呼叫 | 程式常數(`account` / `id`) | 刻意不套(縱深防禦: debug 記錄遮罩, 規則 4) |
| Q6 | `src/getUserByToken.mjs` / `getUserByUserId.mjs` / `getUsersByToken.mjs` 之範本檢查 | 部署端網址範本 | **已套**(`hasUrlParam`, 規則 5) |

- **已知限制(外審 sol F-01、minimax MM-B-03 提出; 文件更正、程式不改)**: 規則 1 的「`key` 非字串 → `invalidUserQueryKey`」成立於 `procCore` 層(`unit-queryKey` QK-003). 對外兩入口(HTTP `/api/getSsoUserInfor`、kpfun `getUserInfor`)另有 run02 前即有之「入口一致性」守門 `_strictStr(token, key, value)`, 先於 `srLog.info` 與白名單: `token` / `key` / `value` 任一為空字串、陣列(Hapi 對重複 query 參數給陣列)或非字串者一律 `tokenExpired`、不留入口稽核紀錄. 對所有 `getSsoUserInfor` 輸入相同、未回顯值, 且 `api-getuserinfor` QK-A-006 守護此行為; 白名單 / `invalidUserQueryKey` 因此只對「字串、非空」之 `key` 於對外入口可見. README 同步載明.
- **修前紅 / 變異(2026-10-20 run02; 🔁 2026-12-15: 本段所稱之舊遮罩函數〔自寫之權杖、網址、文字遮罩〕已由 R-LOG-03 取代, 以下為歷史紀錄; 腳本 `tmp/ledger/mutate.mjs`、清單 `mutations-run02.mjs`, 暫存區可能已清, 依此重建; 全部以 sha1 核對還原)**: 修前紅——定稿測試對未改程式(run01 狀態): `unit-sourceIp` IP-U-010 / SITE-IP-002、`unit-queryKey` QK-002～004 / QK-007 / SITE-QK-001 / 002、`unit-external-helpers` HLPU-002b 共 9 案失敗(對照案 IP-U-011、QK-001 / 005 / 006 原即通過); api 層之修前紅等同下列 R2-M1 / M8(變異後之程式即修前程式). 變異 45 項(`R2-M1`～`M46` 含 `M6b`、缺 `M33` / `M34`; 其中 M25～M31 取自外審 sol 第 1 輪〔中途因額度用盡而結束〕已產出之存活變異, M35～M39 取自 agy-opus 之測試缺口 T1 / T3 並與 M20 / M21 / M27 / M28 / M32 隨 `hasUrlParam` 重設計重寫, M40～M46 對應 minimax 提出之 log 衛生與 console 守護; 其對應測試缺口皆已補; 最終程式上全部重跑)**全數轉紅**: 去 port——M1 移除 → IP-U-010 + IP-A-006 / 007; M2 移除 65535 上限、M3 版本與形式不比對、M6 / M6b port 位數不限、M7 括號形式可無 port → IP-U-011(M7 另 IP-U-002); M4 去後轉小寫 → IP-U-010 + SITE-IP-002; M5 去後不驗長度 → IP-U-002 / 011 + SITE-IP-002; M25 上限 `<` / M26 括號形式 port 0 被拒 → IP-U-010. 白名單——M8 移除 → QK-002 / 003 / 004 + SITE-QK-001 + QK-A-002 / 003 + LOG-004; M9 大小寫不敏感、M10 回顯欄位名、M12 以 `in` 物件鍵查詢 → QK-002 等 + QK-A-002; M11 置於 `checkToken` 前 → QK-005 + QK-A-004; M17 / M18 HTTP / kpfun 白名單置於 `srLog.info` 前 → LOG-003; M19 procLang 缺 key → QK-004. 遮罩——M13 / M14 / M29 debug 記錄不遮罩或誤用 `maskToken` → QK-007; M15 `maskKv` 恆原樣 → QK-007 + LOG-003; M16 `maskKv` 與白名單不同源 → SITE-QK-001; M30 / M31 info 記錄遮罩了 token 而非 value → LOG-003. helper——M20 / M21 前後界移除、M27 後界放寬含 sub-delim、M28 前界放寬含 `/ # ; : = +`、M32 不要求同名參數恰一個 → HLPU-002b; M22～M24 退回 `indexOf` → HLPU-002b + SITE-QK-002. 去 port 正規式錨點——M35 / M36(IPv4:port 去 `^` / `$`)、M37 / M38(`[IPv6]:port` 去 `^` / `$`)→ IP-U-011. 遮罩補充——M39 `maskKv` 對欄位名大小寫 / 空白不敏感 → QK-007. log 衛生(規則 6)——M40 `capText` 不截斷、M46 不置換控制字元 → QK-009; M41 `maskKv` 識別欄分支不經 `capText` → QK-009 + SITE-QK-003 + LOG-005; M42 / M43 兩入口 `srLog.info` 之 `key` 原值 → SITE-QK-003 + LOG-005; M44 debug 記錄 `keyUser` 原值 → QK-009 + SITE-QK-003; M45 console 不遮罩 `valueUser` → QK-008. **揭露兩處測試自身缺口(變異存活後補)**: ①LOG-003 初版斷言「記錄存在」讀取整個整點 log 檔(含歷次執行), 且遮罩形式只露前後字元與長度、歷次相同, 故 M17 / M18 / M30 / M31 存活——改以 `time >= t0` 過濾本次記錄並比對 maskToken 公式(`k=min(4,floor(n/8))`)後轉紅; ②外審 sol 以窄替身重放發現 IPv6 括號形式 port 0 / 65535、`%` / `~` 界字元、識別欄之 duplicate debug 記錄、info 記錄遮罩對象等測試缺口, 已補.
- **測試**: `test/unit-queryKey.test.mjs`(真實 `procCore` 工廠 + 記憶體資料表: 白名單內 4 欄可查、白名單外含原型鍵名 / 憑證欄 / `userId` / `isAdmin` / 空字串 / 非字串全被拒且不查庫、reject 值不含 key 與 value、未授權先得 `tokenExpired`、`_getGenUserByKV` debug 遮罩、站點守門)、`test/api-getuserinfor.test.mjs` 增案(真後端 HTTP + kpfun: 白名單外 `state=error` / `invalidUserQueryKey`、回應與 log 不含查詢值、白名單內仍可查、`key=token` HTTP 不受影響)、`test/api-srlog-noleak.test.mjs` LOG-003(探測改為斷言被拒且 log 仍遮罩)、`test/unit-external-helpers.test.mjs` 增案(`hasUrlParam` 邊界).

