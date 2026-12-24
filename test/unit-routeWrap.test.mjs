//unit-routeWrap.test.mjs — /api/* 路由之共用包裝(server/routeWrap.mjs): 次序固定為 封鎖檢查 → 執行 → 計次(查得權杖者) → 失敗收斂
//
// 依據: sgud/rule/rulebook_mechanism.md R-ROUTE-01、rulebook_security.md R-IPBLOCK-01; spec/設計要點與取捨.md ADR-113
//   成功與已知失敗(語系鍵、權杖類固定字串、該路由自有之固定訊息)之回應內容不變; 其餘失敗之原文不外送, 一律回 anUnexpectedErrorOccurred 並記 srLog 摘要
// RW-*: 包裝本身(注入替身); SITE-RW-*: WWebSso.mjs 之路由全數經包裝(原始碼 AST 盤點)

import assert from 'assert/strict'
import fs from 'fs'
import createRouteWrap from '../server/routeWrap.mjs'
import { parse } from './tools/srLogArgsScan.mjs'


//mk: 注入替身之包裝; seq 依序記錄各步驟
let mk = (over = {}) => {
    let seq = []
    let logs = []
    let route = createRouteWrap({
        srLog: { error: (o) => logs.push(o) },
        keysLang: ['tokenExpired', 'ipBlocked', 'anUnexpectedErrorOccurred'],
        getIpByHeaders: (req) => req.ip,
        getBlockedByConnIp: async (ip) => {
            seq.push(`block:${ip}`)
            return ip === 'bad'
        },
        callApiByToken: async (id) => {
            seq.push(`count:${id}`)
        },
        ...over,
    })
    return { route, seq, logs }
}


//coreOf: 記錄執行之起訖(不論成敗皆記 core-end), 依 fn 決定結果; fn 多為同步落定, 故先讓出一輪使「未等執行結束即計次」於次序上可見
let coreOf = (seq, fn, tk = null) => async (req, { onToken }) => {
    seq.push('core')
    if (tk !== null) {
        onToken(tk)
    }
    try {
        await new Promise((resolve) => setImmediate(resolve))
        return await fn(req)
    }
    finally {
        seq.push('core-end')
    }
}


