//unit-batchSelect.test.mjs — 未登入者可觸發之查列(權杖字串、驗證信代碼、來源 IP)合併讀取整張表, 且查無者不取表鎖(server/batchSelect.mjs 與 procCore 之接線)
//
// 依據: sgud/rule/rulebook_mechanism.md R-SCAN-01、R-TOKEN-LOOKUP-01; spec/設計要點與取捨.md ADR-113、ADR-112
//   規則: 同一時間至多一次整張表讀取; 讀取期間到達之查詢併入下一次讀取(不得用自己到達之前就開始之讀取結果); 一次讀取之結果供該批全部查詢比對; 不留任何快取;
//   refreshToken、logoutByToken、verifyEmail 先於鎖外判定存在, 查無即回而不取鎖, 存在者取鎖後重讀再判
// BS-*: 合併讀取函數本身(替身 ORM, 以閘門控制讀取之起訖); BP-*: procCore 各站點之接線(真實 procCore + 真實表鎖 + 替身資料表)

import assert from 'assert/strict'
import createBatchSelect from '../server/batchSelect.mjs'
import createTokenLookup from '../server/tokenLookup.mjs'
import { mkEnvSso, mkProtect, errOf, holdLocks, track, sleep, mkToken, mkIp } from './tools/unitEnv.mjs'


//mkGateWo: 替身資料表. 讀取於呼叫當下取快照(其後之寫入不影響該次結果, 語意同資料庫之讀取交易), gated 為 true 時停在閘門直到 release()
let mkGateWo = (rows = []) => {
    let kp = new Map(rows.map((r) => [r.id, { ...r }]))
    let wo = {
        kp,
        finds: [], //各次讀取之條件(未給條件為 undefined)
        nRunning: 0,
        nMaxRunning: 0,
        gated: false,
        err: null,
        waits: [],
        release: () => {
            let ws = wo.waits
            wo.waits = []
            ws.forEach((f) => f())
        },
        select: async (find) => {
            wo.finds.push(find)
            wo.nRunning++
            wo.nMaxRunning = Math.max(wo.nMaxRunning, wo.nRunning)
            let rs = [...kp.values()].filter((r) => Object.entries(find || {}).every(([k, v]) => r[k] === v)).map((r) => ({ ...r }))
            let err = wo.err
            if (wo.gated) {
                await new Promise((resolve) => {
                    wo.waits.push(resolve)
                })
            }
            wo.nRunning--
            if (err !== null) {
                throw err
            }
            return rs
        },
    }
    return wo
}


//turn: 讓出 n 輪事件迴圈
let turn = async (n = 1) => {
    for (let i = 0; i < n; i++) {
        await new Promise((resolve) => setImmediate(resolve))
    }
}


//untilReads: 等第 n 次讀取開始(閘門狀態下)
let untilReads = async (wo, n) => {
    for (let i = 0; i < 1000 && wo.finds.length < n; i++) {
        await turn()
    }
    assert.equal(wo.finds.length, n, `應開始第 ${n} 次讀取`)
}


