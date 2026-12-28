/* ---------- 상대: 레이팅 숫자 하나로 세기가 정해진다. 값은 bench/strength.js로 서로 붙여서 맞췄다 ---------- */
const gwa = w => w + ((w.charCodeAt(w.length - 1) - 0xAC00) % 28 > 0 || /[1367-80]$/.test(w) ? '과' : '와');
const NICK = ['느긋한 비숍', '성급한 나이트', '수줍은 폰', '졸린 룩', '고집 센 퀸', '새벽의 폰', '산책하는 킹', '꼼꼼한 룩', '배고픈 나이트', '웃는 비숍', '말 없는 퀸', '용감한 폰', '느린 우체부', '골목 고수', '동네 사서', '비 오는 화요일', '초저녁 별', '식은 커피', '낡은 시계', '파란 우산', '긴 복도', '조용한 도서관', '마지막 버스', '겨울 귤'];
const pickFoe = r => { let z; do z = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; while (!z); const n = NICK.filter(x => x !== S.game?.opp?.n); return { n: n[Math.random() * n.length | 0], r: Math.round(Math.max(250, Math.min(1733, r + z * 90))) }; };
const playing = () => S.game?.mode === 'match' && !S.game.over;
/* 시간제한: [한 사람의 시간(초), 한 수마다 더하는 시간(초)] */
const TC = { '15+10': [900, 10], '10': [600, 0], '0': null }, TCN = { '15+10': ['15분 + 10초', '한 수 둘 때마다 10초가 늘어나요. 실력을 늘리기에 가장 좋아요.'], '10': ['10분', '한 사람이 10분씩 써요. 짧게 한 판 둘 때 좋아요.'], '0': ['제한 없음', '시간 걱정 없이 천천히 둘 수 있어요.'] };
let quick = 0;
function pickTime() {
  const E = $('list'), k = S.tc in TC ? S.tc : '15+10';
  E.innerHTML = `<div class="tcs"><h2>시간제한</h2><div class="opt">${Object.keys(TCN).sort((a, b) => (b === '15+10') - (a === '15+10') || b - a).map(x => `<button data-tc="${x}" aria-pressed="${x === k}">${TCN[x][0]}</button>`).join('')}</div><p>${TCN[k][1]}</p>${k === '0' ? '' : '<p>앱을 닫으면 시계도 멈춰요.</p>'}</div><div class="go"><a class="main" id="fd">상대 찾기</a></div>`;
  E.onclick = e => { const b = e.target.closest('[data-tc]'); if (b) { S.tc = b.dataset.tc; save(); buzz(); return pickTime(); } if (e.target.closest('#fd')) { quick = 1; E.onclick = null; match(); } };
}
function match() {
  if (playing()) return go('game-play'); const t = tok, E = $('list'); if (!quick) return pickTime(); quick = 0; const tc = TC[S.tc] ? S.tc : '15+10';
  const m = S.elo || mine0(), my = Math.round(m.r), o = pickFoe(my), side = Math.random() < .5 ? 1 : -1, aim = Report.focus(S.log || []).c;
  const card = (n, r, sub, k) => `<div class="vs ${k}"><img src="${ART[(k === 'me' ? side : -side) > 0 ? 'w2' : 'b2']}" alt=""><b>${n}</b><strong>${r}</strong><small>${sub}</small></div>`;
  E.innerHTML = `<div class="find">${card(me?.name || '나', my, S.elo ? `${m.w}승 ${m.d}무 ${m.l}패` : '첫 대국', 'me')}<div class="vs wait2"><i></i><b>상대를 찾는 중</b><small>레이팅이 비슷한 컴퓨터</small></div></div><p class="none" id="fm"></p>`;
  wait(900 + Math.random() * 700).then(() => {
    if (t !== tok) return; const [w, , l] = [1, .5, 0].map(s => Math.round(glicko(m, o.r, s).r) - my); buzz(20); clack('', 0);
    E.querySelector('.wait2').outerHTML = card(o.n, o.r, '컴퓨터', 'foe'); $('fm').innerHTML = `${side > 0 ? '백' : '흑'}으로 두어요. 이기면 <strong>+${w}</strong>, 지면 <strong>${l}</strong>` + (aim ? `<br>고칠 점: <strong>${Report.CAT[aim][0]}</strong>` : '');
    wait(2200).then(() => { if (t !== tok) return; S.game = { id: Date.now(), t: Date.now(), mode: 'match', opp: o, fens: [new Pos(START).fen()], sans: [], ucis: [], side, ...(TC[tc] ? { clk: TC[tc], ms: [TC[tc][0] * 1000, TC[tc][0] * 1000] } : {}) }; save(); go('game-play'); });
  });
}
/* ---------- 지난 판 보관함. 이 기기에 먼저 두고 맥미니와 맞춘다 ---------- */
let ARC = [], arcKey = '', arcBusy = null;
const arcs = () => { if (arcKey !== KEY + ':arc') { arcKey = KEY + ':arc'; try { ARC = JSON.parse(kv.get(arcKey) || '[]'); } catch { ARC = []; } } return ARC; };
const arcSave = () => { ARC.sort((a, b) => a.t - b.t); kv.set(arcKey, JSON.stringify(ARC)); };
function file(g) { // 끝난 판 하나를 보관한다
  if (!g?.over || !g.id || g.ucis.length < 2 || g.r == null) return; const A = arcs(), old = A.find(x => x.id === g.id); if (old && old.u.split(' ').length === g.ucis.length) return;
  const e = { id: g.id, t: g.t || Date.now(), m: g.mode || 'free', o: g.opp ? [g.opp.n, g.opp.r] : [LV[g.lvl]?.[0] || '컴퓨터', BOT[g.lvl] || null], s: g.side, r: g.r, u: g.ucis.join(' '), y: g.y || '', q: 1 };
  if (g.fens[0] !== START) e.f = g.fens[0]; else { const b = bookName(g.ucis); if (b) e.b = b.name; } if (g.sp?.some(x => x)) e.p = g.sp.join(); if (g.clk) { e.c = g.clk; e.l = Math.round(g.ms[0]); } if (g.elo) e.e = g.elo; if (g.from) e.from = g.from;
  ARC = [...A.filter(x => x.id !== g.id), e]; arcSave(); arcSync();
}
const graded = e => { const x = arcs().find(z => z.id === e.id); if (!x || x.a) return; x.a = { ac: e.ac, ch: e.ch, sg: [e.seen, e.got], hi: Math.max(...e.w) }; x.q = 1; arcSave(); arcSync(); };
const arcSync = () => arcBusy ||= (async () => {
  if (!shared || plain) return; const key = arcs() && arcKey, z = ARC.reduce((a, x) => Math.max(a, x.z || 0), 0), x = await api('api/archive?since=' + z, { cache: 'no-store', ms: 15000 }); if (!x.ok || key !== arcKey) return;
  const M = new Map(ARC.map(x => [x.id, x])); for (const g of (await x.json()).games) { const o = M.get(g.id); if (!o || !o.q || g.a && !o.a) M.set(g.id, g); } if (key !== arcKey) return; ARC = [...M.values()]; arcSave();
  for (;;) { const L = ARC.filter(x => x.q).slice(0, 40); if (!L.length) break; const r = await (await post('api/archive', { games: L.map(({ q, z, ...g }) => g) }, 15000)).json(); if (key !== arcKey) return; for (const g of L) { delete g.q; g.z = r.z; } arcSave(); }
  if (location.hash.startsWith('#me')) route();
})().catch(() => {}).finally(() => { arcBusy = null; });
const expand = a => { const p = new Pos(a.f || START), g = { id: a.id, t: a.t, mode: a.m, opp: { n: a.o[0], r: a.o[1] }, fens: [p.fen()], sans: [], ucis: a.u.split(' '), side: a.s, r: a.r, y: a.y, from: a.from, over: true, ...(a.p ? { sp: a.p.split(',').map(Number) } : {}), ...(a.c ? { clk: a.c, ms: [a.l, 0] } : {}) }; for (const u of g.ucis) { const m = p.parse(u); g.sans.push(p.san(m)); p.make(m); g.fens.push(p.fen()); } return g; };
const gameOf = id => S.game && S.game.id === id && S.game.over ? S.game : (x => x && expand(x))(arcs().find(x => x.id === id));
/* ---------- 정석: 이름 붙은 수순 3,800여 개(lichess-org/chess-openings, CC0). 순서가 달라도 같은 포지션이면 정석으로 본다 ---------- */
let BK = null; const bkKey = f => f.split(' ').slice(0, 3).join(' ');
function book() {
  if (BK) return BK; BK = new Map(); const s = '/*BOOK*/', A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', sq = c => { const i = A.indexOf(c); return 'abcdefgh'[i % 8] + ((i >> 3) + 1); }, p = new Pos(START); let i = 0;
  const walk = () => { const k = bkKey(p.fen()); let n = 0; while (i < s.length && s[i] !== ')') { const u = sq(s[i]) + sq(s[i + 1]); i += 2; let c = 1; if (s[i] === '(') { i++; p.make(p.parse(u)); c += walk(); p.undo(); i++; } n += c; const M = BK.get(k) || BK.set(k, new Map()).get(k); M.set(u, (M.get(u) || 0) + c); } return n; };
  walk(); return BK;
}
async function bookOut(g) { // 어느 수에서 정석을 벗어났나. 권할 정석은 엔진도 좋다고 보는 것만 고른다
  if (g.fens[0] !== START) return null; const B = book(); let i = 0, M; for (; i < g.ucis.length && (M = B.get(bkKey(g.fens[i]))); i++) if (!M.has(g.ucis[i])) break;
  const n = (i >> 1) + 1; if (!M || i >= g.ucis.length) return i > 3 ? { end: 1, n: Math.ceil(i / 2) } : null; const p = new Pos(g.fens[i]), mine = p.t === g.side, o = { i, n, me: mine ? 1 : 0, san: g.sans[i] }; if (!mine) return i < 4 ? null : o;
  const R = await an(g.fens[i], { n: 3, ms: 300 }), top = Coach.win(R[0]?.cp ?? 0), me2 = await Coach.look(an, g.fens[i], g.ucis[i], 300); o.d = me2 ? Math.round(Math.max(0, top - Coach.win(me2.cp))) : 0;
  let b = R.find(x => M.has(x.pv[0]) && top - Coach.win(x.cp) < 4)?.pv[0]; if (!b) for (const [u] of [...M].sort((a, c) => c[1] - a[1]).slice(0, 2)) { const k = await Coach.look(an, g.fens[i], u, 300); if (k && top - Coach.win(k.cp) < 5) { b = u; break; } }
  if (b) { o.b = p.san(p.parse(b)); o.u = b; } return o;
}
const replay = (id, at = 0) => { const g = gameOf(id); if (!g) return; S.lab = { f: g.fens[0], t: line2tree(g.ucis), p: g.ucis.slice(0, at).map(() => 0), side: g.side, eng: 1, past: id }; save(); go('lab'); };
/* ---------- 프로필: 기록과 설정 ---------- */
const WHY = { mate: '체크메이트', resign: '기권', quit: '상대 기권', time: '시간 초과', stalemate: '스테일메이트', material: '기물 부족', fifty: '50수 규칙', rep: '3회 동형 반복', agree: '합의' };
const AX = [['오프닝', '첫 열 수 정도의 정확도예요.'], ['미들게임', '기물이 많을 때의 정확도예요.'], ['엔드게임', '기물이 얼마 안 남았을 때의 정확도예요.'], ['수비', '내 기물이 공격받았을 때 잘 지킨 비율이에요.'], ['공격', '상대의 실수를 놓치지 않은 비율이에요.'], ['마무리', '승률 80%를 넘긴 판에서 실제로 얻은 점수예요.']];
function skills(L) { // 분석이 끝난 판만 쓴다. 자료가 모자란 항목은 비워 둔다
  const T = [...Array(6)].map(() => [0, 0]), add = (i, a, n) => { T[i][0] += a; T[i][1] += n; };
  for (const { a, r } of L) { if (!a?.ac) continue; ['o', 'm', 'e'].forEach((k, i) => add(i, a.ac[k][0], a.ac[k][1])); add(3, a.ch.leave[1] * 100, a.ch.leave[0]); add(4, (a.ch.miss[1] + a.sg[1]) * 100, a.ch.miss[0] + a.sg[0]); if (a.hi >= 80) add(5, r * 100, 1); }
  return T.map(([s, n], i) => n >= [10, 10, 10, 4, 4, 2][i] ? Math.round(s / n) : null);
}
function radar(now, old) {
  const P = (i, v) => { const a = -Math.PI / 2 + i * Math.PI / 3; return [150 + Math.cos(a) * v * .95, 128 + Math.sin(a) * v * .95]; }, poly = V => V.map((v, i) => P(i, v ?? 0).map(x => x.toFixed(1)).join()).join(' ');
  return `<svg class="rd" viewBox="0 0 300 276" role="img" aria-label="${AX.map((x, i) => `${x[0]} ${now[i] ?? '자료 부족'}`).join(', ')}">${[25, 50, 75, 100].map(v => `<polygon class="g" points="${poly(Array(6).fill(v))}"/>`).join('')}${AX.map((_, i) => { const [x, y] = P(i, 100); return `<path class="g" d="M150 128L${x.toFixed(1)} ${y.toFixed(1)}"/>`; }).join('')}${old ? `<polygon class="o" points="${poly(old)}"/>` : ''}<polygon class="n" points="${poly(now)}"/>${now.map((v, i) => v == null ? '' : (([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4"/>`)(P(i, v))).join('')}${AX.map((x, i) => { const [a, b] = P(i, 119); return `<text x="${a.toFixed(1)}" y="${(b + (i === 0 ? 2 : i === 3 ? 6 : 0)).toFixed(1)}">${x[0]}</text><text class="v" x="${a.toFixed(1)}" y="${(b + (i === 0 ? 2 : i === 3 ? 6 : 0) + 14).toFixed(1)}">${now[i] ?? '-'}</text>`; }).join('')}</svg>`;
}
function graph(H) {
  const R = H.map(x => x[0]), lo = Math.floor((Math.min(...R) - 20) / 100) * 100, hi = Math.ceil((Math.max(...R) + 20) / 100) * 100, n = Math.max(1, R.length - 1), X = i => 34 + i / n * 258, Y = v => 122 - (v - lo) / (hi - lo) * 110, st = Math.max(100, Math.ceil((hi - lo) / 400) * 100), L = []; for (let v = lo; v <= hi; v += st) L.push(v);
  const D0 = H.map((x, i) => [i, x[3] ? md(x[3]) : '']).filter(([i, d]) => d && d !== (H[i - 1]?.[3] ? md(H[i - 1][3]) : '')), D = []; for (const [i, d] of D0) if (!D.length || X(i) - X(D.at(-1)[0]) >= 32) D.push([i, d]); // 날이 바뀐 첫 판에 세로선. 글자가 겹치면 건너뛴다
  return `<svg class="gr" viewBox="0 0 300 146" role="img" aria-label="레이팅 그래프">${D.map(([i, d]) => `<path class="dy" d="M${X(i).toFixed(1)} 12V124"/><text class="dt" x="${Math.min(284, X(i)).toFixed(1)}" y="140">${d}</text>`).join('')}${L.map(v => `<path class="g" d="M34 ${Y(v).toFixed(1)}H292"/><text x="28" y="${(Y(v) + 4).toFixed(1)}">${v}</text>`).join('')}<polyline points="${R.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/><path class="cur" d=""/><circle cx="${X(R.length - 1).toFixed(1)}" cy="${Y(R.at(-1)).toFixed(1)}" r="4.500"/></svg><p class="gt">최근 ${R.length}판. 그래프를 누르면 그때 레이팅이 보여요.</p>`;
}
const md = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
/* 날마다 그날까지의 최근 20판으로 실력을 다시 매긴다 */
const past6 = L => { const O = [...L].sort((a, b) => a.t - b.t), R = []; O.forEach((x, i) => { if (i + 1 >= 3 && (i === O.length - 1 || new Date(x.t).toDateString() !== new Date(O[i + 1].t).toDateString())) R.push({ t: x.t, v: skills(O.slice(Math.max(0, i - 19), i + 1)) }); }); return R; };
const day = t => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const rowOf = x => { const c = x.r === 1 ? 'w' : x.r === 0 ? 'l' : 'd', e = x.e; return `<a class="gm" href="#report-${x.id}"><i class="${c}">${{ w: '승', l: '패', d: '무' }[c]}</i><b>${esc(x.o[0])}${x.o[1] ? ` <small>${x.o[1]}</small>` : ''}</b><span>${x.b || '오프닝 이름 없음'}${x.y ? ', ' + (WHY[x.y] || '') : ''}, ${Math.ceil(x.u.split(' ').length / 2)}수</span><em>${e ? `<b class="${e[1] >= e[0] ? 'up' : 'dn'}">${e[1] >= e[0] ? '+' : ''}${e[1] - e[0]}</b>` : x.m === 'pvp' ? '친구랑 두기' : '연습'}<small>${day(x.t)}</small></em></a>`; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let meF = 'all';
function mePage(sub) {
  const A = [...arcs()].reverse(), E = $('list'), m = S.elo, top = (!me && !plain ? '<div class="who2"><i>?</i><b>로그인 없이 해보는 중</b><span>기록은 이 기기에만 남아요</span></div>' : '') + (me ? `<div class="who2"><i>${esc([...(me.name || '나')][0])}</i><b>${esc(me.name || '나')}</b><span id="sy">${esc(link1 || '기록 확인 중')}</span></div>` : '') + `<div class="opt" id="tabs">${[['', '기록'], ['set', '설정']].map(([k, n]) => `<button data-t="${k}" aria-pressed="${k === (sub || '')}">${n}</button>`).join('')}</div>`;
  const tabs = () => $('tabs').onclick = e => { const b = e.target.closest('button'); if (b) { buzz(); history.replaceState(null, '', '#me' + (b.dataset.t ? '-set' : '')); route(); } };
  if (sub === 'people') { // 주인만 보는 화면
    if (!me?.owner) return go('me'); const t = tok, HOW = { google: '구글', linked: '구글 연결', own: '자기 비밀번호', shared: '같이 쓰는 비밀번호' }; E.innerHTML = '<p class="none">불러오는 중이에요…</p>';
    api('api/people', { cache: 'no-store', ms: 10000 }).then(async x => { if (t !== tok) return; if (!x.ok) throw 0; const L = (await x.json()).people, row = p => `<div class="ppl"><b>${esc(p.name || '별명 없음')}</b><span class="${p.how === 'shared' ? 'dn' : ''}">${HOW[p.how]}</span><em>${p.devices ? `기기 ${p.devices}대` : p.at ? '로그아웃함' : '로그인한 적 없음'}${p.at ? `, ${day(p.at)}` : ''}</em>${p.push == null ? '' : `<small>알림 ${p.push ? `${p.push}대` : '꺼짐'}${p.sent ? `, ${new Date(p.sent).toLocaleTimeString('ko', { hour: 'numeric', minute: '2-digit' })} ${{ 0: '받을 기기 없음', 1: '판을 보고 있어서 안 보냄', '-1': '연결 실패' }[p.code] || (p.code < 300 ? '보냄' : `거절됨(${p.code})`)}` : ''}</small>`}</div>`, g = L.filter(p => p.guest);
      E.innerHTML = `<div class="card2"><h2>등록한 이름</h2>${L.filter(p => !p.guest).map(row).join('')}</div>${L.some(p => p.how === 'shared') ? '<p class="gd">빨간 글씨는 같이 쓰는 비밀번호로 아직 들어갈 수 있는 이름이에요.</p>' : ''}<div class="card2"><h2>구글로 시작한 사람 ${g.length}명</h2>${g.map(row).join('') || '<p class="none">아직 없어요.</p>'}</div>`; }).catch(() => { if (t === tok) E.innerHTML = '<p class="none">불러오지 못했어요. 서버가 새 버전이 되기 전일 수 있어요. 5분쯤 뒤에 다시 열어 주세요.</p>'; }); return;
  }
  if (sub === 'set') { E.innerHTML = top; tabs(); prof(); return; }
  if (sub === 'games') {
    const F = { all: ['전체', () => 1], match: ['대국 찾기', x => x.m === 'match'], pvp: ['친구랑 두기', x => x.m === 'pvp'], free: ['연습', x => x.m === 'free'], lost: ['진 판', x => x.r === 0] }, L = A.filter(F[meF][1]);
    E.innerHTML = `<div class="opt" id="gf">${Object.entries(F).filter(([k]) => k !== 'pvp' || me?.duel || A.some(F.pvp[1])).map(([k, [n]]) => `<button data-f="${k}" aria-pressed="${k === meF}">${n}</button>`).join('')}</div><div class="gms">${L.slice(0, 300).map(rowOf).join('') || '<p class="none">아직 없어요.</p>'}</div>`;
    $('gf').onclick = e => { const b = e.target.closest('button'); if (b) { meF = b.dataset.f; mePage('games'); } }; return;
  }
  const wdl = (n, w, d, l) => { const t = w + d + l; return `<div class="wdl"><b>${n}</b><span>${w}승 ${d}무 ${l}패</span><s>${[['w', w], ['d', d], ['l', l]].map(([k, v]) => v ? `<i class="${k}" style="flex:${v}"></i>` : '').join('')}</s><em>${t ? Math.round((w + d / 2) / t * 100) : 0}%</em></div>`; };
  const of = L => [1, .5, 0].map(r => L.filter(x => x.r === r).length), people = [...new Set(A.filter(x => x.m === 'pvp').map(x => x.o[0]))], done = A.filter(x => x.a?.ac), now = skills(done.slice(0, 20)), P6 = past6(done), lows = now.map((v, i) => [v, i]).filter(x => x[0] != null).sort((a, b) => a[0] - b[0]);
  const op = {}; for (const x of A) if (x.b) { const k = x.b.split(', ')[0] + '|' + x.s; (op[k] ||= []).push(x); } const ops = Object.entries(op).sort((a, b) => b[1].length - a[1].length).slice(0, 5);
  let run = 0; const h = m?.h || []; for (let i = h.length - 1; i >= 0 && h[i][2] === h.at(-1)[2]; i--) run++;
  E.innerHTML = top + aimCard() + `<div class="card2"><div class="big2"><b>${m ? Math.round(m.r) : '?'}</b><span>내 레이팅${m ? `<br>최고 ${Math.max(...h.map(x => x[0]), Math.round(m.r))}${run > 1 && h.at(-1)[2] === 1 ? `, ${run}연승 중` : ''}` : ''}</span></div>${h.length > 1 ? graph(h) : '<p class="none">대국 찾기로 두 판을 두면 그래프가 그려져요.</p>'}</div>`
    + `<div class="card2"><h2>전적</h2>${wdl('대국 찾기', m?.w || 0, m?.d || 0, m?.l || 0)}${people.map(p => wdl(esc(gwa(p)) + ' 두기', ...of(A.filter(x => x.m === 'pvp' && x.o[0] === p)))).join('')}${A.some(x => x.m === 'free') ? wdl('연습', ...of(A.filter(x => x.m === 'free'))) : ''}</div>`
    + `<div class="card2"><h2>실력</h2>${done.length >= 3 ? `<div id="rdr"></div>${P6.length > 1 ? `<input id="sl" type="range" min="0" max="${P6.length - 1}" value="${P6.length - 1}" aria-label="날짜">` : ''}<p class="gt" id="rdt"></p><div class="sk" id="rds"></div>` + (lows.length > 2 ? `<p>가장 약한 곳은 <strong>${AX[lows[0][1]][0]}</strong>, 가장 강한 곳은 <strong>${AX[lows.at(-1)[1]][0]}</strong>${Coach.eul(AX[lows.at(-1)[1]][0]).endsWith('을') ? '이에요' : '예요'}. ${AX[lows[0][1]][1]}</p>` : '') : `<p class="none">총평이 나온 판이 3판 쌓이면 보여요. 지금 ${done.length}판이에요.</p>`}</div>`
    + (ops.length ? `<div class="card2"><h2>자주 둔 오프닝</h2>${ops.map(([k, L]) => { const [n, s] = k.split('|'); return wdl(`${n} <small>${s > 0 ? '백' : '흑'}</small>`, ...of(L)); }).join('')}</div>` : '')
    + `<div><h2>지난 판</h2><div class="gms">${A.slice(0, 8).map(rowOf).join('') || '<p class="none">끝난 판이 여기에 모두 모여요.</p>'}</div>${A.length > 8 ? `<a class="next more" href="#me-games">${A.length}판 모두 보기</a>` : ''}</div>`;
  const old6 = P6.length > 1 ? AX.map((_, i) => P6.find(p => p.v[i] != null)?.v[i] ?? null) : null; // 항목마다 처음 잰 값
  const show6 = k => { const p = P6[k]; if (!p || !$('rdr')) return; $('rdr').innerHTML = radar(p.v, k ? old6 : null); $('rdt').textContent = P6.length > 1 ? `${md(p.t)}까지 최근 20판 기준${k ? `. 점선은 처음(${md(P6[0].t)})` : ', 처음 잰 날'}` : `최근 ${Math.min(20, done.length)}판 기준. 다른 날에도 두면 변화를 볼 수 있어요.`;
    $('rds').innerHTML = P6.length > 1 ? AX.map(([n], i) => { const a = old6[i], b = p.v[i], d = a == null || b == null || !k ? null : b - a; return `<p><span>${n}</span><b>${b ?? '-'}</b><em class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${d == null ? '' : d > 0 ? '+' + d : d < 0 ? '−' + -d : '0'}</em></p>`; }).join('') : ''; };
  show6(P6.length - 1); if ($('sl')) $('sl').oninput = e => { buzz(); show6(+e.target.value); };
  tabs(); const v = E.querySelector('.gr'); if (v) v.onpointerdown = v.onpointermove = e => { const b = v.getBoundingClientRect(), i = Math.max(0, Math.min(h.length - 1, Math.round(((e.clientX - b.left) / b.width * 300 - 34) / 258 * (h.length - 1)))), x = 34 + i / Math.max(1, h.length - 1) * 258, z = h[i], o = z[1] < 10 ? BOT[z[1]] : z[1]; v.querySelector('.cur').setAttribute('d', `M${x.toFixed(1)} 12V122`); E.querySelector('.gt').innerHTML = `<strong>${z[0]}</strong> ${o} 상대에게 ${z[2] === 1 ? '이겼어요' : z[2] ? '비겼어요' : '졌어요'}${z[3] ? `, ${md(z[3])}` : ''}`; };
}
/* ---------- 푸시 알림: 앱을 닫아 두어도 신청과 내 차례를 받는다 ---------- */
let pushSub = null, pushMsg = '';
const pushCan = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushPost = async (act, s = pushSub) => { const j = s.toJSON(), x = await api('api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ act, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }), ms: 20000 }); if (!x.ok) throw Error(x.status); return x.json(); };
const PON = 'pocket-chess-push', b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function pushFind() { // 켜 둔 기기면 서버에 다시 알려 둔다. 휴대폰이 등록을 지웠거나 서버 열쇠가 바뀌었으면 새로 등록한다
  if (plain || !me || !pushCan() || Notification.permission !== 'granted') return; const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (!s && !kv.get(PON)) return;
  const x = await api('api/push', { cache: 'no-store', ms: 10000 }), key = x.ok && (await x.json()).key, had = s?.options?.applicationServerKey;
  if (!s || key && had && b64u(had) !== key.replace(/=+$/, '')) await pushOn(); else { await pushPost('on', s); pushSub = s; kv.set(PON, '1'); } if (location.hash === '#duel' && DU) duLobby(true);
}
async function pushOn() {
  if (await Notification.requestPermission() !== 'granted') return; const r = await navigator.serviceWorker.ready, x = await api('api/push', { cache: 'no-store', ms: 10000 }); if (!x.ok) throw Error(x.status);
  const k = Uint8Array.from(atob((await x.json()).key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt()), o = await r.pushManager.getSubscription(); if (o) await o.unsubscribe();
  const s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k }); await pushPost('on', s); pushSub = s; kv.set(PON, '1');
}
const pushCard = () => {
  const b = (k, t, c = '') => `<a class="${c}" data-push="${k}">${t}</a>`, box = (p, g = '') => `<div class="card2 du"><b>알림</b><p>${p}${pushMsg ? `<br><strong>${pushMsg}</strong>` : ''}</p>${g ? `<div class="go">${g}</div>` : ''}</div>`;
  if (!pushCan()) return ios && !alone ? box('홈 화면에 추가한 체스로 열면 알림을 켤 수 있어요.', b('how', '추가하는 방법')) : box('이 브라우저는 알림을 지원하지 않아요.');
  if (Notification.permission === 'denied') return box('알림이 꺼져 있어요. 휴대폰 설정의 알림에서 체스를 찾아 허용해 주세요.');
  return pushSub ? box('켜져 있어요. 앱을 닫아 두어도 신청과 내 차례를 알려드려요.', b('test', '시험 알림 보내기') + b('off', '끄기')) : box('앱을 닫아 두어도 신청과 내 차례를 알려드려요.', b('on', '알림 켜기', 'main'));
};
async function pushDo(k) {
  pushMsg = ''; if (k === 'how') return $('app2').onclick();
  try {
    if (k === 'on') await pushOn(); if (k === 'off') { await pushPost('off').catch(() => {}); await pushSub.unsubscribe(); pushSub = null; kv.set(PON, null); }
    if (k === 'test') { const { code } = await pushPost('test'); pushMsg = code >= 200 && code < 300 ? '보냈어요. 앱을 닫으면 더 잘 보여요.' : `보내지 못했어요(${code}). 알림을 껐다가 다시 켜 주세요.`; if (code === 404 || code === 410 || code === 0) { await pushSub.unsubscribe(); pushSub = null; } }
  } catch (e) { pushMsg = e.message === '404' ? '서버가 아직 새 버전이 아니에요. 5분쯤 뒤에 다시 해 주세요.' : '연결하지 못했어요. 다시 눌러 주세요.'; }
  if (location.hash === '#duel') { $('list').dataset.s = ''; duLobby(); }
}
/* 대국 화면에서 상대를 기다릴 때, 알림이 꺼져 있으면 바로 켤 수 있게 한 줄로 묻는다 */
const pushAsk = () => pushSub || plain ? '' : pushMsg ? pushMsg : !pushCan() ? ios && !alone ? '<a data-push="how">홈 화면에 추가하면 내 차례 알림을 받을 수 있어요</a>' : '' : Notification.permission === 'denied' ? '알림이 꺼져 있어요. 기기 설정에서 허용해 주세요.' : '<a data-push="on">내 차례가 되면 알림 받기</a>';
/* 이 화면을 정말 보고 있는지. 컴퓨터는 창이 앞에 있고 1분 안에 만졌을 때만 */
let touchT = Date.now(); for (const k of ['pointerdown', 'pointermove', 'keydown', 'focus']) addEventListener(k, () => touchT = Date.now(), { passive: true });
const looking = () => !document.hidden && document.hasFocus() && (matchMedia('(pointer:coarse)').matches || Date.now() - touchT < 60000);
/* 상대가 뒀을 때: 안드로이드는 짧게 두 번 떨리고, 어디서나 둔 칸이 반짝인다. 아이폰은 손으로 누를 때만 진동을 낼 수 있다 */
const nudge = s => { buzz([22, 60, 34]); if (matchMedia('(prefers-reduced-motion:reduce)').matches) return; const e = document.querySelector(`#bd [data-s="${s}"]`), c = getComputedStyle(document.documentElement).getPropertyValue('--gold') || '#D4A373'; e?.animate([{ boxShadow: `inset 0 0 0 0 ${c}` }, { boxShadow: `inset 0 0 0 6px ${c}` }, { boxShadow: `inset 0 0 0 0 ${c}` }], { duration: 420, iterations: 2, delay: 140 }); };
const pushClear = tag => navigator.serviceWorker?.ready.then(r => r.getNotifications({ tag })).then(L => L.forEach(n => n.close())).catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (/^#[a-z0-9-]*$/.test(e.data?.go || '')) location.hash = e.data.go; });
/* ---------- 친구랑 두기: 판과 시계는 맥미니가 갖고, 바뀌면 서버가 바로 알려 준다. 화면은 '달라지면 답해 줘'라고 물어 두고 기다린다 ---------- */
let DU = null, duT = 0, duErr = '', skew = 0, rang = '';
const duGet = async (p = '') => { const x = await api('api/duels' + p, { cache: 'no-store', ms: 8000 }); if (x.status === 404 && !p) throw Error('old'); if (!x.ok) throw Error(x.status); return x.json(); };
const duPost = async (p, b) => { const x = await api('api/duels' + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b), ms: 10000 }); return [x.ok, await x.json(), x.status]; };
let hang = null, hang2 = null; // 기다리는 요청을 끊는 함수. 화면을 끄거나 다시 켤 때 쓴다
const duWait = async (p, b, hold = f => hang = f) => { const x = await api('api/duels' + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b), ms: 16000, stop: hold }); if (x.status === 404) throw Error('404'); if (!x.ok && x.status !== 409) throw Error(x.status); return x.json(); };
let rouse = () => {}; const nap = ms => new Promise(r => { const t = setTimeout(r, ms); rouse = () => { clearTimeout(t); r(); }; });
addEventListener('visibilitychange', () => { hang?.(); hang2?.(); if (!document.hidden) rouse(); }); addEventListener('online', () => { hang?.(); hang2?.(); rouse(); });
const foeOf = d => (d.my === 'w' ? d.b : d.w) || '친구', sideOf = d => d.my === 'w' ? 1 : -1, myTurn = d => d.st === 'on' && (d.u.length % 2 ? -1 : 1) === sideOf(d), called = d => d.st === 'ask' && !d.mine;
const duFile = d => { if (d.st !== 'over' || d.u.length < 2) return; const s = sideOf(d), g = expand({ id: +d.id, t: +d.id, m: 'pvp', o: [foeOf(d), null], s, u: d.u.join(' '), r: d.r === 'd' ? .5 : (d.r === 'w' ? 1 : -1) === s ? 1 : 0, y: d.why === 'resign' && (d.r === 'w' ? 1 : -1) === s ? 'quit' : d.why }); file(g); return g; };
let duN = 0;
async function duPoll() { // 어느 화면에 있든 신청과 내 차례를 알려 준다
  const my = ++duN, t0 = Date.now(); let dull = false; clearTimeout(duT); hang2?.(); if (plain || !me?.duel || !$('login').hidden) return; const on = /^#duel-/.test(location.hash);
  if (!document.hidden && !on) {
    const lob = location.hash === '#duel' && DU?.k && !duErr, k0 = DU?.k; try { const j = lob ? await duWait('/wait', { k: k0 }, f => hang2 = f) : await duGet(); if (my !== duN) return; DU = j; dull = lob && j.k === k0 && Date.now() - t0 < 3000; duErr = ''; } catch (e) { if (my !== duN) return; if (document.hidden || lob && e.name === 'AbortError') { duT = setTimeout(duPoll, 300); return; } duErr = e.message === 'old' ? '서버가 아직 새 버전이 아니에요. 5분쯤 뒤에 다시 와 주세요.' : '서버에 연결할 수 없어요.'; }
    if (DU && me) { DU.games.forEach(duFile); const c = DU.games.find(called) || DU.games.find(myTurn), k = c ? c.id + c.st + c.u.length : ''; $('ring').hidden = !c || !$('home').hidden || location.hash === '#duel'; if (c) { $('ring').textContent = called(c) ? `${foeOf(c)}: 한 판 두자고 해요` : `${gwa(foeOf(c))} 두는 판, 내 차례예요`; $('ring').href = '#duel-' + c.id; if (k !== rang) { clack('', 0); buzz(30); } } rang = k; try { c ? navigator.setAppBadge?.(1) : navigator.clearAppBadge?.(); } catch {} }
    if (!$('home').hidden) homeDuel(); if (location.hash === '#duel') duLobby(true);
  }
  duT = setTimeout(duPoll, location.hash !== '#duel' ? 9000 : DU?.k && !duErr && !dull && !document.hidden ? 0 : 2500); // 로비에서는 서버가 붙잡아 주므로 곧바로 다시 묻는다
}
const homeDuel = () => { const e = $('hd2'); if (!e || !me) return; const c = DU?.games.find(called) || DU?.games.find(myTurn); e.innerHTML = `친구랑 두기<small>${c ? (called(c) ? '신청이 왔어요' : '내 차례예요') : DU?.games.some(d => d.st === 'on') ? '두는 중' : DU?.games.some(d => d.st === 'open') ? '친구를 기다리는 중' : '링크를 보내서 초대'}</small>`; e.classList.toggle('hot', !!c); };
let duO = { side: 'r' }, inv = null, waitId = '';
/* 초대 링크(#join-코드). 로그인하기 전에 열었으면 적어 두었다가 들어온 뒤에 이어 간다 */
const JOIN = 'pocket-chess-join', codeOf = h => /^#join-([0-9a-f]{16})$/.exec(h)?.[1];
const peek = async c => { const x = await api('api/invite/' + c, { cache: 'no-store', ms: 8000 }), j = await x.json(); return x.ok ? j : { error: j.error }; };
const joinSoon = () => { try { const j = JSON.parse(kv.get(JOIN)); kv.set(JOIN, null); return j && Date.now() - j.t < 3600000 ? j.c : null; } catch { return null; } };
const joinGate = async () => { const c = codeOf(location.hash); if (c) kv.set(JOIN, JSON.stringify({ c, t: Date.now() })); const k = c || (() => { try { const j = JSON.parse(kv.get(JOIN)); return Date.now() - j.t < 3600000 ? j.c : ''; } catch { return ''; } })(); if (!k) return; try { const j = await peek(k); if (me || $('login').hidden || $('lm').textContent) return; $('lm').textContent = j.error || (j.open ? `${j.name} 님이 한 판 두자고 해요. 들어오면 바로 둘 수 있어요.` : '이미 다른 사람이 들어간 초대예요.'); } catch {} };
const joinOpen = async c => { inv = { c }; duLobby(); try { inv = { c, ...await peek(c) }; } catch { inv = { c, error: '서버에 연결할 수 없어요. 링크를 다시 열어 주세요.' }; } if (location.hash === '#duel') duLobby(); };
const linkOf = d => `${location.origin}${location.pathname}#join-${d.code}`;
async function sendLink(d, b) { const url = linkOf(d); try { if (navigator.share) { await navigator.share({ title: '체스', text: `${me.name} 님이 체스 한 판 두자고 해요.`, url }); return; } } catch (e) { if (e.name === 'AbortError') return; } try { await navigator.clipboard.writeText(url); if (b) b.textContent = '링크를 복사했어요'; } catch { duErr = ''; about(null, '초대 링크'); $('bg').textContent = url; sheet(true); } }
function duLobby(quiet) {
  const E = $('list'); if (!DU) { E.innerHTML = `<p class="none">${plain ? '이 화면은 미리보기라 친구랑 둘 수 없어요.' : duErr || '서버에 연결하는 중이에요…'}</p>`; if (!quiet) duPoll(); return; }
  const w = DU.games.find(d => d.id === waitId); if (w?.st === 'on') { waitId = ''; return go('duel-' + w.id); }
  const live = DU.games.filter(d => ['open', 'ask', 'on'].includes(d.st)), o = (k, t, L) => `<div><h2>${t}</h2><div class="opt" data-d="${k}">${L.map(([n, v]) => `<button data-v="${v}" aria-pressed="${duO[k] === v}">${n}</button>`).join('')}</div></div>`;
  const J = inv ? `<div class="card2 du"><b>${inv.error ? '초대' : inv.name ? `${esc(inv.name)} 님의 초대` : '초대를 확인하는 중이에요…'}</b><p>${esc(inv.error || (!inv.name ? '' : inv.open ? `한 판 두자고 해요. 나는 ${inv.side === 'w' ? '백' : '흑'}` : '이미 시작한 초대예요.'))}</p><div class="go">${inv.name ? `<a class="main" data-join="${inv.c}">${inv.open ? '받고 시작하기' : '판 열기'}</a>` : ''}<a data-shut="1">닫기</a></div></div>` : '';
  const H = live.map(d => d.st === 'open' ? `<div class="card2 du"><b>친구를 기다리는 중</b><p>링크를 연 첫 사람과 시작해요. 나는 ${sideOf(d) > 0 ? '백' : '흑'}. 일주일 동안 열려 있어요.</p><div class="go"><a class="main" data-share="${d.id}">링크 보내기</a><a data-no="${d.id}">초대 취소</a></div></div>` : `<div class="card2 du"><b>${esc(foeOf(d))}</b><p>${called(d) ? '한 판 두자고 해요' : d.st === 'ask' ? '답을 기다리는 중이에요' : myTurn(d) ? '내 차례예요' : '상대 차례예요'}. 나는 ${sideOf(d) > 0 ? '백' : '흑'}</p><div class="go">${called(d) ? `<a class="main" data-yes="${d.id}">받기</a><a data-no="${d.id}">거절</a>` : d.st === 'ask' ? `<a data-no="${d.id}">신청 취소</a>` : `<a class="main" href="#duel-${d.id}">이어 두기</a>`}</div></div>`).join('');
  const free = DU.people.filter(p => !live.some(d => d.st !== 'open' && foeOf(d) === p.name)), sig = JSON.stringify([J, H, free, duO, duErr, pushCard()]); if (quiet && E.dataset.s === sig) return; E.dataset.s = sig;
  E.innerHTML = (duErr ? `<p class="none">${esc(duErr)}</p>` : '') + J + H + (live.length && !pushSub ? pushCard() : '') + o('side', '내 색', [['랜덤', 'r'], ['백', 'w'], ['흑', 'b']]) + `<div class="go"><a class="main big3" data-new="1">초대 링크 보내기<small>카카오톡이나 문자로 친구에게</small></a></div>`
    + (free.length ? `<div><h2>최근에 둔 친구</h2><div class="rows">${free.map(p => `<a data-again="${p.id}"><h3>${esc(p.name)}</h3><p>${p.on ? '지금 접속 중이에요' : '신청하면 알려드려요'}</p><em>신청하기</em></a>`).join('')}</div></div>` : '') + `<p class="none">시간 제한이 없어서 며칠에 걸쳐 두어도 돼요. 레이팅에는 들어가지 않아요.</p>` + (live.length && !pushSub ? '' : pushCard());
}
$('list').addEventListener('click', async e => {
  if (location.hash !== '#duel') return; const b = e.target.closest('button,a'); if (!b) return; const k = b.parentElement.dataset.d; if (k) { duO[k] = b.dataset.v; return duLobby(); } if (b.dataset.push) { buzz(); if (b.ariaBusy) return; b.ariaBusy = true; await pushDo(b.dataset.push); b.ariaBusy = null; return; }
  const { yes, no, again, join, share, shut } = b.dataset, mk = b.dataset.new; if (!(yes || no || again || join || share || shut || mk) || b.ariaBusy) return; buzz();
  if (shut) { inv = null; return duLobby(); } if (share) { waitId = share; return sendLink(DU.games.find(d => d.id === share), b); }
  b.ariaBusy = true; duErr = '';
  try {
    const [ok, d] = join ? await duPost('/join', { code: join }) : mk ? await duPost('', { link: true, side: duO.side }) : again ? await duPost('', { again, side: duO.side }) : await duPost('/' + (yes || no), { act: yes ? 'yes' : 'no' });
    if (join) { if (ok && d.st !== 'open') { inv = null; return go('duel-' + d.id); } if (!ok) inv = { c: join, error: d.error }; else inv = { c: join, error: '내가 만든 초대예요. 이 링크를 친구에게 보내세요.' }; }
    else if (mk && ok) { DU.games.push(d); waitId = d.id; duLobby(); await sendLink(d, document.querySelector(`[data-share="${d.id}"]`)); } else if (yes && ok) return go('duel-' + yes); else if (!ok) duErr = d.error || '보내지 못했어요. 다시 눌러 주세요.';
  } catch { duErr = '보내지 못했어요. 다시 눌러 주세요.'; } b.ariaBusy = null; $('list').dataset.s = ''; const er = duErr; await duPoll(); if (er && location.hash === '#duel') { duErr = er; duLobby(); duErr = ''; }
});
const clock = ms => { ms = Math.max(0, ms); const s = Math.ceil(ms / 1000); return ms < 10000 ? (ms / 1000).toFixed(1) : `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
function duel(id) {
  let d = null, sending = false, late = 0, sure = 0; set(START, 1, { on: false }); let t = tok; acts([]); pushClear('duel-' + id); $('foe').hidden = false; $('foe').innerHTML = '<p>판을 불러오는 중이에요…</p>';
  const V = [0, 1, 3, 3, 5, 9, 0], lead = s => { const x = G.pos.b.reduce((a, x) => x && Math.abs(x) < 7 ? a + V[Math.abs(x)] * Math.sign(x) : a, 0) * s; return x > 0 ? `<small>+${x}</small>` : ''; };
  const left = s => { const k = s > 0 ? 'w' : 'b', run = d.st === 'on' && d.u.length > 1 && (d.u.length % 2 ? -1 : 1) === s; return d[k + 'ms'] - (run ? Date.now() - skew - d.at : 0); };
  const pl = (n, s, on) => `<div class="pl ${d.st === 'on' && G.pos.t === s ? 'go2' : ''}"><i class="${on ? 'on' : ''}"></i><b>${esc(n)}</b>${caught(s)}${lead(s)}${d.clk ? `<time data-s="${s}">${clock(left(s))}</time>` : ''}</div>`;
  const send = async b => { try { const [ok, x] = await duPost('/' + id, b); if (t === tok) { const l = late; late = 0; if (x.id) { take(x); if (l) draw2(); } } return ok; } catch { return null; } };
  const draw2 = () => {
    const s = sideOf(d), o = foeOf(d), asked = d.ask && !d.askMine, mineAsk = d.ask && d.askMine, K = { draw: '무승부', undo: '무르기' };
    $('ttl').textContent = d.st === 'over' || d.st === 'no' ? `${gwa(o)} 둔 판` : `${gwa(o)} 두는 중`; const w = d.r === 'd' ? .5 : (d.r === 'w' ? 1 : -1) === s ? 1 : 0;
    $('ask').textContent = d.st === 'ask' ? (called(d) ? '한 판 둘까요?' : '답을 기다리는 중') : d.st === 'no' ? '취소된 신청이에요' : d.st === 'over' ? ['졌어요', '무승부', '이겼어요!'][w * 2] : G.pos.t === s ? (G.pos.inCheck() ? '체크를 받았어요' : '내 차례예요') : `${o} 차례`;
    $('foe').innerHTML = pl(o, -s, d.seen); $('say').innerHTML = pl(me.name, s, true) + `<p class="dm">${late > 2 ? '연결이 끊겼어요. 다시 잇는 중이에요…' : d.st === 'over' ? (d.why === 'resign' ? (w ? `${o} 쪽에서 기권했어요.` : '기권했어요.') : { mate: '체크메이트로 끝났어요.', time: '시간이 다 됐어요.', agree: '합의해서 비겼어요.', stalemate: '스테일메이트예요.', material: '기물 부족이에요.', fifty: '50수 규칙이에요.', rep: '3회 동형 반복이에요.' }[d.why] || '') : asked ? `${o}: ${K[d.ask]}, 어때요?` : mineAsk ? `${K[d.ask]}를 부탁했어요. 계속 두어도 돼요.` : G.pos.t !== s && d.st === 'on' ? [d.seen ? '' : `${o} 쪽 화면이 닫혀 있어요. 돌아오면 이어져요.`, pushAsk()].filter(Boolean).join('<br>') : ''}</p>`;
    acts(d.st === 'over' ? [['한 판 더', async () => { const [ok, x] = await duPost('', { again: id, side: s > 0 ? 'b' : 'w' }).catch(() => [0, {}]); go(x.id ? 'duel-' + x.id : 'duel'); }], ['총평 보기', () => go('report-' + +d.id), 'main']] : d.st === 'no' ? [['돌아가기', () => go('duel'), 'main']] : d.st === 'ask' ? (called(d) ? [['거절', () => send({ act: 'no' })], ['받기', () => send({ act: 'yes' }), 'main']] : [['신청 취소', () => send({ act: 'no' })]])
      : asked ? [['거절', () => send({ act: 'deny' })], ['받아들이기', () => send({ act: 'allow' }), 'main']] : sure ? [['계속 두기', () => { sure = 0; draw2(); }], ['기권하기', () => { sure = 0; send({ act: 'resign' }); }, 'main']] : [['기권', () => { sure = 1; draw2(); }], ['무승부 제안', () => send({ act: 'ask', k: 'draw' })], ['무르기 부탁', () => send({ act: 'ask', k: 'undo' })]]);
  };
  const take = x => {
    if (x.st === 'open') return go('duel'); skew = Date.now() - x.now; const first = !d, was = d; if (d && x.v < d.v) return; const same = d && x.v === d.v && x.seen === d.seen && G.ucis.length === x.u.length; d = x; if (same) return;
    if (first) { set(START, sideOf(d), { on: false }); t = tok; for (const u of d.u) { const m = G.pos.parse(u); G.sans.push(G.pos.san(m)); G.ucis.push(u); G.pos.make(m); G.fens.push(G.pos.fen()); } const l = d.u.at(-1); if (l) marks = { last: [G.pos.sq(l.slice(0, 2)), G.pos.sq(l.slice(2, 4))] }; G.strip = 1; draw(); G.user = user; }
    else { let c = 0; while (c < d.u.length && d.u[c] === G.ucis[c]) c++; while (G.ucis.length > c) pop(); for (const u of d.u.slice(c)) { const m = G.pos.parse(u); if (!m) { $('foe').innerHTML = '<p>판이 어긋났어요. 앱을 새로고침해 주세요.</p>'; return; } push(m); if (G.pos.t === sideOf(d)) nudge(to(m)); } }
    G.on = d.st === 'on'; busy = false; if (was?.st !== 'over' && d.st === 'over') { const g = duFile(d); if (!first) fx(d.r === (sideOf(d) > 0 ? 'w' : 'b') ? 'yes' : 'no'); if (g) study(g).catch(() => {}); } draw2(); paint();
  };
  const user = async m => { // 먼저 화면에 두고 보낸다. 답이 없으면 같은 수를 다시 보낸다
    const n = G.ucis.length, u = G.pos.uci(m), san = G.pos.san(m); sure = 0; push(m); sending = true; draw2(); const end = G.pos.end() || (rep() ? 'rep' : ''); G.on = !end;
    for (;;) { const ok = await send({ act: 'move', u, n, end, san }); if (t !== tok) return; if (ok !== null) break; late++; draw2(); await wait(1500); if (t !== tok) return; } sending = false; rouse();
  };
  $('say').onclick = async e => { const a = e.target.closest('[data-push]'); if (!a || t !== tok || a.ariaBusy) return; buzz(); a.ariaBusy = true; await pushDo(a.dataset.push); if (t === tok && d) { draw2(); if (pushSub) $('say').querySelector('.dm').textContent = '알림을 켰어요. 앱을 닫아 두어도 내 차례를 알려드려요.'; } pushMsg = ''; };
  const tick = setInterval(() => { if (t !== tok) return clearInterval(tick); if (d?.clk && d.st === 'on') for (const e of document.querySelectorAll('.pl time')) { const l = left(+e.dataset.s); e.textContent = clock(l); e.classList.toggle('low', l < 20000); } }, 200);
  (async () => { while (t === tok) {
    if (document.hidden) { await nap(1200); continue; } if (sending) { await nap(300); continue; }
    const v0 = d?.v, s0 = d?.seen, t0 = Date.now();
    try {
      const x = d ? await duWait('/' + id, { act: 'wait', v: v0, seen: s0, look: looking() }) : await duGet('/' + id); if (t !== tok) return;
      if (!sending) { const l = late; late = 0; take(x); if (l > 2) draw2(); }
      if (v0 !== undefined && x.v === v0 && x.seen === s0 && Date.now() - t0 < 3000) await nap(1200); // 기다려 주지 않는 서버라면 예전처럼 묻는다
    } catch (e) {
      if (t !== tok) return; if (e.message === '404') { $('foe').innerHTML = ''; say('없는 판이에요', ''); return; } if (d && e.name === 'AbortError' && Date.now() - t0 < 15000) continue;
      late++; if (d && late === 3) draw2(); if (!d) $('foe').innerHTML = '<p>서버에 연결할 수 없어요. 다시 시도하는 중이에요…</p>'; await nap(1200);
    }
  } })();
}
