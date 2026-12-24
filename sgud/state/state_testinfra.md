# 現況: 測試基礎設施

本檔由 `state.md` 依類型分出(2026-12-23; 只搬移、未改寫): e2e 分組多開、自動換埠、等待條件、開發伺服器之 proxy. 索引見 `state.md`.

## 功能現況

| 功能(`spec/流程_*.md`) | 現況 | 規則帳本條目 | 測試檔(分層見 `rulebook_test.md`「spec → 測試檔對照」) |
|---|---|---|---|
| e2e 等待條件事件化(第 389 項, 2026-11-23 tws1; ADR-108 / R-E2E-WAIT-01) | **已做**: E2E-008 以輪詢連線層真實判定(`waitIpUnblocked`)取代固定 12 秒, `goto` 不再以 `networkidle` + 15 秒固定上限當閘(同根 4 處一併改); 修前於 6 個 CPU 壓力行程下 20/20 綠(重現不出), 請求延遲 9 秒舊碼 0/4、新碼 4/4; 回報「已緩解、未證實根除」 | R-E2E-WAIT-01(`rulebook_test.md`) | `e2e-autoblock`(18); 負載探測 `spec/evidence/tws1-20261123/probe389*` |
| e2e 全套多開(測試基礎設施; 排程第 302 項, 2026-11-04 ws302) | **已導入**: `test/tools/e2eShard.json` + `E2E_PORT_OFFSET` / `resolveE2ePort` 接線(`e2e-setup.mjs`、`run-e2e-isolated.mjs`、`vue.config.js`); 全套 = `node tools/full-suite.mjs <套件根>`(非 e2e 在正式目錄單一 mocha、e2e 以 `shardE2e` 5 組多開); `officialOnly` 5 檔(畫面含埠); 未設 `E2E_PORT_OFFSET` 時行為與導入前相同, `npm test` 不變. 實測耗時與待辦見下〈第 302 項〉 | R-E2E-SHARD-01(`rulebook_test.md`) | `test/tools/e2eShard.json`(設定,非測試檔); 全套 `full-suite.mjs` |
| e2e 單開自動換埠(測試基礎設施; 排程第 309 項, 2026-11-05 ws309) | **已導入**: 基準埠 11007 / 8080 被他人占用時整組位移、只殺身分已確認屬本實例者(runner 與服務管理器)、畫面含埠 5 流程 16 張由比對端覆蓋(標準圖 0 變動)、前端 dev server 就緒後核對實際埠; 沒有占用時埠與行為與導入前相同. 細節與驗證見下〈第 309 項〉 | R-E2E-PORT-01(`rulebook_test.md`) | `unit-e2ePortReserve`(17)、`unit-e2ePortOverlay`(12); 15 個 e2e 檔 `compareBuf` 接線 |
| dev server `/api` proxy 重用連線(測試基礎設施; 排程第 324 項, 2026-11-07 ss324) | **已做**: `vue.config.js` 之 proxy 帶 keep-alive agent(原 http-proxy 預設每請求新開連線並送 `Connection: close`, 兩段各留 TIME_WAIT); 分拆 e2e 之 TIME_WAIT 峰值 17,979 → 407; 細節見下〈第 324 項〉 | R-E2E-PROXY-01(`rulebook_test.md`) | `unit-devProxyKeepAlive`(3) |

## 第 302 項: e2e 分組多開(2026-11-04 ws302; R-E2E-SHARD-01)

