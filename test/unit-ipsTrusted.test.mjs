//unit-ipsTrusted.test.mjs — 受信任之來源 IP(opt.ipsTrusted)與來源 IP 封鎖檢查之單一函數(server/procProtect.mjs、server/WWebSso.mjs)
//
// 依據: sgud/rule/rulebook_security.md R-IPBLOCK-01; spec/設計要點與取捨.md ADR-113; dspec〈輸入參數之檢測機制〉K3 例外、V19
//   列入者不計次、不被自動封鎖、不受封鎖檢查; 給了而含無效 IP 者啟動時拒絕(不略過該項); 封鎖檢查取不到 IP 或查詢失敗一律拒絕
// IT-O-*: 選項之嚴格讀取(建構即拋錯之 WOrm 替身, 越過檢測者以 REACHED 為正向證據); IT-P-*: 真實 procProtect + 替身資料表

import assert from 'assert/strict'
import fs from 'fs'
import WWebSso from '../server/WWebSso.mjs'
import { withFakeClock } from './tools/unitProc.mjs'
import { mkEnvSso, mkProtect, mkIp } from './tools/unitEnv.mjs'


let DIR = './test/_tmp/unit-ipsTrusted'
let REACHED = 'PROBE-WORM-REACHED'
let MSG = 'invalid opt.ipsTrusted: must be an array of IPv4 or IPv6 addresses'


class WOrmProbe {
    constructor() {
        throw new Error(REACHED)
    }
}


//run: 以 ipsTrusted 建構, 回傳拋出之訊息; 執行期間靜音 console.log(建構失敗時會印摘要)
let run = (over) => {
    let log = console.log
    console.log = () => {}
    try {
        WWebSso(WOrmProbe, 'probe://db', 'wsso', './settings.json', { logFd: `${DIR}/logs`, ...over })
    }
    catch (err) {
        return err.message
    }
    finally {
        console.log = log
    }
    throw new Error('WWebSso 未拋錯: 測試前提失效')
}


let FUTURE = '2099-01-01T00:00:00.000+08:00'


describe('opt.ipsTrusted 之讀取 (K3 例外, 嚴格)', function() {

    after(async function() {
        this.timeout(20000)
        //w-syslog 為非同步建夾, 等其落定後清除
        for (let k = 0; k < 2; k++) {
            await new Promise((resolve) => setTimeout(resolve, 1000))
            fs.rmSync(DIR, { recursive: true, force: true })
        }
        assert.ok(!fs.existsSync(DIR))
    })

    it('IT-O-001 給了而無效者啟動時拒絕, 訊息固定且不回顯傳入之值', function() {
        let bads = [
            '192.0.2.5', {}, 1, true, '',
            [''], ['192.0.2'], ['192.0.2.256'], ['192.0.2.0/24'], ['192.0.2.5:8080'], ['localhost'], [' 192.0.2.5'], ['[::1]'], ['fe80::1%SECRET/64'],
            [1], [null], [undefined], [['192.0.2.5']],
            ['192.0.2.5', 'SECRET-host'], //只要有一項無效即整體拒絕
        ]
        for (let v of bads) {
            assert.equal(run({ ipsTrusted: v }), MSG, JSON.stringify(v))
        }
    })

    it('IT-O-002 有效(空陣列、IPv4、IPv6、對映位址)與未給: 越過檢測', function() {
        for (let v of [undefined, null, [], ['192.0.2.5'], ['::1', '2001:DB8::7', '::ffff:192.0.2.5'], ['192.0.2.5', '192.0.2.5']]) {
            assert.equal(run({ ipsTrusted: v }), REACHED, JSON.stringify(v))
        }
    })

})


