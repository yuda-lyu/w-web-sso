//unit-tokenLookup.test.mjs — 依權杖字串查列不得每次讀整張 tokens 表(server/tokenLookup.mjs 與 procCore 之接線)
//
// 依據: spec/流程_查詢使用者資訊.md(權杖查驗之呼叫鏈)、spec/設計要點與取捨.md(權杖查列之對照表)、sgud/rule/rulebook_mechanism.md
//   規則: 回傳之列恆為資料庫現值(登出 / 撤銷 / 封鎖 / 停用 / 改期限立即生效, 含他程序之寫入); 同一權杖之再次查找以主鍵取列, 不讀整張表;
//   重複之權杖字串仍拒(與改前同); 對照表有上限
// TL-*: 查列函數本身(替身 ORM); TLR-*: 真實 w-orm-lmdb, 寫入端為獨立行程; TLC-*: procCore 各查找站點之接線(真實 procCore + 替身資料表)

import assert from 'assert'
import path from 'path'
import fs from 'fs'
import { spawnSync } from 'child_process'
import WOrm from 'w-orm-lmdb/src/WOrmLmdb.mjs'
import { mkEnvSso, errOf, PW_INIT } from './tools/unitEnv.mjs'
import { baselineOfTokens } from '../src/baselineOf.mjs'


//mkFakeWo: 替身資料表, select({ token }) 與 selectByPk 語意同 w-orm-lmdb(回傳複本); nSelect / nPk 計呼叫數
let mkFakeWo = (rows = [], opt = {}) => {
    let kp = new Map(rows.map((r) => [r.id, { ...r }]))
    let wo = {
        kp,
        nSelect: 0,
        nPk: 0,
        select: async (find) => {
            wo.nSelect++
            return [...kp.values()].filter((r) => Object.entries(find || {}).every(([k, v]) => r[k] === v)).map((r) => ({ ...r }))
        },
    }
    if (opt.noPk !== true) {
        wo.selectByPk = async (pk) => {
            wo.nPk++
            let r = kp.get(pk)
            return r === undefined ? null : { ...r }
        }
    }
    return wo
}


let row = (id, token, ext = {}) => ({ id, token, userId: 'u1', timeEnd: 't1', ...ext })


