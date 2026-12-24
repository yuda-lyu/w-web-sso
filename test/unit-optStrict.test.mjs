import assert from 'assert'
import fs from 'fs'
import JSON5 from 'json5'
import WWebSso from '../server/WWebSso.mjs'


//WWebSso 建構時之 opt 讀取: serverPort 與十個數值鍵為安全相關鍵(輸入參數之檢測機制 K3 例外), 給了而無效即拋錯(fail-closed, 不靜默退回預設), 未給用預設;
//optExt 給了而非一般物件(V4)時嚴格之鍵拋 invalid opt: must be a readable object; 每鍵只取一次、不讀繼承鍵(V11)
//
//作法: 以「建構即拋錯」之 WOrm 替身(WOrmProbe)為資料庫類別——opt 之檢測先於 WServOrm 之建構, 故
//  - 檢測不通過: 拋出該檢測之錯誤訊息(invalid opt...)
//  - 檢測通過: 走到 WServOrm 建構而拋出 PROBE-WORM-REACHED(證明已越過全部 opt 檢測, 為「接受」之正向證據, 不以「沒拋錯」代之)
//十個數值鍵之決策表(每鍵之型別、界值、預設與理由)見 sgud/rule/rulebook_opt.md 之本規則條目; 本檔逐鍵逐值驗


let DIR = './test/_tmp/unit-optStrict'
let REACHED = 'PROBE-WORM-REACHED'


class WOrmProbe {
    constructor() {
        throw new Error(REACHED)
    }
}


//quiet: 執行期間靜音 console.log(建構失敗時 WWebSso 會印摘要)
let quiet = (fn) => {
    let log = console.log
    console.log = () => {}
    try {
        return fn()
    }
    finally {
        console.log = log
    }
}


//runRaw: 以 optExt 原樣建構 WWebSso, 回傳拋出之錯誤(必拋: 不是 opt 檢測之錯誤, 就是 REACHED)
//  不經物件展開(展開會先呼叫存取器, 使「被測碼讀幾次」失真)
let runRaw = (optExt) => {
    try {
        quiet(() => WWebSso(WOrmProbe, 'probe://db', 'wsso', './settings.json', optExt))
    }
    catch (err) {
        return err
    }
    throw new Error('WWebSso 未拋錯: 測試前提失效')
}


//run: 以 { logFd, ...over } 為 optExt(over 僅放資料屬性)
let run = (over) => {
    return runRaw({ logFd: `${DIR}/logs`, ...over })
}


//withAcc: 於帶 logFd 之物件上以 defineProperty 安裝可列舉之存取器(不經展開)
let withAcc = (key, get) => {
    let o = { logFd: `${DIR}/logs` }
    Object.defineProperty(o, key, { get, enumerable: true, configurable: true })
    return o
}


//十個數值鍵: [鍵, 類別(min: 分鐘類小數可, num: 次數類須整數), 預設值]
let NUM_KEYS = [
    ['minExpired', 'min', 30],
    ['minForAccountLoginFailed', 'min', 10],
    ['numForAccountLoginFailed', 'num', 3],
    ['minBlockForAccountLoginFailed', 'min', 30],
    ['minForTokenCallApi', 'min', 10],
    ['numForTokenCallApi', 'num', 1000],
    ['minBlockForTokenCallApi', 'min', 30],
    ['minForIpCallApi', 'min', 10],
    ['numForIpCallApi', 'num', 10000],
    ['minBlockForIpCallApi', 'min', 30],
]
let DESC = {
    min: 'a number greater than 0 and at most 100000000',
    num: 'an integer from 1 to 1000000000',
}


