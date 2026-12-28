# 체스

게임: https://nailseong.github.io/chess/ (맥미니 서버가 켜져 있어야 로그인됩니다)

## 맥미니 서버

```bash
git clone https://github.com/nailseong/chess ~/Documents/chess   # 처음 한 번
~/Documents/chess/server/install-mac.sh
```

백그라운드에서 늘 켜져 있고, 맥을 다시 켜도 저절로 뜹니다. 5분마다 이 저장소를 확인해 새 버전으로 바뀝니다. macOS는 백그라운드 프로그램이 문서 폴더를 읽지 못하게 막으므로, 서버와 자동 갱신은 `~/Library/Application Support/chess/` 안의 사본으로 돕니다. 그래서 이 폴더는 어디로 옮겨도 됩니다.

- 비밀번호 바꾸기: `~/Documents/chess/server/install-mac.sh password`
- 기록, 허용된 이름(`users.txt`), 로그: `~/Library/Application Support/chess/`
- 끄기: `launchctl bootout gui/$(id -u)/games.chess.server` 와 `launchctl bootout gui/$(id -u)/games.chess.update`
- 밖에서 그만 열기: `tailscale funnel --https=8443 off`

처음에는 같이 쓰는 비밀번호로 들어오고, 화면에서 각자 비밀번호를 정합니다. 잊으면 `data/pw/`의 그 사람 파일을 지우고 처음 비밀번호로 다시 들어옵니다. 구글 로그인은 `server/install-mac.sh google`로 켭니다. 구글로 들어온 사람은 각자 기기에서 계산하고, 맥에는 기록만 둡니다.

필요한 것: JDK 17 이상, Stockfish, Ollama와 `gemma4:e4b`. 뒤의 둘은 `setup.sh`가 이미 설치했습니다.

## 구조

GitHub Pages 화면(`web/`) → Tailscale Funnel → `Chess.java` → Stockfish(계산) → 화면이 근거를 문장으로 정리 → Gemma(풀어서 설명)

- `server/Chess.java` 서버. 의존성이 없어서 빌드 없이 바로 실행됩니다. 이 맥 안(127.0.0.1)에서만 열립니다.
- `web/index.html` 게임 화면. 서버가 없으면 `web/sf.wasm`(경량 Stockfish), 그것도 안 되면 자체 엔진으로 계산합니다.
- `data/users/` (맥미니의 기록 폴더 안) 사람마다 진도, 레이팅, 질문 이력. 폰과 맥이 같이 씁니다.
- `src/` 화면의 원본. 고친 뒤 `node src/build.js`(처음 한 번은 `npm i`)를 실행하면 `web/index.html`이 만들어집니다. main에 올리면 GitHub Actions가 Pages에 배포합니다.
- `bench/` 설명 모델 시험. `python3 bench/watch.py gemma4:e4b`를 켜 두면 질문지가 바뀔 때마다 다시 돌립니다.
- `setup.sh`, `space.sh` 설치, 디스크 사용량 보기.

설정은 환경 변수로 바꿉니다: `PORT` `STOCKFISH` `THREADS` `HASH_MB` `MODEL` `OLLAMA`
고쳐 보며 시험할 때: `PORT=8790 java server/Chess.java`

## 라이선스

`web/sf.js`, `web/sf.wasm`은 Stockfish.js 19이고 GPL-3.0입니다. 원본: https://github.com/nmrugg/stockfish.js

2D 기물은 sadsnake1이 만든 [Gioco](https://github.com/lichess-org/lila/tree/master/public/piece/gioco)이고 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.ko)입니다. 크기와 자리만 맞췄고(`bench/gioco.js`), 맞춘 그림도 같은 조건입니다. **비상업용으로만 쓸 수 있으므로** 광고나 유료 기능을 붙이려면 먼저 바꿔야 합니다.

## 대국 방식

- **대국 찾기** 레이팅이 비슷한 컴퓨터와 도움 없이 둡니다. 레이팅은 여기서만 바뀝니다. 세기는 `src/power.js`, 측정은 `bench/strength.js`.
- **연습 게임** 상대와 시작 국면을 고르는 연습입니다. 레이팅에 들어가지 않습니다.
- **친구랑 두기** 초대 링크를 연 사람과 각자 기기에서 둡니다. 판은 서버의 `data/duels.json`이 갖습니다(`/api/duels`).
- **내 기록** 끝난 판은 `data/users/<이름>.games.json`에 모입니다(`/api/archive`).
- **알림** 친구랑 두기의 신청과 내 차례를 Web Push로 보냅니다. 서명 키와 켠 기기는 서버의 `data/push-key.txt`, `data/push.json`에만 있습니다.
- 정석 목록은 [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings)(CC0)를 `bench/book.js`로 줄인 것입니다.

전술 예제는 [Lichess 퍼즐 모음](https://database.lichess.org/#puzzles)(CC0)에서 골랐습니다. `bench/drills.js`가 유형에 맞는 문제인지 판에서 확인하고, `bench/repertoire.js`가 내 오프닝 수순을 Stockfish로 확인합니다.

오프닝 지도의 내용은 `src/tree.js`에 있습니다. 고친 뒤 `node bench/tree.js <chess-openings tsv 폴더>`로 수와 이름을 확인합니다. 이름은 [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings)(CC0)와 대조했습니다.
