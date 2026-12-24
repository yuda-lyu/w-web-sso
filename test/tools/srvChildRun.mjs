//
// srvChildRun.mjs — 啟動與操作 test/tools/srvChild.mjs 之獨立後端(父行程端)
//
// startSrvChild({ name, port, opt, seed }) → { apiUrl, routes, woItems, httpGet, callRpc, getFuncs, stats, resetStats, readLogs, getStdout, stop }
//   name: 暫存夾名稱(test/_tmp/<name>, 含資料庫與 log; stop 時刪除並確認)
//   seed: { users, tokens, ips }, 於後端啟動前寫入其資料庫
// 埠須未被占用: 已被占用者拋錯, 不殺他人行程
//

import fs from 'fs'
import net from 'net'
import path from 'path'
import { fork } from 'child_process'
import { fileURLToPath } from 'url'
import WOrmLmdb from 'w-orm-lmdb/src/WOrmLmdb.mjs'
import obj2u8arr from 'wsemi/src/obj2u8arr.mjs'
import u8arr2obj from 'wsemi/src/u8arr2obj.mjs'


let fdTest = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
let fdRoot = path.resolve(fdTest, '..')


let sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))


//canConnect: 埠是否有人監聽
let canConnect = (port) => new Promise((resolve) => {
    let s = net.connect({ port, host: '127.0.0.1' })
    s.once('connect', () => {
        s.destroy()
        resolve(true)
    })
    s.once('error', () => resolve(false))
})


//rmFolder: 刪資料夾(lmdb 檔案於行程結束後才釋放, 有限次重試), 回傳是否已不存在
let rmFolder = async (fd) => {
    for (let k = 0; k < 20 && fs.existsSync(fd); k++) {
        try {
            fs.rmSync(fd, { recursive: true, force: true })
        }
        catch (err) {
            await sleep(250)
        }
    }
    return !fs.existsSync(fd)
}


