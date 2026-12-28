/* ---------- 내 오프닝: 상황별 라인 ---------- */
for (const o of D.lines) { const p = new Pos(START); o.uci = o.line.split(' ').map(s => { const m = p.parse(s), u = p.uci(m); p.make(m); return u; }); o.side = D.groups.find(g => g.id === o.g).side; }
/* 배운 포지션에서 배운 수를 두면, 연습 대국에서도 그때 배운 이유를 그대로 보여 준다 */
const LEARN = new Map(); for (const o of [...D.openings, ...D.lines]) { const p = new Pos(START), W = o.my || o.why; o.uci.forEach((u, i) => { if ((i % 2 === 0) === (o.side === 'w')) LEARN.set(p.fen().split(' ').slice(0, 2).join(' ') + u, W[i >> 1]); p.make(p.parse(u)); }); }
const whyOf = (p, m) => LEARN.get(p.fen().split(' ').slice(0, 2).join(' ') + p.uci(m)) || Coach.phrase(p, m);
const myGroups = () => D.groups.filter(g => !g.alt || g.id === (S.vs || 'b1'));
const myLines = side => { const ids = myGroups().filter(g => !side || g.side === side).map(g => g.id); return D.lines.filter(o => ids.includes(o.g)); };
/* 실전에서 그 상황을 만난 판의 전적 */
const met = g => { const T = { w1: [1, /^e2e4 e7e5/], w2: [1, /^e2e4 (?!e7e5)\S/], b1: [-1, /^e2e4/], b3: [-1, /^e2e4/], b2: [-1, /^d2d4/] }[g.id], A = arcs().filter(a => a.s === T[0] && T[1].test(a.u || '')); return A.length ? `실전 ${A.length}판 ${A.filter(a => a.r === 1).length}승` : ''; };
/* 둔 수순과 가장 길게 겹치는 라인. 총평에서 바로 연습할 수 있게 이어 준다 */
const nearLine = (ucis, side) => { let b = null, k = 1; for (const o of myLines(side > 0 ? 'w' : 'b')) { let n = 0; while (n < ucis.length && ucis[n] === o.uci[n]) n++; if (n > k) { k = n; b = o; } } return b; };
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
    $('ttl').textContent = '오프닝 지도'; $('cnt').textContent = ''; $('ask').textContent = now ? now[0] : '첫수를 골라 보세요'; $('foe').hidden = false;
    $('foe').innerHTML = N.length > 1 ? `<div class="crumb">${N.slice(0, -1).map(([x, i]) => `<button data-b="${i + 1}">${x}</button>`).join('<i>›</i>')}</div>` : '';
    const inBook = !e && n && book().get(bkKey(G.fens[n - 1]))?.has(G.ucis[n - 1]);
    const text = !n ? '한 수씩 두면서 이름이 어떻게 정해지는지 봐요. 아래에서 고르거나 판에서 직접 두세요.' : e ? (e.n && now?.[1] === n - 1 ? `이 수로 <strong>${e.n}</strong>${iya(e.n)} 돼요. ` : '') + e.t : `${Coach.phrase(new Pos(G.fens[n - 1]), new Pos(G.fens[n - 1]).parse(G.ucis[n - 1]))} ${inBook ? '이론에 있는 수지만, 지도에는 자주 두는 길만 있어요.' : '자주 두는 수는 아니에요.'}`;
    const K = here?.kids || [], show = all ? K : K.slice(0, 4), row = k => { const z = k.n ? k.n.split(', ').at(-1) : ''; return `<button data-u="${k.u}"><b>${k.s}</b>${z ? `<span>${z}</span>` : ''}<em>${k.t}</em></button>`; };
    const paintK = () => { const L = all ? K : show; say(n ? no : '오프닝 지도', text); $('say').insertAdjacentHTML('beforeend', K.length ? `<div class="br"><small>${G.pos.t > 0 ? '백' : '흑'}의 다음 수</small>${L.map(row).join('')}${K.length > L.length ? `<button class="mo" data-all="1">${K.length - L.length}개 더 보기</button>` : ''}</div>` : n ? '<div class="br"><small>지도는 여기까지예요. 연습하거나 컴퓨터와 이어서 둬 보세요.</small></div>' : ''); marks.arrows = L.slice(0, 4).map(k => { const m = G.pos.parse(k.u); return [from(m), to(m), CALM]; }); paint(); };
    paintK(); $('say').onclick = x => { const b = x.target.closest('button'); if (!b || t !== tok || busy) return; if (b.dataset.all) { all = true; return paintK(); } if (b.dataset.u) { push(G.pos.parse(b.dataset.u)); step(); $('case').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } };
    $('foe').onclick = x => { const b = x.target.closest('[data-b]'); if (b && t === tok) back(+b.dataset.b); };
    const P = n > 1 ? ['w', 'b'].map(c => [c, drills(c)]).filter(x => x[1]) : [];
    acts([...(n ? [['이전', () => back(n - 1)], ['처음부터', () => back(0)]] : []), ['뒤집기', () => { mapSide = -mapSide; openMap(); }], ...P.map(([c, z]) => [`${c === 'w' ? '백' : '흑'}으로 연습`, () => go(z[0])]), ...(!K.length && n && !P.length ? [['컴퓨터와 이어 두기', () => cont(), 'main']] : [])]);
  }
  step();
}
const iya = s => { const c = s.charCodeAt(s.length - 1) - 44032; return c >= 0 && c < 11172 && c % 28 ? '이' : '가'; };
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
  E.innerHTML = `<div class="tabs" role="tablist">${[['w', '백'], ['b', '흑']].map(([k, n]) => `<button role="tab" data-tab="${k}" aria-selected="${k === side}">${n}</button>`).join('')}</div>`
    + `<a class="aim" href="#opening-map"><small>한 수씩 두면서 이름과 갈림길 보기</small><b>오프닝 지도</b><span>${names(mapAt).at(-1)?.[0] ? `보던 곳: ${names(mapAt).at(-1)[0]}` : '1.e4부터 시작해 보세요'}</span></a>`
    + `<div class="mix"><a href="#opening-${side === 'w' ? 'white' : 'black'}">랜덤 연습<small>${done}/${myLines(side).length} 완료</small></a></div>`
    + myGroups().filter(g => g.side === side).map(g => { const m = met(g); return `<div><h2>${g.t}${m ? `<small>${m}</small>` : ''}</h2>${g.alt ? `<div class="opt pk2">${[['b1', '1...e5'], ['b3', '프렌치 디펜스']].map(([k, n]) => `<button data-vs="${k}" aria-pressed="${k === g.id}">${n}</button>`).join('')}</div>` : ''}<p class="gd">${g.d}</p><div class="ot">${head}${sort(D.lines.filter(o => o.g === g.id)).map(row).join('')}</div></div>`; }).join('')
    + `<div><h2>다른 오프닝</h2><div class="ot"><div class="oh"><span>오프닝</span><span>난이도</span><span>이론</span><span>기회</span></div>${other}</div></div>`
    + `<details class="sm"><summary>지표 설명</summary><p><strong>확률</strong> 이 오프닝을 고르고 ${side === 'w' ? '백' : '흑'}으로 둘 때 그 라인을 만날 확률이에요. Lichess 1200점 안팎 대국 통계로 계산한 어림값이에요.</p><p><strong>중요도</strong> 확률 8% 이상은 필수, 4% 이상은 추천, 나머지는 선택이에요.</p><p><strong>가성비</strong> 외울 수에 비해 자주 만나는 정도예요.</p><p><strong>난이도, 이론</strong> 초보자 기준 난이도와 외울 이론의 양이에요. 일반적인 평가라서 통계는 아니에요.</p><p><strong>기회</strong> 원할 때 그 오프닝을 둘 수 있는 확률이에요.</p><p>통계 출처: chessreps.com, chessiverse.com, chesscoachacademy.com</p></details>`;
  E.onclick = e => { const b = e.target.closest('[data-vs],[data-tab],[data-by]'); if (!b) return; const d = b.dataset; if (d.vs) S.vs = d.vs; if (d.tab) S.otab = d.tab; if (d.by) S.osort = d.by; save(); buzz(); openList(); tally(); };
}

