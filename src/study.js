/* ---------- 내 오프닝: 상황별 라인 ---------- */
for (const o of D.lines) { const p = new Pos(START); o.uci = o.line.split(' ').map(s => { const m = p.parse(s), u = p.uci(m); p.make(m); return u; }); o.side = D.groups.find(g => g.id === o.g).side; }
/* 배운 포지션에서 배운 수를 두면, 연습 대국에서도 그때 배운 이유를 그대로 보여 준다 */
const LEARN = new Map(); for (const o of [...D.openings, ...D.lines]) { const p = new Pos(START), W = o.my || o.why; o.uci.forEach((u, i) => { if ((i % 2 === 0) === (o.side === 'w')) LEARN.set(p.fen().split(' ').slice(0, 2).join(' ') + u, W[i >> 1]); p.make(p.parse(u)); }); }
const whyOf = (p, m) => LEARN.get(p.fen().split(' ').slice(0, 2).join(' ') + p.uci(m)) || Coach.phrase(p, m);
/* 퍼즐 답의 설명을 명사로 줄인다 */
const dW = [[/^상대 (\S+?)[이가] 지키는 기물이 없는 내 (\S+?)[을를] 공격하고.*/, '방어 없는 내 $2, 상대 $1의 공격'], [/^상대 (\S+?)[이가] 내 (\S+?)[을를] 공격하고.*/, '내 $2, 상대 $1의 공격'], [/^상대가 (\S+)부터 시작하는 체크메이트.*/, '상대 위협 $1부터 체크메이트'], [/^상대가 (\S+) 체크메이트를.*/, '상대 위협 $1 체크메이트'], [/^(\S+?)[이가] (\S+?)[과와] (\S+?)[을를] 동시에.*/, (_, a, b, c) => `${Coach.ro(a)} ${b}, ${c} 동시 공격`], [/^(?:상대가 하나만 지킬 수 있어서|그래서) (\S+?)[을를] 잡.*/, '$1 획득'], [/^지키는 기물이 없던 (\S+?)[을를] 잡.*/, '방어 없는 $1 획득'], [/^수비하던 기물을 먼저 없애서 (\S+?)[을를].*/, '수비 기물 제거, $1 획득'], [/^(\S+?)[이가] (\S+?)[을를] 핀으로.*/, (_, a, b) => `${Coach.ro(a)} ${b} 핀`], [/^(\S+) 때문에 움직일 수 없어서.*/, '$1 앞이라 이동 불가, 획득'], [/^(\S+?)으?로 체크해서 (\S+?)[이가] 피하게 하고, 뒤에 있던 (\S+?)[을를].*/, '$1 체크, $2 뒤의 $3 획득'], [/^(\S+?)[이가] 움직이면서 뒤에 있던 (\S+?)[이가] (\S+?)[을를] 공격.*/, (_, a, b, c) => `${a} 이동, 뒤의 ${Coach.ro(b)} ${c} 공격`], [/^(\S+?)으?로 체크메이트예요.*/, '$1 체크메이트'], [/^피하거나 막거나.*/, '피할 방법 없음'], [/^킹이 자기 (\S+?)에 막혀서 (\S+?)의.*/, '자기 $1에 막힌 킹, $2 백랭크 메이트'], [/^체크로 킹이 피할 칸을 줄이고 (\S+?)으?로.*/, '체크로 피할 칸 축소, $1 체크메이트'], [/^킹이 피할 칸을 먼저 막고 (\S+?)으?로.*/, '피할 칸 차단, $1 체크메이트']], dw = w => w.split(/(?<=\.) /).map(s => { for (const [a, b] of dW) if (a.test(s)) return s.replace(a, b); return s.replace(/\.$/, ''); }).join(', ');
const myGroups = () => D.groups.filter(g => !g.alt || g.id === (S.vs || 'b1'));
const myLines = side => { const ids = myGroups().filter(g => !side || g.side === side).map(g => g.id); return D.lines.filter(o => ids.includes(o.g)); };
/* 실전에서 그 상황을 만난 판의 전적 */
const met = g => { const T = { w1: [1, /^e2e4 e7e5/], w2: [1, /^e2e4 (?!e7e5)\S/], b1: [-1, /^e2e4/], b3: [-1, /^e2e4/], b2: [-1, /^d2d4/] }[g.id], A = arcs().filter(a => a.s === T[0] && T[1].test(a.u || '')); return A.length ? `실전 ${A.length}판 ${A.filter(a => a.r === 1).length}승` : ''; };
let mixed = [];
const mixLine = side => { const L = myLines(side), rest = L.filter(o => !mixed.includes(o.id)), P = rest.length ? rest : L, un = P.filter(o => !S.done['r' + o.id]), Q = un.length && Math.random() < .7 ? un : P; const o = Q[Math.random() * Q.length | 0]; if (!rest.length) mixed = []; mixed.push(o.id); return o; };
/* 오프닝 지도: 처음부터 한 수씩 두면서 이름이 어떻게 정해지는지, 다음 갈림길에는 무엇이 있는지 본다 */
let mapAt = [], mapSide = 1;
function openMap() {
  const T = tree(); set(START, mapSide, { free: 1, q: 1, user: m => { push(m); step(); } }); for (const u of mapAt) { const m = G.pos.parse(u); G.sans.push(G.pos.san(m)); G.ucis.push(u); G.pos.make(m); G.fens.push(G.pos.fen()); }
  const t = tok, last = () => { const u = G.ucis.at(-1); marks = u ? { last: [G.pos.sq(u.slice(0, 2)), G.pos.sq(u.slice(2, 4))] } : {}; }; last(); draw(); let all = false;
  const back = n => { while (G.ucis.length > n) { G.pos.undo(); G.sans.pop(); G.ucis.pop(); G.fens.pop(); } last(); sel = 0; clack('back', 60); draw(); step(); };
  const drills = c => { const ok = o => o.side === c && o.uci.length > G.ucis.length && G.ucis.every((u, i) => u === o.uci[i]), A = D.lines.filter(ok).map(o => ['opening-' + o.id, o]), B = D.openings.map((o, j) => ['opening-' + (j + 1), o]).filter(([, o]) => ok(o)); return [...A, ...B].sort((x, y) => y[1].n - x[1].n)[0]; };
  function step() {
    all = false; mapAt = [...G.ucis]; const n = G.ucis.length, N = names(G.ucis), now = N.at(-1), e = n && edge(new Pos(G.fens[n - 1]), G.ucis[n - 1]), here = T.get(tkey(G.pos)), no = `${Math.ceil(n / 2)}${n % 2 ? '.' : '...'}${G.sans.at(-1)}`;
    head(now ? now[0] : '오프닝 지도', now ? '오프닝 지도' : ''); $('cnt').innerHTML = `<button type="button" class="rt" aria-label="판 뒤집기">${I(ICO.뒤집기, 25)}</button>`; $('cnt').onclick = () => { if (t !== tok) return; buzz(); mapSide = -mapSide; openMap(); }; $('foe').hidden = false;
    $('foe').innerHTML = N.length > 1 ? `<div class="crumb">${N.slice(0, -1).map(([x, i]) => `<button data-b="${i + 1}">${x}</button>`).join('<i>›</i>')}</div>` : '';
    const inBook = !e && n && book().get(bkKey(G.fens[n - 1]))?.has(G.ucis[n - 1]);
    const text = !n ? '' : e ? (e.n && now?.[1] === n - 1 ? `<strong>${e.n}</strong> ` : '') + e.t : `${tz(Coach.phrase(new Pos(G.fens[n - 1]), new Pos(G.fens[n - 1]).parse(G.ucis[n - 1])))}, ${inBook ? '이론에 있는 수' : '드문 수'}`;
    const K = here?.kids || [], show = all ? K : K.slice(0, 4), row = k => { const z = k.n ? k.n.split(', ').at(-1) : ''; return `<button data-u="${k.u}"><b>${k.s}</b>${z ? `<span>${z}</span>` : ''}<em>${k.t}</em></button>`; };
    const paintK = () => { const L = all ? K : show; say(n ? no : '첫수', text); $('say').insertAdjacentHTML('beforeend', K.length ? `<div class="br"><small>${G.pos.t > 0 ? '백' : '흑'}의 수</small>${L.map(row).join('')}${K.length > L.length ? `<button class="mo" data-all="1">${K.length - L.length}개 더</button>` : ''}</div>` : n ? '<div class="br"><small>지도의 끝</small></div>' : ''); marks.arrows = L.slice(0, 4).map(k => { const m = G.pos.parse(k.u); return [from(m), to(m), HOT]; }); paint(); };
    paintK(); $('say').onclick = x => { const b = x.target.closest('button'); if (!b || t !== tok || busy) return; if (b.dataset.all) { all = true; return paintK(); } if (b.dataset.u) { push(G.pos.parse(b.dataset.u)); step(); $('case').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } };
    $('foe').onclick = x => { const b = x.target.closest('[data-b]'); if (b && t === tok) back(+b.dataset.b); };
    const P = n > 1 ? ['w', 'b'].map(c => [c, drills(c)]).filter(x => x[1]) : [];
    acts([...(n ? [['이전', () => back(n - 1)], ['처음부터', () => back(0)]] : []), ...P.map(([c, z]) => [`${c === 'w' ? '백' : '흑'}으로 연습`, () => go(z[0])]), ...(!K.length && n && !P.length ? [['이어 두기', () => cont(), 'main']] : [])]);
  }
  step();
}
function openRoute(b) {
  if (b === 'map') return openMap();
  if (b === 'white' || b === 'black') return opening(mixLine(b[0]), true, b);
  const o = D.lines.find(z => z.id === b); return o ? opening(o) : go('opening');
}
/* 지표. 만날 확률은 repertoire.js의 n, 가성비는 만날 확률을 외울 수로 나눈 값, 중요도는 만날 확률로 정한다 */
const worth = o => o.n / o.my.length, GRADE = { need: o => o.n >= 8 ? ['필수', 'top'] : o.n >= 4 ? ['추천', ''] : ['선택', 'lo'], cost: o => worth(o) >= 1.2 ? ['높음', 'hi'] : worth(o) >= .6 ? ['보통', ''] : ['낮음', 'lo'] };
const LV3 = [['쉬움', 'hi'], ['보통', ''], ['어려움', 'lo']], TH3 = [['적음', 'hi'], ['보통', ''], ['많음', 'lo']];
function openList() {
  const E = $('list'), side = S.otab === 'b' ? 'b' : 'w', by = S.osort === 'cost' ? 'cost' : 'n', cell = ([t, c]) => `<b class="${c}">${t}</b>`;
  const row = o => { const ok = S.done['r' + o.id]; return `<a href="#opening-${o.id}" class="${ok ? 'ok' : ''}"${ok ? ` aria-label="${o.name}, 완료"` : ''}><div><h3>${o.name}</h3><p>${o.when} · ${o.my.length}수</p></div>${cell(GRADE.need(o))}<b>${o.n}%</b>${cell(GRADE.cost(o))}</a>`; };
  const head = `<div class="oh"><span>라인</span><span>중요도</span><button data-by="n" aria-pressed="${by === 'n'}">확률</button><button data-by="cost" aria-pressed="${by === 'cost'}">가성비</button></div>`;
  const sort = L => [...L].sort((a, b) => by === 'cost' ? worth(b) - worth(a) : b.n - a.n), done = myLines(side).filter(o => S.done['r' + o.id]).length;
  const other = D.openings.map((z, j) => [z, j]).filter(([z]) => z.side === side && !['italian', 'french'].includes(z.id)).map(([z, j]) => `<a href="#opening-${j + 1}" class="${S.done['o' + j] ? 'ok' : ''}"><div><h3>${z.name}</h3><p>${z.when}</p></div>${cell(LV3[z.lv - 1])}${cell(TH3[z.th - 1])}<b>${z.n}%</b></a>`).join('');
  E.innerHTML = `<div class="sg t" role="tablist" aria-label="내 색">${[['w', '백'], ['b', '흑']].map(([k, n]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === side}">${n}</button>`).join('')}</div>`
    + `<div>${li('오프닝 지도', names(mapAt).at(-1)?.[0] || '', '#opening-map')}${li('랜덤 연습', `${done}/${myLines(side).length}`, `#opening-${side === 'w' ? 'white' : 'black'}`)}</div>`
    + myGroups().filter(g => g.side === side).map(g => { const m = met(g); return `<div><h2>${g.t}${m ? `<small>${m}</small>` : ''}</h2>${g.alt ? `<div class="opt pk2">${[['b1', '1...e5'], ['b3', '프렌치 디펜스']].map(([k, n]) => `<button data-vs="${k}" aria-pressed="${k === g.id}">${n}</button>`).join('')}</div>` : ''}<p class="gd">${g.d}</p><div class="ot">${head}${sort(D.lines.filter(o => o.g === g.id)).map(row).join('')}</div></div>`; }).join('')
    + `<div><h2>다른 오프닝</h2><div class="ot"><div class="oh"><span>오프닝</span><span>난이도</span><span>이론</span><span>기회</span></div>${other}</div></div>`
    + `<details class="sm"><summary>지표 설명</summary><p>확률: ${side === 'w' ? '백' : '흑'}으로 그 라인을 만날 확률, Lichess 1200점 안팎 통계의 추정값</p><p>중요도: 확률 8% 이상 필수, 4% 이상 추천</p><p>가성비: 외울 수에 비해 만나는 정도</p><p>난이도, 이론: 초보자 기준 일반 평가</p><p>기회: 그 오프닝을 둘 수 있는 확률</p><p>통계 출처: chessreps.com, chessiverse.com, chesscoachacademy.com</p></details>`;
  E.onclick = e => { const b = e.target.closest('[data-vs],[data-tab],[data-by]'); if (!b) return; const d = b.dataset; if (d.vs) S.vs = d.vs; if (d.tab) S.otab = d.tab; if (d.by) S.osort = d.by; save(); buzz(); openList(); tally(); };
}

/* ---------- 전술: 유형별 실전 예제 ---------- */
const DT = [
  ['기본', [['safe', '위협 막기', '상대의 위협을 찾아 수비', '상대가 다음 수에 잡을 수 있는 기물 확인', 6], ['hang', '행잉 피스', '지키는 기물이 없는 기물 잡기', '상대 기물마다 방어 여부 확인', 5]]],
  ['기물 이득', [['fork', '포크', '한 기물로 둘을 동시에 공격', '두 기물을 함께 공격하는 칸 찾기', 2, 'fork'], ['pin', '핀', '움직이지 못하게 묶고 공격', '킹이나 퀸과 일직선인 상대 기물 찾기', 3, 'pin'], ['skew', '스큐어', '앞 기물을 공격해 뒤 기물 잡기', '킹이나 퀸 뒤의 기물 찾기', 4, 'skewer'], ['disc', '디스커버드 어택', '움직이면서 뒤 기물로 공격', '내 비숍, 룩, 퀸 앞의 내 기물 찾기', 3, 'disc'], ['guard', '수비 제거', '수비하는 기물부터 없애기', '목표 기물을 지키는 수비부터 제거', 1]]],
  ['체크메이트', [['back', '백랭크 메이트', '폰에 막힌 킹을 마지막 랭크에서 메이트', '상대 킹 앞 폰과 빈 백랭크 확인', 4, 'back'], ['m1', '1수 메이트', '한 수로 체크메이트', '가능한 체크 모두 확인', 5], ['m2', '2수 메이트', '두 수 만에 체크메이트', '체크 뒤 킹이 피할 칸 확인', 5]]],
];
const DK = Object.fromEntries(DT.flatMap(([, L]) => L.map(x => [x[0], x]))), dDone = k => D.drills[k].filter(z => S.done['x' + z.i]).length;
const DFIT = { step: 'safe', leave: 'safe', guard: 'safe', trade: 'safe', fork: 'fork', miss: 'hang', king: 'back' }; // 총평에서 고르는 실수와 이어지는 유형
let seen = new Set();
const nextDrill = k => { const L = D.drills[k], f = L.find(z => !S.done['x' + z.i] && !seen.has(z.i)); if (f) return f; for (const z of L) seen.delete(z.i); return L.find(z => !S.done['x' + z.i]) || L[Math.random() * L.length | 0]; };
function drillList() {
  const c = Report.focus(S.log || []).c, k = DFIT[c];
  $('list').innerHTML = (k ? `<a class="fx" href="#drill-${k}"><b>${DK[k][1]}</b><span>반복되는 실수</span>${CH(24)}</a>` : '') + `<div>${li('랜덤 퍼즐', '약한 유형 우선', '#drill-mix')}</div>`
    + DT.map(([n, L]) => `<div><h2>${n}</h2><div class="rows">${L.map(x => { const a = dDone(x[0]), b = D.drills[x[0]].length; return `<a href="#drill-${x[0]}" class="${a === b ? 'ok' : ''}"><h3>${x[1]}</h3><p>${x[2]}</p><em>${a}/${b}</em></a>`; }).join('')}</div></div>`).join('')
    + `<div><h2>심화</h2><div class="rows"><a href="#tactics"><h3>어려운 퍼즐</h3><em>${num('t', D.tactics.length)}/${D.tactics.length}</em></a></div></div>`;
}
/* 섞어 풀기에서 유형을 고르는 무게. 총평에서 나온 실수와, 전술에서 막힌 비율이 높은 유형이 더 자주 나온다. 모든 유형이 조금씩은 나온다 */
function weakness() {
  const W = Object.fromEntries(Object.keys(DK).map(k => [k, { w: 1, why: '' }])), L = (S.log || []).slice(-10), n = {}; let sum = 0;
  for (const g of L) for (const x of g.m) if (DFIT[x.c] && Report.fits(g, x)) { n[DFIT[x.c]] = (n[DFIT[x.c]] || 0) + 1; sum++; }
  for (const k in n) { W[k].w += 5 * n[k] / sum; if (n[k] >= 2 && n[k] / sum >= .2) W[k].why = '최근 대국에서 자주 한 실수'; }
  for (const k in S.dm || {}) if (W[k]) { const [a, m] = S.dm[k]; if (a >= 3) { W[k].w += 4 * m / a; if (m / a >= .4 && !W[k].why) W[k].why = '퍼즐에서 자주 틀린 유형'; } }
  for (const k in W) if (dDone(k) === D.drills[k].length) W[k].w *= .3; return W;
}
let lastMix = '';
const pickMix = () => { const W = weakness(), E = Object.entries(W).map(([k, x]) => [k, k === lastMix ? x.w * .4 : x.w]); let r = Math.random() * E.reduce((a, x) => a + x[1], 0); const k = (E.find(x => (r -= x[1]) < 0) || E[0])[0]; lastMix = k; return [k, W[k].why]; };
/* 유형마다 [푼 횟수, 막힌 횟수]. 최근 것이 더 크게 남도록 스무 번이 넘으면 줄인다 */
const mark = (k, bad) => { const d = S.dm ||= {}, [a, m] = d[k] || [0, 0]; d[k] = a >= 20 ? [a * .75 + 1, m * .75 + bad] : [a + 1, m + bad]; save(); };
/* 유형 하나의 문제 목록. 한 번에 맞힌 문제는 'x', 틀렸거나 힌트를 본 문제는 'y'로 남긴다 */
const nextStage = (k, i) => { const L = D.drills[k]; for (let d = 1; d <= L.length; d++) { const j = (i + d) % L.length; if (!S.done['x' + L[j].i]) return j; } return -1; };
function stages(k) {
  if (!DK[k]) return go('drill'); const x = DK[k], L = D.drills[k], n = nextStage(k, -1), left = dDone(k), base = x[5] && D.basics.findIndex(q => q.id === x[5]);
  head(x[1]); $('cnt').textContent = `${left}/${L.length}`;
  $('list').innerHTML = `<div><p class="gd">${x[2]}</p>${bt(n < 0 ? '다시 풀기' : left ? `${n + 1}번부터 이어서` : '시작', `#drill-${k}-${n < 0 ? 1 : n + 1}`)}</div><div class="nums">${L.map((z, j) => { const ok = S.done['x' + z.i], re = !ok && S.done['y' + z.i]; return `<a href="#drill-${k}-${j + 1}" class="${ok ? 'ok' : re ? 'rt' : ''}" aria-label="${j + 1}번${ok ? ', 완료' : re ? ', 다시 풀 문제' : ''}">${j + 1}</a>`; }).join('')}</div><div class="lg"><span><i></i>완료</span><span><i class="rt"></i>다시 풀 문제</span></div>` + (base >= 0 && x[5] ? `<div>${li(`${x[1]} 원리`, '', `#basic-${base + 1}`)}</div>` : '');
}
async function drill(b, no = 0, Z = null) { // Z: 퍼즐(puzzle.js)에서 고른 문제 { z, x }
  const mix = !!Z || b === 'mix', T0 = Z ? Z.x[1] : '랜덤 퍼즐'; let diff = null; if (!mix && !DK[b]) return go('drill');
  const [k, chose] = Z ? ['', ''] : mix ? pickMix() : [b, ''], L = Z ? [] : D.drills[k], z = Z ? Z.z : mix ? nextDrill(k) : L[Math.max(1, Math.min(L.length, no)) - 1], x = Z ? Z.x : DK[k], ky = Z ? 'pq' : 'xy', safe = k === 'safe'; seen.add(z.i);
  const mv = safe ? [] : z.m.split(' '), side = (z.f.split(' ')[1] === 'w' ? 1 : -1) * (safe ? 1 : -1), goal = Z ? z.t.includes('mate') ? 'mate' : 'win' : safe ? 'safe' : k[0] === 'm' || k === 'back' ? 'mate' : 'win'; let i = safe ? 0 : 1, clean = true, told = false; const note1 = bad => { if (!told) { told = true; if (Z) diff = pzRate(z, bad); else mark(k, bad); } };
  const cnt = () => { $('cnt').textContent = Z ? Math.round(pzMe().r) : mix ? '' : `${L.indexOf(z) + 1}번`; };
  const on = () => { if (Z) { tok++; return puzzle(b); } if (mix) return drill(b); const j = nextStage(k, L.indexOf(z)); go(j < 0 || L[j] === z ? 'drill-' + k : `drill-${k}-${j + 1}`); }, next = [mix || !L.every(q => q === z || S.done['x' + q.i]) ? '다음 문제' : '목록', on, 'main'], base = x[5] && D.basics.findIndex(q => q.id === x[5]), why = base >= 0 && x[5] ? ['원리', () => go('basic-' + (base + 1))] : null;
  const goalT = Z && /^mate|Mate$/.test(b) ? '체크메이트' : mix ? '최선의 수 찾기' : safe ? '안전한 수 찾기' : k[0] === 'm' || k === 'back' ? '체크메이트' : '기물 이득', whoT = `${side > 0 ? '백' : '흑'} 차례`;
  const fin = extra => { G.on = false; fx('yes'); note1(0); done((clean ? ky[0] : ky[1]) + z.i); cnt(); head(x[1], mix && !Z ? '랜덤 퍼즐' : ''); sayW(rw(`정답  ${G.sans.at(-1)}`, diff === null ? clean ? '' : '다시 풀 문제' : `레이팅 ${diff < 0 ? '−' : '+'}${Math.abs(diff)}`) + (Z ? pzTold(z) : tx(dw(z.w))) + (extra ? `<p class="sm">${extra}</p>` : '') + (chose ? `<p class="sm">${chose}</p>` : '')); acts([next, ['다시 풀기', () => again()], mix ? why : null]); };
  const miss = () => { clean = false; note1(1); if (!S.done[ky[0] + z.i]) S.done[ky[1] + z.i] = 1; if (Z) { save(); cnt(); } };
  const skip = () => { miss(); if (Z) return on(); G.on = false; head(x[1], '랜덤 퍼즐'); say(x[2], x[3]); acts([next, ['다시 풀기', () => again()], why]); };
  const again = () => { seen.delete(z.i); start(); };
  const start = async () => {
    i = safe ? 0 : 1; clean = true;
    set(z.f, side, { hint: 0, async user(m) {
      const u = G.pos.uci(m), t = tok;
      if (safe) {
        if (z.ok.split(' ').includes(u)) { push(m); return fin(); }
        const r = z.no.split(' ').find(y => y.startsWith(u) && y.length >= u.length + 4)?.slice(u.length);
        return whyNot(m, { goal, th: z.th, reply: r, tip: x[3], onMiss: miss, menu, show: () => reveal(G.pos.parse(z.ok.split(' ')[0])) });
      }
      const p = G.pos; p.make(m); const mate = p.end() === 'mate'; p.undo();
      const alt = z.a?.[i]?.includes(u); if (u !== mv[i] && !mate && !alt) return whyNot(m, { goal, tip: mix ? '체크, 잡기, 공격 순서로 확인' : x[3], onMiss: miss, menu, show: () => reveal(G.pos.parse(mv[i])) });
      const best = alt ? p.san(p.parse(mv[i])) : ''; push(m); i++; G.hint = 0; if (alt) return fin(altSay(best)); if (mate || i >= mv.length) return fin();
      busy = true; hintUI(); say('정답', '다음 수'); await wait(480); if (t !== tok) return; push(G.pos.parse(mv[i++])); busy = false;
    } });
    const t = tok; head(mix ? T0 : x[1]); cnt();
    menu();
    if (!safe) { busy = true; await wait(500); if (t !== tok) return; push(G.pos.parse(mv[0])); busy = false; }
  };
  const menu = () => {
    const key = () => G.pos.parse(safe ? z.ok.split(' ')[0] : mv[i]); say(goalT, `${whoT}${mix ? '' : `, ${x[3]}`}`);
    acts([['힌트', () => { if (busy || !G.on || G.hint > 1) return; miss(); if (safe && !G.hint) { const q = z.th; G.hint = 1; marks.arrows = [[G.pos.sq(q.slice(0, 2)), G.pos.sq(q.slice(2, 4)), BAD]]; paint(); $('say').insertAdjacentHTML('beforeend', `<div id="hnt">${rw('상대 위협', '힌트 1/2', 1)}</div>`); return hintUI(); } if (safe) { const m = key(); G.hint = 1; marks.arrows = []; giveHint(m); marks.rings = [from(m)]; paint(); $('hnt').innerHTML = rw(`움직일 기물  ${PN[Math.abs(G.pos.b[from(m)])]}`, '힌트 2/2'); return; } giveHint(key()); }], ['정답', () => { if (busy || !G.on) return; miss(); reveal(key()); }], mix ? null : why, ['건너뛰기', () => mix && G.on ? skip() : on()]]);
  };
  start();
}

/* ---------- 엔드게임 목록 ---------- */
const EG = [
  ['기본 메이트', ['ladder', 'kqk', 'krk']],
  ['폰 엔드게임', ['lead', 'opp-win', 'opp-draw']],
  ['패스드 폰', ['square', 'make', 'outside', 'behind', 'break']],
  ['우세한 포지션 이기기', ['convr', 'convm', 'convx', 'convp']],
  ['심화', ['lucena', 'philidor', 'reti', 'wrong-bishop', 'qvp']],
];
function endList() {
  const row = id => { const j = D.endgames.findIndex(z => z.id === id), z = D.endgames[j], ok = S.done['e' + j]; return `<a href="#endgame-${j + 1}" class="${ok ? 'ok' : ''}"><h3>${z.name}</h3><p>${z.sum}</p><em>${ok ? '완료' : ''}</em></a>`; };
  $('list').innerHTML = EG.map(([n, ids], i) => i < 4 ? `<div><h2>${n}</h2><div class="rows">${ids.map(row).join('')}</div></div>` : `<details><summary>${n}</summary><div class="rows">${ids.map(row).join('')}</div></details>`).join('');
}
