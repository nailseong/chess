#!/bin/bash
# 맥에 체스 서버를 설치해 늘 켜져 있게 한다. 다시 실행하면 최신 코드로 갱신한다. 기록은 지우지 않는다.
#   server/install-mac.sh            설치
#   server/install-mac.sh google     구글 로그인 켜기 (클라이언트 ID와 보안 비밀번호를 물어본다)
#   server/install-mac.sh lichess    주인의 Lichess 퍼즐 기록 연결 (퍼즐 읽기만 되는 키를 물어본다)
#   server/install-mac.sh password   같이 쓰는 비밀번호 바꾸기 (로그인한 기기가 모두 풀린다)
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

LABEL=games.chess.server PORT=8788 PUBLIC=8443
APP="$HOME/Library/Application Support/chess" AGENTS="$HOME/Library/LaunchAgents"
PLIST="$AGENTS/$LABEL.plist" ME="gui/$(id -u)"

# 서버를 다시 켜야 하는지 견줄 때 쓰는 값. 게임 화면만 바뀌면 그대로다
VERSION="$(git ls-files -s server | shasum | cut -d' ' -f1)"
if [ "${1:-}" = --version ]; then echo "$VERSION"; exit 0; fi

JH="$(/usr/libexec/java_home -v 17+ 2>/dev/null || java -XshowSettings:properties -version 2>&1 | sed -n 's/^ *java\.home = //p')"
V="$("$JH/bin/java" -version 2>&1 | sed -n 's/.*version "\([0-9]*\).*/\1/p' | head -1)"
[ "${V:-0}" -ge 17 ] || { echo "Java 17 이상이 필요합니다: brew install --cask temurin@21"; exit 1; }
FISH="$(command -v stockfish || true)"; FISH="${STOCKFISH:-$FISH}"
[ -n "$FISH" ] || { echo "Stockfish가 필요합니다: brew install stockfish"; exit 1; }

stop() { launchctl bootout "$ME/$LABEL" 2>/dev/null || true; for _ in $(seq 20); do up || return 0; sleep 0.5; done; }
up() { curl -fsS --noproxy '*' -m 3 "http://127.0.0.1:$PORT/api/health" 2>/dev/null | grep -q pocket-chess; }
start() {
  for _ in 1 2 3 4 5; do launchctl bootstrap "$ME" "$PLIST" 2>/dev/null && break; sleep 1; done
  for _ in $(seq 40); do up && return 0; sleep 1; done
  return 1
}

# 예전 이름(pocket-chess)으로 설치했던 폴더를 이어받는다
WAS="$HOME/Library/Application Support/pocket-chess"
if [ -d "$WAS" ] && [ ! -d "$APP" ]; then
  if [ -n "${CHESS_AUTO:-}" ]; then APP="$WAS"   # 자동 갱신 중에는 쓰던 자리 그대로. 직접 실행할 때 옮긴다
  else stop; mv "$WAS" "$APP"; rm -f "$APP/PocketChess.java" "$APP/PocketChess.old"; fi
fi

mkdir -p "$APP/data" "$APP/web" "$AGENTS"; chmod 700 "$APP/data"
if [ -z "${CHESS_AUTO:-}" ] && [ ! -s "$APP/data/password.txt" ]; then
  # 터미널에서 직접 켜 둔 서버를 끄고, 거기 쌓인 기록과 비밀번호를 옮겨 온다
  pkill -f 'server/PocketChess.java' 2>/dev/null && { echo "터미널에서 켜 둔 서버를 껐습니다."; sleep 2; } || true
  for OLD in "$HOME/Documents/chess/data" "$HOME/Documents/chess-old/data"; do
    [ -s "$OLD/password.txt" ] && cp -R "$OLD/." "$APP/data/" && echo "기록과 비밀번호를 옮겨 왔습니다." && break
  done || true
fi
if [ "${1:-}" = password ] || [ ! -s "$APP/data/password.txt" ] || [ ! -s "$APP/data/users.txt" ]; then
  DATA="$APP/data" "$JH/bin/java" -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 server/Chess.java password
fi

if [ "${1:-}" = google ]; then DATA="$APP/data" "$JH/bin/java" -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 server/Chess.java google; exit 0; fi
if [ "${1:-}" = lichess ]; then DATA="$APP/data" "$JH/bin/java" -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 server/Chess.java lichess; exit 0; fi

echo "1/3 설치 (Java $V, $FISH)"
[ -f "$APP/Chess.java" ] && cp "$APP/Chess.java" "$APP/Chess.old"
cp server/Chess.java "$APP/"; cp -R web/. "$APP/web/"
cat > "$PLIST" <<PLIST_END
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array>
    <string>$JH/bin/java</string><string>-Xmx256m</string><string>-Dfile.encoding=UTF-8</string><string>-Dstdout.encoding=UTF-8</string>
    <string>Chess.java</string>
  </array>
  <key>EnvironmentVariables</key><dict>
    <key>PORT</key><string>$PORT</string>
    <key>STOCKFISH</key><string>$FISH</string>
    <key>DATA</key><string>$APP/data</string>
    <key>WEB</key><string>$APP/web</string>
  </dict>
  <key>WorkingDirectory</key><string>$APP</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>15</integer>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardOutPath</key><string>$APP/server.log</string>
  <key>StandardErrorPath</key><string>$APP/server.log</string>
</dict></plist>
PLIST_END

echo "2/3 켜지는지 확인"
stop
if ! start; then
  echo "새 서버가 켜지지 않았습니다. 마지막 기록:"; tail -n 20 "$APP/server.log" || true
  if [ -f "$APP/Chess.old" ]; then
    stop; cp "$APP/Chess.old" "$APP/Chess.java"
    if start; then echo "이전 버전으로 되돌려 켰습니다."; else echo "이전 버전도 켜지지 않았습니다."; fi
  fi
  exit 1
fi
echo "$VERSION" > "$APP/deployed"; rm -f "$APP/failed"
echo "    켜졌습니다. 맥에서: http://localhost:$PORT"
[ -n "${CHESS_AUTO:-}" ] && exit 0

UP=games.chess.update COPY="$APP/repo"
# 자동 갱신은 문서 폴더를 읽을 수 없어서 따로 둔 사본에서 돈다
[ -d "$COPY/.git" ] || git clone -q "${CHESS_REPO:-https://github.com/nailseong/chess}" "$COPY"
cat > "$AGENTS/$UP.plist" <<PLIST_END
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$UP</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$COPY/server/auto-update.sh</string></array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>300</integer>
  <key>StandardOutPath</key><string>$APP/update.log</string>
  <key>StandardErrorPath</key><string>$APP/update.log</string>
</dict></plist>
PLIST_END
launchctl bootout "$ME/$UP" 2>/dev/null || true
for _ in 1 2 3 4 5; do launchctl bootstrap "$ME" "$AGENTS/$UP.plist" 2>/dev/null && break; sleep 1; done
echo "    자동 갱신을 켰습니다. 5분마다 새 버전을 확인합니다."

echo "3/3 밖에서 접속할 주소 열기"
TS="$(command -v tailscale || true)"; [ -n "$TS" ] || TS=/Applications/Tailscale.app/Contents/MacOS/Tailscale
[ -x "$TS" ] || { echo "    Tailscale이 없습니다: brew install --cask tailscale-app"; exit 1; }
"$TS" funnel --bg --https="$PUBLIC" "http://127.0.0.1:$PORT"   # 443은 한입 게임이 쓴다
echo; echo "끝났습니다. 폰에서 여세요: https://nailseong.github.io/chess/"
