#!/usr/bin/env bash
# Builds and signs the Android APK (ADR 0014, docs/ANDROID.md).
#
#   scripts/build-android.sh <output.apk>
#
# Needs the Android SDK (ANDROID_HOME), the NDK (NDK_HOME), Java 17 and the
# Rust Android targets, as on GitHub's ubuntu runners.
#
# Signing key, from the environment:
#   ANDROID_SIGNING_KEY   PKCS#8 private key, base64 (tools/android/assinatura.html)
#   ANDROID_SIGNING_CERT  X.509 certificate, DER, base64
# Without them, ANDROID_THROWAWAY_KEY=1 signs with a new key made here: the APK
# installs for a test, but can never be updated by a real release.
set -euo pipefail

out="${1:?usage: scripts/build-android.sh <output.apk>}"
out="$(realpath -m "$out")"
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

: "${ANDROID_HOME:?ANDROID_HOME is not set}"
: "${NDK_HOME:?NDK_HOME is not set}"

# The Android project is generated on each build; it is not kept in the repository.
rm -rf src-tauri/gen/android
pnpm tauri android init --ci --skip-targets-install
pnpm tauri icon docs/store/logo/imunixx-icone-app-1024.png
# Our MainActivity keeps the app out from under the status bar (see the file).
activity="src-tauri/gen/android/app/src/main/java/app/imunixx/android/MainActivity.kt"
test -f "$activity" || { echo "::error::tauri android init did not create $activity." >&2; exit 1; }
cp src-tauri/android/MainActivity.kt "$activity"
# Google sign-in for sync (Google Identity Services, docs/adr/0016-sincronizacao.md).
cp src-tauri/android/GoogleAuthPlugin.kt "$(dirname "$activity")/GoogleAuthPlugin.kt"
# The person's files on the phone: picker, gallery, sharing (docs/ANDROID.md).
cp src-tauri/android/MediaPlugin.kt "$(dirname "$activity")/MediaPlugin.kt"
# The phone's vault for AI keys: Android Keystore (docs/ANDROID.md).
cp src-tauri/android/VaultPlugin.kt "$(dirname "$activity")/VaultPlugin.kt"
# Updates inside the app (docs/ANDROID.md): the APK is downloaded to the cache and
# handed to Android's installer through the template's FileProvider.
manifest="src-tauri/gen/android/app/src/main/AndroidManifest.xml"
grep -q 'androidx.core.content.FileProvider' "$manifest" && grep -q '<cache-path' src-tauri/gen/android/app/src/main/res/xml/file_paths.xml || {
  echo "::error::The generated Android project has no FileProvider for the cache; in-app updates need it." >&2; exit 1; }
grep -q 'REQUEST_INSTALL_PACKAGES' "$manifest" ||
  sed -i 's#<application#<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n    <application#' "$manifest"
grep -q 'REQUEST_INSTALL_PACKAGES' "$manifest" || { echo "::error::Could not add REQUEST_INSTALL_PACKAGES to $manifest." >&2; exit 1; }
# Files between devices only on Wi-Fi (MediaPlugin.network, 0.16).
grep -q 'ACCESS_NETWORK_STATE' "$manifest" ||
  sed -i 's#<application#<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />\n    <application#' "$manifest"
grep -q 'ACCESS_NETWORK_STATE' "$manifest" || { echo "::error::Could not add ACCESS_NETWORK_STATE to $manifest." >&2; exit 1; }
gradle_app="src-tauri/gen/android/app/build.gradle.kts"
test -f "$gradle_app" || { echo "::error::tauri android init did not create $gradle_app." >&2; exit 1; }
printf '\ndependencies {\n    implementation("com.google.android.gms:play-services-auth:21.3.0")\n}\n' >> "$gradle_app"
# The core finds the plugins by name, so the release shrinker must keep them.
printf '\n-keep class app.imunixx.android.GoogleAuthPlugin { *; }\n-keep class app.imunixx.android.AuthorizeArgs { *; }\n' >> src-tauri/gen/android/app/proguard-rules.pro
printf -- '-keep class app.imunixx.android.MediaPlugin { *; }\n-keep class app.imunixx.android.PickArgs { *; }\n-keep class app.imunixx.android.UriArgs { *; }\n-keep class app.imunixx.android.ShareArgs { *; }\n-keep class app.imunixx.android.SaveImageArgs { *; }\n-keep class app.imunixx.android.InstallArgs { *; }\n' >> src-tauri/gen/android/app/proguard-rules.pro

