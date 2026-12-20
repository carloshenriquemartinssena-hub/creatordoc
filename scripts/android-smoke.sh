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
# Android kills an app when a system process it uses dies (on a freshly booted
# emulator, Google Play services sometimes restarts and takes the WebView's font
# provider with it). That is the system, not IMUNIXX: say so and open it again,
# once. Any other exit is reported as the app closing.
killed_by_system() {
  adb logcat -d 2>/dev/null | grep -qE "Killing [0-9]+:$pkg/.*(dying proc|depends on provider)"
}

check_open() { # $1: what to say if it is gone
  adb shell pidof "$pkg" >/dev/null && return 0
  if [ "$relaunched" = 0 ] && killed_by_system; then
    echo "::warning title=Android smoke test::Android closed IMUNIXX because a system process it uses was restarting; opening it again."
    relaunched=1
    adb logcat -c || true
    adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null
    return 2
  fi
  annotate_log "$1"
  exit 1
}

relaunched=0
adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null

# The first start creates the database and runs every migration.
i=0
while [ "$i" -lt 45 ]; do
  i=$((i + 1))
  sleep 2
  check_open "IMUNIXX closed by itself $((i * 2)) s after opening." || { i=0; continue; }
  if adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 \
    && adb shell cat /sdcard/ui.xml | grep -qE "Entendi e concordo|IMUNIXX|Visão geral"; then
    echo "First screen shown after $((i * 2)) s."
    adb exec-out screencap -p > android-first-screen.png || true
    # The app must start below the status bar, not under the clock and battery.
    top="$(adb shell cat /sdcard/ui.xml | grep -oE 'class="android.webkit.WebView"[^>]*bounds="\[[0-9]+,[0-9]+\]' | head -n 1 | sed -E 's/.*\[[0-9]+,([0-9]+)\]$/\1/')"
    if [ -z "$top" ] || [ "$top" -le 0 ]; then
      annotate_log "The app is drawn under the status bar (WebView top: ${top:-not found})."
      exit 1
    fi
    echo "The app starts $top px from the top, below the status bar."
    sleep 10
    check_open "IMUNIXX closed by itself after showing its first screen." || { i=0; continue; }
    echo "IMUNIXX is still open 10 s later."
    exit 0
  fi
done

adb exec-out screencap -p > android-first-screen.png || true
annotate_log "IMUNIXX stayed open but its first screen did not appear in 90 s."
exit 1
