#!/usr/bin/env bash
# Installs the APK on a running emulator, opens IMUNIXX and checks that it stays
# open and shows its first screen (docs/ANDROID.md). Problems are reported as
# GitHub annotations so they can be read without downloading the logs.
#
#   scripts/android-smoke.sh <app.apk>
set -uo pipefail

apk="${1:?usage: scripts/android-smoke.sh <app.apk>}"
pkg="app.imunixx.android"

annotate_log() {
  local tail
  tail="$(adb logcat -d 2>/dev/null | grep -iE "imunixx|creatordoc|tauri|rust|panic|FATAL|AndroidRuntime|chromium" | tail -n 40 | sed 's/%/%25/g' | tr '\n' '|' | sed 's/|/%0A/g')"
  echo "::error title=Android smoke test::$1%0A$tail"
}

adb wait-for-device
adb shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 1; done'
adb logcat -c || true

if ! adb install -r "$apk"; then
  annotate_log "The APK did not install."
  exit 1
fi
adb shell pm grant "$pkg" android.permission.POST_NOTIFICATIONS 2>/dev/null || true
adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null

# The first start creates the database and runs every migration.
for i in $(seq 1 45); do
  sleep 2
  if ! adb shell pidof "$pkg" >/dev/null; then
    annotate_log "IMUNIXX closed by itself $((i * 2)) s after opening."
    exit 1
  fi
  if adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 \
    && adb shell cat /sdcard/ui.xml | grep -qE "Entendi e concordo|IMUNIXX|Visão geral"; then
    echo "First screen shown after $((i * 2)) s."
    adb exec-out screencap -p > android-first-screen.png || true
    sleep 10
    if ! adb shell pidof "$pkg" >/dev/null; then
      annotate_log "IMUNIXX closed by itself after showing its first screen."
      exit 1
    fi
    echo "IMUNIXX is still open 10 s later."
    exit 0
  fi
done

adb exec-out screencap -p > android-first-screen.png || true
annotate_log "IMUNIXX stayed open but its first screen did not appear in 90 s."
exit 1
