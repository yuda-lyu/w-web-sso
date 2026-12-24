# 規則帳本(分冊: 輸入參數(opt)檢測)

本檔為規則帳本之分冊(2026-12-14 新增, 排程第 1165 項 ss1165, ADR-110); 總索引見 `rulebook.md`. 依據跨套件規格〈輸入參數之檢測機制〉: K3(給了而無效 → 預設; 安全相關鍵例外 → fail-closed 拋錯)、K4(檢測值即使用值, 轉換一次)、K9 / V20(訊息不回顯傳入值)、V4(`undefined`／`null` 視為未給; 須為一般物件; 只讀自身屬性; 非一般物件時一般鍵取預設、嚴格鍵拋 `invalid opt: must be a readable object`)、V11(每鍵只讀一次, 存取器拋錯視為無效)、B3(`y`／`n` 旗標).

### R-OPT-01: 對外 opt 一律經 wsemi `getOptReader` 讀取; 安全相關鍵給了而無效即啟動拋錯(2026-12-14, ADR-110)

- **規則**:
  1. 外部輸入之 opt(`WWebSso(…, optExt)` 與 `settings.json`; `srLog`、`getIgnoredOrmKeys`、`procLang`、`getUserByToken`／`getUserByUserId`／`getUsersByToken` 之 `opt`)一律經 `getOptReader` 讀取: 只讀自身屬性(不讀原型鏈)、每鍵只讀一次、轉換後之值即使用之值、訊息 `invalid opt.<鍵>: must be <描述>` 不回顯傳入值. 入口之 `settings` 與 `optExt` 合併走 `server/readOpt.mjs`(`mergeOpt` 只取自有鍵、`readOpt(tag, settings, optExt)` 回 `{ opt, rd }`); 上游 `checkOptRemoved` 以 lodash `get` 讀取(會讀繼承鍵), 傳入前以無原型物件包裝(`getIgnoredOrmKeys.mjs`).
  2. **嚴格之鍵(給了而無效 → 啟動拋錯; `undefined`／`null` 視為未給用預設)**:

     | 鍵 | 值域 | 預設 | 理由 | 測試 |
     |---|---|---|---|---|
     | `serverPort` | 整數 1～65535 或其數字字串(`rd.strictInt(…, { use: 'port' })`) | 11007 | 監聽埠與設定不符且無訊息; 驗證信回退網址取同值 | `unit-optStrict` SP-I／SP-V; `api-serverport` SP-001～007 |
     | `minExpired` | > 0 且 ≤ 1e8 分鐘之數值, 小數可(`rd.strictNum`) | 30 | 登入權杖有效期 | `unit-optStrict` NK-I／NK-V／NK-S／NK-N／NK-O |
     | `minForAccountLoginFailed`、`minBlockForAccountLoginFailed` | 同上 | 10、30 | 登入失敗之判準／封鎖時間 | 同上 |
     | `minForTokenCallApi`、`minBlockForTokenCallApi`、`minForIpCallApi`、`minBlockForIpCallApi` | 同上 | 10、30、10、30 | token／IP 呼叫之判準／封鎖時間 | 同上 |
     | `numForAccountLoginFailed`、`numForTokenCallApi`、`numForIpCallApi` | 1～1e9 之整數(`rd.strictInt`; `1.5`、`0.1` 拒) | 3、1000、10000 | 次數門檻; `0`、`Infinity` 使全封鎖或限流失效 | 同上 |
     | `ipsTrusted`(2026-12-23, ADR-113) | 陣列, 每項為 IPv4／IPv6 位址字串(`rd.strict`; `net.isIP`); 不收 CIDR、主機名稱、帶 port 者; 取副本使用 | `[]` | 略過無效項會使部署方以為已列入而仍被封鎖 | `unit-ipsTrusted` IT-O-001／002 |
     | `sizeMsg`(2026-12-23, ADR-114) | 正整數(數值, 單位位元組; 至安全整數), 數字字串亦拒(`rd.strict`) | 20971520(20 MB) | 資料通道單次請求本體之上限; 框架對無效值靜默改用 100 MB, 部署方會以為已收窄 | `unit-optStrict` SZ-I／SZ-V／SZ-N／SZ-D; `api-sizemsg` SM-01～04 |
     | `logNumKeep`(`srLog`) | 1～1e9 之整數或數字字串(`iseint`); `''`、`undefined`、`null` 視為未給 | w-syslog 預設 | 稽核 log 保留數; 無效值使 log 被清空或永不輪替 | `unit-optOwnProps` OP-L1～L7、OP-L3b(`Object.prototype.logFd` 被汙染時, 未給者仍用預設夾 `./logs`, 不用繼承值) |

     數字字串收下(`'30'`、`' 7 '`、`'1e3'`; `sizeMsg` 除外), `'0x10'`、`'0b11'`、`'Infinity'`、`'1,000'`、`''`、`true`、`[]`、`{}`、`NaN` 拒. 上界: 分鐘 1e8(換算毫秒遠小於 `Date` 極值)、次數 1e9; 分鐘類保留小數(`test/api-sourceip.test.mjs` 以 `minForIpCallApi: 0.1`). 嚴格檢測**先於任何資源之建立**(`srLog` 之 w-syslog 於初始化即建夾並啟動背景寫檔; 測試 NK-N). **預設值守門**: 十個數值鍵與 `serverPort` 之預設只流向下游內部參數、建構階段無對外觀察點, 故以 `unit-optStrict` NK-D 掃描 `server/WWebSso.mjs` 原始碼, 逐鍵核對「讀取處之預設」「JSDoc 之 `[optExt.<鍵>=…]`」與本表一致(各恰出現一次); 改任一預設須同改三處.
  3. **一般鍵**(`webName`、`webDescription`、`webLogo`、`webKey`、`language`、`siteUrl`、`verifyBaseUrl`、`pathTemplate`、`kpLangExt`、`cleanKp*ForIps`／`ForToken`、`allowUserRegistration`(僅 `true` 開啟)、`userLogo`、`subfolder`、`logFd` 等): 無效退回預設且不拋錯(K3).
  4. **列舉鍵**: `showLanguage`、`showModeEditUsers`、`modeEditUsers`、`showModeEditTokens`、`modeEditTokens`、`showModeEditIps`、`modeEditIps` 以 `rd.enum(…, ['y','n'])`(預設 `n`); `mappingBy` 以 `rd.enum(…, ['id','email','name'])`(預設 `email`).
  5. **範圍外(內部交接物件, 非外部輸入, 不經 `getOptReader`)**: `hashPassword` 之 `opt.mode`、`lockSave` 之 `opt.errKey`、`staLogsCore` 之 `opt`(`fdLog`、`timeNow`、`useCache`、`scanFiles`、`srLog`; 由 `procStaInfor` 組裝, `timeNow` 另有 1970～2100 檢測)、`procCore` 內部 `opt`(`recheckUser`、`verifiedUser`、`withUser`、`includeAppUser`、`operatorId`、`optClient` 等由本套件自行組裝)、`srEmail` 之 `get(st, …)`(`st` 為入口驗證後組成之物件; 其引數檢測見 R-OPT-05)、`procProtect` 之 `get(oip, …)`(資料庫列)、`src/plugins/mUI`、`src/plugins/submitGuard`、`src/fetchSsoMsg` 之同源內部 opt.
