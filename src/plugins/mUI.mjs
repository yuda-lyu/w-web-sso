import Vue from 'vue'
import ot from 'dayjs'
import min from 'lodash-es/min.js'
import size from 'lodash-es/size.js'
import take from 'lodash-es/take.js'
import isEqual from 'lodash-es/isEqual.js'
import uniq from 'lodash-es/uniq.js'
import set from 'lodash-es/set.js'
import get from 'lodash-es/get.js'
import each from 'lodash-es/each.js'
import map from 'lodash-es/map.js'
import filter from 'lodash-es/filter.js'
import last from 'lodash-es/last.js'
import split from 'lodash-es/split.js'
import join from 'lodash-es/join.js'
import drop from 'lodash-es/drop.js'
import dropRight from 'lodash-es/dropRight.js'
import groupBy from 'lodash-es/groupBy.js'
import sortBy from 'lodash-es/sortBy.js'
import cloneDeep from 'lodash-es/cloneDeep.js'
import isarr from 'wsemi/src/isarr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import isearr from 'wsemi/src/isearr.mjs'
import isEle from 'wsemi/src/isEle.mjs'
import istimemsTZ from 'wsemi/src/istimemsTZ.mjs'
import cstr from 'wsemi/src/cstr.mjs'
import cint from 'wsemi/src/cint.mjs'
import strleft from 'wsemi/src/strleft.mjs'
import strdelleft from 'wsemi/src/strdelleft.mjs'
import sep from 'wsemi/src/sep.mjs'
import aes2str from 'wsemi/src/aes2str.mjs'
import str2aes from 'wsemi/src/str2aes.mjs'
import haskey from 'wsemi/src/haskey.mjs'
import genPm from 'wsemi/src/genPm.mjs'
import pmSeries from 'wsemi/src/pmSeries.mjs'
import waitFun from 'wsemi/src/waitFun.mjs'
import arrHas from 'wsemi/src/arrHas.mjs'
import arrSort from 'wsemi/src/arrSort.mjs'
import arrInsert from 'wsemi/src/arrInsert.mjs'
import replace from 'wsemi/src/replace.mjs'
import timemsTZ2past from 'wsemi/src/timemsTZ2past.mjs'
import convertToTree from 'wsemi/src/convertToTree.mjs'
import submitGuard from './submitGuard.mjs'
import getDiagShape from 'wsemi/src/getDiagShape.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'


let vo = Vue.prototype


//sg, 送出類操作之前端雙擊防護 (見 submitGuard.mjs, ADR-074)
let sg = submitGuard()


let kpFallback = {
    csIng: {
        eng: 'Connecting...',
        cht: '連線中...',
    },
    csLogin: {
        eng: 'Logged in',
        cht: '已登入',
    },
    csLogout: {
        eng: 'Logged out',
        cht: '已登出',
    },
    csErrConn: {
        eng: 'Unable to connect',
        cht: '無法連線',
    },
    csErrLogin: {
        eng: 'Login denied',
        cht: '拒絕登入',
    },
}


function setVo(vObj) {
    vo = vObj
}


function updateConnState(connState) {
    vo.$store.commit(vo.$store.types.UpdateConnState, connState)
}


function updateLoading(loading) {
    vo.$store.commit(vo.$store.types.UpdateLoading, loading)

    //全頁 loading 關閉(請求結束)時釋放送出中按鈕之 promiseUnlock 鎖, 結果訊息框出現時按鈕已恢復; 流程狀態仍在, 訊息框開啟期間之重入仍擋
    if (!loading) {
        sg.releaseBtnLocks()
    }

}


//runSubmit: 有副作用之送出流程一律經此執行, 同 key 進行中再觸發即略過(按鈕、鍵盤 Enter、輸入框 Enter 同一狀態);
//opt.pm 傳入按鈕之 promiseUnlock 鎖(msg.pm), 由本機制於請求結束時釋放, handler 不自行 resolve; opt.hold 見 submitGuard.mjs
function runSubmit(key, fn, opt = {}) {
    return sg.run(key, fn, opt)
}


function updateViewState(viewState) {
    vo.$store.commit(vo.$store.types.UpdateViewState, viewState)
}


function updateUserToken(userToken) {
    vo.$store.commit(vo.$store.types.UpdateUserToken, userToken)
}


