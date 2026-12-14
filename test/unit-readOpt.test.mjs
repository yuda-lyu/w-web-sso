import assert from 'assert'
import { mergeOpt, readOpt } from '../server/readOpt.mjs'


//server/readOpt.mjs: 設定檔內容與外部參數(optExt)之疊合與其讀取函數(輸入參數之檢測機制 V4: opt 須為一般物件; V11: 只讀自有鍵、每鍵只取一次、取值拋錯視為無效)
//rd 為 wsemi getOptReader 之回傳; 本檔測「疊合」之行為與疊合結果交給 rd 後之可觀察處置(一般之鍵取預設、嚴格之鍵拋固定訊息)


let isStr = (v) => typeof v === 'string'


describe('mergeOpt / readOpt - 設定檔與外部參數之疊合(V4 / V11)', function() {

    it('RO-001 optExt 之鍵覆寫設定檔之同名鍵, 未覆寫者保留; 結果為新物件, 不改動兩個來源', function() {
        let settings = { a: 1, b: 2, c: 3 }
        let optExt = { b: 20, d: 4 }
        let r = mergeOpt(settings, optExt)
        assert.deepStrictEqual(r, { a: 1, b: 20, c: 3, d: 4 })
        assert.notStrictEqual(r, settings)
        assert.deepStrictEqual(settings, { a: 1, b: 2, c: 3 })
        assert.deepStrictEqual(optExt, { b: 20, d: 4 })
    })

    it('RO-002 optExt 為 undefined、null、{}: 結果等於設定檔內容(新物件)', function() {
        for (let optExt of [undefined, null, {}]) {
            let settings = { a: 1 }
            let r = mergeOpt(settings, optExt)
            assert.deepStrictEqual(r, { a: 1 })
            assert.notStrictEqual(r, settings)
        }
    })

    it('RO-003 optExt 之值為 undefined: 覆寫設定檔之同名鍵為未給(同原 spread 之行為)', function() {
        let { opt, rd } = readOpt('t', { serverPort: 11007 }, { serverPort: undefined })
        assert.strictEqual(Object.prototype.hasOwnProperty.call(opt, 'serverPort'), true)
        assert.strictEqual(rd.status('serverPort'), 'absent')
    })

    it('RO-004 optExt 給了而非一般物件(陣列、字串、數字、布林、函數、Map、類別實例): 原樣回傳, 一般之鍵取預設、嚴格之鍵拋 invalid opt: must be a readable object', function() {
        class C {
            constructor() {
                this.a = 1
            }
        }
        let bad = [[1], ['a'], 'abc', 5, true, () => {}, new Map([['a', 1]]), new C(), Object.create({ a: 1 }), new Date(0)]
        for (let optExt of bad) {
            let { opt, rd } = readOpt('t', { a: 'fromSettings' }, optExt)
            assert.strictEqual(opt, optExt, '原樣回傳該非一般物件')
            assert.strictEqual(rd.opt, 'invalid')
            assert.strictEqual(rd('a', 'DEF', isStr, 'a string'), 'DEF', '一般之鍵取預設(不採設定檔之值, 因整份 opt 無效)')
            assert.throws(() => rd.strict('a', 'DEF', isStr, 'a string'), { message: 'invalid opt: must be a readable object' })
        }
    })

    it('RO-005 設定檔內容非一般物件(陣列、字串、null): 原樣回傳, 讀取端視為無效', function() {
        for (let settings of [[], 'x', 5]) {
            let { opt, rd } = readOpt('t', settings, { a: 1 })
            assert.strictEqual(opt, settings)
            assert.strictEqual(rd.opt, 'invalid')
            assert.throws(() => rd.strict('a', 1, (v) => v === 1, 'one'), { message: 'invalid opt: must be a readable object' })
        }
        let r = readOpt('t', null, undefined)
        assert.strictEqual(r.rd.opt, 'absent')
    })

    it('RO-006 只取自有可列舉字串鍵: 繼承鍵(含原型鏈上之存取器)、Symbol 鍵、不可列舉鍵皆不進結果', function() {
        let sym = Symbol('s')
        let optExt = { own: 1, [sym]: 2 }
        Object.defineProperty(optExt, 'hidden', { value: 3, enumerable: false })
        let r = mergeOpt({ s: 0 }, optExt)
        assert.deepStrictEqual(Object.keys(r), ['s', 'own'])
        assert.strictEqual(r[sym], undefined)
        assert.strictEqual(r.hidden, undefined)
        //Object.prototype 被汙染之鍵不被讀(繼承鍵)
        // eslint-disable-next-line no-extend-native
        Object.prototype.__roPolluted = 'bad'
        try {
            let { rd } = readOpt('t', {}, { x: 1 })
            assert.strictEqual(rd('__roPolluted', 'DEF', isStr, 'a string'), 'DEF')
            assert.strictEqual(rd.status('__roPolluted'), 'absent')
        }
        finally {
            delete Object.prototype.__roPolluted
        }
    })

    it('RO-007 存取器: 疊合時以 optExt 為 this 呼叫一次, 結果為資料屬性(其後讀取不再呼叫)', function() {
        let n = 0
        let self = null
        let optExt = {
            get k() {
                n++
                self = this
                return 'v'
            },
        }
        let { opt, rd } = readOpt('t', {}, optExt)
        assert.strictEqual(n, 1, '疊合時呼叫一次')
        assert.strictEqual(self, optExt, 'this 為 optExt')
        let d = Object.getOwnPropertyDescriptor(opt, 'k')
        assert.strictEqual(d.value, 'v')
        assert.strictEqual('get' in d, false)
        assert.strictEqual(rd('k', 'DEF', isStr, 'a string'), 'v')
        assert.strictEqual(rd('k', 'DEF', isStr, 'a string'), 'v')
        assert.strictEqual(rd.strict('k', 'DEF', isStr, 'a string'), 'v')
        assert.strictEqual(n, 1, '多次讀取同一鍵不再呼叫存取器(V11)')
    })

    it('RO-008 存取器取值拋錯: 一般之鍵取預設, 嚴格之鍵拋 invalid opt.<鍵> 且訊息不含原拋錯文字; 其他鍵不受影響', function() {
        let optExt = {
            get bad() {
                throw new Error('SECRET-THROWN-TEXT')
            },
            ok: 'fine',
        }
        let { rd } = readOpt('t', {}, optExt)
        assert.strictEqual(rd.status('bad'), 'unreadable')
        assert.strictEqual(rd('bad', 'DEF', isStr, 'a string'), 'DEF')
        let e = null
        try {
            rd.strict('bad', 'DEF', isStr, 'a string')
        }
        catch (err) {
            e = err
        }
        assert.strictEqual(e.message, 'invalid opt.bad: must be a string')
        assert.ok(!e.message.includes('SECRET'), e.message)
        assert.strictEqual(rd('ok', 'DEF', isStr, 'a string'), 'fine')
    })

    it('RO-009 鍵為 __proto__(JSON.parse 產生之自有鍵): 疊合結果仍為一般物件、原型不被改寫、Object.prototype 不被汙染', function() {
        let settings = JSON.parse('{"__proto__": {"polluted": "bad"}, "a": 1}')
        assert.strictEqual(Object.prototype.hasOwnProperty.call(settings, '__proto__'), true, '前提: JSON.parse 產生自有 __proto__ 鍵')
        let { opt, rd } = readOpt('t', settings, JSON.parse('{"__proto__": {"x": 1}}'))
        assert.strictEqual(Object.getPrototypeOf(opt), Object.prototype)
        assert.strictEqual(opt.polluted, undefined)
        assert.strictEqual(({}).polluted, undefined)
        assert.strictEqual(rd.opt, 'object')
        assert.strictEqual(rd('a', 0, (v) => v === 1, 'one'), 1)
    })

    it('RO-010 已撤銷之 Proxy、ownKeys 陷阱拋錯之 Proxy 為 optExt: 視為無效(一般之鍵取預設、嚴格之鍵拋固定訊息)', function() {
        let revoked = Proxy.revocable({}, {})
        revoked.revoke()
        let trap = new Proxy({ a: 1 }, {
            ownKeys() {
                throw new Error('SECRET-TRAP')
            },
        })
        for (let optExt of [revoked.proxy, trap]) {
            let { rd } = readOpt('t', { a: 'S' }, optExt)
            assert.notStrictEqual(rd.opt, 'object')
            assert.strictEqual(rd('a', 'DEF', isStr, 'a string'), 'DEF')
            assert.throws(() => rd.strict('a', 'DEF', isStr, 'a string'), (e) => e.message === 'invalid opt: must be a readable object')
        }
    })

    it('RO-011 Object.create(null) 之 optExt 為一般物件: 正常疊合', function() {
        let optExt = Object.create(null)
        optExt.a = 'z'
        let { rd } = readOpt('t', { a: 'S', b: 'B' }, optExt)
        assert.strictEqual(rd('a', 'DEF', isStr, 'a string'), 'z')
        assert.strictEqual(rd('b', 'DEF', isStr, 'a string'), 'B')
    })

})