/* ---------- 전술: 유형별 실전 예제 ---------- */
const DT = [
  ['기본', [['safe', '위협 막기', '상대의 위협을 찾아 수비', '상대가 다음 수에 무엇을 잡을 수 있는지부터 확인하세요.', 6], ['hang', '행잉 피스', '지키는 기물이 없는 기물 잡기', '상대 기물마다 지키는 기물이 있는지 확인하세요.', 5]]],
  ['기물 이득', [['fork', '포크', '한 기물로 둘을 동시에 공격', '한 칸에서 두 기물을 함께 공격할 수 있는지 찾으세요.', 2, 'fork'], ['pin', '핀', '움직이지 못하게 묶고 공격', '킹이나 퀸과 일직선에 있는 상대 기물을 찾으세요.', 3, 'pin'], ['skew', '스큐어', '앞 기물을 공격해 뒤 기물 잡기', '킹이나 퀸 뒤에 일직선으로 있는 기물을 찾으세요.', 4, 'skewer'], ['disc', '디스커버드 어택', '움직이면서 뒤 기물로 공격', '내 비숍, 룩, 퀸 앞에 있는 내 기물을 찾으세요.', 3, 'disc'], ['guard', '수비 제거', '수비하는 기물부터 없애기', '잡고 싶은 기물을 무엇이 지키는지 보고, 그 수비부터 없애세요.', 1]]],
  ['체크메이트', [['back', '백랭크 메이트', '폰에 막힌 킹을 마지막 랭크에서 메이트', '상대 킹 앞의 폰이 그대로면 백랭크가 비었는지 확인하세요.', 4, 'back'], ['m1', '1수 메이트', '한 수로 체크메이트', '가능한 체크를 모두 찾아보세요.', 5], ['m2', '2수 메이트', '두 수 만에 체크메이트', '체크했을 때 킹이 피할 수 있는 칸을 세어 보세요.', 5]]],
];
const DK = Object.fromEntries(DT.flatMap(([, L]) => L.map(x => [x[0], x]))), dDone = k => D.drills[k].filter(z => S.done['x' + z.i]).length;
const DFIT = { step: 'safe', leave: 'safe', guard: 'safe', trade: 'safe', fork: 'fork', miss: 'hang', king: 'back' }; // 총평에서 고르는 실수와 이어지는 유형
let seen = new Set();
const nextDrill = k => { const L = D.drills[k], f = L.find(z => !S.done['x' + z.i] && !seen.has(z.i)); if (f) return f; for (const z of L) seen.delete(z.i); return L.find(z => !S.done['x' + z.i]) || L[Math.random() * L.length | 0]; };
function drillList() {
  const c = Report.focus(S.log || []).c, k = DFIT[c];
  $('list').innerHTML = (k ? `<a class="aim" href="#drill-${k}"><small>최근 게임에서 자주 한 실수: ${Report.CAT[c][0]}</small><b>${DK[k][1]} 풀기</b><span>${DK[k][2]}</span></a>` : '') + `<div class="mix"><a href="#drill-mix">랜덤 퍼즐<small>약한 유형이 더 자주 나와요</small></a></div>`
    + DT.map(([n, L]) => `<div><h2>${n}</h2><div class="rows">${L.map(x => { const a = dDone(x[0]), b = D.drills[x[0]].length; return `<a href="#drill-${x[0]}" class="${a === b ? 'ok' : ''}"><h3>${x[1]}</h3><p>${x[2]}</p><em>${a}/${b}</em></a>`; }).join('')}</div></div>`).join('')
    + `<div><h2>심화</h2><div class="rows"><a href="#tactics"><h3>어려운 퍼즐</h3><em>${num('t', D.tactics.length)}/${D.tactics.length}</em></a></div></div>`;
}
/* 섞어 풀기에서 유형을 고르는 무게. 총평에서 나온 실수와, 전술에서 막힌 비율이 높은 유형이 더 자주 나온다. 모든 유형이 조금씩은 나온다 */
function weakness() {
  const W = Object.fromEntries(Object.keys(DK).map(k => [k, { w: 1, why: '' }])), L = (S.log || []).slice(-10), n = {}; let sum = 0;
  for (const g of L) for (const x of g.m) if (DFIT[x.c] && Report.fits(g, x)) { n[DFIT[x.c]] = (n[DFIT[x.c]] || 0) + 1; sum++; }
  for (const k in n) { W[k].w += 5 * n[k] / sum; if (n[k] >= 2 && n[k] / sum >= .2) W[k].why = '최근 게임에서 자주 한 실수라서 골랐어요.'; }
  for (const k in S.dm || {}) if (W[k]) { const [a, m] = S.dm[k]; if (a >= 3) { W[k].w += 4 * m / a; if (m / a >= .4 && !W[k].why) W[k].why = '퍼즐에서 자주 틀린 유형이라서 골랐어요.'; } }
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
  $('ask').textContent = x[1]; $('cnt').textContent = `${left}/${L.length}`;
  $('list').innerHTML = `<div class="go"><a class="main" href="#drill-${k}-${n < 0 ? 1 : n + 1}">${n < 0 ? '1번부터 다시 풀기' : left ? `${n + 1}번부터 이어서 풀기` : '1번부터 풀기'}</a></div><div class="nums">${L.map((z, j) => { const ok = S.done['x' + z.i], re = !ok && S.done['y' + z.i]; return `<a href="#drill-${k}-${j + 1}" class="${ok ? 'ok' : re ? 'rt' : ''}" aria-label="${j + 1}번${ok ? ', 완료' : re ? ', 다시 풀 문제' : ''}">${j + 1}</a>`; }).join('')}</div><div class="lg"><span><i></i>완료</span><span><i class="rt"></i>다시 풀 문제</span></div>` + (base >= 0 && x[5] ? `<a class="old" href="#basic-${base + 1}">${x[1]} 원리 보기</a>` : '');
}
async function drill(b, no = 0) {
  const mix = b === 'mix'; if (!mix && !DK[b]) return go('drill');
  const [k, chose] = mix ? pickMix() : [b, ''], L = D.drills[k], z = mix ? nextDrill(k) : L[Math.max(1, Math.min(L.length, no)) - 1], x = DK[k], safe = k === 'safe'; seen.add(z.i);
  const mv = safe ? [] : z.m.split(' '), side = (z.f.split(' ')[1] === 'w' ? 1 : -1) * (safe ? 1 : -1), goal = safe ? 'safe' : k[0] === 'm' || k === 'back' ? 'mate' : 'win'; let i = safe ? 0 : 1, clean = true, told = false; const note1 = bad => { if (!told) { told = true; mark(k, bad); } };
  const cnt = () => { $('cnt').textContent = mix ? '' : `${L.indexOf(z) + 1}번`; };
  const on = () => { if (mix) return drill(b); const j = nextStage(k, L.indexOf(z)); go(j < 0 || L[j] === z ? 'drill-' + k : `drill-${k}-${j + 1}`); }, next = [mix || !L.every(q => q === z || S.done['x' + q.i]) ? '다음 문제' : '목록으로', on, 'main'], base = x[5] && D.basics.findIndex(q => q.id === x[5]), why = base >= 0 && x[5] ? ['원리 보기', () => go('basic-' + (base + 1))] : null;
  const fin = extra => { G.on = false; fx('yes'); note1(0); done((clean ? 'x' : 'y') + z.i); cnt(); $('ask').textContent = mix ? `유형: ${x[1]}` : '정답입니다'; say(clean ? '한 번에 맞혔어요' : '맞아요', (extra ? extra + '<br>' : '') + (mix ? `<strong>${x[1]}</strong>: ${x[2]}<br>` : '') + z.w + (clean ? '' : mix ? ' 이 문제는 나중에 다시 나와요.' : ' 한 번에 맞히면 완료돼요.') + (chose ? `<br><small class="dm">${chose}</small>` : '')); acts([['다시 풀기', () => again()], mix ? why : null, next]); };
  const miss = () => { clean = false; note1(1); if (!S.done['x' + z.i]) S.done['y' + z.i] = 1; };
  const skip = () => { miss(); G.on = false; $('ask').textContent = `유형: ${x[1]}`; say('정답 유형', `<strong>${x[1]}</strong>: ${x[2]}<br>${x[3]}`); acts([['이어서 풀기', () => again()], why, next]); };
  const again = () => { seen.delete(z.i); start(); };
  const start = async () => {
    i = safe ? 0 : 1; clean = true;
    set(z.f, side, { hint: 0, async user(m) {
      const u = G.pos.uci(m), t = tok;
      if (safe) {
        if (z.ok.split(' ').includes(u)) { push(m); return fin(); }
        const r = z.no.split(' ').find(y => y.startsWith(u) && y.length >= u.length + 4)?.slice(u.length);
        return whyNot(m, { goal, th: z.th, reply: r, tip: x[3], onMiss: miss, menu, show: () => { arrow(G.pos.parse(z.ok.split(' ')[0])); } });
      }
      const p = G.pos; p.make(m); const mate = p.end() === 'mate'; p.undo();
      const alt = z.a?.[i]?.includes(u); if (u !== mv[i] && !mate && !alt) return whyNot(m, { goal, tip: mix ? '체크, 잡기, 공격 순서로 다시 확인하세요.' : x[3], onMiss: miss, menu, show: () => arrow(G.pos.parse(mv[i])) });
      const best = alt ? p.san(p.parse(mv[i])) : ''; push(m); i++; G.hint = 0; if (alt) return fin(altSay(best)); if (mate || i >= mv.length) return fin();
      busy = true; say('맞아요', '이어서 두세요.'); await wait(480); if (t !== tok) return; push(G.pos.parse(mv[i++])); busy = false;
    } });
    const t = tok; $('ttl').textContent = mix ? '랜덤 퍼즐' : x[1]; cnt(); $('ask').textContent = `${side > 0 ? '백' : '흑'}으로 ${mix ? '가장 좋은 수 찾기' : safe ? '안전한 수 찾기' : k[0] === 'm' || k === 'back' ? '체크메이트하기' : '기물 이득 보기'}`;
    menu();
    if (!safe) { busy = true; await wait(500); if (t !== tok) return; push(G.pos.parse(mv[0])); busy = false; }
  };
  const menu = () => {
    say(mix ? '최선의 수를 찾으세요' : safe ? '상대의 위협을 막으세요' : '', mix ? (safe ? '상대의 위협이 있을 수도 있어요.' : '유형은 풀고 나면 나와요.') : x[3]);
    acts([['힌트', () => { if (busy || !G.on) return; miss(); if (safe) { const q = z.th; marks.arrows = [[G.pos.sq(q.slice(0, 2)), G.pos.sq(q.slice(2, 4)), HOT]]; paint(); return say('상대의 위협이에요', '막거나, 피하거나, 지키세요.'); } const m = G.pos.parse(mv[i]); if (G.hint++) arrow(m); else { marks.hs = from(m); paint(); say('이 기물이에요', '한 번 더 누르면 갈 칸도 나와요.'); } }], mix ? null : why, ['건너뛰기', () => mix && G.on ? skip() : on()]]);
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
