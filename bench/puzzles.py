# 퍼즐 파일을 만든다. 원본은 Lichess 퍼즐 모음(CC0)의 일부인 github.com/mcognetta/lichess-combined-puzzle-game-db
# python3 bench/puzzles.py combined_puzzle_db_first_50k.ndjson.bz2 && node bench/puzzles.js
# 한 줄: 번호|포지션|수순|레이팅|유형(한 글자씩, 순서는 src/puzzle.js의 PC). 레이팅 순서로 둔다. 내용을 바꾸면 파일 이름의 숫자를 올린다
import bz2, json, re, sys, os
R = os.path.dirname(os.path.abspath(__file__)) + '/../'
PC = re.search(r"PC = '([^']+)'", open(R + 'src/puzzle.js').read()).group(1).split()
A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!$'; out = {}
for l in bz2.open(sys.argv[1], 'rt'):
    p = json.loads(l)['puzzle']; r = int(p['Rating'])
    if int(p['Popularity']) < 80 or int(p['NbPlays']) < 100 or int(p['RatingDeviation']) > 110: continue  # 평이 좋고 충분히 풀린 문제만
    out[p['PuzzleId']] = (r, '|'.join([p['PuzzleId'], ' '.join(p['FEN'].split()[:4]), p['Moves'], str(r), ''.join(A[PC.index(t)] for t in p['Themes'].split())]))
open(R + 'web/puzzles-1.txt', 'w').write('\n'.join(x for _, x in sorted(out.values()))); print(len(out))
