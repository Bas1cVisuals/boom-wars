# Native EOS Android SDK Bridge (Capacitor)

Links your local **`EOS-SDK-Android-61511980-Release-v1.20.1.3.zip`** into Boom Wars' Android APK **without** committing Epic's proprietary SDK binaries or client secrets to GitHub.

### Pre-Wired Public Identifiers
- **Product ID**: `94c6566a8d4b483a87f3b22c329b7d71`
- **Sandbox ID**: `fa8acbb45fca4582a5bda89db63a8ef6`
- **Deployment ID**: `66557efbecfc43298a0bf830bf0c00a1`

### Local Build Steps (requires Android Studio / SDK + NDK 25+ & CMake 3.22.1)

1. Generate the Capacitor Android project:
   ```powershell
   npm install --no-save @capacitor/core @capacitor/cli @capacitor/android
   npx cap add android
   ```
2. Extract Epic's `.aar` and C/C++ headers from your Downloads zip into gitignored `android/app/libs/` & `android/app/src/main/cpp/eos-include/`:
   ```powershell
   .\native-eos-android\scripts\extract_eos_sdk.ps1
   ```
3. Copy the Boom Wars icons, Java plugin, and C++ bridge into `android/app/`:
   ```powershell
   Copy-Item -Recurse -Force assets\android-res\* android\app\src\main\res\
   New-Item -ItemType Directory -Force android\app\src\main\java\com\bas1cvisuals\boomwars | Out-Null
   Copy-Item -Force native-eos-android\java\com\bas1cvisuals\boomwars\EosNativePlugin.java android\app\src\main\java\com\bas1cvisuals\boomwars\
   Copy-Item -Force native-eos-android\cpp\* android\app\src\main\cpp\
   ```
4. Register `EosNativePlugin` inside `MainActivity.java`:
   ```java
   registerPlugin(EosNativePlugin.class);
   ```
5. Append this single line to the bottom of `android/app/build.gradle`:
   ```gradle
   apply from: "../../native-eos-android/gradle/eos.gradle"
   ```
6. Build with your private **Client ID** and **Client Secret** (never commit them):
   ```powershell
   $env:EOS_CLIENT_ID = "your_client_id"
   $env:EOS_CLIENT_SECRET = "your_client_secret"
   npx cap sync android
   cd android
   .\gradlew assembleRelease
   ```

Boom Wars' [public/js/eos.js](../public/js/eos.js) automatically detects `window.Capacitor.Plugins.EosNative` and uses native Epic sign-in inside the APK, falling back to OAuth 2.0 + PKCE on Web/Windows.