describe('來源 IP 之計次、自動封鎖與封鎖檢查 (R-IPBLOCK-01)', function() {

    //mk: ips 表另有封鎖中之 192.0.2.7 與 192.0.2.5
    let mk = (ipsTrusted) => {
        let env = mkEnvSso()
        env.ips.kp.set('ip-b1', mkIp('ip-b1', '192.0.2.7', { timeBlocked: FUTURE }))
        env.ips.kp.set('ip-b2', mkIp('ip-b2', '192.0.2.5', { timeBlocked: FUTURE }))
        let { pp, timers } = mkProtect(env, ipsTrusted === undefined ? {} : { ipsTrusted })
        return { env, pp, timers }
    }

    it('IT-P-001 封鎖檢查: 封鎖中 → 拒絕; 未封鎖、未登錄 → 不拒絕; 列入者即使封鎖表有封鎖中之列亦不拒絕且不查表', async function() {
        let { env, pp } = mk(['192.0.2.5'])
        assert.equal(await pp.getBlockedByConnIp('192.0.2.7'), true)
        assert.equal(await pp.getBlockedByConnIp('10.0.0.1'), false, '已登錄而未封鎖')
        assert.equal(await pp.getBlockedByConnIp('198.51.100.1'), false, '未登錄')
        let n0 = env.ips.calls.select
        assert.equal(await pp.getBlockedByConnIp('192.0.2.5'), false)
        assert.equal(env.ips.calls.select, n0, '列入者不查封鎖表')
    })

    it('IT-P-002 未給 ipsTrusted(預設空清單): 無任何來源受信任', async function() {
        let { pp } = mk()
        assert.equal(await pp.getBlockedByConnIp('192.0.2.5'), true)
        await pp.callApiByIp('192.0.2.5')
        assert.equal(await pp.getCountsByIpCallApi('192.0.2.5'), 1)
    })

    it('IT-P-003 取不到 IP 或查詢失敗: 一律拒絕(fail closed), 不 reject', async function() {
        let { env, pp } = mk(['192.0.2.5'])
        for (let v of ['', undefined, null]) {
            assert.equal(await pp.getBlockedByConnIp(v), true, String(v))
        }
        env.ips.fail.batch.add('select')
        assert.equal(await pp.getBlockedByConnIp('10.0.0.1'), true, '查詢失敗')
        assert.equal(await pp.getBlockedByConnIp('192.0.2.5'), false, '列入者不依賴封鎖表')
    })

    it('IT-P-006 無法判定是否封鎖而拒絕者留一筆紀錄: 固定事件名、原因鍵與來源 IP, 不含封鎖時間之欄位值; 判定得出者(封鎖中、未封鎖、列入)不記', async function() {
        let { env, pp } = mk(['198.51.100.9'])
        let BAD = 'bad-time-7f3a'
        env.ips.kp.set('ip-bad', mkIp('ip-bad', '192.0.2.8', { timeBlocked: BAD }))
        let rows = () => env.srLog.logs.error.filter((r) => r.event === 'fun-getBlockedByConnIp')
        for (let ip of ['192.0.2.7', '198.51.100.1', '198.51.100.9']) {
            await pp.getBlockedByConnIp(ip)
        }
        assert.deepEqual(rows(), [])

        assert.equal(await pp.getBlockedByConnIp('192.0.2.8'), true, '封鎖時間格式不正確')
        assert.equal(await pp.getBlockedByConnIp(''), true, '取不到 IP')
        env.ips.fail.batch.add('select')
        assert.equal(await pp.getBlockedByConnIp('198.51.100.1'), true, '讀取失敗')
        assert.deepEqual(rows(), [
            { event: 'fun-getBlockedByConnIp', key: 'invalidTimeBlocked', ip: '192.0.2.8', suppressed: 0 },
            { event: 'fun-getBlockedByConnIp', key: 'invalidIp', ip: '', suppressed: 0 },
            { event: 'fun-getBlockedByConnIp', key: 'readFailed', ip: '198.51.100.1', suppressed: 0 },
        ])
        assert.ok(!JSON.stringify(env.srLog.logs).includes(BAD))
    })

    it('IT-P-007 同一原因每 10 秒至多一筆, 略過之次數於下一筆帶出; 不同原因各自計', async function() {
        let { env, pp } = mk()
        env.ips.kp.set('ip-bad', mkIp('ip-bad', '192.0.2.8', { timeBlocked: 'bad' }))
        let rows = () => env.srLog.logs.error.filter((r) => r.event === 'fun-getBlockedByConnIp').map((r) => [r.key, r.suppressed])
        await withFakeClock(async (clock) => {
            for (let i = 0; i < 5; i++) {
                await pp.getBlockedByConnIp('192.0.2.8')
            }
            await pp.getBlockedByConnIp('')
            assert.deepEqual(rows(), [['invalidTimeBlocked', 0], ['invalidIp', 0]])
            clock.advance(9999)
            await pp.getBlockedByConnIp('192.0.2.8')
            assert.equal(rows().length, 2, '未滿 10 秒')
            clock.advance(1)
            await pp.getBlockedByConnIp('192.0.2.8')
            assert.deepEqual(rows()[2], ['invalidTimeBlocked', 5])
        })
    })

    it('IT-P-008 記錄器未給、拋錯或 reject: 封鎖檢查仍為拒絕而不拋錯', async function() {
        let nRejected = 0
        let onRej = () => {
            nRejected++
        }
        process.on('unhandledRejection', onRej)
        try {
            for (let srLog of [null, {}, {
                error: () => {
                    throw new Error('logger down')
                }
            }, { error: async () => Promise.reject(new Error('logger down')) }]) {
                let env = mkEnvSso()
                env.ips.kp.set('ip-bad', mkIp('ip-bad', '192.0.2.8', { timeBlocked: 'bad' }))
                let { pp } = mkProtect(env, { srLog })
                assert.equal(await pp.getBlockedByConnIp('192.0.2.8'), true)
            }
            await new Promise((resolve) => setTimeout(resolve, 20))
            assert.equal(nRejected, 0, '記錄器之 reject 須被承接')
        }
        finally {
            process.off('unhandledRejection', onRej)
        }
    })

    it('IT-P-004 同一位址之不同寫法皆視為列入(IPv4 對映、IPv6 大小寫與縮寫); 鄰近位址不受信任', async function() {
        let { pp } = mk(['192.0.2.5', '2001:db8::a', '::ffff:192.0.2.9'])
        let cases = [
            ['192.0.2.5', true], ['::ffff:192.0.2.5', true], ['2001:DB8::A', true], ['2001:db8:0:0:0:0:0:a', true], ['::ffff:192.0.2.9', true], ['192.0.2.9', true],
            ['192.0.2.6', false], ['::ffff:192.0.2.6', false], ['2001:db8::b', false],
        ]
        for (let [ip, trusted] of cases) {
            await pp.callApiByIp(ip)
            assert.equal(await pp.getCountsByIpCallApi(ip), trusted ? 0 : 1, ip)
        }
    })

    it('IT-P-005 超過 IP 次數上限: 列入者不計次、不登錄、不被封鎖; 同次數之未列入者被封鎖(對照)', async function() {
        let { env, pp, timers } = mk(['203.0.113.1'])
        for (let i = 0; i < 5; i++) {
            await pp.callApiByIp('203.0.113.1')
            await pp.callApiByIp('203.0.113.2')
        }
        assert.equal((await pp.getKpKeyCounts()).ipCallApi, 1, '只有未列入者有鍵')
        await timers[2]() //偵測新 IP
        await timers[3]() //限制 IP 最大調用次數
        let rows = [...env.ips.kp.values()]
        assert.equal(rows.filter((r) => r.ip === '203.0.113.1').length, 0)
        let r2 = rows.filter((r) => r.ip === '203.0.113.2')
        assert.equal(r2.length, 1)
        assert.ok(r2[0].timeBlocked !== '')
        assert.equal(await pp.getBlockedByConnIp('203.0.113.2'), true)
        assert.equal(await pp.getBlockedByConnIp('203.0.113.1'), false)
    })

})