describe('權杖字串查列 (server/tokenLookup.mjs)', function() {
    let createTokenLookup = null

    before(async function() {
        createTokenLookup = (await import('../server/tokenLookup.mjs')).default
    })

    it('TL-01 同一權杖之再次查找不再讀整張表(改以主鍵取列), 回傳內容與全表查詢相同', async function() {
        let wo = mkFakeWo([row('a', 'tk-a'), row('b', 'tk-b')])
        let f = createTokenLookup(wo)
        let r1 = await f.select('tk-a')
        let r2 = await f.select('tk-a')
        let r3 = await f.select('tk-a')
        assert.deepStrictEqual(r1, [row('a', 'tk-a')])
        assert.deepStrictEqual(r2, r1)
        assert.deepStrictEqual(r3, r1)
        assert.strictEqual(wo.nSelect, 1, '僅首次讀整張表')
        assert.strictEqual(wo.nPk, 2)
    })

    it('TL-02 列內容被他方改動(期限、擁有者、isApp): 下一次查找回現值', async function() {
        let wo = mkFakeWo([row('a', 'tk-a')])
        let f = createTokenLookup(wo)
        await f.select('tk-a')
        wo.kp.get('a').timeEnd = 't2'
        wo.kp.get('a').isApp = 'y'
        assert.deepStrictEqual(await f.select('tk-a'), [row('a', 'tk-a', { timeEnd: 't2', isApp: 'y' })])
        assert.strictEqual(wo.nSelect, 1)
    })

    it('TL-03 列被刪除(登出、撤銷): 回空陣列, 其後同一字串重新以全表查詢', async function() {
        let wo = mkFakeWo([row('a', 'tk-a')])
        let f = createTokenLookup(wo)
        await f.select('tk-a')
        wo.kp.delete('a')
        assert.deepStrictEqual(await f.select('tk-a'), [])
        assert.strictEqual(wo.nSelect, 2)
        assert.strictEqual(wo.nPk, 1)
        assert.deepStrictEqual(await f.select('tk-a'), [])
        assert.strictEqual(wo.nSelect, 3, '查無者不快取')
        assert.strictEqual(wo.nPk, 1, '已刪列之對照記錄隨即移出, 不再以舊主鍵取列')
    })

    it('TL-04 列之權杖字串被改: 舊字串回空, 新字串查得', async function() {
        let wo = mkFakeWo([row('a', 'tk-a')])
        let f = createTokenLookup(wo)
        await f.select('tk-a')
        wo.kp.get('a').token = 'tk-new'
        assert.deepStrictEqual(await f.select('tk-a'), [])
        assert.deepStrictEqual(await f.select('tk-new'), [row('a', 'tk-new')])
    })

    it('TL-05 查得 0 筆或多筆不快取(重複之權杖字串每次都回全部, 供呼叫端拒絕)', async function() {
        let wo = mkFakeWo([row('a', 'tk-x'), row('b', 'tk-x')])
        let f = createTokenLookup(wo)
        assert.strictEqual((await f.select('tk-x')).length, 2)
        assert.strictEqual((await f.select('tk-x')).length, 2)
        assert.strictEqual((await f.select('nope')).length, 0)
        assert.strictEqual((await f.select('nope')).length, 0)
        assert.strictEqual(wo.nSelect, 4)
        assert.strictEqual(wo.nPk, 0)
    })

    it('TL-06 ORM 無 selectByPk: 每次走原查詢, 結果同', async function() {
        let wo = mkFakeWo([row('a', 'tk-a')], { noPk: true })
        let f = createTokenLookup(wo)
        await f.select('tk-a')
        assert.deepStrictEqual(await f.select('tk-a'), [row('a', 'tk-a')])
        assert.strictEqual(wo.nSelect, 2)
    })

    it('TL-07 非字串與空字串原樣交原查詢, 不快取; 只回欄位值相符之列, 不得回整張表', async function() {
        let wo = mkFakeWo([row('a', ''), row('b', 'tk-b')])
        let f = createTokenLookup(wo)
        for (let v of ['', undefined, null, 5, {}]) {
            let want = v === '' ? ['a'] : []
            assert.deepStrictEqual((await f.select(v)).map((r) => r.id), want, String(v))
            assert.deepStrictEqual((await f.select(v)).map((r) => r.id), want, String(v))
        }
        assert.strictEqual(wo.nSelect, 10)
        assert.strictEqual(wo.nPk, 0)
    })

    it('TL-08 列之主鍵非非空字串者不快取', async function() {
        let wo = mkFakeWo()
        wo.select = async () => {
            wo.nSelect++
            return [{ id: 7, token: 'tk' }]
        }
        let f = createTokenLookup(wo)
        await f.select('tk')
        await f.select('tk')
        assert.strictEqual(wo.nSelect, 2)
        assert.strictEqual(wo.nPk, 0)
    })

    it('TL-09 對照表有上限: 超過上限逐出最早放入者, 其餘仍以主鍵取列; 逐出者回到全表查詢', async function() {
        let wo = mkFakeWo(['a', 'b', 'c', 'd'].map((k) => row(k, `tk-${k}`)))
        let f = createTokenLookup(wo, 3)
        for (let k of ['a', 'b', 'c', 'd']) {
            await f.select(`tk-${k}`)
        }
        assert.strictEqual(wo.nSelect, 4)
        for (let k of ['b', 'c', 'd']) {
            await f.select(`tk-${k}`)
        }
        assert.strictEqual(wo.nSelect, 4, 'b c d 仍在對照表')
        await f.select('tk-a')
        assert.strictEqual(wo.nSelect, 5, 'a 已被逐出')
    })

    it('TL-10 上限須為正整數, 否則建立時即拋錯', function() {
        let wo = mkFakeWo()
        for (let v of [0, -1, 1.5, '3', null, NaN, Infinity]) {
            assert.throws(() => createTokenLookup(wo, v), /invalid maxSize/, String(v))
        }
    })

    it('TL-11 clear(): 清空後重走全表; 清空之前發出、之後才返回之查詢不得把結果放回', async function() {
        let wo = mkFakeWo([row('a', 'tk-a')])
        let f = createTokenLookup(wo)
        await f.select('tk-a')
        f.clear()
        await f.select('tk-a')
        assert.strictEqual(wo.nSelect, 2)

        //在途之查詢: select 停在閘門, 期間 clear()(模擬清單存檔完成)
        f.clear()
        let release = null
        let onEnter = null
        let entered = new Promise((resolve) => {
            onEnter = resolve
        })
        let sel = wo.select
        wo.select = async (find) => {
            let r = await sel(find)
            await new Promise((resolve) => {
                release = resolve
                onEnter()
            })
            return r
        }
        let pm = f.select('tk-a')
        await entered
        f.clear()
        release()
        await pm
        wo.select = sel
        let n = wo.nSelect
        await f.select('tk-a')
        assert.strictEqual(wo.nSelect, n + 1, '清空期間在途之查詢未放回對照表')
    })

    it('TL-12 隨機交錯 3000 步(新增、刪除、改字串、改欄位、查找): 查找結果恆等於直接全表查詢', async function() {
        let seed = 20261220
        let rnd = (n) => {
            seed = (seed * 1103515245 + 12345) % 2147483648
            return Math.floor((seed / 2147483648) * n)
        }
        let wo = mkFakeWo()
        //direct: 全表過濾之預期值(不經受測函數)
        let direct = (tk) => [...wo.kp.values()].filter((r) => r.token === tk).map((r) => ({ ...r }))
        let f = createTokenLookup(wo, 5)
        let tokens = ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7']
        let nId = 0
        for (let i = 0; i < 3000; i++) {
            let act = rnd(10)
            let ids = [...wo.kp.keys()]
            if (act === 0) {
                //新增: 權杖字串由伺服端亂數產生, 不與現存列重複(曾被刪除者可重現, 以驗舊快取之核對)
                let free = tokens.filter((tk) => direct(tk).length === 0)
                if (free.length > 0) {
                    wo.kp.set(`i${++nId}`, row(`i${nId}`, free[rnd(free.length)]))
                }
            }
            else if (act === 1 && ids.length > 0) {
                wo.kp.delete(ids[rnd(ids.length)])
            }
            else if (act === 2 && ids.length > 0) {
                wo.kp.get(ids[rnd(ids.length)]).token = tokens[rnd(tokens.length)]
                f.clear() //改字串屬清單存檔, 其後清空對照表(接線見 TLC-05)
            }
            else if (act === 3 && ids.length > 0) {
                wo.kp.get(ids[rnd(ids.length)]).timeEnd = `t${i}`
            }
            else {
                let tk = tokens[rnd(tokens.length)]
                let got = await f.select(tk)
                assert.deepStrictEqual(got, direct(tk), `step ${i} token ${tk}`)
            }
        }
        assert.ok(wo.nPk > 100, `命中路徑須有跑到(nPk=${wo.nPk}), 否則本案無鑑別力`)
    })

    it('TL-14 同一新權杖之並發查找(對照表已滿): 只逐出 1 筆, 不因重複放入再逐出一筆', async function() {
        let wo = mkFakeWo(['a', 'b', 'c'].map((k) => row(k, `tk-${k}`)))
        let f = createTokenLookup(wo, 2)
        await f.select('tk-a')
        await f.select('tk-b')
        await Promise.all([f.select('tk-c'), f.select('tk-c')])
        let n = wo.nSelect
        await f.select('tk-b')
        await f.select('tk-c')
        assert.strictEqual(wo.nSelect, n, 'b 與 c 皆仍在對照表')
    })

    it('TL-15 主鍵取列以 reject 表示查無(或讀取失敗): 走原查詢回現值, 原查詢亦失敗者照舊拋錯', async function() {
        let wo = mkFakeWo([row('a', 'tk-a')])
        let f = createTokenLookup(wo)
        await f.select('tk-a')
        let pk = wo.selectByPk
        wo.selectByPk = async () => Promise.reject(new Error('not found'))
        assert.deepStrictEqual(await f.select('tk-a'), [row('a', 'tk-a')])
        assert.strictEqual(wo.nSelect, 2)
        wo.kp.delete('a')
        assert.deepStrictEqual(await f.select('tk-a'), [])
        wo.selectByPk = pk
        let sel = wo.select
        wo.select = async () => Promise.reject(new Error('db down'))
        await assert.rejects(f.select('tk-a'), /db down/)
        wo.select = sel
    })

    it('TL-16 hold(): 持有期間每次走原查詢且不寫入對照表, 全部釋放後恢復; 重複釋放無作用', async function() {
        let wo = mkFakeWo([row('a', 'tk-a')])
        let f = createTokenLookup(wo)
        await f.select('tk-a')
        let r1 = f.hold()
        let r2 = f.hold()
        await f.select('tk-a')
        await f.select('tk-a')
        assert.strictEqual(wo.nSelect, 3, '持有期間走原查詢')
        assert.strictEqual(wo.nPk, 0)
        r1()
        r1()
        await f.select('tk-a')
        assert.strictEqual(wo.nSelect, 4, '另一持有者仍在(重複釋放不得抵銷他人之持有)')
        r2()
        await f.select('tk-a')
        await f.select('tk-a')
        assert.strictEqual(wo.nSelect, 5, '全部釋放後首次讀整張表, 其後以主鍵取列')
        assert.strictEqual(wo.nPk, 1)
    })

    it('TL-13 [記載之界線] 快取後他程序以直寫方式造成重複字串: 已快取者仍只回原列(不回他列); clear() 後回 2 列由呼叫端拒絕', async function() {
        let wo = mkFakeWo([row('a', 'tk-a', { userId: 'u-a' })])
        let f = createTokenLookup(wo)
        await f.select('tk-a')
        wo.kp.set('b', row('b', 'tk-a', { userId: 'u-b' }))
        assert.deepStrictEqual(await f.select('tk-a'), [row('a', 'tk-a', { userId: 'u-a' })])
        f.clear()
        assert.strictEqual((await f.select('tk-a')).length, 2)
    })

})


