import assert from 'assert'
import fs from 'fs'
import path from 'path'
import srLogInit from '../server/srLog.mjs'
import getIgnoredOrmKeys from '../server/getIgnoredOrmKeys.mjs'
import procLang from '../server/procLang.mjs'


//opt 之讀取一律經 wsemi getOptReader(輸入參數之檢測機制 V4 / V11): 只讀自有鍵(不讀原型鏈、不讀被汙染之 Object.prototype)、每鍵只取一次、
//  opt 為 undefined / null 視為未給, 給了而非一般物件者: 一般鍵取預設、嚴格之鍵拋 invalid opt: must be a readable object
//  本檔涵蓋三個模組之讀取站點: srLog.mjs(logFd / logInterval / logNumKeep)、getIgnoredOrmKeys.mjs(三個已移除鍵)、procLang.mjs(四個語系鍵)
//  WWebSso.mjs 之進入讀取見 unit-optStrict.test.mjs, readOpt 合併見 unit-readOpt.test.mjs


let DIR = './test/_tmp/unit-optOwnProps'
let FD = `${DIR}/logs`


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


describe('opt 讀取 - srLog.mjs', function() {

    let made = []

    //mk: 建立 srLog 並登記, 結束時一律 clear
    let mk = (opt) => {
        let s = srLogInit(opt)
        made.push(s)
        return s
    }

    afterEach(async function() {
        for (let s of made) {
            await s.clear()
        }
        made = []
    })

    //w-syslog 為背景寫檔: 等其靜止後再刪, 刪後再等再刪一次(同 unit-diaglog 之作法)
    after(async function() {
        this.timeout(20000)
        for (let k = 0; k < 2; k++) {
            await new Promise((resolve) => setTimeout(resolve, 1000))
            fs.rmSync(DIR, { recursive: true, force: true })
        }
        assert.ok(!fs.existsSync(DIR), `${DIR} 已清除`)
    })

    let MSG_KEEP = 'invalid opt.logNumKeep: must be an integer from 1 to 1000000000'

    it(`OP-L1 logNumKeep 給了而無效: 拋 ${MSG_KEEP}, 訊息不含傳入之值`, function() {
        //含 ispint 原放行者: Infinity、'Infinity'、'0x10'、'1e400'、超出上限之整數(原由 w-syslog 以另一鍵名拒絕, 或進位字串被轉成非預期之值)
        let bad = [['\'abc\'', 'abc'], ['0', 0], ['-1', -1], ['1.5', 1.5], ['true', true], ['{}', {}], ['[]', []], ['NaN', NaN], ['Infinity', Infinity], ['\'Infinity\'', 'Infinity'], ['\'0x10\'', '0x10'], ['\'1e400\'', '1e400'], ['1e9+1', 1e9 + 1], ['\'SECRET-VALUE\'', 'SECRET-VALUE']]
        for (let [label, v] of bad) {
            let m = null
            try {
                mk({ logFd: FD, logInterval: 'hr', logNumKeep: v })
            }
            catch (err) {
                m = err.message
            }
            assert.strictEqual(m, MSG_KEEP, `logNumKeep=${label}`)
        }
    })

    it('OP-L2 logNumKeep 未給(undefined、null、\'\')或有效(5、\'5\'、\' 7 \'、\'1e3\'、1e9): 可啟動', function() {
        for (let v of [undefined, null, '', 5, '5', ' 7 ', '1e3', 1e9]) {
            mk({ logFd: FD, logInterval: 'hr', logNumKeep: v })
        }
    })

    it('OP-L3 不讀被汙染之 Object.prototype: logNumKeep / logFd / logInterval 汙染不影響(plain opt 未給該鍵)', function() {
        let restore = pollute({ logNumKeep: 'SECRET-bad' })
        try {
            //若讀到繼承值('SECRET-bad')即拋 MSG_KEEP
            mk({ logFd: FD, logInterval: 'hr' })
        }
        finally {
            restore()
        }
    })

    it('OP-L3b logFd 未給而 Object.prototype 被汙染: 不讀繼承值(用預設 ./logs; 暫時切換工作目錄使預設夾落在測試夾下)', function() {
        //fdLog 於建立時解析為絕對路徑一次(w-syslog), 其後還原工作目錄不影響已建立者; 只有 logFd 以自有屬性讀取才會落在預設夾而不是被汙染之路徑
        let cwd0 = process.cwd()
        let dirCwd = path.resolve(DIR, 'cwd')
        let fdPolluted = path.resolve(DIR, 'polluted-logs')
        fs.mkdirSync(dirCwd, { recursive: true })
        let restore = null
        try {
            process.chdir(dirCwd)
            restore = pollute({ logFd: fdPolluted })
            mk({})
        }
        finally {
            if (restore) {
                restore()
            }
            process.chdir(cwd0)
        }
        assert.ok(fs.existsSync(path.join(dirCwd, 'logs')), '用預設 ./logs')
        assert.ok(!fs.existsSync(fdPolluted), '未使用被汙染之繼承值')
    })

    it('OP-L4 opt 給了而非一般物件(原型鏈型、陣列、字串、數字、class 實例): 嚴格之鍵拋 invalid opt: must be a readable object', function() {
        class C {
            constructor() {
                this.logFd = FD
            }
        }
        let bad = [Object.create({ logFd: FD }), [1], 'abc', 5, true, new C(), new Map()]
        for (let v of bad) {
            let m = null
            try {
                mk(v)
            }
            catch (err) {
                m = err.message
            }
            assert.strictEqual(m, 'invalid opt: must be a readable object', String(Object.prototype.toString.call(v)))
        }
    })

    it('OP-L5 opt 為 undefined 或 null: 視為未給, 可啟動(預設 logFd 為 ./logs, 本案另指定 logFd 之 plain 物件以免寫入預設夾)', function() {
        //undefined 與 null 之讀取(rd.opt 為 absent)於 getOptReader 單測已涵蓋; 此處只以含 logFd 之 plain 物件確認接線, 不對預設夾啟動 w-syslog
        mk({ logFd: FD })
    })

    it('OP-L6 存取器: logNumKeep 之 getter 只被呼叫一次', function() {
        let { o, count } = acc('logNumKeep', () => 3)
        o.logFd = FD
        mk(o)
        assert.strictEqual(count(), 1)
        let { o: o2, count: count2 } = acc('logNumKeep', () => 'SECRET-bad')
        o2.logFd = FD
        let m = null
        try {
            mk(o2)
        }
        catch (err) {
            m = err.message
        }
        assert.strictEqual(m, MSG_KEEP)
        assert.strictEqual(count2(), 1)
    })

    it('OP-L7 存取器取值拋錯(logNumKeep): 拋固定訊息, 不帶出原拋錯文字', function() {
        let { o } = acc('logNumKeep', () => {
            throw new Error('SECRET-GETTER-TEXT')
        })
        o.logFd = FD
        let m = null
        try {
            mk(o)
        }
        catch (err) {
            m = err.message
        }
        assert.strictEqual(m, MSG_KEEP)
    })

})


