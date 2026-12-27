/* 체스 규칙 + 엔진. 8x8 이하 임의 크기 판을 지원한다. 칸 번호: (행+2)*10+(열+1), 행 0이 맨 윗줄 */
const Chess = (() => {
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6, OFF = 99;
  const LET = '.PNBRQK';
  const DN = [-21, -19, -12, -8, 8, 12, 19, 21], DB = [-11, -9, 9, 11], DR = [-10, -1, 1, 10], DK = [...DB, ...DR];
  const DIRS = [null, null, DN, DB, DR, DK, DK];
  let seed = 20261223;
  const r32 = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
  const Z1 = new Int32Array(13 * 120).map(r32), Z2 = new Int32Array(13 * 120).map(r32);
  const ZC = new Int32Array(16).map(r32), ZT = [r32(), r32()];

  // 수 인코딩: from | to<<7 | promo<<14 | flag<<17 (1=두 칸, 2=앙파상, 3=캐슬링)
  const mk = (f, t, p = 0, fl = 0) => f | t << 7 | p << 14 | fl << 17;
  const from = m => m & 127, to = m => m >> 7 & 127, promo = m => m >> 14 & 7, flag = m => m >> 17;

  class Pos {
    constructor(fen) {
      const [bd, turn = 'w', ca = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/);
      const rows = bd.split('/');
      this.H = rows.length;
      this.b = new Int8Array(120).fill(OFF);
      this.k = [0, 0]; // [백 킹, 흑 킹]
      this.h1 = 0; this.h2 = 0;
      rows.forEach((row, r) => {
        let c = 0;
        for (const ch of row) {
          if (ch >= '1' && ch <= '8') { for (let i = 0; i < +ch; i++) this.b[(r + 2) * 10 + ++c] = 0; continue; }
          const t = LET.indexOf(ch.toUpperCase()), s = (r + 2) * 10 + ++c;
          this.b[s] = ch < 'a' ? t : -t;
          if (t === K) this.k[ch < 'a' ? 0 : 1] = s;
          this.x(this.b[s], s);
        }
        this.W = c;
      });
      this.t = turn === 'b' ? -1 : 1;
      this.c = (ca.includes('K') ? 1 : 0) | (ca.includes('Q') ? 2 : 0) | (ca.includes('k') ? 4 : 0) | (ca.includes('q') ? 8 : 0);
      this.ep = ep === '-' ? 0 : this.sq(ep);
      this.half = +half; this.full = +full;
      this.st = [];
    }
    x(p, s) { const i = (p + 6) * 120 + s; this.h1 ^= Z1[i]; this.h2 ^= Z2[i]; }
    sq(n) { return (this.H - +n[1] + 2) * 10 + n.charCodeAt(0) - 96; }
    name(s) { return String.fromCharCode(96 + s % 10) + (this.H + 2 - (s / 10 | 0)); }
    key() { return (this.h1 ^ ZC[this.c] ^ (this.t < 0 ? ZT[0] : 0) ^ this.ep * 40503) | 0; }
    key2() { return (this.h2 ^ ZC[15 - this.c] ^ (this.t < 0 ? ZT[1] : 0) ^ this.ep * 9973) | 0; }
    fen() {
      const rows = [];
      for (let r = 0; r < this.H; r++) {
        let s = '', e = 0;
        for (let c = 1; c <= this.W; c++) {
          const p = this.b[(r + 2) * 10 + c];
          if (!p) { e++; continue; }
          if (e) { s += e; e = 0; }
          s += p > 0 ? LET[p] : LET[-p].toLowerCase();
        }
        rows.push(s + (e || ''));
      }
      const ca = ['K', 'Q', 'k', 'q'].filter((_, i) => this.c >> i & 1).join('') || '-';
      return `${rows.join('/')} ${this.t > 0 ? 'w' : 'b'} ${ca} ${this.ep ? this.name(this.ep) : '-'} ${this.half} ${this.full}`;
    }
    attacked(s, by) {
      const b = this.b;
      if (b[s + 10 * by - 1] === by * P || b[s + 10 * by + 1] === by * P) { return true; }
      for (const d of DN) if (b[s + d] === by * N) return true;
      for (const d of DB) { let q = s + d; if (b[q] === by * K) return true; while (!b[q]) q += d; if (b[q] === by * B || b[q] === by * Q) return true; }
      for (const d of DR) { let q = s + d; if (b[q] === by * K) return true; while (!b[q]) q += d; if (b[q] === by * R || b[q] === by * Q) return true; }
      return false;
    }
    inCheck(t = this.t) { const k = this.k[t > 0 ? 0 : 1]; return k > 0 && this.attacked(k, -t); }
    gen(caps) {
      const out = [], b = this.b, t = this.t, last = t > 0 ? 2 : this.H + 1, start = t > 0 ? this.H : 3;
      const pawn = (f, q) => { if ((q / 10 | 0) === last) out.push(mk(f, q, Q), mk(f, q, N), mk(f, q, R), mk(f, q, B)); else out.push(mk(f, q)); };
      for (let r = 2; r < this.H + 2; r++) for (let c = 1; c <= this.W; c++) {
        const s = r * 10 + c, p = b[s] * t;
        if (p <= 0 || p === OFF) continue;
        if (p === P) {
          const f = s - 10 * t;
          for (const q of [f - 1, f + 1]) {
            if (b[q] !== OFF && b[q] * t < 0) pawn(s, q);
            else if (this.ep && q === this.ep) out.push(mk(s, q, 0, 2));
          }
          if (!b[f] && (!caps || (f / 10 | 0) === last)) {
            pawn(s, f);
            if (!caps && this.H === 8 && r === start && !b[f - 10 * t]) out.push(mk(s, f - 10 * t, 0, 1));
          }
          continue;
        }
        const slide = p === B || p === R || p === Q;
        for (const d of DIRS[p]) {
          let q = s + d;
          while (!b[q]) { if (!caps) out.push(mk(s, q)); if (!slide) break; q += d; }
          if (b[q] && b[q] !== OFF && b[q] * t < 0) out.push(mk(s, q));
        }
        if (p === K && !caps && this.c) {
          const sh = t > 0 ? 0 : 2;
          if (this.c >> sh & 3 && !this.attacked(s, -t)) {
            if (this.c >> sh & 1 && !b[s + 1] && !b[s + 2] && !this.attacked(s + 1, -t)) out.push(mk(s, s + 2, 0, 3));
            if (this.c >> sh & 2 && !b[s - 1] && !b[s - 2] && !b[s - 3] && !this.attacked(s - 1, -t)) out.push(mk(s, s - 2, 0, 3));
          }
        }
      }
      return out;
    }
    make(m) { // 불법(자기 킹이 공격받음)이면 되돌리고 false
      const b = this.b, f = from(m), q = to(m), fl = flag(m), t = this.t, p = b[f];
      let cs = q; if (fl === 2) cs = q + 10 * t;
      const cap = b[cs];
      this.st.push(m, cap, this.c, this.ep, this.half, this.h1, this.h2);
      if (cap) { this.x(cap, cs); b[cs] = 0; }
      this.x(p, f); b[f] = 0;
      const np = promo(m) ? promo(m) * t : p;
      b[q] = np; this.x(np, q);
      if (p === K * t) this.k[t > 0 ? 0 : 1] = q;
      if (fl === 3) { const [a, z] = q > f ? [q + 1, q - 1] : [q - 2, q + 1]; b[a] = 0; b[z] = R * t; this.x(R * t, a); this.x(R * t, z); }
      if (this.c) for (const s of [f, q]) {
        if (s === 95) this.c &= ~3; else if (s === 25) this.c &= ~12;
        else if (s === 98) this.c &= ~1; else if (s === 91) this.c &= ~2;
        else if (s === 28) this.c &= ~4; else if (s === 21) this.c &= ~8;
      }
      this.ep = 0;
      if (fl === 1 && (b[q - 1] === -t * P || b[q + 1] === -t * P)) this.ep = f - 10 * t;
      this.half = cap || p === P * t ? 0 : this.half + 1;
      if (t < 0) this.full++;
      this.t = -t;
      if (this.inCheck(t)) { this.undo(); return false; }
      return true;
    }
    undo() {
      const s = this.st, b = this.b;
      this.h2 = s.pop(); this.h1 = s.pop(); this.half = s.pop(); this.ep = s.pop(); this.c = s.pop();
      const cap = s.pop(), m = s.pop(), t = this.t = -this.t, f = from(m), q = to(m), fl = flag(m);
      if (t < 0) this.full--;
      const p = promo(m) ? P * t : b[q];
      b[q] = 0; b[f] = p;
      if (cap) b[fl === 2 ? q + 10 * t : q] = cap;
      if (p === K * t) this.k[t > 0 ? 0 : 1] = f;
      if (fl === 3) { const [a, z] = q > f ? [q + 1, q - 1] : [q - 2, q + 1]; b[z] = 0; b[a] = R * t; }
    }
    legal() { return this.gen().filter(m => this.make(m) && (this.undo(), true)); }
    clone() { return new Pos(this.fen()); }
    lone() { // 기물 부족 무승부
      let n = 0;
      for (const p of this.b) if (p && p !== OFF) { const a = Math.abs(p); if (a === P || a === R || a === Q) return false; if (a !== K) n++; }
      return n <= 1;
    }
    end() { // null | mate | stalemate | material | fifty
      if (!this.legal().length) return this.inCheck() ? 'mate' : 'stalemate';
      if (this.lone()) return 'material';
      return this.half >= 100 ? 'fifty' : null;
    }
    san(m) {
      const p = Math.abs(this.b[from(m)]), q = to(m), cap = this.b[q] || flag(m) === 2;
      let s;
      if (flag(m) === 3) s = q > from(m) ? 'O-O' : 'O-O-O';
      else if (p === P) s = (cap ? this.name(from(m))[0] + 'x' : '') + this.name(q) + (promo(m) ? '=' + LET[promo(m)] : '');
      else {
        const o = this.legal().filter(x => x !== m && to(x) === q && this.b[from(x)] === this.b[from(m)]).map(x => this.name(from(x)));
        const me = this.name(from(m));
        const d = !o.length ? '' : !o.some(x => x[0] === me[0]) ? me[0] : !o.some(x => x[1] === me[1]) ? me[1] : me;
        s = LET[p] + d + (cap ? 'x' : '') + this.name(q);
      }
      this.make(m);
      if (this.inCheck()) s += this.legal().length ? '+' : '#';
      this.undo();
      return s;
    }
    uci(m) { return this.name(from(m)) + this.name(to(m)) + (promo(m) ? LET[promo(m)].toLowerCase() : ''); }
    parse(s) { // SAN 또는 UCI
      const c = x => x.replace(/[+#!?]/g, ''), L = this.legal(), u = /^[a-h][1-8][a-h][1-8]/.test(s) && L.find(m => this.uci(m) === s); if (u) return u;
      // 도착 칸과 기물이 맞는 수만 견줘 본다. 모든 수를 적어 보면 앱을 켤 때 오래 걸린다
      const t = c(s), q = t.replace(/=.$/, '').slice(-2), k = Math.max(1, LET.indexOf(t[0]));
      return L.find(m => (flag(m) === 3 ? t[0] === 'O' : this.name(to(m)) === q && Math.abs(this.b[from(m)]) === k) && c(this.san(m)) === t) || 0;
    }
  }

  /* ---------- 체크메이트 풀이 ---------- */
  function mates(p, n) { // 둘 차례가 n수 안에 체크메이트하는 첫 수 전부
    const out = [];
    for (const m of p.gen()) { if (!p.make(m)) continue; if (lost(p, n - 1)) out.push(m); p.undo(); }
    return out;
  }
  function canMate(p, n) {
    if (n < 1) return false;
    for (const m of p.gen()) { if (!p.make(m)) continue; const ok = (n > 1 || p.inCheck()) && lost(p, n - 1); p.undo(); if (ok) return true; }
    return false;
  }
  function lost(p, n) { // 둘 차례가 n수 안에 체크메이트당하는가 (n=0이면 이미 체크메이트)
    let any = false;
    if (n === 0 && !p.inCheck()) return false;
    for (const m of p.gen()) {
      if (!p.make(m)) continue;
      any = true;
      const ok = n > 0 && canMate(p, n);
      p.undo();
      if (!ok) return false;
    }
    return any || p.inCheck();
  }
  function resist(p, n) { // 가장 오래 버티는 응수
    let best = [], bl = -1;
    for (const m of p.legal()) {
      p.make(m); let l = 1; while (l <= n && !canMate(p, l)) l++; p.undo();
      if (l > bl) { bl = l; best = [m]; } else if (l === bl) best.push(m);
    }
    return best;
  }

  /* ---------- 평가 + 탐색 ---------- */
  const VM = [0, 100, 320, 335, 500, 950, 0];
  const T = s => s.trim().split(/\s+/).map(Number);
  const PST = [null,
    T(`0 0 0 0 0 0 0 0 50 50 50 50 50 50 50 50 10 10 20 30 30 20 10 10 5 5 10 25 25 10 5 5 0 0 0 22 22 0 0 0 5 -5 -10 0 0 -10 -5 5 5 10 10 -20 -20 10 10 5 0 0 0 0 0 0 0 0`),
    T(`-50 -40 -30 -30 -30 -30 -40 -50 -40 -20 0 0 0 0 -20 -40 -30 0 10 15 15 10 0 -30 -30 5 15 20 20 15 5 -30 -30 0 15 20 20 15 0 -30 -30 5 10 15 15 10 5 -30 -40 -20 0 5 5 0 -20 -40 -50 -40 -30 -30 -30 -30 -40 -50`),
    T(`-20 -10 -10 -10 -10 -10 -10 -20 -10 0 0 0 0 0 0 -10 -10 0 5 10 10 5 0 -10 -10 5 5 10 10 5 5 -10 -10 0 10 10 10 10 0 -10 -10 10 10 10 10 10 10 -10 -10 5 0 0 0 0 5 -10 -20 -10 -10 -10 -10 -10 -10 -20`),
    T(`0 0 0 0 0 0 0 0 5 10 10 10 10 10 10 5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 0 0 0 5 5 0 0 0`),
    T(`-20 -10 -10 -5 -5 -10 -10 -20 -10 0 0 0 0 0 0 -10 -10 0 5 5 5 5 0 -10 -5 0 5 5 5 5 0 -5 0 0 5 5 5 5 0 -5 -10 5 5 5 5 5 0 -10 -10 0 5 0 0 0 0 -10 -20 -10 -10 -5 -5 -10 -10 -20`),
    T(`-30 -40 -40 -50 -50 -40 -40 -30 -30 -40 -40 -50 -50 -40 -40 -30 -30 -40 -40 -50 -50 -40 -40 -30 -30 -40 -40 -50 -50 -40 -40 -30 -20 -30 -30 -40 -40 -30 -30 -20 -10 -20 -20 -20 -20 -20 -20 -10 20 20 0 0 0 0 20 20 20 30 10 0 0 10 30 20`)];
  const KE = T(`-50 -40 -30 -20 -20 -30 -40 -50 -30 -20 -10 0 0 -10 -20 -30 -30 -10 20 30 30 20 -10 -30 -30 -10 30 40 40 30 -10 -30 -30 -10 30 40 40 30 -10 -30 -30 -10 20 30 30 20 -10 -30 -30 -30 0 0 0 0 -30 -30 -50 -30 -30 -30 -30 -30 -30 -50`);
  const PASS = [0, 0, 120, 75, 45, 25, 12, 10, 0];
  const dist = (a, b) => Math.max(Math.abs((a / 10 | 0) - (b / 10 | 0)), Math.abs(a % 10 - b % 10));
  const wf = new Int8Array(12), bf = new Int8Array(12);

  /* 킹+폰 대 킹은 전부 미리 풀어 둔다: 이기는 포지션이면 1 (폰 쪽을 백으로 뒤집어 조회) */
  let KPK = null;
  function kpkBuild() {
    const T = new Uint8Array(2 * 64 * 64 * 64), id = (t, w, b, p) => ((t * 64 + w) * 64 + b) * 64 + p;
    const adj = (a, b) => Math.max(Math.abs((a >> 3) - (b >> 3)), Math.abs((a & 7) - (b & 7))) <= 1;
    const nb = [...Array(64).keys()].map(s => [...Array(64).keys()].filter(q => q !== s && adj(s, q)));
    const hit = (p, s) => (s >> 3) === (p >> 3) - 1 && Math.abs((s & 7) - (p & 7)) === 1;
    for (let ch = true; ch;) {
      ch = false;
      for (let p = 8; p < 56; p++) for (let w = 0; w < 64; w++) if (w !== p) for (let b = 0; b < 64; b++) {
        if (b === p || adj(w, b)) continue;
        const i = id(0, w, b, p), j = id(1, w, b, p);
        if (!T[i] && !hit(p, b)) {
          let ok = nb[w].some(q => q !== p && !adj(q, b) && T[id(1, q, b, p)]);
          const f = p - 8;
          if (!ok && f !== w && f !== b) {
            if (f < 8) ok = !adj(b, f) || adj(w, f);
            else ok = !!T[id(1, w, b, f)] || p >= 48 && f - 8 !== w && f - 8 !== b && !!T[id(1, w, b, f - 8)];
          }
          if (ok) { T[i] = 1; ch = true; }
        }
        if (!T[j]) {
          let any = false, ok = true;
          for (const q of nb[b]) { if (adj(q, w) || hit(p, q)) continue; any = true; if (q === p || !T[id(0, w, q, p)]) { ok = false; break; } }
          if (ok && (any || hit(p, b))) { T[j] = 1; ch = true; }
        }
      }
    }
    KPK = (t, w, b, p) => T[id(t, w, b, p)];
  }
  function kpk(p) { // 폰 쪽이 이기면 +1/-1(백/흑), 비기면 0
    if (!KPK) kpkBuild();
    let s = 0; for (let r = 3; r < 9; r++) for (let c = 1; c < 9; c++) if (Math.abs(p.b[r * 10 + c]) === P) s = r * 10 + c;
    const c = p.b[s], f = q => { const r = (q / 10 | 0) - 2; return (c > 0 ? r : 7 - r) * 8 + q % 10 - 1; };
    return KPK(p.t === c ? 0 : 1, f(p.k[c > 0 ? 0 : 1]), f(p.k[c > 0 ? 1 : 0]), f(s)) ? c : 0;
  }

  function phase(p) { let n = 0; for (const x of p.b) if (x && x !== OFF) n += [0, 0, 1, 1, 2, 4, 0][x < 0 ? -x : x]; return n; } // 시작 24
  function evaluate(p) { // 백 기준이 아니라 둘 차례 기준
    const b = p.b; let mg = 0, eg = 0, ph = 0, wm = 0, bm = 0, np = 0, wb = 0, bb = 0;
    wf.fill(0); bf.fill(0);
    for (let r = 2; r < 10; r++) for (let c = 1; c < 9; c++) {
      const s = r * 10 + c, x = b[s]; if (!x) continue;
      const i = (r - 2) * 8 + c - 1;
      if (x > 0) {
        if (x === P) { wf[c]++; np++; mg += PST[1][i]; eg += (8 - r) * 6; }
        else if (x === K) { mg += PST[6][i]; eg += KE[i]; }
        else { const v = PST[x][i]; mg += v; eg += v; wm += VM[x]; ph += x === Q ? 4 : x === R ? 2 : 1; if (x === B) wb++; }
        mg += VM[x]; eg += x === P ? 115 : VM[x];
      } else {
        const j = (9 - r) * 8 + c - 1, y = -x;
        if (y === P) { bf[c]++; np++; mg -= PST[1][j]; eg -= (r - 3) * 6; }
        else if (y === K) { mg -= PST[6][j]; eg -= KE[j]; }
        else { const v = PST[y][j]; mg -= v; eg -= v; bm += VM[y]; ph += y === Q ? 4 : y === R ? 2 : 1; if (y === B) bb++; }
        mg -= VM[y]; eg -= y === P ? 115 : VM[y];
      }
    }
    if (np === 1 && !wm && !bm && p.H === 8) { const w = kpk(p); return w ? (eg + w * 300) * p.t | 0 : 0; }
    if (wb > 1) { mg += 25; eg += 45; } if (bb > 1) { mg -= 25; eg -= 45; }
    if (np) for (let r = 3; r < 9; r++) for (let c = 1; c < 9; c++) {
      const s = r * 10 + c, x = b[s];
      if (x === P) {
        if (wf[c] > 1) { mg -= 8; eg -= 12; }
        if (!wf[c - 1] && !wf[c + 1]) { mg -= 10; eg -= 12; }
        let ok = true; for (let q = s - 10; q > 20 && ok; q -= 10) if (b[q] === -P || b[q - 1] === -P || b[q + 1] === -P) ok = false;
        if (ok) { mg += PASS[r] / 3; eg += PASS[r] + 5 * dist(p.k[1], s - 10) - 2 * dist(p.k[0], s - 10); }
      } else if (x === -P) {
        if (bf[c] > 1) { mg += 8; eg += 12; }
        if (!bf[c - 1] && !bf[c + 1]) { mg += 10; eg += 12; }
        let ok = true; for (let q = s + 10; q < 100 && ok; q += 10) if (b[q] === P || b[q - 1] === P || b[q + 1] === P) ok = false;
        if (ok) { mg -= PASS[11 - r] / 3; eg -= PASS[11 - r] + 5 * dist(p.k[0], s + 10) - 2 * dist(p.k[1], s + 10); }
      } else if (x === R && !wf[c]) mg += bf[c] ? 10 : 20;
      else if (x === -R && !bf[c]) mg -= wf[c] ? 10 : 20;
    }
    if (!np) { // 폰이 없으면 상대 킹을 구석으로 몰기
      const d = wm - bm;
      if (Math.abs(d) >= 400) {
        const s = d > 0 ? 1 : -1, k = p.k[d > 0 ? 1 : 0], r = k / 10 | 0, c = k % 10;
        const cd = Math.abs(2 * r - 11) + Math.abs(2 * c - 9);
        eg += s * (cd * 12 + (14 - 2 * dist(p.k[0], p.k[1])) * 8);
      } else { mg /= 4; eg /= 4; }
    }
    if (ph > 24) ph = 24;
    return ((mg * ph + eg * (24 - ph)) / 24 | 0) * p.t + 8;
  }

  const TS = 1 << 18, tk = new Int32Array(TS), tm = new Int32Array(TS), tv = new Int16Array(TS), td = new Int8Array(TS), tf = new Uint8Array(TS);
  const MATE = 30000; let stop, nodes, path, hist = new Int32Array(1 << 14), kill = [];
  const now = () => performance.now();
  function order(p, ms, hm, ply) {
    const b = p.b, sc = ms.map(m => {
      if (m === hm) return 1e9;
      const c = Math.abs(b[to(m)]);
      if (c) return 1e7 + VM[c] * 10 - VM[Math.abs(b[from(m)])];
      if (promo(m)) return promo(m) === Q ? 9e6 : -1;
      if (kill[ply] === m) return 8e6;
      return hist[m & 16383];
    });
    return ms.map((_, i) => i).sort((x, y) => sc[y] - sc[x]).map(i => ms[i]);
  }
  function qs(p, a, z, d) {
    if (++nodes % 1024 === 0 && now() > stop) throw 0;
    const e = evaluate(p);
    if (e >= z) return e; if (e > a) a = e;
    if (d > 8) return a;
    for (const m of order(p, p.gen(true), 0, 99)) {
      if (e + VM[Math.abs(p.b[to(m)])] + (promo(m) ? 900 : 0) + 150 < a) continue;
      if (!p.make(m)) continue;
      const v = -qs(p, -z, -a, d + 1); p.undo();
      if (v >= z) return v; if (v > a) a = v;
    }
    return a;
  }
  function ab(p, d, a, z, ply, nul) {
    const key = p.key(), k2 = p.key2();
    if (ply && (p.half >= 100 || path.lastIndexOf(k2) >= 0)) return 0;
    const chk = p.inCheck(); if (chk && ply < 40) d++;
    if (d <= 0) return qs(p, a, z, 0);
    if (++nodes % 1024 === 0 && now() > stop) throw 0;
    const i = key & TS - 1; let hm = 0;
    if (tk[i] === k2) {
      hm = tm[i]; 
      if (ply && td[i] >= d) { let v = tv[i]; if (v > 29000) v -= ply; else if (v < -29000) v += ply; if (tf[i] === 0 || tf[i] === 1 && v >= z || tf[i] === 2 && v <= a) return v; }
    }
    if (nul && !chk && d > 2 && z < 29000 && phase(p) > 6 && evaluate(p) >= z) {
      const ep = p.ep; p.ep = 0; p.t = -p.t;
      let v; try { v = -ab(p, d - 3, -z, -z + 1, ply + 1, false); } finally { p.t = -p.t; p.ep = ep; }
      if (v >= z) return z;
    }
    let best = -1e6, bm = 0, n = 0, a0 = a;
    path.push(k2);
    try {
      for (const m of order(p, p.gen(), hm, ply)) {
        const quiet = !p.b[to(m)] && !promo(m);
        if (!p.make(m)) continue;
        n++;
        let v;
        try {
          if (n === 1) v = -ab(p, d - 1, -z, -a, ply + 1, true);
          else {
            const red = n > 4 && d > 2 && quiet && !chk ? 1 + (n > 12) : 0;
            v = -ab(p, d - 1 - red, -a - 1, -a, ply + 1, true);
            if (v > a && (red || v < z)) v = -ab(p, d - 1, -z, -a, ply + 1, true);
          }
        } finally { p.undo(); }
        if (v > best) { best = v; bm = m; if (!ply) rootBest = m; }
        if (v > a) a = v;
        if (a >= z) { if (quiet) { kill[ply] = m; hist[m & 16383] += d * d; } break; }
      }
    } finally { path.pop(); }
    if (!n) return chk ? ply - MATE : 0;
    tk[i] = k2; tm[i] = bm; td[i] = d; tf[i] = best >= z ? 1 : best <= a0 ? 2 : 0;
    tv[i] = best > 29000 ? best + ply : best < -29000 ? best - ply : best;
    return best;
  }
  let rootBest = 0;
  // fens: 지금까지의 모든 포지션(반복 판정용), 마지막이 현재 포지션
  function think(fens, { ms = 600, depth = 30, noise = 0 } = {}) {
    const p = new Pos(fens[fens.length - 1]);
    path = fens.slice(0, -1).map(f => new Pos(f).key2());
    nodes = 0; hist.fill(0); kill = [];
    const L = p.legal(); if (!L.length) return null;
    if (noise) {
      stop = now() + 1500; let best = null;
      for (const m of L) {
        p.make(m); let v = 0;
        try { v = -ab(p, depth, -1e6, 1e6, 1, false); } catch (e) { if (e) throw e; break; }
        p.undo();
        v += (Math.random() + Math.random() - 1) * noise;
        if (!best || v > best.v) best = { m, v };
      }
      best = best || { m: L[0], v: 0 }; return { move: p.uci(best.m), score: Math.round(best.v), depth };
    }
    stop = now() + ms; let res = { move: p.uci(L[0]), score: 0, depth: 0 };
    for (let d = 1; d <= depth; d++) {
      try { const v = ab(p, d, -1e6, 1e6, 0, false); res = { move: p.uci(rootBest), score: v, depth: d, nodes }; if (Math.abs(v) > 29000 && MATE - Math.abs(v) <= d) break; }
      catch (e) { if (e) throw e; break; }
      if (now() > stop - ms * .5) break;
    }
    return res;
  }
  return { Pos, mates, canMate, lost, resist, think, evaluate, phase, kpk, from, to, promo, flag, LET };
})();
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope)
  onmessage = e => { const { id, fens, opt } = e.data; postMessage({ id, r: Chess.think(fens, opt) }); };
if (typeof module !== 'undefined') module.exports = Chess;