describe('合併讀取整張表 (server/batchSelect.mjs, R-SCAN-01)', function() {

    it('BS-01 同時到達之 50 個互異值: 只讀一次整張表, 各得自己之列', async function() {
        let wo = mkGateWo([{ id: 'a', token: 'k3' }, { id: 'b', token: 'k7' }, { id: 'c', token: 'k7' }, { id: 'd', token: 'other' }])
        let select = createBatchSelect(wo, 'token')
        let rs = await Promise.all(Array.from({ length: 50 }, (_, i) => select(`k${i}`)))
        assert.deepEqual(wo.finds, [undefined], '一次, 且為無條件之讀取')
        rs.forEach((r, i) => {
            let want = i === 3 ? ['a'] : i === 7 ? ['b', 'c'] : []
            assert.deepEqual(r.map((x) => x.id), want, `k${i}`)
        })
    })

    it('BS-02 第一個查詢已開始讀取後才到達之 49 個: 併入下一次讀取, 合計至多 2 次且不重疊', async function() {
        let wo = mkGateWo([{ id: 'a', token: 'k3' }])
        wo.gated = true
        let select = createBatchSelect(wo, 'token')
        let pms = [select('k0')]
        await untilReads(wo, 1)
        for (let i = 1; i < 50; i++) {
            pms.push(select(`k${i}`))
            if (i % 10 === 0) {
                await turn(3) //分散於多輪到達, 讀取未結束前不得另起一次
            }
        }
        assert.equal(wo.finds.length, 1, '讀取期間不另起讀取')
        wo.release()
        await untilReads(wo, 2)
        wo.release()
        let rs = await Promise.all(pms)
        assert.equal(wo.finds.length, 2)
        assert.equal(wo.nMaxRunning, 1, '同一時間至多一次讀取')
        assert.deepEqual(rs[3].map((x) => x.id), ['a'])
        assert.equal(rs.filter((r) => r.length > 0).length, 1)
    })

    it('BS-03 讀取開始後才寫入之列: 寫入完成後發出之查詢必得查得(交錯 20 次, 各次之等待中查詢數與到達輪數不同)', async function() {
        for (let k = 0; k < 20; k++) {
            let wo = mkGateWo([{ id: 'x', token: 'x' }])
            wo.gated = true
            let select = createBatchSelect(wo, 'token')
            let early = select('fresh') //於寫入之前發出, 使用其後開始之第 1 次讀取
            await untilReads(wo, 1)
            let others = Array.from({ length: k % 5 }, (_, i) => select(`none-${i}`))
            wo.kp.set('f', { id: 'f', token: 'fresh', n: k }) //第 1 次讀取已取快照, 其結果必不含本列
            await turn(k % 4)
            let late = select('fresh') //寫入完成後發出
            wo.release()
            await untilReads(wo, 2)
            wo.release()
            assert.deepEqual(await early, [], `第 ${k} 次: 前提, 第 1 次讀取之快照不含新列`)
            assert.deepEqual(await late, [{ id: 'f', token: 'fresh', n: k }], `第 ${k} 次: 寫入完成後之查詢須查得`)
            assert.ok((await Promise.all(others)).every((r) => r.length === 0))
            assert.equal(wo.finds.length, 2)
        }
    })

    it('BS-04 讀取失敗: 該批全部以原錯誤 reject; 等待中者與其後之查詢重新讀取而成功', async function() {
        let wo = mkGateWo([{ id: 'a', token: 'k1' }])
        wo.gated = true
        wo.err = new Error('read failed')
        let select = createBatchSelect(wo, 'token')
        let p1 = [errOf(select('k1')), errOf(select('k2'))]
        await untilReads(wo, 1)
        wo.err = null
        let p2 = select('k1')
        wo.release()
        let errs = await Promise.all(p1)
        assert.deepEqual(errs.map((e) => e && e.message), ['read failed', 'read failed'])
        await untilReads(wo, 2)
        wo.release()
        assert.deepEqual((await p2).map((x) => x.id), ['a'])
        wo.gated = false
        assert.deepEqual((await select('k1')).map((x) => x.id), ['a'], '失敗後仍可再用')
    })

    it('BS-05 同一值之多個查詢: 只以該值作條件讀取一次, 各得獨立之列物件', async function() {
        let wo = mkGateWo([{ id: 'a', token: 'k1', perms: ['p'] }, { id: 'b', token: 'k2', perms: [] }])
        let select = createBatchSelect(wo, 'token')
        let [r1, r2] = await Promise.all([select('k1'), select('k1')])
        assert.deepEqual(wo.finds, [{ token: 'k1' }], '只有一種值時沿用條件查詢')
        r1[0].perms.push('changed')
        r1[0].id = 'changed'
        assert.deepEqual(r2, [{ id: 'a', token: 'k1', perms: ['p'] }], '一方改動其列不影響另一方')
        //多種值: 同值者亦各得獨立之列
        let [r3, r4] = await Promise.all([select('k1'), select('k1'), select('k2')])
        r3[0].perms.push('changed')
        assert.deepEqual(r4[0].perms, ['p'])
    })

    it('BS-06 比對為嚴格相等: 型別不同之欄位值不算符合', async function() {
        let wo = mkGateWo([{ id: 'a', token: 1 }, { id: 'b' }])
        let select = createBatchSelect(wo, 'token')
        assert.deepEqual(await Promise.all([select('1'), select('undefined')]), [[], []])
    })

    it('BS-09 整張表之讀取結果含值為 null 之列(外部程式直寫資料庫): 略過該列, 同批各值各得正確之列', async function() {
        for (let empty of [null, undefined]) {
            let n = 0
            let wo = {
                select: async () => {
                    n++
                    return [empty, { id: 'a', token: 'k1' }, empty, { id: 'b', token: 'k2' }, { id: 'c', token: 'k2' }, empty]
                },
            }
            let select = createBatchSelect(wo, 'token')
            let rs = await Promise.all([select('k1'), select('k2'), select('k3')])
            assert.equal(n, 1, '前提: 三種值合併為一次整張表讀取')
            assert.deepEqual(rs.map((r) => r.map((x) => x.id)), [['a'], ['b', 'c'], []], String(empty))
        }
    })

    it('BS-10 同批只有一種查詢值: 以條件查詢讀取, 其結果原樣交回(比對規則屬該 ORM, 如不分大小寫之資料庫), 不再自行過濾', async function() {
        let calls = []
        let wo = {
            select: async (...args) => {
                calls.push(args)
                return [{ id: 'a', ip: 'ab::1' }, { id: 'b', ip: 'AB::1' }]
            },
        }
        let select = createBatchSelect(wo, 'ip')
        let rs = await Promise.all([select('AB::1'), select('AB::1')])
        assert.deepEqual(calls, [[{ ip: 'AB::1' }]], '一次條件查詢')
        assert.deepEqual(rs.map((r) => r.map((x) => x.id)), [['a', 'b'], ['a', 'b']])
    })

    it('BS-11 查詢全數落定後不再讀取; 其後之查詢另起一次', async function() {
        let wo = mkGateWo([{ id: 'a', token: 'k1' }])
        let select = createBatchSelect(wo, 'token')
        await Promise.all([select('k1'), select('k2')])
        await turn(20)
        assert.equal(wo.finds.length, 1, '無等待中之查詢時不得再讀取')
        assert.deepEqual((await select('k1')).map((x) => x.id), ['a'])
        await turn(20)
        assert.equal(wo.finds.length, 2)
    })

    it('BS-07 每一輪事件迴圈至多一次讀取: 兩次讀取之間其他已就緒之工作得以執行', async function() {
        let order = []
        let p2 = null
        let wo = {
            select: async () => {
                order.push('read')
                if (p2 === null) {
                    setImmediate(() => order.push('other')) //第 1 次讀取期間就緒之其他工作
                    p2 = select('k2') //第 1 次讀取期間到達之查詢
                }
                return []
            },
        }
        let select = createBatchSelect(wo, 'token')
        await select('k1')
        await p2
        assert.deepEqual(order, ['read', 'other', 'read'])
    })

    it('BS-08 權杖查列: 已在對照表內之權杖於整張表讀取進行中仍以主鍵取列, 不等該次讀取', async function() {
        let wo = mkGateWo([{ id: 'a', token: 'tk-a' }])
        let nPk = 0
        wo.selectByPk = async (id) => {
            nPk++
            return { ...wo.kp.get(id) }
        }
        let f = createTokenLookup(wo)
        await f.select('tk-a')
        wo.gated = true
        let pend = track(f.select('none-1'))
        await untilReads(wo, 2)
        assert.deepEqual(await f.select('tk-a'), [{ id: 'a', token: 'tk-a' }])
        assert.equal(nPk, 1)
        assert.equal(pend.state.done, false, '前提: 該次整張表讀取仍在進行')
        wo.release()
        await pend.pm
        assert.deepEqual(pend.state.value, [])
    })

})


