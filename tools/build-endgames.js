// Builds endgames.json for the Endgames tab.
// 1. How often each kind of endgame comes up: every Masters game (World Championships, Candidates, World Cups,
//    2016-2026) is replayed, and a game counts for a kind when it passes through a position of that kind.
//    A position is an endgame when each side has at most one piece besides king and pawns; its kind is the pair
//    of pieces (rook vs rook = rook endgame, none = pawn endgame, rook vs none = rook vs pawns, ...).
// 2. The drills: classic positions, grouped under those kinds, most common kind first. Each is checked here
//    (legal, the right side to move, not already over); whether it is won or drawn is checked with Stockfish
//    in the page (tools/check-endgames.html).
// Goals: mate = checkmate the other king; promote = make a queen and keep it through the reply;
//        catch = take the other side's last pawn and keep your piece; draw = reach a draw, or last the given
//        number of moves without the other side winning (Stockfish scores you 8 pawns down or worse).
// Usage: node build-endgames.js engine.js masters.json candidates.json wc/*.json > endgames.json
const E = require(require('path').resolve(process.argv[2]));
const fs = require('fs');

const KIND = { '': 'Pawn endgames', rr: 'Rook endgames', qq: 'Queen endgames', bb: 'Bishop endgames', nn: 'Knight endgames', bn: 'Bishop vs knight',
  br: 'Rook vs minor piece', nr: 'Rook vs minor piece', r: 'Rook vs pawns', q: 'Queen vs pawns', b: 'Bishop vs pawns', n: 'Knight vs pawns' };
