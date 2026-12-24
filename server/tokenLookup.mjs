import size from 'lodash-es/size.js'
import isestr from 'wsemi/src/isestr.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import createBatchSelect from './batchSelect.mjs'


/**
 * 依權杖字串查 tokens 表之列, 不使每次查找都讀整張表(過期列保留而只增不減, ADR-011/012; 查無次要索引之 ORM 其 select 為全表讀取後比對)
 *
 * 記「權杖字串 → 列主鍵」之對照表: 命中者以 selectByPk 重讀該列, 並核對該列之權杖字串仍相符, 故回傳者恆為資料庫現值
 * (登出、撤銷、封鎖、停用、改期限皆立即生效, 含他程序之寫入); 主鍵查無或字串已不符者移出對照表, 改走原查詢.
 * 只記「原查詢恰得 1 列」者: 查無與重複之字串每次都走原查詢, 由呼叫端照舊拒絕.
 * 走原查詢之字串經 createBatchSelect 合併: 同一時間至多一次整張表讀取, 讀取期間到達者併入下一次, 查無之權杖再多亦不各讀一次 (R-SCAN-01, ADR-113).
 * ORM 未提供 selectByPk 者恆走原查詢.
 *
 * 清單存檔可把一列之權杖字串改成與另一列相同(該清單為唯一能如此改字串之入口), 此後原查詢得 2 列而呼叫端應拒絕;
 * 存檔逐筆落地, 故寫入期間須以 hold() 停用對照表(hold 時清空; 其間每次走原查詢、不寫入對照表), 寫入結束(不論成敗)呼叫其回傳之函數釋放;
 * 停用或清空之前已發出、之後才返回之查詢不寫回對照表.
 * 對照表為本程序記憶體(單一程序部署, 同表鎖), 他程序寫入重複字串者: 已快取之字串仍只回原列(不會回他人之列), 重啟或清單存檔後回到原查詢之判定.
 * 上限 maxSize 筆, 超過時逐出最早放入者.
 *
 * @param {Object} wo 輸入 tokens 表之 ORM 物件(須有 select, 有 selectByPk 時才使用對照表)
 * @param {Integer} [maxSize=100000] 輸入對照表筆數上限, 正整數
 * @returns {Object} 回傳 { select, clear, hold }: select(token) 回傳與 wo.select({ token }) 同形之列陣列, clear() 清空對照表,
 *   hold() 停用對照表直到呼叫其回傳之 release()(可重疊持有, 全部釋放才恢復; 同一 release 重複呼叫無作用)
 */
function createTokenLookup(wo, maxSize = 100000) {

    //check, 不用 wsemi ispint: 其依數學定義判斷, 數字字串與 Infinity 亦為真
    if (!Number.isSafeInteger(maxSize) || maxSize < 1) {
        throw new Error('invalid maxSize')
    }

    let idByToken = new Map()

    //gen, 清空之世代: 清空時遞增, 跨清空在途之查詢不寫回
    let gen = 0

    //nHold, 停用持有數: 大於 0 者不使用亦不寫入對照表
    let nHold = 0

    //selectByToken, 原查詢(以權杖字串查列)之合併版
    let selectByToken = createBatchSelect(wo, 'token')

    let select = async (token) => {

        //cacheable, 非非空字串(查詢條件之語意不屬權杖字串)、無主鍵取列與停用中者, 走原查詢
        let cacheable = isestr(token) && isfun(wo.selectByPk) && nHold === 0

        if (cacheable && idByToken.has(token)) {
            let r = null
            try {
                r = await wo.selectByPk(idByToken.get(token))
            }
            catch (err) {
                //以 reject 表示查無之 ORM 或讀取失敗: 走下方原查詢, 讀取錯誤由原查詢照舊拋出
            }
            if (iseobj(r) && r.token === token) {
                return [r]
            }
            idByToken.delete(token)
        }

        let genStart = gen
        let rs = isestr(token) ? await selectByToken(token) : await wo.select({ token })

        if (cacheable && genStart === gen && size(rs) === 1 && isestr(rs[0].id)) {
            //並發之同一權杖查找重複放入時不得多逐出一筆
            if (!idByToken.has(token) && idByToken.size >= maxSize) {
                idByToken.delete(idByToken.keys().next().value)
            }
            idByToken.set(token, rs[0].id)
        }

        return rs
    }

    let clear = () => {
        gen++
        idByToken.clear()
    }

    let hold = () => {
        nHold++
        clear()
        let released = false
        return () => {
            if (released) {
                return
            }
            released = true
            nHold--
        }
    }

    return { select, clear, hold }
}


export default createTokenLookup
