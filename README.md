# 포켓 체스

게임: https://nailseong.github.io/chess/ (맥미니 서버가 켜져 있어야 로그인됩니다)

## 켜기

```bash
bash ~/Documents/chess/start.sh phone      # 맥미니 서버를 켜고 밖에서도 열기
bash ~/Documents/chess/start.sh            # 맥에서만: http://localhost:8787
bash ~/Documents/chess/start.sh password   # 비밀번호 바꾸기 (로그인한 기기가 모두 풀립니다)
```

처음 켤 때 같이 쓸 비밀번호를 정합니다. 들어올 수 있는 사람은 `data/users.txt`에 한 줄에 한 명씩 적습니다. 비밀번호는 같이 쓰고, 이름으로 각자의 기록을 구분합니다. 밖에서 그만 열려면 `tailscale funnel --https=8443 off`.

`data/`에는 비밀번호와 개인 기록이 있어서 git에 올리지 않습니다.

필요한 것: JDK 17 이상, Stockfish, Ollama와 `gemma4:e4b`. 뒤의 둘은 `setup.sh`가 이미 설치했습니다.

## 구조

GitHub Pages 화면(`web/`) → Tailscale Funnel → `PocketChess.java` → Stockfish(계산) → 화면이 근거를 문장으로 정리 → Gemma(풀어서 설명)

- `server/PocketChess.java` 서버. 의존성이 없어서 빌드 없이 바로 실행됩니다. 이 맥 안(127.0.0.1)에서만 열립니다.
- `web/index.html` 게임 화면. 서버가 없으면 `web/sf.wasm`(경량 Stockfish), 그것도 안 되면 자체 엔진으로 계산합니다.
- `data/users/` 사람마다 진도, 레이팅, 질문 이력. 폰과 맥이 같이 씁니다.
- `src/` 화면의 원본. 고친 뒤 `node src/build.js`를 실행하면 `web/index.html`이 만들어집니다. main에 올리면 GitHub Actions가 Pages에 배포합니다.
- `bench/` 설명 모델 시험. `python3 bench/watch.py gemma4:e4b`를 켜 두면 질문지가 바뀔 때마다 다시 돌립니다.
- `setup.sh`, `space.sh` 설치, 디스크 사용량 보기.

설정은 환경 변수로 바꿉니다: `PORT` `STOCKFISH` `THREADS` `HASH_MB` `MODEL` `OLLAMA`
예) `MODEL=qwen3.5:9b bash start.sh`

## 라이선스

`web/sf.js`, `web/sf.wasm`은 Stockfish.js 19이고 GPL-3.0입니다. 원본: https://github.com/nmrugg/stockfish.js
