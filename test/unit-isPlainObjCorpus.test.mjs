import assert from 'assert'
import fs from 'fs'
import vm from 'vm'
import lodashIsPlainObject from 'lodash-es/isPlainObject.js'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'


//server/procCore.mjs 之「一般物件」判定自 lodash isPlainObject 改為 wsemi isPlainObj(兩處: parseSaveOpt 之 clientOpt、createAppToken 之 data)
//兩者之判定集合在「JSON 可表達之值」上相同(請求本體只能是 JSON), 差異只在 JSON 不可達之值(已撤銷之 Proxy: lodash 拋錯、isPlainObj 判 false): 本檔以語料逐項釘住「相同集合」與「差異集合」,
//使日後 wsemi 改動判定時此處現形(差異集合之變動須回頭評估對 procCore 兩處之影響)


//語料: [名稱, 值, lodash 之判定, isPlainObj 之判定]
let proxyRevoked = (() => {
    let r = Proxy.revocable({}, {})
    r.revoke()
    return r.proxy
})()
class Klass {
    constructor() {
        this.a = 1
    }
}
let tagged = { [Symbol.toStringTag]: 'X', a: 1 }
let otherRealm = vm.runInNewContext('({ a: 1 })')

let corpus = [
    //相同: 一般物件
    ['{}', {}, true, true],
    ['{ a: 1 } 字面值', { a: 1 }, true, true],
    ['巢狀', { a: { b: [1, { c: 2 }] } }, true, true],
    ['JSON.parse 之物件', JSON.parse('{"a":1,"b":{"c":[1,2]}}'), true, true],
    ['JSON.parse 帶 __proto__ 鍵', JSON.parse('{"__proto__":{"x":1},"a":1}'), true, true],
    ['Object.create(null)', Object.create(null), true, true],
    ['Object.create(Object.prototype)', Object.create(Object.prototype), true, true],
    ['new Object()', new Object(), true, true], // eslint-disable-line no-new-object
    ['他 realm 之一般物件', otherRealm, true, true],
    ['Proxy 包一般物件', new Proxy({ a: 1 }, {}), true, true],
    //相同: 非一般物件
    ['陣列', [1, 2], false, false],
    ['空陣列', [], false, false],
    ['null', null, false, false],
    ['undefined', undefined, false, false],
    ['字串', 'abc', false, false],
    ['空字串', '', false, false],
    ['數字', 5, false, false],
    ['NaN', NaN, false, false],
    ['布林', true, false, false],
    ['函數', () => {}, false, false],
    ['Date', new Date(0), false, false],
    ['RegExp', /a/, false, false],
    ['Map', new Map(), false, false],
    ['Set', new Set(), false, false],
    ['類別實例', new Klass(), false, false],
    ['Object.create({ a: 1 })(原型鏈型)', Object.create({ a: 1 }), false, false],
    ['Buffer', Buffer.from('a'), false, false],
    ['Symbol', Symbol('s'), false, false],
    ['bigint', 1n, false, false],
    ['包裝物件 new String', new String('a'), false, false], // eslint-disable-line no-new-wrappers
    ['Error', new Error('x'), false, false],
    ['Promise', Promise.resolve(1), false, false],
    //相同: 帶 Symbol.toStringTag 之一般物件(lodash 之 baseGetTag 對有 toStringTag 者暫時取消該屬性以取原始標籤, 故仍判為一般物件; isPlainObj 以原型判定, 不讀 toStringTag)
    ['帶 Symbol.toStringTag 之物件', tagged, true, true],
    //差異(JSON 不可達): 已撤銷之 Proxy, lodash 之標籤判定會拋 TypeError(此處以 try 記為 'throw'), isPlainObj 永不拋錯、判為非一般物件
    ['已撤銷之 Proxy', proxyRevoked, 'throw', false],
]


describe('一般物件判定 - lodash isPlainObject 與 wsemi isPlainObj 之語料比對', function() {

    for (let [name, v, expLodash, expWsemi] of corpus) {
        it(`PO-C ${name}: lodash=${expLodash}, isPlainObj=${expWsemi}`, function() {
            let l
            try {
                l = lodashIsPlainObject(v)
            }
            catch (err) {
                l = 'throw'
            }
            assert.strictEqual(l, expLodash, 'lodash 之判定(語料之前提)')
            assert.strictEqual(isPlainObj(v), expWsemi)
        })
    }

    it('PO-D 差異集合恰為 1 項(JSON 不可達之值: 已撤銷之 Proxy, lodash 拋錯而 isPlainObj 判 false), 其餘語料兩者相同', function() {
        let diff = []
        for (let [name, v] of corpus) {
            let l
            try {
                l = lodashIsPlainObject(v)
            }
            catch (err) {
                l = 'throw'
            }
            if (l !== isPlainObj(v)) {
                diff.push(name)
            }
        }
        assert.deepStrictEqual(diff, ['已撤銷之 Proxy'])
    })

    it('PO-J JSON 可表達之值: 對 JSON.parse 產出之各型別, 兩者之判定完全相同(請求本體經 JSON, 故 procCore 兩處之接受集合不變)', function() {
        let texts = ['{}', '{"a":1}', '[]', '[{"a":1}]', '"s"', '1', 'true', 'null', '{"a":{"b":{}}}', '{"__proto__":1}', '{"constructor":{"prototype":{"x":1}}}', '{"toString":1}', '{"Symbol.toStringTag":"X"}']
        for (let t of texts) {
            let v = JSON.parse(t)
            assert.strictEqual(isPlainObj(v), lodashIsPlainObject(v), t)
        }
    })

})


describe('一般物件判定 - procCore.mjs 結構守門', function() {

    let src = fs.readFileSync('./server/procCore.mjs', 'utf8')

    it('PO-S1 procCore.mjs 自 wsemi 匯入 isPlainObj, 不再匯入 lodash isPlainObject', function() {
        assert.ok(/import\s+isPlainObj\s+from\s+'wsemi\/src\/isPlainObj\.mjs'/.test(src))
        assert.ok(!/lodash-es\/isPlainObject/.test(src))
        assert.ok(!/\bisPlainObject\b/.test(src.replace(/\/\/.*$/gm, '')))
    })

    it('PO-S2 兩處站點(parseSaveOpt 之 clientOpt、createAppToken 之 data)以 isPlainObj 判定', function() {
        assert.ok(/!isPlainObj\(clientOpt\)/.test(src))
        assert.ok(/!isPlainObj\(data\)/.test(src))
    })

})
