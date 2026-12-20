//lmdbWriter.mjs — 以獨立行程對 w-orm-lmdb 之資料表寫入一次(模擬「他程序寫入」), 供 unit-tokenLookup 使用
//用法: node test/tools/lmdbWriter.mjs <url> <db> <cl> <insert|save|del> <json 陣列>
//成功時 stdout 印回寫入回應之 JSON 並以 0 結束; 失敗以非 0 結束
import WOrm from 'w-orm-lmdb/src/WOrmLmdb.mjs'


let [url, db, cl, op, json] = process.argv.slice(2)
let wo = new WOrm({ url, db, cl })
let r = await wo[op](JSON.parse(json))
process.stdout.write(JSON.stringify(r))
await wo.close?.()
