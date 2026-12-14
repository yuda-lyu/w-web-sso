import assert from 'assert'
import fs from 'fs'
import crypto from 'crypto'
import { timingSafePasswordEqual } from '../server/procCore.mjs'


//維運 API 識別 token(cleanKpIpCallApiForToken / cleanKpAccountLoginFailedForToken)之比對須為常數時間(防以回應時間逐字猜出)
//  行為: timingSafePasswordEqual 之等/不等/不同長度/多位元組/非字串, 與修前之 `!==` 比對結果一致(只改比對手段, 不改接受集合)
//  結構: WWebSso.mjs 之兩個維運路由確實以 timingSafePasswordEqual 比對, 且檔內沒有以 `===`/`!==` 直接比對該兩個 token 之寫法
//        (行為相同故無法由輸出分辨改回 `!==`, 以原始碼結構守門; 對應規則帳本之「秘密值比對」條)


describe('token 常數時間比對 - timingSafePasswordEqual', function() {

    it('TC-1 相等字串: true', function() {
        assert.strictEqual(timingSafePasswordEqual('tok-ABC_123', 'tok-ABC_123'), true)
    })

    it('TC-2 長度相同而內容不同(首位、中間、末位各差一字): false', function() {
        let a = 'abcdefghij'
        for (let i of [0, 5, 9]) {
            let b = a.slice(0, i) + 'Z' + a.slice(i + 1)
            assert.strictEqual(b.length, a.length)
            assert.strictEqual(timingSafePasswordEqual(a, b), false, `差在第 ${i} 位`)
        }
    })

    it('TC-3 長度不同(前綴、較長、較短、空): false', function() {
        assert.strictEqual(timingSafePasswordEqual('abc', 'abcd'), false)
        assert.strictEqual(timingSafePasswordEqual('abcd', 'abc'), false)
        assert.strictEqual(timingSafePasswordEqual('abc', ''), false)
        assert.strictEqual(timingSafePasswordEqual('', 'abc'), false)
    })

    it('TC-4 多位元組: 以位元組比對, 字元數相同而位元組數不同不拋錯、判不等', function() {
        //'é'(U+00E9)為 2 位元組, 'ab' 亦為 2 位元組: 位元組數相同、內容不同
        assert.strictEqual(timingSafePasswordEqual('é', 'ab'), false)
        //字元數相同(1)而位元組數不同(2 vs 1): 長度檢查擋下, 不得交給 crypto.timingSafeEqual(其要求等長, 否則拋 RangeError)
        assert.strictEqual(timingSafePasswordEqual('é', 'a'), false)
        //中文
        assert.strictEqual(timingSafePasswordEqual('密鑰', '密鑰'), true)
        assert.strictEqual(timingSafePasswordEqual('密鑰', '密鑰甲'), false)
        //組合字元與預組字元視為不同(不做 Unicode 正規化)
        assert.strictEqual(timingSafePasswordEqual('é', 'é'), false)
    })

    it('TC-5 非字串一律 false(不拋錯): undefined、null、數字、陣列、物件、Buffer', function() {
        let s = 'abc'
        let vs = [undefined, null, 5, NaN, ['abc'], { toString: () => 'abc' }, Buffer.from('abc'), true]
        for (let v of vs) {
            assert.strictEqual(timingSafePasswordEqual(v, s), false)
            assert.strictEqual(timingSafePasswordEqual(s, v), false)
            assert.strictEqual(timingSafePasswordEqual(v, v), false)
        }
    })

    it('TC-6 兩邊皆為空字串: true(路由於呼叫前另以 isestr 擋下設定值為空, 故空字串不會因此放行)', function() {
        assert.strictEqual(timingSafePasswordEqual('', ''), true)
    })

    it('TC-7 修前 `!==` 之接受集合不變: 對一組代表值, 與嚴格相等結果相同(僅限兩邊皆為字串者)', function() {
        let vs = ['', 'a', 'abc', 'ABC', 'abc ', ' abc', 'abc\n', 'é', 'é', '密鑰', 'tok-1', 'tok-2']
        for (let a of vs) {
            for (let b of vs) {
                assert.strictEqual(timingSafePasswordEqual(a, b), a === b, `[${JSON.stringify(a)}] vs [${JSON.stringify(b)}]`)
            }
        }
    })

    it('TC-8 等長字串之判定確由 crypto.timingSafeEqual 給出(以位元組緩衝傳入); 長度不同與非字串不呼叫它', function() {
        //以 === 比對與常數時間比對之輸出相同, 只能於呼叫點觀察: 暫換 crypto.timingSafeEqual 為記錄用替身(procCore 以預設匯入之 crypto 物件於呼叫時取用), 結束必還原
        let orig = crypto.timingSafeEqual
        let calls = []
        let ret = null
        crypto.timingSafeEqual = (x, y) => {
            calls.push([Buffer.from(x).toString('utf8'), Buffer.from(y).toString('utf8'), Buffer.isBuffer(x), Buffer.isBuffer(y)])
            return ret
        }
        try {
            //替身回 true/false 即決定結果(即使字串本身相等/不等): 證明結果取自該函數, 不是另以 === 判定
            ret = false
            assert.strictEqual(timingSafePasswordEqual('same', 'same'), false)
            ret = true
            assert.strictEqual(timingSafePasswordEqual('abcd', 'wxyz'), true)
            assert.deepStrictEqual(calls, [['same', 'same', true, true], ['abcd', 'wxyz', true, true]])
            //長度不同、非字串: 不呼叫(crypto.timingSafeEqual 對不等長會拋 RangeError)
            calls.length = 0
            assert.strictEqual(timingSafePasswordEqual('abc', 'abcd'), false)
            assert.strictEqual(timingSafePasswordEqual('é', 'a'), false)
            assert.strictEqual(timingSafePasswordEqual(null, 'abc'), false)
            assert.strictEqual(timingSafePasswordEqual('abc', 5), false)
            assert.deepStrictEqual(calls, [])
        }
        finally {
            crypto.timingSafeEqual = orig
        }
        assert.strictEqual(crypto.timingSafeEqual, orig, '已還原')
        assert.strictEqual(timingSafePasswordEqual('real', 'real'), true)
        assert.strictEqual(timingSafePasswordEqual('real', 'rea1'), false)
    })

})


