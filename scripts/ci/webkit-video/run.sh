#!/usr/bin/env bash
# Play every Help video in WKWebView, on this Mac and in an iPhone simulator
# (main.swift). Fails if one doesn't load, play, seek and draw.
#   bash scripts/ci/webkit-video/run.sh <folder of .webm files> <out folder>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
videos="$(cd "$1" && pwd)"
mkdir -p "$2/mac" "$2/iphone"
out="$(cd "$2" && pwd)"
work="$(mktemp -d)"

report() { # report <name> <result.json>
  python3 - "$1" "$2" <<'PY'
import json, sys
r = json.load(open(sys.argv[2]))
print(f"### WebKit on {sys.argv[1]}\n\n{r['note'][0]}\n")
if r["done"] and r["note"][0].startswith("no VP9 decoder"):
    # Simulators may have none where the phones they stand for do.
    print("Nothing could be tried here. Check on a real device.\n")
    sys.exit(0)
bad = [x for x in r["results"] if not x["ok"]]
for x in r["results"]:
    print(f"- {'plays' if x['ok'] else 'FAILS'}: {json.dumps(x)}")
print(f"\n{len(r['results']) - len(bad)} of {len(r['results'])} play\n")
sys.exit(1 if bad or not r["done"] or not r["results"] else 0)
PY
}

sw_vers
xcrun swiftc -O -target arm64-apple-macos13.0 "$here/main.swift" -o "$work/play"
HELP_DIR="$videos" OUT_DIR="$out/mac" "$work/play" &
pid=$!
for _ in $(seq 1 600); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
kill "$pid" 2>/dev/null || true
failed=0
report "macOS $(sw_vers -productVersion)" "$out/mac/result.json" | tee "$out/mac.md" || failed=1

app="$work/HelpVideos.app"
mkdir -p "$app/help"
cp "$videos"/*.webm "$app/help/"
xcrun -sdk iphonesimulator swiftc -O -target arm64-apple-ios17.0-simulator "$here/main.swift" -o "$app/HelpVideos"
cat > "$app/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>HelpVideos</string>
<key>CFBundleIdentifier</key><string>health.animl.openbark.helpvideos</string>
<key>CFBundleName</key><string>HelpVideos</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSRequiresIPhoneOS</key><true/>
<key>MinimumOSVersion</key><string>17.0</string>
<key>UILaunchScreen</key><dict/>
</dict></plist>
PLIST
xcrun simctl list runtimes
# The oldest iPhone runtime here is the closest to what the app supports (iOS 17).
udid="$(xcrun simctl list devices available -j | python3 -c '
import json, re, sys
best = None
for runtime, items in json.load(sys.stdin)["devices"].items():
    m = re.search(r"iOS-(\d+)-(\d+)", runtime)
    for d in items:
        if m and d["name"].startswith("iPhone"):
            key = (int(m[1]), int(m[2]))
            if best is None or key < best[0]:
                best = (key, d["udid"], d["name"])
print(best[1] if best else "")
')"
runtime="$(xcrun simctl list devices | grep -B99 "$udid" | grep -- '^-- ' | tail -1 | tr -d -)"
[ -n "$udid" ] || { echo "no iPhone simulator available"; exit 1; }
xcrun simctl boot "$udid" || true
xcrun simctl bootstatus "$udid" -b
xcrun simctl install "$udid" "$app"
data="$(xcrun simctl get_app_container "$udid" health.animl.openbark.helpvideos data)"
for _ in 1 2 3; do
  xcrun simctl launch "$udid" health.animl.openbark.helpvideos && break
  sleep 5
done
for _ in $(seq 1 900); do grep -q '"done": true' "$data/Documents/result.json" 2>/dev/null && break; sleep 1; done
xcrun simctl io "$udid" screenshot "$out/iphone/screen.png" || true
cp "$data"/Documents/* "$out/iphone/" || true
xcrun simctl shutdown "$udid" || true
report "the iPhone simulator ($runtime)" "$out/iphone/result.json" | tee "$out/iphone.md" || failed=1
exit "$failed"
