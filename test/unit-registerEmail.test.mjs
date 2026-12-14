import assert from 'assert'
import isEmail from 'wsemi/src/isEmail.mjs'
import clearXSS from 'wsemi/src/clearXSS.mjs'
import { buildProc } from './tools/unitProc.mjs'


//自助註冊(createUser)之 email 格式判定: 一律經 wsemi isEmail(server/procCore.mjs)
//原自寫正則 /^[^\s@]+@[^\s@]+\.[^\s@]+$/ 之缺陷: ①分隔符可省略, 'a@' 接大量 '.' 再接空白之輸入為二次方回溯(阻塞事件迴圈); ②放行 a@b..c、a@b.c(單碼頂級網域)、超長輸入
//判定法: createUser 之順序為 allowUserRegistration → account → email → password 與 confirmPassword 是否相同;
//  故以「password 與 confirmPassword 不同」為 email 之後第一道關卡: email 通過時回 userChangePasswordNotSame, 不通過時回 userRegistrationEmailFormatInvalid, 皆在任何資料庫存取之前(不需 users.select)


let KEY_EMAIL_BAD = 'userRegistrationEmailFormatInvalid'
let KEY_PASSED = 'userChangePasswordNotSame'


//mkProc: 以記錄呼叫之替身建立 createUser 之受測物件(DB 存取層一律記錄, 斷言 email 不通過時零存取)
let mkProc = () => {
    let calls = []
    let rec = (name) => async (...a) => {
        calls.push(name)
        return []
    }
    let woItems = {
        users: { select: rec('users.select'), save: rec('users.save') },
        ips: { select: rec('ips.select'), save: rec('ips.save') },
        tokens: { select: rec('tokens.select'), save: rec('tokens.save') },
    }
    let p = buildProc(woItems, rec('procOrm'))
    return { p, calls }
}


//runEmail: 以 email 呼叫 createUser, 回傳 reject 之 key(email 通過時為 KEY_PASSED)
let runEmail = async (p, email) => {
    let key = await p.createUser('eng', { account: 'newuser', email, password: 'Ab@12345', confirmPassword: 'Ab@12346' }).then(() => null, (e) => e)
    return key
}


describe('createUser - email 格式(wsemi isEmail)', function() {

    //以下合法者: 通過 email 判定(進入下一關卡)
    let valid = [
        'hacker@x.com',
        'a@b.co',
        'user.name+tag@example.com',
        `o'brien@example.org`,
        'USER@Example.COM',
        'a-b_c@sub.domain.example.com',
        'x@xn--kpry57d.com',
        'first.last@mail.example.info',
        `${'a'.repeat(64)}@example.com`, //local part 恰 64 碼
    ]
    for (let email of valid) {
        it(`EMAIL-V 合法 ${JSON.stringify(email.length > 40 ? `${email.slice(0, 12)}…(${email.length})` : email)}: 通過 email 判定`, async function() {
            let { p, calls } = mkProc()
            assert.strictEqual(isEmail(email), true, '前提: wsemi isEmail 視為合法')
            let key = await runEmail(p, email)
            assert.strictEqual(key, KEY_PASSED)
            assert.deepStrictEqual(calls, [], 'email 判定階段不存取資料庫')
        })
    }

    //以下不合法者: 回 KEY_EMAIL_BAD 且零資料庫存取. 其中標 [舊放行] 者為原自寫正則放行、isEmail 拒絕之收緊項(README 版本說明)
    let invalid = [
        ['空字串', ''],
        ['無 @', 'abc.example.com'],
        ['無頂級網域', 'a@b'],
        ['含空白', 'a b@example.com'],
        ['兩個 @', 'a@b@example.com'],
        ['[舊放行] 網域連續兩點 a@b..c', 'a@b..c'],
        ['[舊放行] 網域連續兩點 a@b..com', 'a@b..com'],
        ['[舊放行] 單碼頂級網域 a@b.c', 'a@b.c'],
        ['[舊放行] local part 以點開頭', '.a@example.com'],
        ['[舊放行] local part 連續點', 'a..b@example.com'],
        ['[舊放行] local part 以點結尾', 'a.@example.com'],
        ['[舊放行] 網域以點開頭', 'a@.example.com'],
        ['[舊放行] 網域以連字號開頭之標籤', 'a@-b.example.com'],
        ['[舊放行] local part 超過 64 碼', `${'a'.repeat(65)}@example.com`],
        ['[舊放行] 全長超過 254 碼', `a@${'b'.repeat(60)}.${'c'.repeat(60)}.${'d'.repeat(60)}.${'e'.repeat(60)}.${'f'.repeat(60)}.com`],
        ['[舊放行] 長度 300 之合法形狀', `${'a'.repeat(300)}@example.com`],
        ['[舊放行] 含控制字元', 'a\u0001@example.com'],
        ['[舊放行] 純數字網域之 IP 形式 a@1.2.3.4', 'a@1.2.3.4'],
        ['[舊放行] local part 含 < >(clearXSS 不改寫, 原可存入)', 'a<b>@example.com'],
        ['[舊放行] local part 含雙引號', 'a"b@example.com'],
    ]
    for (let [label, email] of invalid) {
        it(`EMAIL-I 不合法 ${label}: 回 ${KEY_EMAIL_BAD} 且零資料庫存取`, async function() {
            let { p, calls } = mkProc()
            assert.strictEqual(isEmail(email), false, '前提: wsemi isEmail 視為不合法')
            let key = await runEmail(p, email)
            assert.strictEqual(key, KEY_EMAIL_BAD)
            assert.deepStrictEqual(calls, [], 'email 不通過時不存取資料庫')
        })
    }

    it('EMAIL-T 非字串型別(undefined、null、數字、物件、陣列): 回 KEY_EMAIL_BAD', async function() {
        let { p } = mkProc()
        for (let email of [undefined, null, 123, {}, ['a@b.com'], true]) {
            let key = await runEmail(p, email)
            assert.strictEqual(key, KEY_EMAIL_BAD, String(typeof email))
        }
    })

})


