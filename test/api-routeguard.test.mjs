//api-routeguard.test.mjs — /api/* 全部 HTTP 路由 × 來源 IP 狀態〔未封鎖、已封鎖、ipsTrusted〕, 經真實 HTTP (R-IPBLOCK-01、R-ROUTE-01, ADR-113)
//
// 依據: spec/流程_自動封鎖機制.md(IP 封鎖期間發出任何請求皆被擋); sgud/rule/rulebook_security.md R-IPBLOCK-01; sgud/rule/rulebook_mechanism.md R-ROUTE-01
//   - 封鎖中之來源 IP 呼叫權杖類與驗證信路由一律得固定語系鍵 ipBlocked, 不查權杖、不查使用者、不寫入; 兩條維運路由有自己之連線位址白名單, 豁免
//   - 列於 ipsTrusted 者不受封鎖檢查、不計次、不被自動封鎖
//   - HTTP 路由不計入 IP 次數上限(下游系統之後端以同一個 IP 代全部使用者查驗權杖)
//   - 路由全集取自啟動後之伺服器(server.table()), 本檔矩陣未列之路由即失敗
// 作法: 獨立後端(test/tools/srvChild.mjs; 私有埠與資料庫, 不碰 11007 與 ./db), 來源 IP 以 X-Forwarded-For 帶入

import fs from 'fs'
import http from 'http'
import assert from 'assert/strict'
import JSON5 from 'json5'
import ds from '../src/schema/index.mjs'
import procLang from '../server/procLang.mjs'
import maskDiagToken from 'wsemi/src/maskDiagToken.mjs'
import { startSrvChild, sleep } from './tools/srvChildRun.mjs'
import { pollUntil } from './tools/e2eLib.mjs'


let PORT = 11311
let kpLang = procLang()
let webName = JSON5.parse(fs.readFileSync('./settings.json', 'utf8')).webName //站名由設定檔給予
let FUTURE = '2099-01-01T00:00:00.000+08:00'
let OPS_TOKEN = 'ops-token-for-routeguard'
let LOOP = ['127.0.0.1', '::1', '::ffff:127.0.0.1']

//來源 IP: 文件用保留位址; 已封鎖與受信任兩者在 ips 表皆有封鎖中之列
let IP_FREE = '198.51.100.10'
let IP_BLOCKED = '198.51.100.20'
let IP_TRUSTED = '198.51.100.30'
let STATES = [['未封鎖', IP_FREE], ['已封鎖', IP_BLOCKED], ['ipsTrusted', IP_TRUSTED]]


//FRAMEWORK: 通訊框架自有之路由, 由其 verifyConn 把關, 不屬本套件之 apis
let FRAMEWORK = ['main', 'ulctr', 'slc', 'dwgfn', 'dwgf', 'dw']


let mkUser = (id, account, ext = {}) => ({
    ...ds.users.funNew({ account, name: account, email: `${account}@example.com`, password: 'not-used', isAdmin: 'n', timeVerified: '2026-01-01T00:00:00.000+08:00' }),
    id,
    ...ext,
})
let mkToken = (id, token, userId, ext = {}) => ({ ...ds.tokens.funNew({ userId }), id, token, isApp: 'n', timeEnd: FUTURE, ...ext })
let mkIp = (id, ip, timeBlocked) => ({ ...ds.ips.funNew({ ip }), id, timeBlocked })


let seedUsers = () => [
    mkUser('u-admin', 'rgadmin', { isAdmin: 'y' }),
    mkUser('u-a', 'rguser'),
    mkUser('u-v', 'rgpending', { tokenVerify: 'tv-rg', timeVerified: '' }),
]
//權杖列主鍵每次不同: 呼叫次數以列主鍵累計(本檔上限 5 次), 沿用同一主鍵則各案合計超限而被計時器封鎖
let nSeed = 0
let seedTokens = () => {
    nSeed++
    return [
        mkToken(`t-admin-${nSeed}`, 'tk-admin', 'u-admin'),
        mkToken(`t-a-${nSeed}`, 'tk-a', 'u-a'),
    ]
}
let seedIps = () => [
    mkIp('ip-blocked', IP_BLOCKED, FUTURE),
    mkIp('ip-trusted', IP_TRUSTED, FUTURE),
]


