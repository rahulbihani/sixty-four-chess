/* Sixty-Four chess engine: rules, notation, draws and a small alpha-beta bot.
   Squares 0..63, 0 = a8, 63 = h1. White pieces upper case, black lower case, empty = null. */
(function (g) {
  'use strict';
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const FILES = 'abcdefgh';
  const N_OFF = [-17, -15, -10, -6, 6, 10, 15, 17];
  const K_OFF = [-9, -8, -7, -1, 1, 7, 8, 9];
  const DIAG = [-9, -7, 7, 9], ORTH = [-8, -1, 1, 8];
  // castle bits: 1 = white O-O, 2 = white O-O-O, 4 = black O-O, 8 = black O-O-O
  const CMASK = new Array(64).fill(15);
  CMASK[60] = 12; CMASK[63] = 14; CMASK[56] = 13; CMASK[4] = 3; CMASK[7] = 11; CMASK[0] = 7;

  const fileOf = (s) => s & 7, rankOf = (s) => s >> 3;
  const isW = (p) => p !== null && p === p.toUpperCase();
  const colorOf = (p) => (p === null ? null : isW(p) ? 'w' : 'b');
  const sqName = (s) => FILES[fileOf(s)] + (8 - rankOf(s));
  const sqIndex = (n) => (8 - +n[1]) * 8 + FILES.indexOf(n[0]);
  // step from s by offset d is on-board and did not wrap around a file edge
  const ok = (s, d) => { const t = s + d; if (t < 0 || t > 63) return false; return Math.abs(fileOf(t) - fileOf(s)) <= 2; };

  function load(fen) {
    const [pos, turn, cas, ep, half, full] = fen.trim().split(/\s+/);
    const b = new Array(64).fill(null), k = { w: -1, b: -1 };
    let s = 0;
    for (const ch of pos) {
      if (ch === '/') continue;
      if (/\d/.test(ch)) { s += +ch; continue; }
      b[s] = ch; if (ch === 'K') k.w = s; if (ch === 'k') k.b = s; s++;
    }
    let c = 0;
    if (cas && cas !== '-') { if (cas.includes('K')) c |= 1; if (cas.includes('Q')) c |= 2; if (cas.includes('k')) c |= 4; if (cas.includes('q')) c |= 8; }
    return { b, turn: turn || 'w', castle: c, ep: ep && ep !== '-' ? sqIndex(ep) : -1, half: +half || 0, full: +full || 1, k, undo: [] };
  }

  function fen(s) {
    let out = '';
    for (let r = 0; r < 8; r++) {
      let e = 0;
      for (let f = 0; f < 8; f++) { const p = s.b[r * 8 + f]; if (!p) e++; else { if (e) out += e; e = 0; out += p; } }
      if (e) out += e; if (r < 7) out += '/';
    }
    let c = (s.castle & 1 ? 'K' : '') + (s.castle & 2 ? 'Q' : '') + (s.castle & 4 ? 'k' : '') + (s.castle & 8 ? 'q' : '');
    return `${out} ${s.turn} ${c || '-'} ${s.ep >= 0 ? sqName(s.ep) : '-'} ${s.half} ${s.full}`;
  }

  function attacked(s, sq, by) {
    const b = s.b, w = by === 'w';
    // pawns: a white pawn attacks upward (towards index - 7 / - 9)
    const pd = w ? [7, 9] : [-7, -9], pp = w ? 'P' : 'p';
    for (const d of pd) if (ok(sq, d) && b[sq + d] === pp) return true;
    const n = w ? 'N' : 'n', k = w ? 'K' : 'k';
    for (const d of N_OFF) if (ok(sq, d) && b[sq + d] === n) return true;
    for (const d of K_OFF) if (ok(sq, d) && b[sq + d] === k) return true;
    const bq = w ? 'BQ' : 'bq', rq = w ? 'RQ' : 'rq';
    for (const d of DIAG) { let t = sq; while (ok(t, d)) { t += d; const p = b[t]; if (p) { if (bq.includes(p)) return true; break; } } }
    for (const d of ORTH) { let t = sq; while (ok(t, d)) { t += d; const p = b[t]; if (p) { if (rq.includes(p)) return true; break; } } }
    return false;
  }
  const inCheck = (s, side = s.turn) => attacked(s, s.k[side], side === 'w' ? 'b' : 'w');

  function pseudo(s, capsOnly) {
    const b = s.b, me = s.turn, them = me === 'w' ? 'b' : 'w', out = [];
    const add = (from, to, extra) => out.push(Object.assign({ from, to, p: b[from], cap: b[to] }, extra));
    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq]; if (!p || colorOf(p) !== me) continue;
      const t = p.toLowerCase();
      if (t === 'p') {
        const dir = me === 'w' ? -8 : 8, start = me === 'w' ? 6 : 1, last = me === 'w' ? 0 : 7;
        const push = (from, to, cap, flag) => {
          if (rankOf(to) === last) for (const pr of 'qrbn') out.push({ from, to, p, cap, promo: pr, flag });
          else out.push({ from, to, p, cap, flag });
        };
        const one = sq + dir;
        if (!capsOnly || rankOf(one) === last) {
          if (one >= 0 && one < 64 && !b[one]) {
            push(sq, one, null);
            if (!capsOnly && rankOf(sq) === start && !b[one + dir]) out.push({ from: sq, to: one + dir, p, cap: null, flag: 'dbl' });
          }
        }
        for (const d of [dir - 1, dir + 1]) {
          if (!ok(sq, d)) continue; const to = sq + d;
          if (b[to] && colorOf(b[to]) === them) push(sq, to, b[to]);
          else if (to === s.ep) out.push({ from: sq, to, p, cap: me === 'w' ? 'p' : 'P', flag: 'ep' });
        }
      } else if (t === 'n' || t === 'k') {
        for (const d of t === 'n' ? N_OFF : K_OFF) {
          if (!ok(sq, d)) continue; const to = sq + d, q = b[to];
          if (q && colorOf(q) === me) continue; if (capsOnly && !q) continue;
          add(sq, to);
        }
        if (t === 'k' && !capsOnly) {
          const ks = me === 'w' ? 1 : 4, qs = me === 'w' ? 2 : 8, home = me === 'w' ? 60 : 4;
          if (sq === home && s.castle & (ks | qs) && !attacked(s, home, them)) {
            if (s.castle & ks && !b[home + 1] && !b[home + 2] && b[home + 3] === (me === 'w' ? 'R' : 'r') && !attacked(s, home + 1, them) && !attacked(s, home + 2, them))
              out.push({ from: home, to: home + 2, p, cap: null, flag: 'k' });
            if (s.castle & qs && !b[home - 1] && !b[home - 2] && !b[home - 3] && b[home - 4] === (me === 'w' ? 'R' : 'r') && !attacked(s, home - 1, them) && !attacked(s, home - 2, them))
              out.push({ from: home, to: home - 2, p, cap: null, flag: 'q' });
          }
        }
      } else {
        const dirs = t === 'b' ? DIAG : t === 'r' ? ORTH : DIAG.concat(ORTH);
        for (const d of dirs) {
          let to = sq;
          while (ok(to, d)) {
            to += d; const q = b[to];
            if (q) { if (colorOf(q) === them) add(sq, to); break; }
            if (!capsOnly) add(sq, to);
          }
        }
      }
    }
    return out;
  }

  function make(s, m) {
    const b = s.b, me = s.turn;
    s.undo.push({ castle: s.castle, ep: s.ep, half: s.half, k: s.k[me] });
    b[m.from] = null;
    if (m.flag === 'ep') b[m.to + (me === 'w' ? 8 : -8)] = null;
    b[m.to] = m.promo ? (me === 'w' ? m.promo.toUpperCase() : m.promo) : m.p;
    if (m.flag === 'k') { b[m.from + 1] = b[m.from + 3]; b[m.from + 3] = null; }
    if (m.flag === 'q') { b[m.from - 1] = b[m.from - 4]; b[m.from - 4] = null; }
    if (m.p === 'K' || m.p === 'k') s.k[me] = m.to;
    s.castle &= CMASK[m.from] & CMASK[m.to];
    s.ep = m.flag === 'dbl' ? (m.from + m.to) >> 1 : -1;
    s.half = m.p.toLowerCase() === 'p' || m.cap ? 0 : s.half + 1;
    if (me === 'b') s.full++;
    s.turn = me === 'w' ? 'b' : 'w';
  }

  function unmake(s, m) {
    const u = s.undo.pop(), me = s.turn === 'w' ? 'b' : 'w', b = s.b;
    s.turn = me; if (me === 'b') s.full--;
    s.castle = u.castle; s.ep = u.ep; s.half = u.half; s.k[me] = u.k;
    b[m.from] = m.p;
    if (m.flag === 'ep') { b[m.to] = null; b[m.to + (me === 'w' ? 8 : -8)] = m.cap; }
    else b[m.to] = m.cap;
    if (m.flag === 'k') { b[m.from + 3] = b[m.from + 1]; b[m.from + 1] = null; }
    if (m.flag === 'q') { b[m.from - 4] = b[m.from - 1]; b[m.from - 1] = null; }
  }

  function moves(s, capsOnly) {
    const me = s.turn, out = [];
    for (const m of pseudo(s, capsOnly)) { make(s, m); if (!inCheck(s, me)) out.push(m); unmake(s, m); }
    return out;
  }

  function perft(s, d) {
    if (d === 0) return 1;
    const ms = moves(s); if (d === 1) return ms.length;
    let n = 0; for (const m of ms) { make(s, m); n += perft(s, d - 1); unmake(s, m); }
    return n;
  }

  function san(s, m, legal) {
    legal = legal || moves(s);
    let out;
    if (m.flag === 'k') out = 'O-O';
    else if (m.flag === 'q') out = 'O-O-O';
    else {
      const t = m.p.toUpperCase();
      if (t === 'P') out = (m.cap ? FILES[fileOf(m.from)] + 'x' : '') + sqName(m.to) + (m.promo ? '=' + m.promo.toUpperCase() : '');
      else {
        const rivals = legal.filter((o) => o.p === m.p && o.to === m.to && o.from !== m.from);
        let dis = '';
        if (rivals.length) {
          if (!rivals.some((o) => fileOf(o.from) === fileOf(m.from))) dis = FILES[fileOf(m.from)];
          else if (!rivals.some((o) => rankOf(o.from) === rankOf(m.from))) dis = String(8 - rankOf(m.from));
          else dis = sqName(m.from);
        }
        out = t + dis + (m.cap ? 'x' : '') + sqName(m.to);
      }
    }
    make(s, m);
    if (inCheck(s)) out += moves(s).length ? '+' : '#';
    unmake(s, m);
    return out;
  }

  // repetition key: placement + side + castling + en passant only when a legal ep capture exists
  function key(s) {
    let ep = '-';
    if (s.ep >= 0 && moves(s).some((m) => m.flag === 'ep')) ep = sqName(s.ep);
    return fen(s).split(' ').slice(0, 3).join(' ') + ' ' + ep;
  }

  function insufficient(s) {
    const minors = [];
    for (let sq = 0; sq < 64; sq++) {
      const p = s.b[sq]; if (!p) continue; const t = p.toLowerCase();
      if (t === 'k') continue;
      if (t === 'p' || t === 'r' || t === 'q') return false;
      minors.push({ t, c: (fileOf(sq) + rankOf(sq)) & 1 });
    }
    if (minors.length <= 1) return true;
    return minors.every((m) => m.t === 'b') && minors.every((m) => m.c === minors[0].c);
  }

  // status(s, keys): keys = array of repetition keys of all positions so far, current included
  function status(s, keys) {
    const ms = moves(s);
    if (!ms.length) return inCheck(s) ? { over: true, result: s.turn === 'w' ? '0-1' : '1-0', reason: 'checkmate' } : { over: true, result: '1/2-1/2', reason: 'stalemate' };
    if (insufficient(s)) return { over: true, result: '1/2-1/2', reason: 'insufficient material' };
    if (s.half >= 100) return { over: true, result: '1/2-1/2', reason: 'fifty-move rule' };
    if (keys) { const k = keys[keys.length - 1]; if (keys.filter((x) => x === k).length >= 3) return { over: true, result: '1/2-1/2', reason: 'threefold repetition' }; }
    return { over: false, check: inCheck(s) };
  }

  /* ---------- evaluation ---------- */
  const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  const PST = {
    p: [0,0,0,0,0,0,0,0,50,50,50,50,50,50,50,50,10,10,20,30,30,20,10,10,5,5,10,25,25,10,5,5,0,0,0,20,20,0,0,0,5,-5,-10,0,0,-10,-5,5,5,10,10,-20,-20,10,10,5,0,0,0,0,0,0,0,0],
    n: [-50,-40,-30,-30,-30,-30,-40,-50,-40,-20,0,0,0,0,-20,-40,-30,0,10,15,15,10,0,-30,-30,5,15,20,20,15,5,-30,-30,0,15,20,20,15,0,-30,-30,5,10,15,15,10,5,-30,-40,-20,0,5,5,0,-20,-40,-50,-40,-30,-30,-30,-30,-40,-50],
    b: [-20,-10,-10,-10,-10,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,10,10,5,0,-10,-10,5,5,10,10,5,5,-10,-10,0,10,10,10,10,0,-10,-10,10,10,10,10,10,10,-10,-10,5,0,0,0,0,5,-10,-20,-10,-10,-10,-10,-10,-10,-20],
    r: [0,0,0,0,0,0,0,0,5,10,10,10,10,10,10,5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,0,0,0,5,5,0,0,0],
    q: [-20,-10,-10,-5,-5,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,5,5,5,0,-10,-5,0,5,5,5,5,0,-5,0,0,5,5,5,5,0,-5,-10,5,5,5,5,5,0,-10,-10,0,5,0,0,0,0,-10,-20,-10,-10,-5,-5,-10,-10,-20],
    k: [-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-20,-30,-30,-40,-40,-30,-30,-20,-10,-20,-20,-20,-20,-20,-20,-10,20,20,0,0,0,0,20,20,20,30,10,0,0,10,30,20],
    e: [-50,-40,-30,-20,-20,-30,-40,-50,-30,-20,-10,0,0,-10,-20,-30,-30,-10,20,30,30,20,-10,-30,-30,-10,30,40,40,30,-10,-30,-30,-10,30,40,40,30,-10,-30,-30,-10,20,30,30,20,-10,-30,-30,-30,0,0,0,0,-30,-30,-50,-30,-30,-30,-30,-30,-30,-50],
  };
  // score from white's point of view, in centipawns
  function evalWhite(s) {
    let sc = 0, npm = 0;
    for (let sq = 0; sq < 64; sq++) { const p = s.b[sq]; if (p) { const t = p.toLowerCase(); if (t !== 'p' && t !== 'k') npm += VAL[t]; } }
    const end = npm <= 2600;
    for (let sq = 0; sq < 64; sq++) {
      const p = s.b[sq]; if (!p) continue;
      const t = p.toLowerCase(), w = p !== t, idx = w ? sq : sq ^ 56;
      const v = VAL[t] + (t === 'k' ? (end ? PST.e : PST.k)[idx] : PST[t][idx]);
      sc += w ? v : -v;
    }
    return sc;
  }
  const evalSide = (s) => (s.turn === 'w' ? 1 : -1) * evalWhite(s);

  /* ---------- search ---------- */
  const MATE = 100000;
  function think(fenStr, opts) {
    const s = load(fenStr), limit = opts.ms || 1000, maxD = opts.depth || 4, noise = opts.noise || 0;
    const t0 = Date.now(); let nodes = 0, stop = false;
    const order = (ms, pv) => {
      for (const m of ms) m.o = (m.cap ? 10 * VAL[m.cap.toLowerCase()] - VAL[m.p.toLowerCase()] + 1000 : 0) + (m.promo ? 800 : 0) + (pv && m.from === pv.from && m.to === pv.to && m.promo === pv.promo ? 1e6 : 0);
      return ms.sort((a, b) => b.o - a.o);
    };
    function qs(a, b, ply) {
      if ((++nodes & 2047) === 0 && Date.now() - t0 > limit) stop = true;
      if (stop) return 0;
      const chk = inCheck(s);
      if (!chk) { const sp = evalSide(s); if (sp >= b) return sp; if (sp > a) a = sp; }
      const ms = order(moves(s, !chk));
      if (chk && !ms.length) return -MATE + ply;
      if (ply > 40) return evalSide(s);
      for (const m of ms) {
        make(s, m); const v = -qs(-b, -a, ply + 1); unmake(s, m);
        if (stop) return 0;
        if (v >= b) return v; if (v > a) a = v;
      }
      return a;
    }
    function ab(d, a, b, ply) {
      if ((++nodes & 2047) === 0 && Date.now() - t0 > limit) stop = true;
      if (stop) return 0;
      if (d <= 0) return qs(a, b, ply);
      const ms = order(moves(s));
      if (!ms.length) return inCheck(s) ? -MATE + ply : 0;
      if (s.half >= 100) return 0;
      let best = -Infinity;
      for (const m of ms) {
        make(s, m); const v = -ab(d - 1, -b, -a, ply + 1); unmake(s, m);
        if (stop) return 0;
        if (v > best) best = v; if (v > a) a = v; if (a >= b) break;
      }
      return best;
    }
    const root = moves(s);
    if (!root.length) return null;
    let best = root[0], bestScore = 0, depthDone = 0, pv = null;
    for (let d = 1; d <= maxD; d++) {
      const ms = order(root.slice(), pv), scored = [];
      let a = -Infinity;
      for (const m of ms) {
        make(s, m);
        // with noise we need true scores for every root move, so search each with a full window
        const v = noise ? -ab(d - 1, -Infinity, Infinity, 1) : -ab(d - 1, -Infinity, -a, 1);
        unmake(s, m);
        if (stop) break;
        scored.push({ m, v }); if (v > a) a = v;
      }
      if (stop && depthDone > 0) break;
      if (!scored.length) break;
      scored.sort((x, y) => y.v - x.v);
      if (noise) {
        const ok2 = scored.filter((x) => x.v >= scored[0].v - noise);
        const pick = ok2[Math.floor(Math.random() * ok2.length)];
        best = pick.m; bestScore = pick.v;
      } else { best = scored[0].m; bestScore = scored[0].v; }
      pv = scored[0].m; depthDone = d;
      if (stop || Math.abs(bestScore) > MATE - 500) break;
    }
    return { from: best.from, to: best.to, promo: best.promo || null, score: bestScore, depth: depthDone, nodes, ms: Date.now() - t0 };
  }

  /* ---------- game review ---------- */
  // Chance of winning (0..100) for a side, from its centipawn score; mate scores map to 0 or 100.
  function winPct(cp) {
    if (cp > MATE - 1000) return 100;
    if (cp < -(MATE - 1000)) return 0;
    const c = Math.max(-1500, Math.min(1500, cp));
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
  }
  // ev[i]: white-POV score of position i (i = 0..n); best[i]: engine's best move (uci) there;
  // played[i]: the move actually played from position i; movers[i]: 'w' or 'b'.
  // Grades each move by how much it lowered the mover's chance of winning.
  function grade(ev, best, played, movers) {
    const blank = () => ({ acc: 0, n: 0, count: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 } });
    const side = { w: blank(), b: blank() }, out = [];
    for (let i = 0; i < played.length; i++) {
      if (ev[i] == null || ev[i + 1] == null) break;
      const m = movers[i], sg = m === 'w' ? 1 : -1;
      const drop = Math.max(0, winPct(sg * ev[i]) - winPct(sg * ev[i + 1]));
      const cls = best[i] && played[i] === best[i] ? 'best' : drop >= 20 ? 'blunder' : drop >= 10 ? 'mistake' : drop >= 5 ? 'inaccuracy' : 'good';
      const acc = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669));
      out.push({ cls, drop, acc });
      side[m].acc += acc; side[m].n++; side[m].count[cls]++;
    }
    for (const k of ['w', 'b']) side[k].acc = side[k].n ? side[k].acc / side[k].n : null;
    return { moves: out, side };
  }

  const API = { START, MATE, load, fen, moves, make, unmake, perft, san, key, status, inCheck, insufficient, think, evalWhite, sqName, sqIndex, colorOf, winPct, grade };

  // In a Web Worker: answer {fen, opts} messages with the bot's move.
  if (typeof document === 'undefined' && typeof importScripts === 'function') {
    g.onmessage = (e) => g.postMessage({ id: e.data.id, move: think(e.data.fen, e.data.opts) });
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else g.Chess = API;
})(typeof self !== 'undefined' ? self : this);