describe('createUser - 含 HTML 標記之 email 維持 htmlMarkupNotAllowed(ADR-081; isEmail 不得改變既有回應鍵)', function() {

    //含標記者: clearXSS 會改寫(故不可存入, 見 ADR-081), 且 isEmail 視為不合法; 長 ≤254
    //期望: email 關卡不以格式錯誤攔下(KEY_PASSED 為其後之密碼比對), 全部欄位合法時於 clearXSS 檢查回 htmlMarkupNotAllowed; 零資料庫存取
    let markup = ['<x>@example.com', '<x>', '<script>alert(1)</script>', 'a@example.com<script>', '<img src=x>@example.com']
    for (let email of markup) {
        it(`EMAIL-X1 含標記 ${JSON.stringify(email)}: 不於 email 關卡回格式錯誤, 全合法欄位下回 htmlMarkupNotAllowed, 零資料庫存取`, async function() {
            assert.ok(clearXSS(email) !== email, '前提: clearXSS 會改寫')
            assert.strictEqual(isEmail(email), false, '前提: isEmail 視為不合法')
            assert.ok(email.length <= 254, '前提: 長度 ≤254')
            let { p, calls } = mkProc()
            assert.strictEqual(await runEmail(p, email), KEY_PASSED, 'email 關卡之後為密碼比對')
            let key = await p.createUser('eng', { account: 'newuser', name: 'New User', email, password: 'Ab@12345', confirmPassword: 'Ab@12345' }).then(() => null, (e) => e)
            assert.strictEqual(key, 'htmlMarkupNotAllowed')
            assert.deepStrictEqual(calls, [], '不存取資料庫')
        })
    }

    it('EMAIL-X2 含標記但長度 >254: 於 email 關卡以格式錯誤攔下(clearXSS 只作用於有界輸入), 零資料庫存取', async function() {
        let { p, calls } = mkProc()
        let email = `<${'x'.repeat(300)}>@example.com`
        assert.ok(clearXSS(email) !== email, '前提: clearXSS 會改寫')
        assert.ok(email.length > 254)
        assert.strictEqual(await runEmail(p, email), KEY_EMAIL_BAD)
        assert.deepStrictEqual(calls, [])
    })

    it('EMAIL-X4 含標記者之長度閘邊界: 254 碼不於 email 關卡攔下(其後回 htmlMarkupNotAllowed), 255 碼於 email 關卡以格式錯誤攔下', async function() {
        let mk = (total) => `<${'x'.repeat(total - '<>@example.com'.length)}>@example.com` //總長恰為 total 之含標記字串
        for (let [total, want] of [[254, KEY_PASSED], [255, KEY_EMAIL_BAD]]) {
            let email = mk(total)
            assert.strictEqual(email.length, total)
            assert.ok(clearXSS(email) !== email, '前提: clearXSS 會改寫')
            assert.strictEqual(isEmail(email), false, '前提: isEmail 視為不合法')
            let { p, calls } = mkProc()
            assert.strictEqual(await runEmail(p, email), want, `長 ${total}`)
            assert.deepStrictEqual(calls, [], '不存取資料庫')
        }
    })

    it('EMAIL-X3 含標記之 account 或 name 搭配合法 email: 仍回 htmlMarkupNotAllowed(接線不變)', async function() {
        let { p } = mkProc()
        let a = await p.createUser('eng', { account: 'john<doe', name: 'John', email: 'john@example.com', password: 'Ab@12345', confirmPassword: 'Ab@12345' }).then(() => null, (e) => e)
        let n = await p.createUser('eng', { account: 'tomceo', name: 'Tom <CEO>', email: 'tomceo@example.com', password: 'Ab@12345', confirmPassword: 'Ab@12345' }).then(() => null, (e) => e)
        assert.strictEqual(a, 'htmlMarkupNotAllowed')
        assert.strictEqual(n, 'htmlMarkupNotAllowed')
    })

})