- **理由**: 原入口以 lodash `get` 讀取: 讀得到繼承鍵(原型汙染可注入設定)、同一鍵多讀、`optExt` 非物件時取值不一; `serverPort` 無效靜默改 11007、十個數值鍵透傳使限流與有效期靜默失效(`'Infinity'`、`'0x10'`、`0`、負值). 見 ADR-110.
- **盤點指令**(於 repo 根; 新檔入版控前加 `--untracked`):
  - `git grep -n --untracked "from 'wsemi/src/getOptReader.mjs'" -- server src` → 7 筆: `server/readOpt.mjs`、`server/srLog.mjs`、`server/getIgnoredOrmKeys.mjs`、`server/procLang.mjs`、`src/getUserByToken.mjs`、`src/getUserByUserId.mjs`、`src/getUsersByToken.mjs`(`WWebSso.mjs` 經 `readOpt.mjs`).
  - `git grep -n -E "\bget\((opt|optExt)\w*," -- server/WWebSso.mjs server/srLog.mjs server/procLang.mjs server/getIgnoredOrmKeys.mjs src/getUserByToken.mjs src/getUserByUserId.mjs src/getUsersByToken.mjs` → 0.
  - `git grep -n -E "rd\.(strictInt|strictNum)\(" -- server/WWebSso.mjs` → 11 筆(`serverPort` ＋十個數值鍵), 全部早於 `srLogInit(opt)`.
  - `git grep -n -E "rd\.strict\(" -- server` → 3 筆: `WWebSso.mjs` 之 `ipsTrusted`、`sizeMsg`(皆早於 `srLogInit(opt)`), `srLog.mjs` 之 `logNumKeep`.
  - 範圍外全集: `git grep -n -E "get\((opt|optExt|settings|st|oip)\w*, " -- server src` 之結果去除上列已套檔後, 應只剩本條第 5 項所列.
