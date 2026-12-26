/* 한 판이 끝난 뒤의 총평. 내 실수를 종류로 나눠 세고, 여러 판에서 되풀이되는 것 하나를 고른다. 문장은 모두 계산 결과로 만든다 */
const Report = (() => {
  const { Pos, from, to } = Chess, V = [0, 1, 3, 3, 5, 9, 0], KEEP = 12, NEAR = 8;
  const CAT = {
    step: ['잡히는 칸으로 옮기기', '옮긴 기물이 그 자리에서 바로 잡혔어요.', '손을 떼기 전에 "이 칸을 상대가 잡을 수 있나?"를 한 번만 물어보세요.', 'value'],
    leave: ['공격받는 기물 놔두기', '이미 공격받고 있는 기물을 두고 다른 수를 뒀어요.', '상대가 둘 때마다 내 수를 찾기 전에 "방금 저 수가 뭘 노리지?"부터 보세요.', 'value'],
    guard: ['지키던 기물 빼기', '옮긴 기물이 지키거나 막아주던 다른 기물이 잡혔어요.', '기물을 들기 전에 "얘가 지금 지키고 있는 게 있나?"를 확인하세요.', 'pin'],
    trade: ['손해 보는 교환', '잡고 나서 더 비싼 것을 잃었어요.', '잡기 전에 서로 몇 번 잡는지 끝까지 세어 보세요. 폰 1, 나이트와 비숍 3, 룩 5, 퀸 9예요.', 'value'],
    fork: ['다음 한 수를 못 보기', '바로 잡히지는 않았지만, 상대의 다음 수에 기물을 잃게 됐어요.', '두기 전에 "이다음 상대가 체크하거나 둘을 한꺼번에 공격할 수 있나?"를 떠올려 보세요.', 'fork'],
    miss: ['잡을 기회 놓치기', '기물을 딸 수 있었는데 다른 수를 뒀어요.', '내 차례마다 체크, 잡는 수, 공격하는 수를 이 순서로 먼저 훑어보세요.', 'fork'],
    king: ['킹 위험 못 보기', '상대가 외통으로 갈 수 있게 됐어요.', '상대 퀸이나 룩이 킹 쪽으로 오면 하던 일을 멈추고, 받을 수 있는 체크부터 확인하세요.', 'back'],
    castle: ['캐슬링 미루기', '킹이 가운데에 오래 남아 있었어요.', '열 번째 수가 되기 전에 캐슬링하는 걸 목표로 두세요.', 'castle'],
    dev: ['기물 늦게 꺼내기', '열 수를 두는 동안 나이트와 비숍이 절반 넘게 제자리에 있었어요.', '초반에는 같은 기물을 두 번 움직이기보다 안 나온 기물을 하나 더 꺼내세요.', 'castle'],
    plan: ['방향이 아쉬운 수', '기물을 바로 내준 건 아니지만 승률이 크게 떨어졌어요.', '', ''],
  };
  /* 난이도: 1은 판을 한 번 훑으면 보이는 실수, 2는 한 수 앞을 봐야 보이는 실수, 3은 더 깊은 계산. 레이팅에 맞는 것까지만 고친다 */
  const tier = r => r < 900 ? 1 : r < 1300 ? 2 : 3, OLD = { step: 1, leave: 1, trade: 1, guard: 2, fork: 2, king: 2, miss: 2, plan: 3 };
  const lvOf = x => x.e ?? OLD[x.c], fits = (g, x) => x.c !== 'plan' && lvOf(x) <= (g.tier || 1) + 1; // 한 단계 위까지는 다루되, 고를 때 가볍게 친다
  function hang(p, t) { // t 쪽 기물 가운데 지금 그냥 잡히거나 더 싼 기물에 잡히는 것(폰은 빼고)
    const q = new Pos(p.fen()); q.t = -t; q.ep = 0; if (q.inCheck(t)) return []; const S = new Set();
    for (const m of q.legal()) { const s = to(m), v = V[q.b[s] * t] || 0; if (v >= 3 && q.b[s] !== 99 && (!q.attacked(s, t) || V[Math.abs(q.b[from(m)])] < v)) S.add(s); } return [...S];
  }
  function hard(c, f, r) {
    const ln = r.lk.ln, me = ln[0].t, lost = -Coach.outcome(ln.slice(0, 4), me).gain;
    if (c === 'king') { const n = 10000 + r.lk.cp; return n <= 1 ? 1 : n <= 2 ? 2 : 3; }
    if (c === 'miss') { const b = r.best, p = new Pos(f), m = p.parse(b.uci), v = V[b.ln[0].cap] || 0; if (b.cp >= 9998) return 1; if (b.cp > 9000) return b.cp >= 9998 - 1 ? 2 : 3; if (v >= 3 && (!p.attacked(to(m), -me) || V[Math.abs(p.b[from(m)])] < v)) return 1; return v || Coach.outcome(b.ln.slice(0, 3), me).gain >= 2 ? 2 : 3; }
    if (c === 'leave' || c === 'step' || c === 'trade') { const [z, a, b] = ln, q = new Pos(f); q.make(q.parse(z.uci)); const by = a ? Math.abs(q.b[q.sq(a.uci.slice(0, 2))]) : 0, now = a?.cap ? V[a.cap] - (b?.cap && b.uci.slice(2, 4) === a.uci.slice(2, 4) ? V[by] : 0) - (z.cap ? V[z.cap] : 0) : 0; return Math.max(lost, now) >= 2 ? 1 : 2; }
    if (c === 'guard') return 2; return c === 'fork' && lost >= 2 ? 2 : 3;
  }
  /* 내 수와 더 좋은 수의 뒤 수순(아홉 수까지). 총평에서 득실을 세는 데 쓴다 */
  const lines = r => ({ l: r.lk.ln.slice(0, 9).map(x => x.uci), k: r.best.ln.slice(0, 9).map(x => x.uci) });
  function tally(f, L) { // 이어지는 잡고 잡히기를 하나씩 센다. 사이에 체크 같은 조용한 수가 끼어도, 아직 되잡을 게 남아 있으면 끝까지 센다
    const p = new Pos(f), me = p.t, S = []; let sum = 0, last = -1;
    const left = t => { if (last < 0) return false; const q = new Pos(p.fen()); q.t = t; q.ep = 0; return !q.inCheck(-t) && Math.sign(q.b[last]) === -t && q.legal().some(m => to(m) === last && (!q.attacked(last, -t) || V[Math.abs(q.b[from(m)])] < V[Math.abs(q.b[last])])); };
    let ok = true;
    for (const [i, u] of L.entries()) {
      const m = p.parse(u); if (!m) break; const cap = Math.abs(p.b[to(m)]) % 7 || (Math.abs(p.b[from(m)]) === 1 && u[0] !== u[2] ? 1 : 0), v = (V[cap] || 0) + (u[4] ? V[' pnbrqk'.indexOf(u[4])] - 1 : 0);
      if (i && !v && !left(p.t) && !left(-p.t)) break; const s = p.t === me ? v : -v; sum += s; S.push([p.san(m), s, p.t === me]); p.make(m); if (v) last = to(m); if (i === L.length - 1) ok = !left(p.t);
    }
    while (S.length > 1 && !S.at(-1)[1]) S.pop();
    return { S, sum, ok, end: p.end() === 'mate' };
  }
  function kind(f, u, r) { // 이 실수가 어떤 종류인지
    const p = new Pos(f), me = p.t, m = p.parse(u), ln = r.lk.ln, a = ln[1], o = Coach.outcome(ln.slice(0, 6), me).gain;
    if (r.lk.cp < -9000) return 'king'; if (r.best.cp > 9000) return 'miss';
    if (/^기회를/.test(r.why)) return 'miss'; if (o > -2 && !/잡을 수 있어요/.test(r.why)) return 'plan'; // 화면에 보이는 설명과 분류를 맞춘다
    if (!a?.cap) return 'fork'; const s = p.sq(a.uci.slice(2, 4));
    if (s === to(m)) return ln[0].cap ? 'trade' : 'step';
    const x = Math.abs(p.b[s]), by = Math.abs(p.b[p.sq(a.uci.slice(0, 2))]); if (!x || x > 6) return 'fork';
    return p.attacked(s, -me) && (!p.attacked(s, me) || V[by] < V[x]) ? 'leave' : 'guard';
  }
  async function scan(an, g, tell = () => { }) {
    const F = g.fens, U = g.ucis, me = g.side, st = g.from || 0, ev = [], cap = v => Math.max(-1000, Math.min(1000, v)), M = [], w = [];
    for (let i = 0; i < F.length; i++) {
      tell(i / F.length * .8); const p = new Pos(F[i]), e = p.end(); let c = 0; if (e === 'mate') c = -10000; else if (!e) { const r = await an(F[i], { n: 1, ms: 160 }); c = r?.[0]?.cp ?? 0; }
      ev[i] = p.t === me ? c : -c; w[i] = Math.round(ev[i] <= -10000 ? 0 : ev[i] >= 10000 ? 100 : Coach.win(ev[i]));
    }
    let seen = 0, got = 0, best = 0; const drop = i => Coach.win(cap(ev[i])) - Coach.win(cap(ev[i + 1]));
    const L = []; for (let i = st; i < U.length; i++) { const mine = new Pos(F[i]).t === me; if (mine && drop(i) >= 8) L.push(i); if (!mine && drop(i) <= -10 && i + 1 < U.length) { seen++; if (drop(i + 1) < 5) { got++; best = Math.max(best, -drop(i)); } } }
    for (const [n, i] of L.entries()) {
      tell(.8 + n / L.length * .2); const r = await Coach.rate(an, F[i], U[i], 300); if (!r || r.k < 3) continue; const p = new Pos(F[i]);
      const c = kind(F[i], U[i], r); M.push({ i, c, e: hard(c, F[i], r), a: r.lk.ln[1]?.uci || '', d: Math.round(Math.min(60, r.before - r.after)), n: p.full, san: g.sans[i], f: F[i], u: U[i], b: r.best.uci, w: [Math.round(r.before), Math.round(r.after)], y: r.why, ...lines(r) });
    }
    const ch = { leave: [0, 0], miss: [0, 0] }; // 공격받은 차례와 잡을 기회가 온 차례를 몇 번 잘 넘겼나
    for (let i = st; i < U.length; i++) { const p = new Pos(F[i]); if (p.t !== me || p.inCheck()) continue; for (const [k, t] of [['leave', me], ['miss', -me]]) if (hang(p, t).length) { ch[k][0]++; if (drop(i) < 8) ch[k][1]++; } }
    const ac = { o: [0, 0], m: [0, 0], e: [0, 0] }; // 구간별 정확도. 승률을 덜 깎을수록 100에 가깝다(lichess와 같은 식)
    for (let i = st; i < U.length; i++) { const p = new Pos(F[i]); if (p.t !== me) continue; const f = Chess.phase(p), k = f <= 9 ? 'e' : p.full <= 10 && f >= 20 ? 'o' : 'm', d = Math.max(0, drop(i)); ac[k][0] += Math.max(0, Math.min(100, 103.1668 * Math.exp(-.04354 * d) - 3.1669)); ac[k][1]++; }
    for (const k in ac) ac[k][0] = Math.round(ac[k][0]);
    const H = [], home = me > 0 ? ['b1', 'g1', 'c1', 'f1'] : ['b8', 'g8', 'c8', 'f8'], mine = U.map((u, i) => i).filter(i => new Pos(F[i]).t === me), cs = mine.find(i => g.sans[i].startsWith('O')), full = F[0].startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
    if (full && !st) {
      const at = i => new Pos(F[i]), t = mine[13]; if (t != null && (cs == null || cs > t) && at(t).b.some(x => x === -5 * me)) H.push('castle');
      const q = mine[10] != null && at(mine[10]); if (q && home.filter((s, i) => q.b[q.sq(s)] === me * (i < 2 ? 2 : 3)).length > 2) H.push('dev');
    }
    const gd = await shine(an, g, w).catch(() => undefined);
    return { id: g.id, t: Date.now(), gd, side: me, lvl: g.lvl, r: g.r ?? null, n: mine.length, len: U.length, w, m: M, h: H, cs: cs == null ? 0 : new Pos(F[cs]).full, seen, got, ch, ac, tier: tier(g.elo ?? 800) };
  }
  /* 가장 잘한 한 수: 내가 둔 좋은 수 가운데 다른 수와 차이가 가장 큰 것. 어쩔 수 없이 둔 수나 되잡기는 가볍게 친다.
     w는 국면마다 내 승률(%). 후보를 여덟 개까지 추려서 두 번째로 좋은 수와 견준다 */
  async function shine(an, g, w) {
    const F = g.fens, U = g.ucis, me = g.side, C = [];
    for (let i = g.from || 0; i < U.length; i++) {
      const p = new Pos(F[i]); if (p.t !== me || w[i + 1] < w[i] - 3 || w[i + 1] < 8) continue; const m = p.parse(U[i]), L = p.legal(); if (!m || L.length < 2) continue;
      const cap = Math.abs(p.b[to(m)]) % 99, by = Math.abs(p.b[from(m)]), back = i > 0 && cap && U[i - 1].slice(2, 4) === U[i].slice(2, 4) && new Pos(F[i - 1]).b[to(m)] !== 0, danger = hang(p, me).length > 0, free = cap && !p.attacked(to(m), -me); p.make(m);
      const mate = p.end() === 'mate', chk = p.inCheck(), give = !mate && by > 1 && p.attacked(to(m), -me) && !p.attacked(to(m), me) && V[by] - V[cap] >= 2 && by < 6; p.undo();
      const k = (back ? .35 : 1) * (L.length < 4 ? .4 : 1) * (p.full <= 4 ? .3 : 1) * (give ? 1.6 : !cap && !chk ? 1.25 : free ? .85 : 1);
      const luck = i > 0 ? Math.max(0, w[i] - w[i - 1]) : 0; C.push({ i, k, mate, give, danger, back, pre: k * (luck + (danger ? 14 : 0) + (chk ? 8 : 0) + (cap ? 6 : 0) + (give ? 14 : 0) + (mate ? 12 : 0) + (w[i] > 15 && w[i] < 90 ? 6 : 0) + 1) });
    }
    const judge = async (c, ms) => { const r = await an(F[c.i], { n: 3, ms }), u = U[c.i], o = r.filter(x => x.pv[0] !== u)[0], x = r.find(x => x.pv[0] === u); if (!o || !x) return 0; c.v = Coach.win(x.cp); c.o = Coach.win(o.cp); c.s = o.pv[0]; c.cp = x.cp; c.l = x.pv.slice(0, 9); c.gap = c.v - c.o; return c.sc = c.k * Math.max(0, c.gap); };
    C.sort((a, b) => b.pre - a.pre); const T = C.slice(0, 8); for (const c of T) await judge(c, 200); T.sort((a, b) => (b.sc || 0) - (a.sc || 0));
    const out = c => ({ i: c.i, n: new Pos(F[c.i]).full, san: g.sans[c.i], f: F[c.i], u: U[c.i], s: c.s, l: c.l, cp: c.cp, w: [Math.round(c.v), Math.round(c.o)], top: c.gap >= 20 && !c.back && c.k >= .8 ? 1 : 0, give: c.give ? 1 : 0, dg: c.danger ? 1 : 0 });
    const Q = T.slice(0, 3).filter(c => c.sc > 0); for (const c of Q) if (c.sc >= 2 && await judge(c, 700) >= 2) return out(c);
    const c = Q.find(c => c.l && w[c.i + 1] >= 20); if (c) return out(c); // 뚜렷하게 빛난 수가 없으면 그중 나은 수를 고른다
    return null;
  }
  const count = (g, c) => g.m.filter(x => x.c === c && fits(g, x)).length + (g.h.includes(c) ? 1 : 0);
  const pick = (L, no) => { // 최근 판일수록 무겁게, 승률을 많이 깎은 것부터
    const s = {}, n = {}, new2 = c => L.slice(-3).some(g => count(g, c)); L.slice(-NEAR).reverse().forEach((g, a) => { const k = .85 ** a; for (const x of g.m) if (fits(g, x)) { s[x.c] = (s[x.c] || 0) + x.d * k * (lvOf(x) <= (g.tier || 1) ? 1 : .35); n[x.c] = (n[x.c] || 0) + 1; } for (const c of g.h) { s[c] = (s[c] || 0) + 9 * k; n[c] = (n[c] || 0) + 1; } });
    return Object.keys(s).filter(c => c !== no && new2(c)).sort((a, b) => s[b] * (n[b] > 1 ? 1.5 : 1) - s[a] * (n[a] > 1 ? 1.5 : 1))[0] || null;
  };
  function focus(L) { // 하나를 정하면 두 판 연속 안 나올 때까지 붙든다. 기록에서 매번 다시 계산하므로 기기가 달라도 같다
    let c = null, ok = 0, done = null; L.forEach((g, i) => { done = null; if (c) { ok = count(g, c) ? 0 : ok + 1; if (ok >= 2) { done = c; c = null; } else if (L.slice(0, i + 1).reduce((a, x) => a + count(x, c), 0) < 2) { const z = pick(L.slice(0, i + 1)); if (z !== c) { c = z; ok = 0; } } } if (!c) { c = pick(L.slice(0, i + 1), done); ok = 0; } }); return { c, done, ok };
  }
  function story(g) { // 판 전체를 한마디로
    const my = [...g.m].sort((a, b) => b.d - a.d)[0], hi = Math.max(...g.w.slice(4), my ? my.w[0] : 0), lo = Math.min(...g.w.slice(4), 100);
    if (g.r === 1) return lo < 30 ? '뒤집어서 이겼어요' : !g.m.length ? '깔끔하게 이겼어요' : lo >= 45 ? '내내 앞서서 이겼어요' : '엎치락뒤치락 끝에 이겼어요';
    if (g.r === .5) return hi >= 85 ? '이길 판을 비겼어요' : '팽팽하게 비겼어요'; if (g.r !== 0) return '끝난 판이에요';
    return hi >= 75 ? '앞서던 판을 놓쳤어요' : my?.d >= 25 ? '한 수에 기울었어요' : '조금씩 밀려서 졌어요';
  }
  const good = g => g.cs && g.cs <= 9 ? `${g.cs}수 만에 캐슬링해서 킹을 일찍 숨겼어요.` : g.n >= 15 && !g.m.length ? '승률을 크게 깎은 수가 하나도 없었어요.' : g.n >= 10 && !g.m.some(x => x.n <= 10) ? '첫 열 수를 큰 실수 없이 뒀어요.' : g.seen > 1 && g.got === g.seen ? '상대 실수를 하나도 놓치지 않았어요.' : '';
  return { CAT, lines, tally, fits, tier, hang, hard, KEEP, NEAR, scan, kind, count, focus, story, good, shine };
})();
