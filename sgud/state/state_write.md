# 現況: 寫入與存檔

本檔由 `state.md` 依類型分出(2026-12-23; 只搬移、未改寫): 多人同時編輯之寫入契約、改密碼後之 session 處置、清單存檔之列檢查、信件置換值. 索引見 `state.md`.

## 第 111 項: 多人同時編輯之寫入契約(第二波已實作, 2026-10-23 sso-run01)

- **第一步「盤點輪」(2026-10-22)**: 成果在 `sgud/rule/rulebook_concurrency.md`——19 個 server 寫入站點 + 4 個離線站點全數歸類、三表逐欄三分類、寫入契約、現存缺陷實證(E1、X1~X8)、第二波規劃.
- **第二波「實作輪」(2026-10-23)已完成**: ①19 個站點全數取表鎖(`[tokens, users]` 同鎖撤銷、`createUser` 唯一性檢查在 users 鎖內)並經 `procOrm + mustExist` 只改不增; ②`updateTabItems` 重寫(新鮮讀取 → 驗證 → `compareBaseline` → 差異 → 寫入 → 撤銷; 刪除集合 = 基準內 − 送出; 只寫契約 `fields`; 伺服器專有欄位取庫內值); ③tokens 選項 P; ④ips 同; ⑤稽核欄(`userIdUpdate`、`keepUserId`、`system`); ⑥前端三清單頁自算基準、拒收保留草稿並提示重新載入、成功後重拉; ⑦不帶基準之寫入本 major 照舊允許(鎖 + 只改不增 + 專有欄位不採信), **下一 major 起後台須帶基準**(README Upgrade Notes); ⑧T3 `getUsersList` 不再回傳 `tokenVerify`; ⑨拒收鍵映射為自有語系鍵 `saveStale / saveRowNotFound / saveBaselineFormat`.
- 規劃與實作之差異、V1~V14 對應、缺陷 → 測試、變異驗證 41 / 41、改動範圍 → 測試檔: 見 `rulebook_concurrency.md`「第二波實作結果」; 取捨見 ADR-091; 流程見 `spec/流程_多人同時編輯.md`.
- **未做 / 後續**: 第 113 項(users 外部匯入管道, 依 `from` 範圍與 `srcKey` 差異同步; R-IMPORT-01)——其 V2 之 I1 同 `srcKey` 重送待該項補; 下一 major 把「不帶基準」改為拒收.

## 第 117 項: 改密碼後之 session 處置; 第 116 項: 清單 redir 檢查範圍(已實作, 2026-10-23 sso-run04)

- **117(R-SESS-01 / ADR-093, 取代 ADR-009)**: `server/procCore.mjs` 新增 `revokeSessionTokensLocked(userId, exceptToken)`(只撤 `isApp !== 'y'`; 與刪除 / 停用 / 封鎖用之 `revokeTokensByUserIdLocked` 分開); `checkTokenAndChangePassword`(保留 `token`、撤銷其餘 session)與 `adminResetUserPassword`(撤銷目標全部 session)改取 `['tokens', 'users']` 鎖、驗證通過後先撤銷後寫密碼(撤銷失敗整體拒絕、密碼不變; 寫入失敗則 session 已撤銷〔fail closed〕). 改密碼入口全集僅此二站點; 無「忘記密碼」入口. app 權杖可呼叫 `changeUserPassword`(作用於其擁有者、須舊密碼)為既有行為未改, 其呼叫時該使用者全部 session 撤銷.
- **116(R-VAL-02 / ADR-094)**: `src/usersRedirCheck.mjs`(新, 純函式)+ `LayoutContentUsers.vue`(`redirOrig` 與 baseline 同快照、`errItemsByRedir` 改經模組、儲存格警示改以列主鍵 `cellRedirErr`); modal 文字與 E2E-007 / E2E-008 標準圖不變; 新案例 E2E-016 與 4 張新標準圖.
- **待裁示選項(已入報告, 未改)**: ①自助註冊是否給預設 redir(需決定站台網址與既有資料遷移); ②被攔下之 modal 是否指出列帳號(會重產 E2E-007-2 / E2E-008-2 共 4 張既有標準圖).

## 清單存檔 rows 元素層級檢查(2026-11-12 ds-sso; wsemi 1.9.58 `dtmapping` / `ltdtmapping` 行為改變之下游處置; ADR-081 補記 / R-VAL-01)