- **站點全集(2026-12-14)**: 已套 — `WWebSso.mjs`(入口: 11 嚴格鍵、7 `y`／`n` 旗標、`mappingBy`、`language` 與其餘一般鍵)、`srLog.mjs`(`logNumKeep`)、`getIgnoredOrmKeys.mjs`、`procLang.mjs`(四鍵)、`src/getUserByToken.mjs`／`getUserByUserId.mjs`／`getUsersByToken.mjs`(`funConvertUser`, 一般鍵); 刻意不套 — 本條第 5 項. 測試: `unit-optStrict`(54)、`unit-readOpt` RO-001～011、`unit-optOwnProps` OP-L／OP-G／OP-P 各 7、`unit-isPlainObjCorpus` PO-*(`isPlainObj` 與 lodash `isPlainObject` 之語料對照: 僅已撤銷 Proxy 不同)、`unit-helperOpt` HOP-1～8(三支 `src` helper; HOP-8 於 `opt.debug` 為 true 且 `funConvertUser` 給了而非函數時, 釘住警告之固定詞彙〔函數名為 tag、鍵名、期望描述與預設值描述〕且不含傳入之值; 這幾項只出現於警告, 其餘案觀察不到)、`api-optNormalize` ON-001～006(七個 y/n 旗標各給一種無效值皆退為 `n`、皆 `'y'` 原樣; ON-006 `subfolder: 7` 時產生之 `dist/index.html` 資源網址為 `/js/…`)、`api-serverport` SP-001～007.

### R-OPT-02: 註冊 email 格式一律經 wsemi `isEmail`; 含標記之輸入維持 `htmlMarkupNotAllowed`(2026-12-14, ADR-110, ADR-081)

- **規則**: `createUser` 之 email 判定為 `!isestr(email) || (!isEmail(email) && (email.length > 254 || clearXSS(email) === email))` → `userRegistrationEmailFormatInvalid`; 含 HTML 標記且長 ≤254 者(`isEmail` 會先拒, 但 `clearXSS` 會改寫)不於此關回格式錯誤, 沿用其後 `[account, name, email].some((v) => clearXSS(v) !== v)` 之 `htmlMarkupNotAllowed`(與 account／name 同一個鍵, ADR-081); 長 >254 者先擋, 使 `clearXSS` 只作用於有界輸入. 不得自寫 email 正規式.
- **理由**: 原 `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` 之分隔符可省略, `'a@'` 接 n 個 `.` 再接空白為二次方回溯(實測 n = 60000 約 1.5 秒; 1 MB 約 7.6 分鐘), 且放行 `a@b..c`、`a@b.c`、超長輸入; 僅 `allowUserRegistration=true` 時之公開註冊入口可達, 請求大小上限當時為通訊層預設 100 MB(2026-12-23 起 20 MB, ADR-114).
- **盤點指令**: `git grep -n -E "isEmail|\[\^\\\\s@\]|split\('@'\)|includes\('@'\)|indexOf\('@'\)" -- server src` → `server/procCore.mjs`(import、一處判定與註解)、`src/components/LayoutContentUsers.vue`(後台編輯器本即用 wsemi `isEmail`, 不動); 前端註冊與重寄表單(`PageLogin.vue`)只判非空, 格式以伺服端為準; `resendVerifyEmail` 只判非空字串並以相等查詢, 無格式正規式. `git grep -n -E "\.test\(|new RegExp" -- server src` 其餘 13 行皆為線性之固定樣式(路徑前綴、`^\d{4}-`、`^key[A-Za-z0-9]+$`、密碼政策字元類等, 皆非 email、無巢狀量詞).
- **站點全集(2026-12-14)**: 已套 1 處(`createUser`); 他處無 email 正規式. 測試: `unit-registerEmail` EMAIL-*(格式全集含 [舊放行] 項、回應鍵、含標記者維持 `htmlMarkupNotAllowed` EMAIL-X1～X3、含標記者之全長界線(254 碼不於 email 關卡攔下、255 碼以格式錯誤攔下) EMAIL-X4、回溯形狀之長度閘與耗時上限 EMAIL-R).

