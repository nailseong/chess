#!/bin/bash
# 맥미니에 Stockfish, Ollama, 비교할 모델 두 개를 설치하고 비교 테스트를 돌린다.
# 실행: bash ~/Documents/chess/setup.sh      (여러 번 실행해도 안전)
set -euo pipefail
cd "$(dirname "$0")"
MODELS=("qwen3.5:9b" "gemma4:e4b")   # 공간이 적으면 앞의 것은 시험 후 지우고 마지막 것만 남긴다
say() { printf '\n\033[1m%s\033[0m\n' "$*"; }

[ "$(uname)" = Darwin ] || { echo "macOS에서 실행해 주세요."; exit 1; }
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
command -v brew >/dev/null || { echo "Homebrew가 없습니다. https://brew.sh 의 안내대로 설치한 뒤 다시 실행해 주세요."; exit 1; }
command -v python3 >/dev/null || { echo "python3가 없습니다. 'xcode-select --install' 후 다시 실행해 주세요."; exit 1; }

FREE=$(df -g "$HOME" | awk 'NR==2 {print $4}')
say "디스크 여유: ${FREE}GB"
if [ "$FREE" -ge 25 ]; then ONE=0
elif [ "$FREE" -ge 18 ]; then ONE=1; echo "여유가 25GB보다 적어서 모델을 하나씩 받아 시험합니다. 먼저 시험한 모델은 지웁니다."
else echo "18GB는 필요합니다. 어디를 비울지 보려면: bash space.sh"; exit 1; fi

say "1/4 Stockfish"
command -v stockfish >/dev/null || brew install stockfish
printf 'position startpos\ngo depth 5\n' | { cat; sleep 2; echo quit; } | stockfish | grep -E '^(Stockfish|bestmove)'

say "2/4 Ollama"
up() { curl -fsS -m 3 http://127.0.0.1:11434/api/version >/dev/null 2>&1; }
command -v ollama >/dev/null || brew install ollama
if ! up; then
  brew services start ollama
  for _ in $(seq 30); do up && break; sleep 1; done
fi
up || { echo "Ollama가 켜지지 않았습니다. Ollama 앱을 직접 연 뒤 다시 실행해 주세요."; exit 1; }
curl -fsS http://127.0.0.1:11434/api/version; echo

have() { ollama list | awk 'NR>1 {print $1}' | grep -qx "$1"; }
if [ "$ONE" = 0 ]; then
  say "3/4 모델 받기 (처음 한 번만, 네트워크에 따라 오래 걸립니다)"
  for m in "${MODELS[@]}"; do ollama pull "$m"; done
  say "4/4 비교 테스트 (모델마다 질문 30개)"
else
  LAST="${MODELS[${#MODELS[@]}-1]}"
  for m in "${MODELS[@]}"; do
    say "3/4 $m 받고 시험하기"
    OLD=0; have "$m" && OLD=1
    ollama pull "$m"
    python3 bench/bench.py "$m"
    # 이 스크립트가 받은 것만, 30개를 다 답했을 때만 지운다
    if [ "$m" != "$LAST" ] && [ "$OLD" = 0 ] && python3 bench/bench.py --done "$m"; then ollama rm "$m"; fi
  done
  say "4/4 결과 합치기"
fi
python3 bench/bench.py "${MODELS[@]}"