describe('opt 讀取 - getIgnoredOrmKeys.mjs', function() {

    it('OP-G1 plain 物件給予已移除鍵(true): 依序列出', function() {
        assert.deepStrictEqual(getIgnoredOrmKeys({ useCheckUser: true, getUserById: () => {}, useExcludeWhenNotAdmin: 1 }), ['useCheckUser', 'getUserById', 'useExcludeWhenNotAdmin'])
    })

    it('OP-G2 未給、undefined、null、false: 不列', function() {
        assert.deepStrictEqual(getIgnoredOrmKeys({}), [])
        assert.deepStrictEqual(getIgnoredOrmKeys({ useCheckUser: undefined, getUserById: null, useExcludeWhenNotAdmin: false }), [])
    })

    it('OP-G3 只讀自有鍵: 原型鏈攜帶之已移除鍵不被讀(Object.create)', function() {
        assert.deepStrictEqual(getIgnoredOrmKeys(Object.create({ useCheckUser: true })), [])
    })

    it('OP-G4 不讀被汙染之 Object.prototype', function() {
        let restore = pollute({ useCheckUser: true, getUserById: true, useExcludeWhenNotAdmin: true })
        try {
            assert.deepStrictEqual(getIgnoredOrmKeys({}), [])
            assert.deepStrictEqual(getIgnoredOrmKeys({ getUserById: true }), ['getUserById'])
        }
        finally {
            restore()
        }
    })

    it('OP-G5 存取器: 每鍵只被呼叫一次', function() {
        let { o, count } = acc('useCheckUser', () => true)
        assert.deepStrictEqual(getIgnoredOrmKeys(o), ['useCheckUser'])
        assert.strictEqual(count(), 1)
    })

    it('OP-G6 存取器取值拋錯: 不拋錯', function() {
        let { o } = acc('useCheckUser', () => {
            throw new Error('SECRET-GETTER-TEXT')
        })
        assert.doesNotThrow(() => getIgnoredOrmKeys(o))
    })

    it('OP-G7 非物件 opt(字串、數字、陣列、undefined、null): 回空陣列', function() {
        for (let v of ['abc', 5, [1], undefined, null, true]) {
            assert.deepStrictEqual(getIgnoredOrmKeys(v), [])
        }
    })

})