### R-OPT-03: 對外查驗用之秘密值(權杖、密碼、識別 token)之比對一律 timing-safe(2026-12-14, ADR-110)

- **規則**: 呼叫端所帶之秘密值與設定或庫內之秘密值比對時, 以 `timingSafePasswordEqual`(`server/procCore.mjs` 匯出; `crypto.timingSafeEqual`; 兩者須為字串, 長度不同直接判不符, 只洩漏長度)或 `hashPassword` 之 `verify`(`timingSafeEqual`); 不以 `===`／`!==`／`includes` 比對.
- **站點全集(2026-12-14; 盤點指令: `git grep -n -E "(===|!==)" -- server src` 逐筆看比較雙方, 另 `git grep -n -E "timingSafe" -- server src`)**:

  | 站點 | 比對雙方 | 是否秘密 | 處置 |
  |---|---|---|---|
  | `WWebSso.mjs` `/api/cleanKpIpCallApi` 之 token 比對 | 呼叫端 `token` 對設定 `cleanKpIpCallApiForToken` | 是 | **已改** `timingSafePasswordEqual`(原 `!==`) |
  | `WWebSso.mjs` `/api/cleanKpAccountLoginFailed` 之 token 比對 | 呼叫端 `token` 對設定 `cleanKpAccountLoginFailedForToken` | 是 | **已改** 同上 |
  | `hashPassword.mjs` 之 verify | 輸入密碼之雜湊對庫內雜湊 | 是 | 原本即 `length` 先擋後 `crypto.timingSafeEqual`, 不動 |
  | 登入 token 查驗(`checkToken` 等) | 以 token 為鍵查詢資料庫 | 是 | 非 JS 字串比對(資料庫索引查詢), 不適用 |
  | `procCore.mjs` `password !== confirmPassword`(註冊) | 同一請求之兩個欄位 | 否(同一提交者自己之輸入互比, 無對照之秘密) | 保留 |
  | `procCore.mjs` `get(t, 'token', '') === exceptToken`(列出本人其他權杖時排除本次權杖) | 庫內各列 token 對已通過驗證之呼叫者自己之 token | 否(呼叫者已持有此 token, 且不可自選任意猜測值——須先通過驗證) | 保留 |
  | `procCore.mjs` `get(u, 'password', '') !== get(vu, 'password', '')`(`recheckUser`: 鎖內新鮮列對鎖外已驗證之列) | 兩個皆為伺服端自庫內取得之密碼雜湊, 無任何一側由呼叫端提供 | 否(無攻擊者可控之一側, 回應時間不隨攻擊者輸入而變) | 保留 |
  | `procCore.mjs` `_checkToken` 之 `tokenLookup.select(token)`(`server/tokenLookup.mjs`; 命中時 `r.token === token`, 未命中走 `tokens.select({ token })`) | 以呼叫端 token 為鍵之對照表(Map)雜湊查找或資料庫全表比對(UUIDv7, 128 位元亂度) | 是 | 鍵查找後之字串相等(以呼叫端值取到對應列才比對, 不逐位暴露未知秘密); 既有設計取捨(同處註解), 不適用 |
  | `srLog.mjs` `token === undefined \|\| null \|\| ''` | 空值判斷 | 否 | 保留 |
  | `PageLogin.vue`／`PageUser.vue` 之密碼確認 | 同一表單兩欄位(瀏覽器端) | 否 | 保留 |
  | `users.mjs` `isForceChangePw !== 'y'` 等旗標比較 | 固定旗標 | 否 | 保留 |

  測試: `unit-tokenCompare` TC-1～7(比對函數本身: 相等、同長不同、長度不同、多位元組、非字串、空字串、與 `!==` 接受集合相同)、TC-8(暫換 `crypto.timingSafeEqual` 為記錄用替身, 證明等長時確實經該函數比對、其回值決定結果, 不等長與非字串不呼叫; 防「內部改回 `===`」而輸出相同之變異)、TC-S1～S4(`WWebSso.mjs` 結構守門: 兩路由各以 `timingSafePasswordEqual` 比對共 2 處、無 `===`／`!==` 直接比對、具名匯入自 procCore、比對前先擋設定值為空); `api-cleanKpToken` CT-0～5(真後端之兩個維運入口: 正確 token 通過、各種錯誤 token 回固定錯誤且不含設定之 token、缺／空／重複參數、錯誤嘗試後正確 token 仍通過)。

