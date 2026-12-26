/* 전술 문제마다 답으로 인정할 다른 수를 찾는다. node bench/alts.js <몫> <나머지> <결과 파일> (엔진은 SF 환경변수의 sf.js) */
const C = require('../src/engine.js'), fs = require('fs'), sf = require(process.env.SF)(), [, , M, R, OUT] = process.argv;
const D = require('../src/data/drills.json'), T = [0, 1, 2].flatMap(i => require(`../src/data/tac_${i}.json`)), win = c => 100 / (1 + Math.exp(-0.00368208 * Math.max(-2000, Math.min(2000, c)))), J = [];
for (const k in D) if (k !== 'm1') for (const z of D[k]) { if (k === 'safe') { J.push({ id: z.i, k, n: 0, f: z.f, best: z.ok.split(' ') }); continue; } const p = new C.Pos(z.f); z.m.split(' ').forEach((u, n) => { if (n % 2) J.push({ id: z.i, k, n, f: p.fen(), best: [u] }); p.make(p.parse(u)); }); }
T.forEach((z, i) => { const p = new C.Pos(z.f); z.m.forEach((u, n) => { if (n % 2 === 0) J.push({ id: 't:' + z.f, k: 'tac', n, f: p.fen(), best: [u] }); p.make(p.parse(u)); }); });
(async () => {
  const have = new Set(fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').trim().split('\n').filter(Boolean).map(l => { const x = JSON.parse(l); return x.id + x.n; }) : []);
  for (const [i, j] of J.entries()) { if (i % M != R || have.has(j.id + j.n)) continue; const n = new C.Pos(j.f).legal().length, r = await sf.go(j.f, 'depth 18 movetime 4000', Math.min(8, n)); fs.appendFileSync(OUT, JSON.stringify({ ...j, r: r.filter(Boolean).map(x => [x.pv.split(' ')[0], x.cp]) }) + '\n'); }
  console.log('끝', J.length); process.exit();
})();
