#!/bin/bash
# launchd가 5분마다 실행한다. main이 바뀌었으면 받고, 서버 코드가 바뀐 때만 서버를 다시 켠다.
# 새 서버가 켜지지 않으면 install-mac.sh가 이전 버전으로 되돌리고, 같은 버전은 다시 시도하지 않는다.
set -uo pipefail

main() { # 받는 동안 이 파일이 바뀌어도 안전하도록 전부 읽은 뒤 실행한다
  export GIT_TERMINAL_PROMPT=0 PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
  local app="$HOME/Library/Application Support/chess" want new
  [ -d "$app" ] || app="$HOME/Library/Application Support/pocket-chess"   # 이름을 바꾸기 전에 설치한 경우
  cd "$(dirname "$0")/.." || exit 1
  git fetch -q "${CHESS_REPO:-https://github.com/nailseong/chess}" main 2>/dev/null || exit 0 # 인터넷이 없으면 다음에
  new="$(git rev-parse FETCH_HEAD)"
  if ! git merge -q --ff-only FETCH_HEAD >/dev/null 2>&1; then
    if [ "$(cat "$app/blocked" 2>/dev/null)" != "$new" ]; then
      echo "$(date '+%F %T') 새 버전을 받지 못했습니다. 이 폴더에 고친 파일이 있는지 보세요: $PWD"; echo "$new" > "$app/blocked"
    fi
    exit 0
  fi
  cp -R web/. "$app/web/"
  want="$(server/install-mac.sh --version)"
  [ "$want" = "$(cat "$app/deployed" 2>/dev/null)" ] && exit 0
  [ "$want" = "$(cat "$app/failed" 2>/dev/null)" ] && exit 0
  echo "$(date '+%F %T') 새 서버 설치: $(git log -1 --format='%h %s')"
  if CHESS_AUTO=1 server/install-mac.sh; then echo "$(date '+%F %T') 끝"
  else echo "$want" > "$app/failed"; echo "$(date '+%F %T') 실패. 다음 버전이 나올 때까지 다시 시도하지 않습니다."; fi
}
main "$@"
exit
