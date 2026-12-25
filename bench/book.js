// 정석 목록을 src/data/book.txt로 만든다. 출처: https://github.com/lichess-org/chess-openings (CC0)
// node bench/book.js <chess-openings 폴더>
const fs = require('fs'), C = require('../src/engine.js'), dir = process.argv[2], START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', MAX = 18, T = {}; let n = 0;
for (const f of 'abcde') for (const l of fs.readFileSync(`${dir}/${f}.tsv`, 'utf8').trim().split('\n').slice(1)) {
  const p = new C.Pos(START); let t = T; for (const s of l.split('\t')[2].replace(/\d+\.+\s*/g, '').trim().split(/\s+/).slice(0, MAX)) { const m = p.parse(s); if (!m) throw l; const u = p.uci(m); p.make(m); t = t[u] ||= (n++, {}); }
}
const enc = s => { const i = 'abcdefgh'.indexOf(s[0]) + 8 * (s[1] - 1); return 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[i]; };
const w = t => Object.entries(t).map(([u, x]) => { const k = w(x); return enc(u) + enc(u.slice(2)) + (k ? `(${k})` : ''); }).join('');
const o = w(T); fs.writeFileSync(__dirname + '/../src/data/book.txt', o); console.log(n, '수,', o.length, '바이트');
