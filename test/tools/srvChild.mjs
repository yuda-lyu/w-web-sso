//
// srvChild.mjs — 獨立後端(私有埠 / 私有資料庫 / 私有 log 資料夾, 不碰 11007 與 ./db), 由 test/tools/srvChildRun.mjs 以 fork 啟動
//
// 與 srv.mjs 的差別只有 WOrm: 以 WOrmCount 包裝 w-orm-lmdb, 計各資料表之讀取次數(select 為整張表讀取, selectByPk 為主鍵取列); 其餘皆為正式程式碼.
// 行程內之 IPC:
//   啟動成功後送出 { type: 'ready', routes }: routes 為 hapi 伺服器實際掛載之路由 [{ method, path }](由 server.table() 取得, 非讀原始碼)
//   收到 { type: 'stats' } 回 { type: 'stats', stats }; 收到 { type: 'reset' } 將計數歸零後回 { type: 'reset' }
//   父行程結束(disconnect)即自行退出, 不留殘餘行程
// 環境變數: SRVCHILD_CFG(JSON: port, dbUrl, logFd, opt; opt 為併入 WWebSso 第 5 引數之設定)
//

import WOrmLmdb from 'w-orm-lmdb/src/WOrmLmdb.mjs'
import WWebSso from '../../server/WWebSso.mjs'


let cfg = JSON.parse(process.env.SRVCHILD_CFG)

let stats = {}


function WOrmCount(opt) {
    let wo = new WOrmLmdb(opt)
    for (let m of ['select', 'selectByPk']) {
        let orig = wo[m]
        if (typeof orig !== 'function') {
            continue
        }
        let k = `${opt.cl}.${m}`
        stats[k] = 0
        wo[m] = async (...args) => {
            stats[k]++
            return orig.apply(wo, args)
        }
    }
    return wo
}


let inst = WWebSso(WOrmCount, cfg.dbUrl, 'wsso', './settings.json', {
    serverPort: cfg.port,
    verifyBaseUrl: `http://127.0.0.1:${cfg.port}`,
    logFd: cfg.logFd,
    emSrcHost: '127.0.0.1', //寄信必敗而不外寄(縱深防禦)
    emSrcPort: 1,
    ...cfg.opt,
})

inst.on('error', (err) => {
    console.log('[srvChild] error', err)
})

process.on('message', (m) => {
    if (m.type === 'stats') {
        process.send({ type: 'stats', stats: { ...stats } })
    }
    else if (m.type === 'reset') {
        for (let k of Object.keys(stats)) {
            stats[k] = 0
        }
        process.send({ type: 'reset' })
    }
})
process.on('disconnect', () => process.exit(0))

let server = await inst.ready()
process.send({ type: 'ready', routes: server.table().map((r) => ({ method: r.method, path: r.path })) })
