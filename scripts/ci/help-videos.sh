#!/usr/bin/env bash
# Demo servers for the in-app Help videos (.github/workflows/help-videos.yml,
# docs/guide/README.md): neutral folders under /openbark-demo, throwaway data
# keys, synthetic data only.
#
#   help-videos.sh seed <folder>            one synthetic visit, transcribed and drafted
#                                           (needs OPENBARK_MODELS_DIR and E2E_LLM)
#   help-videos.sh record <theme> <group>.. make-template | templates | hub (hub and sync) | phone
#   help-videos.sh check                    Help and Watch how in the app (e2e/help-check.mjs)
#
# Each group gets fresh servers, on ports of its own, so nothing carries over.
# Needs: target/release/openbark (built with OPENBARK_SYNC_PREVIEW=1) and
# apps/desktop/dist. The hub group copies the visit from SEED_DIR. The phone
# group needs its own binary (os-cli built with `mock-twilio`), the fake Twilio
# account (FAKE_TWILIO: os-connect's fake-twilio example), the UI built with
# `pnpm build:e2e`, and OPENBARK_MODELS_DIR: none of them is ever shipped.
set -euo pipefail
cd "$(dirname "$0")/../.."
root="$PWD"
bin="$root/target/release/openbark"
ui="$root/apps/desktop/dist"
demo=/openbark-demo
logs="$root/target/help-videos-logs"
mkdir -p "$logs"
if [ ! -d "$demo" ]; then sudo mkdir -p "$demo" && sudo chown "$(id -u):$(id -g)" "$demo"; fi

new_key() { head -c 32 /dev/urandom | base64; }

# start <name> <port> <computer name> [VAR=value ...]
start() {
  local name=$1 port=$2 computer=$3; shift 3
  mkdir -p "$demo/$name/visits" "$demo/$name/templates" "$demo/$name/models"
  touch "$demo/$name/OPENBARK-DEMO"
  [ -f "$demo/$name/key" ] || new_key > "$demo/$name/key"
  # Run from the demo folder, with every path in it. Only the server is
  # backgrounded, so the saved pid is the server's.
  (cd "$demo/$name"
    env OPENBARK_SESSIONS_DIR="$demo/$name/visits" OPENBARK_TEMPLATES_DIR="$demo/$name/templates" \
      OPENBARK_USERS_FILE="$demo/$name/users.json" OPENBARK_LOCATIONS_FILE="$demo/$name/locations.json" \
      OPENBARK_ENGINES_DIR="$demo/$name/engines" OPENBARK_CONNECTIONS_DIR="$demo/$name/connections" \
      OPENBARK_MODELS_DIR="$demo/$name/models" OPENBARK_SYNC_SECRETS_DIR="$demo/$name/sync-secrets" \
      OPENBARK_VOCAB="$demo/$name/vocab.tsv" OPENBARK_DATA_KEY="$(cat "$demo/$name/key")" \
      COMPUTERNAME="$computer" OPENBARK_SYNC_PREVIEW=1 OPENBARK_SYNC_INTERVAL_SECS=5 OPENBARK_LOG=info "$@" \
      "$bin" serve --port "$port" --ui-dir "$ui" >> "$demo/$name.log" 2>&1 &
    echo $! > "$demo/$name.pid")
  for _ in $(seq 1 150); do curl -fs "http://127.0.0.1:$port/api/status" > /dev/null && return; sleep 0.2; done
  echo "$name didn't start"; tail -50 "$demo/$name.log"; exit 1
}

# stop <label> <name> ...: wait until each has exited, keep its log, remove its folder.
stop() {
  local label=$1 name pid; shift
  for name in "$@"; do
    pid="$(cat "$demo/$name.pid")"
    kill "$pid" 2>/dev/null || true
    for _ in $(seq 1 150); do kill -0 "$pid" 2>/dev/null || break; sleep 0.2; done
    kill -9 "$pid" 2>/dev/null || true
    cp "$demo/$name.log" "$logs/$label-$name.log" 2>/dev/null || true
    rm -rf "${demo:?}/$name" "$demo/$name.log" "$demo/$name.pid"
  done
}

video() { # video <theme> <topics...>, with OPENBARK_URL (and OPENBARK_SYNC_URL) set
  local theme=$1; shift
  (cd apps/desktop && HELP_THEME="$theme" node e2e/help-videos.mjs "$@")
}

