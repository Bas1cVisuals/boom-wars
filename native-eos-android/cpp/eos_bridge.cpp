// Native JNI bridge between EosNativePlugin.java and Epic Online Services Android SDK v1.20.1.3.
#include <jni.h>
#include <string>
#include <android/log.h>
#include <eos_init.h>
#include <eos_sdk.h>
#include <eos_auth.h>
#include <eos_userinfo.h>
#include <eos_logging.h>
#include "Android/eos_Android.h"

#define LOG_TAG "BoomWarsEOS"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

static JavaVM* gJvm = nullptr;
static jobject gPluginObj = nullptr;
static EOS_HPlatform gPlatform = nullptr;
static EOS_EpicAccountId gLocalUserId = nullptr;
static bool gSdkInitialized = false;
static bool gLoginInProgress = false;
static std::string gCacheDir;
static std::string gLastError;
static std::string gLastDisplayName;
static std::string gLastAccountId;

static void EOS_CALL onEosLog(const EOS_LogMessage* msg) {
    if (!msg || !msg->Message) return;
    if (msg->Level >= EOS_ELogLevel::EOS_LOG_Error) LOGE("[%s] %s", msg->Category ? msg->Category : "EOS", msg->Message);
    else LOGI("[%s] %s", msg->Category ? msg->Category : "EOS", msg->Message);
}

static JNIEnv* getEnv(bool* didAttach) {
    *didAttach = false;
    if (!gJvm) return nullptr;
    JNIEnv* env = nullptr;
    jint r = gJvm->GetEnv(reinterpret_cast<void**>(&env), JNI_VERSION_1_6);
    if (r == JNI_OK) return env;
    if (r == JNI_EDETACHED) {
        if (gJvm->AttachCurrentThread(&env, nullptr) == JNI_OK) {
            *didAttach = true;
            return env;
        }
    }
    return nullptr;
}

static std::string accountIdToString(EOS_EpicAccountId id) {
    if (!id) return "";
    char buf[EOS_EPICACCOUNTID_MAX_LENGTH + 1] = {};
    int32_t len = sizeof(buf);
    if (EOS_EpicAccountId_ToString(id, buf, &len) == EOS_EResult::EOS_Success) {
        return std::string(buf);
    }
    return "";
}

static EOS_EpicAccountId resolveLoggedInUser() {
    if (!gPlatform) return nullptr;
    EOS_HAuth auth = EOS_Platform_GetAuthInterface(gPlatform);
    if (!auth) return nullptr;
    if (gLocalUserId && EOS_Auth_GetLoginStatus(auth, gLocalUserId) == EOS_ELoginStatus::EOS_LS_LoggedIn) {
        return gLocalUserId;
    }
    int32_t count = EOS_Auth_GetLoggedInAccountsCount(auth);
    for (int32_t i = 0; i < count; i++) {
        EOS_EpicAccountId candidate = EOS_Auth_GetLoggedInAccountByIndex(auth, i);
        if (candidate && EOS_Auth_GetLoginStatus(auth, candidate) == EOS_ELoginStatus::EOS_LS_LoggedIn) {
            gLocalUserId = candidate;
            return gLocalUserId;
        }
    }
    return nullptr;
}

static std::string fetchDisplayName(EOS_EpicAccountId id) {
    if (!gPlatform || !id) return gLastDisplayName;
    EOS_HUserInfo ui = EOS_Platform_GetUserInfoInterface(gPlatform);
    if (!ui) return gLastDisplayName;
    EOS_UserInfo* info = nullptr;
    EOS_UserInfo_CopyUserInfoOptions opt = {};
    opt.ApiVersion = EOS_USERINFO_COPYUSERINFO_API_LATEST;
    opt.LocalUserId = id;
    opt.TargetUserId = id;
    if (EOS_UserInfo_CopyUserInfo(ui, &opt, &info) == EOS_EResult::EOS_Success && info) {
        std::string name = info->DisplayName ? info->DisplayName : "";
        EOS_UserInfo_Release(info);
        if (!name.empty()) gLastDisplayName = name;
        return gLastDisplayName;
    }
    return gLastDisplayName;
}

