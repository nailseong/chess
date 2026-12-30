/* ---------- 상대: 레이팅 숫자 하나로 세기가 정해진다. 값은 bench/strength.js로 서로 붙여서 맞췄다 ---------- */
const gwa = w => w + ((w.charCodeAt(w.length - 1) - 0xAC00) % 28 > 0 || /[1367-80]$/.test(w) ? '과' : '와');
const NICK = ['느긋한 비숍', '성급한 나이트', '수줍은 폰', '졸린 룩', '고집 센 퀸', '새벽의 폰', '산책하는 킹', '꼼꼼한 룩', '배고픈 나이트', '웃는 비숍', '말 없는 퀸', '용감한 폰', '느린 우체부', '골목 고수', '동네 사서', '비 오는 화요일', '초저녁 별', '식은 커피', '낡은 시계', '파란 우산', '긴 복도', '조용한 도서관', '마지막 버스', '겨울 귤'];
const pickFoe = r => { let z; do z = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; while (!z); const n = NICK.filter(x => x !== S.game?.opp?.n); return { n: n[Math.random() * n.length | 0], r: Math.round(Math.max(250, Math.min(1733, r + z * 90))) }; };
const playing = () => S.game?.mode === 'match' && !S.game.over;
/* 시간제한: [한 사람의 시간(초), 한 수마다 더하는 시간(초)] */
const TC = { '15+10': [900, 10], '10': [600, 0], '0': null }, TCN = [['15분 + 10초', '15+10'], ['10분', '10'], ['제한 없음', '0']], tcOf = () => S.tc in TC ? S.tc : '15+10';
let quick = 0;
/* 대국 창: 시간을 고르고 상대를 찾거나 연습 게임으로 간다. 두던 판이 있으면 바로 그 판으로 */
function openMatch() {
  if (playing()) return go('game-play'); const free = S.game && !S.game.over;
  modal('랭크전', `<p class="sm">시간</p>${sg(TCN, tcOf(), ['tc', '시간'])}${bt('상대 찾기', 'data-find')}${bt(free ? '연습 게임<em>진행 중</em>' : '연습 게임', free ? '#game-play' : '#game', 'o')}`, e => {
    const b = e.target.closest('[data-tc]'); if (b) { buzz(); S.tc = b.dataset.tc; save(); for (const x of b.parentElement.children) x.setAttribute('aria-pressed', x === b); }
    if (e.target.closest('[data-find]')) { buzz(); wake(); shut(); quick = 1; go('match'); } });
}
function match() {
  if (playing()) return go('game-play'); quick = 0; const t = tok, E = $('list'), tc = tcOf();
  const m = S.elo || mine0(), my = Math.round(m.r), o = pickFoe(my), side = Math.random() < .5 ? 1 : -1;
  const card = (n, r, sub, w) => `<div class="vs"><img src="${ART[w > 0 ? 'w2' : 'b2']}" alt=""><div><b>${n}</b><span class="dm">${sub}</span></div>${r ? nu(r, 40, 'R') : ''}</div>`;
  E.className = 'pg'; E.innerHTML = `<p class="dm">${TCN.find(x => x[1] === tc)[0]}</p><div class="find">${card(esc(me?.name || '나'), S.elo ? my : '', S.elo ? `${m.w}승 ${m.d}무 ${m.l}패` : '첫 대국', side)}<div class="vs" id="vw" role="status"><div class="wt"></div><div><b>찾는 중</b><span class="dm">비슷한 레이팅의 컴퓨터</span></div></div><p id="fm"></p></div><div class="end">${bt('취소', '#', 'o x')}</div>`; $('back').hidden = true;
  wait(1100 + Math.random() * 700).then(() => {
    if (t !== tok) return; const [w, , l] = [1, .5, 0].map(s => Math.round(glicko(m, o.r, s).r) - my); buzz(20); clack('', 0);
    $('vw').outerHTML = card(o.n, o.r, '컴퓨터', -side); $('fm').textContent = `${side > 0 ? '백' : '흑'}, 승리 +${w}, 패배 −${-l}`;
    wait(1900).then(() => { if (t !== tok) return; S.game = { id: Date.now(), t: Date.now(), mode: 'match', opp: o, fens: [new Pos(START).fen()], sans: [], ucis: [], side, ...(TC[tc] ? { clk: TC[tc], ms: [TC[tc][0] * 1000, TC[tc][0] * 1000] } : {}) }; save(); go('game-play'); });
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
/* 오프라인에서 끝난 판이 남아 있으면 다시 이어졌을 때 올린다 */
const arcLate = () => { if (arcs().some(x => x.q)) arcSync(); };
const graded = e => { const x = arcs().find(z => z.id === e.id); if (!x || x.a) return; x.a = { ac: e.ac, ch: e.ch, sg: [e.seen, e.got], hi: Math.max(...e.w) }; x.q = 1; arcSave(); arcSync(); };
const arcSync = () => arcBusy ||= (async () => {
  if (!shared || plain) return; const key = arcs() && arcKey, z = ARC.reduce((a, x) => Math.max(a, x.z || 0), 0), x = await api('api/archive?since=' + z, { cache: 'no-store', ms: 15000 }); if (!x.ok || key !== arcKey) return;
  const M = new Map(ARC.map(x => [x.id, x])); for (const g of (await x.json()).games) { const o = M.get(g.id); if (!o || !o.q || g.a && !o.a) M.set(g.id, g); } if (key !== arcKey) return; ARC = [...M.values()]; arcSave();
  for (;;) { const L = ARC.filter(x => x.q).slice(0, 40); if (!L.length) break; const r = await (await post('api/archive', { games: L.map(({ q, z, ...g }) => g) }, 15000)).json(); if (key !== arcKey) return; for (const g of L) { delete g.q; g.z = r.z; } arcSave(); }
  if (location.hash.startsWith('#me')) route();
})().catch(() => {}).finally(() => { arcBusy = null; });
const expand = a => { const p = new Pos(a.f || START), g = { id: a.id, t: a.t, mode: a.m, opp: { n: a.o[0], r: a.o[1] }, fens: [p.fen()], sans: [], ucis: a.u.split(' '), side: a.s, r: a.r, y: a.y, from: a.from, over: true, ...(a.p ? { sp: a.p.split(',').map(Number) } : {}), ...(a.c ? { clk: a.c, ms: [a.l, 0] } : {}) }; for (const u of g.ucis) { const m = p.parse(u); g.sans.push(p.san(m)); p.make(m); g.fens.push(p.fen()); } return g; };
const gameOf = id => S.game && S.game.id === id && S.game.over ? S.game : (x => x && expand(x))(arcs().find(x => x.id === id));
/* 오프라인에 필요한 파일이 이 기기에 모두 있는지 보고, 빠진 것이 있으면 받는다. 엔진과 글꼴까지 있어야 비행기에서 끝까지 둘 수 있다 */
const OFFL = ['./', 'sf.js', 'sf.wasm', 'hahmlet.woff2', 'instrument.woff2', 'puzzles-1.txt', 'home-lt.png', 'home-dk.png'], offNeed = () => [...OFFL, ...flat() ? [] : [...'wb'].flatMap(w => [...'123456'].map(t => `p3/${w}${t}.png`))];
const offBox = async () => { const k = (await caches.keys()).filter(x => x.startsWith('chess-')); return k.length ? caches.open(k.at(-1)) : null; };
const offLack = async () => { const c = await offBox(); if (!c) return offNeed(); const h = await Promise.all(offNeed().map(f => c.match(f))); return offNeed().filter((_, i) => !h[i]); };
let offT = '';
async function offRow(get) {
  const E = $('oset'); if (plain || !navigator.serviceWorker || !window.caches) return E.innerHTML = ''; const draw = (t, h = '') => E.innerHTML = li('오프라인 사용', t, h);
  try {
    if (!offT) draw('확인 중'); let L = await offLack();
    if (L.length && get) { draw(offT = '받는 중'); await Promise.race([navigator.serviceWorker.ready, wait(20000)]); const c = await offBox(); if (!c) throw 0; for (const f of await offLack()) await c.add(f); navigator.storage?.persist?.().catch(() => {}); L = await offLack(); }
    else if (offT === '받는 중') return; L.length ? draw(offT = '받기', 'data-off') : draw(offT = '준비됨');
  } catch { draw(offT = '받기 실패, 다시 받기', 'data-off'); }
}
$('oset').onclick = e => { if (e.target.closest('[data-off]')) { buzz(); offRow(true); } };
/* ---------- 정석: 이름 붙은 수순 3,800여 개(lichess-org/chess-openings, CC0). 순서가 달라도 같은 포지션이면 정석으로 본다 ---------- */
let BK = null; const bkKey = f => f.split(' ').slice(0, 3).join(' ');
function book() {
  if (BK) return BK; BK = new Map(); const s = '/*BOOK*/', A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', sq = c => { const i = A.indexOf(c); return 'abcdefgh'[i % 8] + ((i >> 3) + 1); }, p = new Pos(START); let i = 0;
  const walk = () => { const k = bkKey(p.fen()); let n = 0; while (i < s.length && s[i] !== ')') { const u = sq(s[i]) + sq(s[i + 1]); i += 2; let c = 1; if (s[i] === '(') { i++; p.make(p.parse(u)); c += walk(); p.undo(); i++; } n += c; const M = BK.get(k) || BK.set(k, new Map()).get(k); M.set(u, (M.get(u) || 0) + c); } return n; };
  walk(); return BK;
}
const replay = (id, at = 0) => { const g = gameOf(id); if (!g) return; S.lab = { f: g.fens[0], t: line2tree(g.ucis), p: g.ucis.slice(0, at).map(() => 0), side: g.side, eng: 1, past: id }; save(); if (location.hash.startsWith('#past')) { swap('#lab'); route(); } else go('lab'); };
/* ---------- 프로필: 기록과 설정 ---------- */
const WHY = { mate: '체크메이트', resign: '기권', quit: '상대 기권', time: '시간 초과', stalemate: '스테일메이트', material: '기물 부족', fifty: '50수 규칙', rep: '3회 동형 반복', agree: '합의' };
const AX = [['오프닝', '10수까지 정확도'], ['미들게임', '기물이 많을 때 정확도'], ['엔드게임', '기물이 적을 때 정확도'], ['수비', '공격받은 기물을 지킨 비율'], ['공격', '상대 실수를 활용한 비율'], ['마무리', '승률 80%를 넘긴 판의 득점']];
function skills(L) { // 분석이 끝난 판만 쓴다. 자료가 모자란 항목은 비워 둔다
  const T = [...Array(6)].map(() => [0, 0]), add = (i, a, n) => { T[i][0] += a; T[i][1] += n; };
  for (const { a, r } of L) { if (!a?.ac) continue; ['o', 'm', 'e'].forEach((k, i) => add(i, a.ac[k][0], a.ac[k][1])); add(3, a.ch.leave[1] * 100, a.ch.leave[0]); add(4, (a.ch.miss[1] + a.sg[1]) * 100, a.ch.miss[0] + a.sg[0]); if (a.hi >= 80) add(5, r * 100, 1); }
  return T.map(([s, n], i) => n >= [10, 10, 10, 4, 4, 2][i] ? Math.round(s / n) : null);
}
function radar(now, old) {
  const q = (i, r) => { const a = -Math.PI / 2 + i * Math.PI / 3; return [171 + Math.cos(a) * r, 142 + Math.sin(a) * r]; }, po = V => V.map((v, i) => q(i, 1.08 * (v ?? 0)).map(x => x.toFixed(1)).join()).join(' ');
  return `<svg class="cv" viewBox="0 -6 342 296" role="img" aria-label="실력, ${AX.map((x, i) => `${x[0]} ${now[i] ?? '자료 부족'}`).join(', ')}">${[33, 67, 100].map(v => `<polygon class="hx" points="${po(Array(6).fill(v))}"/>`).join('')}${old ? `<polygon class="hx" stroke-dasharray="4 4" points="${po(old)}"/>` : ''}<polygon class="po" points="${po(now)}"/>${AX.map((x, i) => { const [a, b] = q(i, 125); return `<text x="${a.toFixed(1)}" y="${(b - 3).toFixed(1)}" text-anchor="${i % 3 === 0 ? 'middle' : i < 3 ? 'start' : 'end'}">${x[0]}<tspan x="${a.toFixed(1)}" dy="17">${now[i] ?? '-'}</tspan></text>`; }).join('')}</svg>`;
}
function graph(H) { // 레이팅 그래프: 가로는 날짜, 세로는 점수
  const R = H.map(x => x[0]), min = Math.min(...R), max = Math.max(...R), st = [20, 40, 50, 100, 200, 400].find(s => (max - min) / s <= 3) || 500, lo = Math.floor(min / st) * st, hi = Math.max(lo + st, Math.ceil(max / st) * st), n = Math.max(1, R.length - 1), X = i => 44 + i / n * 290, Y = v => 160 - (v - lo) / (hi - lo) * 150, L = []; for (let v = lo; v <= hi; v += st) L.push(v);
  const D0 = H.map((x, i) => [i, x[3] ? md(x[3]) : '']).filter(([i, d]) => d && d !== (H[i - 1]?.[3] ? md(H[i - 1][3]) : '')), D = []; for (const [i, d] of D0) if ((!D.length || X(i) - X(D.at(-1)[0]) >= 62) && D.length < 5) D.push([i, d]);
  const P = R.map((v, i) => `${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('L');
  return `<svg class="cv gr" viewBox="0 0 342 188" role="img" aria-label="레이팅 그래프, ${R[0]}에서 ${R.at(-1)}">${L.map(v => `<path class="gx" d="M44 ${Y(v).toFixed(1)}H342"/><text x="34" y="${(Y(v) + 5).toFixed(1)}" text-anchor="end">${v}</text>`).join('')}<path class="ar0" d="M${P}L${X(n).toFixed(1)} 160L44 160Z"/><path class="ln0" d="M${P}"/><path class="cur" d=""/><circle class="pt" cx="${X(R.length - 1).toFixed(1)}" cy="${Y(R.at(-1)).toFixed(1)}" r="7"/>${D.map(([i, d]) => `<text x="${X(i).toFixed(1)}" y="186" text-anchor="${i === 0 ? 'start' : X(i) > 318 ? 'end' : 'middle'}">${d}</text>`).join('')}</svg>`;
}
const md = t => { const d = new Date(t); return `${d.getMonth() + 1}.${d.getDate()}`; };
/* 날마다 그날까지의 최근 20판으로 실력을 다시 매긴다 */
const past6 = L => { const O = [...L].sort((a, b) => a.t - b.t), R = []; O.forEach((x, i) => { if (i + 1 >= 3 && (i === O.length - 1 || new Date(x.t).toDateString() !== new Date(O[i + 1].t).toDateString())) R.push({ t: x.t, v: skills(O.slice(Math.max(0, i - 19), i + 1)) }); }); return R; };
const day = t => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const rowOf = x => { const e = x.e, d = e ? e[1] - e[0] : 0; return `<a class="li" href="#report-${x.id}"><span class="rs ${x.r === 1 ? 'w' : ''}">${x.r === 1 ? '승' : x.r === 0 ? '패' : '무'}</span><b>${esc(x.o[0])}${x.o[1] ? ` <small>${x.o[1]}</small>` : ''}</b><span>${e ? `${d < 0 ? '−' : '+'}${Math.abs(d)}` : x.m === 'pvp' ? '친구' : '연습'}</span>${CH()}</a>`; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let meF = 'all';
/* 자주 둔 오프닝: 막대 길이는 판 수, 칸은 승, 무, 패 */
const QM = 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.500 9.500a2.500 2.500 0 1 1 3.600 2.200c-.7.400-1.100.900-1.100 1.600v.2M12 16.600v.1';
const opbar = (n, R, max) => { const t = R[0] + R[1] + R[2], q = Math.round((R[0] + R[1] / 2) / t * 100); return `<div class="opb" role="img" aria-label="${n}, ${t}판, ${R[0]}승 ${R[1]}무 ${R[2]}패, 승률 ${q}%"><b>${n}</b><span class="dm">승률 ${q}%</span><div><u style="width:${(t / max * 84).toFixed(1)}%">${R.map((v, i) => v ? `<i class="${'wdl'[i]}" style="flex:${v}"></i>` : '').join('')}</u><em>${t}판</em></div></div>`; };
/* 정확도 추이: 점선은 평균 */
const accLine = Q => { const V = Q.map(x => x.v), lo = Math.min(...V) - 3, hi = Math.max(...V) + 3, X = i => (6 + i / (Q.length - 1) * 330).toFixed(1), Y = v => (86 - (v - lo) / (hi - lo) * 78).toFixed(1), a = mean(Q), z = Q.length - 1; return `<svg class="wv ak" viewBox="0 0 342 112" role="img" aria-label="정확도 ${Math.round(V[0])}%에서 ${Math.round(V[z])}%"><path class="ax" d="M0 ${Y(a)}H342"/><path class="l up" d="M${V.map((v, i) => `${X(i)} ${Y(v)}`).join('L')}"/><circle class="ok" cx="${X(z)}" cy="${Y(V[z])}" r="6"/><text x="0" y="109">${md(Q[0].t)}</text><text x="342" y="109" text-anchor="end">${md(Q[z].t)}</text></svg>`; };
const recs = (n, w, d, l) => { const t = w + d + l, q = t ? Math.round((w + d / 2) / t * 100) : 0; return `<div class="rec"><b>${n}</b><span class="dm">${w}승 ${d}무 ${l}패</span>${nu(q + '%', 24)}<div class="br1" role="img" aria-label="승률 ${q}%"><i style="width:${q}%"></i></div></div>`; };
function mePage(sub) {
  const A = [...arcs()].reverse(), E = $('list'), m = S.elo; E.className = 'tb';
  if (sub === 'people') { // 주인만 보는 화면
    E.className = ''; if (!me?.owner) return go('me'); const t = tok, HOW = { google: 'Google', linked: 'Google 연결', own: '자기 비밀번호', shared: '같이 쓰는 비밀번호' }; E.innerHTML = '<p class="none">불러오는 중</p>';
    api('api/people', { cache: 'no-store', ms: 10000 }).then(async x => { if (t !== tok) return; if (!x.ok) throw 0; const L = (await x.json()).people, row = p => `<div class="ppl"><b>${esc(p.name || '별명 없음')}</b><span class="${p.how === 'shared' ? 'dn' : ''}">${HOW[p.how]}</span><em>${p.devices ? `기기 ${p.devices}대` : p.at ? '로그아웃' : '로그인 기록 없음'}${p.at ? `, ${day(p.at)}` : ''}</em>${p.push == null ? '' : `<small>알림 ${p.push ? `${p.push}대` : '꺼짐'}${p.sent ? `, ${new Date(p.sent).toLocaleTimeString('ko', { hour: 'numeric', minute: '2-digit' })} ${{ 0: '받을 기기 없음', 1: '접속 중이라 생략', '-1': '연결 실패' }[p.code] || (p.code < 300 ? '전송' : `거절(${p.code})`)}` : ''}</small>`}</div>`, g = L.filter(p => p.guest);
      E.innerHTML = `<div><h2>등록 이름</h2>${L.filter(p => !p.guest).map(row).join('')}</div>${L.some(p => p.how === 'shared') ? '<p class="gd">붉은 글씨는 같이 쓰는 비밀번호로 로그인 가능한 이름</p>' : ''}<div><h2>Google 가입 ${g.length}명</h2>${g.map(row).join('') || '<p class="none">없음</p>'}</div>`; }).catch(() => { if (t === tok) E.innerHTML = '<p class="none">불러오기 실패</p>'; }); return;
  }
  const tab = sub === 'skill' || sub === 'games' ? sub : ''; $('cnt').innerHTML = `<a class="rt" href="#me-set" aria-label="설정">${I('M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5', 26)}</a>`; tabs('me');
  const top = `<div class="sg t" role="tablist">${[['', '기록'], ['skill', '실력'], ['games', '대국']].map(([k, n]) => `<button type="button" role="tab" data-t="${k}" aria-selected="${k === tab}">${n}</button>`).join('')}</div>`;
  E.onclick = e => { const b = e.target.closest('button[data-t]'), f = e.target.closest('[data-f]'); if (b) { buzz(); swap('#me' + (b.dataset.t ? '-' + b.dataset.t : '')); route(); } if (f) { buzz(); meF = f.dataset.f; mePage('games'); } if (e.target.closest('[data-ax]')) { buzz(); modal('항목', `<div class="axs">${AX.map(x => li(x[0], x[1])).join('')}</div>`); } }; // html에도 data-t(화면 색)가 있어서 단추만 고른다
  const of = L => [1, .5, 0].map(r => L.filter(x => x.r === r).length);
  if (tab === 'games') {
    const F = { all: ['전체', () => 1], match: ['레이팅', x => x.m === 'match'], pvp: ['친구', x => x.m === 'pvp'], free: ['연습', x => x.m === 'free'], lost: ['패배', x => x.r === 0] }, L = A.filter(F[meF][1]);
    E.innerHTML = top + (A.length ? `<div class="opt gap">${Object.entries(F).filter(([k]) => k === 'all' || k === meF || A.some(F[k][1])).map(([k, [n]]) => `<button type="button" data-f="${k}" aria-pressed="${k === meF}">${n}</button>`).join('')}</div>` : '') + `<div class="gap">${L.slice(0, 300).map(rowOf).join('') || '<p class="none">대국 없음</p>'}</div>`; return;
  }
  if (tab === 'skill') {
    const done = A.filter(x => x.a?.ac), P6 = past6(done), op = {}; for (const x of A) if (x.b) (op[x.b.split(', ')[0]] ||= []).push(x); const ops = Object.entries(op).sort((a, b) => b[1].length - a[1].length).slice(0, 5), old6 = P6.length > 1 ? AX.map((_, i) => P6.find(p => p.v[i] != null)?.v[i] ?? null) : null;
    const Q = accs(), Q1 = Q.slice(-20), Q0 = Q.slice(-40, -20);
    E.innerHTML = top + (Q1.length >= 3 ? `<div class="ac sk"><div><span>정확도</span><b>${mean(Q1)}%</b>${Q0.length >= 5 ? diff(mean(Q1) - mean(Q0)) : ''}</div><p>최근 ${Q1.length}판 평균${Q0.length >= 5 ? `, 그 앞 ${Q0.length}판과 비교` : ''}</p></div>${accLine(Q1)}` : '') + (done.length >= 3 ? `<div class="rdw"><button type="button" class="rt" data-ax aria-label="항목 설명">${I(QM, 24)}</button><div id="rdr" class="gap"></div></div><p class="sm" id="rdt"></p>${P6.length > 1 ? `<input id="sl" type="range" min="0" max="${P6.length - 1}" value="${P6.length - 1}" aria-label="날짜">` : ''}` : `<p class="none">총평 3판부터 표시, 현재 ${done.length}판</p>`)
      + (ops.length ? `<div class="sc2"><p class="sm">자주 둔 오프닝</p><p class="sm lgd"><i class="w"></i>승<i class="d"></i>무<i class="l"></i>패</p></div>${ops.map(([n, L]) => opbar(n, of(L), ops[0][1].length)).join('')}` : '');
    const show6 = k => { const p = P6[k]; if (!p || !$('rdr')) return; $('rdr').innerHTML = radar(p.v, k ? old6 : null); $('rdt').textContent = `${md(p.t)} 기준 최근 ${Math.min(20, done.length)}판${k ? `, 점선 ${md(P6[0].t)}` : ''}`; }; show6(P6.length - 1); if ($('sl')) $('sl').oninput = e => { buzz(); show6(+e.target.value); }; return;
  }
  const h = m?.h || [], best = m ? Math.max(...h.map(x => x[0]), Math.round(m.r)) : 0, d10 = h.length > 1 ? h.at(-1)[0] - (h.at(-11) || h[0])[0] : 0, H = h.slice(-40), all = [m?.w || 0, m?.d || 0, m?.l || 0], fr = of(A.filter(x => x.m === 'pvp')), pr = of(A.filter(x => x.m === 'free')), sum = L => L.reduce((a, b) => a + b, 0), rows = [['대국', all], ['친구', fr], ['연습', pr]].filter(x => sum(x[1]));
  E.innerHTML = top + `<div class="big2">${nu(m ? Math.round(m.r) : '-', 56, 'R')}<p class="sm" id="gt">${m ? `최고 ${best}<br>최근 ${Math.min(10, h.length - 1)}판 <b class="${d10 < 0 ? 'dn' : 'up'}">${d10 < 0 ? '−' : '+'}${Math.abs(d10)}</b>` : '첫 대국 전'}</p></div>${h.length > 1 ? graph(H) : '<p class="none">대국 2판부터 그래프 표시</p>'}`
    + (rows.length ? `<div class="sc2"><p class="sm">전적</p><p class="sm">승률</p></div>${rows.length > 1 ? recs('전체', ...[0, 1, 2].map(i => sum(rows.map(x => x[1][i])))) : ''}${rows.map(([n, L]) => recs(n, ...L)).join('')}${h.length > 10 ? recs('최근', ...[1, .5, 0].map(r => h.slice(-10).filter(x => x[2] === r).length)) : ''}` : '');
  const v = E.querySelector('.gr'); if (v) v.onpointerdown = v.onpointermove = e => { if (e.type === 'pointermove' && e.pointerType === 'mouse' && !e.buttons) return; const b = v.getBoundingClientRect(), n = Math.max(1, H.length - 1), i = Math.max(0, Math.min(n, Math.round(((e.clientX - b.left) / b.width * 342 - 44) / 290 * n))), z = H[i], o = z[1] < 10 ? BOT[z[1]] : z[1]; v.querySelector('.cur').setAttribute('d', `M${(44 + i / n * 290).toFixed(1)} 10V160`); $('gt').innerHTML = `${z[3] ? md(z[3]) : ''} <b>${z[0]}</b><br>${o} 상대 ${RES(z[2])}`; };
}
/* ---------- 푸시 알림: 앱을 닫아 두어도 신청과 내 차례를 받는다 ---------- */
let pushSub = null, pushMsg = '';
const pushCan = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushPost = async (act, s = pushSub) => { const j = s.toJSON(), x = await api('api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ act, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }), ms: 20000 }); if (!x.ok) throw Error(x.status); return x.json(); };
const PON = 'pocket-chess-push', b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function pushFind() { // 켜 둔 기기면 서버에 다시 알려 둔다. 휴대폰이 등록을 지웠거나 서버 열쇠가 바뀌었으면 새로 등록한다
  if (plain || !me || !pushCan() || Notification.permission !== 'granted') return; const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (!s && !kv.get(PON)) return;
  const x = await api('api/push', { cache: 'no-store', ms: 10000 }), key = x.ok && (await x.json()).key, had = s?.options?.applicationServerKey;
  if (!s || key && had && b64u(had) !== key.replace(/=+$/, '')) await pushOn(); else { await pushPost('on', s); pushSub = s; kv.set(PON, '1'); } if (location.hash === '#duel' && DU) duLobby(true); bellDot();
}
async function pushOn() {
  if (await Notification.requestPermission() !== 'granted') return; const r = await navigator.serviceWorker.ready, x = await api('api/push', { cache: 'no-store', ms: 10000 }); if (!x.ok) throw Error(x.status);
  const k = Uint8Array.from(atob((await x.json()).key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt()), o = await r.pushManager.getSubscription(); if (o) await o.unsubscribe();
  const s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k }); await pushPost('on', s); pushSub = s; kv.set(PON, '1');
}
/* 내 차례 알림. set: 설정 화면에서는 켜고 끄는 스위치로 보인다 */
const pushCard = set => {
  const msg = pushMsg ? `<p class="cred">${pushMsg}</p>` : ''; if (!pushCan()) return ios && !alone ? li('내 차례 알림', '홈 화면에 추가 필요', 'data-push="how"') : set ? li('내 차례 알림', '지원 안 됨') : '';
  if (Notification.permission === 'denied') return li('내 차례 알림', '휴대폰 설정에서 허용 필요') + msg;
  return set ? sw('내 차례 알림', pushSub, `data-push="${pushSub ? 'off' : 'on'}"`, 'l2') + (pushSub ? li('시험 알림', '', 'data-push="test"') : '') + msg : pushSub ? '' : li('내 차례 알림', '켜기', 'data-push="on"') + msg;
};
async function pushDo(k) {
  pushMsg = ''; if (k === 'how') return $('app2').onclick();
  try {
    if (k === 'on') await pushOn(); if (k === 'off') { await pushPost('off').catch(() => {}); await pushSub.unsubscribe(); pushSub = null; kv.set(PON, null); }
    if (k === 'test') { const { code } = await pushPost('test'); pushMsg = code >= 200 && code < 300 ? '시험 알림 전송' : `전송 실패(${code}), 알림 다시 켜기 필요`; if (code === 404 || code === 410 || code === 0) { await pushSub.unsubscribe(); pushSub = null; } }
  } catch (e) { pushMsg = '서버 연결 안 됨'; }
  if (location.hash === '#duel') { $('list').dataset.s = ''; duLobby(); }
}
/* 홈의 종: 꺼져 있으면 점이 붙고, 누르면 바로 허용 창을 띄운 뒤 시험 알림까지 보낸다 */
const pushLive = () => !!pushSub || pushCan() && Notification.permission === 'granted' && !!kv.get(PON), BELL = 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 21h4';
const bell = () => { const on = pushLive(); return `<button type="button" id="bell" class="md${on ? '' : ' off'}" aria-label="알림${on ? '' : ', 꺼짐'}" ${me?.duel ? '' : 'data-in="알림은 로그인 필요"'}>${I(BELL, 25)}</button>`; };
const bellDot = () => { const e = $('bell'); if (e) e.outerHTML = bell(); };
async function bellBox() {
  const out = pushCan() ? '' : inApp === 'kakao' ? li('바깥 브라우저로 열기', '', 'data-out') : ios ? '' : '<p class="sm">Chrome에서 열면 사용 가능</p>', and = /Android/.test(navigator.userAgent), web = /SamsungBrowser/.test(navigator.userAgent) ? '삼성 인터넷' : 'Chrome';
  const draw = () => { const no = pushCan() && Notification.permission === 'denied'; modal('알림', `<p class="sm">친선전 신청과 내 차례를 알림</p>${pushCard(true)}${out}${no ? `<p class="sm">${and ? '주소창 왼쪽 아이콘, 권한에서 알림 허용. 설치한 앱은 아이콘을 길게 눌러 앱 정보에서 허용' : '기기의 설정, 알림에서 체스 허용'}</p>` : pushSub && and ? '<p class="sm">시험 알림이 안 오면 휴대폰 설정에서 ' + web + ' 알림을 켜고, 배터리의 자동 절전 예외 앱에 ' + web + ' 추가</p>' : ''}`, act); };
  const run = async k => { await pushDo(k); if (k === 'on' && pushSub) await pushDo('test'); bellDot(); if ($('mod').open) draw(); pushMsg = ''; };
  const act = e => { if (e.target.closest('[data-out]')) { location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.origin + location.pathname); return; } const b = e.target.closest('[data-push]'); if (!b || b.ariaBusy) return; buzz(); b.ariaBusy = true; if (b.dataset.push === 'how') shut(); run(b.dataset.push); };
  draw(); if (pushCan() && !pushLive() && Notification.permission !== 'denied') await run('on');
}
/* 대국 화면에서 상대를 기다릴 때, 알림이 꺼져 있으면 바로 켤 수 있게 한 줄로 묻는다 */
const pushAsk = () => pushSub || plain ? '' : pushMsg ? pushMsg : !pushCan() ? ios && !alone ? '<a class="tog" data-push="how">홈 화면에 추가하고 내 차례 알림 받기</a>' : '' : Notification.permission === 'denied' ? '알림 꺼짐, 휴대폰 설정에서 허용 필요' : '<a class="tog" data-push="on">내 차례 알림 켜기</a>';
/* 이 화면을 정말 보고 있는지. 컴퓨터는 창이 앞에 있고 1분 안에 만졌을 때만 */
let touchT = Date.now(); for (const k of ['pointerdown', 'pointermove', 'keydown', 'focus']) addEventListener(k, () => touchT = Date.now(), { passive: true });
const looking = () => !document.hidden && document.hasFocus() && (matchMedia('(pointer:coarse)').matches || Date.now() - touchT < 60000);
/* 상대가 뒀을 때: 안드로이드는 짧게 두 번 떨리고, 어디서나 둔 칸이 반짝인다. 아이폰은 손으로 누를 때만 진동을 낼 수 있다 */
const nudge = s => { buzz([22, 60, 34]); if (matchMedia('(prefers-reduced-motion:reduce)').matches) return; const e = document.querySelector(`#bd [data-s="${s}"]`), c = '#F0BC2E'; e?.animate([{ boxShadow: `inset 0 0 0 0 ${c}` }, { boxShadow: `inset 0 0 0 6px ${c}` }, { boxShadow: `inset 0 0 0 0 ${c}` }], { duration: 420, iterations: 2, delay: 140 }); };
const pushClear = tag => navigator.serviceWorker?.ready.then(r => r.getNotifications({ tag })).then(L => L.forEach(n => n.close())).catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (/^#[a-z0-9-]*$/.test(e.data?.go || '')) location.hash = e.data.go; });
/* ---------- 친구랑 두기: 판과 시계는 맥미니가 갖고, 바뀌면 서버가 바로 알려 준다. 화면은 '달라지면 답해 줘'라고 물어 두고 기다린다 ---------- */
let DU = null, duT = 0, duErr = '', skew = 0;
const duGet = async (p = '') => { const x = await api('api/duels' + p, { cache: 'no-store', ms: 8000 }); if (x.status === 404 && !p) throw Error('old'); if (!x.ok) throw Error(x.status); return x.json(); };
const duPost = async (p, b) => { const x = await api('api/duels' + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b), ms: 10000 }); return [x.ok, await x.json(), x.status]; };
let hang = null, hang2 = null; // 기다리는 요청을 끊는 함수. 화면을 끄거나 다시 켤 때 쓴다
const duWait = async (p, b, hold = f => hang = f) => { const x = await api('api/duels' + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b), ms: 16000, stop: hold }); if (x.status === 404) throw Error('404'); if (!x.ok && x.status !== 409) throw Error(x.status); return x.json(); };
let rouse = () => {}; const nap = ms => new Promise(r => { const t = setTimeout(r, ms); rouse = () => { clearTimeout(t); r(); }; });
addEventListener('visibilitychange', () => { hang?.(); hang2?.(); if (!document.hidden) rouse(); }); addEventListener('online', () => { hang?.(); hang2?.(); rouse(); });
const foeOf = d => (d.my === 'w' ? d.b : d.w) || '친구', sideOf = d => d.my === 'w' ? 1 : -1, myTurn = d => d.st === 'on' && (d.u.length % 2 ? -1 : 1) === sideOf(d), called = d => d.st === 'ask' && !d.mine;
const duFile = d => { if (d.st !== 'over' || d.u.length < 2) return; const s = sideOf(d), g = expand({ id: +d.id, t: +d.id, m: 'pvp', o: [foeOf(d), null], s, u: d.u.join(' '), r: d.r === 'd' ? .5 : (d.r === 'w' ? 1 : -1) === s ? 1 : 0, y: d.why === 'resign' && (d.r === 'w' ? 1 : -1) === s ? 'quit' : d.why }); file(g); return g; };
/* 내가 둘 차례이거나 답할 신청. 지금 보고 있는 판은 세지 않는다 */
const here = () => location.hash.match(/^#duel-(\d+)/)?.[1], due = d => called(d) || myTurn(d), dues = () => DU && me ? DU.games.filter(d => d.id !== here() && due(d)) : [];
const duBadge = () => { const e = $('due'), n = dues().length; if (e) { e.textContent = n; e.hidden = !n; e.parentNode.ariaLabel = n ? `친선전, 내 차례 ${n}` : '친선전'; } };
/* 두는 중에 친구가 두면 위에서 내려왔다가 사라진다. 대국 신청은 상대가 기다리므로 어디서나 */
let popT = 0, popAt = 0, dueK = null; const popUp = d => { const e = $('pop'); e.innerHTML = `<b>${esc(foeOf(d))}</b><span>${called(d) ? '대국 신청' : '내 차례'}</span>${CH(20)}`; e.href = '#duel-' + d.id; popAt = Date.now(); e.classList.add('on'); clearTimeout(popT); popT = setTimeout(() => e.classList.remove('on'), 4000); };
$('pop').onclick = e => { if (Date.now() - popAt < 400) return e.preventDefault(); $('pop').classList.remove('on'); }; // 막 내려온 순간의 손가락은 다른 단추를 누르던 것
const duNews = () => { const L = DU.games.filter(due), K = d => d.id + d.st + d.u.length, was = dueK, look = !$('home').hidden || location.hash === '#duel', N = was ? L.filter(d => !was.has(K(d)) && d.id !== here()) : []; dueK = new Set(L.map(K)); duBadge();
  const p = look ? null : N.find(called) || (/^#(game-play|duel-\d+)$/.test(location.hash) && G?.on ? N[0] : null); if (p) popUp(p); if (p || look && N.length) { clack('', 0); buzz(30); } const n = dues().length; try { n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.(); } catch {} };
let duN = 0;
async function duPoll() { // 어느 화면에 있든 신청과 내 차례를 알려 준다
  const my = ++duN, t0 = Date.now(); let dull = false; clearTimeout(duT); hang2?.(); if (plain || !me?.duel || !$('login').hidden) return;
  if (!document.hidden) {
    const lob = location.hash === '#duel' && DU?.k && !duErr, k0 = DU?.k; try { const j = lob ? await duWait('/wait', { k: k0 }, f => hang2 = f) : await duGet(); if (my !== duN) return; DU = j; dull = lob && j.k === k0 && Date.now() - t0 < 3000; duErr = ''; } catch (e) { if (my !== duN) return; if (document.hidden || lob && e.name === 'AbortError') { duT = setTimeout(duPoll, 300); return; } duErr = off() ? '오프라인, 친선전은 인터넷 필요' : '서버 연결 안 됨'; }
    if (DU && me) { DU.games.forEach(duFile); duNews(); }
    if (!$('home').hidden) homeDuel(); if (location.hash === '#duel') duLobby(true);
  }
  duT = setTimeout(duPoll, location.hash !== '#duel' ? 9000 : DU?.k && !duErr && !dull && !document.hidden ? 0 : 2500); // 로비에서는 서버가 붙잡아 주므로 곧바로 다시 묻는다
}
const homeDuel = () => { const e = $('hd2'); if (!e) return; const G2 = DU?.games || [], c = G2.filter(called).length, n = G2.filter(myTurn).length, w = G2.some(d => d.st === 'open'); e.textContent = c ? `신청 ${c}` : n ? `내 차례 ${n}` : w ? '초대 중' : ''; e.hidden = !e.textContent; };
let duO = { side: 'r' }, inv = null, waitId = '';
/* 초대 링크(#join-코드). 로그인하기 전에 열었으면 적어 두었다가 들어온 뒤에 이어 간다 */
const JOIN = 'pocket-chess-join', codeOf = h => /^#join-([0-9a-f]{16})$/.exec(h)?.[1];
const peek = async c => { const x = await api('api/invite/' + c, { cache: 'no-store', ms: 8000 }), j = await x.json(); return x.ok ? j : { error: j.error }; };
const joinSoon = () => { try { const j = JSON.parse(kv.get(JOIN)); kv.set(JOIN, null); return j && Date.now() - j.t < 3600000 ? j.c : null; } catch { return null; } };
const joinGate = async () => { const c = codeOf(location.hash); if (c) kv.set(JOIN, JSON.stringify({ c, t: Date.now() })); const k = c || (() => { try { const j = JSON.parse(kv.get(JOIN)); return Date.now() - j.t < 3600000 ? j.c : ''; } catch { return ''; } })(); if (!k) return; try { const j = await peek(k); if (me || $('login').hidden || $('lm').textContent) return; $('lm').textContent = j.error || (j.open ? `${j.name}의 대국 초대, 로그인 후 시작` : '이미 시작된 초대'); } catch {} };
const joinOpen = async c => { inv = { c }; duLobby(); try { inv = { c, ...await peek(c) }; } catch { inv = { c, error: '서버 연결 안 됨, 링크 다시 열기' }; } if (location.hash === '#duel') duLobby(); };
const linkOf = d => `${location.origin}${location.pathname}#join-${d.code}`;
/* 글이 아직 없어도(서버가 링크를 만드는 중) 누른 순간에 복사를 걸어 둔다. 그래야 아이폰이 막지 않는다 */
async function copy(p) { p = Promise.resolve(p); const b = p.then(t => new Blob([t], { type: 'text/plain' })); b.catch(() => {}); try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': b })]); return true; } catch {} try { await navigator.clipboard.writeText(await p); return true; } catch { return false; } }
const copied = (ok, url) => { if (ok) { buzz(); return toast('복사되었습니다'); } about(null, '초대 링크'); $('bg').textContent = url; sheet(true); }; // 복사가 막힌 기기에서는 링크를 보여 준다
async function sendLink(d) { try { await navigator.share({ title: '체스', text: `${me.name}의 체스 대국 초대`, url: linkOf(d) }); } catch (e) { if (e.name !== 'AbortError') copied(await copy(linkOf(d)), linkOf(d)); } }
function duLobby(quiet) {
  const E = $('list'); if (!DU) { E.innerHTML = `<p class="none">${plain ? '미리보기에서는 사용 불가' : duErr || '연결 중'}</p>`; if (!quiet) duPoll(); return; }
  const w = DU.games.find(d => d.id === waitId); if (w?.st === 'on') { waitId = ''; return go('duel-' + w.id); }
  const col = d => sideOf(d) > 0 ? '백' : '흑', mv = d => `${Math.ceil(d.u.length / 2)}수`, of = f => DU.games.filter(f), mineT = of(myTurn), theirs = of(d => d.st === 'on' && !myTurn(d)), asks = of(called), sent = of(d => d.st === 'ask' && d.mine), open = of(d => d.st === 'open'), sec = (t, h) => h ? `<p class="lb">${t}</p>${h}` : '';
  const J = inv ? `<div class="cd"><h2>${inv.error ? '초대' : inv.name ? `${esc(inv.name)}의 초대` : '초대 확인 중'}</h2><p>${esc(inv.error || (!inv.name ? '' : inv.open ? (inv.side === 'w' ? '백' : '흑') : '이미 시작된 초대'))}</p>${inv.name ? bt(inv.open ? '수락' : '대국 열기', `data-join="${inv.c}"`, 'x') : ''}<button type="button" class="gh" data-shut="1">닫기</button></div>` : '';
  const wait1 = open.map(d => `<div class="cd"><h2>친구 기다리는 중</h2><p>${col(d)}, 링크 기간 7일</p>${bt('링크 복사', `data-copy="${d.id}"`, 'x')}${navigator.share ? `<button type="button" class="gh" data-share="${d.id}">공유</button>` : ''}<button type="button" class="gh" data-no="${d.id}">초대 취소</button></div>`).join(''), H = sec('신청', asks.map(d => `<div class="cd"><h2>${esc(foeOf(d))}</h2><p>대국 신청, 나는 ${col(d)}</p>${bt('수락', `data-yes="${d.id}"`, 'x')}<button type="button" class="gh" data-no="${d.id}">거절</button></div>`).join('')) + sec('내 차례', mineT.map(d => `<a class="fr" href="#duel-${d.id}" data-g="${d.id}"><div><b>${esc(foeOf(d))}</b><p class="dm">${mv(d)}</p><p class="dm">${col(d)}</p></div></a>`).join('')) + sec('초대', wait1) + sec('상대 차례', theirs.map(d => li(esc(foeOf(d)), mv(d), `#duel-${d.id}`, `<span class="av">${esc([...foeOf(d)][0])}</span>`)).join('')) + sec('답 기다리는 중', sent.map(d => li(esc(foeOf(d)), '신청 취소', `data-no="${d.id}"`, `<span class="av">${esc([...foeOf(d)][0])}</span>`)).join(''));
  const P = DU.games.length && !pushSub ? pushCard() : '', sig = JSON.stringify([J, H, duErr, P, mineT.map(d => d.u.length)]); if (quiet && E.dataset.s === sig) return; E.dataset.s = sig; E.className = 'pg';
  E.innerHTML = (duErr ? `<p class="ntc"><i class="dt no"></i>${esc(duErr)}</p>` : '') + J + (H || J ? H : '<p class="none">진행 중인 대국 없음</p>') + `<div class="gap">${P}</div><div class="end">${bt('새 초대', '#duel-new', wait1 ? 'o' : '')}</div>`;
  for (const d of mineT) { const p = new Pos(START); for (const u of d.u) p.make(p.parse(u)); E.querySelector(`[data-g="${d.id}"]`).prepend(mini(p.fen(), sideOf(d), { hl: d.u.at(-1) })); }
}
function duNew() { // 새 초대
  const E = $('list'); E.className = 'pg'; if (!DU) { duGet().then(j => { DU = j; if (location.hash === '#duel-new') duNew(); }).catch(() => { duErr = '서버 연결 안 됨'; if (location.hash === '#duel-new') go('duel'); }); }
  const free = (DU?.people || []).filter(p => !DU.games.some(d => ['ask', 'on'].includes(d.st) && foeOf(d) === p.name));
  E.innerHTML = `<p class="lb">내 색</p>${sg([['랜덤', 'r'], ['백', 'w'], ['흑', 'b']], duO.side, ['v', '내 색']).replace('class="sg', 'data-d="side" class="sg')}<div class="gap">${li('시간', '제한 없음')}${li('레이팅', '반영 없음')}${li('링크 기간', '7일')}</div>${free.length ? `<p class="lb">최근 친구</p>${free.map(p => li(esc(p.name), p.on ? '접속 중, 신청' : '신청', `data-again="${p.id}"`, `<span class="av">${esc([...p.name][0])}</span>`)).join('')}` : ''}${duErr ? `<p class="er">${esc(duErr)}</p>` : ''}<div class="end">${bt('초대 링크 만들기', 'data-new="1"')}</div>`;
}
$('list').addEventListener('click', async e => {
  if (!/^#duel(-new)?$/.test(location.hash)) return; const b = e.target.closest('button,a'); if (!b) return; const k = b.parentElement.dataset.d; if (k) { duO[k] = b.dataset.v; return duNew(); } if (b.dataset.push) { buzz(); if (b.ariaBusy) return; b.ariaBusy = true; await pushDo(b.dataset.push); b.ariaBusy = null; return; }
  const { yes, no, again, join, share, shut, copy: cp } = b.dataset, mk = b.dataset.new; if (!(cp || yes || no || again || join || share || shut || mk) || b.ariaBusy) return; buzz();
  if (shut) { inv = null; return duLobby(); } if (share || cp) { waitId = share || cp; const d = DU.games.find(d => d.id === waitId); return share ? sendLink(d) : copied(await copy(linkOf(d)), linkOf(d)); }
  let give, fail; const pasted = mk && copy(new Promise((y, n) => { give = y; fail = n; }));
  b.ariaBusy = true; duErr = '';
  try {
    const [ok, d] = join ? await duPost('/join', { code: join }) : mk ? await duPost('', { link: true, side: duO.side }) : again ? await duPost('', { again, side: duO.side }) : await duPost('/' + (yes || no), { act: yes ? 'yes' : 'no' });
    if (join) { if (ok && d.st !== 'open') { inv = null; return go('duel-' + d.id); } if (!ok) inv = { c: join, error: d.error }; else inv = { c: join, error: '내가 만든 초대, 친구에게 보낼 링크' }; }
    else if (mk && ok) { DU.games.push(d); waitId = d.id; swap('#duel'); route(); give(linkOf(d)); copied(await pasted, linkOf(d)); } else if (yes && ok) return go('duel-' + yes); else if (again && ok) { DU.games.push(d); swap('#duel'); route(); } else if (!ok) duErr = d.error || '전송 실패';
  } catch { duErr = '전송 실패'; } fail?.(Error()); b.ariaBusy = null; $('list').dataset.s = ''; const er = duErr; await duPoll(); if (er) { duErr = er; location.hash === '#duel' ? duLobby() : duNew(); duErr = ''; }
});
const clock = ms => { ms = Math.max(0, ms); const s = Math.ceil(ms / 1000); return ms < 10000 ? (ms / 1000).toFixed(1) : `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
function duel(id) {
  let d = null, sending = false, late = 0; set(START, 1, { on: false }); let t = tok; acts([]); pushClear('duel-' + id); $('foe').hidden = false; $('foe').innerHTML = '<p class="dm">불러오는 중</p>';
  const left = s => { const k = s > 0 ? 'w' : 'b', run = d.st === 'on' && d.u.length > 1 && (d.u.length % 2 ? -1 : 1) === s; return d[k + 'ms'] - (run ? Date.now() - skew - d.at : 0); };
  const pl = (n, s) => plate(esc(n), s > 0 ? '백' : '흑', s, d.st === 'on' && G.pos.t === s, d.clk ? `<span class="nu ck" data-s="${s}">${clock(left(s))}</span>` : '');
  const send = async b => { try { const [ok, x] = await duPost('/' + id, b); if (t === tok) { const l = late; late = 0; if (x.id) { take(x); if (l) draw2(); } } return ok; } catch { return null; } };
  const draw2 = () => {
    const s = sideOf(d), o = foeOf(d), asked = d.ask === 'undo' && !d.askMine, mineAsk = d.ask === 'undo' && d.askMine, lost = late > 2, w = d.r === 'd' ? .5 : (d.r === 'w' ? 1 : -1) === s ? 1 : 0;
    head(o); $('work').classList.toggle('lost', lost); const chk = G.pos.inCheck() && d.st === 'on' && G.pos.t === s;
    $('foe').innerHTML = (lost ? '<div class="ntc" role="status"><i class="dt no"></i>연결 끊김<span>다시 연결하는 중</span></div>' : asked ? `<div class="ntc" role="status"><i class="dt"></i>무르기 요청</div>` : '') + pl(o, -s);
    $('say').innerHTML = pl(me.name, s) + (d.st === 'over' ? `<div class="res"><h2>${RES(w)}</h2></div>` : '') + `<p class="dm">${lost ? '둔 수까지 저장됨' : d.st === 'over' ? d.why === 'resign' && w ? '상대 기권' : WHY[d.why] || '' : d.st === 'no' ? '취소된 신청' : d.st === 'ask' ? called(d) ? '대국 신청' : '답 기다리는 중' : mineAsk ? '무르기 요청함' : chk ? '체크' : G.pos.t !== s && d.st === 'on' ? [d.seen ? '접속 중' : '', pushAsk()].filter(Boolean).join('<br>') : ''}</p>`;
    const B = d.st !== 'on' ? '' : (d.u.length && !asked && !mineAsk ? '<button type="button" class="gv" data-a="undo">무르기</button>' : '') + '<button type="button" class="gv q" data-a="quit">기권</button>'; if ($('cnt').innerHTML !== B) { $('cnt').innerHTML = B; $('mvs').dataset.k = ''; strip(); }
    acts(d.st === 'over' ? [['총평', () => go('report-' + +d.id), 'main'], ['한 판 더', async () => { const [ok, x] = await duPost('', { again: id, side: s > 0 ? 'b' : 'w' }).catch(() => [0, {}]); go(x.id ? 'duel-' + x.id : 'duel'); }, 'o']] : d.st === 'no' ? [['친선전', () => go('duel'), 'main']] : d.st === 'ask' ? (called(d) ? [['수락', () => send({ act: 'yes' }), 'main x'], ['거절', () => send({ act: 'no' }), 'o x']] : [['신청 취소', () => send({ act: 'no' }), 'o x']])
      : asked ? [['수락', () => send({ act: 'allow' }), 'main x'], ['거절', () => send({ act: 'deny' }), 'o x']] : []);
  };
  $('cnt').onclick = e => { const a = e.target.closest('.gv')?.dataset.a; if (!a || t !== tok || d?.st !== 'on') return; buzz(); if (a === 'undo') return send({ act: 'ask', k: 'undo' }); const o = foeOf(d); modal('기권', `<p class="r2"><span class="dm">${esc(o)}, ${Math.ceil(d.u.length / 2)}수</span></p>` + bt('계속 두기', 'data-x', 'x') + bt('기권', 'data-go', 'o x no'), e => { if (e.target.closest('[data-go]')) { shut(); if (t === tok) send({ act: 'resign' }); } }); };
  const take = x => {
    if (x.st === 'open') return go('duel'); skew = Date.now() - x.now; const first = !d, was = d; if (d && x.v < d.v) return; const same = d && x.v === d.v && x.seen === d.seen && G.ucis.length === x.u.length; d = x; if (DU) { DU.games = DU.games.map(z => z.id === x.id ? { ...z, ...x } : z); duBadge(); } if (same) return;
    if (first) { set(START, sideOf(d), { on: false }); t = tok; for (const u of d.u) { const m = G.pos.parse(u); G.sans.push(G.pos.san(m)); G.ucis.push(u); G.pos.make(m); G.fens.push(G.pos.fen()); } const l = d.u.at(-1); if (l) marks = { last: [G.pos.sq(l.slice(0, 2)), G.pos.sq(l.slice(2, 4))] }; G.strip = 1; draw(); G.user = user; }
    else { let c = 0; while (c < d.u.length && d.u[c] === G.ucis[c]) c++; while (G.ucis.length > c) pop(); for (const u of d.u.slice(c)) { const m = G.pos.parse(u); if (!m) { $('foe').innerHTML = '<p>새로고침 필요</p>'; return; } push(m); if (G.pos.t === sideOf(d)) nudge(to(m)); } }
    G.on = d.st === 'on'; busy = false; if (was?.st !== 'over' && d.st === 'over') { const g = duFile(d); if (!first) fx(d.r === (sideOf(d) > 0 ? 'w' : 'b') ? 'yes' : 'no'); if (g) study(g).catch(() => {}); } draw2(); paint();
  };
  const user = async m => { // 먼저 화면에 두고 보낸다. 답이 없으면 같은 수를 다시 보낸다
    const n = G.ucis.length, u = G.pos.uci(m), san = G.pos.san(m); push(m); sending = true; draw2(); const end = G.pos.end() || (rep() ? 'rep' : ''); G.on = !end;
    for (;;) { const ok = await send({ act: 'move', u, n, end, san }); if (t !== tok) return; if (ok !== null) break; late++; draw2(); await wait(1500); if (t !== tok) return; } sending = false; rouse();
  };
  $('say').onclick = async e => { const a = e.target.closest('[data-push]'); if (!a || t !== tok || a.ariaBusy) return; buzz(); a.ariaBusy = true; await pushDo(a.dataset.push); if (t === tok && d) { draw2(); if (pushSub) $('say').querySelector('.dm').textContent = '내 차례 알림 켜짐'; } pushMsg = ''; };
  const tick = setInterval(() => { if (t !== tok) return clearInterval(tick); if (d?.clk && d.st === 'on') for (const e of document.querySelectorAll('.pl .ck[data-s]')) { const l = left(+e.dataset.s); e.textContent = clock(l); e.classList.toggle('low', l < 20000); } }, 200);
  (async () => { while (t === tok) {
    if (document.hidden) { await nap(1200); continue; } if (sending) { await nap(300); continue; }
    const v0 = d?.v, s0 = d?.seen, t0 = Date.now();
    try {
      const x = d ? await duWait('/' + id, { act: 'wait', v: v0, seen: s0, look: looking() }) : await duGet('/' + id); if (t !== tok) return;
      if (!sending) { const l = late; late = 0; take(x); if (l > 2) draw2(); }
      if (v0 !== undefined && x.v === v0 && x.seen === s0 && Date.now() - t0 < 3000) await nap(1200); // 기다려 주지 않는 서버라면 예전처럼 묻는다
    } catch (e) {
      if (t !== tok) return; if (e.message === '404') { $('foe').innerHTML = ''; say('없는 대국'); return; } if (d && e.name === 'AbortError' && Date.now() - t0 < 15000) continue;
      late++; if (d && late === 3) draw2(); if (!d) $('foe').innerHTML = '<p class="dm">다시 연결하는 중</p>'; await nap(1200);
    }
  } })();
}
