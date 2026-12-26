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
static std::string gCacheDir;
static std::string gLastError;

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

static std::string fetchDisplayName() {
    if (!gPlatform || !gLocalUserId) return "";
    EOS_HUserInfo ui = EOS_Platform_GetUserInfoInterface(gPlatform);
    EOS_UserInfo* info = nullptr;
    EOS_UserInfo_CopyUserInfoOptions opt = {};
    opt.ApiVersion = EOS_USERINFO_COPYUSERINFO_API_LATEST;
    opt.LocalUserId = gLocalUserId;
    opt.TargetUserId = gLocalUserId;
    if (EOS_UserInfo_CopyUserInfo(ui, &opt, &info) == EOS_EResult::EOS_Success && info) {
        std::string name = info->DisplayName ? info->DisplayName : "";
        EOS_UserInfo_Release(info);
        return name;
    }
    return "";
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
    }
    env->DeleteLocalRef(cls);
    if (didAttach && gJvm) gJvm->DetachCurrentThread();
}

static void EOS_CALL onAuthLogin(const EOS_Auth_LoginCallbackInfo* data) {
    if (!data || !EOS_EResult_IsOperationComplete(data->ResultCode)) return;
    if (data->ResultCode == EOS_EResult::EOS_Success) {
        gLocalUserId = data->LocalUserId;
        char idBuf[EOS_EPICACCOUNTID_MAX_LENGTH + 1] = {};
        int32_t idLen = sizeof(idBuf);
        EOS_EpicAccountId_ToString(gLocalUserId, idBuf, &idLen);
        std::string dn = fetchDisplayName();
        LOGI("EOS login success: %s", dn.c_str());
        notifyJava(true, dn, std::string(idBuf), "");
    } else {
        const char* resStr = EOS_EResult_ToString(data->ResultCode);
        gLastError = resStr ? resStr : "EOS login failed";
        LOGE("EOS login failed: %s", gLastError.c_str());
        notifyJava(false, "", "", gLastError);
    }
}

extern "C" JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void*) {
    gJvm = vm;
    return JNI_VERSION_1_6;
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
        initOpt.ProductVersion = "5.3.0";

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

    if (gPlatform) return JNI_TRUE;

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
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeTick(JNIEnv*, jobject) {
    if (gPlatform) EOS_Platform_Tick(gPlatform);
}

extern "C" JNIEXPORT void JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeLoginWithAccountPortal(JNIEnv*, jobject) {
    if (!gPlatform) {
        notifyJava(false, "", "", gLastError.empty() ? "EOS Platform not created." : gLastError);
        return;
    }
    LOGI("Calling EOS_Auth_Login (AccountPortal)...");
    EOS_HAuth auth = EOS_Platform_GetAuthInterface(gPlatform);
    EOS_Auth_Credentials creds = {};
    creds.ApiVersion = EOS_AUTH_CREDENTIALS_API_LATEST;
    creds.Type = EOS_ELoginCredentialType::EOS_LCT_AccountPortal;

    EOS_Auth_LoginOptions loginOpt = {};
    loginOpt.ApiVersion = EOS_AUTH_LOGIN_API_LATEST;
    loginOpt.Credentials = &creds;
    loginOpt.ScopeFlags = EOS_EAuthScopeFlags::EOS_AS_BasicProfile | EOS_EAuthScopeFlags::EOS_AS_FriendsList | EOS_EAuthScopeFlags::EOS_AS_Presence;

    EOS_Auth_Login(auth, &loginOpt, nullptr, onAuthLogin);
}

extern "C" JNIEXPORT void JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeLogout(JNIEnv*, jobject) {
    if (!gPlatform || !gLocalUserId) return;
    EOS_HAuth auth = EOS_Platform_GetAuthInterface(gPlatform);
    EOS_Auth_LogoutOptions opt = {};
    opt.ApiVersion = EOS_AUTH_LOGOUT_API_LATEST;
    opt.LocalUserId = gLocalUserId;
    EOS_Auth_Logout(auth, &opt, nullptr, nullptr);
    gLocalUserId = nullptr;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeIsLoggedIn(JNIEnv*, jobject) {
    return (gPlatform && gLocalUserId) ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeGetDisplayName(JNIEnv* env, jobject) {
    return env->NewStringUTF(fetchDisplayName().c_str());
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
    if (gPluginObj) {
        env->DeleteGlobalRef(gPluginObj);
        gPluginObj = nullptr;
    }
    if (gSdkInitialized) {
        EOS_Shutdown();
        gSdkInitialized = false;
    }
}