- **現況: 已做, 未發布**. `server/procCore.mjs` `updateTabItems` 於 `isarr(rows)` 之後、`ltdtmapping` 之前、取鎖與任何寫入之前, 檢查 rows 每個元素為非空物件(`iseobj`; 稀疏陣列之洞視為無效), 不符整次拒收 `invalidRows`(訊息不帶輸入值; 不另記 `srLog.warn`, 同 ADR-081 決策 6, kpfun 包裝已記 key). 其餘行為(含非陣列 rows 之處置)不變.
- **實測前提(新舊版 wsemi 皆同)**: 僅含單一無效元素之陣列(`[null]`、`[{}]`、`['']`、`[[]]`)會被 `ltdtmapping` 內 `isearr` 守門化為 `[]`, 直呼 procCore 時三清單可被清空(users 全刪並撤銷 session 權杖、tokens 刪光應用系統金鑰列、ips 全刪); 多元素時無效元素由 `ckKey('id')` 回 `invalidRows`(新舊版一致). 經 RPC 不可達(`server/WWebSso.mjs` 三個存檔入口先守門), 前端三頁送出之列皆為表格資料列.
- 規則帳本: `rulebook_orm.md` R-VAL-01 規則 2 與「元素層級站點全集」(`ltdtmapping` / `dtmapping` / `ltdtDiffByKey` 外部輸入站點 1 處已套、其餘不可達).
- 測試: `unit-ormWriteFail` A21b(57 格)、A21c; `api-saverows` SAVEROWS-A-001～004. 驗證與變異見「最近一次驗證」.
- 待辦(主控): README〈Breaking changes〉條文(見該輪修正報告)隨發布加入; e2e 由主控於發布前之全套閘門跑(改動範圍 → e2e 檔見 `rulebook_test.md`: `server/procCore.mjs` 之 `updateTabItems` 列).

## 信件置換值逐字代入; api 層快照比對等來源 IP 登錄(2026-11-12 ds-sso2; R-VAL-03 / R-TEST-SNAP-01; 排程第 425 項)

- **現況: 已做, 未發布**(與 ds-sso 之未提交改動同工作樹、同窗發布).
- **信件置換值(R-VAL-03)**: `server/procCore.mjs` `renderEmailText`(註冊驗證信、重寄驗證信、變更密碼通知信、重設密碼信共用)之替換值改以函數回傳(`replaceAll(token, () => 值)`), 信中之值逐字等於 `htmlEscape` 之結果; 修前 `$&`、`$'`、`` $` ``、`$$`、`$<x>` 被展開, 隨機新密碼含 `$` 且其後字元經跳脫成 `&…;`(如 `$>` → `$&gt;`)時信中密碼與資料庫不同(收信者無法登入). 前端 `LayoutContentUsers.vue` 之確認文字 `{account}`、成功訊息 `{email}` 同修. 站點全集(`server/`、`src/`)由 `unit-replaceSites` 守護, 其餘站點為數字 / 固定字元集 / 常數 / 部署方設定文字(wsemi `replace` 4 處, 列回饋), 見 `rulebook_orm.md` R-VAL-03. 測試: `unit-emailRender`(6)、`unit-replaceSites`(4)、`unit-ormWriteFail` B4(原偶發紅, 以 settings 策略模擬修前約 0.6% / 次, 修後 0 / 20000). 已知限制: 置換為逐鍵依序, 值內含後面鍵之置換符仍會被展開(未變).
- **api 層快照比對(R-TEST-SNAP-01)**: `api-concurrency` CC-A-021 之「零寫入」誤判成因為後端 `ipDetectNew` 計時器(`server/procProtect.mjs:929-980`, 每 2 秒)於 `resetToBaseSeed` 清空 ips 後把本機 IP `127.0.0.1` 補回(`userIdUpdate: 'system'`), 落在兩次快照之間. 修: 新增 `test/tools/api-clientIp.mjs` 之 `awaitClientIpRegistered()`(輪詢至該 IP 的 ips 列出現, 可觀察條件, 逾時拋錯), `api-concurrency` 與 `api-saverows` 之 `snapshot()` 及 ips 載入前先呼叫; 比對仍為完整三表. 量化與變異見該輪修正報告(修前 3 / 150 與 2 / 150、極端視窗 6 / 6, 修後 0 / 100 與 0 / 6; 變異: 拒收前多寫 tokens 列或系統戳記之 `127.0.0.1` ips 列, CC-A-021 皆轉紅).
- 待辦(主控): e2e 由主控於發布前之全套閘門跑(改動範圍 → e2e 檔見 `rulebook_test.md`: `renderEmailText` / `LayoutContentUsers.vue` 之列); README〈Upgrade Notes〉已加兩節(Breaking changes〈存檔 rows 元素層級檢查〉、〈信件內文之置換值逐字代入〉).
- 對 wsemi 之回饋 #3(`replace` 字串替換值之特殊樣式)與全域技能回饋 #4 見 `sgud/feedback/feedback.md`.