- **現況**: 已導入(見功能現況表). 改動: `test/tools/e2eLib.mjs`(轉出 `resolveE2ePort`)、`e2e-setup.mjs`(基準埠常數、`baseUrl` / `apiUrl` 與服務埠經 `resolveE2ePort`; 位移時 `genTempSettings` 先注入 `serverPort` / `verifyBaseUrl` / `siteUrl`、`argsOf`; 前端位移時 `-- --port <port>`; 兩個 `spawn` `windowsHide`)、`run-e2e-isolated.mjs`(`BACKEND_PORT`)、`vue.config.js`(proxy 目標)、新增 `e2eShard.json`; 依賴 `w-package-tools-e2e ^1.0.20`(主控已升). 未動 `src/`、`server/`、`srv.mjs`、`settings.json`、標準圖(`git status test/pics` 空)、`npm test`.
- **officialOnly 5 檔**(畫面含埠, 只能跑組 0): `e2e-adduser`、`e2e-modifyuser`、`e2e-login`、`e2e-logout`、`e2e-autologin`——使用者清單 / 使用者資訊頁之「Redirect」顯示 `redir`(`${baseUrl}/?view=…`), 標準圖含埠數字(adduser 4 張、modifyuser 6 張、login 2 張、logout 2 張、autologin 2 張); 導入清單原寫「sso 無須 officialOnly」與實況不符. 其餘 10 檔位移 100~400 後與標準圖 RGBA 逐像素相同(除既知 (60,47) 單點漂移).
- **實測**(全套 = `full-suite.mjs`; 機器同時有他套件之測試排隊 / 執行): 第 1 次(預設分組)GREEN——`rest` 785 passing(`unit-*` + `api-*`, 正式目錄, 單一 mocha 約 7 分)、e2e 290 passing / 0 failing / 0 pending, 5 組耗時 48.3 / 18.3 / 16.2 / 12.3 / 13.9 分(牆鐘 48.3 分; 單一序列約 100~116 分); 第 2 次(以第 1 次實測耗時分組)**未跑完**: `rest` 785 passing / 0 failing; e2e 之組 1~4(10 個非官方檔, 170 案)全過, 各組檔耗時合計 13.7 / 16.2 / 14.5 / 15.6 分(第 1 次 18.3 / 16.2 / 12.3 / 13.9, 較平均), 組 0 於 41 / 120 案(0 失敗)時因單次執行時限(4 小時)由 ws302 終止, 其 5 檔與第 1 次相同(第 1 次全過), 補跑與否待主控裁示(見〈最近一次驗證〉末條). 牆鐘受組 0(officialOnly 5 檔實測合計 48.3 分)限制, 其餘 4 組僅 12~18 分, 無法再平均; 想進一步縮短須把含埠之標準圖改為不依賴埠(見待辦).
- **待辦 / 觀察**: ①組 0 瓶頸: 5 個 officialOnly 檔中含埠之圖僅 16 張(adduser 4、modifyuser 6、login 2、logout 2、autologin 2), 若把這些案例拆到獨立檔(或另案決定不顯示含埠之 redir 欄文字)則 officialOnly 可縮至 1~2 檔、牆鐘可降至約 20 分; 屬測試重構(不改案例語意、標準圖不變), 未做, 待主控 / 使用者裁示. ②`api-ormdiag`(11307)、`api-consoleNoLeak`(11309)、`unit-*`(11397~11399)之固定埠與多開實例之後端埠(11307 為第 3 組)重疊, 非 e2e 與多開 e2e 不得同時跑(`full-suite.mjs` 兩段依序已保證). ③工具之記憶體守門依開跑時 `os.freemem()` 降組數(他套件之測試同時跑時曾見 1.66 GB 可用而計畫降為 1 組); 全套於 `--lock-exclusive` 下開跑, 實測 5 組皆起.

## 第 309 項: e2e 單開自動換埠(2026-11-05 ws309; R-E2E-PORT-01, ADR-104)