describe('procCore 各站點之合併讀取與鎖外判定 (R-SCAN-01)', function() {

    //sites: 未登入者可觸發之查列站點; none 為查無時之固定鍵, table 為所查之資料表
    let sites = [
        { name: 'checkToken', table: 'tokens', run: (env, v) => env.p.checkToken(v), none: 'tokenExpired' },
        { name: 'refreshToken', table: 'tokens', run: (env, v) => env.p.refreshToken(v), none: 'invalid token' },
        { name: 'logoutByToken', table: 'tokens', run: (env, v) => env.p.logoutByToken(v), none: 'invalid token' },
        { name: 'getUserByToken', table: 'tokens', run: (env, v) => env.p.getUserByToken(v), none: null },
        { name: 'verifyEmail', table: 'users', run: (env, v) => env.p.verifyEmail(v), none: 'verifyEmailInvalidToken' },
    ]

    for (let s of sites) {
        it(`BP-01[${s.name}] 50 個同時之查無查詢至多讀整張 ${s.table} 表 2 次, 各回原固定鍵`, async function() {
            let env = mkEnvSso()
            let n0 = env[s.table].calls.select
            let errs = await Promise.all(Array.from({ length: 50 }, (_, i) => errOf(s.run(env, `none-${i}`))))
            let n = env[s.table].calls.select - n0
            assert.ok(n >= 1 && n <= 2, `讀取次數 ${n}`)
            for (let e of errs) {
                assert.ok(e !== null, '須拒絕')
                if (s.none !== null) {
                    assert.equal(e, s.none)
                }
            }
        })
    }

    it('BP-02 refreshToken / logoutByToken / verifyEmail 查無者: 他人持有表鎖時不等待而立即回固定鍵', async function() {
        for (let s of sites.filter((x) => ['refreshToken', 'logoutByToken', 'verifyEmail'].includes(x.name))) {
            let env = mkEnvSso()
            let h = await holdLocks(env, ['tokens', 'users'])
            let t = track(s.run(env, 'none-1'))
            await Promise.race([t.pm, sleep(3000)])
            let done = t.state.done
            h.release()
            await h.done
            await t.pm
            assert.equal(done, true, `${s.name}: 查無者不得等待表鎖`)
            assert.equal(t.state.err, s.none, s.name)
        }
    })

    it('BP-03 存在者仍取鎖並於鎖內重讀: 等鎖期間該列被刪除者依查無拒絕, 不寫入', async function() {
        let cases = [
            { s: sites.find((x) => x.name === 'refreshToken'), v: 'tk-a1', id: 't-a1' },
            { s: sites.find((x) => x.name === 'logoutByToken'), v: 'tk-a1', id: 't-a1' },
            { s: sites.find((x) => x.name === 'verifyEmail'), v: 'tv-1', id: 'u-v' },
        ]
        for (let { s, v, id } of cases) {
            let env = mkEnvSso()
            let h = await holdLocks(env, ['tokens', 'users'])
            let t = track(s.run(env, v))
            await sleep(60)
            assert.equal(t.state.done, false, `${s.name}: 存在者須等表鎖`)
            env[s.table].kp.delete(id)
            h.release()
            await h.done
            await t.pm
            assert.equal(t.state.err, s.none, s.name)
            assert.equal(env[s.table].calls.save + env[s.table].calls.del, 0, `${s.name}: 不寫入`)
        }
    })

    it('BP-04 重複之權杖字串: 鎖外判定不擋, 由鎖內以既有訊息拒絕(與改前同)', async function() {
        for (let name of ['refreshToken', 'logoutByToken']) {
            let env = mkEnvSso()
            env.tokens.kp.set('t-dup', mkToken('t-dup', 'tk-a1', 'u-b'))
            assert.equal(await errOf(env.p[name]('tk-a1')), 'duplicate tokens', name)
        }
    })

    it('BP-05 來源 IP 之封鎖查詢: 50 個互異 IP 同時檢查至多讀整張 ips 表 2 次, 封鎖中者判為封鎖、其餘不受影響', async function() {
        let env = mkEnvSso()
        env.ips.kp.set('ip-b', mkIp('ip-b', '192.0.2.7', { timeBlocked: '2099-01-01T00:00:00.000+08:00' }))
        let { pp } = mkProtect(env)
        let n0 = env.ips.calls.select
        let rs = await Promise.all(Array.from({ length: 50 }, (_, i) => pp.getBlockedByIp(`192.0.2.${i}`)))
        let n = env.ips.calls.select - n0
        assert.ok(n >= 1 && n <= 2, `讀取次數 ${n}`)
        assert.deepEqual(rs.map((b, i) => (b ? i : -1)).filter((i) => i >= 0), [7])
    })

    it('BP-08 getIpByKV: 以 ip 以外之欄位查列者, 依該欄位比對(不誤當成 ip 欄); 查無者 reject', async function() {
        let env = mkEnvSso()
        env.ips.kp.set('ip-b', mkIp('ip-b', '192.0.2.7'))
        assert.equal((await env.p.getIpByKV('id', 'ip-b')).ip, '192.0.2.7')
        assert.equal((await env.p.getIpByKV('ip', '192.0.2.7')).id, 'ip-b')
        assert.match(String(await errOf(env.p.getIpByKV('id', '192.0.2.7'))), /can not find the ip/)
    })

    it('BP-06 opt.onToken: 查得唯一列時交出該列一次; 查無、重複、空字串不呼叫', async function() {
        let runs = {
            checkToken: (env, v, onToken) => env.p.checkToken(v, { onToken }),
            refreshToken: (env, v, onToken) => env.p.refreshToken(v, { onToken }),
            logoutByToken: (env, v, onToken) => env.p.logoutByToken(v, { onToken }),
        }
        for (let [name, run] of Object.entries(runs)) {
            let env = mkEnvSso()
            env.tokens.kp.set('t-d1', mkToken('t-d1', 'tk-dup', 'u-b'))
            env.tokens.kp.set('t-d2', mkToken('t-d2', 'tk-dup', 'u-b'))
            let got = []
            let onToken = (tk) => got.push(tk.id)
            for (let v of ['none', 'tk-dup', '']) {
                assert.ok(await errOf(run(env, v, onToken)) !== null, `${name}[${v}]`)
            }
            assert.deepEqual(got, [], name)
            await run(env, 'tk-a1', onToken)
            assert.deepEqual(got, ['t-a1'], name)
            //逾期者亦查得列, 仍交出(執行失敗與否不影響計次)
            env.tokens.kp.set('t-x', mkToken('t-x', 'tk-x', 'u-b', { timeEnd: '2020-01-01T00:00:00.000+08:00' }))
            await errOf(run(env, 'tk-x', onToken))
            assert.deepEqual(got, ['t-a1', 't-x'], name)
            //未給 onToken 者照常執行
            assert.equal(await errOf(run(env, 'tk-b1', undefined)), null, name)
        }
    })

    it('BP-07 opt.onToken: 查得列而因擁有者停用或已不存在、應用系統金鑰續期等原因拒絕者, 仍交出該列一次', async function() {
        //[函數, 權杖, 列主鍵, 固定鍵, 環境之變更]
        let cases = [
            ['checkToken', 'tk-a1', 't-a1', 'tokenExpired', (env) => env.users.kp.set('u-a', { ...env.users.get('u-a'), isActive: 'n' })],
            ['checkToken', 'tk-a1', 't-a1', 'tokenExpired', (env) => env.users.kp.delete('u-a')],
            ['refreshToken', 'tk-app1', 't-app1', 'tokenAppNoRefresh', () => {}],
        ]
        for (let [i, [name, token, id, err, change]] of cases.entries()) {
            let env = mkEnvSso()
            change(env)
            let got = []
            assert.equal(await errOf(env.p[name](token, { onToken: (tk) => got.push(tk.id) })), err, `第 ${i} 種`)
            assert.deepEqual(got, [id], `第 ${i} 種`)
        }
    })

})
