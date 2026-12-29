#!/bin/bash
# 맥미니에 Stockfish를 설치하고 확인한다.
# 실행: bash ~/Documents/chess/setup.sh      (여러 번 실행해도 안전)
set -euo pipefail
[ "$(uname)" = Darwin ] || { echo "macOS에서 실행해 주세요."; exit 1; }
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
command -v brew >/dev/null || { echo "Homebrew가 없습니다. https://brew.sh 의 안내대로 설치한 뒤 다시 실행해 주세요."; exit 1; }
command -v stockfish >/dev/null || brew install stockfish
printf 'position startpos\ngo depth 5\n' | { cat; sleep 2; echo quit; } | stockfish | grep -E '^(Stockfish|bestmove)'
