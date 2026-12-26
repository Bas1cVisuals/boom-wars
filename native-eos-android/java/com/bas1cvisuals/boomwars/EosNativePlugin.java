package com.bas1cvisuals.boomwars;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import androidx.browser.customtabs.CustomTabsIntent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Capacitor native bridge for Epic Online Services (EOS Android SDK v1.20.1.3).
 */
@CapacitorPlugin(name = "EosNative")
public class EosNativePlugin extends Plugin {
  private static final String PRODUCT_ID = "94c6566a8d4b483a87f3b22c329b7d71";
  private static final String SANDBOX_ID = "fa8acbb45fca4582a5bda89db63a8ef6";
  private static final String DEPLOYMENT_ID = "66557efbecfc43298a0bf830bf0c00a1";

  private static boolean nativeLoaded = false;
  private static String loadError = "";
  private static volatile boolean sInitialized = false;
  private static volatile boolean sLoggedIn = false;
  private static volatile boolean sLoginInProgress = false;
  private static volatile String sLastAccountId = "";
  private static volatile String sLastDisplayName = "";
  private static volatile String sLastError = "";

  static {
    try {
      System.loadLibrary("EOSSDK");
      System.loadLibrary("boomwars-eos");
      nativeLoaded = true;
    } catch (Throwable t) {
      nativeLoaded = false;
      loadError = t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName();
    }
  }

  private Handler tickHandler;
  private Runnable tickRunnable;
  private PluginCall pendingLoginCall;

  private static boolean isPlaceholder(String s) {
    if (s == null || s.trim().isEmpty()) return true;
    String u = s.trim().toUpperCase();
    return u.contains("YOUR_CLIENT") || u.contains("PASTE_REAL") || u.contains("UNCONFIGURED");
  }

  private void ensureInitialized() {
    if (!nativeLoaded) {
      sLastError = "Native EOS libraries failed to load: " + loadError;
      return;
    }
    if (sInitialized) {
      nativeSetPluginRef();
      return;
    }
    String clientId = BuildConfig.EOS_CLIENT_ID;
    String clientSecret = BuildConfig.EOS_CLIENT_SECRET;
    if (isPlaceholder(clientId) || isPlaceholder(clientSecret)) {
      sLastError = "Placeholder EOS_CLIENT_ID / EOS_CLIENT_SECRET detected in APK. Rebuild with your real Epic BoomWarsClient ID and Secret.";
      return;
    }
    try {
      Activity activity = getActivity();
      if (activity != null && com.epicgames.mobile.eossdk.EOSSDK.GetActivity() != activity) {
        com.epicgames.mobile.eossdk.EOSSDK.init(activity);
      }
      String cacheDir = getContext().getCacheDir().getAbsolutePath();
      if (nativeInit(cacheDir, PRODUCT_ID, SANDBOX_ID, DEPLOYMENT_ID, clientId.trim(), clientSecret.trim())) {
        sInitialized = true;
        sLastError = "";
        startTickLoop();
      } else {
        sLastError = nativeGetLastError();
        if (sLastError == null || sLastError.isEmpty()) {
          sLastError = "EOS_Initialize / Platform_Create failed.";
        }
      }
    } catch (Throwable t) {
      sInitialized = false;
      sLastError = t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName();
    }
  }

  @Override
  protected void handleOnPause() {
    stopTickLoop();
    if (sInitialized) {
      try { nativeOnAppPause(); } catch (Throwable ignored) {}
    }
    super.handleOnPause();
  }