static void notifyJava(bool ok, const std::string& displayName, const std::string& accountId, const std::string& err) {
    bool didAttach = false;
    JNIEnv* env = getEnv(&didAttach);
    if (!env || !gPluginObj) return;
    jclass cls = env->GetObjectClass(gPluginObj);
    jmethodID mid = env->GetMethodID(cls, "onNativeLoginResult", "(ZLjava/lang/String;Ljava/lang/String;Ljava/lang/String;)V");
    if (mid) {
        jstring jName = env->NewStringUTF(displayName.c_str());
        jstring jId = env->NewStringUTF(accountId.c_str());
        jstring jErr = env->NewStringUTF(err.c_str());
        env->CallVoidMethod(gPluginObj, mid, ok ? JNI_TRUE : JNI_FALSE, jName, jId, jErr);
        env->DeleteLocalRef(jName);
        env->DeleteLocalRef(jId);
        env->DeleteLocalRef(jErr);
    } else {
        LOGE("Failed to find onNativeLoginResult on EosNativePlugin");
    }
    env->DeleteLocalRef(cls);
    if (didAttach && gJvm) gJvm->DetachCurrentThread();
}

static void EOS_CALL onQueryUserInfo(const EOS_UserInfo_QueryUserInfoCallbackInfo* data) {
    if (!data || !EOS_EResult_IsOperationComplete(data->ResultCode)) return;
    if (data->ResultCode == EOS_EResult::EOS_Success) {
        std::string dn = fetchDisplayName(data->LocalUserId);
        std::string idStr = accountIdToString(data->LocalUserId);
        if (!idStr.empty()) gLastAccountId = idStr;
        LOGI("EOS display name resolved: %s (%s)", dn.c_str(), idStr.c_str());
        if (!dn.empty()) notifyJava(true, dn, gLastAccountId, "");
    } else {
        LOGI("EOS_UserInfo_QueryUserInfo result: %s", EOS_EResult_ToString(data->ResultCode));
    }
}

static void queryLocalUserInfo(EOS_EpicAccountId id) {
    if (!gPlatform || !id) return;
    EOS_HUserInfo ui = EOS_Platform_GetUserInfoInterface(gPlatform);
    if (!ui) return;
    EOS_UserInfo_QueryUserInfoOptions opt = {};
    opt.ApiVersion = EOS_USERINFO_QUERYUSERINFO_API_LATEST;
    opt.LocalUserId = id;
    opt.TargetUserId = id;
    EOS_UserInfo_QueryUserInfo(ui, &opt, nullptr, onQueryUserInfo);
}

static void notifyPinGrant(const std::string& userCode, const std::string& verifyUrl) {
    bool didAttach = false;
    JNIEnv* env = getEnv(&didAttach);
    if (!env || !gPluginObj) return;
    jclass cls = env->GetObjectClass(gPluginObj);
    jmethodID mid = env->GetMethodID(cls, "onNativePinGrant", "(Ljava/lang/String;Ljava/lang/String;)V");
    if (mid) {
        jstring jCode = env->NewStringUTF(userCode.c_str());
        jstring jUrl = env->NewStringUTF(verifyUrl.c_str());
        env->CallVoidMethod(gPluginObj, mid, jCode, jUrl);
        env->DeleteLocalRef(jCode);
        env->DeleteLocalRef(jUrl);
    } else {
        LOGE("Failed to find onNativePinGrant on EosNativePlugin");
    }
    env->DeleteLocalRef(cls);
    if (didAttach && gJvm) gJvm->DetachCurrentThread();
}