case "${1:?seed, record or check}" in
  seed)
    out="$(realpath -m "${2:?folder}")"
    start seed 4310 "Front desk computer" OPENBARK_MODELS_DIR="${OPENBARK_MODELS_DIR:?}"
    api="http://127.0.0.1:4310/api/sessions"
    query="name=recheck&patient_name=Pepper&last_name=Okonkwo&reason=Ear%20infection%20recheck&species=Dog"
    query="$query&consent_rule=all_parties&consent_method=verbal&consent_by=Dr.%20Demo"
    id="$(curl -fsS -H 'x-openbark: 1' --data-binary @packages/eval/fixtures/audio/smoke.wav "$api?$query" | jq -r .id)"
    echo "visit $id"
    curl -fsS -H 'x-openbark: 1' -H 'content-type: application/json' \
      -d "$(jq -n --arg llm "${E2E_LLM:?}" '{llm: $llm, template: "recheck", by: "Dr. Demo"}')" "$api/$id/notes" > /dev/null
    curl -fsS "$api/$id" | jq -r '.latest_markdown'
    mkdir -p "$out"
    cp -r "$demo/seed/visits" "$demo/seed/key" "$out/"
    stop seed seed
    ;;
  record)
    theme="${2:?theme}"; shift 2
    port=4318
    [ "$theme" = dark ] && port=4358
    failed=0
    for group in "$@"; do
      label="$theme-$group"
      case "$group" in
        make-template | templates)
          start demo "$port" "Front desk computer"
          OPENBARK_URL="http://localhost:$port" video "$theme" "$group" || failed=1
          stop "$label" demo
          ;;
        hub)
          # The words on these screens are random. When one of them has no place in
          # a clinic's video (exit code 3), both videos are recorded again.
          for attempt in 1 2 3 4; do
            mkdir -p "$demo/hub"
            cp -r "${SEED_DIR:?}/visits" "$SEED_DIR/key" "$demo/hub/"
            start hub "$port" "Front desk computer"
            start computer "$((port + 1))" "Exam room computer"
            code=0
            OPENBARK_URL="http://localhost:$port" OPENBARK_SYNC_URL="http://localhost:$((port + 1))" video "$theme" hub sync || code=$?
            if [ "$code" != 0 ]; then
              curl -s "http://127.0.0.1:$port/api/clinic-hub" > "$logs/$label-hub-status.json" || true
              curl -s "http://127.0.0.1:$((port + 1))/api/sync" > "$logs/$label-computer-sync.json" || true
            fi
            stop "$label" hub computer
            [ "$code" = 3 ] || break
            echo "attempt $attempt: other words"
          done
          [ "$code" = 0 ] || failed=1
          ;;
        phone)
          # The two sides of a short made-up call, cut from the smoke consult:
          # each keeps its own lines and is silent through the other's.
          export CALL_DIR="$root/target/help-call"
          mkdir -p "$CALL_DIR"
          python3 -I - packages/eval/fixtures/audio/smoke "$CALL_DIR" <<'PY'
import json, sys, wave
src, out = sys.argv[1:]
with wave.open(src + ".wav") as w:
    params, rate, width = w.getparams(), w.getframerate(), w.getsampwidth() * w.getnchannels()
    data = w.readframes(w.getnframes())
sides = {"dvm": bytearray(), "client": bytearray()}
for i, line in enumerate(json.load(open(src + ".ref.json", encoding="utf-8"))):
    if i not in (0, 1, 6, 7):  # the examination isn't said on a phone, and short is enough
        continue
    said = data[int(line["start"] * rate) * width:int(line["end"] * rate) * width]
    for who, side in sides.items():
        side += (said if who == line["speaker"] else bytes(len(said))) + bytes(rate // 2 * width)
for who, name in (("dvm", "clinic"), ("client", "client")):
    with wave.open(f"{out}/{name}.wav", "wb") as w:
        w.setparams(params)
        w.writeframes(bytes(sides[who]))
PY
          # Through a link, so the server never shows where the models really are.
          mkdir -p "$demo/demo"
          ln -s "${OPENBARK_MODELS_DIR:?}" "$demo/demo/models"
          start demo "$port" "Front desk computer" OPENBARK_TWILIO_API_BASE=http://127.0.0.1:4339
          OPENBARK_URL="http://localhost:$port" video "$theme" phone || failed=1
          stop "$label" demo
          ;;
        *) echo "unknown group $group"; exit 2 ;;
      esac
      port=$((port + 10))
    done
    exit "$failed"
    ;;
  check)
    start demo 4370 "Front desk computer"
    failed=0
    (cd apps/desktop && OPENBARK_URL=http://localhost:4370 node e2e/help-check.mjs) || failed=1
    stop check demo
    exit "$failed"
    ;;
  *) echo "seed, record or check"; exit 2 ;;
esac
