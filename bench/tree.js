// 오프닝 지도(src/tree.js) 점검: 수가 맞는지, 같은 수가 두 번 없는지, 이름이 공개 목록과 맞는지 눈으로 볼 표를 뽑는다
// node bench/tree.js <chess-openings tsv 폴더>
const fs = require('fs'), C = require('../src/engine.js'), S0 = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', key = f => f.split(' ').slice(0, 3).join(' '), dir = process.argv[2], E = new Map();
if (dir) for (const x of 'abcde') for (const l of fs.readFileSync(`${dir}/${x}.tsv`, 'utf8').split('\n').slice(1)) { const [, n, g] = l.split('\t'); if (!g) continue; const p = new C.Pos(S0); for (const s of g.replace(/\d+\.+/g, ' ').trim().split(/\s+/)) p.make(p.parse(s)); E.set(key(p.fen()), n); }
let pre = [], seen = new Map([[key(S0), 1]]), bad = 0, names = 0, by = {};
for (const l of require('../src/tree.js').split('\n')) {
  if (!l.trim()) continue; if (l[0] === '>') { pre = l.slice(1).trim().split(/\s+/).filter(Boolean); const p = new C.Pos(S0); for (const s of pre) { const m = p.parse(s); if (!m || p.san(m) !== s) { console.log('앞 수순 오류', l, s); bad++; break; } p.make(m); } if (!seen.has(key(p.fen()))) { console.log('앞 수순이 지도에 없음', l); bad++; } continue; }
  const [s, n, t] = l.split('|').map(x => x.trim()), p = new C.Pos(S0); for (const x of pre) p.make(p.parse(x)); const m = p.parse(s); if (!m || p.san(m) !== s) { console.log('수 오류', pre.join(' '), s); bad++; continue; } if (!t) { console.log('설명 없음', l); bad++; }
  const f0 = key(p.fen()) + s; if (by[f0]) { console.log('중복', pre.join(' '), s); bad++; } by[f0] = 1; p.make(m); seen.set(key(p.fen()), 1); const e = E.get(key(p.fen())); if (n) { names++; if (dir) console.log(e ? '  ' : '??', [...pre, s].join(' '), '|', n, '|', e || '-'); } else if (e && dir && process.argv[3]) console.log('이름 없음', [...pre, s].join(' '), '|', e);
}
console.log('자리', seen.size, '이름', names, '오류', bad);
if (bad) process.exit(1);