static void EOS_CALL onAuthLogin(const EOS_Auth_LoginCallbackInfo* data) {
    if (!data) return;
    const char* resStr = EOS_EResult_ToString(data->ResultCode);
    LOGI("onAuthLogin callback: %s (complete=%d)", resStr ? resStr : "?", EOS_EResult_IsOperationComplete(data->ResultCode));

    if (data->ResultCode == EOS_EResult::EOS_Auth_PinGrantCode && data->PinGrantInfo) {
        std::string code = data->PinGrantInfo->UserCode ? data->PinGrantInfo->UserCode : "";
        std::string url = data->PinGrantInfo->VerificationURIComplete ? data->PinGrantInfo->VerificationURIComplete
                        : (data->PinGrantInfo->VerificationURI ? data->PinGrantInfo->VerificationURI : "");
        LOGI("PinGrantCode received (hasCode=%d, hasUrl=%d, expiresIn=%d)", !code.empty(), !url.empty(), data->PinGrantInfo->ExpiresIn);
        gLastError = code.empty()
            ? "Action required in browser to finish Epic sign-in."
            : ("Complete Epic verification in browser (Code: " + code + ").");
        notifyPinGrant(code, url);
        return;
    }

    if (!EOS_EResult_IsOperationComplete(data->ResultCode)) return;

    gLoginInProgress = false;
    if (data->ResultCode == EOS_EResult::EOS_Success) {
        gLocalUserId = data->LocalUserId;
        gLastAccountId = accountIdToString(gLocalUserId);
        gLastDisplayName = fetchDisplayName(gLocalUserId);
        gLastError.clear();
        LOGI("EOS login success: id=%s name=%s", gLastAccountId.c_str(), gLastDisplayName.c_str());
        notifyJava(true, gLastDisplayName, gLastAccountId, "");
        queryLocalUserInfo(gLocalUserId);
    } else {
        gLastError = resStr ? resStr : "EOS login failed";
        LOGE("EOS login failed: %s", gLastError.c_str());
        notifyJava(false, "", "", gLastError);
    }
}

extern "C" JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void*) {
    gJvm = vm;
    return JNI_VERSION_1_6;
}