function updateUserSelf(userSelf) {
    vo.$store.commit(vo.$store.types.UpdateUserSelf, userSelf)
}


function forceUpdate() {
    // console.log('call forceUpdate')

    function broadcast(chs) {
        each(chs, (v) => {
            // console.log(v.$el)
            v.$forceUpdate()
            if (v.$children) {
                broadcast(v.$children)
            }
        })
    }

    //broadcast, 注意此處需使用更換ui內vo為mounted後的vo, 也就是含元素, 才能使用廣播技術
    broadcast(vo.$children)

}


function validLang(lang) {
    if (lang !== 'eng' && lang !== 'cht') {
        // console.log(`invalid lang[${lang}]`)
        lang = 'eng'
    }
    return lang
}


function getLang() {
    let lang = ''

    //from URL ?lang= (轉址攜帶語系時最優先，例如登入後 redirect 帶當前語系)
    if (!isestr(lang)) {
        try {
            let _lang = new URLSearchParams(window.location.search).get('lang') || ''
            // console.log('_lang(from url)', _lang)
            if (isestr(_lang)) {
                lang = validLang(_lang)
            }
        }
        catch (err) {}
    }

    //from store (使用者當下選的，或 App.vue beforeMount 已設定)
    if (!isestr(lang)) {
        let _lang = get(vo, '$store.state.lang', '')
        // console.log('_lang(from store)', _lang)
        if (isestr(_lang)) {
            lang = validLang(_lang) //有可能給予非預期lang
        }
    }

    //from window (server 預設語系，fallback)
    if (!isestr(lang)) {
        let _lang = get(window, '___pmwsso___.language', '')
        // console.log('_lang(from window)', _lang)
        if (isestr(_lang)) {
            lang = validLang(_lang) //有可能取到未取代前模板符號
        }
    }

    //validLang
    lang = validLang(lang) //有可能給予非預期lang

    return lang
}


function setLang(lang = null, from = '') {
    // console.log('setLang', lang, from)

    //check
    if (!isestr(lang)) {
        lang = getLang()
    }
    lang = validLang(lang)
    // console.log('get lang', lang)

    //check, 若有變更才commit
    if (true) {
        let _lang = get(vo, '$store.state.lang', '')
        if (lang !== _lang) {
            vo.$store.commit(vo.$store.types.UpdateLang, lang)
            // console.log('commit lang', lang)
        }
    }

    //kpLang
    let kpLang = get(vo, '$store.state.webInfor.kpLang', {})

    //kpText
    let kpText = get(kpLang, lang, {})
    // console.log('kpText', kpText)

    //commit
    vo.$store.commit(vo.$store.types.UpdateKpText, kpText)
    // console.log('commit kpText', kpText)

    //forceUpdate
    forceUpdate()

}


function getKpText(key) {
    // console.log('getKpText', key)

    //kpText
    let kpText = get(vo, '$store.state.kpText')
    // console.log('kpText', cloneDeep(kpText))

    //t
    let t = get(kpText, key, '')
    if (!isestr(t)) {
        // fallback: 後端語系尚未載入時使用預設值
        let lang = getLang()
        t = get(kpFallback, `${key}.${lang}`, '')
    }
    if (!isestr(t)) {
        t = key
    }

    return t
}


//getKpTextErr: 錯誤訊息專用翻譯 — 先 getKpText(key) 取得模板, 再插值密碼政策值 (minLength / maxLength /
//consecutiveCharsMinMatch 來自 webInfor.passwordPolicyInfo, 即時反映 settings). 供「錯誤 reject key」顯示用:
//多數錯誤 key 無模板變數 (replace 為 no-op); 僅密碼政策 key (userPassword_keyLim*) 含 {minLength} 等需插值.
//設計: 後端一律 reject key 字串 (msg-key 契約), 前端統一以 $tErr(key) 翻譯+插值顯示.
function getKpTextErr(key) {
    let t = getKpText(key)
    if (!isestr(t)) {
        return t
    }
    let p = get(vo, '$store.state.webInfor.passwordPolicyInfo', {})
    t = t.replace('{minLength}', get(p, 'minLength', ''))
    t = t.replace('{maxLength}', get(p, 'maxLength', ''))
    t = t.replace('{consecutiveCharsMinMatch}', get(p, 'consecutiveCharsMinMatch', ''))
    return t
}


