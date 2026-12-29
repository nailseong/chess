/* 엔진 결과를 사람 말로 바꾸는 계산기. an(fen, {n, ms}) → [{cp, pv:[uci]}] (둘 차례 기준, 체크메이트는 ±(10000-수)) */
const Coach = (() => {
  const { Pos, from, to, promo, flag } = Chess, KO = ['', '폰', '나이트', '비숍', '룩', '퀸', '킹'], V = [0, 1, 3, 3, 5, 9, 0];
  const who = t => t > 0 ? '백' : '흑', last = w => w.replace(/[+#]/g, '').slice(-1), digit = w => /[1-8OQRBN]/.test(last(w));
  const bat = w => digit(w) ? '13678N'.includes(last(w)) : (w.charCodeAt(w.length - 1) - 0xAC00) % 28 > 0; // 받침
  const eul = w => w + (bat(w) ? '을' : '를'), iga = w => w + (bat(w) ? '이' : '가'), un = w => w + (bat(w) ? '은' : '는');
  const ro = w => w + ((digit(w) ? '36N'.includes(last(w)) : bat(w) && (w.charCodeAt(w.length - 1) - 0xAC00) % 28 !== 8) ? '으로' : '로');
  const win = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-2000, Math.min(2000, cp)))) - 1);
  const label = c => c > 9000 ? '체크메이트로 이기는 포지션' : c >= 600 ? '이기는 포지션' : c >= 200 ? '크게 유리' : c >= 70 ? '조금 유리' : c > -70 ? '서로 비슷' : c > -200 ? '조금 불리' : c > -600 ? '크게 불리' : c < -9000 ? '체크메이트당하는 포지션' : '지는 포지션';
  const placed = p => [1, -1].map(t => { const o = []; for (let s = 21; s < 99; s++) { const x = p.b[s] * t; if (x > 0 && x < 7) o.push([x, KO[x] + ' ' + p.name(s)]); } return `${who(t)}: ${o.sort((a, b) => b[0] - a[0]).map(x => x[1]).join(', ')}`; }).join('\n');
  function targets(p, s) { // s칸 기물이 새로 노리는, 딸 만한 상대 기물
    const t = Math.sign(p.b[s]), a = Math.abs(p.b[s]), q = new Pos(p.fen()); q.t = t; q.ep = 0;
    return q.gen(true).filter(m => from(m) === s).map(to).filter((x, i, l) => l.indexOf(x) === i && q.b[x]).filter(x => { const v = Math.abs(p.b[x]); return v !== 6 && (V[v] > V[a] || !p.attacked(x, -t)); });
  }
  const capOf = (p, m) => Math.abs(p.b[to(m)]) || (flag(m) === 2 ? 1 : 0);
  function does(p, m) { // 이 수가 판에서 하는 일
    const a = Math.abs(p.b[from(m)]), cap = capOf(p, m), t = p.t, o = [];
    o.push(flag(m) === 3 ? '캐슬링' : `${eul(KO[a])} ${p.name(from(m))}에서 ${ro(p.name(to(m)))} 옮김`);
    if (cap) o.push(`${who(-t)} ${eul(KO[cap])} 잡음`);
    if (promo(m)) o.push(`${ro(KO[promo(m)])} 프로모션`);
    p.make(m); const e = p.end();
    if (e === 'mate') o.push('체크메이트'); else { if (p.inCheck()) o.push('체크'); if (flag(m) !== 3) { const h = targets(p, to(m)).map(x => `${KO[Math.abs(p.b[x])]} ${p.name(x)}`); if (h.length) o.push(`${who(-t)}의 ${h.join(', ')} 공격`); } }
    p.undo(); return o.join(', ');
  }
  function line(f, pv, n = 12) {
    const p = new Pos(f), r = [];
    for (const u of pv.slice(0, n)) { const m = p.parse(u); if (!m) break; r.push({ san: p.san(m), uci: u, t: p.t, cap: capOf(p, m), pro: promo(m), d: does(p, m) }); p.make(m); }
    return r;
  }
  function outcome(ln, me) { // 수순이 끝났을 때 me 쪽이 얻고 잃은 것
    let d = 0; const seq = ln.map(x => { const v = V[x.cap] + (x.pro ? V[x.pro] - 1 : 0); return d += x.t === me ? v : -v; });
    let n = ln.length; while (n > 1 && ln[n - 1].cap) n--; // 교환 도중에 끊긴 끝은 버린다
    const g = [], l = []; ln.slice(0, n).forEach(x => { if (x.cap) (x.t === me ? g : l).push(x.cap); });
    for (const x of [...g]) { const i = l.indexOf(x); if (i >= 0) { l.splice(i, 1); g.splice(g.indexOf(x), 1); } }
    const fin = seq[n - 1] || 0; let k = n; while (k > 0 && fin >= 2 && seq[k - 1] >= Math.max(2, fin - 1)) k--;
    return { gain: fin, got: g.sort((a, b) => b - a), lost: l.sort((a, b) => b - a), at: k + 1 };
  }
  const cnt = a => { const m = {}; a.forEach(x => m[x] = (m[x] || 0) + 1); return Object.keys(m).sort((a, b) => b - a).map(k => KO[k] + (m[k] > 1 ? ` ${m[k]}개` : '')).join(', '); };
  const result = (o, cp) => cp > 9000 ? `${10000 - cp}수 안에 체크메이트함` : cp < -9000 ? `${10000 + cp}수 안에 체크메이트당함` : o.got.length && o.lost.length ? `${eul(cnt(o.got))} 얻고 ${eul(cnt(o.lost))} 내줌 (${o.gain > 0 ? '이득' : o.gain < 0 ? '손해' : '비슷한 교환'})` : o.got.length ? `${eul(cnt(o.got))} 그냥 얻음` : o.lost.length ? `${eul(cnt(o.lost))} 그냥 잃음` : '기물 득실 없음';
  // "…할 수 있어요" 꼴. 이득이 없으면 빈 문자열
  const can = (o, cp) => cp > 9000 ? cp === 9999 ? '바로 체크메이트할' : `${10000 - cp}수 안에 체크메이트할` : o.gain >= 1 && o.got.length ? o.lost.length ? `${eul(cnt(o.lost))} 내주고 ${eul(cnt(o.got))} 얻을` : `${eul(cnt(o.got))} 얻을` : '';
  /* 수순을 "누가 어떤 기물로 무엇을 잡는지"로 풀어 쓴다. mine: 두는 쪽이 나인가, past: 이미 지나간 일인가. 득이 없으면 빈 문자열
     예) 상대 a5 나이트가 내 b3 퀸을 잡을 수 있어요(Nxb3). 되잡아도 퀸(9점)과 나이트(3점)를 바꾸는 거라 내가 손해예요. */
  function tale(f, pv, cp, { mine = false, past = false, still = false } = {}) {
    const p = new Pos(f), t = p.t, ln = line(f, pv); if (!ln.length) return '';
    const A = mine ? '내 ' : '상대 ', B = mine ? '상대 ' : '내 ', at = past ? '있었어요' : '있어요', who2 = mine ? '상대가' : '내가', yet = still ? '여전히 ' : '';
    if (cp > 9000) { const k = 10000 - cp; return k === 1 ? `${mine ? '' : '상대가 '}${ro(ln[0].san)} 바로 체크메이트할 수 ${at}.` : `${mine ? '' : '상대가 '}${ln[0].san}부터 ${k}수 만에 체크메이트할 수 ${at}.`; }
    const near = outcome(ln.slice(0, 6), t), all = outcome(ln, t), o = near.gain >= 1 ? near : all; if (o.gain < 1) return '';
    const m = p.parse(pv[0]), a = Math.abs(p.b[from(m)]), c = capOf(p, m), sq = p.name(to(m)), P = x => `${KO[x]}(${V[x]}점)`;
    if (c) {
      p.make(m); const re = p.legal().some(x => to(x) === to(m)), chk = p.inCheck(); p.undo();
      const head = `${A}${p.name(from(m))} ${iga(KO[a])} ${yet}${B}${sq} ${eul(KO[c])} 잡을 수 ${at}(${ln[0].san}).${chk ? ` 체크이기도 해서 ${mine ? '상대' : '나'}는 킹부터 지켜야 ${past ? '했어요' : '해요'}.` : ''}`;
      if (!re) return head + (past ? ` 되잡히지 않아서 ${eul(KO[c])} 공짜로 ${mine ? '얻을' : '가져갈'} 수 있었어요.` : mine ? ' 되잡히지도 않아서 공짜로 얻어요.' : ' 되잡을 수도 없어서 그냥 잃어요.');
      if (V[c] > V[a] && a < 6) return head + ` 되잡아도 ${P(c)}${bat(KO[c]) ? "과" : "와"} ${P(a)}의 교환이라 ${who2} 손해예요.`;
      if (o.gain >= V[c]) { const x = ln[1]; return head + (x && x.uci.slice(2, 4) === sq ? ` 되잡으면 이어지는 교환에서 ${who2} ${o.gain}점을 손해 봐요.` : past ? '' : ` 되잡으면 더 손해예요.`); }
      return head + ` 이어지는 교환까지 보면 ${who2} ${o.gain}점 손해예요.`;
    }
    let i = ln.findIndex((x, j) => j >= o.at - 1 && x.t === t && x.cap); if (i < 0) i = ln.findIndex(x => x.t === t && x.cap); if (i < 0 || i > 2) return ''; // 바로 다음 수까지만 말한다. 더 먼 이야기는 도움이 안 된다
    const q = new Pos(f); for (let j = 0; j < i; j++) q.make(q.parse(ln[j].uci)); const n = q.parse(ln[i].uci);
    return `${mine ? '' : '상대가 '}먼저 ${p.make(m), p.inCheck() ? `${ro(ln[0].san)} 체크하고` : `${eul(ln[0].san)} 두고`}, 그다음 ${ro(ln[i].san)} ${B}${q.name(to(n))} ${eul(KO[ln[i].cap])} 잡을 수 ${at}.`;
  }
  const threatPv = h => h.ln.map(x => x.uci);
  async function look(an, f, mv, ms = 400) { // 수 하나를 두었을 때
    const p = new Pos(f), me = p.t, m = p.parse(mv); if (!m) return null;
    const san = p.san(m), d = does(p, m), u = p.uci(m); p.make(m);
    if (p.end() === 'mate') return { san, uci: u, d, cp: 9999, ln: line(f, [u]), o: { gain: 0, got: [], lost: [], at: 1 } };
    if (p.end()) return { san, uci: u, d, cp: 0, ln: line(f, [u]), o: { gain: 0, got: [], lost: [], at: 1 } };
    const r = (await an(p.fen(), { n: 1, ms }))[0], ln = line(f, [u, ...r.pv]);
    return { san, uci: u, d, cp: -r.cp, ln, o: outcome(ln, me) };
  }
  async function threat(an, f, ms = 250) { // 둘 차례인 쪽이 가만히 있으면 상대가 할 수 있는 것
    const p = new Pos(f); if (p.inCheck()) return null;
    const q = new Pos(f); q.t = -q.t; q.ep = 0; if (q.inCheck(-q.t) || !q.legal().length) return null;
    const g = q.fen(), r = (await an(g, { n: 1, ms }))[0]; if (!r) return null;
    const ln = line(g, r.pv), o = outcome(ln, q.t);
    return r.cp > 9000 || o.gain >= 2 ? { san: ln[0].san, uci: ln[0].uci, d: ln[0].d, cp: r.cp, ln, o, say: result(o, r.cp), f: g } : null;
  }
  function loose(p, t) { // t 쪽에서 공격받는데 지켜지지 않은 기물
    const r = []; for (let s = 21; s < 99; s++) { const x = p.b[s] * t; if (x > 1 && x < 6 && p.attacked(s, -t) && !p.attacked(s, t)) r.push(`${KO[x]} ${p.name(s)}`); } return r;
  }
  const nm = (p, s) => `${p.name(s)} ${KO[Math.abs(p.b[s])]}`;
  /* 잡거나 공격하지 않는 조용한 수가 무엇에 좋은지. 판에서 확인되는 것만 말한다 */
  function aim(p, m) {
    if (p.W !== 8 || p.H !== 8) return '';
    const t = p.t, f = from(m), q = to(m), a = Math.abs(p.b[f]), home = t > 0 ? 9 : 2, early = p.full <= 14, o = [];
    if (flag(m) === 3) return '킹이 안전해지고 룩이 중앙으로 나와요.';
    const moves = (x, s) => { const y = new Pos(x.fen()); y.t = t; return y.gen().filter(z => from(z) === s).length; };
    const L = new Pos(p.fen()); if (!L.make(m)) return '';
    const mine = []; for (let s = 21; s < 99; s++) { const v = L.b[s] * t; if (v >= 1 && v <= 5 && s !== q && L.b[s] !== 99) mine.push(s); }
    const was = s => { const y = new Pos(p.fen()); y.b[s] = -t; y.t = t; return y.gen(true).some(z => from(z) === f && to(z) === s); };
    const back = mine.filter(s => L.attacked(s, -t) && cover0(L, q, s, t) && !was(s)).sort((x, y) => V[Math.abs(L.b[y])] - V[Math.abs(L.b[x])])[0];
    if (a === 1) {
      if ([54, 55, 64, 65].includes(q)) o.push('중앙을 차지해요.');
      const hit = [q - 10 * t - 1, q - 10 * t + 1].find(x => [54, 55, 64, 65].includes(x) && L.b[x] === -t); if (hit) o.push(`상대의 중앙 폰(${p.name(hit)})을 공격해요.`);
      if (back) o.push(`공격받는 ${nm(L, back)}${bat(KO[Math.abs(L.b[back])]) ? '을' : '를'} 지켜요.`);
      const dp = q - 10 * t + (q % 10 < 4 ? 1 : -1); // c폰이나 f폰이 옆의 중앙 폰을 밀 수 있게 받치는 경우
      if (early && [54, 55, 64, 65].includes(dp) && !L.b[dp] && [3, 6].includes(q % 10) && (L.b[dp + 10 * t] === t || L.b[dp + 20 * t] === t)) o.push(`다음에 ${ro(L.name(dp))} 폰을 밀 준비를 해요.`);
      const bs = mine.find(s => L.b[s] === 3 * t && (s / 10 | 0) === home && moves(L, s) > moves(p, s)); if (early && bs) o.push(`${p.name(bs)} 비숍의 길을 열어요.`);
      const e = new Pos(L.fen()), stop = e.gen().map(z => [Math.abs(e.b[from(z)]), to(z)]).filter(([k, s]) => (k === 2 || k === 3) && !L.b[s] && [q - 10 * t - 1, q - 10 * t + 1].includes(s)); if (stop.length && !o.length) o.push(`상대 ${iga(KO[stop[0][0]])} ${ro(L.name(stop[0][1]))} 오지 못하게 막아요.`);
      if (!o.length && !L.b.some((x, s) => x === -t && Math.abs(s % 10 - q % 10) < 2 && (t > 0 ? s < q : s > q))) o.push('패스드 폰을 전진시켜요.');
    } else if (a !== 6) {
      if (a > 2) for (const d of a === 3 ? [-11, -9, 9, 11] : a === 4 ? [-10, -1, 1, 10] : []) { let x = q + d; while (!L.b[x]) x += d; let y = x + d; while (L.b[x] !== 99 && !L.b[y]) y += d; const X = L.b[x] * -t, Y = L.b[y] * -t; if (X >= 2 && X <= 4 && (Y === 6 || Y === 5) && L.b[y] !== 99 && V[X] < V[Y] + (Y === 6 ? 99 : 0)) o.push(`${nm(L, x)}${bat(KO[X]) ? '을' : '를'} ${KO[Y]}에 핀으로 묶어요.`); }
      const k = L.k[t > 0 ? 0 : 1], fresh = (a === 2 || a === 3) && (f / 10 | 0) === home && early; if (fresh) o.push('기물을 전개해요.');
      if (back) o.push(`공격받는 ${nm(L, back)}${bat(KO[Math.abs(L.b[back])]) ? '을' : '를'} 지켜요.`);
      const file = L.b.filter((x, s) => x === t && s % 10 === q % 10).length; if (a === 4 && !file && f % 10 !== q % 10) o.push(`룩을 ${L.b.some((x, s) => x === -t && s % 10 === q % 10) ? '세미오픈' : '오픈'} 파일에 둬요.`);
      if (fresh && (k / 10 | 0) === home && k % 10 === 5 && L.c >> (t > 0 ? 0 : 2) & 1 && !L.b[k + 1] && !L.b[k + 2] && (p.b[k + 1] || p.b[k + 2])) o.push('캐슬링도 준비해요.');
      if (!o.length && moves(L, q) >= moves(p, f) + 3) o.push('더 많은 칸을 컨트롤하는 자리예요.');
    } else if (Chess.phase(p) <= 9 && Math.abs(q % 10 - 4.5) + Math.abs((q / 10 | 0) - 5.5) < Math.abs(f % 10 - 4.5) + Math.abs((f / 10 | 0) - 5.5)) o.push('엔드게임에서는 킹도 중앙으로 나와야 해요.');
    return o.slice(0, 2).join(' ');
  }
  const cover0 = (L, q, s, t) => { const y = new Pos(L.fen()); y.t = t; y.ep = 0; y.b[s] = -t; return y.gen(true).some(z => from(z) === q && to(z) === s); };
  function phrase(p, m) { // 수 하나를 한국어 문장으로: "나이트를 f3으로 옮기면서 e5 폰을 공격하는 수예요."
    const f = from(m), a = Math.abs(p.b[f]), cap = capOf(p, m), t = p.t, back = t > 0 ? 9 : 2, P = [], tail = [];
    const hung = a > 1 && a < 6 && p.attacked(f, -t), weak = loose(p, t);
    P.push(flag(m) === 3 ? ['캐슬링하', 0] : cap ? [`${ro(KO[a])} ${p.name(to(m))} ${eul(KO[cap])} 잡`, 0] : promo(m) ? [`폰을 ${ro(KO[promo(m)])} 프로모션하`, 0] : [`${eul(KO[a])} ${ro(p.name(to(m)))} ${a === 1 ? '밀' : '옮기'}`, 0]);
    if (cap && promo(m)) P.push([`${ro(KO[promo(m)])} 프로모션하`, 0]);
    if (p.inCheck()) tail.push('체크에서 벗어나요.');
    const minor = !cap && (a === 2 || a === 3) && p.W === 8 && (f / 10 | 0) === back;
    p.make(m); const e = p.end(), now = loose(p, t).map(x => x);
    if (e === 'mate') P.push(['체크메이트하', 0]);
    else {
      if (p.inCheck()) P.push(['체크하', 0]);
      const h = flag(m) !== 3 ? targets(p, to(m)).map(x => nm(p, x)) : []; if (h.length) P.push([`${h.slice(0, 2).map((x, i, l) => i < l.length - 1 ? x + (bat(x) ? '과' : '와') : eul(x)).join(' ')} 공격하`, 0]);
      if (hung && !cap && !p.attacked(to(m), -t)) tail.push('공격받던 자리에서 피했어요.');
      const saved = weak.filter(x => !now.includes(x) && !x.endsWith(p.name(f))).map(x => x.split(' ').reverse().join(' ')); if (saved.length) tail.push(`위험하던 ${eul(saved[0])} 지켜요.`);
      if (P.length === 1 && !tail.length && !cap && !promo(m)) { p.undo(); const x = aim(p, m); p.make(m); if (x) tail.push(x); }
    }
    p.undo();
    const con = x => /잡$/.test(x) ? x + '으면서' : /밀$/.test(x) ? x + '면서' : x + '면서', fin = x => /밀$/.test(x) ? x.slice(0, -1) + '미는' : x + '는';
    return P.map((x, i) => i < P.length - 1 ? x[0] === '체크하' ? '체크하고' : con(x[0]) : fin(x[0])).join(' ') + ' 수예요.' + (tail.length ? ' ' + tail[0] : '');
  }
  /* 화면에 보이는 설명은 짧은 명사형으로 줄인다: "나이트를 f3으로 옮기면서 e5 폰을 공격하는 수예요." → "e5 폰 공격".
     계산한 문장 자체는 그대로 두고(질문 답변과 분류에 쓴다) 보여 줄 때만 바꾼다. 모르는 문장은 그대로 남긴다 */
  const J = '(?:을|를)', R0 = '(?:으로|로)', TS = [
    [new RegExp(`^(폰|나이트|비숍|룩|퀸|킹)${J} (\\S+?)${R0} (?:옮기|밀|미)$`), ''], [new RegExp(`^\\S+${R0} (\\S+) (\\S+?)${J} 잡$`), '$1 $2 잡기'], [new RegExp(`^(?:폰${J} )?(\\S+?)${R0} 프로모션하$`), '$1 프로모션'], [new RegExp(`^(.+?)${J} 공격하$`), '$1 공격'], [/^(체크메이트|체크|캐슬링)하$/, '$1'],
    [/^체크에서 벗어나요$/, '체크 피하기'], [/^공격받던 자리에서 피했어요$/, '공격받던 자리 피하기'], [new RegExp(`^(?:위험하던|공격받는) (.+?)${J} 지켜요$`), '$1 방어'], [/^킹이 안전해지고 .*$/, '킹 안전, 룩 전개'], [/^중앙을 차지해요$/, '중앙 차지'], [/^상대의 중앙 폰\((\S+)\)을 공격해요$/, '중앙 $1 폰 공격'],
    [new RegExp(`^다음에 (\\S+?)${R0} 폰을 밀 준비를 해요$`), '다음 $1 준비'], [/^(\S+) 비숍의 길을 열어요$/, '$1 비숍 길 열기'], [new RegExp(`^상대 (\\S+?)[이가] (\\S+?)${R0} 오지 못하게 막아요$`), '상대 $1의 $2 진입 차단'], [/^패스드 폰을 전진시켜요$/, '패스드 폰 전진'], [new RegExp(`^(.+?)${J} (킹|퀸)에 핀으로 묶어요$`), '$1 핀'], [/^기물을 전개해요$/, '기물 전개'], [/^룩을 (\S+) 파일에 둬요$/, '룩 $1 파일 배치'], [/^캐슬링도 준비해요$/, '캐슬링 준비'], [/^더 많은 칸을 .*$/, '더 넓은 활동 범위'], [/^엔드게임에서는 킹도 .*$/, '킹 중앙 배치'],
    [new RegExp(`^(상대가 )?(\\S+?)${R0} 바로 체크메이트할 수 있(?:었)?어요$`), (_, a, b) => `${a ? '상대 ' : ''}${b} 체크메이트`], [/^(상대가 )?(\S+)부터 (\d+)수 만에 체크메이트할 수 있(?:었)?어요$/, (_, a, b, c) => `${a ? '상대 ' : ''}${b}부터 ${c}수 체크메이트`],
    [new RegExp(`^내 (\\S+ \\S+?)[이가] (?:여전히 )?상대 (\\S+ \\S+?)${J} 잡을 수 있(?:었)?어요(\\(\\S+\\))?$`), (_, a, b, c) => `${ro(a)} ${b} 잡기${c || ''}`], [new RegExp(`^상대 (\\S+ \\S+?)[이가] (?:여전히 )?내 (\\S+ \\S+?)${J} 잡을 수 있(?:었)?어요(\\(\\S+\\))?$`), (_, a, b, c) => `상대 ${ro(a)} ${b} 잡기${c || ''}`],
    [/^체크이기도 해서 .*$/, '동시에 체크'], [new RegExp(`^되잡히지 않아서 (\\S+?)${J} 공짜로 .*$`), '되잡기 없는 $1 이득'], [/^되잡히지도 않아서 공짜로 얻어요$/, '되잡기 없는 이득'], [/^되잡을 수도 없어서 그냥 잃어요$/, '되잡기 불가'], [/^되잡아도 (.+?)의 교환이라 (?:내가|상대가) 손해예요$/, '$1 교환'], [/^되잡으면 이어지는 교환에서 (내가|상대가) (\d+)점을 손해 봐요$/, (_, a, b) => `교환 뒤 ${a === '상대가' ? '상대 ' : ''}−${b}점`], [/^이어지는 교환까지 보면 (내가|상대가) (\d+)점 손해예요$/, (_, a, b) => `교환 뒤 ${a === '상대가' ? '상대 ' : ''}−${b}점`], [/^되잡으면 더 손해예요$/, '되잡으면 추가 손해'], [/^이어지는 교환까지 계산하면 (\d+)점 이득이에요$/, '교환 뒤 +$1점'],
    [new RegExp(`^(상대가 )?먼저 (\\S+?)${R0} 체크하고, 그다음 (\\S+?)${R0} (?:내|상대) (\\S+ \\S+?)${J} 잡을 수 있(?:었)?어요$`), (_, a, b, c, d) => `${a ? '상대 ' : ''}${b} 체크, 이어서 ${ro(c)} ${d} 잡기`], [new RegExp(`^(상대가 )?먼저 (\\S+?)${J} 두고, 그다음 (\\S+?)${R0} (?:내|상대) (\\S+ \\S+?)${J} 잡을 수 있(?:었)?어요$`), (_, a, b, c, d) => `${a ? '상대 ' : ''}${b}, 이어서 ${ro(c)} ${d} 잡기`],
    [/^무승부가 돼요$/, '무승부'], [/^기회를 놓쳤어요$/, ''], [/^교환 자체는 손해가 아니지만, /, ''], [/^(\S+?)[이가] 더 좋았어요$/, '더 좋은 수 $1'], [/^같은 .+? 잡았지만, .+?보다 (\S+) 잡는 (\S+?)[이가] 더 좋았어요$/, '더 좋은 수 $2, $1 잡기'], [/^\S+ 잡으면 (.+?) 약점이 생겨요$/, (_, a) => a.replace('내 킹 앞을 지키던 폰이 빠지고', '킹 앞 폰 이탈,').replace('내 킹 앞을 지키던 폰이 빠져서', '킹 앞 폰 이탈').replace(/(\S)파일에 더블 폰이 생겨서/, '$1파일 더블 폰')],
    [/^상대의 (\S+?)예요!$/, '상대 $1'], [/^좋은 수가 있으니 찾아보세요$/, '기회 있음'], [/^(?:다만 )?조심하세요$/, '주의'], [/^당장 큰 위협은 없어요$/, ''], [/^상대가 놓쳤어요$/, '상대가 놓침'], [new RegExp(`^(\\S+?)${R0} 내 (\\S+?)${J} 잡을 수 있었는데 놓쳤어요$`), '놓친 수 $1'], [/^아직 위협이 남아 있으니 먼저 막으세요$/, '위협 남음'],
  ], one = x => { for (const [r, y] of TS) if (r.test(x)) return x.replace(r, y); return x; };
  function terse(t) {
    const O = []; let mv = ''; for (const s of (t || '').split(/(?<=[.!])\s+/)) {
      if (!s) continue; const z = s.replace(/\.$/, '').replace(/^교환 자체는 손해가 아니지만, /, '').replace(/^다음에 (?=내|상대|먼저|\S+부터|\S+로 바로)/, () => { O.push('다음 노림'); return ''; });
      if (/수예요$/.test(z)) for (const q of z.replace(/는 수예요$/, '').split(/(?:(?<=잡)으면서|면서|(?<=체크)하고) /)) { const w = /^체크$/.test(q) ? '체크' : one(q); if (w) O.push(w); else mv ||= q.replace(new RegExp(`^(\\S+?)${J} (\\S+?)${R0} .*$`), '$1 $2 이동'); }
      else { const w = one(z); if (w) O.push(w); }
    } const r = O.join(', ').replace(/(주의|다음 노림), /g, '$1: '); return r || mv;
  }
  const gives = (f, lk) => lk.cp < 9999 && lk.ln.length > 1 && (lk.cp > 9000 || !lk.ln[0].cap) ? tale(f, lk.ln.map(x => x.uci), lk.cp, { mine: true }) : '';
  function twin(p, u, v, bad) {
    const t = p.t, k = p.k[t > 0 ? 0 : 1], m = p.parse(u), n = p.parse(v), A = Math.abs(p.b[from(m)]), B = Math.abs(p.b[from(n)]), c = KO[capOf(p, m)], why = [], file = s => s % 10, pawn = x => { let z = 0; for (let s = 20 + x; s < 100; s += 10) if (p.b[s] === t) z++; return z; };
    if (A === 1) { if (p.W === 8 && Chess.phase(p) > 9 && Math.abs(file(from(m)) - file(k)) <= 1 && Math.abs((from(m) / 10 | 0) - (k / 10 | 0)) <= 2) why.push('내 킹 앞을 지키던 폰이 빠지고'); if (pawn(file(to(m)))) why.push(`${p.name(to(m))[0]}파일에 더블 폰이 생겨서`); }
    const s = `같은 ${eul(c)} 잡았지만, ${ro(KO[A])} 잡는 것보다 ${ro(KO[B])} 잡는 ${iga(p.san(n))} 더 좋았어요.`;
    return s + (why.length ? ` ${ro(KO[A])} 잡으면 ${why.join(' ').replace(/빠지고$/, '빠져서')} 약점이 생겨요.` : bad ? ' ' + bad : '');
  }
  const fo2 = (lk, u) => lk.ln[1]?.uci.slice(2, 4) === u.slice(2, 4); // 바로 되잡히는가
  // 조용한 수가 다음에 노리는 것: 상대가 쉬어 간다고 치고 내 가장 좋은 수를 본다
  async function plan(an, f, mine) { const h = await threat(an, f, 250); const x = h ? tale(h.f, h.ln.map(x => x.uci), h.cp, { mine }) : ''; return x ? '다음에 ' + x.replace(/ 체크이기도.*| 되잡.*| 이어지는.*/, '') : ''; }
  const plain = t => t.split(' ').length <= 4;
  // 둔 수의 평가와 이유. pre: 두기 전 분석, u: 둔 수
  async function rate(an, f, u, ms, mine = true) {
    const pre = await an(f, { n: 3, ms }); if (!pre?.length) return null;
    const lk = await look(an, f, u, ms), p = new Pos(f), me = p.t, top = pre[0], same = top.pv[0] === lk.uci || lk.cp >= 9000 && top.cp >= 9000;
    const best = Math.max(top.cp, lk.cp), g = grade(best, lk.cp, same), b = same ? null : await look(an, f, top.pv[0], ms), q = new Pos(f); q.make(q.parse(u));
    let why = ''; const af = q.fen(), rp = lk.ln.slice(1).map(x => x.uci);
    if (g.k >= 2) {
      const net = Math.min(outcome(lk.ln, me).gain, outcome(lk.ln.slice(0, 6), me).gain), took = capOf(p, p.parse(u)), bad = q.end() || took && lk.cp > -9000 && net > -1 ? '' : tale(af, rp, -lk.cp, { mine: !mine }), miss = b ? tale(f, b.ln.map(x => x.uci), b.cp, { mine, past: true }) : '', bare = b ? phrase(p, p.parse(b.uci)) : '';
      const swap = took && !bad && fo2(lk, u) ? `${V[took] >= V[Math.abs(p.b[from(p.parse(u))])] ? '교환 자체는 손해가 아니지만, ' : ''}` : '';
      const same2 = took && b && b.uci.slice(2, 4) === lk.uci.slice(2, 4) && lk.cp > -9000; // 같은 기물을 다른 기물로 잡은 경우: 놓친 게 아니라 고른 기물의 차이다
      why = q.end() && q.end() !== 'mate' ? '무승부가 돼요.' : same2 ? twin(p, u, b.uci, bad) : bad && !miss ? bad : miss && !bad ? '기회를 놓쳤어요. ' + miss : bad ? (b.cp > 9000 || b.o.gain > Math.max(1, -lk.o.gain) ? '기회를 놓쳤어요. ' + miss : bad) : `${swap}${iga(b.san)} 더 좋았어요.${bare.split(' ').length > 4 ? ' ' + bare : ''}`;
    }
    return { ...g, san: lk.san, uci: lk.uci, before: win(best), after: win(same ? best : lk.cp), cp: lk.cp, why, lk, best: b || lk, name: GR[g.k][0], pre };
  }
  /* 사람처럼 두기: 몇 수만 떠올리고, 떠올린 수의 위험도 가끔 놓친다.
     k 떠올리는 수, find 최선을 떠올릴 확률, see 상대의 응수를 알아챌 확률. A는 모든 합법수의 분석(좋은 순) */
  function human(f, last, A, { k, find, see }, rnd = Math.random) {
    const p = new Pos(f), t = p.t, cl = c => Math.max(-1500, Math.min(1500, c)) + (c > 9000 ? c - 9500 : 0), few = Chess.phase(p) <= 9, L = [];
    const far = m => Math.max(Math.abs(from(m) % 10 - to(m) % 10), Math.abs((from(m) / 10 | 0) - (to(m) / 10 | 0)));
    const back = m => ((to(m) / 10 | 0) - (from(m) / 10 | 0)) * t > 0; // 뒤로 물러나는 수는 눈에 잘 안 띈다
    const sign = p.sq('a8') < p.sq('a1') ? 1 : -1;
    for (const x of A) {
      const m = p.parse(x.pv[0]); if (!m) continue; const a = Math.abs(p.b[from(m)]), cap = capOf(p, m), re = last && cap && p.name(to(m)) === last.slice(2, 4), bk = back(m) === (sign > 0), hung = a > 1 && a < 6 && p.attacked(from(m), -t);
      p.make(m); const chk = p.inCheck(), mate = p.end() === 'mate'; let s = see;
      const r = x.pv[1] && p.parse(x.pv[1]); if (r) { const c = capOf(p, r); s += c && to(r) === to(m) ? .2 : c ? 0 : -.15; if (far(r) >= 4) s -= .15; if (Math.abs(p.b[from(r)]) === 1) s += .1; } p.undo();
      let w = re ? 6 : cap ? 3 : chk ? 2 : 1; if (hung) w += 2; if (flag(m) === 3) w = 4; else if (!cap && p.full <= 12 && (a === 2 || a === 3) && !bk) w += 1.5; else if (a === 6 && !few && !cap) w *= .3; else if (a === 1 && !cap && !few && 'ah'.includes(p.name(to(m))[0])) w *= .5; if (bk && !hung) w *= .6;
      let g = find; if (re || cap >= 2) g += .25; else if (!cap && !chk) g -= .08; if (bk) g -= .08; if (far(m) >= 4) g -= .08; if (mate) g += .1;
      L.push({ m, v: cl(x.cp), s, w, g });
    }
    if (!L.length) return null; const top = L[0].v, C = [], rest = L.slice(1);
    if (rnd() < L[0].g || !rest.length) C.push(L[0]);
    while (C.length < k && rest.length) { let z = rnd() * rest.reduce((q, x) => q + x.w, 0), i = 0; while (i < rest.length - 1 && (z -= rest[i].w) > 0) i++; C.push(...rest.splice(i, 1)); }
    let best = null; for (const c of C) { const loss = top - c.v, seen = loss < 80 || rnd() < c.s ? loss : 40 + rnd() * 60, v = -seen + (rnd() - .5) * 60; if (!best || v > best.v) best = { v, m: c.m }; }
    return p.uci(best.m);
  }
  const GR = [['최선의 수', '#0F5132', '!!'], ['좋은 수', '#2C7650', '!'], ['부정확한 수', '#5A645E', '?!'], ['실수', '#B3261E', '?'], ['블런더', '#8E1B14', '??']];
  const grade = (a, b, best) => { const d = win(a) - win(b); return { d, k: best || d < 2 ? 0 : d < 5 ? 1 : d < 10 ? 2 : d < 20 ? 3 : 4 }; };
  const sans = l => l.map(x => x.san), seq = l => sans(l.slice(0, 8)).join(' ');
  /* 설명 깊이. 1 입문(다음 한 수만), 2 초·중급(상대의 답까지), 3 자세히(짧은 수순까지) */
  const depth = r => r < 900 ? 1 : r < 1250 ? 2 : 3;
  const system = lv => `당신은 옆에서 같이 판을 보는 친절한 체스 친구예요. 한국어 "~요" 말투로 담백하게 답하세요.

답하는 방법:
- 첫 문장에 답부터 말하고, 바로 이유를 하나만 말하세요.
- ${['', '두세 문장으로 끝내세요. 바로 다음에 일어날 일만 말하고, 그보다 먼 미래는 말하지 마세요. 쉽게 "나이트가 퀸을 잡을 수 있어요"처럼 말하세요.', '두세 문장으로 끝내세요. 이 수와 상대의 다음 답까지만 말하고, 그보다 먼 수순은 늘어놓지 마세요.', '네다섯 문장까지 써도 돼요. 중요한 수순은 세 수까지만 말하세요.'][lv]}
- 두 수를 비교할 때는 "A가 더 좋아요. A는 이런 점이 좋고, B는 이런 점이 아쉬워요." 흐름으로 말하세요.
- 체스 용어는 체크메이트, 포크, 핀, 스큐어, 전개, 교환, 프로모션, 오픈 파일처럼 체스 커뮤니티에서 쓰는 말로 쓰고, 새로 만들어 내지 마세요.
- 승률 숫자, 긴 수순, 목록, 제목, 굵은 글씨는 쓰지 마세요.
- 아래 자료에 있는 사실만 쓰고, [결론]이 있으면 반드시 그대로 따르세요. 모르는 것은 모른다고 하세요.
- "자료"나 "분석에 따르면"이라는 말은 하지 마세요. 형세나 자료를 다시 요약하지 마세요.

말투 예시(내용은 따라 하지 마세요):
질문: Nf3이랑 Qh5 중에 뭐가 좋아?
답: Nf3이 더 좋아요. 나이트를 전개하면서 상대 폰도 공격하거든요. Qh5는 퀸이 일찍 나와서 상대에게 템포를 내주기 쉬워요.`;
  const slim = t => t.replace(/ ?(예상 수순|엔진이 본 이후 수순|수순): [^.\n]*\.?/g, '').replace(/ ?결과: [^.\n]*\.?/g, '').replace(/ ?이길 가능성 \d+%\.?/g, '').replace(/나 \d+%, /g, '').replace(/ +\n/g, '\n');
  // 수 하나를 짧은 사실로: 하는 일, 상대의 가장 좋은 답, 교환이면 무엇을 주고받는지, 다음에 노리는 것
  async function brief(an, f, u, mine = true, ms = 1200) {
    const p = new Pos(f), m = p.parse(u), lk = await look(an, f, u, ms), a = Math.abs(p.b[from(m)]), c = capOf(p, m), r = lk.ln[1], o = []; o.push(phrase(p, m)); p.make(m);
    if (r) { const n = p.parse(r.uci), back = r.uci.slice(2, 4) === lk.uci.slice(2, 4); if (c && back) o.push(`상대가 되잡으면 내 ${eul(KO[a])} 주고 상대 ${eul(KO[c])} 얻는 교환이에요.`); o.push(`상대의 좋은 답은 ${r.san}이에요: ${phrase(p, n)}`.replace(/(\S+)이에요:/, (_, s) => `${s}${bat(s) ? '이에요' : '예요'}:`)); const net = c && outcome(lk.ln.slice(0, 6), mine ? new Pos(f).t : 0).gain > -1, b = net ? '' : tale(p.fen(), lk.ln.slice(1).map(x => x.uci), -lk.cp, { mine: !mine }); if (b) o.push(b); }
    if (!c && !p.end() && !p.inCheck()) { const x = await plan(an, p.fen(), mine); if (x) o.push(x); }
    const san = lk.san, v = r && KO[Math.abs(new Pos(p.fen()).b[p.sq(r.uci.slice(0, 2))])], swap = c && r && r.uci.slice(2, 4) === lk.uci.slice(2, 4);
    const act = phrase(new Pos(f), new Pos(f).parse(u)), x = o.find(s => s.startsWith('다음에')) || '';
    const weak = swap ? `${un(san)} ${eul(KO[a])} 주고 ${eul(KO[c])} 얻지만, 되잡은 상대 ${iga(v)} ${p.name(to(p.parse(r.uci)))} 자리로 나와요.` : o.find(s => /^상대.*(잡을 수 있|체크메이트할)/.test(s)) ? `${un(san)} ${o.find(s => /^상대.*(잡을 수 있|체크메이트할)/.test(s))}` : r ? `${san}에는 상대가 ${ro(r.san)} 잘 받을 수 있어요.` : `${san}: ${act}`;
    return { lk, text: o.join(' '), good: (act + ' ' + x).trim(), weak };
  }
  return { win, label, placed, does, line, outcome, result, can, look, threat, loose, grade, GR, human, tale, threatPv, plan, plain, rate, phrase, terse, gives, seq, sans, who, eul, iga, un, ro, KO, depth, system, slim, brief };
})();
if (typeof module !== 'undefined') module.exports = Coach;
