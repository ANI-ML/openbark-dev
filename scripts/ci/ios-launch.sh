#!/usr/bin/env bash
# The launch test (ADR-0018 section 8): how long the app keeps iOS waiting
# before its first screen, on a fresh iPhone and a fresh iPad simulator of the
# newest iOS runtime on the runner, each launched twice as a person would
# (no smoke-test switches).
#
# Why: iOS ends an app that takes too long to show its first screen (the
# launch watchdog, about 20 s on a device). The simulator never enforces it,
# so a slow launch never crashes here; this test measures it instead. The
# app logs "engine ready" with the milliseconds the engine took before the
# window is built (apps/desktop/src-tauri/src/lib.rs), and "hardware probe"
# for its part of that (engine/os-app/src/lib.rs). The test fails when:
# - either line is missing for a launch (the app never got that far);
# - the engine took longer than LAUNCH_LIMIT_MS (default 5000) before the
#   window, on any launch;
# - the app isn't running 60 s after a launch;
# - a crash report for the app appeared.
#
# Saves per device and launch: the app's log lines for that launch (counts
# and timings only, as the app logs them), the system log for the app, a
# screenshot, and any crash reports, in <out dir>. A failure also saves
# `simctl diagnose` output.
#   bash scripts/ci/ios-launch.sh <path to .app> <out dir>
set -euo pipefail
app="$1"; out="$2"
mkdir -p "$out"
limit_ms="${LAUNCH_LIMIT_MS:-5000}"
settle_secs="${LAUNCH_SETTLE_SECS:-60}"
bundle="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")"
reports="$HOME/Library/Logs/DiagnosticReports"
summary="$out/summary.md"
failed=0

# The newest available iOS runtime, and in it the newest device type whose
# name matches the pattern (iPhone: Pro Max models; iPad: iPad Pro models).
pick() {
  xcrun simctl list runtimes -j | python3 -c '
import json, re, sys
kind = sys.argv[1]
runtimes = [r for r in json.load(sys.stdin)["runtimes"]
            if r.get("platform") == "iOS" and r.get("isAvailable")]
if not runtimes:
    sys.exit("no iOS simulator runtime available")
ver = lambda r: tuple(int(x) for x in re.findall(r"\d+", r["version"]))
rt = max(runtimes, key=ver)
types = rt.get("supportedDeviceTypes", [])
def num(name):
    m = re.search(r"\(M(\d+)\)", name) or re.search(r"iPhone (\d+)", name)
    return int(m.group(1)) if m else 0
if kind == "iphone":
    cands = [t for t in types if re.match(r"iPhone \d+ Pro Max$", t["name"])]
    cands = cands or [t for t in types if t["name"].startswith("iPhone")]
else:
    cands = [t for t in types if t["name"].startswith("iPad Pro")]
    cands = cands or [t for t in types if t["name"].startswith("iPad")]
if not cands:
    sys.exit("no " + kind + " device type in " + rt["name"])
best = max(cands, key=lambda t: (num(t["name"]), "13-inch" in t["name"], t["name"]))
print(rt["identifier"], best["identifier"], rt["name"], best["name"], sep="\t")
' "$1"
}

# Whether the app is still up: its process (a simulator app is a process on
# this Mac, and `simctl launch` printed its pid), else launchd in the
# simulator, asked up to three times. One `launchctl list` on a freshly
# booted iPad came back empty while the app was on screen (2026-12-14).
running() {
  local udid="$1" pid="$2"
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
    return 0
  fi
  for _ in 1 2 3; do
    xcrun simctl spawn "$udid" launchctl list 2>/dev/null | grep -q "$bundle" && return 0
    sleep 5
  done
  return 1
}

# The value of `ms=` on the last line of $1 that mentions $2.
ms_of() {
  grep -F "$2" "$1" 2>/dev/null | tail -1 | sed -n 's/.*ms=\([0-9][0-9]*\).*/\1/p'
}

{
  echo "### iOS launch test (fresh simulators, two launches each, limit ${limit_ms} ms before the window)"
  echo
  echo "| Device | Runtime | Launch | Engine before the window | Hardware probe | Running after ${settle_secs} s | Crash reports |"
  echo "|---|---|---|---|---|---|---|"
} > "$summary"