function syncHeight() {

    //heightToolbar
    let heightToolbar = get(vo, '$store.state.heightToolbar')

    //heightAppEff
    let heightAppEff = window.innerHeight - heightToolbar

    //commit
    // vo.$store.commit(vo.$store.types.UpdateHeightToolbar, heightToolbar)
    vo.$store.commit(vo.$store.types.UpdateHeightApp, window.innerHeight)
    vo.$store.commit(vo.$store.types.UpdateHeightAppEff, heightAppEff)

    return ''
}


// async function waitData(t = 0) {

//     //delay
//     if (t > 0) {
//         await delay(t)
//     }

//     // //waitFun, 等待dsrl模組掛載
//     // await waitFun(() => {
//     //     return iseobj(get(vo, '$dsrl'))
//     // })

//     //等待前端第一次同步完畢數據
//     await waitFun(() => {
//         return get(vo, '$store.state.syncState')
//     })

// }


function parseUrlParams() {

    //kp
    let kp = {}
    try {

        //ulps
        let ulps = new URLSearchParams(window.location.search)
        // console.log('ulps', ulps, window.location.search, window.location.href)

        //forEach
        ulps.forEach((v, k) => {
            // console.log(k, v)
            kp[k] = v
        })

    }
    catch (err) {
        console.log('err', getDiagBriefErr(err))
    }
    // console.log('kp', kp)

    return kp
}


function getUrlView() {

    //parseUrlParams
    let kp = parseUrlParams()
    // console.log('kp', kp)
    //http://localhost:8080/?view=backstage => {view: 'backstage'}

    //view
    let view = get(kp, 'view', '')
    if (view === '') {
        view = 'login'
    }
    if (view !== 'login' && view !== 'backstage' && view !== 'user') {
        console.log(`invalid view[${getDiagShape(view)}]`)
        view = 'login'
    }
    // console.log('view', view)

    return view
}


function goUrl(url, token, lang) {

    //replace {token}
    url = url.replaceAll('{token}', token)

    //replace {lang} 佔位符（若 redir 模板顯式包含）
    if (isestr(lang)) {
        url = url.replaceAll('{lang}', lang)
    }

    //自動 append &lang= 給轉址後的系統作為依據（已含 lang 參數則不覆寫）
    if (isestr(lang) && !/[?&]lang=/.test(url)) {
        let sep = url.includes('?') ? '&' : '?'
        url = `${url}${sep}lang=${encodeURIComponent(lang)}`
    }

    //href
    window.location.href = url

}