  /** Called from native eos_bridge.cpp when Epic requires corrective action / device-code confirmation. */
  @SuppressWarnings("unused")
  public void onNativePinGrant(String userCode, String verifyUrl) {
    Runnable dispatch = () -> {
      String msg = (userCode != null && !userCode.isEmpty())
          ? ("Complete Epic verification in browser (Code: " + userCode + ").")
          : "Complete Epic verification in your browser to finish sign-in.";
      sLastError = msg;
      JSObject ev = new JSObject();
      ev.put("success", false);
      ev.put("pendingAction", true);
      ev.put("userCode", userCode != null ? userCode : "");
      ev.put("verifyUrl", verifyUrl != null ? verifyUrl : "");
      ev.put("error", msg);
      ev.put("native", true);
      notifyListeners("eosLoginResult", ev);

      if (verifyUrl != null && !verifyUrl.isEmpty()) {
        Activity activity = getActivity();
        if (activity != null) {
          try {
            Uri uri = Uri.parse(verifyUrl);
            CustomTabsIntent customTabsIntent = new CustomTabsIntent.Builder().build();
            customTabsIntent.launchUrl(activity, uri);
          } catch (Throwable t) {
            try {
              Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(verifyUrl));
              view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
              activity.startActivity(view);
            } catch (Throwable ignored) {}
          }
        }
      }
    };
    Activity activity = getActivity();
    if (activity != null) activity.runOnUiThread(dispatch);
    else new Handler(Looper.getMainLooper()).post(dispatch);
  }

  @Override
  public void load() {
    ensureInitialized();
  }

  @Override
  protected void handleOnResume() {
    super.handleOnResume();
    if (!nativeLoaded) return;
    // IMPORTANT: Never call EOSSDK.init(activity) on the SAME Activity — it calls cleanupActivity()
    // which resets mLoginState = NONE and prevents EOSSDK from completing the browser login redirect!
    Activity activity = getActivity();
    if (activity != null && com.epicgames.mobile.eossdk.EOSSDK.GetActivity() != activity) {
      try { com.epicgames.mobile.eossdk.EOSSDK.init(activity); } catch (Throwable ignored) {}
    }
    ensureInitialized();
    if (sInitialized) {
      nativeSetPluginRef();
      nativeOnAppResume();
      startTickLoop();
      if (nativeIsLoggedIn()) {
        sLoggedIn = true;
        sLoginInProgress = false;
        String id = nativeGetAccountId();
        String dn = nativeGetDisplayName();
        if (id != null && !id.isEmpty()) sLastAccountId = id;
        if (dn != null && !dn.isEmpty()) sLastDisplayName = dn;
        JSObject ev = buildLoginResultObject(true, sLastDisplayName, sLastAccountId, "");
        notifyListeners("eosLoginResult", ev);
      }
    }
  }

  private void startTickLoop() {
    if (tickHandler != null) return;
    tickHandler = new Handler(Looper.getMainLooper());
    tickRunnable = () -> {
      if (sInitialized) {
        nativeTick();
        tickHandler.postDelayed(tickRunnable, 50);
      } else {
        tickHandler = null;
      }
    };
    tickHandler.post(tickRunnable);
  }

  private void stopTickLoop() {
    if (tickHandler != null && tickRunnable != null) {
      tickHandler.removeCallbacks(tickRunnable);
    }
    tickHandler = null;
  }

  private static JSObject buildLoginResultObject(boolean success, String displayName, String accountId, String errorMsg) {
    JSObject res = new JSObject();
    res.put("success", success);
    res.put("accountId", accountId != null ? accountId : "");
    res.put("displayName", displayName != null && !displayName.isEmpty() ? displayName : "EPIC PLAYER");
    res.put("error", errorMsg != null ? errorMsg : "");
    res.put("native", true);
    return res;
  }

  /** Called from native eos_bridge.cpp when Epic Account Portal login or UserInfo completes. */
  @SuppressWarnings("unused")
  public void onNativeLoginResult(boolean success, String displayName, String accountId, String errorMsg) {
    Runnable dispatch = () -> {
      sLoginInProgress = false;
      if (success) {
        sLoggedIn = true;
        if (accountId != null && !accountId.isEmpty()) sLastAccountId = accountId;
        if (displayName != null && !displayName.isEmpty()) sLastDisplayName = displayName;
        sLastError = "";
      } else {
        sLastError = errorMsg != null && !errorMsg.isEmpty() ? errorMsg : "Epic login failed.";
      }

      JSObject payload = buildLoginResultObject(success, sLastDisplayName, sLastAccountId, sLastError);
      notifyListeners("eosLoginResult", payload);

      if (pendingLoginCall != null) {
        PluginCall call = pendingLoginCall;
        pendingLoginCall = null;
        if (success) call.resolve(payload);
        else call.reject(sLastError);
      }
    };
    Activity activity = getActivity();
    if (activity != null) activity.runOnUiThread(dispatch);
    else new Handler(Looper.getMainLooper()).post(dispatch);
  }

  @PluginMethod
  public void getStatus(PluginCall call) {
    ensureInitialized();
    if (sInitialized) {
      nativeSetPluginRef();
      nativeTick();
      boolean logged = nativeIsLoggedIn();
      sLoggedIn = logged;
      sLoginInProgress = nativeIsLoginInProgress();
      if (logged) {
        String id = nativeGetAccountId();
        String dn = nativeGetDisplayName();
        if (id != null && !id.isEmpty()) sLastAccountId = id;
        if (dn != null && !dn.isEmpty()) sLastDisplayName = dn;
      } else {
        String err = nativeGetLastError();
        if (err != null && !err.isEmpty()) sLastError = err;
      }
    }
    JSObject res = new JSObject();
    res.put("nativeLoaded", nativeLoaded);
    res.put("initialized", sInitialized);
    res.put("loggedIn", sLoggedIn);
    res.put("loginInProgress", sLoginInProgress);
    res.put("accountId", sLastAccountId);
    res.put("displayName", sLastDisplayName);
    res.put("error", sLastError);
    res.put("productId", PRODUCT_ID);
    res.put("sandboxId", SANDBOX_ID);
    res.put("deploymentId", DEPLOYMENT_ID);
    call.resolve(res);
  }

  @PluginMethod
  public void login(PluginCall call) {
    ensureInitialized();
    if (!nativeLoaded || !sInitialized) {
      call.reject(!sLastError.isEmpty() ? sLastError : "Native EOS SDK not initialized.");
      return;
    }
    if (nativeIsLoggedIn()) {
      sLoggedIn = true;
      sLastAccountId = nativeGetAccountId();
      sLastDisplayName = nativeGetDisplayName();
      call.resolve(buildLoginResultObject(true, sLastDisplayName, sLastAccountId, ""));
      return;
    }
    if (pendingLoginCall != null && nativeIsLoginInProgress()) {
      call.reject("Epic login already in progress — complete sign-in in the browser.");
      return;
    }
    sLoginInProgress = true;
    sLastError = "";
    pendingLoginCall = call;
    Activity activity = getActivity();
    if (activity != null) activity.runOnUiThread(this::nativeLoginWithAccountPortal);
    else nativeLoginWithAccountPortal();
  }

  @PluginMethod
  public void logout(PluginCall call) {
    if (sInitialized) nativeLogout();
    sLoggedIn = false;
    sLoginInProgress = false;
    sLastAccountId = "";
    sLastDisplayName = "";
    sLastError = "";
    pendingLoginCall = null;
    call.resolve();
  }

  @Override
  protected void handleOnDestroy() {
    stopTickLoop();
    // Only shut down EOS when the app is genuinely closing — NOT during Activity recreation while in Chrome Custom Tab!
    Activity activity = getActivity();
    if (sInitialized && activity != null && activity.isFinishing()) {
      nativeShutdown();
      sInitialized = false;
    }
    super.handleOnDestroy();
  }

  private native void nativeSetPluginRef();
  private native boolean nativeInit(String cacheDir, String productId, String sandboxId, String deploymentId, String clientId, String clientSecret);
  private native void nativeOnAppResume();
  private native void nativeOnAppPause();
  private native void nativeTick();
  private native void nativeLoginWithAccountPortal();
  private native void nativeLogout();
  private native boolean nativeIsLoggedIn();
  private native boolean nativeIsLoginInProgress();
  private native String nativeGetAccountId();
  private native String nativeGetDisplayName();
  private native String nativeGetLastError();
  private native void nativeShutdown();
}
