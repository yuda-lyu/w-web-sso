import get from 'lodash-es/get.js'
import each from 'lodash-es/each.js'
import map from 'lodash-es/map.js'
import size from 'lodash-es/size.js'
import keys from 'lodash-es/keys.js'
import trim from 'lodash-es/trim.js'
import iseobj from 'wsemi/src/iseobj.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import ispint from 'wsemi/src/ispint.mjs'
import isearr from 'wsemi/src/isearr.mjs'
import ispnum from 'wsemi/src/ispnum.mjs'
import istimemsTZ from 'wsemi/src/istimemsTZ.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import ispm from 'wsemi/src/ispm.mjs'
import cint from 'wsemi/src/cint.mjs'
import sep from 'wsemi/src/sep.mjs'
import j2o from 'wsemi/src/j2o.mjs'
import strleft from 'wsemi/src/strleft.mjs'
import strright from 'wsemi/src/strright.mjs'
import strdelright from 'wsemi/src/strdelright.mjs'
import ltdtDiffByKey from 'wsemi/src/ltdtDiffByKey.mjs'
import ltdtmapping from 'wsemi/src/ltdtmapping.mjs'
import haskey from 'wsemi/src/haskey.mjs'
import arrHas from 'wsemi/src/arrHas.mjs'
import pm2resolve from 'wsemi/src/pm2resolve.mjs'
import pmSeries from 'wsemi/src/pmSeries.mjs'


