/* ---------- 내 오프닝: 상황별 갈래 ---------- */
for (const o of D.lines) { const p = new Pos(START); o.uci = o.line.split(' ').map(s => { const m = p.parse(s), u = p.uci(m); p.make(m); return u; }); o.side = D.groups.find(g => g.id === o.g).side; }
/* 배운 국면에서 배운 수를 두면, 연습 대국에서도 그때 배운 이유를 그대로 보여 준다 */
const LEARN = new Map(); for (const o of [...D.openings, ...D.lines]) { const p = new Pos(START), W = o.my || o.why; o.uci.forEach((u, i) => { if ((i % 2 === 0) === (o.side === 'w')) LEARN.set(p.fen().split(' ').slice(0, 2).join(' ') + u, W[i >> 1]); p.make(p.parse(u)); }); }
const whyOf = (p, m) => LEARN.get(p.fen().split(' ').slice(0, 2).join(' ') + p.uci(m)) || Coach.phrase(p, m);
const myGroups = () => D.groups.filter(g => !g.alt || g.id === (S.vs || 'b1'));
const myLines = side => { const ids = myGroups().filter(g => !side || g.side === side).map(g => g.id); return D.lines.filter(o => ids.includes(o.g)); };
/* 실전에서 그 상황을 만난 판의 전적 */
const met = g => { const T = { w1: [1, /^e2e4 e7e5/], w2: [1, /^e2e4 (?!e7e5)\S/], b1: [-1, /^e2e4/], b3: [-1, /^e2e4/], b2: [-1, /^d2d4/] }[g.id], A = arcs().filter(a => a.s === T[0] && T[1].test(a.u || '')); return A.length ? `실전 ${A.length}판 ${A.filter(a => a.r === 1).length}승` : ''; };
/* 둔 수순과 가장 길게 겹치는 갈래. 총평에서 바로 연습할 수 있게 이어 준다 */
const nearLine = (ucis, side) => { let b = null, k = 1; for (const o of myLines(side > 0 ? 'w' : 'b')) { let n = 0; while (n < ucis.length && ucis[n] === o.uci[n]) n++; if (n > k) { k = n; b = o; } } return b; };
let mixed = [];
const mixLine = side => { const L = myLines(side), rest = L.filter(o => !mixed.includes(o.id)), P = rest.length ? rest : L, un = P.filter(o => !S.done['r' + o.id]), Q = un.length && Math.random() < .7 ? un : P; const o = Q[Math.random() * Q.length | 0]; if (!rest.length) mixed = []; mixed.push(o.id); return o; };
function openRoute(b) {
  if (b === 'white' || b === 'black') return opening(mixLine(b[0]), true, b);
  const o = D.lines.find(z => z.id === b); return o ? opening(o) : go('opening');
}
function openList() {
  const E = $('list'), row = o => `<a href="#opening-${o.id}" class="${S.done['r' + o.id] ? 'ok' : ''}"><h3>${o.name}</h3><p>${o.when}</p><em>${S.done['r' + o.id] ? '완료' : `${o.my.length}수`}</em></a>`;
  const old = (z, j) => `<a href="#opening-${j + 1}" class="${S.done['o' + j] ? 'ok' : ''}"><h3>${z.name}</h3><p>${z.idea}</p><em>${S.done['o' + j] ? '완료' : z.side === 'w' ? '백' : '흑'}</em></a>`;
  E.innerHTML = `<p class="lead">새 오프닝을 늘리기보다 이 안에서 스무 판쯤 두는 게 빨라요.</p><div class="mix"><a href="#opening-white">백, 섞어서 연습</a><a href="#opening-black">흑, 섞어서 연습</a></div>`
    + myGroups().map(g => { const m = met(g); return `<div><h2>${g.t}${m ? `<small>${m}</small>` : ''}</h2>${g.alt ? `<div class="opt pk2">${[['b1', 'e5로 맞서기'], ['b3', '프렌치 디펜스']].map(([k, n]) => `<button data-vs="${k}" aria-pressed="${k === g.id}">${n}</button>`).join('')}</div>` : ''}<p class="gd">${g.d}</p><div class="rows">${D.lines.filter(o => o.g === g.id).map(row).join('')}</div></div>`; }).join('')
    + `<details><summary>다른 오프닝 구경하기</summary><div class="rows">${D.openings.map(old).join('')}</div></details>`;
  E.onclick = e => { const b = e.target.closest('[data-vs]'); if (b) { S.vs = b.dataset.vs; save(); buzz(); openList(); tally(); } };
}

