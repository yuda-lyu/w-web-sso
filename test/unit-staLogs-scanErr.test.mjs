import assert from 'assert'
import { scanFiles } from '../server/staLogs/staLogsCore.mjs'


//統計掃描(staLogsCore.scanFiles)之單檔失敗隔離: 「單檔失敗不影響其他檔」, 失敗檔回 { name, ok: false, err: <錯誤訊息文字> }
//  訊息文字一律經 wsemi getErrorMessage(永不拋錯), 無資訊(空訊息 Error、undefined)時用固定字串 'unknown error'; 無 message 之物件回其 JSON 文字
//  原寫法 String(get(err, 'message', err)): 拋出物為無原型物件時, String(...) 於 catch 內再拋 TypeError, 使整批掃描 reject(其餘檔之結果一併遺失);
//  空訊息 Error 回 ''、undefined 回 'undefined', 皆非固定詞彙
//  本檔以「path 之存取器拋出任意拋出物」模擬單檔失敗(scanFile 之 try 區塊內), 不涉及真實日誌檔


let FMT = 'YYYY-MM-DDTHH'
let T0 = Date.parse('2026-12-14T00:00:00.000+08:00')
let MISSING = './test/_tmp/unit-staLogs-scanErr/not-exist.log'


//badFile: path 之存取器拋出 thrown 之檔案項目
let badFile = (name, thrown) => ({
    name,
    get path() {
        throw thrown
    },
})


describe('staLogsCore.scanFiles - 單檔失敗之訊息與隔離', function() {

    let cases = [
        ['Error(\'boom\')', () => new Error('boom'), 'boom'],
        ['字串', () => 'xyz', 'xyz'],
        ['{ message }', () => ({ message: 'm-1' }), 'm-1'],
        ['空訊息之 Error', () => new Error(''), 'unknown error'],
        ['undefined', () => undefined, 'unknown error'],
        ['無原型物件', () => Object.create(null), '{}'], //無 message 之物件: getErrorMessage 回其 JSON 文字(非空), 不拋錯; 原寫法 String(...) 於此拋 TypeError
    ]
    for (let [label, mk, want] of cases) {
        it(`SCERR-1 拋出物為 ${label}: 該檔回 ok:false 與 err='${want}', 前後之檔結果不受影響`, async function() {
            let rs = await scanFiles([badFile('a', mk()), { name: 'b', path: MISSING }, badFile('c', mk())], T0, FMT)
            assert.strictEqual(rs.length, 3)
            assert.deepStrictEqual(rs[0], { name: 'a', ok: false, err: want })
            assert.strictEqual(rs[1].name, 'b')
            assert.strictEqual(rs[1].ok, false)
            assert.strictEqual(typeof rs[1].err, 'string')
            assert.ok(rs[1].err.length > 0, '不存在之檔: 回真實之系統錯誤訊息')
            assert.notStrictEqual(rs[1].err, 'unknown error', '有訊息者不得被固定字串取代')
            assert.deepStrictEqual(rs[2], { name: 'c', ok: false, err: want })
        })
    }

    it('SCERR-2 失敗檔之 err 一律為非空字串(fail 之訊息不為空)', async function() {
        let rs = await scanFiles(cases.map(([, mk], i) => badFile(`f${i}`, mk())), T0, FMT)
        assert.strictEqual(rs.length, cases.length)
        for (let r of rs) {
            assert.strictEqual(r.ok, false)
            assert.strictEqual(typeof r.err, 'string')
            assert.ok(r.err.length > 0, r.name)
        }
    })

})