### R-OPT-04: 取錯誤文字一律 wsemi `getErrorMessage`; `checkUserPassword` 對無法判讀之拋錯 fail-closed(2026-12-14, ADR-110)

- **規則**: 需要錯誤文字處(`createUser` 辨識帳號／email 重複鍵、`staLogs` 逐檔錯誤、`checkUserPassword`)用 `getErrorMessage(err)`(永不拋錯; 字串回自身、有 `message` 之物回其訊息、無 `message` 之物件回 JSON 文字、空訊息或 `undefined` 回 `''` 而由呼叫端補固定字串 `'unknown error'`); 不用 `err.message`／`String(err)`(對無原型物件拋 `TypeError`; 對空訊息得 `undefined`／`''`).
  - `checkUserPassword`: 捕捉到之錯誤文字須符 `^key[A-Za-z0-9]+$`(`isUserPw` 之政策鍵)才原樣回, 其餘(無訊息、字串拋出、內部錯誤文字)一律回固定鍵 `keyInvalidPassword`(使無法判讀之拋錯視為不通過, 且不把內部錯誤文字經 key 回給前端, K9). 原寫法 `err.message` 為 `undefined`／`''` 時被當成通過(fail-open; `isUserPw` 目前只拋帶 key 之 Error, 屬潛在缺陷).
  - `staLogsCore.scanFiles` 之 catch 回 `{ name, ok: false, err: getErrorMessage(err) || 'unknown error' }`, 單檔拋出無 `message` 之物不中斷其餘檔.
- **盤點指令**: `git grep -n -E "err\.message|String\(err\)|\.message\b" -- server src` 逐筆確認非用於「取未知拋出物之文字」(其餘為自建 `Error` 之固定訊息或測試專用).
- **測試**: `unit-checkUserPassword` CP-1／CP-2／CP-F*(含拋出字串 `'keyLimCommonPassword'` 者: 接進 key, `err.message` 對字串為 `undefined`)、`unit-staLogs-scanErr` SCERR-1～、`unit-registerEmail` 〈唯一性檢查拋出無法判讀之值〉 ERRMSG ×5(`users.select` 拋出無原型物件／`null`／無 `message` 之物件／空訊息之 `Error`／不含重複鍵之字串時, `createUser` 以該拋出物原樣 reject, 不被改成 `TypeError`、不誤判為帳號或 email 已存在; 修前僅無原型物件案紅).

### R-OPT-05: `srEmail` 引數檢測訊息為固定詞彙(2026-12-14, ADR-110, K9／V20)

- **規則**: `invalid srcEmail|srcHost|srcName|emTitle|emContent: must be a non-empty string`、`invalid srcPort: must be a positive integer`、`invalid toEmails: must be a non-empty string or a non-empty array`; `invalid srcPW` 維持原詞彙; 訊息不內插傳入值. `srcPort` 之範圍檢測(1～65535)另案(排程第 973 項), 本規則不含.
- **測試**: `unit-srEmailMessage` SM-I／SM-V／SM-S(特徵碼不外洩).
