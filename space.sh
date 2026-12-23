#!/bin/bash
# 디스크를 많이 쓰는 개발용 폴더를 보여준다. 크기만 재고 아무것도 지우지 않는다.
echo "여유: $(df -g "$HOME" | awk 'NR==2 {print $4}')GB (크기를 재는 데 몇 분 걸릴 수 있습니다)"
for d in \
  "Library/Developer/Xcode/DerivedData" "Library/Developer/Xcode/iOS DeviceSupport" "Library/Developer/Xcode/Archives" \
  "Library/Developer/CoreSimulator" "Library/Containers/com.docker.docker" "Library/Android/sdk" ".android/avd" \
  ".gradle" ".m2" ".npm" ".pub-cache" ".nvm" ".conda" "miniconda3" "anaconda3" "opt" ".keras" ".kaggle" ".ollama" \
  ".cache" "Library/Caches" "Library/Application Support" "Library/pnpm" "IdeaSnapshots" \
  "development" "ai_completion" "Movies" "Downloads" ".Trash"; do
  [ -e "$HOME/$d" ] && du -sm "$HOME/$d" 2>/dev/null
done | sort -rn | awk -v h="$HOME/" '$1 >= 300 { s=$1; $1=""; sub(/^ /,""); sub(h,"~/"); printf "%6.1fGB  %s\n", s/1024, $0 }'