for kind in iphone ipad; do
  IFS=$'\t' read -r runtime devtype runtime_name device_name < <(pick "$kind")
  udid="$(xcrun simctl create "openbark-launch-$kind" "$devtype" "$runtime")"
  echo "== $kind: $device_name on $runtime_name ($udid)"
  xcrun simctl boot "$udid"
  xcrun simctl bootstatus "$udid" -b >/dev/null
  xcrun simctl install "$udid" "$app"
  data="$(xcrun simctl get_app_container "$udid" "$bundle" data)"
  applog="$data/Library/Application Support/OpenBark/logs/openbark.log"

  for launch in 1 2; do
    tag="$kind-launch$launch"
    before=0
    [ -f "$applog" ] && before=$(wc -l < "$applog")
    marker="$(mktemp)"
    started="$(date '+%Y-%m-%d %H:%M:%S')"
    xcrun simctl launch "$udid" "$bundle" > "$out/$tag-launch.txt" 2>&1 || true
    sleep "$settle_secs"
    alive=no
    pid="$(sed -n 's/.*: *\([0-9][0-9]*\)[[:space:]]*$/\1/p' "$out/$tag-launch.txt" | tail -1)"
    running "$udid" "$pid" && alive=yes
    xcrun simctl io "$udid" screenshot "$out/$tag.png" >/dev/null 2>&1 || true
    # This launch's lines from the app's own log (counts and timings only).
    if [ -f "$applog" ]; then tail -n +"$((before + 1))" "$applog" > "$out/$tag-app.log"; else : > "$out/$tag-app.log"; fi
    # What iOS said about the app in this launch.
    xcrun simctl spawn "$udid" log show --start "$started" --style compact \
      --predicate 'process == "OpenBark" OR eventMessage CONTAINS "health.animl.openbark"' \
      > "$out/$tag-system.log" 2>&1 || true
    perl -e 'alarm 60; exec @ARGV' xcrun simctl terminate "$udid" "$bundle" >/dev/null 2>&1 || true
    sleep 3
    crashes=0
    for f in $(find "$reports" -maxdepth 1 -newer "$marker" \( -name 'OpenBark*' -o -name '*openbark*' \) 2>/dev/null); do
      cp "$f" "$out/$tag-$(basename "$f")"
      crashes=$((crashes + 1))
    done
    rm -f "$marker"
    engine_ms="$(ms_of "$out/$tag-app.log" "engine ready")"
    probe_ms="$(ms_of "$out/$tag-app.log" "hardware probe")"
    echo "$tag: engine ${engine_ms:-missing} ms, hardware probe ${probe_ms:-missing} ms, running $alive, crash reports $crashes"
    echo "| $device_name | $runtime_name | $launch | ${engine_ms:-missing} ms | ${probe_ms:-missing} ms | $alive | $crashes |" >> "$summary"
    bad=""
    [ -n "$engine_ms" ] && [ -n "$probe_ms" ] || bad="$bad no timing in the app's log;"
    [ -n "$engine_ms" ] && [ "$engine_ms" -gt "$limit_ms" ] && bad="$bad ${engine_ms} ms before the window (limit ${limit_ms});"
    [ "$alive" = yes ] || bad="$bad not running after ${settle_secs} s;"
    [ "$crashes" -eq 0 ] || bad="$bad $crashes crash report(s);"
    if [ -n "$bad" ]; then
      echo "::error title=iOS launch test ($tag)::$device_name, $runtime_name:$bad"
      failed=1
    fi
  done

  if [ "$failed" -ne 0 ]; then
    perl -e 'alarm 300; exec @ARGV' xcrun simctl diagnose -b --no-archive --udid="$udid" \
      --output="$out/diagnose-$kind" >/dev/null 2>&1 || true
  fi
  xcrun simctl shutdown "$udid" >/dev/null 2>&1 || true
  xcrun simctl delete "$udid" >/dev/null 2>&1 || true
done

cat "$summary"
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && cat "$summary" >> "$GITHUB_STEP_SUMMARY"
exit "$failed"
