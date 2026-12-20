//unit-loginSubmit: 登入表單送出(src/plugins/mUI.mjs 之 login)不固定等待, 改等網站資訊就緒(syncState; Gitea #372)
//  替身: Vue.prototype 之 $store / $fapi / $alert / $t 與全域 localStorage; 不起 server、不連網
//  時間本身即規格(不固定等待 1 秒; 網站資訊取不到者限時 1 秒): 以假時鐘(node:test mock.timers)驗證, 不量牆鐘
import assert from 'assert'
import { mock } from 'node:test'
import Vue from 'vue'
import mUI from '../src/plugins/mUI.mjs'


//flush, 讓出事件迴圈使已排入之微任務跑完(假時鐘不含 setImmediate)
let flush = () => new Promise((resolve) => setImmediate(resolve))

//advance, 假時鐘逐 10ms(末步取餘數)推進, 每步讓出使 async 計時器回呼完成
let advance = async (ms) => {
    for (let t = 0; t < ms; t += 10) {
        mock.timers.tick(Math.min(10, ms - t))
        await flush()
    }
}


describe('unit-loginSubmit', function() {

    let descLS = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    let calls = null
    let settled = null

    //start, 送出登入(假時鐘停在 0); settled 記其定案值(未定案為 null)
    let start = async () => {
        settled = null
        mUI.login('user-a', 'pw-a').then((v) => v, (err) => err).then((v) => {
            settled = { v }
        })
        await flush()
    }

    //setup, ready=false 表網站資訊尚未到(syncState false、webInfor 空, 同 store 初值)
    let setup = ({ ready = true, webKey = 'k-test' } = {}) => {
        calls = { api: [], alert: [], commit: [], ls: [] }
        let state = { syncState: ready, webInfor: ready ? { webKey } : {}, lang: 'eng' }
        Vue.prototype.$store = {
            state,
            types: { UpdateLoading: 'loading', UpdateUserToken: 'token', UpdateUserSelf: 'self', UpdateViewState: 'view' },
            commit: (type, v) => {
                calls.commit.push([type, v])
            },
        }
        Vue.prototype.$t = (k) => k
        Vue.prototype.$alert = (msg) => {
            calls.alert.push(msg)
        }
        Vue.prototype.$fapi = {
            loginByAccountAndPassword: async (lang, account, password) => {
                calls.api.push({ lang, account, password })
                return { token: 'token-a', name: 'user-a' }
            },
        }
        return { state }
    }

    let loadings = () => calls.commit.filter((c) => c[0] === 'loading').map((c) => c[1])

    before(function() {
        Object.defineProperty(globalThis, 'localStorage', {
            configurable: true,
            writable: true,
            value: {
                setItem: async (k, v) => {
                    calls.ls.push([k, v])
                },
                getItem: async () => '',
            },
        })
    })

    after(function() {
        if (descLS) {
            Object.defineProperty(globalThis, 'localStorage', descLS)
        }
        else {
            delete globalThis.localStorage
        }
    })

    beforeEach(function() {
        mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
    })

    afterEach(async function() {
        //失敗之案可能仍在等待: 有界推進至其結束(不 await, 免無限等待), 不把其後續動作帶進下一案
        for (let i = 0; i < 250; i++) {
            if (settled !== null) {
                break
            }
            await advance(100)
        }
        mock.timers.reset()
    })

    it('LG-01 網站資訊已就緒: 立即送出登入請求(不固定等待), 成功後存權杖並關閉遮罩', async function() {
        setup()
        await start()
        //假時鐘未推進: 任何固定等待都使請求尚未送出
        assert.deepStrictEqual(calls.api, [{ lang: 'eng', account: 'user-a', password: 'pw-a' }])
        assert.deepStrictEqual(settled, { v: 'done' })
        assert.deepStrictEqual(calls.ls, [['k-test:userToken', ''], ['k-test:userToken', 'token-a']])
        assert.deepStrictEqual(loadings(), [true, false])
        assert.deepStrictEqual(calls.alert, [])
    })

    it('LG-02 網站資訊稍後才就緒: 就緒前不送出, 就緒後一個輪詢週期內送出(不拖到限時)', async function() {
        let { state } = setup({ ready: false })
        await start()
        await advance(500)
        assert.strictEqual(calls.api.length, 0, '網站資訊就緒前不得送出')
        state.webInfor = { webKey: 'k-test' }
        state.syncState = true
        await advance(100)
        assert.strictEqual(calls.api.length, 1, '就緒後 100ms 內應送出, 不得拖到限時 1 秒')
        assert.deepStrictEqual(settled, { v: 'done' })
        assert.deepStrictEqual(calls.alert, [])
    })

    it('LG-03 網站資訊一直取不到: 限時 1 秒後提示取不到 webKey、不送出請求、關閉遮罩', async function() {
        setup({ ready: false })
        await start()
        await advance(999)
        assert.deepStrictEqual(calls.alert, [], '限時 1 秒前不得提示')
        assert.strictEqual(settled, null)
        await advance(1)
        assert.deepStrictEqual(calls.alert, ['failedLoginForNoWebKey'])
        assert.deepStrictEqual(settled, { v: 'invalid $keyLS' })
        assert.strictEqual(calls.api.length, 0)
        assert.deepStrictEqual(loadings(), [true, false])
    })

    it('LG-04 網站資訊已就緒但 webKey 為空: 立即提示、不送出請求', async function() {
        setup({ webKey: '' })
        await start()
        assert.deepStrictEqual(settled, { v: 'invalid $keyLS' })
        assert.deepStrictEqual(calls.alert, ['failedLoginForNoWebKey'])
        assert.strictEqual(calls.api.length, 0)
    })

    it('LG-05 後端拒絕登入: 原始錯誤上拋、關閉遮罩、不存權杖', async function() {
        setup()
        Vue.prototype.$fapi.loginByAccountAndPassword = async () => Promise.reject('invalidAccountOrPassword')
        await start()
        assert.deepStrictEqual(settled, { v: 'invalidAccountOrPassword' })
        assert.deepStrictEqual(loadings(), [true, false])
        assert.deepStrictEqual(calls.ls, [])
    })

})
