//api-sizemsg.test.mjs — 資料通道單次請求本體大小上限(opt.sizeMsg), 經真實 HTTP (R-OPT-01, ADR-114)
//
// 依據: README〈Request body limit of the data channel〉; spec/設計要點與取捨.md ADR-114; sgud/rule/rulebook_opt.md R-OPT-01
//   - 未給者上限為 20 MB; 恰等於上限者照常執行, 超過者回 HTTP 413 且不執行, 其後之請求照常回應
//   - 給了而有效者以所給之值為上限; /api/* 之 GET 路由不受影響
//   - 10,000 名使用者(各欄位最長之情形)之清單存檔於預設值下存得進去
//   - 超過上限時, 前端用戶端(與 src/main.js 同款)取得明確之失敗, 不重試、不視為成功, 資料庫不變
// 啟動時對無效值之拒絕見 unit-optStrict SZ-*
// 作法: 獨立後端(test/tools/srvChild.mjs; 私有埠與資料庫, 不碰 11007 與 ./db)

import http from 'http'
import assert from 'assert/strict'
import obj2u8arr from 'wsemi/src/obj2u8arr.mjs'
import u8arr2obj from 'wsemi/src/u8arr2obj.mjs'
import WServHapiClient from 'w-serv-hapi/src/WServHapiClient.mjs'
import ds from '../src/schema/index.mjs'
import { baselineOfUsers } from '../src/baselineOf.mjs'
import { startSrvChild } from './tools/srvChildRun.mjs'


let PORT = 11313
let MB = 1024 * 1024
let FUTURE = '2099-01-01T00:00:00.000+08:00'
let ADMIN = 'tk-admin'


let mkUser = (id, account, ext = {}) => ({
    ...ds.users.funNew({ account, name: account, email: `${account}@example.com`, password: 'not-used', isAdmin: 'n', timeVerified: '2026-01-01T00:00:00.000+08:00' }),
    id,
    ...ext,
})
let seedTokens = () => [{ ...ds.tokens.funNew({ userId: 'u-admin' }), id: 't-admin', token: ADMIN, isApp: 'n', timeEnd: FUTURE }]


//mkBody: 組出恰為 size 位元組之資料通道請求本體(呼叫 getWebInfor, 以額外引數補足長度; 該函數不使用額外引數)
let mkBody = (size) => {
    let enc = (n) => Buffer.from(obj2u8arr({ func: 'getWebInfor', input: { __sysInputArgs__: ['x'.repeat(n)], __sysToken__: '' } }))
    let n = size - enc(0).length
    let b = enc(n)
    for (let i = 0; i < 5 && b.length !== size; i++) { //長度欄之位數可能隨內容長度改變, 依實際差額修正
        n += size - b.length
        b = enc(n)
    }
    assert.equal(b.length, size, '前提: 請求本體恰為指定大小')
    return b
}


//post: 直打 POST /api/main; chunked 為 true 時不給 Content-Length(分段傳送). 回傳 { status, ok, text }
let post = (body, { chunked = false } = {}) => new Promise((resolve, reject) => {
    let headers = { 'Authorization': 'Bearer dummy', 'Content-Type': 'application/octet-stream' }
    if (!chunked) {
        headers['Content-Length'] = body.length
    }
    let done = false
    let req = http.request({ host: '127.0.0.1', port: PORT, path: '/api/main', method: 'POST', headers, agent: false }, (res) => {
        let bs = []
        res.on('data', (d) => bs.push(d))
        res.on('end', () => {
            done = true
            let b = Buffer.concat(bs)
            let ok = res.statusCode === 200 && u8arr2obj(new Uint8Array(b))?.success?.output?.state === 'success'
            resolve({ status: res.statusCode, ok, text: res.statusCode === 200 ? '' : b.toString('utf8') })
        })
    })
    req.on('error', (err) => {
        if (!done) { //伺服器先回應後關閉連線, 其餘本體寫不出去不算失敗
            reject(err)
        }
    })
    if (!chunked) {
        req.end(body)
        return
    }
    let i = 0
    let write = () => {
        while (i < body.length) {
            let go = req.write(body.subarray(i, i + 256 * 1024))
            i += 256 * 1024
            if (!go) {
                req.once('drain', write)
                return
            }
        }
        req.end()
    }
    write()
})


//checkLimit: 上限 limit 之兩側: 恰等於者執行, 多 1 位元組者回 413 且指出上限; 每次拒絕後之一般請求照常
let checkLimit = async (limit) => {
    for (let chunked of [false, true]) {
        let tag = chunked ? '分段傳送' : '有 Content-Length'
        assert.deepEqual(await post(mkBody(limit), { chunked }), { status: 200, ok: true, text: '' }, `${tag}: 恰等於上限`)
        let r = await post(mkBody(limit + 1), { chunked })
        assert.equal(r.status, 413, `${tag}: 多 1 位元組`)
        assert.ok(r.text.includes(String(limit)), `${tag}: 回應指出上限 ${r.text}`)
        assert.equal((await post(mkBody(1024))).ok, true, `${tag}: 拒絕後之下一個請求照常`)
    }
}