extern "C" JNIEXPORT void JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeSetPluginRef(JNIEnv* env, jobject thiz) {
    if (gPluginObj) env->DeleteGlobalRef(gPluginObj);
    gPluginObj = env->NewGlobalRef(thiz);
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeInit(
    JNIEnv* env, jobject thiz, jstring jCacheDir,
    jstring jProductId, jstring jSandboxId, jstring jDeploymentId,
    jstring jClientId, jstring jClientSecret) {
    if (gPluginObj) env->DeleteGlobalRef(gPluginObj);
    gPluginObj = env->NewGlobalRef(thiz);
    gLastError.clear();

    const char* cacheDir = env->GetStringUTFChars(jCacheDir, nullptr);
    gCacheDir = cacheDir ? cacheDir : "";
    env->ReleaseStringUTFChars(jCacheDir, cacheDir);

    if (!gSdkInitialized) {
        EOS_InitializeOptions initOpt = {};
        initOpt.ApiVersion = EOS_INITIALIZE_API_LATEST;
        initOpt.ProductName = "BoomWars";
        initOpt.ProductVersion = "5.9.1";

        // REQUIRED on Android so EOS finds internal/external writable directories
        static EOS_Android_InitializeOptions androidInitOpt = {};
        androidInitOpt.ApiVersion = EOS_ANDROID_INITIALIZEOPTIONS_API_LATEST;
        androidInitOpt.Reserved = nullptr;
        androidInitOpt.OptionalInternalDirectory = gCacheDir.c_str();
        androidInitOpt.OptionalExternalDirectory = gCacheDir.c_str();
        initOpt.SystemInitializeOptions = &androidInitOpt;

        EOS_EResult initRes = EOS_Initialize(&initOpt);
        if (initRes == EOS_EResult::EOS_Success || initRes == EOS_EResult::EOS_AlreadyConfigured) {
            gSdkInitialized = true;
            EOS_Logging_SetCallback(onEosLog);
            EOS_Logging_SetLogLevel(EOS_ELogCategory::EOS_LC_ALL_CATEGORIES, EOS_ELogLevel::EOS_LOG_Info);
            LOGI("EOS_Initialize OK");
        } else {
            const char* errStr = EOS_EResult_ToString(initRes);
            gLastError = std::string("EOS_Initialize failed: ") + (errStr ? errStr : "unknown");
            LOGE("%s", gLastError.c_str());
            return JNI_FALSE;
        }
    }

    if (gPlatform) {
        EOS_Platform_SetApplicationStatus(gPlatform, EOS_EApplicationStatus::EOS_AS_Foreground);
        EOS_Platform_SetNetworkStatus(gPlatform, EOS_ENetworkStatus::EOS_NS_Online);
        return JNI_TRUE;
    }

    const char* productId = env->GetStringUTFChars(jProductId, nullptr);
    const char* sandboxId = env->GetStringUTFChars(jSandboxId, nullptr);
    const char* deploymentId = env->GetStringUTFChars(jDeploymentId, nullptr);
    const char* clientId = env->GetStringUTFChars(jClientId, nullptr);
    const char* clientSecret = env->GetStringUTFChars(jClientSecret, nullptr);

    double taskTimeout = 15.0;
    EOS_Platform_Options pOpt = {};
    pOpt.ApiVersion = EOS_PLATFORM_OPTIONS_API_LATEST;
    pOpt.ProductId = productId;
    pOpt.SandboxId = sandboxId;
    pOpt.DeploymentId = deploymentId;
    pOpt.ClientCredentials.ClientId = clientId;
    pOpt.ClientCredentials.ClientSecret = clientSecret;
    pOpt.CacheDirectory = gCacheDir.c_str();
    pOpt.bIsServer = EOS_FALSE;
    pOpt.TaskNetworkTimeoutSeconds = &taskTimeout;

    gPlatform = EOS_Platform_Create(&pOpt);

    env->ReleaseStringUTFChars(jProductId, productId);
    env->ReleaseStringUTFChars(jSandboxId, sandboxId);
    env->ReleaseStringUTFChars(jDeploymentId, deploymentId);
    env->ReleaseStringUTFChars(jClientId, clientId);
    env->ReleaseStringUTFChars(jClientSecret, clientSecret);

    if (!gPlatform) {
        gLastError = "EOS_Platform_Create returned null — check Client ID, Secret, and IDs.";
        LOGE("%s", gLastError.c_str());
        return JNI_FALSE;
    }

    EOS_Platform_SetApplicationStatus(gPlatform, EOS_EApplicationStatus::EOS_AS_Foreground);
    EOS_Platform_SetNetworkStatus(gPlatform, EOS_ENetworkStatus::EOS_NS_Online);
    LOGI("EOS_Platform_Create OK (Foreground + Online)");
    return JNI_TRUE;
}

extern "C" JNIEXPORT void JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeOnAppResume(JNIEnv*, jobject) {
    if (!gPlatform) return;
    // Per EOS docs, SetApplicationStatus(Foreground) must run before Tick when returning to app.
    EOS_Platform_SetApplicationStatus(gPlatform, EOS_EApplicationStatus::EOS_AS_Foreground);
    EOS_Platform_SetNetworkStatus(gPlatform, EOS_ENetworkStatus::EOS_NS_Online);
    EOS_Platform_Tick(gPlatform);
}

extern "C" JNIEXPORT void JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeOnAppPause(JNIEnv*, jobject) {
    if (!gPlatform) return;
    EOS_Platform_SetApplicationStatus(gPlatform, EOS_EApplicationStatus::EOS_AS_BackgroundConstrained);
}

extern "C" JNIEXPORT void JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeTick(JNIEnv*, jobject) {
    if (gPlatform) EOS_Platform_Tick(gPlatform);
}

extern "C" JNIEXPORT void JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeLoginWithAccountPortal(JNIEnv*, jobject) {
    if (!gPlatform) {
        notifyJava(false, "", "", gLastError.empty() ? "EOS Platform not created." : gLastError);
        return;
    }
    EOS_EpicAccountId existing = resolveLoggedInUser();
    if (existing) {
        gLastAccountId = accountIdToString(existing);
        gLastDisplayName = fetchDisplayName(existing);
        gLoginInProgress = false;
        LOGI("Already logged in: %s", gLastAccountId.c_str());
        notifyJava(true, gLastDisplayName, gLastAccountId, "");
        queryLocalUserInfo(existing);
        return;
    }
    gLoginInProgress = true;
    gLastError.clear();
    LOGI("Calling EOS_Auth_Login (AccountPortal)...");
    EOS_HAuth auth = EOS_Platform_GetAuthInterface(gPlatform);
    EOS_Auth_Credentials creds = {};
    creds.ApiVersion = EOS_AUTH_CREDENTIALS_API_LATEST;
    creds.Type = EOS_ELoginCredentialType::EOS_LCT_AccountPortal;

    EOS_Auth_LoginOptions loginOpt = {};
    loginOpt.ApiVersion = EOS_AUTH_LOGIN_API_LATEST;
    loginOpt.Credentials = &creds;
    // BasicProfile is enabled by default on Epic Account Services apps (avoids EOS_Auth_ScopeNotFound
    // when Friends List / Presence permissions haven't been enabled in Epic Developer Portal).
    loginOpt.ScopeFlags = EOS_EAuthScopeFlags::EOS_AS_BasicProfile;

    EOS_Auth_Login(auth, &loginOpt, nullptr, onAuthLogin);
}

extern "C" JNIEXPORT void JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeLogout(JNIEnv*, jobject) {
    gLoginInProgress = false;
    EOS_EpicAccountId id = resolveLoggedInUser();
    if (gPlatform && id) {
        EOS_HAuth auth = EOS_Platform_GetAuthInterface(gPlatform);
        EOS_Auth_LogoutOptions opt = {};
        opt.ApiVersion = EOS_AUTH_LOGOUT_API_LATEST;
        opt.LocalUserId = id;
        EOS_Auth_Logout(auth, &opt, nullptr, nullptr);
    }
    gLocalUserId = nullptr;
    gLastAccountId.clear();
    gLastDisplayName.clear();
    gLastError.clear();
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeIsLoggedIn(JNIEnv*, jobject) {
    EOS_EpicAccountId id = resolveLoggedInUser();
    if (id) {
        if (gLastAccountId.empty()) gLastAccountId = accountIdToString(id);
        return JNI_TRUE;
    }
    return JNI_FALSE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeIsLoginInProgress(JNIEnv*, jobject) {
    return gLoginInProgress ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeGetAccountId(JNIEnv* env, jobject) {
    EOS_EpicAccountId id = resolveLoggedInUser();
    if (id) gLastAccountId = accountIdToString(id);
    return env->NewStringUTF(gLastAccountId.c_str());
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeGetDisplayName(JNIEnv* env, jobject) {
    EOS_EpicAccountId id = resolveLoggedInUser();
    return env->NewStringUTF(fetchDisplayName(id).c_str());
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeGetLastError(JNIEnv* env, jobject) {
    return env->NewStringUTF(gLastError.c_str());
}

extern "C" JNIEXPORT void JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeShutdown(JNIEnv* env, jobject) {
    if (gPlatform) {
        EOS_Platform_Release(gPlatform);
        gPlatform = nullptr;
    }
    gLocalUserId = nullptr;
    gLoginInProgress = false;
    gLastAccountId.clear();
    gLastDisplayName.clear();
    if (gPluginObj) {
        env->DeleteGlobalRef(gPluginObj);
        gPluginObj = nullptr;
    }
    if (gSdkInitialized) {
        EOS_Shutdown();
        gSdkInitialized = false;
    }
}