let isOk = (r) => {
    assert.equal(r.status, 200)
    assert.equal(r.body.state, 'success', JSON.stringify(r.body))
    return r.body.msg
}


//ROUTES: 各路由之合法請求(query)、正常結果之檢查(ok)、未執行之檢查所需之唯一副作用; exempt 為豁免封鎖檢查者(維運路由)
let ROUTES = {
    checkToken: { query: { token: 'tk-a' }, ok: (r) => assert.equal(isOk(r), true) },
    refreshToken: { query: { token: 'tk-a' }, ok: (r) => assert.equal(typeof isOk(r), 'string') },
    logoutByToken: { query: { token: 'tk-a' }, ok: (r) => assert.equal(isOk(r), true) },
    logoutSsoUser: { query: { token: 'tk-a' }, ok: (r) => assert.equal(isOk(r), true) },
    getSsoUsersList: { query: { token: 'tk-admin' }, ok: (r) => assert.equal(isOk(r).length, 3) },
    getSsoUserInfor: { query: { token: 'tk-admin', key: 'token', value: 'tk-a' }, ok: (r) => assert.equal(isOk(r).id, 'u-a') },
    verifyEmail: {
        query: { token: 'tv-rg', lang: 'eng' },
        html: true,
        ok: (r) => {
            assert.equal(r.status, 200)
            assert.equal(r.type, 'text/html; charset=utf-8')
            assert.ok(r.text.includes(kpLang.eng.userRegistrationVerifySuccess), r.text.slice(0, 300))
            assert.ok(webName.eng !== '' && r.text.includes(webName.eng))
            assert.ok(!/\{(title|message)\}/.test(r.text), '版型之置換處須全數代入')
        }
    },
    cleanKpIpCallApi: { exempt: true, query: { token: OPS_TOKEN }, ok: (r) => assert.equal(isOk(r), true) },
    cleanKpAccountLoginFailed: { exempt: true, query: { token: OPS_TOKEN }, ok: (r) => assert.equal(isOk(r), true) },
}