let kpLang = {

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

    aggridLanguage: {
        eng: 'en',
        cht: 'zh-tw',
    },

    id: {
        eng: 'ID',
        cht: '主鍵',
    },
    systemMessage: {
        eng: 'System message',
        cht: '系統確認訊息',
    },
    ok: {
        eng: 'OK',
        cht: '確認',
    },
    no: {
        eng: 'No',
        cht: '取消',
    },
    yes: {
        eng: 'Yes',
        cht: '確定',
    },
    y: {
        eng: `Yes`,
        cht: `是`,
    },
    n: {
        eng: `No`,
        cht: `否`,
    },
    empty: {
        eng: 'Empty',
        cht: '無',
    },
    to: {
        eng: 'To',
        cht: '至',
    },
    at: {
        eng: 'At',
        cht: '於',
    },
    unknow: {
        eng: `Unknown`,
        cht: `未知`,
    },
    waitingData: {
        eng: 'Waiting data...',
        cht: '等待數據中...',
    },

    // isEditabled: {
    //     eng: 'Editable',
    //     cht: '是否編輯',
    // },
    saveChanges: {
        eng: `Save changes`,
        cht: `儲存變更`,
    },
    from: {
        eng: `From`,
        cht: `來源`,
    },
    save: {
        eng: `Save`,
        cht: `儲存`,
    },
    close: {
        eng: `Close`,
        cht: `關閉`,
    },
    send: {
        eng: `Send`,
        cht: `送出`,
    },
    cancel: {
        eng: `Cancel`,
        cht: `取消`,
    },
    processing: {
        eng: `Processing...`,
        cht: `處理中請稍後...`,
    },
    anUnexpectedErrorOccurred: {
        eng: `An unexpected error occurred, please contact the administrator`,
        cht: `發生非預期錯誤，請洽系統管理者`,
    },
    getDataError: {
        eng: `Failed to get data, please try again later`,
        cht: `取得數據失敗，請稍後再試`,
    },

    // userIdCreate: {
    //     eng: `ID of the created user`,
    //     cht: '創建使用者主鍵',
    // },
    timeCreate: {
        eng: `Created time`,
        cht: '創建時間',
    },
    userIdUpdate: {
        eng: `ID of the updated user`,
        cht: '最新變更使用者主鍵',
    },
    timeUpdate: {
        eng: `Updated time`,
        cht: '最新變更時間',
    },
    // timeVerified: {
    //     eng: `Verified time`,
    //     cht: `驗證時間`,
    // },
    // timeExpired: {
    //     eng: `Expired time`,
    //     cht: `帳號過期時間`,
    // },
    // timeBlocked: {
    //     eng: `Blocked time`,
    //     cht: `封鎖時間`,
    // },
    // timeEnd: {
    //     eng: 'End time',
    //     cht: '到期時間',
    // },

    userId: {
        eng: `ID of the user`,
        cht: '使用者主鍵',
    },
    account: {
        eng: `Account`,
        cht: `帳號`,
    },
    password: {
        eng: `Password`,
        cht: `密碼`,
    },
    toggleToShowPassword: {
        eng: `To show password`,
        cht: `變更為顯示密碼模式`,
    },
    toggleToHidePassword: {
        eng: `To hide password`,
        cht: `變更為隱藏密碼模式`,
    },
    username: {
        eng: `Username`,
        cht: `使用者姓名`,
    },
    email: {
        eng: `Email`,
        cht: `電子郵件`,
    },
    name: {
        eng: `Name`,
        cht: `名稱`,
    },
    description: {
        eng: `Description`,
        cht: `說明`,
    },
    // noDescription: {
    //     eng: `No description`,
    //     cht: `無說明`,
    // },
    redir: {
        eng: `Redirect`,
        cht: `登入後轉至網址`,
    },

    login: {
        eng: `Log in`,
        cht: `登入`,
    },
    logout: {
        eng: `Log out`,
        cht: `登出`,
    },

    menuTreeShow: {
        eng: `Show menu`,
        cht: `顯示選單`,
    },
    menuTreeHide: {
        eng: `Hide menu`,
        cht: `隱藏選單`,
    },
    menuUser: { //上方標題列窄版漢堡按鈕之無障礙名稱(aria-label), 其選單內含當前登入者資訊/語系切換/登出
        eng: `User menu`,
        cht: `使用者選單`,
    },
    language: { //上方標題列窄版選單內語系切換列之標籤
        eng: `Language`,
        cht: `語系`,
    },

    mmStaInfor: {
        eng: `Statistics information`,
        cht: `統計資訊`,
    },
    // mmStaInforMsg: {
    //     eng: `Provides important statistical information such as the current system user login frequency, key usage frequency, IP connection frequency, etc.`,
    //     cht: `提供目前系統使用者登入頻率、金鑰使用頻率、IP連線頻率等重要統計資訊。`,
    // },

    mmUserInfor: {
        eng: `User information`,
        cht: `使用者資訊`,
    },

    mmUsersList: {
        eng: `Users list`,
        cht: `使用者清單`,
    },
    mmUsersListMsg: {
        eng: `Provide a list of users, which can be added, edited, deleted, etc.`,
        cht: `提供目前使用者資料清單，可進行新增、編輯、刪除等作業。`,
    },

    mmTokensList: {
        eng: `Tokens list`,
        cht: `金鑰清單`,
    },
    mmTokensListMsg: {
        eng: `Provide a list of tokens, which can be deleted, etc.`,
        cht: `提供目前金鑰資料清單，可進行強制登出等作業。`,
    },

    mmIpsList: {
        eng: `Ips list`,
        cht: `IP清單`,
    },
    mmIpsListMsg: {
        eng: `Provide a list of IPs, which can be blocked, etc.`,
        cht: `提供目前存取IP清單，可進行封鎖等作業。`,
    },

    // nowTokensList: {
    //     eng: `Tokens list`,
    //     cht: `金鑰清單`,
    // },
    // nowBlockList: {
    //     eng: `Block list`,
    //     cht: `封鎖清單`,
    // },
    // systemTokenList: {
    //     eng: `System token list`,
    //     cht: `系統金鑰清單`,
    // },

    // invalidToken: {
    //     eng: 'No valid token',
    //     cht: '無有效金鑰',
    // },

    failedLoginForNoWebKey: {
        eng: `Can not get the web key`,
        cht: `無有效站台唯一識別資訊`,
    },
    failedLoginForNoToken: {
        eng: `Can not get the token`,
        cht: `無有效金鑰`,
    },
    failedLoginForNoRedir: {
        eng: `Can not get the url for redirection`,
        cht: `無有效轉址`,
    },
    failedLoginForCatch: {
        eng: `User account or password is incorrect`,
        cht: `使用者帳密錯誤無法登入`,
    },

    failedLogoutForNoWebKey: {
        eng: `Can not get the web key`,
        cht: `無有效站台唯一識別資訊`,
    },
    failedLogoutForCatch: {
        eng: `Can not logout`,
        cht: `使用者登出失敗`,
    },

    userStatus: {
        eng: `Status`,
        cht: `帳號狀態`,
    },

    isVerified: {
        eng: `Verified`,
        cht: `帳號是否驗證`,
    },
    isVerifiedY: {
        eng: `Verified`,
        cht: `帳號已驗證`,
    },
    isVerifiedN: {
        eng: `Not verified`,
        cht: `帳號未驗證`,
    },
    userTimeVerified: {
        eng: `Verified time`,
        cht: `帳號驗證狀態與時間`,
    },
    isVerifiedWaiting: {
        eng: `Waiting for verification`,
        cht: `等待驗證中`,
    },

    isExpired: {
        eng: `Expired`,
        cht: `帳號是否過期`,
    },
    isExpiredY: {
        eng: `Expired`,
        cht: `帳號已過期`,
    },
    isExpiredN: {
        eng: `Not expired`,
        cht: `帳號未過期`,
    },
    userTimeExpired: {
        eng: `Expired time`,
        cht: `帳號過期狀態與時間`,
    },
    isExpiredDeny: {
        eng: `Account login prohibited`,
        cht: `禁止帳號登入`,
    },
    isExpiredNever: {
        eng: `Never expires`,
        cht: `永不過期`,
    },

    isBlocked: {
        eng: `Blocked`,
        cht: `帳號是否被封鎖`,
    },
    isBlockedY: {
        eng: `Blocked`,
        cht: `帳號已封鎖`,
    },
    isBlockedN: {
        eng: `Not blocked`,
        cht: `帳號未封鎖`,
    },
    userTimeBlocked: {
        eng: `Blocked time`,
        cht: `帳號封鎖狀態與時間`,
    },
    isBlockedNormalStatus: {
        eng: `Normal status`,
        cht: `狀態正常`,
    },

    isAdmin: {
        eng: `Administrator`,
        cht: `是否為系統管理者`,
    },
    // isAdminY: {
    //     eng: `System Administrator`,
    //     cht: `系統管理者`,
    // },
    // isAdminN: {
    //     eng: `Non-System Administrator`,
    //     cht: `非系統管理者`,
    // },
    userRole: {
        eng: `Role`,
        cht: `角色`,
    },
    userRoleAdmin: {
        eng: `Administrator`,
        cht: `系統管理者`,
    },
    userRoleGeneral: {
        eng: `General`,
        cht: `一般使用者`,
    },

    isActive: {
        eng: 'Active',
        cht: '帳號是否有效',
    },
    isActiveY: {
        eng: 'Active',
        cht: '帳號有效',
    },
    isActiveMsgY: {
        eng: 'Enabling',
        cht: '啟用中',
    },
    isActiveN: {
        eng: 'Inactive',
        cht: '帳號無效',
    },
    isActiveMsgN: {
        eng: 'Deactivated',
        cht: '已停用',
    },

    // errInNames: {
    //     eng: `Name errors`,
    //     cht: `名稱出現錯誤待修復`,
    // },
    errInAccounts: {
        eng: `Account errors`,
        cht: `帳號出現錯誤待修復`,
    },
    // errInEmails: {
    //     eng: `Email errors`,
    //     cht: `Email出現錯誤待修復`,
    // },
    errItemsByRedir: {
        eng: `Redirect errors`,
        cht: `登入後轉址出現錯誤待修復`,
    },

    modeEdit: {
        eng: `Edit mode`,
        cht: `編輯模式`,
    },
    showTabCols: {
        eng: `Show columns`,
        cht: `顯示欄位`,
    },
    selectDate: {
        eng: `Select date`,
        cht: `請選擇日期`,
    },
    dtPickerYear: { //日期選擇器之年份後綴(WTimeminute funRenderYear), eng沿用元件預設樣式
        eng: `y`,
        cht: `年`,
    },
    dtPickerMonth: { //日期選擇器之月份後綴(WTimeminute funRenderMonth), eng沿用元件預設樣式
        eng: `m`,
        cht: `月`,
    },
    dtPickerWeekdays: { //日期選擇器之星期列文字(WTimeminute funRenderDayOfWeek), 逗號分隔由日至六
        eng: `Su,Mo,Tu,We,Th,Fr,Sa`,
        cht: `日,一,二,三,四,五,六`,
    },

    // userList: {
    //     eng: `User list`,
    //     cht: `使用者清單`,
    // },
    userName: {
        eng: `Name of user`,
        cht: `使用者名稱`,
    },
    // userNameEmpty: {
    //     eng: `Invalid name of user`,
    //     cht: `尚未給予有效使用者名稱`,
    // },
    // userNameDuplicate: {
    //     eng: `Duplicate name of user`,
    //     cht: `使用者名稱出現重複`,
    // },
    userAccountEmpty: {
        eng: `Invalid account of user`,
        cht: `尚未給予有效使用者帳號`,
    },
    userAccountDuplicate: {
        eng: `Duplicate account of user`,
        cht: `使用者帳號出現重複`,
    },
    userEmailEmpty: {
        eng: `Empty email of user`,
        cht: `尚未給予使用者Email`,
    },
    userEmailError: {
        eng: `Invalid email of user`,
        cht: `使用者Email格式錯誤`,
    },
    userEmailDuplicate: {
        eng: `Duplicate email of user`,
        cht: `使用者Email出現重複`,
    },
    userRedirEmpty: {
        eng: `Invalid redirect of user`,
        cht: `尚未給予有效登入後轉址`,
    },
    userPasswordEmpty: {
        eng: `Empty password of user`,
        cht: `尚未給予使用者密碼`,
    },
    // errInPasswords: {
    //     eng: `Password errors`,
    //     cht: `密碼出現錯誤待修復`,
    // },
    // userTimeEmpty: {
    //     eng: `Invalid time`,
    //     cht: `無`,
    // },
    userAddEmpty: {
        eng: `No user`,
        cht: `尚未新增使用者資料`,
    },
    userAdd: {
        eng: `Add user`,
        cht: `新增使用者`,
    },
    userAddNameNew: {
        eng: `New user`,
        cht: `新使用者`,
    },
    userAddIdNew: {
        eng: `Waiting generation`,
        cht: `待自動給予`,
    },
    userCopy: {
        eng: `Copy user`,
        cht: `複製使用者`,
    },
    userCopyNameNew: {
        eng: `copy`,
        cht: `複製`,
    },
    userDeleteCheckUsers: {
        eng: `Delete user(s)`,
        cht: `刪除勾選使用者`,
    },
    userResetPassword: {
        eng: `Reset password`,
        cht: `重設密碼`,
    },
    // userSaveUsersEmpty: {
    //     eng: `No user`,
    //     cht: `未有變更使用者資料`,
    // },
    userSaveUsersFail: {
        eng: `Failed to save users`,
        cht: `儲存使用者數據失敗`,
    },
    userSaveUsersSuccess: {
        eng: `Save users successfully`,
        cht: `儲存使用者數據成功`,
    },
    userEditNoUserId: {
        eng: `Can not find the id of user`,
        cht: `無法找到使用者Id`,
    },
    userEditNoUserData: {
        eng: `Can not find the data of user`,
        cht: `無法找到使用者數據`,
    },

    userPassword_keyInvalidPassword: {
        eng: 'Invalid password',
        cht: '密碼非有效字串',
    },
    userPassword_keyLimNumLenMinOrMax: {
        eng: 'The minimum password length is greater than the maximum length',
        cht: '設定密碼最小長度大於最大長度',
    },
    userPassword_keyLimHasSpace: {
        eng: 'Password must not contain whitespace characters',
        cht: '密碼不可包含空白字元',
    },
    userPassword_keyLimNonAsciiChar: {
        eng: 'Password may only contain ASCII printable characters (letters, digits, symbols)',
        cht: '密碼僅允許使用英文大小寫、數字及特殊符號',
    },
    userPassword_keyLimNumLenMin: {
        eng: 'Password length must be at least {minLength} characters',
        cht: '密碼長度須大於等於{minLength}個字元',
    },
    userPassword_keyLimNumLenMax: {
        eng: 'Password length must not exceed {maxLength} characters',
        cht: '密碼長度須小於等於{maxLength}個字元',
    },
    userPassword_keyLimRequireLetter: {
        eng: 'Password must contain at least one letter',
        cht: '密碼須包含至少一個英文字母',
    },
    userPassword_keyLimRequireUppercase: {
        eng: 'Password must contain at least one uppercase letter',
        cht: '密碼須包含至少一個大寫英文字母',
    },
    userPassword_keyLimRequireLowercase: {
        eng: 'Password must contain at least one lowercase letter',
        cht: '密碼須包含至少一個小寫英文字母',
    },
    userPassword_keyLimRequireDigit: {
        eng: 'Password must contain at least one digit',
        cht: '密碼須包含至少一個數字',
    },
    userPassword_keyLimRequireSpecial: {
        eng: 'Password must contain at least one special character',
        cht: '密碼須包含至少一個特殊符號',
    },
    userPassword_keyLimForbiddenChar: {
        eng: 'Password must not contain forbidden characters',
        cht: '密碼不可包含禁止字元',
    },
    userPassword_keyLimCommonPassword: {
        eng: 'This password is too common and not allowed',
        cht: '此密碼為常見弱密碼，不允許使用',
    },
    userPassword_keyLimConsecutiveCharsFromAccount: {
        eng: 'Password must not contain {consecutiveCharsMinMatch} or more consecutive characters from your account name',
        cht: '密碼不可包含與帳號相同之{consecutiveCharsMinMatch}個以上連續字元',
    },

    userChangePassword: {
        eng: 'Change Password',
        cht: '變更密碼',
    },
    userChangePasswordOldPassword: {
        eng: 'Old password',
        cht: '舊密碼',
    },
    userChangePasswordNewPassword: {
        eng: 'New password',
        cht: '新密碼',
    },
    userChangePasswordConfirmPassword: {
        eng: 'Confirm password',
        cht: '確認新密碼',
    },
    userChangePasswordForNoOldPassword: {
        eng: 'Please enter old password',
        cht: '尚未給予舊密碼',
    },
    userChangePasswordForNoNewPassword: {
        eng: 'Please enter new password',
        cht: '尚未給予新密碼',
    },
    // userChangePasswordForUnfmtNewPassword: {
    //     eng: 'Passwords must contain one character each of uppercase and lowercase English letters, numbers, and special symbols.',
    //     cht: '密碼須包含大寫、小寫英文、數字、特殊符號各1個字元',
    // },
    userChangePasswordForNoConfirmPassword: {
        eng: 'Please enter confirm password',
        cht: '尚未給予確認密碼',
    },
    userChangePasswordNotSame: {
        eng: 'New password and confirm password do not match',
        cht: '新密碼與確認密碼不一致',
    },
    userChangePasswordSuccess: {
        eng: 'Password change successful, please log in again.',
        cht: '密碼變更成功，請使用新密碼重新登入。',
    },
    userChangePasswordFail: {
        eng: 'Password change failed.',
        cht: '密碼變更失敗，請確認輸入密碼是否正確',
    },
    //舊密碼不正確. 後端 reject 具體 key 供 log 識別 + kpfun _tErr 翻譯; 但前端 changePassword
    //catch 統一顯示 userChangePasswordFail (anti-information-leakage, 不洩漏「舊密碼錯」vs「token 失效」).
    userChangePasswordIncorrectOld: {
        eng: 'The old password is incorrect.',
        cht: '舊密碼不正確。',
    },
    userChangePasswordForNetError: {
        eng: 'Password validation failed. Please try again later.',
        cht: '密碼檢測失敗，請稍後再試',
    },

    userRegistration: {
        eng: 'Register',
        cht: '申請帳號',
    },
    // userRegistrationAccount: {
    //     eng: 'Account',
    //     cht: '帳號',
    // },
    userRegistrationName: {
        eng: 'Name',
        cht: '姓名',
    },
    userRegistrationEmail: {
        eng: 'Email',
        cht: '電子郵件',
    },
    // userRegistrationPassword: {
    //     eng: 'Password',
    //     cht: '密碼',
    // },
    userRegistrationConfirmPassword: {
        eng: 'Confirm password',
        cht: '確認密碼',
    },
    userRegistrationSubmit: {
        eng: 'Submit',
        cht: '送出申請',
    },
    userRegistrationSuccess: {
        eng: 'Registration successful. Please check your email to verify your account.',
        cht: '帳號申請成功，請至信箱收取驗證信以啟用帳號。',
    },
    userRegistrationNotAllowed: {
        eng: 'User registration is not available.',
        cht: '目前不開放使用者自行申請帳號。',
    },
    userRegistrationFailed: { //申請帳號之寫入失敗 (ADR-080)
        eng: 'Registration failed. Please try again later.',
        cht: '帳號申請失敗，請稍後再試。',
    },
    userRegistrationAccountInvalid: {
        eng: 'Please enter a valid account.',
        cht: '請輸入有效的帳號。',
    },
    userRegistrationEmailFormatInvalid: {
        eng: 'Please enter a valid email address.',
        cht: '請輸入有效的電子郵件格式。',
    },
    userRegistrationNameInvalid: {
        eng: 'Please enter a valid name.',
        cht: '請輸入有效的姓名。',
    },
    userRegistrationAccountExists: {
        eng: 'This account already exists.',
        cht: '此帳號已存在。',
    },
    userRegistrationEmailExists: {
        eng: 'This email already exists.',
        cht: '此電子郵件已存在。',
    },
    userRegistrationBackToLogin: {
        eng: 'Back to login',
        cht: '返回登入',
    },
    userRegistrationNotVerified: {
        eng: 'Your account has not been verified. Please check your email and click the verification link.',
        cht: '您的帳號尚未完成 email 驗證，請至信箱點擊驗證連結。',
    },
    userRegistrationResendVerify: {
        eng: 'Resend verification email',
        cht: '重寄驗證信',
    },
    userRegistrationResendSuccess: {
        eng: 'Verification email has been resent. Please check your inbox.',
        cht: '驗證信已重新寄出，請至信箱收取。',
    },
    userRegistrationAlreadyVerified: {
        eng: 'This account has already been verified.',
        cht: '此帳號已完成驗證。',
    },
    userRegistrationResendSubmit: {
        eng: 'Send verification email',
        cht: '寄送驗證信',
    },
    userRegistrationResendInvalidEmail: {
        eng: 'The email address does not match the account. Please check and try again.',
        cht: '電子郵件與帳號不符，請確認後再試。',
    },
    userRegistrationResendFailed: {
        eng: 'Failed to send verification email. Please try again later.',
        cht: '驗證信寄送失敗，請稍後再試。',
    },
    userRegistrationResendThrottled: {
        eng: 'A verification email was just sent. Please wait a moment before trying again.',
        cht: '剛才已寄出驗證信，請稍候片刻再試。',
    },
    verifyEmailInvalidToken: {
        eng: 'Invalid or expired verification link.',
        cht: '驗證連結無效或已失效。',
    },
    verifyEmailAlreadyVerified: {
        eng: 'This account has already been verified.',
        cht: '此帳號已完成驗證。',
    },
    verifyEmailFailed: { //驗證之寫入失敗, 連結仍有效可再點一次 (ADR-080)
        eng: 'Email verification failed. Please click the verification link again later.',
        cht: '電子郵件驗證失敗，請稍後再點一次驗證連結。',
    },
    userRegistrationVerifySuccess: {
        eng: 'Email verified successfully. Please log in.',
        cht: '電子郵件驗證成功，請登入。',
    },

    loginAccountBlocked: {
        eng: 'Your account has been temporarily locked due to multiple failed login attempts. Please try again later.',
        cht: '您的帳號因多次登入失敗已被暫時鎖定，請稍後再試。',
    },
    loginAccountExpired: {
        eng: 'Your account has expired. Please contact the administrator.',
        cht: '您的帳號已過期，請聯繫系統管理者。',
    },
    loginUnknownError: {
        eng: 'An unexpected error occurred during login. Please try again later.',
        cht: '登入時發生未預期的錯誤，請稍後再試。',
    },
    //token 驗證失敗 (對外統一收斂, 防 information leakage; 對齊 ADR-006). 後端 reject key 名,
    //由前端依 lang $t/$tErr 顯示 (外部 API 則回 key 字串). tokenInvalid (查無 token) 與 tokenExpired 對外同義訊息.
    tokenExpired: {
        eng: 'Your session has expired. Please log in again.',
        cht: '登入逾時，請重新登入。',
    },
    //外部 API 查詢: token 無權限存取 (getSsoUserInfor 等; 對齊原則5 — 外部錯誤回 key)
    tokenNoPermission: {
        eng: 'Token does not have permission.',
        cht: '權杖無存取權限。',
    },
    //外部 API 查詢 (getSsoUserInfor / kpfun getUserInfor): 查詢欄位名不在白名單 id / account / email / name (R-QKEY-01; 外部錯誤回 key, 不回顯欄位名與查詢值)
    invalidUserQueryKey: {
        eng: 'Invalid query field. Please use id, account, email or name.',
        cht: '查詢欄位無效，請使用 id、account、email 或 name。',
    },
    // tokenInvalid: {
    //     eng: 'Your session has expired. Please log in again.',
    //     cht: '登入逾時，請重新登入。',
    // },
    //對外查詢 helper (src/getUserByToken / getUserByUserId / getUsersByToken) 之 reject key (ADR-068 K 契約; 詞彙沿用 w-web-perm helper).
    //供部署端查表映射為自家語系文字; helper 之 reject 值不得原樣回前端
    invalidUrl: {
        eng: 'Invalid url.',
        cht: '網址無效。',
    },
    invalidTokenSelf: {
        eng: 'Invalid self token.',
        cht: '自身權杖無效。',
    },
    invalidTokenTar: {
        eng: 'Invalid target token.',
        cht: '目標權杖無效。',
    },
    invalidUserIdTar: {
        eng: 'Invalid target user id.',
        cht: '目標使用者 Id 無效。',
    },
    noTokenKeyValueInUrl: {
        eng: 'Missing token={sysToken}, key=token or value={token} in url.',
        cht: '網址缺少 token={sysToken}、key=token 或 value={token}。',
    },
    noTokenKeyUserIdInUrl: {
        eng: 'Missing token={sysToken}, key=id or value={userId} in url.',
        cht: '網址缺少 token={sysToken}、key=id 或 value={userId}。',
    },
    noTokenInUrl: {
        eng: 'Missing token={sysToken} in url.',
        cht: '網址缺少 token={sysToken}。',
    },
    cannotGetUserByUrl: {
        eng: 'Cannot get user by url.',
        cht: '無法由網址取得使用者。',
    },
    cannotGetUsersByUrl: {
        eng: 'Cannot get users by url.',
        cht: '無法由網址取得使用者清單。',
    },
    cannotGetUserDataByUrl: {
        eng: 'Cannot get user data by url.',
        cht: '無法由網址取得使用者資料。',
    },
    cannotGetUsersDataByUrl: {
        eng: 'Cannot get users data by url.',
        cht: '無法由網址取得使用者清單資料。',
    },
    noUserDataByUrl: {
        eng: 'No user data by url.',
        cht: '該網址無使用者資料。',
    },
    noUsersDataByUrl: {
        eng: 'No users data by url.',
        cht: '該網址無使用者清單資料。',
    },
    noUserDataAfterConvert: {
        eng: 'No user data after conversion.',
        cht: '轉換後無使用者資料。',
    },
    //admin 批次更新 (users/tokens/ips) 之列格式不符: rows 非合法陣列 (kpfun 守門, 防 NoSQL operator injection guard),
    //或主鍵非字串 / 本批重複 / 超過儲存鍵長上限 (updateTabItems 驗證階段, ADR-081)
    invalidRows: {
        eng: 'Invalid data format.',
        cht: '資料格式錯誤。',
    },
    //輸入之欄位值含 HTML 標記而會被 XSS 清除改寫 (如 < 後接英文字母、白名單外之屬性), 儲存值將與輸入不同, 於寫入前拒絕 (清單儲存與自助註冊, ADR-081)
    htmlMarkupNotAllowed: {
        eng: 'The input contains HTML markup that is not allowed (such as "<" followed by a letter). Please remove it and try again.',
        cht: '輸入內容含有不允許的 HTML 標記（如「<」後接英文字母），請移除後再試一次。',
    },
    //admin 批次更新 users: account 欄位為空 (防直打 API 寫入空帳號)
    accountRequired: {
        eng: 'Account is required.',
        cht: '帳號為必填。',
    },
    //admin 批次更新 users: account 與本批其他列或既有使用者重複 (帳號須全域唯一; 防直打 API 寫入重複帳號)
    accountDuplicate: {
        eng: 'Account already exists.',
        cht: '帳號已存在。',
    },
    //統計數據取得失敗 (procStaInfor 之 getStaXxx worker reject 被 wsemi cache 吞掉回 undefined)
    getStaDataFailed: {
        eng: 'Failed to retrieve statistics data.',
        cht: '統計資料取得失敗。',
    },
    //統計核心(staLogsCore.genPlan)之 timeLength 入口檢測失敗之固定鍵 (排程第 301 項; 目前無遠端入口傳入 timeLength, procStaInfor 固定傳 7, 此鍵供內部呼叫之 reject 與日後入口使用)
    errTimeLengthInvalid: {
        eng: 'Invalid time length.',
        cht: '時間長度無效。',
    },
    // msgSendChangePasswordEmailSuccess: {
    //     eng: 'Verification email sent. Please check your inbox and click the link to change your password.',
    //     cht: '驗證信已發送，請至信箱收取並點擊連結以變更密碼。',
    // },
    // msgSendChangePasswordEmailFail: {
    //     eng: 'Send failed',
    //     cht: '發送失敗',
    // },

    token: {
        eng: 'Token',
        cht: '金鑰',
    },
    isApp: {
        eng: 'For app',
        cht: '是否為應用系統金鑰',
    },
    tokenTimeCreate: {
        eng: `Created time`,
        cht: '金鑰創建時間',
    },
    tokenTimeEnd: {
        eng: 'End time',
        cht: '金鑰到期時間',
    },
    tokenTimeUpdate: {
        eng: 'Updated time',
        cht: '金鑰更新時間',
    },
    // tokenTimeEmpty: {
    //     eng: `Invalid time`,
    //     cht: `無`,
    // },
    // tokenEditNoTokenId: {
    //     eng: `Can not find the id of token`,
    //     cht: `無法找到金鑰Id`,
    // },
    // tokenEditNoTokenData: {
    //     eng: `Can not find the data of token`,
    //     cht: `無法找到金鑰數據`,
    // },
    // tokenAddEmpty: {
    //     eng: `No token`,
    //     cht: `尚未新增金鑰資料`,
    // },
    tokenDeleteCheckTokens: {
        eng: `Delete checked token(s)`,
        cht: `刪除勾選金鑰`,
    },
    tokenSaveTokensFail: {
        eng: `Failed to save tokens`,
        cht: `儲存金鑰數據失敗`,
    },
    tokenSaveTokensSuccess: {
        eng: `Save tokens successfully`,
        cht: `儲存金鑰數據成功`,
    },
    //應用系統金鑰權限 (ADR-069): 欄名 / 基本權限說明 / 寫入之 perms 不合法(非陣列或含未登錄之權限字串)
    tokenPerms: {
        eng: 'App permissions',
        cht: '應用系統權限',
    },
    tokenPermsBase: {
        eng: 'Basic permission, always granted',
        cht: '基本權限，恆具備',
    },
    tokenPermsHigh: {
        eng: 'Equivalent to administrator',
        cht: '等同系統管理者權限',
    },
    tokenPermsInvalid: {
        eng: 'Invalid app token permissions.',
        cht: '應用系統金鑰權限設定無效。',
    },
    tokenSessionAddNotAllowed: { //金鑰清單存檔不得新增登入權杖(session 列; ADR-092)
        eng: 'Login tokens cannot be added. Nothing was saved.',
        cht: '不可新增登入權杖，本次未儲存任何變更',
    },
    //應用系統金鑰之用途與名稱欄、新增對話框 (ADR-095)
    tokenAppUsage: {
        eng: 'Usage',
        cht: '用途',
    },
    tokenAppUsageUser: {
        eng: 'User purpose',
        cht: '使用者用途',
    },
    tokenAppUsageSystem: {
        eng: 'System service',
        cht: '系統服務用途',
    },
    tokenAppUsageRetired: { //升級前即不可用(已逾期、無到期時間、到期時間格式錯)之舊應用系統金鑰列, 升級遷移標為已失效 (ADR-095 補記); 用途欄顯示
        eng: 'Invalid (legacy)', //用途欄寬 150px, 英文須短於約 19 字元以免截斷
        cht: '已失效（升級前）',
    },
    tokenPermsRetired: { //已失效之舊列, 列表中取代權限框
        eng: 'Not applicable',
        cht: '不適用',
    },
    tokenAppLegacyMigrateFailed: { //升級遷移失敗(僅供啟動 log, 不回前端)
        eng: 'Upgrade migration of legacy app tokens failed.',
        cht: '應用系統金鑰升級遷移失敗。',
    },
    tokenAppUsageUserDesc: {
        eng: 'Acts as one bound user with that user\'s permissions. It stops working when the user is disabled, blocked or expired.',
        cht: '代表所綁使用者本人，權限同該使用者；使用者停用、封鎖或帳號到期時即不可用。',
    },
    tokenAppUsageSystemDesc: {
        eng: 'Acts as an external application system with the permissions granted below. It is not bound to a user.',
        cht: '代表外部應用系統本身，權限依下方勾選；不綁定使用者。',
    },
    tokenAppName: {
        eng: 'Name',
        cht: '名稱',
    },
    tokenPermsBoundUser: { //使用者用途之權限即所綁使用者之權限, 列表中取代權限框
        eng: 'Same as the bound user',
        cht: '同所綁使用者',
    },
    tokenNoExpire: { //應用系統金鑰不給期限, 列表中取代時間選擇器
        eng: 'No expiry',
        cht: '不設期限',
    },
    tokenAddApp: {
        eng: 'Add app token',
        cht: '新增應用系統金鑰',
    },
    tokenAddAppSaveFirst: {
        eng: 'Please save your changes first, then add an app token.',
        cht: '請先儲存目前變更，再新增應用系統金鑰。',
    },
    tokenAppBoundUser: {
        eng: 'Bound user',
        cht: '綁定使用者',
    },
    tokenAppBoundUserEmpty: {
        eng: 'There is no active user to bind.',
        cht: '尚無可綁定之啟用使用者。',
    },
    tokenAppCreate: {
        eng: 'Create',
        cht: '建立',
    },
    tokenAppCreateSuccess: {
        eng: 'App token added successfully',
        cht: '新增應用系統金鑰成功',
    },
    //應用系統金鑰之用途與鑄造 (ADR-095): 清單存檔只改不增、不改身分; 新增走 createAppToken
    tokenAppAddNotAllowed: { //金鑰清單存檔不得新增應用系統金鑰, 須經「新增應用系統金鑰」
        eng: 'App tokens cannot be added by saving the list. Use "Add app token" instead. Nothing was saved.',
        cht: '不可經儲存清單新增應用系統金鑰，請改用「新增應用系統金鑰」，本次未儲存任何變更',
    },
    tokenSessionUpgradeNotAllowed: { //登入權杖不可升級為應用系統金鑰
        eng: 'A login token cannot be upgraded to an app token. Use "Add app token" instead. Nothing was saved.',
        cht: '登入權杖不可升級為應用系統金鑰，請改用「新增應用系統金鑰」，本次未儲存任何變更',
    },
    tokenAppLocked: { //應用系統金鑰之權杖字串、綁定使用者、用途、到期時間不可變更
        eng: 'The token string, bound user, usage and end time of an app token cannot be changed. Nothing was saved.',
        cht: '應用系統金鑰之金鑰、綁定使用者、用途與到期時間不可變更，本次未儲存任何變更',
    },
    tokenAppPermsNotForUser: { //使用者用途之權限即所綁使用者之權限, 不適用 perms
        eng: 'Permissions do not apply to a user-purpose app token; it has the permissions of the bound user.',
        cht: '使用者用途之應用系統金鑰不適用權限設定，其權限即所綁使用者之權限。',
    },
    tokenAppUsageInvalid: {
        eng: 'Invalid app token usage.',
        cht: '應用系統金鑰用途無效。',
    },
    tokenAppNameInvalid: {
        eng: 'Please enter a valid app token name (1 to 60 characters).',
        cht: '請輸入有效的應用系統金鑰名稱（1 至 60 字）。',
    },
    tokenAppUserInvalid: { //使用者用途之綁定使用者須存在且啟用
        eng: 'The bound user does not exist or is not active.',
        cht: '所綁使用者不存在或未啟用。',
    },
    tokenAppUserNotForSystem: { //系統服務用途不綁使用者
        eng: 'A system-service app token is not bound to a user.',
        cht: '系統服務用途之應用系統金鑰不綁定使用者。',
    },
    tokenAppCreateFailed: { //鑄造寫入失敗(原文僅記 log)
        eng: 'Failed to create the app token.',
        cht: '新增應用系統金鑰失敗。',
    },
    tokenAppNoRefresh: { //應用系統金鑰不給期限, 無續期可言
        eng: 'App tokens have no expiry and cannot be refreshed.',
        cht: '應用系統金鑰不設期限，無須也無法續期。',
    },
    tokenUserOnly: { //此操作僅限代表使用者本人之權杖(登入權杖、使用者用途金鑰)
        eng: 'This operation is only available to a login token or a user-purpose app token.',
        cht: '此操作僅限登入權杖或使用者用途之應用系統金鑰。',
    },
    //應用系統金鑰之各權限名稱, 鍵為 appPerm_<權限字串> (權限全集見 src/appPerms.mjs)
    appPerm_readUsers: {
        eng: 'Read users',
        cht: '讀使用者',
    },
    appPerm_writeUsers: {
        eng: 'Write users',
        cht: '寫使用者',
    },
    appPerm_readTokens: {
        eng: 'Read tokens',
        cht: '讀金鑰',
    },
    appPerm_writeTokens: {
        eng: 'Write tokens',
        cht: '寫金鑰',
    },
    appPerm_readIps: {
        eng: 'Read IPs',
        cht: '讀IP',
    },
    appPerm_writeIps: {
        eng: 'Write IPs',
        cht: '寫IP',
    },
    appPerm_readStats: {
        eng: 'Read statistics',
        cht: '讀統計',
    },

    ip: {
        eng: 'IP',
        cht: 'IP',
    },
    ipTimeBlocked: {
        eng: `Blocked time`,
        cht: `IP封鎖時間`,
    },
    ipDeleteCheckIps: {
        eng: `Delete checked IP(s)`,
        cht: `刪除勾選IP`,
    },
    // ipTimeEmpty: {
    //     eng: `Invalid time`,
    //     cht: `無`,
    // },
    // ipEditNoIpId: {
    //     eng: `Can not find the id of IP`,
    //     cht: `無法找到IP Id`,
    // },
    // ipEditNoIpData: {
    //     eng: `Can not find the data of IP`,
    //     cht: `無法找到IP數據`,
    // },
    // apAddEmpty: {
    //     eng: `No ip`,
    //     cht: `尚未新增IP資料`,
    // },
    ipSaveIpsFail: {
        eng: `Failed to save IPs`,
        cht: `儲存IP數據失敗`,
    },
    ipSaveIpsSuccess: {
        eng: `Save IPs successfully`,
        cht: `儲存IP數據成功`,
    },

    statisticsInformation: {
        eng: 'Statistics Information',
        cht: '統計資訊',
    },
    statisticsInformationDescription: {
        eng: 'Provides an overview of system usage and security metrics.',
        cht: '提供系統使用情況和安全指標的總覽。',
    },
    userGroupInfor: {
        eng: 'User Information',
        cht: '使用者資訊區',
    },
    totalUsers: {
        eng: 'Total Users',
        cht: '總使用者',
    },
    activeUsers: {
        eng: 'Active Users',
        cht: '活躍使用者',
    },
    blockedUsers: {
        eng: 'Blocked Users',
        cht: '已封鎖使用者',
    },
    expiredUsers: {
        eng: 'Expired Users',
        cht: '已過期使用者',
    },
    accessActivityMonitoring: {
        eng: 'Access Activity Monitoring',
        cht: '存取活動監測',
    },
    userLoginFrequency: {
        eng: 'User Login Frequency',
        cht: '使用者登入頻率',
    },
    last7Days: {
        eng: 'Last 7 days',
        cht: '最近7天',
    },
    tokenUsageFrequency: {
        eng: 'Token Usage Frequency',
        cht: '金鑰使用頻率',
    },
    ipConnectionFrequency: {
        eng: 'IP Connection Frequency',
        cht: 'IP 連線頻率',
    },
    controlStatus: {
        eng: 'Control Status',
        cht: '管控狀態',
    },
    tokenCharacteristic: {
        eng: 'Token Characteristic',
        cht: '金鑰狀態',
    },
    activeTokens: {
        eng: 'Active Tokens',
        cht: '有效金鑰數量',
    },
    createdLast24h: {
        eng: 'Created in last 24h',
        cht: '最近24小時內創建',
    },
    endingNext24h: {
        eng: 'Ending in next 24h',
        cht: '未來24小時內到期',
    },
    endedTokens: {
        eng: 'Ended Tokens',
        cht: '已到期金鑰數量',
    },
    ipCharacteristic: {
        eng: 'IP Characteristic',
        cht: 'IP狀態',
    },
    conn24h: {
        eng: 'Connections in last 24h',
        cht: '最近24小時內連線數量',
    },
    blockedIps: {
        eng: 'Blocked IPs',
        cht: '當前已封鎖IP數量',
    },
    selectItem1hr: {
        eng: '1 hour',
        cht: '1小時',
    },
    selectItem4hr: {
        eng: '4 hour',
        cht: '4小時',
    },
    selectItem8hr: {
        eng: '8 hour',
        cht: '8小時',
    },
    selectItem1day: {
        eng: '1 day',
        cht: '1日',
    },
    countAttempt: {
        eng: 'Attempt',
        cht: '嘗試登入',
    },
    countSuccess: {
        eng: 'Success',
        cht: '登入成功',
    },
    countError: {
        eng: 'Error',
        cht: '登入失敗',
    },
    count: {
        eng: 'Count',
        cht: '總次數',
    },

    showIndividually: {
        eng: 'Show individually',
        cht: '個別顯示',
    },
    numberOrder: {
        eng: 'No.',
        cht: '排序',
    },
    total: {
        eng: 'Total',
        cht: '總計',
    },
    last1Day: {
        eng: 'Last 1 day',
        cht: '最近1天',
    },
    last8Hour: {
        eng: 'Last 8 hour',
        cht: '最近8小時',
    },
    last4Hour: {
        eng: 'Last 4 hour',
        cht: '最近4小時',
    },
    last1Hour: {
        eng: 'Last 1 hour',
        cht: '最近1小時',
    },
    showMax5: {
        eng: 'Show max 5 rows',
        cht: '顯示前5筆',
    },
    showAll: {
        eng: 'Show all',
        cht: '顯示全部',
    },

    //email texts (信件標題與內容之內建預設; settings 之同名鍵可覆寫, 內容鍵支援 {placeholder} 置換)
    regVerifyEmTitle: {
        eng: `Please verify your email`,
        cht: `請驗證您的電子郵件`,
    },
    regVerifyEmContent: {
        eng: `Dear {name},<br><br>Thank you for registering at {sender}.<br><br>Please click the link below to verify your email and activate your account:<br><a href="{verifyUrl}">{verifyUrl}</a><br><br>If you did not register, please ignore this email.<br><br>This is an automated notification. Please do not reply.`,
        cht: `{name} 您好：<br><br>感謝您註冊「{sender}」。<br><br>請點擊以下連結以驗證您的電子郵件並啟用帳號：<br><a href="{verifyUrl}">{verifyUrl}</a><br><br>若您未曾進行此操作，請忽略此信。<br><br>此為系統自動通知信件，請勿直接回覆。`,
    },
    chpwEmTitle: {
        eng: `Password has been changed`,
        cht: `密碼已進行變更`,
    },
    chpwEmContent: {
        eng: `Dear User {name},<br><br>This is to inform you that the password for your {sender} account has been successfully changed.<br><br>If you did not perform this action or have any concerns regarding your account security, please contact the system administrator as soon as possible to ensure the safety of your account.<br><br>This is an automated system notification. Please do not reply to this email.`,
        cht: `使用者 {name} 您好：<br><br>您於「{sender}」的密碼已成功變更。<br><br>若您未曾進行此操作，或對帳號安全有任何疑慮，請您儘速聯絡系統管理單位，以確保帳號安全。<br><br>此為系統自動通知信件，請勿直接回覆。`,
    },
    resetPwEmTitle: {
        eng: `Your password has been reset`,
        cht: `您的密碼已被重設`,
    },
    resetPwEmContent: {
        eng: `Dear {name},<br><br>The administrator has reset the password for your {sender} account.<br><br>Account: {account}<br>New password: <strong>{newPassword}</strong><br><br>Please log in with this password and immediately set your own new password upon login.<br><br>If you did not expect this change, please contact the administrator.<br><br>This is an automated notification.`,
        cht: `使用者 {name} 您好：<br><br>系統管理者已重設您於「{sender}」的密碼。<br><br>帳號：{account}<br>新密碼：<strong>{newPassword}</strong><br><br>請以此密碼登入後，立即變更為您自己的新密碼。<br><br>若非您預期之操作，請聯繫系統管理者。<br><br>此為系統自動通知信件。`,
    },

    //adminResetUserPassword (前端 modifyItemPasswordById)
    adminResetPasswordConfirm: {
        eng: `Confirm to reset password for {account}?`,
        cht: `確定對 {account} 重設密碼？`,
    },
    adminResetPasswordSuccess: {
        eng: `Password reset and new password sent to {email}`,
        cht: `已重設並寄送新密碼至 {email}`,
    },
    adminResetPasswordCannotResetSelf: {
        eng: `Cannot reset your own password via this action`,
        cht: `不可對自己重設密碼`,
    },
    adminResetPasswordUserNotFound: {
        eng: `User not found`,
        cht: `查無使用者`,
    },
    adminResetPasswordFailed: {
        eng: `Failed to reset password`,
        cht: `重設密碼失敗`,
    },
    adminResetPasswordAlreadyTriggered: {
        eng: `A password reset was just triggered. Please wait a moment before trying again.`,
        cht: `剛才已觸發重設密碼，請稍候片刻再試。`,
    },

    //強制變更密碼 (使用者收信登入後 CheckYes 文字)
    userForceChangePwPrompt: {
        eng: `Your password has been reset by the administrator. Please change it to your own new password.`,
        cht: `您的密碼已由系統管理者重設，請按確認後變更為您自己的新密碼。`,
    },

    //後台新增/編輯使用者 - 自我鎖死保護
    cannotDemoteSelf: {
        eng: `Cannot demote yourself from admin`,
        cht: `不可解除自己的系統管理者權限`,
    },
    cannotDisableSelf: {
        eng: `Cannot disable yourself`,
        cht: `不可停用自己的帳號`,
    },
    cannotDeleteSelf: {
        eng: `Admin cannot delete yourself`,
        cht: `系統管理者不得刪除自己`,
    },

    //雙擊防護(後端)之第 2 次回應 (ADR-074)
    saveInProgress: { //同一操作者之同一清單儲存處理中再送出
        eng: `The previous save is still in progress. Please do not submit again.`,
        cht: `上一次儲存仍在處理中，請勿重複送出`,
    },
    saveNewRowExists: { //標為新增之列已存在(同一包資料重送)
        eng: `The newly added data has already been saved. Please reload the page before making changes.`,
        cht: `新增之資料已儲存過，請重新整理頁面後再操作`,
    },
    saveWriteFail: { //清單儲存之寫入階段失敗, 部分變更可能已寫入 (ADR-080)
        eng: `Not all changes were written, and some may have taken effect. Please reload the page and check before making changes.`,
        cht: `資料寫入未全部完成，部分變更可能已生效，請重新整理頁面確認後再操作`,
    },

    //多人同時編輯之寫入契約(原則 10): 拒收鍵 baselineMismatch / rowNotFound / baselineFormat 由 procCore.getSaveRejectKey 轉為下列語系鍵, 一律提示重新載入; 拒收時零寫入
    saveStale: { //載入後資料已被他人或系統更動(baselineMismatch)
        eng: `The data has been changed by another user or the system since you loaded this page. Nothing was saved. Please reload the page and make your changes again.`,
        cht: `資料自您載入後已被其他使用者或系統更動，本次未儲存任何變更，請重新載入頁面後再操作`,
    },
    saveRowNotFound: { //要修改或刪除之資料已不存在(rowNotFound)
        eng: `Some of the data no longer exists (it may have been deleted by another user). Nothing was saved. Please reload the page and make your changes again.`,
        cht: `部分資料已不存在（可能已被其他使用者刪除），本次未儲存任何變更，請重新載入頁面後再操作`,
    },
    saveBaselineFormat: { //前端送出之載入基準格式或版本不識(baselineFormat)
        eng: `The page data version is not recognized. Nothing was saved. Please reload the page and make your changes again.`,
        cht: `頁面資料版本無法辨識，本次未儲存任何變更，請重新載入頁面後再操作`,
    },

}