//openClient: 與 src/main.js 同款之前端用戶端, 直到取得後端函數清單
let openClient = async (apiUrl) => {
    let errs = []
    let inst = null
    let fapi = await new Promise((resolve, reject) => {
        let t = setTimeout(() => reject(new Error('client 未取得函數清單')), 30000)
        inst = WServHapiClient({
            useShowLog: false,
            url: apiUrl,
            useWaitToken: false,
            apiName: 'api',
            tokenType: 'Bearer',
            getToken: () => ADMIN,
            getServerMethods: (f) => {
                clearTimeout(t)
                resolve(f)
            },
            recvData: () => {},
        })
        inst.on('error', (err) => errs.push(err))
    })
    let close = () => {
        inst.clearBroadcast()
        inst.clearSync()
    }
    return { fapi, errs, close }
}


describe('資料通道單次請求本體上限: 預設 20 MB (opt.sizeMsg, R-OPT-01)', function() {
    this.timeout(120000)

    let srv = null
    let N = 10000

    //rows: 10,000 名使用者, 說明 100 字、導向網址逾 120 字, 主鍵與建立者長度同系統產生者(36 字)
    let rows = Array.from({ length: N }, (_, i) => mkUser(i === 0 ? 'u-admin' : `u-${String(i).padStart(34, '0')}`, `user.account.${i}`, {
        order: i,
        userId: 'u-creator'.padEnd(36, '0'),
        userIdUpdate: 'u-creator'.padEnd(36, '0'),
        name: `使用者姓名${i}`,
        description: '部門與職稱之說明文字'.repeat(10),
        from: 'department-code',
        redir: `https://service.example.com/path/to/page?x=${'y'.repeat(80)}`,
        isAdmin: i === 0 ? 'y' : 'n',
    }))

    before(async function() {
        this.timeout(180000)
        srv = await startSrvChild({ name: 'api-sizemsg', port: PORT, seed: { users: rows, tokens: seedTokens() } })
    })

    after(async function() {
        this.timeout(60000)
        if (srv !== null) {
            await srv.stop()
        }
    })

    it('SM-01 未給 sizeMsg: 恰 20 MB 者執行, 多 1 位元組者回 413; 拒絕後照常回應下一個請求', async function() {
        await checkLimit(20 * MB)
    })

    it('SM-02 10,000 名使用者(各欄位最長)之清單存檔: 於預設上限內存檔成功, 只改動所編輯之列', async function() {
        let cl = await openClient(srv.apiUrl)
        try {
            let us = await cl.fapi.getUsersList(ADMIN)
            assert.equal(us.length, N)
            let baseline = baselineOfUsers(us)
            let id = us[N - 1].id
            let edited = us.map((u) => (u.id === id ? { ...u, name: '改後姓名' } : u))
            let size = obj2u8arr({ func: 'updateUsersList', input: { __sysInputArgs__: [ADMIN, 'eng', edited, { baseline }], __sysToken__: ADMIN } }).length
            assert.ok(size > 9.5 * MB && size < 20 * MB, `前提: 清單存檔之本體大小 ${(size / MB).toFixed(2)} MB`)
            await cl.fapi.updateUsersList(ADMIN, 'eng', edited, { baseline })
            let db = await srv.woItems.users.select()
            assert.equal(db.length, N)
            assert.equal(db.find((u) => u.id === id).name, '改後姓名')
            assert.equal(db.filter((u) => u.name === '改後姓名').length, 1)
        }
        finally {
            cl.close()
        }
    })

})


describe('資料通道單次請求本體上限: 自訂值 (opt.sizeMsg, R-OPT-01)', function() {
    this.timeout(60000)

    let srv = null
    let LIMIT = 64 * 1024

    before(async function() {
        this.timeout(120000)
        srv = await startSrvChild({
            name: 'api-sizemsg-custom',
            port: PORT,
            opt: { sizeMsg: LIMIT },
            seed: { users: [mkUser('u-admin', 'szadmin', { isAdmin: 'y' }), mkUser('u-a', 'szuser')], tokens: seedTokens() },
        })
    })

    after(async function() {
        this.timeout(60000)
        if (srv !== null) {
            await srv.stop()
        }
    })

    it('SM-03 給予 sizeMsg: 以所給之值為上限; /api/* 之 GET 路由照常', async function() {
        await checkLimit(LIMIT)
        assert.deepEqual((await srv.httpGet('checkToken', { token: ADMIN })).body, { state: 'success', msg: true })
    })

    it('SM-04 清單存檔超過上限: 前端用戶端得明確之失敗(非空字串)且只嘗試一次, 資料庫不變; 縮小後再存檔成功', async function() {
        let cl = await openClient(srv.apiUrl)
        try {
            let us = await cl.fapi.getUsersList(ADMIN)
            let baseline = baselineOfUsers(us)
            let before = await srv.woItems.users.select()
            let edit = (description) => us.map((u) => (u.id === 'u-a' ? { ...u, description } : u))
            let nErr = cl.errs.length
            let err = await cl.fapi.updateUsersList(ADMIN, 'eng', edit('長'.repeat(LIMIT)), { baseline }).then(() => null, (e) => e)
            assert.equal(err, 'Payload Too Large', '畫面以此文字接於「儲存失敗」之後顯示')
            assert.equal(cl.errs.length - nErr, 1, '413 不重試')
            assert.deepEqual(await srv.woItems.users.select(), before, '未執行')
            await cl.fapi.updateUsersList(ADMIN, 'eng', edit('短'), { baseline })
            assert.equal((await srv.woItems.users.select({ id: 'u-a' }))[0].description, '短')
        }
        finally {
            cl.close()
        }
    })

})