describe('WWebSso 建構 - serverPort 與十個數值鍵之嚴格檢測(K3 例外)', function() {
    this.timeout(60000)

    //srLog(w-syslog)為背景寫檔: 走過 srLog 初始化者, 結束時等 log 檔出現並靜止再刪, 刪後再等再刪一次(同 unit-diaglog 之作法)
    after(async function() {
        this.timeout(20000)
        let t0 = Date.now()
        while (Date.now() - t0 < 5000 && !(fs.existsSync(`${DIR}/logs`) && fs.readdirSync(`${DIR}/logs`).length > 0)) {
            await new Promise((resolve) => setTimeout(resolve, 100))
        }
        for (let k = 0; k < 2; k++) {
            await new Promise((resolve) => setTimeout(resolve, 1000))
            fs.rmSync(DIR, { recursive: true, force: true })
        }
        assert.ok(!fs.existsSync(DIR), `${DIR} 已清除`)
    })

    describe('serverPort', function() {

        let MSG = 'invalid opt.serverPort: must be an integer from 1 to 65535'

        //給了而無效: 拋錯(原靜默改用 11007)
        let invalid = [['\'0x10\'', '0x10'], ['70000', 70000], ['-1', -1], ['\'abc\'', 'abc'], ['1.5', 1.5], ['0', 0], ['65536', 65536], ['\'\'', ''], ['true', true], ['Infinity', Infinity], ['NaN', NaN], ['\'1e3x\'', '1e3x'], ['[]', []], ['{}', {}], ['\'11007abc\'', '11007abc']]
        for (let [label, v] of invalid) {
            it(`SP-I serverPort=${label}: 拋 ${MSG}, 訊息不含傳入之值`, function() {
                let e = run({ serverPort: v })
                assert.strictEqual(e.message, MSG)
            })
        }

        it('SP-I 訊息不回顯傳入之值(字串帶特徵碼)', function() {
            let e = run({ serverPort: 'SECRET-PORT-xyz' })
            assert.strictEqual(e.message, MSG)
            assert.ok(!e.message.includes('SECRET'))
        })

        //給了而有效, 或未給: 越過 serverPort 檢測(走到 WServOrm)
        let valid = [['11007', 11007], ['\'11007\'', '11007'], ['\' 8080 \'', ' 8080 '], ['1', 1], ['65535', 65535], ['undefined', undefined], ['null', null]]
        for (let [label, v] of valid) {
            it(`SP-V serverPort=${label}: 越過檢測(走到 WServOrm 建構)`, function() {
                let e = run({ serverPort: v })
                assert.strictEqual(e.message, REACHED)
            })
        }

    })

    describe('十個數值鍵', function() {

        for (let [key, kind] of NUM_KEYS) {
            let MSG = `invalid opt.${key}: must be ${DESC[kind]}`
            //無效值(所有鍵): 非有限數、非正、'0x10' 等進位字串、非數字之型別
            let invalid = [['\'Infinity\'', 'Infinity'], ['Infinity', Infinity], ['-Infinity', -Infinity], ['\'0x10\'', '0x10'], ['\'0b11\'', '0b11'], ['-1', -1], ['\'-5\'', '-5'], ['0', 0], ['\'0\'', '0'], ['\'abc\'', 'abc'], ['\'\'', ''], ['NaN', NaN], ['true', true], ['[]', []], ['{}', {}], ['\'1,000\'', '1,000']]
            if (kind === 'num') {
                invalid.push(['1.5', 1.5], ['\'1.5\'', '1.5'], ['0.1', 0.1], ['1e9+1', 1e9 + 1], ['1e12', 1e12])
            }
            else {
                invalid.push(['1e8+1', 1e8 + 1], ['1e9', 1e9], ['\'1e9\'', '1e9'])
            }
            it(`NK-I ${key}(${kind === 'min' ? '分鐘類' : '次數類'}): ${invalid.length} 種無效值皆拋 ${MSG}`, function() {
                for (let [label, v] of invalid) {
                    let e = run({ [key]: v })
                    assert.strictEqual(e.message, MSG, `${key}=${label}`)
                }
            })

            //有效值: 越過檢測
            let valid = [['\'30\'', '30'], ['5', 5], ['\' 7 \'', ' 7 '], ['\'1e3\'', '1e3'], ['1', 1], ['undefined', undefined], ['null', null]]
            if (kind === 'min') {
                valid.push(['0.1(小於 1 分鐘)', 0.1], ['\'1.5\'', '1.5'], ['1e8(上限)', 1e8])
            }
            else {
                valid.push(['1e9(上限)', 1e9], ['100000', 100000])
            }
            it(`NK-V ${key}: ${valid.length} 種有效值或未給皆越過檢測(走到 WServOrm 建構)`, function() {
                for (let [label, v] of valid) {
                    let e = run({ [key]: v })
                    assert.strictEqual(e.message, REACHED, `${key}=${label}: ${e.message}`)
                }
            })
        }

        it('NK-S 訊息不回顯傳入之值(每鍵帶特徵碼)', function() {
            for (let [key] of NUM_KEYS) {
                let e = run({ [key]: 'SECRET-NUM-xyz' })
                assert.ok(e.message.startsWith(`invalid opt.${key}: must be `), e.message)
                assert.ok(!e.message.includes('SECRET'), e.message)
            }
        })

        it('NK-N 嚴格檢測先於任何資源之建立: serverPort 與十個數值鍵無效而拋錯時, 不建立 log 夾(srLog 之 w-syslog 於初始化即建夾)', function() {
            //變異: 把十個數值鍵之讀取移到 srLog 初始化之後 → 無效而拋錯時 log 夾已建立、背景寫檔已啟動, 本案轉紅
            let fd = `${DIR}/logs-noside`
            fs.rmSync(fd, { recursive: true, force: true })
            for (let key of ['serverPort', ...NUM_KEYS.map(([k]) => k)]) {
                let e = runRaw({ logFd: fd, [key]: 'abc' })
                assert.ok(e.message.startsWith(`invalid opt.${key}: must be `), e.message)
                assert.ok(!fs.existsSync(fd), `${key} 無效時不得已建立 logFd 夾`)
            }
        })

        it('NK-O 多鍵同時無效時依讀取順序拋第一個(serverPort → minExpired → ...)', function() {
            let e = run({ minForIpCallApi: 'x', numForAccountLoginFailed: 'x', minExpired: 'x' })
            assert.strictEqual(e.message, `invalid opt.minExpired: must be ${DESC.min}`)
            let e2 = run({ serverPort: 'x', minExpired: 'x' })
            assert.strictEqual(e2.message, 'invalid opt.serverPort: must be an integer from 1 to 65535')
        })

    })

    describe('optExt 之形態(V4 / V11)', function() {

        it('OE-N optExt 給了而非一般物件: 拋 invalid opt: must be a readable object(嚴格之鍵 serverPort 先拋)', function() {
            class C {
                constructor() {
                    this.serverPort = 11007
                    this.logFd = `${DIR}/logs`
                }
            }
            let bad = [[1], 'abc', 5, true, () => {}, new Map(), new C(), Object.create({ serverPort: 11007 })]
            for (let optExt of bad) {
                let e = null
                try {
                    quiet(() => WWebSso(WOrmProbe, 'probe://db', 'wsso', './settings.json', optExt))
                }
                catch (err) {
                    e = err
                }
                assert.ok(e, `應拋錯: ${String(typeof optExt)}`)
                assert.strictEqual(e.message, 'invalid opt: must be a readable object')
            }
        })

        it('OE-U optExt 為 undefined、null、{}: 以設定檔為準, 越過檢測', function() {
            for (let optExt of [undefined, null, {}]) {
                let e = null
                try {
                    quiet(() => WWebSso(WOrmProbe, 'probe://db', 'wsso', './settings.json', optExt))
                }
                catch (err) {
                    e = err
                }
                assert.strictEqual(e.message, REACHED, String(optExt))
            }
        })

        it('OE-G 存取器: serverPort 之 getter 只被呼叫一次', function() {
            let n = 0
            let e = runRaw(withAcc('serverPort', () => {
                n++
                return 'abc'
            }))
            assert.strictEqual(e.message, 'invalid opt.serverPort: must be an integer from 1 to 65535')
            assert.strictEqual(n, 1)
        })

        it('OE-G 存取器(有效值): 數值鍵之 getter 只被呼叫一次且通過', function() {
            let n = 0
            let e = runRaw(withAcc('minExpired', () => {
                n++
                return 5
            }))
            assert.strictEqual(e.message, REACHED)
            assert.strictEqual(n, 1)
        })

        it('OE-G 存取器取值拋錯(嚴格之鍵): 拋固定訊息, 不帶出原拋錯文字', function() {
            let e = runRaw(withAcc('minExpired', () => {
                throw new Error('SECRET-GETTER-TEXT')
            }))
            assert.strictEqual(e.message, `invalid opt.minExpired: must be ${DESC.min}`)
            assert.ok(!e.message.includes('SECRET'))
        })

        it('OE-G 存取器取值拋錯(一般鍵 webName): 不拋錯、視為無效而用預設(越過檢測)', function() {
            let e = runRaw(withAcc('webName', () => {
                throw new Error('SECRET-GETTER-TEXT')
            }))
            assert.strictEqual(e.message, REACHED)
        })

        it('OE-O optExt 之值覆寫設定檔: 設定檔之有效值被 optExt 之無效值覆寫即拋錯', function() {
            //settings.json 之 minExpired 為有效值; optExt 給無效值覆寫之
            let e = run({ minExpired: 'abc' })
            assert.strictEqual(e.message, `invalid opt.minExpired: must be ${DESC.min}`)
            //optExt 給有效值(不同於設定檔)越過
            assert.strictEqual(run({ minExpired: 5 }).message, REACHED)
        })

        it('OE-I 不讀繼承鍵: Object.prototype 上被汙染之 serverPort 與十個數值鍵不被讀取(設定檔與 optExt 皆未給該鍵)', function() {
            //設定檔已含自有值時, 自有值會蓋過繼承值而測不到「是否讀了繼承鍵」: 故另建缺這 11 個鍵之暫時設定檔
            //若實作改成讀到繼承值('bad'), 嚴格之鍵即拋 invalid opt.<key>, 本案轉紅(變異: 取值改回 lodash get / 逐鍵直接讀 opt[key] 且 opt 含原型)
            fs.mkdirSync(DIR, { recursive: true })
            let st = JSON5.parse(fs.readFileSync('./settings.json', 'utf8'))
            for (let [key] of [['serverPort'], ...NUM_KEYS]) {
                delete st[key]
            }
            let fpTmp = `${DIR}/settings-nonum.json`
            fs.writeFileSync(fpTmp, JSON.stringify(st), 'utf8')
            let keys = ['serverPort', ...NUM_KEYS.map(([k]) => k)]
            for (let k of keys) {
                // eslint-disable-next-line no-extend-native
                Object.prototype[k] = 'bad'
            }
            try {
                let e = null
                try {
                    quiet(() => WWebSso(WOrmProbe, 'probe://db', 'wsso', fpTmp, { logFd: `${DIR}/logs` }))
                }
                catch (err) {
                    e = err
                }
                assert.ok(e, '應拋錯(WOrmProbe)')
                assert.strictEqual(e.message, REACHED)
            }
            finally {
                for (let k of keys) {
                    delete Object.prototype[k]
                }
                //還原全域設定檔路徑(procSettings 為模組全域)
                try {
                    quiet(() => WWebSso(WOrmProbe, 'probe://db', 'wsso', './settings.json', { logFd: `${DIR}/logs` }))
                }
                catch (err) {
                    //預期拋錯, 此處只關心有無資源殘留, 不檢查內容
                }
            }
        })

    })

})