/* ---------- 전술: 유형별 실전 예제 ---------- */
const DT = [
  ['먼저', [['safe', '위협 막기', '상대가 노리는 걸 알아채고 막기', '상대가 다음 차례에 뭘 잡을 수 있는지부터 보세요.', 6], ['hang', '공짜 기물 잡기', '아무도 안 지키는 기물 찾기', '상대 기물마다 "누가 지키지?"를 물어보세요.', 5]]],
  ['기물 얻기', [['fork', '포크', '하나로 둘을 한꺼번에 공격', '한 칸에서 두 기물을 함께 노릴 수 있는지 보세요.', 2, 'fork'], ['pin', '핀', '뒤의 킹 때문에 못 움직이는 기물 노리기', '킹과 한 줄에 서 있는 기물을 찾아보세요.', 3, 'pin'], ['skew', '스큐어', '앞을 쫓아내고 뒤를 잡기', '귀한 기물 뒤에 다른 기물이 한 줄로 서 있어요.', 4, 'skewer'], ['disc', '디스커버드 어택', '비키면서 뒤의 기물로 공격', '내 비숍, 룩, 퀸의 길을 막고 있는 내 기물을 찾아보세요.', 3, 'disc'], ['guard', '지키는 기물 떼어 내기', '수비를 없앤 다음 잡기', '잡고 싶은 기물을 누가 지키는지 보고, 그 기물을 먼저 건드리세요.', 1]]],
  ['외통', [['back', '백랭크 메이트', '자기 폰에 갇힌 킹 노리기', '킹 앞의 폰이 안 움직였다면 맨 끝줄이 비었는지 보세요.', 4, 'back'], ['m1', '한 수 외통', '지금 바로 끝내기', '체크가 되는 수를 하나씩 모두 떠올려 보세요.', 5], ['m2', '두 수 외통', '체크로 몰고 끝내기', '체크했을 때 킹이 갈 수 있는 칸을 세어 보세요.', 5]]],
];
const DK = Object.fromEntries(DT.flatMap(([, L]) => L.map(x => [x[0], x]))), dDone = k => D.drills[k].filter(z => S.done['x' + z.i]).length;
const DFIT = { step: 'safe', leave: 'safe', guard: 'safe', trade: 'safe', fork: 'fork', miss: 'hang', king: 'back' }; // 총평에서 고르는 실수와 이어지는 유형
let seen = new Set();
const nextDrill = k => { const L = D.drills[k], f = L.find(z => !S.done['x' + z.i] && !seen.has(z.i)); if (f) return f; for (const z of L) seen.delete(z.i); return L.find(z => !S.done['x' + z.i]) || L[Math.random() * L.length | 0]; };
function drillList() {
  const c = Report.focus(S.log || []).c, k = DFIT[c];
  $('list').innerHTML = (k ? `<a class="aim" href="#drill-${k}"><small>요즘 판에서 자주 나온 실수: ${Report.CAT[c][0]}</small><b>${DK[k][1]} 풀기</b><span>${DK[k][2]}</span></a>` : '') + `<div class="mix"><a href="#drill-mix">유형 모르고 섞어 풀기<small>자주 틀리는 유형이 더 많이 나와요</small></a></div>`
    + DT.map(([n, L]) => `<div><h2>${n}</h2><div class="rows">${L.map(x => { const a = dDone(x[0]), b = D.drills[x[0]].length; return `<a href="#drill-${x[0]}" class="${a === b ? 'ok' : ''}"><h3>${x[1]}</h3><p>${x[2]}</p><em>${a}/${b}</em></a>`; }).join('')}</div></div>`).join('')
    + `<div><h2>익숙해지면</h2><div class="rows"><a href="#tactics"><h3>어려운 문제</h3><p>체크도 잡기도 아닌 수까지 나와요</p><em>${num('t', D.tactics.length)}/${D.tactics.length}</em></a></div></div>`;
}
/* 섞어 풀기에서 유형을 고르는 무게. 총평에서 나온 실수와, 전술에서 막힌 비율이 높은 유형이 더 자주 나온다. 모든 유형이 조금씩은 나온다 */
function weakness() {
  const W = Object.fromEntries(Object.keys(DK).map(k => [k, { w: 1, why: '' }])), L = (S.log || []).slice(-10), n = {}; let sum = 0;
  for (const g of L) for (const x of g.m) if (DFIT[x.c] && Report.fits(g, x)) { n[DFIT[x.c]] = (n[DFIT[x.c]] || 0) + 1; sum++; }
  for (const k in n) { W[k].w += 5 * n[k] / sum; if (n[k] >= 2 && n[k] / sum >= .2) W[k].why = '최근 판에서 자주 나온 실수라 골랐어요.'; }
  for (const k in S.dm || {}) if (W[k]) { const [a, m] = S.dm[k]; if (a >= 3) { W[k].w += 4 * m / a; if (m / a >= .4 && !W[k].why) W[k].why = '전술에서 자주 막힌 유형이라 골랐어요.'; } }
  for (const k in W) if (dDone(k) === D.drills[k].length) W[k].w *= .3; return W;
}
let lastMix = '';
const pickMix = () => { const W = weakness(), E = Object.entries(W).map(([k, x]) => [k, k === lastMix ? x.w * .4 : x.w]); let r = Math.random() * E.reduce((a, x) => a + x[1], 0); const k = (E.find(x => (r -= x[1]) < 0) || E[0])[0]; lastMix = k; return [k, W[k].why]; };
/* 유형마다 [푼 횟수, 막힌 횟수]. 최근 것이 더 크게 남도록 스무 번이 넘으면 줄인다 */
const mark = (k, bad) => { const d = S.dm ||= {}, [a, m] = d[k] || [0, 0]; d[k] = a >= 20 ? [a * .75 + 1, m * .75 + bad] : [a + 1, m + bad]; save(); };
async function drill(b) {
  const mix = b === 'mix'; if (!mix && !DK[b]) return go('drill');
  const [k, chose] = mix ? pickMix() : [b, ''], z = nextDrill(k), x = DK[k], safe = k === 'safe'; seen.add(z.i);
  const mv = safe ? [] : z.m.split(' '), side = (z.f.split(' ')[1] === 'w' ? 1 : -1) * (safe ? 1 : -1), W = [0, 1, 3, 3, 5, 9, 0], NM = ['', '폰을', '나이트를', '비숍을', '룩을', '퀸을', '킹을']; let i = safe ? 0 : 1, clean = true, told = false; const note1 = bad => { if (!told) { told = true; mark(k, bad); } };
  const cnt = () => { $('cnt').textContent = mix ? '' : `${dDone(k)}/${D.drills[k].length}`; };
  const next = ['다음 문제', () => drill(b), 'main'], base = x[5] && D.basics.findIndex(q => q.id === x[5]), why = base >= 0 && x[5] ? ['원리 보기', () => go('basic-' + (base + 1))] : null;
  const fin = extra => { G.on = false; fx('yes'); note1(0); if (clean) done('x' + z.i); cnt(); $('ask').textContent = mix ? `유형: ${x[1]}` : '정답입니다'; say(clean ? '한 번에 맞혔어요' : '맞아요', (mix ? `<strong>${x[1]}</strong>: ${x[2]}.<br>` : '') + z.w + (clean ? '' : ' 이 문제는 나중에 다시 나와요.') + (chose ? `<br><small class="dm">${chose}</small>` : '')); acts([['다시 풀기', () => again()], mix ? why : null, next]); };
  const miss = () => { clean = false; note1(1); };
  const skip = () => { miss(); G.on = false; $('ask').textContent = `유형: ${x[1]}`; say('이런 문제였어요', `<strong>${x[1]}</strong>: ${x[2]}.<br>${x[3]}`); acts([['이어서 풀기', () => again()], why, next]); };
  const again = () => { seen.delete(z.i); start(); };
  const start = async () => {
    i = safe ? 0 : 1; clean = true;
    set(z.f, side, { hint: 0, async user(m) {
      const u = G.pos.uci(m), t = tok;
      if (safe) {
        if (z.ok.split(' ').includes(u)) { push(m); return fin(); }
        miss(); const r = z.no.split(' ').find(y => y.startsWith(u) && y.length >= u.length + 4)?.slice(u.length); busy = true; push(m); await wait(420); if (t !== tok) return; fx('no');
        const a = r && G.pos.parse(r); if (a) { const cap = Math.abs(G.pos.b[to(a)]), s = G.pos.san(a); push(a); say('위험해요', s.includes('#') ? `${s}${Coach.ro(s.replace(/[#+]/g, '')).slice(s.replace(/[#+]/g, '').length)} 외통이에요.` : cap ? `상대가 ${s}${Coach.ro(s.replace(/[#+]/g, '')).slice(s.replace(/[#+]/g, '').length)} ${NM[cap]} 잡아요.` : `상대의 ${s} 다음에 크게 불리해져요.`); } else say('위험해요', x[3]);
        await wait(1700); if (t !== tok) return; if (a) pop(); pop(); busy = false; return;
      }
      const p = G.pos; p.make(m); const mate = p.end() === 'mate'; p.undo();
      if (u !== mv[i] && !mate) { miss(); return wrong(m, '다른 수가 있어요', mix ? '체크, 잡기, 공격 순서로 다시 훑어보세요.' : x[3]); }
      push(m); i++; G.hint = 0; if (mate || i >= mv.length) return fin();
      busy = true; say('맞아요', '이어서 두세요.'); await wait(480); if (t !== tok) return; push(G.pos.parse(mv[i++])); busy = false;
    } });
    let t = tok; $('ttl').textContent = mix ? '섞어 풀기' : x[1]; cnt(); $('ask').textContent = `${side > 0 ? '백' : '흑'}으로 ${mix ? '가장 좋은 수 찾기' : safe ? '안전한 수 찾기' : k[0] === 'm' || k === 'back' ? '외통시키기' : '기물 얻기'}`;
    say(mix ? '무엇이 보이나요?' : safe ? '상대가 노리는 게 있어요' : '', mix ? (safe ? '상대의 위협이 있을 수도 있어요.' : '유형은 풀고 나서 알려드려요.') : x[3]);
    acts([['힌트', () => { if (busy || !G.on) return; miss(); if (safe) { const q = z.th; marks.arrows = [[G.pos.sq(q.slice(0, 2)), G.pos.sq(q.slice(2, 4)), HOT]]; paint(); return say('상대는 이걸 노려요', '이 수를 막거나, 피하거나, 지키세요.'); } const m = G.pos.parse(mv[i]); if (G.hint++) arrow(m); else { marks.hs = from(m); paint(); say('이 기물이에요', '한 번 더 누르면 갈 칸도 보여 드려요.'); } }], mix ? null : why, ['건너뛰기', () => mix && G.on ? skip() : drill(b)]]);
    if (!safe) { busy = true; await wait(500); if (t !== tok) return; push(G.pos.parse(mv[0])); busy = false; }
  };
  start();
}

