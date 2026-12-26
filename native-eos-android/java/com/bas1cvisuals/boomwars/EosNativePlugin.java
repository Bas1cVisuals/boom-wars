package com.bas1cvisuals.boomwars;

import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Capacitor native bridge for Epic Online Services (EOS Android SDK v1.20.1.3).
 *
 * Pre-wired with Boom Wars public EOS identifiers.
 * Client ID & Client Secret are supplied ONLY at local Gradle build time via
 * BuildConfig (EOS_CLIENT_ID / EOS_CLIENT_SECRET) — never committed to git.
 */
@CapacitorPlugin(name = "EosNative")
public class EosNativePlugin extends Plugin {
  private static final String PRODUCT_ID = "94c6566a8d4b483a87f3b22c329b7d71";
  private static final String SANDBOX_ID = "fa8acbb45fca4582a5bda89db63a8ef6";
  private static final String DEPLOYMENT_ID = "66557efbecfc43298a0bf830bf0c00a1";

  private static boolean nativeLoaded = false;
  static {
    try {
      System.loadLibrary("EOSSDK");
      System.loadLibrary("boomwars-eos");
      nativeLoaded = true;
    } catch (Throwable ignored) {
      nativeLoaded = false;
    }
  }

  private Handler tickHandler;
  private Runnable tickRunnable;
  private boolean initialized = false;
  private PluginCall pendingLoginCall;

  @Override
  public void load() {
    if (!nativeLoaded) return;
    try {
      com.epicgames.mobile.eossdk.EOSSDK.init(getActivity());
      String cacheDir = getContext().getCacheDir().getAbsolutePath();
      String clientId = BuildConfig.EOS_CLIENT_ID;
      String clientSecret = BuildConfig.EOS_CLIENT_SECRET;
      if (!clientId.isEmpty() && !clientSecret.isEmpty()) {
        if (nativeInit(cacheDir, PRODUCT_ID, SANDBOX_ID, DEPLOYMENT_ID, clientId, clientSecret)) {
          initialized = true;
          startTickLoop();
        }
      }
    } catch (Throwable ignored) {
      initialized = false;
    }
  }

  private void startTickLoop() {
    tickHandler = new Handler(Looper.getMainLooper());
    tickRunnable = () -> {
      if (initialized) {
        nativeTick();
        tickHandler.postDelayed(tickRunnable, 100);
      }
    };
    tickHandler.post(tickRunnable);
  }

  /** Called from native eos_bridge.cpp when Epic Account Portal login completes. */
  @SuppressWarnings("unused")
  public void onNativeLoginResult(boolean success, String displayName, String accountId, String errorMsg) {
    getActivity().runOnUiThread(() -> {
      if (pendingLoginCall == null) return;
      PluginCall call = pendingLoginCall;
      pendingLoginCall = null;
      if (success) {
        JSObject res = new JSObject();
        res.put("accountId", accountId != null ? accountId : "");
        res.put("displayName", displayName != null && !displayName.isEmpty() ? displayName : "EPIC PLAYER");
        res.put("native", true);
        call.resolve(res);
      } else {
        call.reject(errorMsg != null ? errorMsg : "Epic login failed.");
      }
    });
  }

  @PluginMethod
  public void getStatus(PluginCall call) {
    JSObject res = new JSObject();
    res.put("nativeLoaded", nativeLoaded);
    res.put("initialized", initialized);
    res.put("loggedIn", initialized && nativeIsLoggedIn());
    res.put("displayName", initialized ? nativeGetDisplayName() : "");
    res.put("productId", PRODUCT_ID);
    res.put("sandboxId", SANDBOX_ID);
    res.put("deploymentId", DEPLOYMENT_ID);
    call.resolve(res);
  }

  @PluginMethod
  public void login(PluginCall call) {
    if (!nativeLoaded || !initialized) {
      call.reject("Native EOS SDK not initialized. Build APK with eossdk-StaticSTDC-release.aar + EOS_CLIENT_ID / EOS_CLIENT_SECRET Gradle props.");
      return;
    }
    if (pendingLoginCall != null) {
      call.reject("Epic login already in progress.");
      return;
    }
    pendingLoginCall = call;
    nativeLoginWithAccountPortal();
  }

  @PluginMethod
  public void logout(PluginCall call) {
    if (initialized) nativeLogout();
    call.resolve();
  }

  @Override
  protected void handleOnDestroy() {
    if (tickHandler != null && tickRunnable != null) {
      tickHandler.removeCallbacks(tickRunnable);
    }
    if (initialized) {
      nativeShutdown();
      initialized = false;
    }
    super.handleOnDestroy();
  }

  private native boolean nativeInit(String cacheDir, String productId, String sandboxId, String deploymentId, String clientId, String clientSecret);
  private native void nativeTick();
  private native void nativeLoginWithAccountPortal();
  private native void nativeLogout();
  private native boolean nativeIsLoggedIn();
  private native String nativeGetDisplayName();
  private native void nativeShutdown();
}