describe('HTTP 路由共用包裝 (server/routeWrap.mjs, R-ROUTE-01)', function() {

    it('RW-01 產出之路由: GET /api/{name}', function() {
        let { route } = mk()
        let r = route('abc', async () => 1)
        assert.equal(r.method, 'GET')
        assert.equal(r.path, '/api/abc')
        assert.equal(typeof r.handler, 'function')
    })

    it('RW-02 成功: 次序為 封鎖檢查 → 執行 → 以列主鍵計次, 結果原樣回傳, 不記錯誤', async function() {
        let { route, seq, logs } = mk()
        let r = await route('x', coreOf(seq, async () => ({ a: 1 }), { id: 't-1', token: 'raw' })).handler({ ip: 'ok' })
        assert.deepEqual(r, { state: 'success', msg: { a: 1 } })
        assert.deepEqual(seq, ['block:ok', 'core', 'core-end', 'count:t-1'])
        assert.deepEqual(logs, [])
    })

    it('RW-03 封鎖中之 IP: 不執行、不計次, 回 ipBlocked 並記來源 IP', async function() {
        let { route, seq, logs } = mk()
        let r = await route('x', coreOf(seq, async () => 1, { id: 't-1' })).handler({ ip: 'bad' })
        assert.deepEqual(r, { state: 'error', msg: 'ipBlocked' })
        assert.deepEqual(seq, ['block:bad'])
        assert.deepEqual(logs[0], { event: 'api-ipBlocked', key: 'ipBlocked', ip: 'bad' })
    })

    it('RW-11 封鎖檢查之結果恰為 false 才執行: 其他值皆拒絕; 取 IP 或檢查拋錯者亦不執行, 回固定鍵', async function() {
        for (let v of [true, undefined, null, 0, '', 'false', {}]) {
            let nCore = 0
            let logs = []
            let route = createRouteWrap({ srLog: { error: (o) => logs.push(o) }, keysLang: ['ipBlocked'], getIpByHeaders: () => '192.0.2.1', getBlockedByConnIp: async () => v, callApiByToken: async () => {} })
            let r = await route('x', async () => {
                nCore++
                return 1
            }).handler({})
            assert.deepEqual([r, nCore], [{ state: 'error', msg: 'ipBlocked' }, 0], String(v))
            assert.deepEqual(logs[0], { event: 'api-ipBlocked', key: 'ipBlocked', ip: '192.0.2.1' })
        }
        let boom = () => {
            throw new Error('raw-text-of-failure')
        }
        for (let ext of [{ getIpByHeaders: boom }, { getBlockedByConnIp: boom }]) {
            let nCore = 0
            let route = createRouteWrap({ srLog: { error: () => {} }, keysLang: ['ipBlocked'], getIpByHeaders: () => '192.0.2.1', getBlockedByConnIp: async () => false, callApiByToken: async () => {}, ...ext })
            let r = await route('x', async () => {
                nCore++
                return 1
            }).handler({})
            assert.deepEqual([r, nCore], [{ state: 'error', msg: 'anUnexpectedErrorOccurred' }, 0])
        }
    })

    it('RW-04 豁免者(exemptBlock 須為 true): 不做封鎖檢查而執行; 其他真值不算豁免', async function() {
        let { route, seq } = mk()
        let r = await route('x', coreOf(seq, async () => 1), { exemptBlock: true }).handler({ ip: 'bad' })
        assert.deepEqual(r, { state: 'success', msg: 1 })
        assert.deepEqual(seq, ['core', 'core-end'])
        let e2 = mk()
        let r2 = await e2.route('x', coreOf(e2.seq, async () => 1), { exemptBlock: 'y' }).handler({ ip: 'bad' })
        assert.equal(r2.msg, 'ipBlocked')
    })

    it('RW-05 計次: 執行失敗而已查得列者仍計次; 未查得列(未呼叫 onToken)或列主鍵非有效字串者不計次', async function() {
        let e1 = mk()
        await e1.route('x', coreOf(e1.seq, () => Promise.reject('tokenExpired'), { id: 't-9' })).handler({ ip: 'ok' })
        assert.deepEqual(e1.seq, ['block:ok', 'core', 'core-end', 'count:t-9'], '執行失敗者亦於執行結束後才計次')
        for (let tk of [null, {}, { id: '' }, { id: 5 }, undefined]) {
            let e2 = mk()
            await e2.route('x', coreOf(e2.seq, async () => 1, tk)).handler({ ip: 'ok' })
            assert.deepEqual(e2.seq, ['block:ok', 'core', 'core-end'], JSON.stringify(tk))
        }
    })

    it('RW-12 計次完成後才回應: 計次未落定前不送出結果', async function() {
        let release = null
        let onStarted = null
        let started = new Promise((resolve) => {
            onStarted = resolve
        })
        let { route, seq } = mk({
            callApiByToken: () => new Promise((resolve) => {
                release = resolve
                onStarted()
            }),
        })
        let done = false
        let pm = route('x', coreOf(seq, async () => 1, { id: 't-1' })).handler({ ip: 'ok' }).then((r) => {
            done = true
            return r
        })
        await started
        for (let i = 0; i < 5; i++) {
            await new Promise((resolve) => setImmediate(resolve))
        }
        assert.equal(done, false, '計次未落定前不得回應')
        release()
        assert.deepEqual(await pm, { state: 'success', msg: 1 })
    })

    it('RW-06 兩次請求各自計次: 前一次查得之列不殘留到下一次', async function() {
        let { route, seq } = mk()
        let n = 0
        let h = route('x', async (req, { onToken }) => {
            n++
            if (n === 1) {
                onToken({ id: 't-1' })
            }
            return n
        }).handler
        await h({ ip: 'ok' })
        await h({ ip: 'ok' })
        assert.deepEqual(seq.filter((s) => s.startsWith('count')), ['count:t-1'])
    })

    it('RW-07 已知失敗: 語系鍵與權杖類固定字串原樣回傳(對外契約不變), srLog 記 api-error', async function() {
        let known = ['tokenExpired', 'invalid token', 'duplicate tokens', 'invalid timeEnd', 'can not update timeEnd for token', 'failed to delete token', 'can not delete the token']
        for (let k of known) {
            let { route, seq, logs } = mk()
            let r = await route('x', coreOf(seq, () => Promise.reject(k))).handler({ ip: 'ok' })
            assert.deepEqual(r, { state: 'error', msg: k })
            assert.equal(logs.length, 1)
            assert.equal(logs[0].event, 'api-error')
            assert.equal(logs[0].key, k, '已知失敗記其字串')
            //以 Error 拋出同一已知字串者, 亦回字串
            let e2 = mk()
            let r2 = await e2.route('x', coreOf(e2.seq, () => Promise.reject(new Error(k)))).handler({ ip: 'ok' })
            assert.deepEqual(r2, { state: 'error', msg: k })
        }
    })

    it('RW-08 其餘失敗(Error 原文、未知字串、物件、空值、同步拋錯): 回 anUnexpectedErrorOccurred, 回應與 srLog 皆不含原文', async function() {
        let SECRET = 'driver at 192.0.2.9 failed for pw-7f3a'
        let bads = [
            [() => Promise.reject(new Error(SECRET)), '(Error)'],
            [() => Promise.reject(SECRET), '(string)'],
            [() => Promise.reject({ message: SECRET }), '(object)'],
            [() => Promise.reject(null), '(null)'],
            [() => Promise.reject(''), '(string)'],
            [() => {
                throw new TypeError(SECRET)
            }, '(TypeError)'],
        ]
        for (let [i, [f, kind]] of bads.entries()) {
            let { route, seq, logs } = mk()
            let r = await route('x', coreOf(seq, f)).handler({ ip: 'ok' })
            assert.deepEqual(r, { state: 'error', msg: 'anUnexpectedErrorOccurred' }, `第 ${i} 種`)
            assert.deepEqual(logs, [{ event: 'api-error', key: kind }], `第 ${i} 種: 須留紀錄, 只記類別`)
            assert.ok(!JSON.stringify(logs).includes('7f3a'), `第 ${i} 種: srLog 不含原文 ${JSON.stringify(logs)}`)
        }
    })

    it('RW-09 isKnown: 該路由自有之固定訊息原樣回傳, 只對該路由有效; 回傳非 true 者不算', async function() {
        let e1 = mk()
        let core = coreOf(e1.seq, () => Promise.reject('only allowed from ips[1.2.3.4]'))
        let r1 = await e1.route('x', core, { isKnown: (m) => m.startsWith('only allowed') }).handler({ ip: 'ok' })
        assert.equal(r1.msg, 'only allowed from ips[1.2.3.4]')
        let r2 = await e1.route('y', core).handler({ ip: 'ok' })
        assert.equal(r2.msg, 'anUnexpectedErrorOccurred')
        let r3 = await e1.route('z', core, { isKnown: () => 'yes' }).handler({ ip: 'ok' })
        assert.equal(r3.msg, 'anUnexpectedErrorOccurred')
    })

    it('RW-10 render: 收到收斂後之結果與 req、res; 封鎖中者亦經 render', async function() {
        let got = []
        let render = (r, req, res) => {
            got.push([r, req.ip, res])
            return `html:${r.msg}`
        }
        let { route, seq } = mk()
        let h = route('x', coreOf(seq, () => Promise.reject(new Error('raw'))), { render }).handler
        assert.equal(await h({ ip: 'ok' }, 'res1'), 'html:anUnexpectedErrorOccurred')
        assert.equal(await h({ ip: 'bad' }, 'res2'), 'html:ipBlocked')
        assert.deepEqual(got.map((x) => [x[1], x[2]]), [['ok', 'res1'], ['bad', 'res2']])
    })

})