/* ---------- 엔드게임 목록 ---------- */
const EG = [
  ['기본 외통', ['ladder', 'kqk', 'krk'], '기물이 앞섰을 때 끝내는 방법이에요. 이걸 알아야 이긴 판을 이겨요.'],
  ['킹과 폰', ['lead', 'opp-win', 'opp-draw'], '킹이 앞장서고, 상대 킹과 마주 서는 자리를 차지해요.'],
  ['패스드 폰', ['square', 'make', 'outside', 'behind', 'break'], '앞과 양옆에 막을 상대 폰이 없는 폰이에요. 상대를 묶어 두는 힘이 있어요.'],
  ['앞선 판 끝내기', ['convr', 'convm', 'convx', 'convp'], '모두 실전에서 나온 국면이에요. 폰 하나를 퀸으로 만들면 성공이에요.'],
  ['나중에', ['lucena', 'philidor', 'reti', 'wrong-bishop', 'qvp'], ''],
];
function endList() {
  const row = id => { const j = D.endgames.findIndex(z => z.id === id), z = D.endgames[j], ok = S.done['e' + j]; return `<a href="#endgame-${j + 1}" class="${ok ? 'ok' : ''}"><h3>${z.name}</h3><p>${z.sum || z.tip.split('. ')[0].replace(/\.?$/, '.')}</p><em>${ok ? '완료' : `국면 ${z.fens.length}개`}</em></a>`; };
  $('list').innerHTML = EG.map(([n, ids, d], i) => i < 4 ? `<div><h2>${n}</h2><p class="gd">${d}</p><div class="rows">${ids.map(row).join('')}</div></div>` : `<details><summary>${n}</summary><div class="rows">${ids.map(row).join('')}</div></details>`).join('');
}