describe('opt 讀取 - procLang.mjs', function() {

    let base = procLang({})

    it('OP-P1 plain 物件給予 webName / webDescription: 覆寫對應語系文字', function() {
        let r = procLang({ webName: { eng: 'Name-E', cht: 'Name-C' }, webDescription: { eng: 'Desc-E', cht: 'Desc-C' } })
        assert.strictEqual(r.eng.webName, 'Name-E')
        assert.strictEqual(r.cht.webName, 'Name-C')
        assert.strictEqual(r.eng.webDescription, 'Desc-E')
        assert.strictEqual(r.cht.webDescription, 'Desc-C')
    })

    it('OP-P2 只讀自有鍵: 原型鏈攜帶之 webName 不被讀', function() {
        let r = procLang(Object.create({ webName: { eng: 'LEAK', cht: 'LEAK' } }))
        assert.deepStrictEqual(r, base)
    })

    it('OP-P3 不讀被汙染之 Object.prototype(四個鍵)', function() {
        let leak = { eng: 'LEAK', cht: 'LEAK' }
        let restore = pollute({ webName: leak, webDescription: leak, kpLangExt: { webName: leak }, kpLangExtEmail: { webName: leak } })
        try {
            assert.deepStrictEqual(procLang({}), base)
        }
        finally {
            restore()
        }
    })

    it('OP-P4 值非非空物件(字串、數字、陣列、空物件): 取預設(不覆寫)', function() {
        for (let v of ['abc', 5, [1], {}, null, true]) {
            assert.deepStrictEqual(procLang({ webName: v, webDescription: v, kpLangExt: v, kpLangExtEmail: v }), base)
        }
    })

    it('OP-P5 opt 非一般物件(陣列、字串、數字): 一般鍵取預設, 不拋錯', function() {
        for (let v of [[1], 'abc', 5, true]) {
            assert.deepStrictEqual(procLang(v), base)
        }
    })

    it('OP-P6 存取器: 每鍵只被呼叫一次', function() {
        let { o, count } = acc('webName', () => ({ eng: 'Name-E', cht: 'Name-C' }))
        let r = procLang(o)
        assert.strictEqual(r.eng.webName, 'Name-E')
        assert.strictEqual(count(), 1)
    })

    it('OP-P7 存取器取值拋錯: 不拋錯、取預設', function() {
        let { o } = acc('webName', () => {
            throw new Error('SECRET-GETTER-TEXT')
        })
        assert.deepStrictEqual(procLang(o), base)
    })

})