//資料通道單次請求本體上限(R-OPT-01, ADR-114): 通訊層對無效值靜默改用其自己之預設, 故於入口先擋; 上限之實際效果見 api-sizemsg
describe('WWebSso 建構 - sizeMsg 之嚴格檢測(K3 例外)', function() {
    this.timeout(60000)

    let MSG_SIZE = 'invalid opt.sizeMsg: must be a positive integer'

    after(async function() {
        this.timeout(20000)
        for (let k = 0; k < 2; k++) {
            await new Promise((resolve) => setTimeout(resolve, 1000))
            fs.rmSync(DIR, { recursive: true, force: true })
        }
        assert.ok(!fs.existsSync(DIR), `${DIR} 已清除`)
    })

    let invalid = [
        ['0', 0], ['-1', -1], ['1.5', 1.5], ['NaN', NaN], ['Infinity', Infinity], ['-Infinity', -Infinity], ['2**53', 2 ** 53], ['BigInt', 1024n],
        ['\'20971520\'', '20971520'], ['\'20mb\'', '20mb'], ['空字串', ''], ['true', true], ['false', false], ['[]', []], ['[1024]', [1024]], ['{}', {}], ['函數', () => 1024],
    ]
    for (let [label, v] of invalid) {
        it(`SZ-I sizeMsg=${label}: 拋 ${MSG_SIZE}`, function() {
            assert.strictEqual(run({ sizeMsg: v }).message, MSG_SIZE)
        })
    }

    for (let [label, v] of [['1', 1], ['20971520', 20971520], ['Number.MAX_SAFE_INTEGER', Number.MAX_SAFE_INTEGER], ['undefined', undefined], ['null', null]]) {
        it(`SZ-V sizeMsg=${label}: 越過檢測(走到 WServOrm 建構)`, function() {
            assert.strictEqual(run({ sizeMsg: v }).message, REACHED)
        })
    }

    it('SZ-N 無效而拋錯時不建立 log 夾(檢測先於任何資源之建立)', function() {
        let fd = `${DIR}/logs-size`
        fs.rmSync(fd, { recursive: true, force: true })
        assert.strictEqual(runRaw({ logFd: fd, sizeMsg: 0 }).message, MSG_SIZE)
        assert.ok(!fs.existsSync(fd))
    })

    it('SZ-D 程式讀取之預設值與 JSDoc 皆為 20 MB', function() {
        let src = fs.readFileSync('./server/WWebSso.mjs', 'utf8')
        assert.deepStrictEqual([...src.matchAll(/rd\.strict\('sizeMsg', ([^,]+),/g)].map((m) => m[1]), ['20 * 1024 * 1024'])
        assert.deepStrictEqual([...src.matchAll(/@param \{Integer\} \[optExt\.sizeMsg=([^\]]+)\]/g)].map((m) => Number(m[1])), [20 * 1024 * 1024])
    })

})