describe('權杖字串查列: 真實 w-orm-lmdb, 寫入端為另一行程', function() {
    let dir = path.resolve('./test/_tmp/unit-tokenLookup')
    let conn = null
    let wo = null

    let write = (op, data) => {
        let r = spawnSync(process.execPath, ['./test/tools/lmdbWriter.mjs', conn.url, conn.db, conn.cl, op, JSON.stringify(data)], { encoding: 'utf8', windowsHide: true })
        assert.strictEqual(r.status, 0, `寫入行程失敗: ${r.stderr}`)
        return JSON.parse(r.stdout)
    }

    before(async function() {
        fs.rmSync(dir, { recursive: true, force: true })
        fs.mkdirSync(dir, { recursive: true })
        conn = { url: dir, db: 'tl', cl: 'tokens' }
        wo = new WOrm(conn)
        await wo.insert([row('r1', 'tk-1'), row('r2', 'tk-2')])
    })

    after(async function() {
        await wo.close?.()
        fs.rmSync(dir, { recursive: true, force: true })
    })

    it('TLR-01 他程序改期限 / 刪除 / 新增 / 改字串: 下一次查找即為資料庫現值; 再次查找以主鍵取列', async function() {
        let createTokenLookup = (await import('../server/tokenLookup.mjs')).default
        let nScan = 0
        let counted = {
            select: (find) => {
                nScan++
                return wo.select(find)
            },
            selectByPk: (pk) => wo.selectByPk(pk),
        }
        let f = createTokenLookup(counted)

        assert.strictEqual((await f.select('tk-1'))[0].timeEnd, 't1')
        assert.strictEqual(nScan, 1)

        //他程序改期限(續期 / 到期)
        write('save', [{ id: 'r1', timeEnd: 't2' }])
        assert.strictEqual((await f.select('tk-1'))[0].timeEnd, 't2')
        assert.strictEqual(nScan, 1, '命中對照表時不讀整張表')

        //他程序刪除(登出 / 撤銷)
        write('del', [{ id: 'r1' }])
        assert.deepStrictEqual(await f.select('tk-1'), [])

        //他程序新增
        write('insert', [row('r3', 'tk-3')])
        assert.strictEqual((await f.select('tk-3'))[0].id, 'r3')

        //他程序改字串
        await f.select('tk-2')
        write('save', [{ id: 'r2', token: 'tk-2b' }])
        assert.deepStrictEqual(await f.select('tk-2'), [])
        assert.strictEqual((await f.select('tk-2b'))[0].id, 'r2')
    })

})