CREATORDOC_DEV_FEATURES=0 pnpm tauri android build --apk --ci --target aarch64 armv7 x86_64

unsigned="$(find src-tauri/gen/android/app/build/outputs/apk -name '*universal*release*.apk' | head -n 1)"
if [ -z "$unsigned" ]; then
  echo "::error::No universal release APK was produced." >&2
  find src-tauri/gen/android/app/build/outputs -name '*.apk' >&2 || true
  exit 1
fi
echo "Unsigned APK: $unsigned"

build_tools="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -n 1)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

if [ -n "${ANDROID_SIGNING_KEY:-}" ] && [ -n "${ANDROID_SIGNING_CERT:-}" ]; then
  # Pasting often adds line breaks or spaces; both values are one base64 line.
  printf '%s' "$ANDROID_SIGNING_KEY" | tr -d '[:space:]' | base64 -d > "$work/key.pk8"
  printf '%s' "$ANDROID_SIGNING_CERT" | tr -d '[:space:]' | base64 -d > "$work/cert.der"
  if ! openssl pkey -inform DER -in "$work/key.pk8" -noout 2>/dev/null; then
    echo "::error::ANDROID_SIGNING_KEY is not the private key from tools/android/assinatura.html. Paste the first field again." >&2
    exit 1
  fi
  if ! openssl x509 -inform DER -in "$work/cert.der" -noout 2>/dev/null; then
    echo "::error::ANDROID_SIGNING_CERT is not the certificate from tools/android/assinatura.html. Paste the second field again." >&2
    exit 1
  fi
  key_pub="$(openssl pkey -inform DER -in "$work/key.pk8" -pubout -outform DER | sha256sum)"
  cert_pub="$(openssl x509 -inform DER -in "$work/cert.der" -pubkey -noout | openssl pkey -pubin -outform DER | sha256sum)"
  if [ "$key_pub" != "$cert_pub" ]; then
    echo "::error::ANDROID_SIGNING_KEY and ANDROID_SIGNING_CERT come from different generations. Paste both from the same backup file." >&2
    exit 1
  fi
  echo "Signing with the release key."
elif [ "${ANDROID_THROWAWAY_KEY:-}" = 1 ]; then
  echo "::warning::No Android signing secrets: this APK is signed with a throwaway key, for testing only (docs/ANDROID.md)."
  openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=IMUNIXX teste" \
    -keyout "$work/key.pem" -outform DER -out "$work/cert.der" 2>/dev/null
  openssl pkcs8 -topk8 -nocrypt -in "$work/key.pem" -outform DER -out "$work/key.pk8"
else
  echo "::error::ANDROID_SIGNING_KEY and ANDROID_SIGNING_CERT are not set (docs/ANDROID.md)." >&2
  exit 1
fi

"$build_tools/zipalign" -f -p 4 "$unsigned" "$work/aligned.apk"
mkdir -p "$(dirname "$out")"
"$build_tools/apksigner" sign --key "$work/key.pk8" --cert "$work/cert.der" --out "$out" "$work/aligned.apk"
echo "Signed with build-tools $(basename "$build_tools"):"
"$build_tools/apksigner" verify --verbose --print-certs "$out" 2>&1 | grep -vE "^WARNING: META-INF/" || {
  echo "::error::apksigner could not verify the signed APK." >&2
  exit 1
}
ls -l "$out"