function login(account, password, opt = {}) {

    //login測試
    //http://localhost:8080/ => 登入後轉至指定頁
    //http://localhost:8080/?token=sys => 網址給予token但不使用, 登入後轉至指定頁
    //http://localhost:8080/?view=backstage => 登入後轉至後台
    //http://localhost:8080/?view=backstage&token=sys => 網址給予token但不使用, 登入後轉至後台

    //useRedir
    let useRedir = get(opt, 'useRedir', false)
    // console.log('useRedir', useRedir)

    //pm
    let pm = genPm()

    //hideLoading, 結束預設隱藏loading, 只有當成功登入要轉址時不隱藏loading, 其他成功或失敗都要隱藏
    let hideLoadingForEnd = true

    let core = async() => {

        //waitFun, 因須使用webKey故須等待syncState(同 autoLogin); 登入表單僅於 autoLogin 結束後顯示, 正常情況已就緒而立即通過.
        //取得網站資訊失敗者 syncState 不會成立(autoLogin 已等過), 限時 1 秒後交由下方 webKey 檢查照舊提示
        await waitFun(() => {
            return get(vo, '$store.state.syncState', false)
        }, { timeInterval: 100, timeoutMs: 1000 })
            .catch(() => {})

        //$keyLS
        let $keyLS = get(vo, '$store.state.webInfor.webKey', '')

        //check
        if (!isestr($keyLS)) {

            //alert
            vo.$alert(vo.$t('failedLoginForNoWebKey'), { type: 'error' })

            //reject
            pm.reject('invalid $keyLS')

            //結束後隱藏loading
            hideLoadingForEnd = true

            return
        }

        //loginByAccountAndPassword (帶 lang, 後端 reject { key, msg } 之 msg 依 lang 翻譯)
        let langLogin = get(vo, '$store.state.lang', 'eng')
        let u = await vo.$fapi.loginByAccountAndPassword(langLogin, account, password)
        // console.log('u', u)

        //key
        let key = `${$keyLS}:userToken`
        // console.log('key', key)

        //setItem, 須先清空token
        await localStorage.setItem(key, '')

        //check
        if (!iseobj(u)) {
            // console.log('invalid user')

            //reject
            pm.reject('invalid user')

            //結束後隱藏loading
            hideLoadingForEnd = true

            return
        }

        //token
        let token = get(u, 'token', '')
        // console.log('token', token)

        //check
        if (!isestr(token)) {

            //alert
            vo.$alert(vo.$t('failedLoginForNoToken'), { type: 'error' })

            //reject
            pm.reject('invalid token')

            //結束後隱藏loading
            hideLoadingForEnd = true

            return
        }

        //setItem
        await localStorage.setItem(key, token)

        //update token and user
        updateUserToken(token)
        updateUserSelf(u)

        //強制變更密碼模式: 不論原本是否要 useRedir, 一律不走 redir,
        //並把 view 切到 'user' 確保 PageUser 進入強制變更模式 (見 PageUser.mounted)
        if (get(u, 'isForceChangePw', '') === 'y') {
            useRedir = false
            updateViewState('user')
        }

        //useRedir
        if (useRedir) {

            //redir
            let redir = get(u, 'redir', '')
            // console.log('redir', redir)

            //check
            if (!isestr(redir)) {

                //alert
                vo.$alert(vo.$t('failedLoginForNoRedir'), { type: 'error' })

                //reject
                pm.reject('invalid redir')

                //結束後隱藏loading
                hideLoadingForEnd = true

                return
            }

            //goUrl，帶上當前 lang 讓轉址後系統能讀 ?lang=
            let lang = get(vo, '$store.state.lang', '')
            goUrl(redir, token, lang)
            // console.log('goUrl', redir, 'token', token, 'lang', lang)

            //resolve
            pm.resolve('redir')

            //結束後不隱藏loading, 因開始轉址到轉跳會有一段時間, 持續顯示loading不隱藏, 避免使用者誤會登入失敗
            hideLoadingForEnd = false

            return
        }

        //結束後隱藏loading, 登入成功後且非轉址時隱藏loading
        hideLoadingForEnd = true

        //resolve
        pm.resolve('done')

    }

    //show loading
    updateLoading(true)

    //core
    core()
        .catch((err) => {
            // console.log('login', err)

            // //alert
            // vo.$alert(vo.$t('failedLoginForCatch'), { type: 'error' })

            //reject
            pm.reject(err)

        })
        .finally(() => {

            if (hideLoadingForEnd) {

                //hide loading, 登入失敗後隱藏loading
                updateLoading(false)

            }

        })

    return pm
}