//預設值(未給時採用)只流向下游內部參數(procCore、procProtect), 建構階段無對外觀察點, 行為測試觀察不到;
//以原始碼逐鍵比對補上: 程式讀取處之預設值、JSDoc 載明之預設值、本檔決策表三者須一致(限流與有效期為安全預設, 不得悄悄改動)
describe('WWebSso 原始碼 - serverPort 與十個數值鍵之預設值(程式、JSDoc、決策表一致)', function() {

    let src = fs.readFileSync('./server/WWebSso.mjs', 'utf8')

    let check = (key, rdName, docType, def) => {
        let reCode = new RegExp(`rd\\.${rdName}\\('${key}', ([^,]+),`, 'g')
        let codes = [...src.matchAll(reCode)].map((m) => m[1].trim())
        assert.deepStrictEqual(codes, [String(def)], `程式內 ${key} 之讀取處(應恰 1 處且預設為 ${def})`)
        let reDoc = new RegExp(`@param \\{${docType}\\} \\[optExt\\.${key}=([^\\]]+)\\]`, 'g')
        let docs = [...src.matchAll(reDoc)].map((m) => m[1].trim())
        assert.deepStrictEqual(docs, [String(def)], `JSDoc 內 ${key} 之預設(應恰 1 處且為 ${def})`)
    }

    for (let [key, kind, def] of NUM_KEYS) {
        it(`NK-D ${key}: 程式讀取之預設值與 JSDoc 皆為 ${def}`, function() {
            check(key, kind === 'min' ? 'strictNum' : 'strictInt', kind === 'min' ? 'Number' : 'Integer', def)
        })
    }

    it('NK-D serverPort: 程式讀取之預設值與 JSDoc 皆為 11007', function() {
        check('serverPort', 'strictInt', 'Integer', 11007)
    })

})