describe('createUser - 唯一性檢查拋出無法判讀之值: 原值原樣 reject(辨識重複鍵之取訊息不得再拋; wsemi getErrorMessage)', function() {

    //createUser 之外層 catch 以 getErrorMessage 取訊息辨識 account / email 重複(server/procCore.mjs); 原 err.message || String(err) 對 null、無原型物件於 catch 內再拋 TypeError,
    //使 createUser 以 TypeError 而非原拋出物 reject. 以 users.select(唯一性檢查之第一個資料庫存取)拋出各類無法判讀之值模擬
    let weird = [
        ['null 原型物件', () => Object.create(null)],
        ['null', () => null],
        ['無 message 之物件', () => ({ code: 'X-SYNTH' })],
        ['空訊息之 Error', () => new Error('')],
        ['字串(不含重複鍵)', () => 'SYNTH-OTHER-REASON'],
    ]
    for (let [label, mkThrown] of weird) {
        it(`ERRMSG ${label}: createUser 以該拋出物原樣 reject, 不被改成 TypeError、不誤判為帳號或 email 已存在`, async function() {
            let thrown = mkThrown()
            let rec = async () => []
            let failSelect = async () => {
                throw thrown
            }
            let woItems = {
                users: { select: failSelect, save: rec },
                ips: { select: rec, save: rec },
                tokens: { select: rec, save: rec },
            }
            let p = buildProc(woItems, rec)
            let r = await p.createUser('eng', { account: 'newuser', name: 'New User', email: 'newuser@example.com', password: 'Ab@12345', confirmPassword: 'Ab@12345' }).then(() => ({ resolved: true }), (e) => ({ e }))
            assert.ok(!r.resolved, '應 reject')
            assert.strictEqual(r.e, thrown)
        })
    }

})


describe('createUser - email 判定之回溯上限(原正則對 a@ 接大量點再接空白為二次方回溯)', function() {

    //回溯形狀: 'a@' + '.' × n + ' ' (原正則於 n 萬級耗數秒至數分鐘; isEmail 先以全長 ≤ 254 之長度閘擋下, 與 n 無關)
    //斷言分兩層: ①事件層(恆有效): 超過 254 碼之輸入一律於 email 關卡被拒, 零資料庫存取(原正則放行其中形狀合法者, 見 EMAIL-I 之 [舊放行] 項);
    //②時間層(輔助, 寬鬆門檻): n = 60000 時原正則約 1.5 秒(實測二次方: 80000 → 2.8 秒), 修後為微秒級; 門檻 300 ms 遠大於修後實測、遠小於修前
    let shapes = [
        ['a@ + 點 + 空白', (n) => `a@${'.'.repeat(n)} `],
        ['a@ + 點 + 空白(後接字元)', (n) => `a@${'.'.repeat(n)} x`],
        ['長 local part + @ + 點', (n) => `${'a'.repeat(n)}@${'.'.repeat(n)} `],
    ]
    for (let [label, mk] of shapes) {
        it(`EMAIL-R ${label}: 超長輸入於 email 關卡被拒、零資料庫存取、耗時有界`, async function() {
            let { p, calls } = mkProc()
            let n = 60000
            let email = mk(n)
            assert.ok(email.length > 254, '前提: 輸入長度超過 254')
            let t0 = process.hrtime.bigint()
            let key = await runEmail(p, email)
            let ms = Number(process.hrtime.bigint() - t0) / 1e6
            assert.strictEqual(key, KEY_EMAIL_BAD)
            assert.deepStrictEqual(calls, [])
            assert.ok(ms < 300, `耗時 ${ms.toFixed(1)} ms 應遠小於回溯之數秒`)
        })
    }

    it('EMAIL-R 長度閘邊界: 254 碼之合法形狀通過, 255 碼被拒', async function() {
        //全長 254: local 64 + @ + 網域; 以 'b' 標籤湊長
        let mk = (total) => {
            let local = 'a'.repeat(64)
            let rest = total - local.length - 1 - '.com'.length //網域標籤部分之總長
            let labels = []
            while (rest > 0) {
                let len = Math.min(60, rest)
                if (rest - len > 0 && rest - len < 2) {
                    len -= 1 //避免餘下 1 碼成為 '.' 後無字
                }
                labels.push('b'.repeat(len))
                rest -= len + 1 //含分隔點
            }
            return `${local}@${labels.join('.')}.com`
        }
        let e254 = mk(254)
        let e255 = `${e254.slice(0, 64)}${'x'}${e254.slice(64)}` //local part 變 65 碼(同時長度 255)
        assert.strictEqual(isEmail(e254), true, `前提: 長 ${e254.length} 之合法形狀為 isEmail 合法`)
        assert.ok(e255.length > 254)
        let { p } = mkProc()
        assert.strictEqual(await runEmail(p, e254), KEY_PASSED)
        assert.strictEqual(await runEmail(p, e255), KEY_EMAIL_BAD)
    })

})