let init = (opt = {}) => {

    //rd, opt 之讀取函數(wsemi getOptReader: 只讀自有鍵、每鍵只取一次, 輸入參數之檢測機制 V4 / V11); 四鍵皆為非空物件, 未給或無效取 {}
    let rd = getOptReader('procLang', opt)

    //kpLangExtEmail, 信件文字 settings 鍵(chpwEm*/regVerifyEm*/resetPwEm*), 逐語系覆寫內建同名鍵
    let kpLangExtEmail = rd('kpLangExtEmail', {}, iseobj, 'a non-empty object', '{}')

    //kpLangExt
    let kpLangExt = rd('kpLangExt', {}, iseobj, 'a non-empty object', '{}')

    //webName
    let webName = rd('webName', {}, iseobj, 'a non-empty object', '{}')

    //webDescription
    let webDescription = rd('webDescription', {}, iseobj, 'a non-empty object', '{}')

    //kp
    let kp = {}

    //kpLang
    kp = {
        ...kp,
        ...kpLang,
    }

    //ext kpLangExtEmail, settings 信件文字鍵逐語系合併覆寫內建同名鍵; 先於 kpLangExt 套用, 故 kpLangExt 仍可全面覆寫(最終覆寫層, 供測試/CI)
    if (iseobj(kpLangExtEmail)) {
        each(kpLangExtEmail, (v, k) => {
            kp[k] = {
                ...get(kp, k, {}),
                ...v,
            }
        })
    }

    //ext kpLangExt
    if (iseobj(kpLangExt)) {
        // console.log('kpLangExt', kpLangExt)
        kp = {
            ...kp,
            ...kpLangExt,
        }
    }

    //webName
    if (iseobj(webName)) {
        // console.log('webName', webName)
        kp = {
            ...kp,
            webName: {
                ...webName,
            },
        }
    }

    //webDescription
    if (iseobj(webDescription)) {
        // console.log('webDescription', webDescription)
        kp = {
            ...kp,
            webDescription: {
                ...webDescription,
            },
        }
    }

    let langs = [
        'eng',
        'cht',
    ]

    let r = {}
    each(langs, (lang) => {

        //kpText
        let kpText = {}
        each(kp, (v, k) => {
            kpText[k] = v[lang]
        })
        // console.log('kpText', kpText)

        //save
        r[lang] = kpText

    })
    // console.log('r', r)

    return r
}


export default init
