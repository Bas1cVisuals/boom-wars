// Native JNI bridge between EosNativePlugin.java and Epic Online Services Android SDK v1.20.1.3.
#include <jni.h>
#include <string>
#include <eos_init.h>
#include <eos_sdk.h>
#include <eos_auth.h>
#include <eos_userinfo.h>
#include <eos_logging.h>
#include "Android/eos_Android.h"

static JavaVM* gJvm = nullptr;
static jobject gPluginObj = nullptr;
static EOS_HPlatform gPlatform = nullptr;
static EOS_EpicAccountId gLocalUserId = nullptr;
static bool gSdkInitialized = false;

static JNIEnv* getEnv() {
    JNIEnv* env = nullptr;
    if (gJvm && gJvm->GetEnv(reinterpret_cast<void**>(&env), JNI_VERSION_1_6) == JNI_OK) return env;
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
    JNIEnv* env = getEnv();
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
}

static void EOS_CALL onAuthLogin(const EOS_Auth_LoginCallbackInfo* data) {
    if (!EOS_EResult_IsOperationComplete(data->ResultCode)) return;
    if (data->ResultCode == EOS_EResult::EOS_Success) {
        gLocalUserId = data->LocalUserId;
        char idBuf[EOS_EPICACCOUNTID_MAX_LENGTH + 1] = {};
        int32_t idLen = sizeof(idBuf);
        EOS_EpicAccountId_ToString(gLocalUserId, idBuf, &idLen);
        notifyJava(true, fetchDisplayName(), std::string(idBuf), "");
    } else {
        notifyJava(false, "", "", EOS_EResult_ToString(data->ResultCode));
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

    if (!gSdkInitialized) {
        EOS_InitializeOptions initOpt = {};
        initOpt.ApiVersion = EOS_INITIALIZE_API_LATEST;
        initOpt.ProductName = "BoomWars";
        initOpt.ProductVersion = "5.3.0";
        if (EOS_Initialize(&initOpt) != EOS_EResult::EOS_Success) return JNI_FALSE;
        gSdkInitialized = true;
    }

    const char* cacheDir = env->GetStringUTFChars(jCacheDir, nullptr);
    const char* productId = env->GetStringUTFChars(jProductId, nullptr);
    const char* sandboxId = env->GetStringUTFChars(jSandboxId, nullptr);
    const char* deploymentId = env->GetStringUTFChars(jDeploymentId, nullptr);
    const char* clientId = env->GetStringUTFChars(jClientId, nullptr);
    const char* clientSecret = env->GetStringUTFChars(jClientSecret, nullptr);

    EOS_Platform_Options pOpt = {};
    pOpt.ApiVersion = EOS_PLATFORM_OPTIONS_API_LATEST;
    pOpt.ProductId = productId;
    pOpt.SandboxId = sandboxId;
    pOpt.DeploymentId = deploymentId;
    pOpt.ClientCredentials.ClientId = clientId;
    pOpt.ClientCredentials.ClientSecret = clientSecret;
    pOpt.CacheDirectory = cacheDir;
    pOpt.bIsServer = EOS_FALSE;

    gPlatform = EOS_Platform_Create(&pOpt);

    env->ReleaseStringUTFChars(jCacheDir, cacheDir);
    env->ReleaseStringUTFChars(jProductId, productId);
    env->ReleaseStringUTFChars(jSandboxId, sandboxId);
    env->ReleaseStringUTFChars(jDeploymentId, deploymentId);
    env->ReleaseStringUTFChars(jClientId, clientId);
    env->ReleaseStringUTFChars(jClientSecret, clientSecret);
    return gPlatform ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT void JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeTick(JNIEnv*, jobject) {
    if (gPlatform) EOS_Platform_Tick(gPlatform);
}

extern "C" JNIEXPORT void JNICALL
Java_com_bas1cvisuals_boomwars_EosNativePlugin_nativeLoginWithAccountPortal(JNIEnv*, jobject) {
    if (!gPlatform) {
        notifyJava(false, "", "", "EOS Platform not created.");
        return;
    }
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