describe('HTTP 路由之來源 IP 封鎖檢查與共用包裝 (R-IPBLOCK-01 / R-ROUTE-01)', function() {
    this.timeout(60000)

    let srv = null

    before(async function() {
        this.timeout(120000)
        srv = await startSrvChild({
            name: 'api-routeguard',
            port: PORT,
            opt: {
                ipsTrusted: [IP_TRUSTED, '203.0.113.30'],
                minForIpCallApi: 10,
                numForIpCallApi: 5,
                minBlockForIpCallApi: 10,
                minForTokenCallApi: 10,
                numForTokenCallApi: 5,
                minBlockForTokenCallApi: 10,
                cleanKpIpCallApiForToken: OPS_TOKEN,
                cleanKpIpCallApiForIps: LOOP,
                cleanKpAccountLoginFailedForToken: OPS_TOKEN,
                cleanKpAccountLoginFailedForIps: LOOP,
                minForAccountLoginFailed: 10,
                numForAccountLoginFailed: 3,
                minBlockForAccountLoginFailed: 10,
            },
            seed: { users: seedUsers(), tokens: seedTokens(), ips: seedIps() },
        })
    })

    after(async function() {
        this.timeout(60000)
        if (srv !== null) {
            await srv.stop()
        }
    })

    //reset: 還原三表; 行程內之計數不清, 由各案以不同之權杖列主鍵(見 seedTokens)與不同之 IP 避開
    let reset = async () => {
        for (let [t, rows] of [['users', seedUsers()], ['tokens', seedTokens()], ['ips', seedIps()]]) {
            await srv.woItems[t].delAll()
            await srv.woItems[t].insert(rows)
        }
    }

    let snap = async () => {
        let r = {}
        for (let t of ['users', 'tokens']) {
            r[t] = (await srv.woItems[t].select()).sort((a, b) => (a.id < b.id ? -1 : 1))
        }
        return r
    }


    it('RG-01 路由全集: 伺服器實際掛載之 /api/* 路由(扣除通訊框架者)恰為本檔矩陣所列', function() {
        let rs = srv.routes.filter((r) => r.path.startsWith('/api/')).map((r) => ({ ...r, name: r.path.slice('/api/'.length).split('/')[0] }))
        assert.ok(rs.some((r) => r.name === 'main'), '前提: 取得之路由表含資料通道')
        let own = rs.filter((r) => !FRAMEWORK.includes(r.name)).map((r) => `${r.method.toUpperCase()} ${r.path}`).sort()
        assert.deepEqual(own, Object.keys(ROUTES).map((n) => `GET /api/${n}`).sort(), '新增或移除路由(含方法)須同步本檔之矩陣')
    })

    for (let [name, def] of Object.entries(ROUTES)) {
        for (let [state, ip] of STATES) {
            let blocked = state === '已封鎖' && def.exempt !== true
            it(`RG-02[${name} × ${state}] ${blocked ? '拒絕: 固定語系鍵, 不查權杖與使用者, 不寫入' : def.exempt ? '通過(維運路由豁免, 另有連線位址白名單)' : '通過: 回應與改前相同'}`, async function() {
                await reset()
                let before = await snap()
                await srv.resetStats()
                let r = await srv.httpGet(name, def.query, ip)
                let stats = await srv.stats()
                if (!blocked) {
                    def.ok(r)
                    return
                }
                assert.equal(r.status, 200)
                if (def.html) {
                    assert.ok(r.type.startsWith('text/html'))
                    assert.ok(r.text.includes(kpLang.eng.ipBlocked))
                    let rc = await srv.httpGet(name, { ...def.query, lang: 'cht' }, ip)
                    assert.ok(rc.text.includes(kpLang.cht.ipBlocked))
                }
                else {
                    assert.deepEqual(r.body, { state: 'error', msg: 'ipBlocked' })
                    //不存在之權杖得相同回應: 封鎖中者無從分辨權杖有效與否
                    assert.deepEqual((await srv.httpGet(name, { ...def.query, token: 'none' }, ip)).body, { state: 'error', msg: 'ipBlocked' })
                }
                for (let k of ['tokens.select', 'tokens.selectByPk', 'users.select', 'users.selectByPk']) {
                    assert.equal(stats[k] || 0, 0, `不得讀 ${k}`)
                }
                assert.deepEqual(await snap(), before, '不寫入')
            })
        }
    }

    //RG-08 斷言「不讀權杖表與使用者表」, 而計時器每 2 秒處理呼叫次數超限之權杖列時亦讀該兩表: 本案須排在任何使權杖超限之案(RG-03、RG-05)之前
    it('RG-08 未給權杖(或 getSsoUserInfor 未給 key、value)者: 回固定失敗, 不讀權杖表與使用者表', async function() {
        await reset()
        await srv.resetStats()
        for (let name of ['checkToken', 'refreshToken', 'logoutByToken', 'logoutSsoUser', 'getSsoUsersList', 'getSsoUserInfor']) {
            assert.deepEqual((await srv.httpGet(name, { key: 'id', value: 'u-a' }, IP_FREE)).body, { state: 'error', msg: 'tokenExpired' }, name)
        }
        assert.deepEqual((await srv.httpGet('getSsoUserInfor', { token: 'tk-admin', value: 'u-a' }, IP_FREE)).body, { state: 'error', msg: 'tokenExpired' }, '未給 key')
        assert.deepEqual((await srv.httpGet('getSsoUserInfor', { token: 'tk-admin', key: 'id' }, IP_FREE)).body, { state: 'error', msg: 'tokenExpired' }, '未給 value')
        //未給 lang 或不支援者以英文顯示
        for (let q of [{}, { lang: 'xx' }]) {
            assert.ok((await srv.httpGet('verifyEmail', q, IP_FREE)).text.includes(kpLang.eng.verifyEmailInvalidToken))
        }
        assert.ok((await srv.httpGet('verifyEmail', { lang: 'cht' }, IP_FREE)).text.includes(kpLang.cht.verifyEmailInvalidToken))
        let stats = await srv.stats()
        for (let k of ['tokens.select', 'tokens.selectByPk', 'users.select', 'users.selectByPk']) {
            assert.equal(stats[k] || 0, 0, `不得讀 ${k}`)
        }
    })

    it('RG-03 路由與資料通道取得之來源 IP 相同: 標頭為單一位址、多段(取最左)、帶埠、非 IP、未給, 兩條路徑之封鎖判定一致', async function() {
        await reset()
        let id = 0
        //[標頭, 判定所用之 IP(null 為連線位址)]
        let cases = [['203.0.113.7', '203.0.113.7'], ['203.0.113.7, 192.0.2.1', '203.0.113.7'], ['203.0.113.7:4567', '203.0.113.7'], ['[2001:db8::7]:443', '2001:db8::7'], ['not-an-ip', null], ['', null]]
        for (let [header, ip] of cases) {
            for (let blocked of [false, true]) {
                await srv.woItems.ips.delAll()
                if (blocked) {
                    await srv.woItems.ips.insert((ip === null ? LOOP : [ip]).map((v) => mkIp(`ip-rg3-${++id}`, v, FUTURE)))
                }
                let viaRoute = (await srv.httpGet('checkToken', { token: 'tk-a' }, header)).body.msg === 'ipBlocked'
                let viaMain = (await srv.callRpc('getWebInfor', [], header)).denied
                assert.equal(viaRoute, blocked, `路由 標頭[${header}] 封鎖[${blocked}]`)
                assert.equal(viaMain, blocked, `資料通道 標頭[${header}] 封鎖[${blocked}]`)
            }
        }
        await reset()
    })

    it('RG-04 IP 次數上限: 路由不計次(同一 IP 大量呼叫不被封鎖), 資料通道超限者被封鎖(對照), 列於 ipsTrusted 者經資料通道亦不計次', async function() {
        await reset()
        let N = 30
        let viaRoute = '203.0.113.10'
        let viaMain = '203.0.113.20'
        let trusted = '203.0.113.30'
        for (let i = 0; i < N; i++) {
            assert.equal((await srv.httpGet('checkToken', { token: 'none' }, viaRoute)).body.msg, 'tokenExpired')
            await srv.callRpc('getWebInfor', [], viaMain)
            await srv.callRpc('getWebInfor', [], trusted)
        }
        await pollUntil('資料通道之 IP 被自動封鎖', async () => (await srv.woItems.ips.select({ ip: viaMain })).some((r) => r.timeBlocked !== ''), { timeout: 30000 })
        await sleep(2500) //再等一輪計時器(每 2 秒), 使前兩者若有計次亦已處置
        assert.deepEqual(await srv.woItems.ips.select({ ip: viaRoute }), [], '路由之來源 IP 不登錄、不封鎖')
        assert.deepEqual(await srv.woItems.ips.select({ ip: trusted }), [], '受信任之 IP 不登錄、不封鎖')
        assert.equal((await srv.httpGet('checkToken', { token: 'none' }, viaRoute)).body.msg, 'tokenExpired')
        assert.equal((await srv.callRpc('getWebInfor', [], trusted)).ok, true)
        assert.equal((await srv.callRpc('getWebInfor', [], viaMain)).denied, true)
        //封鎖及於 HTTP 路由
        assert.equal((await srv.httpGet('checkToken', { token: 'none' }, viaMain)).body.msg, 'ipBlocked')
    })

    it('RG-05 權杖呼叫次數: 查得權杖之路由呼叫計次, 超限時封鎖其擁有者; 大量查無之權杖不影響任何使用者', async function() {
        await reset()
        let runs = [
            ['checkToken', (t) => ({ token: t })],
            ['refreshToken', (t) => ({ token: t })],
            ['getSsoUserInfor', (t) => ({ token: t, key: 'token', value: t })],
            ['getSsoUserInfor', (t) => ({ token: t, key: 'account', value: 'rguser' })],
            ['getSsoUsersList', (t) => ({ token: t })],
        ]
        let logouts = ['logoutByToken', 'logoutSsoUser']
        for (let i = 0; i < runs.length + logouts.length; i++) {
            await srv.woItems.users.insert([mkUser(`u-c${i}`, `rgcount${i}`)])
            await srv.woItems.tokens.insert([mkToken(`t-c${i}`, `tk-c${i}`, `u-c${i}`)])
        }
        await srv.woItems.users.insert([mkUser('u-quiet', 'rgquiet')])
        await srv.woItems.tokens.insert([mkToken('t-quiet', 'tk-quiet', 'u-quiet')])
        for (let k = 0; k < 6; k++) { //上限 5
            for (let [i, [route, q]] of runs.entries()) {
                await srv.httpGet(route, q(`tk-c${i}`), IP_FREE)
            }
            //登出類成功即刪列, 每次以同一列重新植入
            for (let [j, route] of logouts.entries()) {
                let i = runs.length + j
                assert.equal((await srv.httpGet(route, { token: `tk-c${i}` }, IP_FREE)).body.msg, true)
                await srv.woItems.tokens.insert([mkToken(`t-c${i}`, `tk-c${i}`, `u-c${i}`)])
            }
            await srv.httpGet('checkToken', { token: `none-${k}` }, IP_FREE)
        }
        assert.equal((await srv.httpGet('checkToken', { token: 'tk-quiet' }, IP_FREE)).body.msg, true)
        for (let i = 0; i < runs.length + logouts.length; i++) {
            await pollUntil(`${[...runs.map((r) => r[0]), ...logouts][i]}(${i}) 之權杖擁有者被封鎖`, async () => (await srv.woItems.users.select({ id: `u-c${i}` }))[0].timeBlocked !== '', { timeout: 20000 })
        }
        assert.equal((await srv.woItems.users.select({ id: 'u-quiet' }))[0].timeBlocked, '')
        assert.equal((await srv.woItems.users.select({ id: 'u-admin' }))[0].timeBlocked, '')
    })

    it('RG-06 已知失敗之回應內容不變(權杖類固定字串、維運路由之拒絕訊息)', async function() {
        await reset()
        let msg = async (route, q) => (await srv.httpGet(route, q, IP_FREE)).body
        assert.deepEqual(await msg('checkToken', { token: 'none' }), { state: 'error', msg: 'tokenExpired' })
        assert.deepEqual(await msg('refreshToken', { token: 'none' }), { state: 'error', msg: 'invalid token' })
        assert.deepEqual(await msg('logoutByToken', { token: 'none' }), { state: 'error', msg: 'invalid token' })
        assert.deepEqual(await msg('logoutSsoUser', { token: 'none' }), { state: 'error', msg: 'invalid token' })
        assert.deepEqual(await msg('getSsoUserInfor', { token: 'none', key: 'token', value: 'x' }), { state: 'error', msg: 'tokenExpired' })
        assert.deepEqual(await msg('getSsoUserInfor', { token: 'tk-a' }), { state: 'error', msg: 'tokenExpired' })
        for (let n of ['cleanKpIpCallApi', 'cleanKpAccountLoginFailed']) {
            assert.deepEqual(await msg(n, { token: 'none' }), { state: 'error', msg: `${n} invalid token` })
            assert.deepEqual(await msg(n, {}), { state: 'error', msg: `${n} invalid token` })
        }
    })

    it('RG-07 server log: 各路由之呼叫各記一筆(權杖遮罩、維運路由記連線位址), 封鎖中與失敗者另記一筆; 不含權杖原文', async function() {
        await reset()
        let nLog = srv.readLogs().length
        let mark = 'rg7-log-mark-0123456789'
        let tks = {}
        for (let name of Object.keys(ROUTES)) {
            if (ROUTES[name].exempt) {
                await srv.httpGet(name, ROUTES[name].query, IP_FREE)
                continue
            }
            tks[name] = `${name}-${mark}`
            await srv.httpGet(name, { token: tks[name], key: 'id', value: 'u-rg7', lang: 'eng' }, IP_FREE)
        }
        await srv.httpGet('checkToken', { token: `blocked-${mark}` }, IP_BLOCKED)

        let rows = () => srv.readLogs().slice(nLog)
        await pollUntil('紀錄已寫出', async () => rows().some((r) => r.event === 'api-ipBlocked'), { timeout: 20000 })
        let rs = rows()

        for (let name of Object.keys(ROUTES)) {
            let hits = rs.filter((r) => r.event === `api/${name}`)
            assert.equal(hits.length, 1, `api/${name} 恰一筆(封鎖中之呼叫不執行故不記)`)
            if (ROUTES[name].exempt) {
                assert.ok(LOOP.includes(hits[0].realIp), JSON.stringify(hits[0]))
            }
            else {
                assert.equal(hits[0].token, maskDiagToken(tks[name]))
            }
        }
        let infor = rs.find((r) => r.event === 'api/getSsoUserInfor')
        assert.deepEqual([infor.key, infor.value], ['id', 'u-rg7'])

        let blocked = rs.filter((r) => r.event === 'api-ipBlocked')
        assert.deepEqual(blocked.map((r) => [r.key, r.ip]), [['ipBlocked', IP_BLOCKED]])
        let keys = rs.filter((r) => r.event === 'api-error').map((r) => r.key)
        assert.deepEqual(keys, ['tokenExpired', 'invalid token', 'invalid token', 'invalid token', 'tokenExpired', 'tokenExpired', 'verifyEmailInvalidToken', 'ipBlocked'])
        assert.ok(!JSON.stringify(rs).includes(mark), 'log 不得含權杖原文')
        assert.ok(!srv.getStdout().includes(mark), 'console 不得含權杖原文')
    })

    it('RG-09 使用者查詢路由之權限: 非系統管理者拒絕, 系統管理者與應用系統金鑰(readUsers)通過; 清單不含憑證欄; 對象不存在與欄位名不合法者回固定鍵', async function() {
        await reset()
        let app = 'tk-app-rg9'
        await srv.woItems.tokens.insert([mkToken('t-app-rg9', app, 'u-admin', { isApp: 'y', appUsage: 'system', appName: 'svc-rg', perms: [], timeEnd: '' })])
        let infor = async (token, key, value) => (await srv.httpGet('getSsoUserInfor', { token, key, value }, IP_FREE)).body
        let bad = (msg) => ({ state: 'error', msg })

        //非系統管理者
        assert.deepEqual((await srv.httpGet('getSsoUsersList', { token: 'tk-a' }, IP_FREE)).body, bad('tokenExpired'))
        assert.deepEqual(await infor('tk-a', 'token', 'tk-a'), bad('tokenExpired'))
        assert.deepEqual(await infor('tk-a', 'id', 'u-a'), bad('tokenExpired'))

        //系統管理者、應用系統金鑰
        for (let token of ['tk-admin', app]) {
            let us = isOk(await srv.httpGet('getSsoUsersList', { token }, IP_FREE))
            assert.deepEqual(us.map((u) => u.id).sort(), ['u-a', 'u-admin', 'u-v'])
            assert.ok(us.every((u) => !('password' in u) && !('tokenVerify' in u)), '不含憑證欄')
        }
        assert.equal((await infor('tk-admin', 'id', 'u-a')).msg.account, 'rguser')
        assert.equal((await infor(app, 'token', 'tk-a')).msg.account, 'rguser')
        assert.deepEqual(await infor(app, 'id', 'none'), bad('tokenNoPermission'))
        assert.deepEqual(await infor(app, 'token', 'none'), bad('tokenNoPermission'))
        assert.deepEqual(await infor(app, 'password', 'x'), bad('invalidUserQueryKey'))
    })

    it('RG-10 維運路由確實清空計數: 清空後重新起算, 未達上限者不被封鎖(對照: 未清空者被封鎖)', async function() {
        await reset()

        //IP 呼叫次數: 上限 5, 4 次 → 清空 → 4 次
        let ipClean = '203.0.113.40'
        let ipOver = '203.0.113.50'
        let calls = async (ip, n) => {
            for (let i = 0; i < n; i++) {
                await srv.callRpc('getWebInfor', [], ip)
            }
        }
        await calls(ipClean, 4)
        isOk(await srv.httpGet('cleanKpIpCallApi', { token: OPS_TOKEN }, IP_FREE))
        await calls(ipClean, 4)
        await calls(ipOver, 8)
        let isBlocked = async (ip) => (await srv.woItems.ips.select({ ip })).some((r) => r.timeBlocked !== '')
        await pollUntil('對照之 IP 被自動封鎖', async () => await isBlocked(ipOver), { timeout: 30000 })
        await sleep(2500) //再等一輪計時器(每 2 秒)
        assert.equal(await isBlocked(ipClean), false)

        //登入失敗次數: 上限 3, 3 次 → 清空 → 3 次不封鎖 → 第 4 次封鎖
        let fails = async (n) => {
            for (let i = 0; i < n; i++) {
                assert.equal((await srv.callRpc('loginByAccountAndPassword', ['eng', 'rguser', 'wrong'], '203.0.113.30')).ok, false)
            }
        }
        let isUserBlocked = async () => (await srv.woItems.users.select({ id: 'u-a' }))[0].timeBlocked !== ''
        await fails(3)
        isOk(await srv.httpGet('cleanKpAccountLoginFailed', { token: OPS_TOKEN }, IP_FREE))
        await fails(3)
        assert.equal(await isUserBlocked(), false)
        await fails(1)
        assert.equal(await isUserBlocked(), true)
    })

    it('RG-11 維運路由只認連線位址: 自白名單外之位址連入者拒絕, 標頭所稱之來源不採', async function() {
        for (let name of ['cleanKpIpCallApi', 'cleanKpAccountLoginFailed']) {
            let body = await new Promise((resolve, reject) => {
                let req = http.get({ host: '127.0.0.1', port: PORT, localAddress: '127.0.0.2', agent: false, path: `/api/${name}?token=${OPS_TOKEN}`, headers: { 'X-Forwarded-For': '127.0.0.1' } }, (res) => {
                    let s = ''
                    res.on('data', (d) => {
                        s += d
                    })
                    res.on('end', () => resolve(JSON.parse(s)))
                })
                req.on('error', reject)
            })
            assert.equal(body.state, 'error')
            assert.match(body.msg, new RegExp(`^${name} only allowed from ${name}ForIps, got realIp\\[(::ffff:)?127\\.0\\.0\\.2\\]$`))
        }
    })

})


describe('維運路由: 未設定識別 token, 與請求未附 token (R-ROUTE-01)', function() {
    this.timeout(60000)

    let srv = null

    before(async function() {
        this.timeout(120000)
        srv = await startSrvChild({
            name: 'api-routeguard-notoken',
            port: PORT,
            opt: { cleanKpIpCallApiForToken: '', cleanKpAccountLoginFailedForToken: 'x' },
        })
    })

    after(async function() {
        this.timeout(60000)
        if (srv !== null) {
            await srv.stop()
        }
    })

    it('RG-12 未設定識別 token 者不論請求附何值皆拒絕; 已設定者, 請求未附即為不符', async function() {
        for (let q of [{}, { token: '' }, { token: 'x' }]) {
            assert.deepEqual((await srv.httpGet('cleanKpIpCallApi', q)).body, { state: 'error', msg: 'invalid cleanKpIpCallApiForToken' })
        }
        for (let q of [{}, { token: '' }]) {
            assert.deepEqual((await srv.httpGet('cleanKpAccountLoginFailed', q)).body, { state: 'error', msg: 'cleanKpAccountLoginFailed invalid token' })
        }
        isOk(await srv.httpGet('cleanKpAccountLoginFailed', { token: 'x' }))
    })

})