function autoLogin(opt = {}) {

    //autoLogin測試
    //http://localhost:8080/ => 無token須轉至登入頁
    //http://localhost:8080/?token=sys => 雖網址有token但cache無token, 須轉至登入頁
    //http://localhost:8080/?view=backstage => 無token須轉至登入頁
    //http://localhost:8080/?view=backstage&token=sys => 雖網址有token但cache無token, 須轉至登入頁
    //http://localhost:8080/, with cache token => 有cache內token可至指定頁
    //http://localhost:8080/?view=backstage, with cache token => 有cache內token可至後台
    //http://localhost:8080/?view=backstage&token=sys, with cache token => 雖網址有token但須以cache內token為主, 有cache內token可至後台

    //useRedir
    let useRedir = get(opt, 'useRedir', false)
    // console.log('useRedir', useRedir)

    //pm
    let pm = genPm()

    let core = async () => {
        let errTemp = null

        //waitFun, 因須使用webKey故須等待syncState
        // console.log('wait syncState...')
        await waitFun(() => {
            return get(vo, '$store.state.syncState', false)
        })
        // console.log('wait syncState done', vo.syncState)

        //$keyLS
        let $keyLS = get(vo, '$store.state.webInfor.webKey', '')
        // console.log('$keyLS', $keyLS)

        //check
        if (!isestr($keyLS)) {
            // console.log('invalid $keyLS')

            //alert
            vo.$alert(vo.$t('failedLoginForNoWebKey'), { type: 'error' })

            //reject
            pm.reject('invalid $keyLS')

            return
        }

        //key
        let key = `${$keyLS}:userToken`
        // console.log('key', key)

        //getItem
        let token = await localStorage.getItem(key)
        // console.log('token', token)

        //check
        if (!isestr(token)) {
            // console.log('no token')

            //reject
            pm.reject('no token')

            return
        }

        //checkToken
        let b = false
        await vo.$fapi.checkToken(token) //斷線有重試機制; 後端 wrapper 在過期/無效時一律 reject, 僅在有效時 resolve(true), 不會 resolve(false)
            .then((res) => {
                b = res === true
            })
            .catch((err) => {
                // console.log('checkToken catch', err)
                errTemp = err
            })

        //check
        if (errTemp || !b) {

            //setItem, 清空token
            await localStorage.setItem(key, '')

            //reject
            pm.reject(errTemp ? 'token error' : 'token expired')

            return
        }

        //getUserByToken
        let u = await vo.$fapi.getUserByToken(token)
        // console.log('getUserByToken u', u)

        //check
        if (!iseobj(u)) {
            // console.log('invalid user')

            //reject
            pm.reject('invalid user')

            return
        }

        //update token and user
        updateUserToken(token)
        updateUserSelf(u)

        //強制變更密碼模式: 不論原本是否要 useRedir, 一律不走 redir,
        //並把 view 切到 'user' 確保 PageUser 進入強制變更模式 (見 PageUser.mounted)
        if (get(u, 'isForceChangePw', '') === 'y') {
            useRedir = false
            updateViewState('user')
        }

        //useRedir
        if (useRedir) {

            //redir
            let redir = get(u, 'redir', '')
            // console.log('redir', redir)

            //check
            if (!isestr(redir)) {
                // console.log('invalid redir')

                //alert
                vo.$alert(vo.$t('failedLoginForNoRedir'), { type: 'error' })

                //reject
                pm.reject('invalid redir')

                return
            }

            //goUrl，帶上當前 lang 讓轉址後系統能讀 ?lang=
            let lang = get(vo, '$store.state.lang', '')
            goUrl(redir, token, lang)
            // console.log('goUrl', redir, 'token', token, 'lang', lang)

            //resolve
            pm.resolve('redir')

            return
        }

        //resolve
        pm.resolve('done')

    }

    //core
    core()
        .catch((err) => {
            // console.log('autoLogin', err)

            // //alert
            // vo.$alert(vo.$t('failedLoginForCatch'), { type: 'error' })

            //reject
            pm.reject(err)

        })

    return pm
}


function logout() {

    //pm
    let pm = genPm()

    async function core() {

        //$keyLS
        let $keyLS = get(vo, '$store.state.webInfor.webKey', '')

        //check
        if (!isestr($keyLS)) {

            //alert
            vo.$alert(vo.$t('failedLogoutForNoWebKey'), { type: 'error' })

            return Promise.reject(`invalid $keyLS`)
        }

        //key
        let key = `${$keyLS}:userToken`
        // console.log('key', key)

        //getItem
        let token = await localStorage.getItem(key)
        // console.log('token', token)

        //logoutByToken
        await vo.$fapi.logoutByToken(token)
            .catch(() => { }) //屏蔽伺服器端logout失敗訊息, 避免斷線時無限報錯

        //setItem, 清空token
        await localStorage.setItem(key, '')

    }

    //core
    core()
        .then(() => {

            //resolve
            pm.resolve('done')

        })
        .catch((err) => {
            // console.log('logout', err)

            //alert
            vo.$alert(vo.$t('failedLogoutForCatch'), { type: 'error' })

            //reject
            pm.reject(err)

        })

    return pm
}


