import assert from 'assert'
import getUserByToken from '../src/getUserByToken.mjs'
import getUserByUserId from '../src/getUserByUserId.mjs'
import getUsersByToken from '../src/getUsersByToken.mjs'


//對外查詢 helper(src/getUserByToken / getUserByUserId / getUsersByToken)之 opt.funConvertUser 讀取: 經 wsemi getOptReader(輸入參數之檢測機制 V4 / V11)
//  - 只讀自有鍵(不讀原型鏈、不讀被汙染之 Object.prototype), 每鍵只取一次
//  - opt 為 undefined / null / 非一般物件(字串、數字、陣列、布林)視為未給, 一般鍵取預設(不轉換), 不拋錯
//  - funConvertUser 給了而非函數: 取預設(不轉換), 不拋錯; 存取器取值拋錯: 取預設, 拋錯文字不外洩
//  funConvertUser 屬一般鍵(只決定回傳形狀, 不影響驗證與授權), 無效時不拋錯而取預設; SSO 回應以 data: 網址模擬(同 unit-external-helpers.test.mjs, 不起後端)
//  既有轉換語意(同步 / 非同步、非物件 reject)見 unit-external-helpers.test.mjs 與 api-external-helpers.test.mjs


let SELF = 'SYNTHSELF-7Qk2Lm9Xw4'
let TAR = 'SYNTHTAR-3Vb8Np1Zr6'
let UID = 'SYNTHUID-5Hc1Tq8Js2'

let PH_TOKEN = 'token={sysToken}&key=token&value={token}'
let PH_ID = 'token={sysToken}&key=id&value={userId}'
let PH_LIST = 'token={sysToken}'


let dataJson = (obj) => `data:application/json,${JSON.stringify(obj)}`


//三支 helper 之統一呼叫: invoke(opt) 回其結果; raw 為未轉換之結果; conv 為套用 { ...u, conv: tag } 後之結果
let CALLERS = [
    {
        name: 'getUserByToken',
        invoke: (opt) => getUserByToken(dataJson({ state: 'success', msg: { id: 'id-x', account: 'ac-x' }, x: PH_TOKEN }), SELF, TAR, opt),
        raw: { id: 'id-x', account: 'ac-x' },
        conv: (tag) => ({ id: 'id-x', account: 'ac-x', conv: tag }),
    },
    {
        name: 'getUserByUserId',
        invoke: (opt) => getUserByUserId(dataJson({ state: 'success', msg: { id: 'id-x', account: 'ac-x' }, x: PH_ID }), SELF, UID, opt),
        raw: { id: 'id-x', account: 'ac-x' },
        conv: (tag) => ({ id: 'id-x', account: 'ac-x', conv: tag }),
    },
    {
        name: 'getUsersByToken',
        invoke: (opt) => getUsersByToken(dataJson({ state: 'success', msg: [{ id: 'id-a' }, { id: 'id-b' }], x: PH_LIST }), SELF, opt),
        raw: [{ id: 'id-a' }, { id: 'id-b' }],
        conv: (tag) => [{ id: 'id-a', conv: tag }, { id: 'id-b', conv: tag }],
    },
]


//pollute: 於 Object.prototype 上加鍵(模擬原型汙染), 回傳還原函數
let pollute = (kv) => {
    for (let [k, v] of Object.entries(kv)) {
        // eslint-disable-next-line no-extend-native
        Object.prototype[k] = v
    }
    return () => {
        for (let k of Object.keys(kv)) {
            delete Object.prototype[k]
        }
    }
}


//acc: 於空物件上安裝可列舉存取器, 回傳 { o, count() }
let acc = (key, get) => {
    let n = 0
    let o = {}
    Object.defineProperty(o, key, {
        get() {
            n++
            return get()
        },
        enumerable: true,
        configurable: true,
    })
    return { o, count: () => n }
}


