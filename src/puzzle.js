/* ---------- 퍼즐: Lichess 퍼즐 모음(CC0)을 Lichess 분류 그대로. 퍼즐 레이팅에 맞춰 고른다. 문제는 web/puzzles-1.txt에 있고 처음 열 때 한 번 읽는다 ---------- */
const PC = 'advancedPawn advantage anastasiaMate arabianMate attackingF2F7 attraction backRankMate bishopEndgame bodenMate capturingDefender castling clearance crushing defensiveMove deflection discoveredAttack doubleBishopMate doubleCheck dovetailMate enPassant endgame equality exposedKing fork hangingPiece hookMate interference intermezzo kingsideAttack knightEndgame long master masterVsMaster mate mateIn1 mateIn2 mateIn3 mateIn4 mateIn5 middlegame oneMove opening pawnEndgame pin promotion queenEndgame queenRookEndgame queensideAttack quietMove rookEndgame sacrifice short skewer smotheredMate superGM trappedPiece underPromotion veryLong xRayAttack zugzwang'.split(' '), PA = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!$';
/* [묶음, [[유형, 이름, 뜻], ...]]. 앞에 있는 것이 풀고 난 뒤 먼저 보인다 */
const PG = [
  ['모티프', [['hangingPiece', '행잉 피스', '지키는 기물이 없는 기물 잡기'], ['fork', '포크', '한 기물로 둘을 동시에 공격'], ['pin', '핀', '뒤에 있는 기물 때문에 움직이지 못하는 기물'], ['skewer', '스큐어', '앞 기물을 공격해 뒤 기물 잡기'], ['discoveredAttack', '디스커버드 어택', '기물이 비키면서 뒤 기물로 공격'], ['doubleCheck', '더블 체크', '두 기물로 동시에 체크'], ['trappedPiece', '갇힌 기물', '도망갈 칸이 없는 기물 잡기'], ['capturingDefender', '수비 기물 잡기', '목표를 지키는 기물부터 잡기'], ['sacrifice', '희생', '기물을 내주고 더 큰 이득 얻기'], ['exposedKing', '노출된 킹', '지키는 폰이 적은 킹 공격'], ['kingsideAttack', '킹사이드 공격', '킹사이드로 캐슬링한 킹 공격'], ['queensideAttack', '퀸사이드 공격', '퀸사이드로 캐슬링한 킹 공격'], ['attackingF2F7', 'f2, f7 공격', '킹만 지키는 f2, f7 폰 노리기'], ['advancedPawn', '전진한 폰', '승진에 가까운 폰 활용']]],
  ['체크메이트', [['mateIn1', '1수 메이트', '한 수로 체크메이트'], ['mateIn2', '2수 메이트', '두 수 만에 체크메이트'], ['mateIn3', '3수 메이트', '세 수 만에 체크메이트'], ['mateIn4', '4수 메이트', '네 수 만에 체크메이트'], ['mateIn5', '5수 메이트 이상', '다섯 수 넘게 이어지는 체크메이트'], ['mate', '모든 메이트', '수에 상관없이 체크메이트']]],
  ['심화 모티프', [['defensiveMove', '수비', '형세를 지키는 정확한 수'], ['deflection', '디플렉션', '지키던 기물을 다른 곳으로 끌어내기'], ['attraction', '유인', '상대 기물을 불리한 칸으로 끌어들이기'], ['intermezzo', '츠비셴추크', '되잡기 전에 끼워 넣는 위협'], ['quietMove', '조용한 수', '체크도 잡기도 아닌 강한 수'], ['clearance', '클리어런스', '내 기물을 치워 길 열기'], ['interference', '간섭', '상대 기물 사이를 끊기'], ['xRayAttack', '엑스레이', '기물 너머의 칸을 공격하거나 수비'], ['zugzwang', '추크츠방', '어떤 수를 두어도 나빠지는 상황']]],
  ['게임 단계', [['opening', '오프닝', ''], ['middlegame', '미들게임', ''], ['endgame', '엔드게임', ''], ['pawnEndgame', '폰 엔드게임', '킹과 폰만'], ['rookEndgame', '룩 엔드게임', '룩과 폰만'], ['bishopEndgame', '비숍 엔드게임', '비숍과 폰만'], ['knightEndgame', '나이트 엔드게임', '나이트와 폰만'], ['queenEndgame', '퀸 엔드게임', '퀸과 폰만'], ['queenRookEndgame', '퀸과 룩 엔드게임', '퀸, 룩, 폰만']]],
  ['메이트 패턴', [['backRankMate', '백랭크 메이트', '폰에 막힌 킹을 마지막 랭크에서'], ['smotheredMate', '스머더드 메이트', '자기 기물에 둘러싸인 킹을 나이트로'], ['hookMate', '훅 메이트', '룩, 나이트, 폰으로'], ['arabianMate', '아라비안 메이트', '구석의 킹을 룩과 나이트로'], ['anastasiaMate', '아나스타샤 메이트', '판 끝의 킹을 나이트와 룩이나 퀸으로'], ['dovetailMate', '도브테일 메이트', '바로 옆 대각선의 퀸으로'], ['doubleBishopMate', '더블 비숍 메이트', '나란한 대각선의 두 비숍으로'], ['bodenMate', '보덴 메이트', '교차하는 두 비숍으로']]],
  ['특수한 수', [['promotion', '승진', '폰을 퀸이나 다른 기물로'], ['underPromotion', '언더프로모션', '퀸이 아닌 기물로 승진'], ['castling', '캐슬링', ''], ['enPassant', '앙파상', '']]],
  ['목표', [['crushing', '결정적 우세', '상대 실수를 잡아 크게 앞서기'], ['advantage', '우세', '확실한 우세 얻기'], ['equality', '동등', '불리한 판을 비슷하게 되돌리기']]],
  ['길이', [['oneMove', '1수', ''], ['short', '2수', ''], ['long', '3수', ''], ['veryLong', '4수 이상', '']]],
  ['출처', [['master', '마스터 대국', '타이틀 보유자의 대국'], ['masterVsMaster', '마스터끼리의 대국', '두 사람 모두 타이틀 보유자'], ['superGM', '슈퍼 GM 대국', '세계 최상위 선수의 대국']]],
];
const PN1 = Object.fromEntries(PG.flatMap(([, L]) => L.map(x => [x[0], x]))), PDS = [['쉬움', '-1'], ['내 수준', '0'], ['어려움', '1']];
let PZ = null, pzOn = null; const pzIx = {}, pzRow = l => { const [i, f, m, r, t] = l.split('|'); return { i, f: f + ' 0 1', m, r: +r, t: [...t].map(c => PC[PA.indexOf(c)]), w: '' }; };
const pzUp = () => pzOn ||= fetch('puzzles-1.txt').then(r => { if (!r.ok) throw 0; return r.text(); }).then(s => PZ = s.split('\n')).catch(e => { pzOn = null; throw e; });
const pzList = k => pzIx[k] ||= (c => PZ.map((l, i) => i).filter(i => k === 'mix' || PZ[i].lastIndexOf(c) > PZ[i].lastIndexOf('|')))(PA[PC.indexOf(k)]);
/* 주인만: 서버가 가져온 Lichess 퍼즐 기록(최근 30일). 다른 사람에게는 서버가 주지 않고, 화면도 묻지 않는다 */
let LC = null; const lcOn = () => LC && me?.owner && LC.who === uid() && LC.all ? LC : null, LCN = new Set(PG.filter(([n]) => !['게임 단계', '목표', '길이', '출처'].includes(n)).flatMap(([, L]) => L.map(x => x[0])).filter(k => k !== 'mate'));
async function lcUp() {
  if (!me?.owner || plain) return null; const w = uid(); if (LC && LC.who === w && Date.now() - LC.t < 6e5) return lcOn();
  try { const r = await api('api/lichess', { cache: 'no-store', ms: 15000 }); if (r.ok) { const j = await r.json(); if (w === uid()) LC = { ...j, who: w, t: Date.now() - (j.error ? 54e4 : 0) }; } } catch {} return lcOn();
}
const lcWeak = () => { const c = lcOn(); return !c ? [] : Object.entries(c.themes).filter(([k, v]) => LCN.has(k) && v[0] >= 5 && v[1] < c.all[1]).sort((a, b) => a[1][1] - b[1][1]).slice(0, 3); };
const pzMe = () => S.pz || { r: lcOn()?.all[0] >= 20 ? LC.all[1] : 800, rd: 300, w: 0, d: 0, l: 0 }, pzId = i => PZ[i].slice(0, PZ[i].indexOf('|')), pzR = i => +PZ[i].split('|')[3], pzNew = i => { const d = pzId(i); return !S.done['p' + d] && !S.done['q' + d]; };
const pzRedo = () => Object.keys(S.done).filter(k => k[0] === 'q' && !S.done['p' + k.slice(1)]).map(k => k.slice(1));
/* 내 퍼즐 레이팅에 가까운 새 문제 스무 개 가운데 하나 */
function pzPick(k) {
  if (k === 'redo') { const R = new Set(pzRedo()), L = PZ.filter(l => R.has(l.slice(0, l.indexOf('|')))); const M = L.filter(l => !l.startsWith(pzLast + '|')), A = M.length ? M : L; return A.length ? pzRow(A[Math.random() * A.length | 0]) : null; }
  const L = pzList(k).filter(pzNew), want = pzMe().r + (S.pd || 0) * 250; if (!L.length) return null; let a = 0, b = L.length; while (a < b) { const m = a + b >> 1; pzR(L[m]) < want ? a = m + 1 : b = m; }
  const s = Math.max(0, Math.min(L.length - 20, a - 10)), M = L.slice(s, s + 20); return pzRow(PZ[M[Math.random() * M.length | 0]]);
}
let pzLast = '';
/* 처음 푼 결과만 레이팅과 유형별 정답률에 넣는다 */
function pzRate(z, bad) { if (S.done['p' + z.i] || S.done['q' + z.i]) return null; const m = pzMe(), a = Math.round(m.r); S.pz = { ...m, ...glicko(m, z.r, bad ? 0 : 1) }; S.pz[bad ? 'l' : 'w']++; const T = S.pt ||= {}; for (const t of z.t) { const x = T[t] ||= [0, 0]; x[0]++; if (!bad) x[1]++; } save(); return Math.round(S.pz.r) - a; }
const pzWait = (t, bad) => { $('list').hidden = false; $('work').hidden = true; $('list').innerHTML = `<p class="none">${t}</p>${bad ? bt('퍼즐 목록', '#puzzle', 'o x') : ''}`; };
async function puzzle(k) {
  const weak = k === 'weak'; if (k !== 'mix' && k !== 'redo' && !weak && !PN1[k]) return go('puzzle'); const t = tok, x = PN1[k] || ['', k === 'redo' ? '틀린 퍼즐' : weak ? '약한 테마' : '퍼즐', '', '']; head(x[1]);
  if (me?.owner && (weak || !S.pz)) { await lcUp(); if (t !== tok) return; } if (weak && !lcWeak().length) return go('puzzle');
  if (!PZ) { pzWait('퍼즐 받는 중'); try { await pzUp(); } catch { if (t === tok) pzWait(plain ? '미리보기에서는 사용 불가' : '퍼즐을 받지 못함, 인터넷 연결 확인', 1); return; } if (t !== tok) return; $('list').hidden = true; $('work').hidden = false; }
  let z; if (weak) { const W = lcWeak().map(x => x[0]); while (W.length && !(z = pzPick(W.splice(Math.random() * W.length | 0, 1)[0]))); } else z = pzPick(k); if (!z) return pzWait(k === 'redo' ? '틀린 퍼즐 없음' : '이 유형을 모두 풀었음', 1); pzLast = z.i; drill(k, 0, { z, x });
}
const lcBox = () => {
  if (!me?.owner || LC?.who !== uid() || !LC.on) return ''; const c = lcOn(), W = lcWeak(); if (!c) return LC.error === 'key' ? `<div>${li('Lichess', '키를 다시 등록해야 함')}</div>` : '';
  return `<div><h2>Lichess 약한 테마</h2><p class="sm">최근 30일 ${c.all[0]}문제, 성적 ${c.all[1]}. 나에게만 보임</p>${W.length ? `<div class="rows">${W.map(([k, v]) => `<a href="#puzzle-${k}"><h3>${PN1[k][1]}</h3><p>${v[0]}문제, 정답률 ${Math.round(v[2] / v[0] * 100)}%</p><em>${v[1]}</em></a>`).join('')}</div>${bt('약한 테마 풀기', '#puzzle-weak', 'o')}` : '<p class="none">약한 테마 없음</p>'}</div>`;
};
function puzzleList() {
  const m = pzMe(), R = pzRedo().length, E = $('list'), n = m.w + m.l; $('cnt').textContent = n ? `${n}문제` : '';
  const row = ([k, a, b]) => { const c = PZ ? pzList(k).length : 1, s = S.pt?.[k]; return c ? `<a href="#puzzle-${k}"><h3>${a}</h3>${b ? `<p>${b}</p>` : ''}<em>${s ? `정답 ${s[1]}/${s[0]}` : PZ ? c.toLocaleString() : ''}</em></a>` : ''; };
  E.innerHTML = `<div><div class="pzr"><span class="dm">퍼즐 레이팅</span>${nu(Math.round(m.r), 58, 'R')}</div>${sg(PDS, '' + (S.pd || 0), ['pd', '난이도'])}<div class="gap">${bt('퍼즐 풀기', '#puzzle-mix')}</div>${R ? li('틀린 퍼즐', `${R}문제`, '#puzzle-redo') : ''}</div>${lcBox()}`
    + PG.map(([n, L]) => `<div><h2>${n}</h2><div class="rows">${L.map(row).join('')}</div></div>`).join('') + '<p class="sm">문제와 분류: <a href="https://database.lichess.org/#puzzles" target="_blank" rel="noopener">Lichess</a> 퍼즐 모음, CC0</p>';
  E.onclick = e => { const b = e.target.closest('[data-pd]'); if (!b) return; buzz(); S.pd = +b.dataset.pd; save(); for (const y of b.parentElement.children) y.setAttribute('aria-pressed', y === b); };
  const t = tok, was = LC; lcUp().then(() => { if (t === tok && LC !== was) { const y = scrollY; puzzleList(); scrollTo(0, y); } });
  if (!PZ) { pzUp().then(() => { if (t === tok) { const y = scrollY; puzzleList(); scrollTo(0, y); } }, () => {}); }
}
/* 풀고 난 뒤: 가장 먼저 나오는 유형의 뜻과 나머지 이름 */
const pzTold = z => { const L = PG.flatMap(([, l]) => l).filter(x => z.t.includes(x[0]) && !['mate', 'crushing', 'advantage', 'oneMove', 'short', 'long', 'veryLong', 'master', 'masterVsMaster', 'superGM'].includes(x[0])), a = L.find(x => x[2]); return (a ? tx(`<b>${a[1]}</b> ${a[2]}`) : '') + `<p class="sm">${[...L.filter(x => x !== a).map(x => x[1]), `문제 레이팅 ${z.r}`].join(', ')}</p>`; };