let kpIcon = {
    warning: `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACQAAAAhCAYAAACxzQkrAAAABHNCSVQICAgIfAhkiAAAAAlwSFlzAAAOwwAADsMBx2+oZAAAABZ0RVh0Q3JlYXRpb24gVGltZQAwOS8xOS8yNP52YhIAAAAcdEVYdFNvZnR3YXJlAEFkb2JlIEZpcmV3b3JrcyBDUzbovLKMAAADMklEQVRYha2WTWgTQRiGn0k2SU2KNQjmoiL+gGAVD/5gEelAkSKOiILei+hBRAQv/tBDsQiK1CJFDz331tNePAjRm60eBL0pXsSDF+dimmzbZDzsRJNmm+xPXliyOzP7zrNfvpn5hDGGJNJSHQJmAQHcLpbdL0n8RBIgLdVhYBHYb5u+AZeLZfdzXM9UbBpfC8AB/OgIe7+QxDA2kJZqAhgO6Bq2fbEU6y/TUuWB70BpkyG/gL3FsrsS1TtuhO53gcH23Y9jHDlCWqqd+Mmb6zHUA/YVy+7PKP5xIvQkBAx2zNOo5pEipKU6Bnzo6Kg3/N904PcdL5bdj2HniBqh2bYnITDVGmQcyDj+vRDd3+kXkJbqEjDS2mYqK2THTjO0MMfQwhzZsdOYSsfCGrHv9g9IS+UAz9oajUFkHPITV0mVSqRKJfITVxAZBzrT4Jn16A8QcBvY0w4EZDL+/mw8/xIpv60zLfdYj+RAWqrtwGRgpzHQaJm90QiKTlOT1isZEPAI2BpiXC9ttV5d1RVIS3UQuN4HmKZuWM94QMBMiDFRJKznptp0Mi3VGDDeR5imxq13eCB95iz0+JKEmtFj58IDkc5dI7jWaZcQ7cdFOhW0UwdpmHr6WiggLVUBmO4NA6bmYSpVEIMgBjGVKqbm+ZnSW9N2ru5AwANgR28gf9bKzDxry+9ZW35PZWa+ra+Hdti52m1bT3st1S7gK+HKi/+Ha73uP6fTiC0D3TbHjfKAA8Wy+6PZsDFCT0PDAGAQ2Qys12G97t8HnBtd1FEz/YuQluoEsBTFjXoDnDQ5u4o9940PF1wXddPJYtldBmg9gZ9HdTG1GoMPb5G9cBEAZ+9u/ky/QBTyUa2eY0ubFICWSgGnotEYxEAO59gRoAJUcI4fQQzkouRQU6csAykt1TZgKqqDn9Aeq6/fAQWgwOrrt5iqF3aVbdSUlmpI/B49vwiErujaZAxmbZ3syaMArC598gu0eEAAi+L36PkakVZWANRKFQCR35IEBqCaAl4mcUAIRCHvJ3IyGIBXjhHcEYYGcJMkkUomD5gziLut+9Bj4DKQJeLulkACWAUWi2X3HsBfLU4ARuGaUEMAAAAASUVORK5CYII=`,
}
function getIcon(icon) {
    let c = get(kpIcon, icon, '')
    if (!isestr(c)) {
        console.log(`invalid icon[${getDiagShape(icon)}]`)
    }
    return c
}


//getTimePickerRenderFuns, 依當前語系提供日期選擇器(WTimeminute系)之年/月/星期渲染函數,
//文字由語系鍵 dtPickerYear/dtPickerMonth/dtPickerWeekdays 提供(server/procLang.mjs);
//於組件 computed 內呼叫, 經 getKpText 讀取 $store.state.kpText 使語系切換時自動重算
function getTimePickerRenderFuns() {
    let sfxYear = getKpText('dtPickerYear')
    let sfxMonth = getKpText('dtPickerMonth')
    let weekdays = split(getKpText('dtPickerWeekdays'), ',')
    return {
        funRenderYear: (y) => `${y}${sfxYear}`,
        funRenderMonth: (m) => `${m}${sfxMonth}`,
        funRenderDayOfWeek: (i) => get(weekdays, i, ''),
    }
}


function gv(o, k, cv = null) {
    let r = get(o, k, '')
    if (!isestr(r)) {
        let def = getKpText('empty')
        return def
    }
    if (isfun(cv)) {
        r = cv(r)
    }
    return r
}


let mUI = {

    setVo,

    updateConnState,
    updateLoading,
    runSubmit,
    updateViewState,
    updateUserToken,
    updateUserSelf,
    forceUpdate,

    setLang,
    getKpText,
    getKpTextErr,

    syncHeight,

    // waitData,

    parseUrlParams,
    getUrlView,
    goUrl,

    login,
    autoLogin,
    logout,

    getIcon,

    getTimePickerRenderFuns,

    gv,
    cstr,

}


export default mUI
