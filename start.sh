#!/bin/bash
# 포켓 체스 서버를 켠다. 끄려면 Ctrl+C
# 폰에서도 쓰려면: bash start.sh phone      비밀번호 바꾸기: bash start.sh password
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH" PORT="${PORT:-8787}"

command -v java >/dev/null || { echo "Java가 없습니다. JDK 17 이상을 설치해 주세요."; exit 1; }
V=$(java -version 2>&1 | sed -n 's/.*version "\([0-9]*\).*/\1/p' | head -1)
[ "${V:-0}" -ge 17 ] || { echo "Java 17 이상이 필요합니다. 지금은 ${V:-알 수 없음}입니다. (brew install openjdk)"; exit 1; }
command -v stockfish >/dev/null || [ -n "${STOCKFISH:-}" ] || { echo "Stockfish가 없습니다. 먼저: brew install stockfish"; exit 1; }

JAVA=(java -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 server/PocketChess.java)
# 처음이거나 바꾸고 싶을 때: 같이 쓸 비밀번호를 정한다
if [ "${1:-}" = password ] || [ ! -s data/password.txt ]; then
  "${JAVA[@]}" password
  [ "${1:-}" != password ] || { echo "켜져 있던 서버가 있으면 껐다 켜 주세요."; exit 0; }
fi

# 포트가 이미 쓰이면: 포켓 체스가 켜져 있는 것이면 알려주고, 다른 프로그램이면 다음 빈 포트를 쓴다
busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
FIRST=$PORT
RUNNING=0
while busy "$PORT"; do
  if curl -fsS --noproxy '*' -m 5 "http://127.0.0.1:$PORT/api/health" 2>/dev/null | grep -q 'pocket-chess'; then RUNNING=1; break; fi
  PORT=$((PORT + 1))
  [ "$PORT" -lt $((FIRST + 20)) ] || { echo "빈 포트를 찾지 못했습니다."; exit 1; }
done

if [ "${1:-}" = phone ]; then
  TS=$(command -v tailscale || true)
  [ -n "$TS" ] || TS=/Applications/Tailscale.app/Contents/MacOS/Tailscale
  [ -x "$TS" ] || { echo "Tailscale이 없습니다. 맥에만 설치하면 됩니다: brew install --cask tailscale-app"; exit 1; }
  OUT="${PUBLIC_PORT:-8443}"    # 443은 한입 게임이 쓰므로 건드리지 않는다
  NOW=$("$TS" serve status --json 2>/dev/null || echo '{}')
  if ! printf '%s' "$NOW" | python3 -c '
import json, sys
web = (json.load(sys.stdin) or {}).get("Web") or {}
mine, port = sys.argv[1], sys.argv[2]
used = [h.get("Proxy", "") for k, v in web.items() if k.endswith(":" + mine) for h in (v.get("Handlers") or {}).values()]
sys.exit(1 if any(not p.endswith(":" + port) and not (p.rsplit(":", 1)[-1].isdigit() and 8787 < int(p.rsplit(":", 1)[-1]) < 8807) for p in used) else 0)
' "$OUT" "$PORT"; then
    echo "공개 포트 $OUT 은 다른 서비스가 쓰고 있습니다. 이렇게 다시 실행해 주세요: PUBLIC_PORT=10000 bash start.sh phone"; exit 1
  fi
  "$TS" funnel --bg --https="$OUT" "$PORT"
  NAME=$("$TS" status --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')
  printf '\n공개 주소: https://%s:%s\n폰에서는 https://nailseong.github.io/chess/ 를 여세요.\n그만 열려면: tailscale funnel --https=%s off\n\n' "$NAME" "$OUT" "$OUT"
fi

if [ "$RUNNING" = 1 ]; then echo "포켓 체스가 이미 켜져 있습니다: http://localhost:$PORT"; exit 0; fi
[ "$PORT" = "$FIRST" ] || echo "$FIRST 포트는 다른 프로그램이 쓰고 있어서 $PORT 포트로 켭니다."

# 켜져 있는 동안 맥이 잠들지 않게 한다
if command -v caffeinate >/dev/null; then exec caffeinate -i "${JAVA[@]}"; else exec "${JAVA[@]}"; fi
