import isPlainObj from 'wsemi/src/isPlainObj.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'


let hasOwn = Object.prototype.hasOwnProperty


//UNREADABLE, 取值即拋錯之存取器(置於疊合後之物件), 使 getOptReader 依 V11 視為讀取拋錯(一般之鍵取預設, 嚴格之鍵拋 invalid opt.<鍵>), 不將原拋錯之訊息帶出
function UNREADABLE() {
    throw new Error('unreadable')
}


//copyOwn, 將 src 之自有可列舉字串鍵逐一複製至 target: 每鍵只取一次描述子, 存取器以 src 為 this 呼叫一次, 值不經任何轉換;
//取描述子或呼叫存取器拋錯者改置 UNREADABLE 存取器; 以 defineProperty 置入, 鍵為 '__proto__' 時亦為自有資料屬性, 不改動 target 之原型
function copyOwn(target, src) {
    let keys = Object.keys(src)
    for (let i = 0; i < keys.length; i++) {
        let k = keys[i]
        let value
        let ok = true
        try {
            let d = Object.getOwnPropertyDescriptor(src, k)
            if (d === undefined) {
                continue //列舉後被移除, 視為無
            }
            if (hasOwn.call(d, 'get') || hasOwn.call(d, 'set')) {
                value = typeof d.get === 'function' ? Reflect.apply(d.get, src, []) : undefined
            }
            else {
                value = d.value
            }
        }
        catch (err) {
            ok = false
        }
        if (ok) {
            Object.defineProperty(target, k, { value, enumerable: true, writable: true, configurable: true })
        }
        else {
            Object.defineProperty(target, k, { get: UNREADABLE, enumerable: true, configurable: true })
        }
    }
}


/**
 * 疊合設定檔內容與外部傳入之參數為單一設定物件(外部參數之鍵覆寫設定檔之同名鍵)
 *
 * 只取各來源之自有可列舉鍵(不讀繼承鍵), 每鍵只取一次值; 取值拋錯之鍵於結果內為「讀取即拋錯」之鍵, 由讀取端(getOptReader)依輸入參數之檢測機制 V11 處置;
 * 外部參數給了(非 undefined、null)而非一般物件(陣列、函數、原始值、類別實例、Map 等), 或設定檔內容非一般物件時, 原樣回傳該非一般物件,
 * 由讀取端依 V4 處置(一般之鍵取預設, 嚴格之鍵拋 invalid opt: must be a readable object)
 *
 * @param {Object} settings 輸入設定檔解析後之內容
 * @param {Object} [optExt] 輸入外部傳入之參數物件
 * @returns {Object} 回傳疊合後之一般物件, 或原樣回傳之非一般物件
 */
function mergeOpt(settings, optExt) {
    if (optExt !== undefined && optExt !== null && !isPlainObj(optExt)) {
        return optExt
    }
    if (!isPlainObj(settings)) {
        return settings
    }
    let r = {}
    try {
        copyOwn(r, settings)
        if (optExt !== undefined && optExt !== null) {
            copyOwn(r, optExt)
        }
    }
    catch (err) {
        return 0 //列舉鍵即拋錯(如 Proxy 之 ownKeys 陷阱拋錯): 回傳非一般物件, 使讀取端視為無效
    }
    return r
}


/**
 * 取得疊合後之設定物件與其讀取函數(rd 為 wsemi getOptReader 之回傳, 嚴格之鍵用 rd.strictInt、rd.strictNum 等, 寬鬆之鍵用 rd、rd.enum 等)
 *
 * @param {String} tag 輸入警告訊息之前綴字串
 * @param {Object} settings 輸入設定檔解析後之內容
 * @param {Object} [optExt] 輸入外部傳入之參數物件
 * @returns {Object} 回傳{ opt, rd }, opt 為疊合結果(mergeOpt), rd 為其讀取函數
 */
function readOpt(tag, settings, optExt) {
    let opt = mergeOpt(settings, optExt)
    let rd = getOptReader(tag, opt)
    return { opt, rd }
}


export { mergeOpt, readOpt }
export default readOpt