- **現況**: 已導入(見功能現況表). 改動: 新增 `test/tools/e2ePorts.mjs`(基準埠單一定義＋`reserveE2ePorts`)、`test/tools/e2ePortOverlay.mjs`(畫面含埠覆蓋); `e2e-setup.mjs`(自 `e2ePorts` 取基準埠、服務管理器帶 `reservation`、前端 dev server 輸出 pipe＋就緒後核對實際埠、截圖登記含埠區域＋`portCompareBuf`、後處理包裝延用區域、位移實例產製標準圖之守門)、`run-e2e-isolated.mjs`(`killPortListeners` → `reservation.killOwnListeners`, 遇他人占用 / 查不到即中止)、`e2eLib.mjs`(轉出 `reserveE2ePorts`, 移除 `killPortListeners`)、15 個 `e2e-*.test.mjs`(各 +`compareBuf: portCompareBuf` 與匯入, 共 3 行)、`api-serverport.test.mjs`(位移時略過)、歷史證據腳本 `spec/evidence/2026-10-25-sysfuncs/scripts/rerun.mjs`; 新增 `unit-e2ePortReserve`、`unit-e2ePortOverlay`. 未動 `src/`、`server/`、`srv.mjs`、`settings.json`、`vue.config.js`、`e2eShard.json`、`package.json` 版本、標準圖(`git status test/pics` 空)、`CLAUDE*.md`.
- **驗證**(證據夾與數字見報告 `ws309-修正報告.md`): 修前以真實占用者對現況碼跑紅——占 11007 跑 `e2e-init` 10 passing / 離開碼 0 但占用者被殺; 占 8080 跑 `e2e-logout` 沿用占用者之服務(打到 19 次, 多案逾時); 逐檔 runner 於第一檔前即殺占用者. 修後同情境全綠、整組位移 `[11107, 8180]`、占用者 PID 不變且仍回應、被測碼打到 0 次. 位元組級等價(基準埠 vs 位移埠, 38 張): 16 張含埠圖覆蓋後與基準圖差異 0 且全落在覆蓋矩形內. 最近一次全套(2026-11-05 ws309 凍結碼, `full-suite.mjs`): **GREEN 1104 passing / 0 failing / 0 pending**——`rest` 814(含新增 29 案)、e2e 290(組 0 基準埠 120、組 1~4 位移 100~400 共 170); `test/pics` 0 變動; 變異測試 30/30 擊殺.
- **officialOnly 已移除(2026-11-05, 主控裁定)**: 畫面含埠之 16 張已由比對端覆蓋「:埠」處理且驗過位元組級等價, 5 檔不再綁組 0; `durations` 改用當日實測值重分組. 移除前組 0 約 50 分、其餘 4 組 16~18 分; 移除後實測見下一次全套紀錄. 上方兩條 officialOnly 敘述為移除前之歷史.
- **已知限制**: 見 `rulebook_test.md` R-E2E-PORT-01 規則 9.

## 第 324 項: dev server proxy 重用連線(2026-11-07 ss324; R-E2E-PROXY-01, ADR-105)

- **現況**: 已做. 改動: `vue.config.js`(+7 行: 模組層 `new http.Agent({ keepAlive: true })`, `/api` proxy 帶 `agent`); 新增 `unit-devProxyKeepAlive`(PX-001～003, 修前 PX-001 / 002 紅). 未動 `src/`、`server/`、`test/tools/`、e2e 檔、標準圖(`git status test/pics` 空)、`package.json`、他套件.
- **源頭**: http-proxy 1.18.1 未給 agent 時 `agent:false` + 強制 `Connection: close`, 後端回應之 close 又轉回瀏覽器 → 每個 `/api` 請求兩段各一條新連線, 伺服端先關(TIME_WAIT 之**本機埠**為服務埠; 主控監看行只印遠端埠, 11-05 原始紀錄之本機埠 11207×6,960、8280×6,552 才是主體). 最大宗為 `e2e-autoblock` E2E-006(經 proxy 12,001 次, 規格語意不改).
- **修前 / 修後**(分拆 e2e 各一次, 每 5 秒 netstat 抽樣, 窗口 = e2e 期間 + 2 分): 全機 TIME_WAIT 峰值 17,979 → 407; 實例埠峰值 17,826 → 245; 動態埠占用峰值 5,310 → 263; 實例埠新增 49,343 → 3,038; 後端接受連線 29,833 → 1,120(dev server 連出 29,592 → 899); E2E-006 單案時間窗之 8280 / 11207 新增 eng 18,285 → 39、cht 18,413 → 39.
- **觀察(未改, 列報告待主控)**: ①w-web-perm / w-web-api / w-web-task 之 `vue.config.js` 為同型 proxy(無 agent); ②主控 `watch-ports` 之 `[ports] HIGH` 行只印遠端埠分組.
