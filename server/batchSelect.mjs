import cloneDeep from 'lodash-es/cloneDeep.js'


/**
 * 合併「以單一欄位值查列」之全表讀取(R-SCAN-01, ADR-113)
 *
 * 無次要索引之 ORM 其 select({ 欄位: 值 }) 為整張表讀取後比對; 查詢值來自請求且查無者不得快取(快取即可能漏掉其後才寫入之列), 故每個請求各讀一次整張表.
 * 本函數使同一時間至多一次讀取, 讀取期間到達之查詢併入下一次讀取, 一次讀取之結果供該批全部查詢比對:
 * - 讀取恆於該批全部查詢到達之後才開始, 不使用到達之前已開始之讀取結果, 故查詢所得必含其發出之前已寫入完成之列(含他程序之寫入), 不留任何快取
 * - 讀取於下一輪事件迴圈(setImmediate)才開始: 資料庫之讀取可為同步執行(如 w-orm-lmdb), 於到達當下即讀則同一輪到達之各請求仍各讀一次而無從合併; 每輪至多一次讀取, 其餘工作得以穿插
 * - 讀取失敗時該批全部查詢以同一錯誤 reject, 其後之查詢重新讀取
 *
 * 對注入之 ORM 之要求與已知行為:
 * - select 須於有限時間內落定(resolve 或 reject). 本函數不設時限: 逾時後原讀取仍在進行, 另起讀取即破壞「同一時間至多一次」; 永不落定者, 其後同表之合併查詢一併等待. 逾時由 ORM 或資料庫驅動之連線設定負責
 * - 同批有兩種以上之值時讀整張表(無條件之 select), 故有索引之資料庫於條件查詢並行時可能改讀整張表(本套件以 w-orm-lmdb 測試, 其他資料庫未測)
 *
 * @param {Object} wo 輸入資料表之 ORM 物件, 須有 select
 * @param {String} key 輸入查詢之欄位名
 * @returns {Function} 回傳 select(value), value 為字串, 回傳 Promise, resolve 為與 wo.select({ [key]: value }) 同形之列陣列(各查詢各得一份, 互不共用物件)
 */
function createBatchSelect(wo, key) {

    //waits, 等待下一次讀取之查詢
    let waits = []

    //running, 是否已排定或正在讀取
    let running = false

    let read = async (batch) => {
        try {
            let values = new Set(batch.map((q) => q.value))

            //只有一種值者沿用條件查詢(有索引之 ORM 不必讀整張表)
            let rs = values.size === 1 ? await wo.select({ [key]: batch[0].value }) : await wo.select()

            //kpRow, 值 → 列; 只收該批所查之值
            let kpRow = new Map()
            for (let r of rs) {

                //check, 值為 null 之列(本套件不寫入, 只有外部程式直寫資料庫才會出現)略過, 同 ORM 之條件查詢
                if (r === null || r === undefined) {
                    continue
                }

                let v = values.size === 1 ? batch[0].value : r[key]
                if (!values.has(v)) {
                    continue
                }
                if (!kpRow.has(v)) {
                    kpRow.set(v, [])
                }
                kpRow.get(v).push(r)
            }

            for (let q of batch) {
                q.resolve(cloneDeep(kpRow.get(q.value) || []))
            }
        }
        catch (err) {
            for (let q of batch) {
                q.reject(err)
            }
        }
    }

    let next = () => {
        setImmediate(async () => {
            let batch = waits
            waits = []
            await read(batch)
            if (waits.length > 0) {
                next()
                return
            }
            running = false
        })
    }

    let select = (value) => {
        return new Promise((resolve, reject) => {
            waits.push({ value, resolve, reject })
            if (!running) {
                running = true
                next()
            }
        })
    }

    return select
}


export default createBatchSelect