describe('token 常數時間比對 - WWebSso.mjs 結構守門', function() {

    let src = fs.readFileSync('./server/WWebSso.mjs', 'utf8')
    //去除註解(行註解與區塊註解)後再掃, 避免註解內之舊寫法誤觸
    let code = src
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')

    it('TC-S1 兩個維運路由各以 timingSafePasswordEqual(token, <設定之 token>) 比對, 共 2 處', function() {
        let m1 = code.match(/timingSafePasswordEqual\(\s*token\s*,\s*cleanKpIpCallApiForToken\s*\)/g) || []
        let m2 = code.match(/timingSafePasswordEqual\(\s*token\s*,\s*cleanKpAccountLoginFailedForToken\s*\)/g) || []
        assert.strictEqual(m1.length, 1, 'cleanKpIpCallApi 路由')
        assert.strictEqual(m2.length, 1, 'cleanKpAccountLoginFailed 路由')
        let all = code.match(/timingSafePasswordEqual\(/g) || []
        assert.strictEqual(all.length, 2, 'WWebSso.mjs 內之呼叫共 2 處(新增站點時須同步更新本測試與規則帳本)')
    })

    it('TC-S2 沒有以 ===/!== 直接比對該兩個 token(任一側)', function() {
        let re = /(?:===?|!==?)\s*cleanKp(?:IpCallApi|AccountLoginFailed)ForToken\b|\bcleanKp(?:IpCallApi|AccountLoginFailed)ForToken\s*(?:===?|!==?)/
        assert.ok(!re.test(code), '不得以 ===/!== 比對維運 token')
        //token 變數本身亦不得與任何值以 ===/!== 直接比對(token 為請求端所附之秘密)
        let re2 = /\btoken\s*(?:===?|!==?)\s*[^=\s]|[^=!\s]\s*(?:===?|!==?)\s*token\b/
        let hits = code.split('\n').filter((ln) => re2.test(ln))
        assert.deepStrictEqual(hits, [], `不得以 ===/!== 比對 token: ${JSON.stringify(hits)}`)
    })

    it('TC-S3 timingSafePasswordEqual 自 procCore 具名匯入(而非另寫一份)', function() {
        assert.ok(/import\s+procCore\s*,\s*\{\s*timingSafePasswordEqual\s*\}\s*from\s*'\.\/procCore\.mjs'/.test(src))
    })

    it('TC-S4 比對前先擋設定值為空(isestr): 兩個路由各有「invalid ...ForToken」之拒絕', function() {
        assert.ok(/isestr\(cleanKpIpCallApiForToken\)/.test(code))
        assert.ok(/isestr\(cleanKpAccountLoginFailedForToken\)/.test(code))
    })

})
