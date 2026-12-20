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
  local log head tail
  log="$(adb logcat -d 2>/dev/null)"
  # The start of a native crash says why (panic message, abort, signal); the
  # end of it is only stack frames.
  head="$(printf '%s\n' "$log" | grep -E "panicked|crash: |Abort message|signal [0-9]+ \(|Cause: |>>> .* <<<|FATAL EXCEPTION|E AndroidRuntime" | grep -v "START com.android" | head -n 20 | sed 's/%/%25/g' | tr '\n' '|' | sed 's/|/%0A/g')"
  tail="$(printf '%s\n' "$log" | grep -iE "imunixx|creatordoc|tauri|rust|panic|FATAL|AndroidRuntime|chromium" | grep -v "F DEBUG *: *#" | tail -n 25 | sed 's/%/%25/g' | tr '\n' '|' | sed 's/|/%0A/g')"
  echo "::error title=Android smoke test::$1%0A$head%0A---%0A$tail"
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
    # The app must start below the status bar, not under the clock and battery:
    # the web view (or, if the dump does not name it, the topmost text of the
    # app) must begin where the status bar ends.
    xml="$(adb shell cat /sdcard/ui.xml)"
    bar="$(adb shell dumpsys window | grep -oE 'type=statusBars frame=\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | head -n 1 | sed -E 's/.*\]\[[0-9]+,([0-9]+)\]$/\1/' || true)"
    nodes="$(printf '%s' "$xml" | grep -oE '<node [^>]*>' | grep 'package="app.imunixx.android"' || true)"
    top="$(printf '%s\n' "$nodes" | grep -E 'class="[^"]*WebView[^"]*"' | grep -oE 'bounds="\[[0-9]+,[0-9]+\]' | head -n 1 | sed -E 's/.*,([0-9]+)\]$/\1/' || true)"
    what="web view"
    if [ -z "$top" ]; then
      top="$(printf '%s\n' "$nodes" | grep -E 'text="[^"]+"|content-desc="[^"]+"' | grep -oE 'bounds="\[[0-9]+,[0-9]+\]' | sed -E 's/.*,([0-9]+)\]$/\1/' | sort -n | head -n 1 || true)"
      what="topmost text"
    fi
    echo "Status bar ends at ${bar:-unknown} px; $what starts at ${top:-unknown} px."
    if [ -z "$top" ] || { [ -n "$bar" ] && [ "$top" -lt "$bar" ]; } || { [ -z "$bar" ] && [ "$top" -le 0 ]; }; then
      printf '%s\n' "$nodes" | grep -oE 'class="[^"]*"[^>]*bounds="[^"]*"' | sed -E 's/ (package|content-desc|checkable|checked|clickable|enabled|focusable|focused|scrollable|long-clickable|password|selected)="[^"]*"//g' | head -n 25
      annotate_log "The app is drawn under the status bar ($what at ${top:-not found} px, status bar ends at ${bar:-unknown} px)."
      exit 1
    fi
    echo "The app starts below the status bar."
    sleep 10
    check_open "IMUNIXX closed by itself after showing its first screen." || { i=0; continue; }
    echo "IMUNIXX is still open 10 s later."
    exit 0
  fi
done

adb exec-out screencap -p > android-first-screen.png || true
annotate_log "IMUNIXX stayed open but its first screen did not appear in 90 s."
exit 1