//wirePk: 為替身 tokens 表補 selectByPk, 並計「以權杖字串全表查詢」之次數(select 之條件含 token 鍵)
let wirePk = (env) => {
    let t = env.tokens
    let sel = t.select
    let st = { scan: 0, pk: 0 }
    t.select = async (find) => {
        if (find !== null && typeof find === 'object' && find.token !== undefined) {
            st.scan++
        }
        return sel(find)
    }
    t.selectByPk = async (pk) => {
        st.pk++
        return t.get(pk) ?? null
    }
    return st
}


describe('權杖字串查列: procCore 各查找站點之接線', function() {

    it('TLC-01 checkToken 同一權杖重複呼叫只在首次讀整張表', async function() {
        let env = mkEnvSso()
        let st = wirePk(env)
        for (let i = 0; i < 5; i++) {
            assert.strictEqual(await env.p.checkToken('tk-a1'), true)
        }
        assert.strictEqual(st.scan, 1)
    })

    it('TLC-02 查目標權杖(getUserByToken、checkTokenAndGetUserByToken)重複呼叫只在首次讀整張表', async function() {
        let env = mkEnvSso()
        let st = wirePk(env)
        for (let i = 0; i < 3; i++) {
            assert.strictEqual((await env.p.getUserByToken('tk-b1')).id, 'u-b')
        }
        assert.strictEqual(st.scan, 1, 'getUserByToken(getActorByToken 之查列)')
        for (let i = 0; i < 3; i++) {
            assert.strictEqual((await env.p.checkTokenAndGetUserByToken('tk-admin', 'tk-b1')).id, 'u-b')
        }
        assert.strictEqual(st.scan, 2, '呼叫端自身權杖 tk-admin 首次讀一次')
    })

    it('TLC-03 refreshToken 與 logoutByToken 之查列走對照表; 登出後立即無效', async function() {
        let env = mkEnvSso()
        let st = wirePk(env)
        await env.p.checkToken('tk-a1')
        await env.p.refreshToken('tk-a1')
        await env.p.refreshToken('tk-a1')
        assert.strictEqual(st.scan, 1)
        await env.p.logoutByToken('tk-a1')
        assert.strictEqual(st.scan, 1)
        assert.strictEqual(await errOf(env.p.checkToken('tk-a1')), 'tokenExpired')
        assert.strictEqual(await errOf(env.p.refreshToken('tk-a1')) !== null, true)
    })

    it('TLC-04 快取命中之後他處改列(刪除、到期、使用者停用): 下一次查驗立即反映', async function() {
        let env = mkEnvSso()
        wirePk(env)
        for (let tk of ['tk-a1', 'tk-b1']) {
            assert.strictEqual(await env.p.checkToken(tk), true)
        }
        env.tokens.kp.get('t-a1').timeEnd = '2020-01-01T00:00:00.000+08:00'
        assert.strictEqual(await errOf(env.p.checkToken('tk-a1')), 'tokenExpired', '到期')
        env.users.kp.get('u-b').isActive = 'n'
        assert.strictEqual(await errOf(env.p.checkToken('tk-b1')), 'tokenExpired', '停用')
        env.users.kp.get('u-b').isActive = 'y'
        assert.strictEqual(await env.p.checkToken('tk-b1'), true)
        env.tokens.kp.delete('t-b1')
        assert.strictEqual(await errOf(env.p.checkToken('tk-b1')), 'tokenExpired', '刪除')
    })

    it('TLC-05 後台清單存檔把一列之權杖字串改為另一列者: 兩者之查驗仍判重複而拒絕(改前行為), 原列已快取亦同', async function() {
        let env = mkEnvSso()
        let st = wirePk(env)
        assert.strictEqual(await env.p.checkToken('tk-a1'), true)
        assert.strictEqual(await env.p.checkToken('tk-b1'), true)
        let c = { rows: await env.p.getTokensList() }
        Object.assign(c, baselineOfTokens(c.rows))
        let rows = c.rows.map((x) => (x.id === 't-b1' ? { ...x, token: 'tk-a1' } : x))
        assert.strictEqual(await errOf(env.p.checkTokenAndUpdateTokensList('tk-admin', rows, {}, { baseline: c.baseline, baselineSession: c.baselineSession })), null, '存檔成功')
        assert.strictEqual(env.tokens.get('t-b1').token, 'tk-a1')
        assert.strictEqual(await errOf(env.p.checkToken('tk-a1')), 'tokenExpired', '兩列同字串')
        assert.strictEqual(await errOf(env.p.checkToken('tk-b1')), 'tokenExpired', '舊字串已無列')

        //存檔完成後對照表恢復使用
        assert.strictEqual(await env.p.checkToken('tk-admin'), true)
        let n = st.scan
        assert.strictEqual(await env.p.checkToken('tk-admin'), true)
        assert.strictEqual(st.scan, n)
    })

    it('TLC-06 登入產生之新權杖: 首次查驗讀整張表, 其後以主鍵取列', async function() {
        let env = mkEnvSso()
        let st = wirePk(env)
        let u = await env.p.loginByAccountAndPassword('auser', PW_INIT)
        assert.strictEqual(typeof u.token, 'string')
        for (let i = 0; i < 3; i++) {
            assert.strictEqual(await env.p.checkToken(u.token), true)
        }
        assert.strictEqual(st.scan, 1)
    })

    it('TLC-07 清單存檔寫入途中(庫內已出現重複字串、整批未完)之查驗即判重複; 寫入中途失敗者亦同', async function() {
        for (let failAfter of [false, true]) {
            let env = mkEnvSso()
            wirePk(env)
            assert.strictEqual(await env.p.checkToken('tk-a1'), true)
            let c = { rows: await env.p.getTokensList() }
            Object.assign(c, baselineOfTokens(c.rows))
            let rows = c.rows.map((x) => (x.id === 't-b1' ? { ...x, token: 'tk-a1' } : x))

            //save 寫完重複字串之列後停在閘門, 期間發出查驗
            let release = null
            let onEnter = null
            let entered = new Promise((resolve) => {
                onEnter = resolve
            })
            let save = env.tokens.save
            env.tokens.save = async (data, opt) => {
                let r = await save(data, opt)
                env.tokens.save = save
                await new Promise((resolve) => {
                    release = resolve
                    onEnter()
                })
                if (failAfter) {
                    return Promise.reject(new Error('injected fail after write'))
                }
                return r
            }
            let pmSave = errOf(env.p.checkTokenAndUpdateTokensList('tk-admin', rows, {}, { baseline: c.baseline, baselineSession: c.baselineSession }))
            await entered
            assert.strictEqual(env.tokens.get('t-b1').token, 'tk-a1', '前置: 重複字串已落地')
            assert.strictEqual(await errOf(env.p.checkToken('tk-a1')), 'tokenExpired', `寫入途中 failAfter=${failAfter}`)
            release()
            assert.strictEqual(await pmSave, failAfter ? 'saveWriteFail' : null)
            assert.strictEqual(await errOf(env.p.checkToken('tk-a1')), 'tokenExpired', `寫入後 failAfter=${failAfter}`)
            assert.strictEqual(await errOf(env.p.checkToken('tk-b1')), 'tokenExpired')
        }
    })

})