async function startSrvChild({ name, port, opt = {}, seed = {} }) {
    if (await canConnect(port)) {
        throw new Error(`port ${port} 已被佔用, ${name} 需要專屬埠(請先確認並釋放)`)
    }
    let fdTmp = path.join(fdTest, '_tmp', name)
    if (!await rmFolder(fdTmp)) {
        throw new Error(`${name}: 無法清除前次之暫存夾`)
    }
    let logFd = path.join(fdTmp, 'logs')
    let dbUrl = path.join(fdTmp, 'db')
    fs.mkdirSync(logFd, { recursive: true })

    let woItems = {}
    for (let cl of ['users', 'tokens', 'ips']) {
        woItems[cl] = new WOrmLmdb({ url: dbUrl, db: 'wsso', cl })
        if (Array.isArray(seed[cl]) && seed[cl].length > 0) {
            await woItems[cl].insert(seed[cl])
        }
    }

    let stdout = ''
    let exited = false
    let child = fork(path.join(fdTest, 'tools', 'srvChild.mjs'), [], {
        cwd: fdRoot,
        silent: true,
        windowsHide: true,
        env: { ...process.env, SRVCHILD_CFG: JSON.stringify({ port, dbUrl, logFd, opt }) },
    })
    child.stdout.on('data', (d) => {
        stdout += d.toString()
    })
    child.stderr.on('data', (d) => {
        stdout += d.toString()
    })
    child.on('exit', () => {
        exited = true
    })

    //ask: 送出一則 IPC 並等同型別之回覆; 子行程先結束或逾時即拋錯
    let waitMsg = (type, ms) => new Promise((resolve, reject) => {
        let t = null
        let done = (fn, v) => {
            clearTimeout(t)
            child.off('message', onMsg)
            child.off('exit', onExit)
            fn(v)
        }
        let onMsg = (m) => {
            if (m.type === type) {
                done(resolve, m)
            }
        }
        let onExit = () => done(reject, new Error(`${name}: 後端提前結束: ${stdout.slice(-1500)}`))
        t = setTimeout(() => done(reject, new Error(`${name}: 等候 ${type} 逾時: ${stdout.slice(-1500)}`)), ms)
        child.on('message', onMsg)
        child.on('exit', onExit)
    })
    let ask = async (type) => {
        let pm = waitMsg(type, 10000)
        child.send({ type })
        return await pm
    }

    let stop = async () => {
        if (!exited) {
            child.kill()
            let t0 = Date.now()
            while (!exited && Date.now() - t0 < 15000) { // eslint-disable-line no-unmodified-loop-condition
                await sleep(50)
            }
        }
        //回驗: 行程已結束、埠已釋放、暫存夾已刪
        if (!exited) {
            throw new Error(`${name}: 後端行程未結束`)
        }
        if (await canConnect(port)) {
            throw new Error(`${name}: port ${port} 未釋放`)
        }
        for (let wo of Object.values(woItems)) {
            await wo.close() //本行程開啟之資料庫檔案, 未關閉者 Windows 上無法刪除
        }
        if (!await rmFolder(fdTmp)) {
            throw new Error(`${name}: 暫存夾未清除`)
        }
    }

    let routes = null
    try {
        routes = (await waitMsg('ready', 90000)).routes
    }
    catch (err) {
        await stop()
        throw err
    }

    let apiUrl = `http://127.0.0.1:${port}`

    //httpGet: 直打 GET /api/<route>; ip 給予時以 X-Forwarded-For 帶入; 回傳 { status, type, text, body }(body 為 JSON 解析後物件, 非 JSON 為 null)
    let httpGet = async (route, query = {}, ip = '') => {
        let r = await fetch(`${apiUrl}/api/${route}?${new URLSearchParams(query)}`, { headers: ip !== '' ? { 'X-Forwarded-For': ip } : {} })
        let text = await r.text()
        let body = null
        try {
            body = JSON.parse(text)
        }
        catch (err) {
            body = null
        }
        return { status: r.status, type: r.headers.get('content-type') || '', text, body }
    }

    //callRpc: 直打資料通道 POST /api/main; 回傳 { status, denied, ok, msg }, denied 為被連線檢查(verifyConn)拒絕
    let callRpc = async (func, args = [], ip = '') => {
        let headers = { 'Authorization': 'Bearer dummy', 'Content-Type': 'application/octet-stream' }
        if (ip !== '') {
            headers['X-Forwarded-For'] = ip
        }
        let r = await fetch(`${apiUrl}/api/main`, {
            method: 'POST',
            headers,
            body: Buffer.from(obj2u8arr({ func, input: { __sysInputArgs__: args, __sysToken__: 'dummy' } })),
        })
        let denied = r.headers.get('return-msg') === 'permission denied'
        let u8 = new Uint8Array(await r.arrayBuffer())
        if (denied) {
            return { status: r.status, denied, ok: false, msg: 'permission denied' }
        }
        let out = u8arr2obj(u8)?.success?.output
        return { status: r.status, denied, ok: out?.state === 'success', msg: out?.msg }
    }

    //getFuncs: 資料通道實際可呼叫之函數名稱(由框架之 [sys:getFuncList] 取得, 非讀原始碼)
    let getFuncs = async () => {
        let r = await callRpc('[sys:getFuncList]')
        if (r.ok !== true || !Array.isArray(r.msg)) {
            throw new Error(`${name}: 取得函數清單失敗 ${JSON.stringify(r)}`)
        }
        return r.msg
    }

    //readLogs: log 資料夾內全部紀錄(JSON lines; 後端為背景寫檔, 呼叫端自行輪詢)
    let readLogs = () => {
        let out = []
        for (let f of fs.readdirSync(logFd)) {
            for (let line of fs.readFileSync(path.join(logFd, f), 'utf8').split('\n')) {
                if (line.startsWith('{')) {
                    out.push(JSON.parse(line))
                }
            }
        }
        return out
    }

    return {
        apiUrl,
        routes,
        woItems,
        httpGet,
        callRpc,
        getFuncs,
        stats: async () => (await ask('stats')).stats,
        resetStats: async () => {
            await ask('reset')
        },
        readLogs,
        getStdout: () => stdout,
        stop,
    }
}


export { startSrvChild, sleep }