//mkFun: 轉換函數(同時記錄被呼叫次數), 輸出為 { ...u, conv: tag }
let mkFun = (tag) => {
    let n = 0
    let f = (u) => {
        n++
        return { ...u, conv: tag }
    }
    return { f, count: () => n }
}


describe('對外查詢 helper - opt.funConvertUser 讀取(getOptReader)', function() {

    for (let c of CALLERS) {

        describe(c.name, function() {

            it('HOP-1 funConvertUser 為函數: 套用轉換(接線)', async function() {
                let { f, count } = mkFun('own')
                assert.deepStrictEqual(await c.invoke({ funConvertUser: f }), c.conv('own'))
                assert.ok(count() >= 1)
            })

            it('HOP-2 只讀自有鍵: 原型鏈攜帶之 funConvertUser 不被讀(Object.create), 回未轉換之結果', async function() {
                let { f, count } = mkFun('inherited')
                assert.deepStrictEqual(await c.invoke(Object.create({ funConvertUser: f })), c.raw)
                assert.strictEqual(count(), 0)
            })

            it('HOP-3 不讀被汙染之 Object.prototype: opt 為 {} 或未給時回未轉換之結果', async function() {
                let { f, count } = mkFun('polluted')
                let restore = pollute({ funConvertUser: f })
                try {
                    assert.deepStrictEqual(await c.invoke({}), c.raw)
                    assert.deepStrictEqual(await c.invoke(undefined), c.raw)
                }
                finally {
                    restore()
                }
                assert.strictEqual(count(), 0)
            })

            it('HOP-4 存取器: funConvertUser 之 getter 只被呼叫一次', async function() {
                let { f } = mkFun('getter')
                let { o, count } = acc('funConvertUser', () => f)
                assert.deepStrictEqual(await c.invoke(o), c.conv('getter'))
                assert.strictEqual(count(), 1)
            })

            it('HOP-5 存取器取值拋錯: 不拋錯、回未轉換之結果, 拋錯文字不外洩', async function() {
                let { o } = acc('funConvertUser', () => {
                    throw new Error('SECRET-GETTER-TEXT')
                })
                let r = await c.invoke(o)
                assert.deepStrictEqual(r, c.raw)
                assert.ok(!JSON.stringify(r).includes('SECRET-GETTER-TEXT'))
            })

            it('HOP-6 opt 為 null / 字串 / 數字 / 陣列 / 布林(非一般物件): 視為未給, 回未轉換之結果, 不拋錯', async function() {
                for (let v of [null, 'abc', 5, [1], true]) {
                    assert.deepStrictEqual(await c.invoke(v), c.raw, String(Object.prototype.toString.call(v)))
                }
            })

            it('HOP-7 funConvertUser 給了而非函數(字串、數字、物件、布林、null): 不轉換, 不拋錯', async function() {
                for (let v of ['x', 5, {}, true, null]) {
                    assert.deepStrictEqual(await c.invoke({ funConvertUser: v }), c.raw, String(Object.prototype.toString.call(v)))
                }
            })

            it('HOP-8 opt.debug 為 true 且 funConvertUser 給了而非函數: 警告為固定詞彙(含 tag、鍵名、期望描述與預設值描述), 不含傳入之值, 回未轉換之結果', async function() {
                //此案釘住讀取器呼叫之 tag(第 1 引數)、desc(第 4)與 defDesc(第 5): 它們只出現於 debug 警告, 其餘案觀察不到
                let SECRET = 'SECRET-VALUE-9Xz'
                let got = []
                let r = await c.invoke({ funConvertUser: SECRET, debug: true, funLog: (msg, info) => got.push({ msg, info }) })
                assert.deepStrictEqual(r, c.raw)
                assert.deepStrictEqual(got.map((g) => g.msg), [`[${c.name}] invalid opt.funConvertUser: must be a function, using default null`])
                assert.deepStrictEqual(got[0].info, { fn: c.name, reason: 'invalid', key: 'funConvertUser' })
                assert.ok(!JSON.stringify(got).includes(SECRET))
            })

        })

    }

})