describe('WWebSso.mjs 之 /api/* 路由站點盤點 (R-ROUTE-01)', function() {

    //walk: 走訪全部節點
    let walk = (n, fn) => {
        if (n === null || typeof n !== 'object') {
            return
        }
        if (Array.isArray(n)) {
            n.forEach((x) => walk(x, fn))
            return
        }
        if (typeof n.type === 'string') {
            fn(n)
        }
        for (let [k, v] of Object.entries(n)) {
            if (k !== 'parent') {
                walk(v, fn)
            }
        }
    }

    let code = fs.readFileSync(new URL('../server/WWebSso.mjs', import.meta.url), 'utf8')

    //elements: `let apis = [...]` 之元素
    let elementsOf = (src) => {
        let els = null
        walk(parse(src).ast, (n) => {
            if (n.type === 'VariableDeclarator' && n.id.name === 'apis' && n.init && n.init.type === 'ArrayExpression') {
                els = n.init.elements
            }
        })
        return els
    }

    it('SITE-RW-01 apis 之每一元素皆為 route(...) 或 routeClean(...) 之呼叫, 無自寫之路由物件; 路由名稱全集釘住', function() {
        let els = elementsOf(code)
        assert.ok(els !== null && els.length > 0, '須找到 apis 陣列')
        let kinds = els.map((e) => (e.type === 'CallExpression' ? `${e.callee.name}:${e.arguments[0].value}` : e.type))
        assert.deepEqual(kinds, [
            'routeClean:cleanKpIpCallApi',
            'routeClean:cleanKpAccountLoginFailed',
            'route:logoutSsoUser',
            'route:checkToken',
            'route:refreshToken',
            'route:logoutByToken',
            'route:getSsoUsersList',
            'route:getSsoUserInfor',
            'route:verifyEmail',
        ])
        //鑑別力: 自寫之路由物件會被認出
        assert.deepEqual(elementsOf('let apis = [{ method: \'GET\', path: \'/api/z\' }]').map((e) => e.type), ['ObjectExpression'])
    })

    it('SITE-RW-02 以權杖查驗之 6 條路由皆把 onToken 交給查驗函數(查得者才計次); verifyEmail 之代碼非權杖, 不交', function() {
        let want = {
            logoutSsoUser: 1,
            checkToken: 1,
            refreshToken: 1,
            logoutByToken: 1,
            getSsoUsersList: 1,
            getSsoUserInfor: 2, //key 為 token 與其餘 key 兩個分支
            verifyEmail: 0,
        }
        let got = {}
        for (let e of elementsOf(code)) {
            if (e.callee.name !== 'route') {
                continue
            }
            let n = 0
            walk(e.arguments[1].body, (x) => {
                //p.<函數>(token, ..., { ..., onToken })
                if (x.type === 'CallExpression' && x.callee.type === 'MemberExpression' && x.callee.object.name === 'p') {
                    let last = x.arguments[x.arguments.length - 1]
                    if (last && last.type === 'ObjectExpression' && last.properties.some((q) => q.key && q.key.name === 'onToken' && q.value.name === 'onToken')) {
                        n++
                    }
                }
            })
            got[e.arguments[0].value] = n
        }
        assert.deepEqual(got, want)
    })

    it('SITE-RW-03 路由與資料通道取得來源 IP 及判定封鎖用同一組函數: 包裝收到 pp.getIpByHeaders、pp.getBlockedByConnIp, verifyConn 亦呼叫此兩者', function() {
        assert.ok(/getIpByHeaders: pp\.getIpByHeaders,/.test(code))
        assert.ok(/getBlockedByConnIp: pp\.getBlockedByConnIp,/.test(code))
        let i = code.indexOf('verifyConn: async')
        let seg = code.slice(i, code.indexOf('getUserIdByToken:', i))
        assert.ok(seg.includes('pp.getIpByHeaders(req)'))
        assert.ok(seg.includes('await pp.getBlockedByConnIp(ip)'))
        assert.ok(!/getBlockedByIp\(/.test(code), 'WWebSso 不另寫一份封鎖判定')
    })

})