function kind(s) {
  const pc = { w: [], b: [] };
  for (const p of s.b) if (p && !/[kKpP]/.test(p)) pc[E.colorOf(p)].push(p.toLowerCase());
  if (pc.w.length > 1 || pc.b.length > 1) return null;
  return KIND[[pc.w[0] || '', pc.b[0] || ''].sort().join('')] || 'Other';
}
const games = [];
for (const file of process.argv.slice(3)) {
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const ev of Array.isArray(d) ? d : [d]) for (const g of ev.games) if (g.mv) games.push(g);
}
const count = new Map(); let reached = 0;
for (const g of games) {
  const s = E.load(E.START), seen = new Set();
  for (const san of g.mv.split(' ')) {
    const m = E.moves(s).find((x) => E.san(s, x).replace(/[+#]/g, '') === san.replace(/[+#?!]/g, '')); if (!m) break;
    E.make(s, m); const k = kind(s); if (k) seen.add(k);
  }
  if (seen.size) { reached++; for (const k of seen) count.set(k, (count.get(k) || 0) + 1); }
}

// side: the side you play; limit: your moves allowed (for draw, the moves to last)
const DRILLS = [
  { kind: 'Rook endgames', id: 'lucena', title: 'Lucena position', side: 'w', goal: 'promote', limit: 25,
    fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1',
    tip: 'Drive the black king one more file away with a check, then lift your rook to the 4th rank to "build a bridge" that blocks the checks.' },
  { kind: 'Rook endgames', id: 'philidor', title: 'Philidor position', side: 'b', goal: 'draw', limit: 25,
    fen: '4k3/R7/1r6/3KP3/8/8/8/8 b - - 0 1',
    tip: 'Keep your rook on the 6th rank so the white king cannot come forward. When the pawn moves to the 6th, swing the rook to the back and check from behind.' },
  { kind: 'Bishop endgames', id: 'opposite', title: 'Opposite-coloured bishops', side: 'b', goal: 'draw', limit: 25,
    fen: '8/8/3k3b/3P4/2BK4/8/8/8 w - - 0 1',
    tip: 'Your bishop and king blockade on the dark squares the white bishop can never touch. Keep the king in front of the pawn.' },
  { kind: 'Pawn endgames', id: 'kpk-win', title: 'King and pawn: win', side: 'w', goal: 'promote', limit: 30,
    fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1',
    tip: 'Walk the king in front of the pawn first: with your king two squares ahead of the pawn it always wins. Push the pawn only when your king leads the way.' },
  { kind: 'Pawn endgames', id: 'kpk-draw', title: 'King and pawn: hold the draw', side: 'b', goal: 'draw', limit: 25,
    fen: '8/8/4k3/8/3KP3/8/8/8 w - - 0 1',
    tip: 'Take the opposition: stand straight in front of the white king with one square between, and step back in front of the pawn when you must.' },
  { kind: 'Pawn endgames', id: 'breakthrough', title: 'Pawn breakthrough', side: 'w', goal: 'promote', limit: 15,
    fen: '7k/ppp5/8/PPP5/8/8/8/7K w - - 0 1',
    tip: 'Three pawns against three, kings far away: sacrifice the middle pawn first (b6!), then the next, and the last one goes through.' },
  { kind: 'Rook vs pawns', id: 'rook-pawn', title: 'Rook against a pawn', side: 'w', goal: 'catch', limit: 25,
    fen: '8/8/8/3K4/8/2kp4/8/7R w - - 0 1',
    tip: 'Get the rook behind the pawn and bring your king towards it; win the pawn before it can queen.' },
  { kind: 'Queen vs pawns', id: 'queen-pawn', title: 'Queen against a pawn on the 7th', side: 'w', goal: 'catch', limit: 30,
    fen: '7K/8/8/8/8/8/2kp4/6Q1 w - - 0 1',
    tip: 'Check and pin until the black king has to stand in front of its pawn, then use that tempo to bring your king one step closer. Repeat.' },
  { kind: 'Queen endgames', id: 'perpetual', title: 'Queen endgame: perpetual check', side: 'b', goal: 'draw', limit: 20,
    fen: '2Q5/6pk/P6p/3q4/8/7P/6P1/6K1 b - - 0 1',
    tip: 'You are a pawn down and the a-pawn will queen. Check the white king from d1, e1 and the diagonals and never let it hide: a perpetual check is a draw.' },
  { kind: 'Knight endgames', id: 'knight-outside', title: 'Knight endgame: outside passed pawn', side: 'w', goal: 'promote', limit: 40,
    fen: '8/8/8/3k4/8/3K4/1P2N3/6n1 w - - 0 1',
    tip: 'Push the b-pawn with your king beside it. A knight hates rook-side pawns: it needs several jumps to get across the board.' },
  { kind: 'Bishop vs knight', id: 'bishop-knight', title: 'Bishop beats knight: pawns on both wings', side: 'w', goal: 'promote', limit: 40,
    fen: '8/8/4k3/6p1/1P6/4K1P1/8/2B3n1 w - - 0 1',
    tip: 'The bishop covers both sides of the board at once; the knight cannot. Run the b-pawn and keep the bishop guarding your g-pawn.' },
  { kind: 'Rook vs minor piece', id: 'rook-bishop', title: 'Rook against bishop: hold the draw', side: 'b', goal: 'draw', limit: 30,
    fen: '6k1/R7/5K2/8/2b5/8/8/8 w - - 0 1',
    tip: 'Stay in the corner your bishop does not cover (h8 is dark, your bishop is light): there the checks can be blocked and mate never comes.' },
  { kind: 'Bishop vs pawns', id: 'wrong-bishop', title: 'Wrong bishop and rook pawn', side: 'b', goal: 'draw', limit: 25,
    fen: '8/1k6/8/P1K5/8/8/8/2B5 w - - 0 1',
    tip: 'The white bishop cannot cover a8. Get your king to the corner and stay there: it is a draw however White plays.' },
  { kind: 'Knight vs pawns', id: 'knight-pawn', title: 'Knight catches the pawn', side: 'b', goal: 'draw', limit: 20,
    fen: '8/8/8/1P5n/8/8/8/K6k w - - 0 1',
    tip: 'Count the knight jumps to the square in front of the pawn. The knight has to arrive in time to cover the queening square.' },
  { kind: 'Basic checkmates', id: 'mate-q', title: 'King and queen mate', side: 'w', goal: 'mate', limit: 20,
    fen: '8/8/8/3k4/8/8/8/Q3K3 w - - 0 1',
    tip: 'Use the queen a knight\'s move from the king to shrink its box, bring your king up, then mate on the edge. Watch for stalemate.' },
  { kind: 'Basic checkmates', id: 'mate-r', title: 'King and rook mate', side: 'w', goal: 'mate', limit: 35,
    fen: '8/8/8/3k4/8/8/8/R3K3 w - - 0 1',
    tip: 'The rook cuts the king off along a rank or file; your king takes the opposition and the rook checks from the side to push it back.' },
  { kind: 'Basic checkmates', id: 'mate-bb', title: 'Two bishops mate', side: 'w', goal: 'mate', limit: 40,
    fen: '8/8/8/3k4/8/8/8/2B1KB2 w - - 0 1',
    tip: 'Put the bishops side by side as a wall, bring your king up, and herd the black king to a corner.' },
  { kind: 'Basic checkmates', id: 'mate-bn', title: 'Bishop and knight mate', side: 'w', goal: 'mate', limit: 50,
    fen: '8/8/8/3k4/8/8/8/1N2KB2 w - - 0 1',
    tip: 'Hard: mate only works in a corner your bishop covers (a light corner here, a8 or h1). Push the king to the edge, then walk it along the edge to that corner.' },
];
for (const d of DRILLS) {
  const s = E.load(d.fen);
  if (E.fen(s).split(' ').slice(0, 2).join(' ') !== d.fen.split(' ').slice(0, 2).join(' ')) throw new Error('fen does not round-trip: ' + d.id);
  const other = s.turn === 'w' ? 'b' : 'w';
  if (E.inCheck(s, other)) throw new Error('side not to move is in check: ' + d.id);
  if (E.status(s).over) throw new Error('already over: ' + d.id);
  if (!count.has(d.kind) && d.kind !== 'Basic checkmates') throw new Error('kind not seen in games: ' + d.kind);
}
const kinds = [...new Set(DRILLS.map((d) => d.kind))].map((k) => ({ kind: k, games: count.get(k) || 0, share: count.has(k) ? Math.round(1000 * count.get(k) / reached) / 10 : null }));
kinds.sort((a, b) => (b.share ?? -1) - (a.share ?? -1));
const all = [...count].sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, n]);
process.stdout.write(JSON.stringify({ games: games.length, reached, from: 2016, to: 2026, all, kinds, drills: DRILLS }) + '\n');
for (const k of kinds) console.error(`${k.kind}: ${k.games} games (${k.share}%)`);
