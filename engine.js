// Oxblood: a small chess engine in plain JavaScript.
// Engine() returns the rules (move generation, notation) and the search.
// The page runs one copy for the rules and a second copy in a Web Worker to think.
// wake(text) adds the strong brain: a faster core in WebAssembly with a small neural network, trained on Oxblood's own games.
function Engine() {
  'use strict';
  // ---- Board: 0x88 layout, a8 = 0, h1 = 119. White pieces 1-6, black 9-14 (piece | 8).
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  const board = new Uint8Array(128), king = [0, 0];
  let side = 0, castle = 0, ep = -1, half = 0, full = 1, lo = 0, hi = 0;
  let mg = 0, eg = 0, phase = 0; // kept up to date from White's point of view

  const EP = 1, CASTLE = 2, DOUBLE = 4;
  const from = m => m & 127, to = m => m >> 7 & 127, promo = m => m >> 14 & 7, flag = m => m >> 17;
  const mk = (f, t, p, fl) => f | t << 7 | p << 14 | fl << 17;
  const KN = [-33, -31, -18, -14, 14, 18, 31, 33];
  const KG = [-17, -16, -15, -1, 1, 15, 16, 17];
  const DIAG = [-17, -15, 15, 17], ORTH = [-16, -1, 1, 16];
  const RAYS = [, , , DIAG, ORTH, KG];

  // ---- Piece-square tables: PeSTO's middlegame and endgame values, blended by material left.
  const PST_MG = [,
    [0,0,0,0,0,0,0,0,98,134,61,95,68,126,34,-11,-6,7,26,31,65,56,25,-20,-14,13,6,21,23,12,17,-23,-27,-2,-5,12,17,6,10,-25,-26,-4,-4,-10,3,3,33,-12,-35,-1,-20,-23,-15,24,38,-22,0,0,0,0,0,0,0,0],
    [-167,-89,-34,-49,61,-97,-15,-107,-73,-41,72,36,23,62,7,-17,-47,60,37,65,84,129,73,44,-9,17,19,53,37,69,18,22,-13,4,16,13,28,19,21,-8,-23,-9,12,10,19,17,25,-16,-29,-53,-12,-3,-1,18,-14,-19,-105,-21,-58,-33,-17,-28,-19,-23],
    [-29,4,-82,-37,-25,-42,7,-8,-26,16,-18,-13,30,59,18,-47,-16,37,43,40,35,50,37,-2,-4,5,19,50,37,37,7,-2,-6,13,13,26,34,12,10,4,0,15,15,15,14,27,18,10,4,15,16,0,7,21,33,1,-33,-3,-14,-21,-13,-12,-39,-21],
    [32,42,32,51,63,9,31,43,27,32,58,62,80,67,26,44,-5,19,26,36,17,45,61,16,-24,-11,7,26,24,35,-8,-20,-36,-26,-12,-1,9,-7,6,-23,-45,-25,-16,-17,3,0,-5,-33,-44,-16,-20,-9,-1,11,-6,-71,-19,-13,1,17,16,7,-37,-26],
    [-28,0,29,12,59,44,43,45,-24,-39,-5,1,-16,57,28,54,-13,-17,7,8,29,56,47,57,-27,-27,-16,-16,-1,17,-2,1,-9,-26,-9,-10,-2,-4,3,-3,-14,2,-11,-2,-5,2,14,5,-35,-8,11,2,8,15,-3,1,-1,-18,-9,10,-15,-25,-31,-50],
    [-65,23,16,-15,-56,-34,2,13,29,-1,-20,-7,-8,-4,-38,-29,-9,24,2,-16,-20,6,22,-22,-17,-20,-12,-27,-30,-25,-14,-36,-49,-1,-27,-39,-46,-44,-33,-51,-14,-14,-22,-46,-44,-30,-15,-27,1,7,-8,-64,-43,-16,9,8,-15,36,12,-54,8,-28,24,14]];
  const PST_EG = [,
    [0,0,0,0,0,0,0,0,178,173,158,134,147,132,165,187,94,100,85,67,56,53,82,84,32,24,13,5,-2,4,17,17,13,9,-3,-7,-7,-8,3,-1,4,7,-6,1,0,-5,-1,-8,13,8,8,10,13,0,2,-7,0,0,0,0,0,0,0,0],
    [-58,-38,-13,-28,-31,-27,-63,-99,-25,-8,-25,-2,-9,-25,-24,-52,-24,-20,10,9,-1,-9,-19,-41,-17,3,22,22,22,11,8,-18,-18,-6,16,25,16,17,4,-18,-23,-3,-1,15,10,-3,-20,-22,-42,-20,-10,-5,-2,-20,-23,-44,-29,-51,-23,-15,-22,-18,-50,-64],
    [-14,-21,-11,-8,-7,-9,-17,-24,-8,-4,7,-12,-3,-13,-4,-14,2,-8,0,-1,-2,6,0,4,-3,9,12,9,14,10,3,2,-6,3,13,19,7,10,-3,-9,-12,-3,8,10,13,3,-7,-15,-14,-18,-7,-1,4,-9,-15,-27,-23,-9,-23,-5,-9,-16,-5,-17],
    [13,10,18,15,12,12,8,5,11,13,13,11,-3,3,8,3,7,7,7,5,4,-3,-5,-3,4,3,13,1,2,1,-1,2,3,5,8,4,-5,-6,-8,-11,-4,0,-5,-1,-7,-12,-8,-16,-6,-6,0,2,-9,-9,-11,-3,-9,2,3,-1,-5,-13,4,-20],
    [-9,22,22,27,27,19,10,20,-17,20,32,41,58,25,30,0,-20,6,9,49,47,35,19,9,3,22,24,45,57,40,57,36,-18,28,19,47,31,34,39,23,-16,-27,15,6,9,17,10,5,-22,-23,-30,-16,-16,-23,-36,-32,-33,-28,-22,-43,-5,-32,-20,-41],
    [-74,-35,-18,-18,-11,15,4,-17,-12,17,14,17,17,38,23,11,10,17,23,15,20,45,44,13,-8,22,24,27,26,33,26,3,-18,-4,21,24,27,23,9,-11,-19,-3,11,21,23,16,7,-9,-27,-11,4,13,14,4,-5,-17,-53,-34,-21,-11,-28,-14,-24,-43]];
  const VMG = [0, 82, 337, 365, 477, 1025, 0], VEG = [0, 94, 281, 297, 512, 936, 0];
  const PHASE = [0, 0, 1, 1, 2, 4, 0, 0, 0, 0, 1, 1, 2, 4, 0, 0];
  const VAL = [0, 100, 320, 330, 500, 950, 20000, 0, 0, 100, 320, 330, 500, 950, 20000, 0];
  const MG = new Int32Array(2048), EG = new Int32Array(2048);
  const ZL = new Int32Array(2048), ZH = new Int32Array(2048);
  // Zobrist keys: a fixed random number for each piece on each square.
  let seed = 0x2f6e2b1;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
  for (let p = 1; p < 7; p++) for (let s = 0; s < 64; s++) {
    const w = (s >> 3) * 16 + (s & 7), b = w ^ 0x70;
    MG[p << 7 | w] = VMG[p] + PST_MG[p][s]; MG[(p | 8) << 7 | b] = -MG[p << 7 | w];
    EG[p << 7 | w] = VEG[p] + PST_EG[p][s]; EG[(p | 8) << 7 | b] = -EG[p << 7 | w];
  }
  for (let i = 0; i < 2048; i++) { ZL[i] = rnd(); ZH[i] = rnd(); }
  const zc = i => i, ze = f => 16 + f, zs = 32; // piece code 0 is free, so its slots hold these keys

  const CR = new Uint8Array(128).fill(15); // castling rights that survive a move touching the square
  CR[0x74] = 12; CR[0x77] = 14; CR[0x70] = 13; CR[0x04] = 3; CR[0x07] = 11; CR[0x00] = 7;

  function put(p, s) {
    board[s] = p; const i = p << 7 | s;
    mg += MG[i]; eg += EG[i]; phase += PHASE[p]; lo ^= ZL[i]; hi ^= ZH[i];
    if ((p & 7) === K) king[p >> 3] = s;
  }
  function take(s) {
    const p = board[s], i = p << 7 | s; board[s] = 0;
    mg -= MG[i]; eg -= EG[i]; phase -= PHASE[p]; lo ^= ZL[i]; hi ^= ZH[i];
    return p;
  }

  // ---- Making and unmaking moves
  const MAX = 4096, st = [];
  for (let i = 0; i < MAX; i++) st.push({ m: 0, cap: 0, castle: 0, ep: 0, half: 0, lo: 0, hi: 0, mg: 0, eg: 0, phase: 0 });
  let sp = 0;
  function save(m) {
    const u = st[sp++];
    u.m = m; u.cap = 0; u.castle = castle; u.ep = ep; u.half = half; u.lo = lo; u.hi = hi; u.mg = mg; u.eg = eg; u.phase = phase;
    return u;
  }
  const epOff = () => { if (ep >= 0) { lo ^= ZL[ze(ep & 7)]; hi ^= ZH[ze(ep & 7)]; ep = -1; } };
  const flip = () => { side ^= 1; lo ^= ZL[zs]; hi ^= ZH[zs]; };
  function make(m) { // returns false, with the move taken back, if it leaves the king in check
    const u = save(m), f = from(m), t = to(m), fl = flag(m), us = side, c = us << 3;
    epOff(); half++;
    const p = take(f);
    if (board[t]) { u.cap = take(t); half = 0; }
    if (fl === EP) u.cap = take(us ? t - 16 : t + 16);
    if ((p & 7) === P) half = 0;
    put(promo(m) ? promo(m) | c : p, t);
    if (fl === CASTLE) { if (t > f) { take(t + 1); put(R | c, t - 1); } else { take(t - 2); put(R | c, t + 1); } }
    if (fl === DOUBLE) {
      const foe = P | (c ^ 8); // only remember the square if a pawn could really capture there
      if (!(t + 1 & 0x88) && board[t + 1] === foe || !(t - 1 & 0x88) && board[t - 1] === foe) {
        ep = f + t >> 1; lo ^= ZL[ze(ep & 7)]; hi ^= ZH[ze(ep & 7)];
      }
    }
    const nc = castle & CR[f] & CR[t];
    if (nc !== castle) { lo ^= ZL[zc(castle)] ^ ZL[zc(nc)]; hi ^= ZH[zc(castle)] ^ ZH[zc(nc)]; castle = nc; }
    if (us) full++;
    flip();
    if (attacked(king[us], us ^ 1)) { unmake(); return false; }
    return true;
  }
  function unmake() {
    const u = st[--sp], m = u.m; side ^= 1;
    if (m) {
      const f = from(m), t = to(m), fl = flag(m), c = side << 3;
      if (side) full--;
      const p = promo(m) ? P | c : board[t];
      board[f] = p; board[t] = 0;
      if (fl === EP) board[side ? t - 16 : t + 16] = u.cap; else board[t] = u.cap;
      if ((p & 7) === K) king[side] = f;
      if (fl === CASTLE) { if (t > f) { board[t + 1] = R | c; board[t - 1] = 0; } else { board[t - 2] = R | c; board[t + 1] = 0; } }
    }
    castle = u.castle; ep = u.ep; half = u.half; lo = u.lo; hi = u.hi; mg = u.mg; eg = u.eg; phase = u.phase;
  }
  function makeNull() { save(0); epOff(); half++; flip(); }

  function attacked(s, by) {
    const c = by << 3, pd = by ? -16 : 16;
    let q = s + pd - 1; if (!(q & 0x88) && board[q] === (P | c)) return true;
    q = s + pd + 1; if (!(q & 0x88) && board[q] === (P | c)) return true;
    for (let i = 0; i < 8; i++) {
      q = s + KN[i]; if (!(q & 0x88) && board[q] === (N | c)) return true;
      const d = KG[i], slider = (i === 1 || i === 3 || i === 4 || i === 6 ? R : B) | c;
      q = s + d; if (q & 0x88) continue;
      if (board[q] === (K | c)) return true;
      while (!(q & 0x88)) {
        const x = board[q];
        if (x) { if (x === slider || x === (Q | c)) return true; break; }
        q += d;
      }
    }
    return false;
  }
  const inCheck = () => attacked(king[side], side ^ 1);

  // ---- Move generation (moves that leave the king in check are rejected later by make)
  function gen(list, capsOnly) {
    let n = 0; const c = side << 3, up = side ? 16 : -16, home = side ? 1 : 6, last = side ? 6 : 1;
    for (let s = 0; s < 120; s++) {
      if (s & 0x88) { s += 7; continue; }
      const x = board[s]; if (!x || (x & 8) !== c) continue;
      const p = x & 7;
      if (p === P) {
        const r = s >> 4;
        for (let d = -1; d < 2; d += 2) {
          const t = s + up + d; if (t & 0x88) continue;
          const y = board[t];
          if (y && (y & 8) !== c) {
            if (r === last) for (let q = Q; q >= N; q--) list[n++] = mk(s, t, q, 0); else list[n++] = mk(s, t, 0, 0);
          } else if (t === ep) list[n++] = mk(s, t, 0, EP);
        }
        const t = s + up;
        if (!board[t]) {
          if (r === last) { list[n++] = mk(s, t, Q, 0); if (!capsOnly) for (let q = R; q >= N; q--) list[n++] = mk(s, t, q, 0); }
          else if (!capsOnly) { list[n++] = mk(s, t, 0, 0); if (r === home && !board[t + up]) list[n++] = mk(s, t + up, 0, DOUBLE); }
        }
      } else if (p === N || p === K) {
        const ds = p === N ? KN : KG;
        for (let i = 0; i < 8; i++) {
          const t = s + ds[i]; if (t & 0x88) continue;
          const y = board[t];
          if (y ? (y & 8) !== c : !capsOnly) list[n++] = mk(s, t, 0, 0);
        }
        if (p === K && !capsOnly) {
          const kr = side ? 4 : 1, qr = side ? 8 : 2, e = side ^ 1;
          if (castle & kr && !board[s + 1] && !board[s + 2] && !attacked(s, e) && !attacked(s + 1, e)) list[n++] = mk(s, s + 2, 0, CASTLE);
          if (castle & qr && !board[s - 1] && !board[s - 2] && !board[s - 3] && !attacked(s, e) && !attacked(s - 1, e)) list[n++] = mk(s, s - 2, 0, CASTLE);
        }
      } else {
        const ds = RAYS[p];
        for (let i = 0; i < ds.length; i++) for (let t = s + ds[i]; !(t & 0x88); t += ds[i]) {
          const y = board[t];
          if (y) { if ((y & 8) !== c) list[n++] = mk(s, t, 0, 0); break; }
          if (!capsOnly) list[n++] = mk(s, t, 0, 0);
        }
      }
    }
    return n;
  }
  function legal() {
    const l = new Int32Array(256), n = gen(l, false), out = [];
    for (let i = 0; i < n; i++) if (make(l[i])) { unmake(); out.push(l[i]); }
    return out;
  }
  function perft(d) {
    const l = new Int32Array(256), n = gen(l, false); let c = 0;
    for (let i = 0; i < n; i++) if (make(l[i])) { c += d > 1 ? perft(d - 1) : 1; unmake(); }
    return c;
  }

  // ---- Evaluation, in hundredths of a pawn, for the side to move
  const front = [new Uint8Array(10), new Uint8Array(10)], cnt = [new Uint8Array(10), new Uint8Array(10)];
  const PASS_MG = [0, 0, 5, 8, 20, 40, 60, 0], PASS_EG = [0, 5, 10, 25, 50, 85, 130, 0];
  const MOBC = [0, 0, 4, 6, 6, 13], MOBM = [0, 0, 4, 4, 2, 1], MOBE = [0, 0, 4, 4, 4, 3], KATT = [0, 0, 7, 7, 10, 14];
  const dist = (a, b) => Math.max(Math.abs((a >> 4) - (b >> 4)), Math.abs((a & 7) - (b & 7)));
  function evaluate() {
    let m = mg, e = eg;
    // front[c][file+1]: how far forward c's rearmost pawn sits, so passed pawns are quick to spot
    front[0].fill(0); front[1].fill(7); cnt[0].fill(0); cnt[1].fill(0);
    let bw = 0, bb = 0, aw = 0, ab = 0;
    for (let s = 16; s < 112; s++) {
      if (s & 0x88) { s += 7; continue; }
      const x = board[s], r = s >> 4, f = (s & 7) + 1;
      if (x === P) { cnt[0][f]++; if (r > front[0][f]) front[0][f] = r; }
      else if (x === (P | 8)) { cnt[1][f]++; if (r < front[1][f]) front[1][f] = r; }
    }
    for (let s = 0; s < 120; s++) {
      if (s & 0x88) { s += 7; continue; }
      const x = board[s]; if (!x) continue;
      const p = x & 7, c = x >> 3, sg = c ? -1 : 1, r = s >> 4, f = (s & 7) + 1, o = c ^ 1;
      if (p === P) {
        const mine = cnt[c], a = front[o];
        if (mine[f] > 1) { m -= sg * 5; e -= sg * 12; }
        if (!mine[f - 1] && !mine[f + 1]) { m -= sg * 10; e -= sg * 12; }
        const passed = c ? a[f] <= r && a[f - 1] <= r && a[f + 1] <= r : a[f] >= r && a[f - 1] >= r && a[f + 1] >= r;
        if (passed) {
          const adv = c ? r : 7 - r, stop = s + (c ? 16 : -16);
          m += sg * PASS_MG[adv]; e += sg * (board[stop] ? PASS_EG[adv] >> 1 : PASS_EG[adv]);
          if (adv > 2) e += sg * adv * 2 * (dist(king[o], stop) - dist(king[c], stop));
        }
      } else if (p !== K) {
        let mob = 0, hit = 0; const ek = king[o];
        if (p === N) {
          for (let i = 0; i < 8; i++) { const t = s + KN[i]; if (t & 0x88) continue; const y = board[t]; if (!y || y >> 3 !== c) mob++; if (dist(t, ek) < 2) hit++; }
        } else {
          const ds = RAYS[p];
          for (let i = 0; i < ds.length; i++) for (let t = s + ds[i]; !(t & 0x88); t += ds[i]) {
            const y = board[t]; if (dist(t, ek) < 2) hit++;
            if (!y) mob++; else { if (y >> 3 !== c) mob++; break; }
          }
          if (p === B) { if (c) bb++; else bw++; }
          if (p === R && !cnt[c][f]) { m += sg * (cnt[o][f] ? 12 : 26); e += sg * 6; }
        }
        m += sg * (mob - MOBC[p]) * MOBM[p]; e += sg * (mob - MOBC[p]) * MOBE[p];
        if (hit) { if (c) ab += KATT[p] + 3 * hit; else aw += KATT[p] + 3 * hit; }
      } else { // pawn shelter
        let sh = 0; const row = s + (c ? 16 : -16);
        for (let d = -1; d < 2; d++) { const t = row + d; if (!(t & 0x88)) { if (board[t] === (P | c << 3)) sh += 10; else if (!cnt[c][f + d]) sh -= 12; } }
        m += sg * sh;
      }
    }
    if (bw > 1) { m += 25; e += 40; } if (bb > 1) { m -= 25; e -= 40; }
    m += (aw * aw - ab * ab) / 28 | 0; // several pieces aimed at a king count for more than their sum
    const ph = phase > 24 ? 24 : phase;
    let v = (m * ph + e * (24 - ph)) / 24 | 0;
    // Winning without pawns on the other side: push the lone king to the edge.
    if (ph < 10 && Math.abs(e) > 350) {
      const w = e > 0 ? 0 : 1, k = king[w ^ 1], edge = Math.max(3 - (k >> 4), (k >> 4) - 4) + Math.max(3 - (k & 7), (k & 7) - 4);
      v += (w ? -1 : 1) * (edge * 10 + (7 - dist(king[0], king[1])) * 8);
    }
    return (side ? -v : v) + 10;
  }

  function drawish() {
    if (half >= 100) return true;
    for (let i = sp - 4, e = sp - half; i >= 0 && i >= e; i -= 2) if (st[i].lo === lo && st[i].hi === hi) return true;
    return bare();
  }
  function bare() { // king against king, or king and one minor piece
    if (phase > 1) return false;
    for (let s = 0; s < 120; s++) if (!(s & 0x88) && (board[s] & 7) === P) return false;
    return true;
  }

  // ---- Search: alpha-beta with a transposition table
  const INF = 32000, MATE = 30000, BITS = 20, SIZE = 1 << BITS;
  let tKey, tHi, tMove, tInfo; // info = score << 16 | depth << 2 | bound
  const hist = new Int32Array(16 * 128), killers = new Int32Array(256);
  const lists = [], scores = []; for (let i = 0; i < 130; i++) { lists.push(new Int32Array(256)); scores.push(new Int32Array(256)); }
  const LMR = new Uint8Array(64 * 64);
  for (let d = 1; d < 64; d++) for (let i = 1; i < 64; i++) LMR[d * 64 + i] = 0.6 + Math.log(d) * Math.log(i) / 2.1;
  let nodes = 0, deadline = 0, ply = 0, rootMove = 0;
  const STOP = { stop: true };
  function table() { if (!tKey) { tKey = new Int32Array(SIZE); tHi = new Int32Array(SIZE); tMove = new Int32Array(SIZE); tInfo = new Int32Array(SIZE); } }

  // Best guesses first: table move, captures by victim value, killers, then moves that worked before.
  function order(l, sc, n, tt) {
    const k1 = killers[ply * 2], k2 = killers[ply * 2 + 1];
    for (let i = 0; i < n; i++) {
      const m = l[i], v = board[to(m)];
      sc[i] = m === tt ? 1 << 30 : v || flag(m) === EP ? (1 << 28) + (VAL[v] || 100) * 16 - (VAL[board[from(m)]] >> 3) + promo(m) * 1000
        : promo(m) === Q ? (1 << 28) + 9000 : m === k1 ? (1 << 27) + 1 : m === k2 ? 1 << 27 : hist[board[from(m)] << 7 | to(m)];
    }
  }
  function pick(l, sc, i, n) {
    let b = i; for (let j = i + 1; j < n; j++) if (sc[j] > sc[b]) b = j;
    if (b !== i) { const m = l[b], s = sc[b]; l[b] = l[i]; sc[b] = sc[i]; l[i] = m; sc[i] = s; }
    return l[i];
  }
  // Would this capture lose material once the cheapest pieces have recaptured?
  function pawnGuards(t, by) { const d = by ? -16 : 16, c = P | by << 3; return !(t + d - 1 & 0x88) && board[t + d - 1] === c || !(t + d + 1 & 0x88) && board[t + d + 1] === c; }
  function losing(m) {
    const a = VAL[board[from(m)]], v = VAL[board[to(m)]];
    return a > v + 50 && !promo(m) && (pawnGuards(to(m), side ^ 1) || (a > v + 200 && attacked(to(m), side ^ 1)));
  }
  const tick = () => { if ((++nodes & 2047) === 0 && performance.now() > deadline) throw STOP; };

  function quiesce(a, b) { // only captures, until the position is calm enough to judge
    tick();
    if (ply > 120) return evaluate();
    const chk = inCheck(); let best = -INF, stand = 0;
    if (!chk) { stand = best = evaluate(); if (best >= b) return best; if (best > a) a = best; }
    const l = lists[ply], sc = scores[ply], n = gen(l, !chk); let any = false;
    order(l, sc, n, 0);
    for (let i = 0; i < n; i++) {
      const m = pick(l, sc, i, n);
      if (!chk && !promo(m) && (stand + VAL[board[to(m)]] + 200 < a || losing(m))) continue;
      if (!make(m)) continue;
      any = true; ply++; const v = -quiesce(-b, -a); ply--; unmake();
      if (v > best) { best = v; if (v > a) { a = v; if (a >= b) break; } }
    }
    return chk && !any ? ply - MATE : best;
  }

  function search(d, a, b, nullOk) {
    if (ply && drawish()) return 0;
    const chk = inCheck(); if (chk) d++;
    if (d <= 0) return quiesce(a, b);
    tick();
    if (ply > 120) return evaluate();
    if (ply) { a = Math.max(a, ply - MATE); b = Math.min(b, MATE - ply - 1); if (a >= b) return a; }
    const pv = b - a > 1, ix = lo & SIZE - 1; let tt = 0;
    if (tKey[ix] === lo && tHi[ix] === hi) {
      tt = tMove[ix]; const f = tInfo[ix], bound = f & 3; let v = f >> 16;
      if (v > MATE - 500) v -= ply; else if (v < 500 - MATE) v += ply;
      if (ply && !pv && (f >> 2 & 127) >= d && (bound === 1 || bound === 2 && v >= b || bound === 3 && v <= a)) return v;
    }
    const ev = chk ? -INF : evaluate();
    if (!pv && !chk && Math.abs(b) < MATE - 500) {
      if (d < 7 && ev - 85 * d >= b) return ev; // already far ahead: assume it holds
      // Pass the turn: if we are still winning, the position is good enough to skip.
      if (nullOk && d > 2 && ev >= b && heavy()) {
        makeNull(); ply++; const v = -search(d - 3 - (d / 5 | 0), -b, 1 - b, false); ply--; unmake();
        if (v >= b) return v > MATE - 500 ? b : v;
      }
    }
    if (!tt && d > 5) d--;
    const l = lists[ply], sc = scores[ply], n = gen(l, false), a0 = a;
    order(l, sc, n, ply ? tt : rootMove || tt);
    let best = -INF, bm = 0, cnt = 0;
    for (let i = 0; i < n; i++) {
      const m = pick(l, sc, i, n), quiet = !board[to(m)] && !promo(m) && flag(m) !== EP, piece = board[from(m)];
      if (quiet && !pv && !chk && best > 500 - MATE) {
        if (d < 5 && cnt > 4 + d * d * 2) continue;
        if (d < 6 && ev + 110 * d + 60 < a) continue;
      }
      const h = quiet ? hist[piece << 7 | to(m)] : 0;
      if (!make(m)) continue;
      cnt++; ply++; let v;
      if (cnt === 1) v = -search(d - 1, -b, -a, true);
      else {
        // Later moves are probably worse: look shallower, and re-search only if one surprises us.
        let r = 0;
        if (d > 2 && cnt > 3 && quiet && !chk) { r = LMR[Math.min(d, 63) * 64 + Math.min(cnt, 63)] - (pv ? 1 : 0) - (h > 4000 ? 1 : 0); r = Math.max(0, Math.min(r, d - 2)); }
        v = -search(d - 1 - r, -a - 1, -a, true);
        if (v > a && r) v = -search(d - 1, -a - 1, -a, true);
        if (v > a && v < b) v = -search(d - 1, -b, -a, true);
      }
      ply--; unmake();
      if (v > best) {
        best = v; bm = m;
        if (v > a) {
          a = v; if (!ply) rootMove = m;
          if (a >= b) {
            if (quiet) {
              if (killers[ply * 2] !== m) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = m; }
              const hi = piece << 7 | to(m); hist[hi] += d * d * 4 - hist[hi] * d * d * 4 / 16384 | 0;
              for (let j = 0; j < i; j++) { const o = l[j]; if (!board[to(o)] && !promo(o)) { const q = board[from(o)] << 7 | to(o); hist[q] -= d * d * 2 + hist[q] * d * d * 2 / 16384 | 0; } }
            }
            break;
          }
        }
      }
    }
    if (!cnt) return chk ? ply - MATE : 0;
    let s = best; if (s > MATE - 500) s += ply; else if (s < 500 - MATE) s -= ply;
    tKey[ix] = lo; tHi[ix] = hi; tMove[ix] = bm; tInfo[ix] = s << 16 | Math.min(d, 127) << 2 | (best >= b ? 2 : a > a0 ? 1 : 3);
    return best;
  }
  function heavy() { // passing the turn is unsafe with only pawns left
    const c = side << 3;
    for (let s = 0; s < 120; s++) { if (s & 0x88) { s += 7; continue; } const x = board[s]; if (x && (x & 8) === c && (x & 7) > P && (x & 7) < K) return true; }
    return false;
  }
  function line(first, max) { // follow the table to recover the expected moves
    const out = []; let m = first, n = 0; const seen = new Set();
    while (m && n < max && legal().includes(m)) {
      out.push(san(m)); make(m); n++;
      if (seen.has(lo)) break; seen.add(lo);
      const ix = lo & SIZE - 1; m = tKey[ix] === lo && tHi[ix] === hi ? tMove[ix] : 0;
    }
    while (n--) unmake();
    return out;
  }

  // think({ms, depth, noise, book}, onInfo) -> {move, score, depth, nodes, ms, line}; score is from White's side.
  function think(o, onInfo) {
    table();
    const t0 = performance.now(), moves = legal(), base = sp;
    if (!moves.length) return null;
    const done = (move, score, depth, ln) => ({ move, score: side ? -score : score, depth, nodes, ms: performance.now() - t0, line: ln });
    nodes = 0; ply = 0; killers.fill(0); for (let i = 0; i < hist.length; i++) hist[i] >>= 3;
    if (o.book) {
      const b = (book().get(lo + ',' + hi) || []).filter(m => moves.includes(m));
      if (b.length) { const m = b[Math.random() * b.length | 0]; return { ...done(m, 0, 0, [san(m)]), book: true }; }
    }
    if (o.noise) { // easier levels: a shallow look at every move, then misjudge each a little
      deadline = Infinity; let best = -INF * 2, r;
      for (const m of moves) {
        make(m); ply = 1; const v = -search(o.depth - 1, -INF, INF, true); ply = 0; unmake();
        const w = v + (Math.random() + Math.random() - 1) * o.noise;
        if (w > best) { best = w; r = [m, v]; }
      }
      return done(r[0], r[1], o.depth, [san(r[0])]);
    }
    if (brain && !o.old && !(o.depth < 12)) { try { return deep(o, t0, onInfo); } catch { brain = null; } } // easier levels stay on the small engine
    deadline = t0 + (o.ms || 1000); rootMove = 0;
    let res = null, score = 0;
    try {
      for (let d = 1; d <= (o.depth || 60); d++) {
        let w = d > 4 ? 30 : INF, a = Math.max(-INF, score - w), b = Math.min(INF, score + w), v;
        for (;;) { // start with a narrow window round the last score, widen if it falls outside
          v = search(d, a, b, false);
          if (v <= a) { w *= 4; a = w > 600 ? -INF : v - w; } else if (v >= b) { w *= 4; b = w > 600 ? INF : v + w; } else break;
        }
        score = v; if (!rootMove) rootMove = tMove[lo & SIZE - 1];
        res = done(rootMove, score, d, line(rootMove, 6)); if (onInfo) onInfo(res);
        const el = performance.now() - t0;
        if (el > o.ms * 0.55 || Math.abs(score) > MATE - 200 && d > 2 * (MATE - Math.abs(score)) || moves.length === 1 && d > 5) break;
      }
    } catch (e) {
      if (e !== STOP) throw e;
      while (sp > base) unmake(); ply = 0;
      if (rootMove && res && rootMove !== res.move) res = { ...res, move: rootMove, line: line(rootMove, 6) };
    }
    if (!res) res = done(rootMove || moves[0], score, 1, []);
    res.nodes = nodes; res.ms = performance.now() - t0;
    return res;
  }

  // ---- The strong brain. It gets the start position and the moves, and answers in the same shape as think().
  let brain = null, rootFen = '', tell = null, crew = null, room = null; // room: the memory a team shares
  const bytes = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
  function wake(text) { // text: the WebAssembly code and the network, both in base64, with a space between
    try {
      const raw = text.trim().split(' ').slice(0, 2).map(bytes), x = new WebAssembly.Instance(new WebAssembly.Module(raw[0]), { env: { now: () => performance.now(), info: (d, s, n, l) => tell && tell(d, s, n, l) } }).exports;
      if (raw[1].length !== x.netsize()) return false;
      new Uint8Array(x.memory.buffer).set(raw[1], x.netptr()); x.setup(1); brain = x; return true;
    } catch { return false; }
  }
  // More cores: helpers search the same position beside us and share one memory. Only where the page is allowed to share memory (the website, once it is installed).
  function team(text, n) {
    try {
      const p = text.trim().split(' '); if (n < 2 || p.length < 6 || !self.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined' || typeof Worker === 'undefined') return 1;
      const a = bytes(p[2]), z = +p[3], b = bytes(p[4]), code = new Uint8Array(a.length + z + b.length); code.set(a); code.set(b, a.length + z);
      const mod = new WebAssembly.Module(code), pages = +p[5], mem = new WebAssembly.Memory({ initial: pages + n * 60, maximum: 4096, shared: true });
      const x = new WebAssembly.Instance(mod, { env: { memory: mem, now: () => performance.now(), info: (d, s, n, l) => tell && tell(d, s, n, l) } }).exports, net = bytes(p[1]); if (net.length !== x.netsize()) return 1;
      new Uint8Array(mem.buffer).set(net, x.netptr()); x.setup(1); const own = x.__tls_size.value, stack = 1 << 20, list = [];
      const src = 'let x,id;onmessage=({data:d})=>{if(d.mod){id=d.id;x=new WebAssembly.Instance(d.mod,{env:{memory:d.mem,now:()=>performance.now(),info(){}}}).exports;x.__stack_pointer.value=d.at+d.stack;x.__wasm_init_tls(d.at+d.stack);return}x.help(id,d.turn,d.split,d.fresh)}', url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      for (let i = 1; i < n; i++) { const at = (x.__heap_base.value + 63 & ~63) + (i - 1) * (stack + own + 127 & ~63); if (at + stack + own > mem.buffer.byteLength) break; const w = new Worker(url); w.postMessage({ mod, mem, id: i, at, stack }); list.push(w); }
      brain = x; crew = list; room = mem; return 1 + list.length;
    } catch { return 1; }
  }
  function deep(o, t0, onInfo) {
    const x = brain, mv = []; for (let i = 0; i < sp; i++) mv.push(uci(st[i].m));
    const text = rootFen + '\0' + mv.join(' ') + '\0', at = x.buffer(), mem = new Uint8Array((room || x.memory).buffer); if (text.length > 60000) throw 0;
    for (let i = 0; i < text.length; i++) mem[at + i] = text.charCodeAt(i);
    if (!x.position(rootFen.length + 1)) throw 0;
    const word = m => { const f = m & 63, t = m >> 6 & 63, k = m >> 12; return 'abcdefgh'[f & 7] + (1 + (f >> 3)) + 'abcdefgh'[t & 7] + (1 + (t >> 3)) + (k & 8 ? 'nbrq'[k & 3] : ''); };
    const fix = s => s > 30500 ? s - 31000 + MATE : s < -30500 ? s + 31000 - MATE : s;
    const pack = (d, s, n, l, first) => { const ln = []; let k = 0, move = 0; for (let i = 0; i < Math.min(l, 6); i++) { const m = parse(i || !first ? word(x.pvmove(i)) : word(first)); if (!m) break; if (!i) move = m; ln.push(san(m)); make(m); k++; if (first && word(first) !== word(x.pvmove(0))) break; } while (k--) unmake(); const v = fix(s); return { move, score: (side ? -v : v) || 0, depth: d, nodes: n, ms: performance.now() - t0, line: ln }; };
    let last = null; tell = (d, s, n, l) => { last = [d, s, n, l]; if (onInfo) onInfo(pack(d, s, n, l)); };
    const all = crew && o.cores; if (all) { const turn = x.start(); for (const w of crew) w.postMessage({ turn, split: rootFen.length + 1, fresh: 0 }); }
    const m = x.go(o.ms || 0, o.ms ? 0 : o.depth || 0, o.nodes || 0); tell = null; if (all) x.halt(); if (!m || !last) throw 0;
    const r = pack(last[0], last[1], x.nodes(), last[3], m); if (!r.move) throw 0; return r;
  }

  // ---- Openings: a handful of main lines so games do not all start alike
  const LINES = `e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5 a4b3 d7d6 c2c3 e8g8
e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d3 d7d6 e1g1 e8g8
e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4 g8f6 d4c6 b7c6 e4e5 d8e7
e2e4 e7e5 g1f3 g8f6 f3e5 d7d6 e5f3 f6e4 d2d4 d6d5 f1d3
e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6 c1e3 e7e5 d4b3
e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3 e7e5 d4b5 d7d6
e2e4 c7c5 c2c3 g8f6 e4e5 f6d5 d2d4 c5d4 g1f3
e2e4 e7e6 d2d4 d7d5 b1c3 g8f6 c1g5 f8e7 e4e5 f6d7 g5e7 d8e7
e2e4 e7e6 d2d4 d7d5 e4e5 c7c5 c2c3 b8c6 g1f3 d8b6
e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5 e4g3 f5g6 h2h4 h7h6
e2e4 c7c6 d2d4 d7d5 e4e5 c8f5 g1f3 e7e6 f1e2
e2e4 d7d5 e4d5 d8d5 b1c3 d5a5 d2d4 g8f6 g1f3
d2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7 e2e3 e8g8 g1f3
d2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 d5c4 a2a4 c8f5
d2d4 d7d5 c1f4 g8f6 e2e3 c7c5 c2c3 b8c6 b1d2
d2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6 g1f3 e8g8 f1e2 e7e5
d2d4 g8f6 c2c4 e7e6 b1c3 f8b4 e2e3 e8g8 f1d3 d7d5
d2d4 g8f6 c2c4 e7e6 g1f3 b7b6 g2g3 c8b7 f1g2 f8e7
c2c4 e7e5 b1c3 g8f6 g1f3 b8c6 g2g3 d7d5 c4d5 f6d5
c2c4 c7c5 g1f3 g8f6 b1c3 b8c6
g1f3 d7d5 g2g3 g8f6 f1g2 e7e6 e1g1 f8e7 d2d4`;
  let bookMap;
  function book() {
    if (bookMap) return bookMap;
    bookMap = new Map(); const keep = fen(), past = sp ? st.slice(0, sp).map(u => ({ ...u })) : [];
    for (const ln of LINES.split('\n')) {
      load(START);
      for (const u of ln.split(' ')) {
        const m = parse(u); if (!m) break;
        const k = lo + ',' + hi, v = bookMap.get(k) || []; if (!v.includes(m)) v.push(m); bookMap.set(k, v); make(m);
      }
    }
    const root9 = rootFen; load(keep); past.forEach((u, i) => Object.assign(st[i], u)); sp = past.length; rootFen = root9;
    return bookMap;
  }

  // ---- Positions and notation
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', CH = '.PNBRQK..pnbrqk';
  const sq = s => 'abcdefgh'[s & 7] + (8 - (s >> 4)), un = t => (8 - t[1]) * 16 + t.charCodeAt(0) - 97;
  function load(f) {
    const [a, w, c = '-', e = '-', h = 0, n = 1] = f.trim().split(/\s+/), rows = a.split('/');
    const bad = t => { throw new Error(t); };
    if (rows.length !== 8 || !/^[wb]$/.test(w)) bad('That is not a complete FEN position.');
    const cells = [];
    rows.forEach((r, y) => { let x = 0; for (const ch of r) { if (ch >= '1' && ch <= '8') x += +ch; else { const p = CH.indexOf(ch); if (p < 1 || x > 7) bad('One of the FEN rows is wrong.'); cells.push([p, y * 16 + x++]); } } if (x !== 8) bad('Each FEN row needs 8 squares.'); });
    for (const k of [6, 14]) if (cells.filter(z => z[0] === k).length !== 1) bad('Each side needs exactly one king.');
    if (cells.some(([p, s]) => (p & 7) === P && (s < 16 || s > 111))) bad('Pawns cannot stand on the first or last row.');
    board.fill(0); mg = eg = phase = lo = hi = sp = 0; ep = -1; side = 0; castle = 0;
    for (const [p, s] of cells) put(p, s);
    const has = (ch, k, r, bit, kp, rp) => { if (c.includes(ch) && board[k] === kp && board[r] === rp) castle |= bit; };
    has('K', 0x74, 0x77, 1, 6, 4); has('Q', 0x74, 0x70, 2, 6, 4); has('k', 4, 7, 4, 14, 12); has('q', 4, 0, 8, 14, 12);
    lo ^= ZL[zc(castle)]; hi ^= ZH[zc(castle)];
    if (w === 'b') flip();
    if (/^[a-h][36]$/.test(e)) {
      const s = un(e), d = side ? -16 : 16;
      if (!board[s] && board[s + d] === (P | (side ^ 1) << 3) && [1, -1].some(x => !(s + d + x & 0x88) && board[s + d + x] === (P | side << 3))) { ep = s; lo ^= ZL[ze(s & 7)]; hi ^= ZH[ze(s & 7)]; }
    }
    half = +h || 0; full = +n || 1; rootFen = f.trim();
    if (attacked(king[side ^ 1], side)) bad('The side that just moved is still in check.');
  }
  function fen() {
    let s = '';
    for (let y = 0; y < 8; y++) { let g = 0; for (let x = 0; x < 8; x++) { const p = board[y * 16 + x]; if (p) { s += (g || '') + CH[p]; g = 0; } else g++; } s += (g || '') + (y < 7 ? '/' : ''); }
    return `${s} ${side ? 'b' : 'w'} ${[...'KQkq'].filter((_, i) => castle >> i & 1).join('') || '-'} ${ep < 0 ? '-' : sq(ep)} ${half} ${full}`;
  }
  const uci = m => sq(from(m)) + sq(to(m)) + (promo(m) ? '.pnbrqk'[promo(m)] : '');
  const parse = u => legal().find(m => uci(m) === u) || 0;
  function san(m) {
    const p = board[from(m)] & 7, all = legal(); let s;
    if (flag(m) === CASTLE) s = to(m) > from(m) ? 'O-O' : 'O-O-O';
    else {
      const x = board[to(m)] || flag(m) === EP ? 'x' : '', o = sq(from(m));
      if (p === P) s = (x ? o[0] + x : '') + sq(to(m)) + (promo(m) ? '=' + CH[promo(m)] : '');
      else {
        const tw = all.filter(n => n !== m && to(n) === to(m) && (board[from(n)] & 7) === p);
        const d = !tw.length ? '' : tw.every(n => (from(n) & 7) !== (from(m) & 7)) ? o[0] : tw.every(n => from(n) >> 4 !== from(m) >> 4) ? o[1] : o;
        s = CH[p] + d + x + sq(to(m));
      }
    }
    make(m); if (inCheck()) s += legal().length ? '+' : '#'; unmake();
    return s;
  }
  function result() { // null while the game goes on
    if (!legal().length) return inCheck() ? { win: side ^ 1, why: 'Checkmate' } : { win: -1, why: 'Stalemate' };
    if (half >= 100) return { win: -1, why: 'Fifty moves without a capture or pawn move' };
    if (bare()) return { win: -1, why: 'Not enough pieces left to mate' };
    let n = 1; for (let i = sp - 2, e = sp - half; i >= 0 && i >= e; i -= 2) if (st[i].lo === lo && st[i].hi === hi) n++;
    return n > 2 ? { win: -1, why: 'Same position three times' } : null;
  }
  // Set up a start position and play a list of moves such as "e2e4".
  function setup(f, moves) { load(f || START); for (const u of moves || []) { const m = parse(u); if (!m) throw new Error('Illegal move ' + u); make(m); } }
  load(START);
  return { START, MATE, load, fen, setup, legal, make, unmake, parse, uci, san, sq, un, from, to, promo, flag, inCheck, result, perft, think, wake, team, evaluate, board, king, key: () => [lo, hi, mg, eg, phase], get side() { return side; } };
}
if (typeof module !== 'undefined') module.exports = Engine;
