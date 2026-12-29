/* 한 판이 끝난 뒤의 총평. 내 실수를 종류로 나눠 세고, 여러 판에서 되풀이되는 것 하나를 고른다. 문장은 모두 계산 결과로 만든다 */
const Report = (() => {
  const { Pos, from, to } = Chess, V = [0, 1, 3, 3, 5, 9, 0], KEEP = 12, NEAR = 8;
  const CAT = {
    step: ['위험한 칸으로 이동', '이동한 기물이 바로 잡힘', '이동 전 그 칸의 상대 공격 확인', 'value'],
    leave: ['공격받은 기물 방치', '공격받는 기물을 두고 다른 수', '상대 수마다 새로 공격받는 기물 확인', 'value'],
    guard: ['지키던 기물 이동', '다른 기물의 방어가 풀림', '이동 전 지금 지키는 기물 확인', 'pin'],
    trade: ['손해 보는 교환', '더 가치 있는 기물을 잃은 교환', '교환 전 점수 계산: 폰 1, 나이트와 비숍 3, 룩 5, 퀸 9', 'value'],
    fork: ['상대 전술 놓침', '상대 전술에 기물 손실', '두기 전 상대의 체크와 포크 확인', 'fork'],
    miss: ['놓친 기회', '기물 이득이나 체크메이트를 놓침', '내 차례마다 체크와 잡기 먼저 확인', 'fork'],
    king: ['메이트 위협 놓침', '상대에게 체크메이트 허용', '킹 근처 퀸과 룩의 체크 먼저 확인', 'back'],
    castle: ['늦은 캐슬링', '중앙에 오래 남은 킹', '10수 안에 캐슬링', 'castle'],
    dev: ['늦은 전개', '10수까지 제자리인 나이트와 비숍', '안 움직인 기물부터 전개', 'castle'],
    plan: ['부정확한 수', '기물 손실 없이 승률 하락', '', ''],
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
  function tally(f, L, deep = 0) { // deep: 조용히 노리는 수로 시작하는 전술이면 기물을 잡는 데까지 몇 번째 수인지. 체크와 그 응수도 이어서 센다
    // 이어지는 잡고 잡히기를 하나씩 센다. 사이에 체크 같은 조용한 수가 끼어도, 아직 되잡을 게 남아 있으면 끝까지 센다
    const p = new Pos(f), me = p.t, S = []; let sum = 0, last = -1;
    const left = t => { if (last < 0) return false; const q = new Pos(p.fen()); q.t = t; q.ep = 0; return !q.inCheck(-t) && Math.sign(q.b[last]) === -t && q.legal().some(m => to(m) === last && (!q.attacked(last, -t) || V[Math.abs(q.b[from(m)])] < V[Math.abs(q.b[last])])); };
    let ok = true;
    for (const [i, u] of L.entries()) {
      const m = p.parse(u); if (!m) break; const cap = Math.abs(p.b[to(m)]) % 7 || (Math.abs(p.b[from(m)]) === 1 && u[0] !== u[2] ? 1 : 0), v = (V[cap] || 0) + (u[4] ? V[' pnbrqk'.indexOf(u[4])] - 1 : 0);
      const chk = p.inCheck() || (p.make(m), [p.inCheck(), p.undo()][0]); if (i > deep && !v && !left(p.t) && !left(-p.t) && !(chk && i < 6)) break; const s = p.t === me ? v : -v; sum += s; S.push([p.san(m), s, p.t === me]); p.make(m); if (v) last = to(m); if (i === L.length - 1) ok = !left(p.t);
    }
    while (S.length > 1 && !S.at(-1)[1]) S.pop();
    return { S, sum, ok, end: p.end() === 'mate' };
  }
  /* 기물 손실 없이 나빠진 수의 이유. reply: 내 수 다음 상대의 가장 좋은 답이 하는 일, follow: 좋은 수에 이어서 잡는 기물.
     계산한 수순에서 판으로 확인되는 것만 말하고, 뚜렷한 것이 없으면 빈 문자열 */
  const at = (p, s) => `${p.name(s)} ${Coach.KO[Math.abs(p.b[s])]}`, and = L => L.map((x, i) => i < L.length - 1 ? x + (Coach.eul(x).endsWith('을') ? '과' : '와') : x).join(' ');
  function hits(p, s) { // s칸 기물이 공격하는 것 가운데 더 비싸거나 지켜지지 않은 기물(킹은 빼고)
    const t = Math.sign(p.b[s]), a = Math.abs(p.b[s]), q = new Pos(p.fen()); q.t = t; q.ep = 0; return [...new Set(q.gen(true).filter(m => from(m) === s).map(to))].filter(x => { const v = Math.abs(q.b[x]); return v && v < 6 && (V[v] > V[a] || !p.attacked(x, -t)); });
  }
  /* s칸 기물이 묶은 것: [묶인 칸, 그 뒤의 더 비싼 기물이나 킹의 칸] */
  function pins(p, s) {
    const t = Math.sign(p.b[s]), a = Math.abs(p.b[s]), D = a === 3 ? [-11, -9, 9, 11] : a === 4 ? [-10, -1, 1, 10] : a === 5 ? [-11, -10, -9, -1, 1, 9, 10, 11] : [], O = [];
    for (const d of D) { let x = s + d; while (!p.b[x]) x += d; if (p.b[x] === 99 || Math.sign(p.b[x]) === t || Math.abs(p.b[x]) < 2 || Math.abs(p.b[x]) > 5) continue; let y = x + d; while (!p.b[y]) y += d; if (p.b[y] === 99 || Math.sign(p.b[y]) === t) continue; const v = Math.abs(p.b[y]); if (v === 6 || V[v] > V[Math.abs(p.b[x])]) O.push([x, y]); }
    return O;
  }
  const guards = (p, s, t) => { const q = new Pos(p.fen()); q.b[s] = -t; q.t = t; q.ep = 0; return new Set(q.gen(true).filter(m => to(m) === s).map(from)); }; // s칸을 지키는 t 쪽 기물
  /* {bad: 내 수의 문제, keep: 좋은 수라면 그 문제를 어떻게 피하는지} */
  function why(f, L, K = []) {
    const none = { bad: '', keep: '' }; if (!L?.[1]) return none; const p0 = new Pos(f), me = p0.t, p = new Pos(f), m0 = p.parse(L[0]), took = V[Math.abs(p.b[to(m0)]) % 99] || 0; p.make(m0); const m = p.parse(L[1]); if (!m) return none;
    const cap = Math.abs(p.b[to(m)]) % 99, c = cap && at(p, to(m)), san = p.san(m), by = V[Math.abs(p.b[from(m)])], v = V[cap] || 0, back = L[1].slice(2, 4) === L[0].slice(2, 4), after = new Pos(p.fen()); p.make(m);
    const net = v - (p.attacked(to(m), me) ? by : 0), lost = v > 1 && (back ? net - took : net) >= 1, h = hits(p, to(m)), pn = pins(p, to(m)), o = [], z0 = K[0] && new Pos(f), n0 = z0 && (z0.make(z0.parse(K[0])), z0.parse(L[1]));
    if (n0) z0.make(n0); const fresh = pn.filter(([x, y]) => !n0 || !pins(z0, to(n0)).some(q => q[0] === x && Math.abs(z0.b[q[1]]) === Math.abs(p.b[y]))); // 좋은 수였다면 없었을 핀
    // 상대의 답을 되잡으면서 더 비싼 기물을 내주는지: 핀에 걸린 퀸을 룩과 바꾸는 경우 같은 것
    const sq = L[1].slice(2, 4), mine = L[2]?.slice(2, 4) === sq && L[3]?.slice(2, 4) === sq ? Math.abs(p.b[p.sq(L[2].slice(0, 2))]) : 0, swap = mine && V[mine] - by - v >= 2 ? `${Coach.KO[mine]}${Coach.eul(Coach.KO[mine]).endsWith('을') ? '과' : '와'} ${Coach.KO[Math.abs(p.b[to(m)])]} 교환` : '';
    // 내가 움직이면서 지키던 것을 놓았는지: 상대의 답이 노리는 기물 가운데
    const aim = [...new Set([...(cap ? [to(m)] : []), ...h, ...pn.map(x => x[0])])], G = aim.filter(s => s !== to(m0) && Math.abs(p0.b[s]) > 1 && Math.sign(p0.b[s]) === me && guards(p0, s, me).has(from(m0)) && !guards(after, s, me).has(to(m0)));
    // 좋은 수를 두어도 똑같이 받는 공격이면 이유가 아니다
    if (!lost && !G.length && !fresh.length && !swap && K[0]) { const z = new Pos(f); z.make(z.parse(K[0])); const n = z.parse(L[1]); if (n) { z.make(n); const y = [...hits(z, to(n)), ...pins(z, to(n)).map(x => x[0])]; if (aim.every(x => y.includes(x))) return none; } }
    if (san.includes('#')) return { bad: `상대 ${san}, 체크메이트`, keep: '' };
    const big = h.some(x => Math.abs(p.b[x]) > 1), H = h.filter(x => !pn.some(y => y[0] === x));
    if (c && lost) o.push(`${c} 잡기`); if (H.length && (big || h.length > 1)) o.push(`${and(H.map(x => at(p, x)))} 공격`); if (pn.length && !lost) o.push(`${at(p, pn[0][0])}${Coach.eul(Coach.KO[Math.abs(p.b[pn[0][0]])]).slice(-1)} ${at(p, pn[0][1])}에 핀`);
    if (swap && !lost) o.push(swap); if (!o.length) return none; const g = G[0] && `${at(p0, from(m0))}의 ${p0.name(G[0])} 방어 풀림`; let keep = '';
    if (K[0]) { const z = new Pos(f), n = z.parse(K[0]), run = aim.includes(from(n)); z.make(n); const e = G.find(s => z.b[s] === p0.b[s] && guards(z, s, me).has(from(m0))); keep = e ? `${at(p0, e)} 방어 유지` : run ? `상대 ${san}의 공격을 미리 피하기` : fresh.length && z.b[fresh[0][0]] === p.b[fresh[0][0]] ? `${at(p, fresh[0][0])}${Coach.iga(Coach.KO[Math.abs(p.b[fresh[0][0]])]).slice(-1)} 묶이지 않음` : ''; }
    return { bad: `상대 ${san}, ${p.inCheck() ? '체크, ' : ''}${o.join(', ')}${g ? `. ${g}` : ''}`, keep };
  }
  const reply = (f, L, K) => why(f, L, K).bad;
  function follow(f, K) {
    if (!K?.[2]) return ''; const p = new Pos(f), m = p.parse(K[0]); p.make(m); const ok = p.inCheck() || hits(p, to(m)).length, r = p.parse(K[1]); if (!ok || !r) return ''; p.make(r); const n = p.parse(K[2]); if (!n) return '';
    const v = Math.abs(p.b[to(n)]) % 99, by = Math.abs(p.b[from(n)]); if (V[v] < 3 || K[1].slice(2, 4) === K[2].slice(2, 4) || K[3]?.slice(2, 4) === K[2].slice(2, 4) && V[by] >= V[v]) return ''; return `이어서 ${Coach.ro(p.san(n))} ${at(p, to(n))} 잡기`;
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
    const gd = await shine(an, g, w).catch(() => undefined), sl = await slide(an, g, w, M).catch(() => undefined);
    return { id: g.id, t: Date.now(), gd, sl, side: me, lvl: g.lvl, r: g.r ?? null, n: mine.length, len: U.length, w, m: M, h: H, cs: cs == null ? 0 : new Pos(F[cs]).full, seen, got, ch, ac, tier: tier(g.elo ?? 800) };
  }
  /* 가장 잘한 한 수: 내가 둔 좋은 수 가운데 다른 수와 차이가 가장 큰 것. 어쩔 수 없이 둔 수나 되잡기는 가볍게 친다.
     w는 포지션마다 내 승률(%). 후보를 여덟 개까지 추려서 두 번째로 좋은 수와 견준다 */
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
  /* 서서히 나빠진 구간: 큰 실수 하나가 아니라 내 수 여러 개가 조금씩 승률을 깎은 곳.
     한 수가 절반 넘게 깎았으면 그건 '승부를 가른 한 수'라서 뺀다. 고른 뒤 양 끝과 많이 깎은 수를 더 깊게 다시 본다 */
  async function slide(an, g, w, M) {
    const F = g.fens, U = g.ucis, me = g.side, I = U.map((u, i) => i).filter(i => i >= (g.from || 0) && new Pos(F[i]).t === me), ds = i => Math.max(0, w[i] - w[i + 1]); let top = null;
    for (const [x, a] of I.entries()) for (let y = x + 2; y < I.length && I[y] - a <= 24; y++) {
      const b = I[y], D = w[a] - w[b + 1], N = I.slice(x, y + 1), d = N.map(ds), big = Math.max(...d); if (D < 15 || big > D * .5 || big >= 20 || ds(a) < 2 || ds(b) < 2 || d.filter(v => v >= 3).length < 3 || d.reduce((p, v) => p + v, 0) < D * .6) continue;
      const W = w.slice(a, b + 2); if (Math.max(...W) > w[a] + 3 || Math.min(...W) < w[b + 1] - 2 || M.some(z => z.i >= a && z.i <= b && z.d > D * .55)) continue;
      const sc = D - N.length * 1.5; if (!top || sc > top.sc) top = { a, b, N, sc };
    }
    if (!top) return null; const { a, b, N } = top, at = async i => { const q = new Pos(F[i]), e = q.end(); if (e) return e === 'mate' ? (q.t === me ? 0 : 100) : 50; const c = (await an(F[i], { n: 1, ms: 500 }))[0].cp; return Coach.win(q.t === me ? c : -c); };
    const w0 = await at(a), w1 = await at(b + 1); if (w0 - w1 < 12) return null;
    const m = []; for (const i of [...N].sort((p, q) => ds(q) - ds(p)).slice(0, 4)) {
      const r = await Coach.rate(an, F[i], U[i], 300); if (!r || r.before - r.after < 2.5 || r.best.uci === U[i]) continue; const p = new Pos(F[i]), z = p.parse(r.best.uci);
      m.push({ i, n: p.full, san: g.sans[i], b: p.san(z), d: Math.round(r.before - r.after), y: r.why && !/더 좋았어요/.test(r.why) ? r.why : Coach.phrase(p, z), k: r.why && !/더 좋았어요/.test(r.why) ? 1 : 0 });
    }
    m.sort((p, q) => q.d - p.d).splice(3); if (m.length < 2 || m[0].d > (w0 - w1) * .7) return null; m.sort((p, q) => p.i - q.i);
    return { a, b, n: [new Pos(F[a]).full, new Pos(F[b]).full], w: [Math.round(w0), Math.round(w1)], f: [F[a], F[b + 1]], m, t: drift(F, U, me, a, b, N) };
  }
  /* 그 구간의 처음과 끝을 견줘 실제로 달라진 것만 말한다. [달라진 점, 다음에 할 일] */
  function drift(F, U, me, a, b, N) {
    const p = new Pos(F[a]), q = new Pos(F[b + 1]), T = [], end = U[b + 1]?.slice(2, 4) === U[b].slice(2, 4) ? new Pos(F[b + 2]) : q, mat = x => x.b.reduce((v, c) => c && Math.abs(c) < 7 ? v + V[Math.abs(c)] * Math.sign(c) * me : v, 0);
    const lost = mat(p) - mat(end); if (lost > 0) T.push([`기물 ${lost}점 손실`, '상대 수마다 새로 공격받는 기물 확인']);
    const home = (x, t) => (t > 0 ? ['b1', 'g1', 'c1', 'f1'] : ['b8', 'g8', 'c8', 'f8']).filter((z, i) => x.b[x.sq(z)] === t * (i < 2 ? 2 : 3)).length, hm = home(q, me), ho = home(q, -me);
    if (q.full <= 18 && hm >= 2 && hm > ho) T.push([`제자리인 나이트와 비숍 ${hm}개, 상대 ${ho}개`, '안 움직인 기물부터 전개']);
    const go = {}; let at = null; for (const i of N) { const u = U[i], f = u.slice(0, 2), z = go[f] || { c: 0, k: Math.abs(new Pos(F[i]).b[p.sq(f)]) }; delete go[f]; z.c++; go[u.slice(2, 4)] = z; if (z.k > 1 && z.k < 6 && (!at || z.c > at.c)) at = z; }
    if (at && at.c >= 3 && at.c * 2 >= N.length) T.push([`${N.length}수 중 ${at.c}수가 같은 ${Coach.KO[at.k]}`, '가장 덜 움직인 기물 활용']);
    const kp = x => x.b.indexOf(6 * me), sh = x => { const k = kp(x), d = x.sq('a8') < x.sq('a1') ? -10 * me : 10 * me; let c = 0; for (const z of [-1, 0, 1]) if (x.b[k + d + z] === me || x.b[k + 2 * d + z] === me) c++; return c; };
    if (Chess.phase(q) > 9 && kp(p) === kp(q) && 'abcgh'.includes(q.name(kp(q))[0]) && sh(p) - sh(q) >= 1 && sh(q) <= 1) T.push([`킹 앞 폰 ${sh(p)}개 → ${sh(q)}개`, '킹 앞 폰 유지']);
    const mob = (x, t) => { const z = new Pos(x.fen()); z.t = t; z.ep = 0; return z.inCheck(t) ? null : z.legal().length; }, m0 = mob(p, me), m1 = mob(q, me), o0 = mob(p, -me), o1 = mob(q, -me);
    if (m0 && m1 && o0 && o1 && Chess.phase(q) > 9 && (m0 - m1) + (o1 - o0) >= 12 && m1 < o1) T.push([m0 - m1 >= 3 ? `둘 수 있는 수 ${m0} → ${m1}, 상대 ${o1}` : `상대가 둘 수 있는 수 ${o0} → ${o1}`, '가장 덜 움직인 기물을 더 좋은 칸으로']);
    const pw = N.filter(i => Math.abs(new Pos(F[i]).b[p.sq(U[i].slice(0, 2))]) === 1 && U[i][0] === U[i][2]).length; if (Chess.phase(q) > 9 && pw >= 3 && pw * 5 >= N.length * 3) T.push([`${N.length}수 중 폰 이동 ${pw}수`, '폰보다 기물 먼저']);
    if (lost === 1) T.push(T.shift()); // 폰 하나 차이는 다른 까닭이 있으면 뒤로
    return T.slice(0, 2);
  }
  const count = (g, c) => g.m.filter(x => x.c === c && fits(g, x)).length + (g.h.includes(c) ? 1 : 0);
  const pick = (L, no) => { // 최근 판일수록 무겁게, 승률을 많이 깎은 것부터
    const s = {}, n = {}, new2 = c => L.slice(-3).some(g => count(g, c)); L.slice(-NEAR).reverse().forEach((g, a) => { const k = .85 ** a; for (const x of g.m) if (fits(g, x)) { s[x.c] = (s[x.c] || 0) + x.d * k * (lvOf(x) <= (g.tier || 1) ? 1 : .35); n[x.c] = (n[x.c] || 0) + 1; } for (const c of g.h) { s[c] = (s[c] || 0) + 9 * k; n[c] = (n[c] || 0) + 1; } });
    return Object.keys(s).filter(c => c !== no && new2(c)).sort((a, b) => s[b] * (n[b] > 1 ? 1.5 : 1) - s[a] * (n[a] > 1 ? 1.5 : 1))[0] || null;
  };
  function focus(L) { // 하나를 정하면 두 판 연속 안 나올 때까지 붙든다. 기록에서 매번 다시 계산하므로 기기가 달라도 같다
    let c = null, ok = 0, done = null; L.forEach((g, i) => { done = null; if (c) { ok = count(g, c) ? 0 : ok + 1; if (ok >= 2) { done = c; c = null; } else if (L.slice(0, i + 1).reduce((a, x) => a + count(x, c), 0) < 2) { const z = pick(L.slice(0, i + 1)); if (z !== c) { c = z; ok = 0; } } } if (!c) { c = pick(L.slice(0, i + 1), done); ok = 0; } }); return { c, done, ok };
  }
  const good = g => g.cs && g.cs <= 9 ? `${g.cs}수 만에 캐슬링` : g.n >= 15 && !g.m.length && !g.sl ? '큰 실수 없는 판' : g.n >= 10 && !g.m.some(x => x.n <= 10) && !(g.sl?.n[0] <= 10) ? '실수 없는 오프닝' : g.seen > 1 && g.got === g.seen ? '상대 실수를 모두 활용' : '';
  return { CAT, lines, tally, why, reply, follow, fits, tier, hang, hard, KEEP, NEAR, scan, kind, count, focus, good, shine, slide };
})();
