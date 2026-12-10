// Builds the Tactics tab's puzzles from the Lichess puzzle database (CC0, database.lichess.org/#puzzles).
// The list of tactics follows chessfox.com/chess-tactics-list; the lessons are written here, in our own words.
// For each tactic it keeps up to TARGET puzzles carrying that Lichess theme, spread over five rating levels,
// preferring well-rated, much-played puzzles with few other tactic themes (cleaner examples), and never
// putting one puzzle in two lessons. Every kept puzzle is replayed with engine.js: all moves must be legal,
// and a mate puzzle must end in checkmate.
// Usage: zstd -dc lichess_db_puzzle.csv.zst | node build-tactics.js engine.js OUTDIR [TARGET]
// Writes OUTDIR/tactics.json (the lessons, counts per level) and OUTDIR/tx/<id>.json (the puzzles, by rating):
//   each puzzle is [id, rating, fen, "setup move then solution, in UCI", mate 0/1, [other lessons it shows]].
const E = require(require('path').resolve(process.argv[2]));
const fs = require('fs'), path = require('path'), readline = require('readline');
const OUT = process.argv[3], TARGET = +(process.argv[4] || 3000);

const TACTICS = [
  { id: 'fork', themes: ['fork'], name: 'Fork',
    what: 'One piece attacks two targets at the same time. Your opponent can only save one of them.',
    look: 'Knights, pawns and queens are the best forkers. Look for a square where one of them hits the king and a piece, or two loose pieces.' },
  { id: 'pin', themes: ['pin'], name: 'Pin',
    what: 'A piece cannot move because a more valuable piece (often the king) stands behind it on the same line.',
    look: 'Line up a bishop, rook or queen with an enemy piece and the king or queen behind it. Then attack the pinned piece again: it cannot run.' },
  { id: 'skewer', themes: ['skewer'], name: 'Skewer',
    what: 'A reversed pin: you attack a valuable piece, it has to move, and you take the piece behind it.',
    look: 'When the king or queen stands on a line with another piece behind, check or attack along that line.' },
  { id: 'discovered', themes: ['discoveredAttack'], name: 'Discovered attack',
    what: 'Moving one piece uncovers an attack by the piece behind it, so you make two threats with one move.',
    look: 'Find your bishop, rook or queen hidden behind one of your own pieces. Move the front piece with a threat of its own.' },
  { id: 'doublecheck', themes: ['doubleCheck'], name: 'Double check',
    what: 'Two pieces give check at once. The king must move: no block or capture can stop both checks.',
    look: 'A discovered check where the moving piece also gives check. It is often the start of a mating attack.' },
  { id: 'defender', themes: ['capturingDefender'], name: 'Remove the defender',
    what: 'Take the piece that guards something, and what it guarded falls.',
    look: 'Ask what each enemy piece is defending. If one piece holds everything together, capture it, even at a cost.' },
  { id: 'deflection', themes: ['deflection'], name: 'Deflection and overload',
    what: 'Force a defender away from its job, or give it two jobs at once so it cannot do both.',
    look: 'Spot a piece that guards a key square or piece. Offer it something it must take or answer, then use the square it left.' },
  { id: 'attraction', themes: ['attraction'], name: 'Attraction (decoy)',
    what: 'Lure an enemy piece, often the king, onto a bad square with a sacrifice, then hit it there.',
    look: 'Which square would make a fork, skewer or mate possible if the enemy king or queen stood on it? Sacrifice to drag it there.' },
  { id: 'clearance', themes: ['clearance'], name: 'Clearance',
    what: 'Move your own piece out of the way, often with tempo, so another piece can use its square or line.',
    look: 'If one of your pieces blocks a strong square or a file, look for a forcing move that gets it out of the way.' },
  { id: 'interference', themes: ['interference'], name: 'Interference',
    what: 'Put a piece between an enemy piece and what it defends, cutting the connection.',
    look: 'Two enemy pieces protect each other along a line. Drop a piece on a square in between.' },
  { id: 'xray', themes: ['xRayAttack'], name: 'X-ray',
    what: 'A long-range piece attacks or defends a square through an enemy piece standing in its way.',
    look: 'After a trade on a square, check which pieces still see it from behind. Your rook or queen may cover it through the enemy piece.' },
  { id: 'zwischenzug', themes: ['intermezzo'], name: 'Zwischenzug (in-between move)',
    what: 'Before making the expected move, such as a recapture, play a stronger forcing move first.',
    look: 'Before recapturing on autopilot, look for a check, capture or threat that improves your position first.' },
  { id: 'trapped', themes: ['trappedPiece'], name: 'Trapped piece',
    what: 'A piece with no safe squares can be attacked and won.',
    look: 'Count the escape squares of pieces that wandered far away, especially bishops and queens on the edge.' },
  { id: 'backrank', themes: ['backRankMate'], name: 'Weak back rank',
    what: 'A king stuck behind its own pawns can be mated on the back rank by a rook or queen.',
    look: 'Has the enemy king no escape square (no "luft")? Look for a rook or queen check on the back rank, or overload its defender.' },
  { id: 'f7', themes: ['attackingF2F7'], name: 'The f2 / f7 weakness',
    what: 'Early in the game the f2 and f7 pawns are guarded only by the king, so they are a natural target.',
    look: 'With a bishop on c4 (or c5) and a knight or queen nearby, see whether a capture on f7 (or f2) wins.' },
  { id: 'shelter', themes: ['exposedKing'], name: "Breaking the king's shelter",
    what: "Destroy the pawns in front of the king, often with a sacrifice, to open lines for your attack.",
    look: 'Count attackers and defenders near the king. If you have more, a sacrifice on h7, g7 or the castled pawns may break through.' },
  { id: 'sacrifice', themes: ['sacrifice'], name: 'Sacrifice',
    what: 'Give up material on purpose to get something bigger back: mate, more material, or a winning position.',
    look: 'Do not reject a move just because it gives away a piece. Follow the forcing line to the end.' },
  { id: 'pawns', themes: ['advancedPawn'], name: 'Advanced passed pawns',
    what: 'A pawn close to promotion is worth a lot: the defender must stop it at any price.',
    look: 'Push, or sacrifice something to clear the way. Deflect the piece that blocks or guards the promotion square.' },
  { id: 'promotion', themes: ['underPromotion', 'promotion'], name: 'Promotion and under-promotion',
    what: 'Turn a pawn into a new piece. Usually a queen, but sometimes a knight (for a fork or check) or a rook (to avoid stalemate) is best.',
    look: 'Before promoting, check every piece choice: which one gives check, forks, or avoids stalemate?' },
  { id: 'zugzwang', themes: ['zugzwang'], name: 'Zugzwang',
    what: 'Every move your opponent has makes their position worse, but they must move.',
    look: 'Instead of a direct threat, look for a quiet move that takes away every good move the other side has.' },
  { id: 'defence', themes: ['defensiveMove'], name: 'Defending with tactics',
    what: 'When you are under attack, a counter-threat or precise defensive move can save the game.',
    look: 'Before giving up material, look for a check, a counter-attack, or a move that defends everything at once.' },
  { id: 'draw', themes: ['equality'], name: 'Saving a lost position',
    what: 'From a worse position, force a draw or win back what you lost: perpetual check, stalemate tricks, or a fork that equalises.',
    look: 'When losing, look for endless checks, a way to have no legal moves (stalemate), or a forcing line that trades into a drawn ending.' },
];
const TACTIC_THEMES = new Set(TACTICS.flatMap((t) => t.themes));
const LESSON_OF = Object.fromEntries(TACTICS.flatMap((t, i) => t.themes.map((th) => [th, i])));
// only puzzles rated above 1500 are kept
const LEVELS = [{ name: 'Advanced', min: 1501, max: 1799 }, { name: 'Expert', min: 1800, max: 2199 }, { name: 'Master', min: 2200, max: 9999 }];
const levelOf = (r) => LEVELS.findIndex((l) => r >= l.min && r <= l.max);
// quality tiers: 1 well-liked and much played, 2 fine, 3 acceptable (used only when a level runs short)
const tierOf = (pop, plays, rd) => (pop >= 85 && plays >= 300 && rd <= 100 ? 1 : pop >= 70 && plays >= 100 && rd <= 110 ? 2 : pop >= 50 && plays >= 50 && rd <= 130 ? 3 : 0);
const KEEP = Math.ceil(TARGET / LEVELS.length) * 3; // candidates kept per lesson and level while streaming (room for clashes)
const bins = TACTICS.map(() => LEVELS.map(() => []));
const prune = (a) => { a.sort((x, y) => x.score - y.score); a.length = Math.min(a.length, KEEP); };
let rows = 0, kept = 0;

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  if (rows++ === 0 && line.startsWith('PuzzleId')) return;
  const f = line.split(',');
  if (f.length < 9 || !f[1] || !f[2]) return;
  const nm = f[2].split(' ').length;
  if (nm < 2 || nm > 9) return; // setup move plus at most 4 of yours
  const tier = tierOf(+f[5], +f[6], +f[4]);
  if (!tier) return;
  const themes = f[7].split(' '), lv = levelOf(+f[3]);
  if (lv < 0) return;
  const tac = themes.filter((th) => TACTIC_THEMES.has(th));
  if (!tac.length) return;
  const lessons = [...new Set(tac.map((th) => LESSON_OF[th]))];
  for (const li of lessons) {
    const t = TACTICS[li];
    if (t.id === 'shelter' && themes.includes('endgame')) continue; // the king-shelter lesson is about attacks on a castled king
    const other = lessons.length - 1;
    const under = t.id === 'promotion' && themes.includes('underPromotion');
    const score = (under ? 0 : tier * 1e6) + other * 1e5 + (100 - +f[5]) * 100 + (+f[4]) / 2;
    const a = bins[li][lv];
    a.push({ score, id: f[0], fen: f[1], moves: f[2], rating: +f[3], mate: themes.includes('mate'), lessons });
    kept++;
    if (a.length > KEEP * 2) prune(a);
  }
});
rl.on('close', () => {
  const uci = (m) => E.sqName(m.from) + E.sqName(m.to) + (m.promo || '');
  const legal = (p) => {
    const s = E.load(p.fen);
    for (const u of p.moves.split(' ')) { const m = E.moves(s).find((x) => uci(x) === u); if (!m) return false; E.make(s, m); }
    return !p.mate || (E.inCheck(s) && !E.moves(s).length);
  };
  bins.forEach((b) => b.forEach(prune));
  // rarest lessons choose first, so common lessons give way when a puzzle shows both
  const order = TACTICS.map((t, i) => i).sort((a, b) => bins[a].flat().length - bins[b].flat().length);
  const used = new Set(), picked = TACTICS.map(() => []), bad = { n: 0 };
  const take = (li, p) => { if (used.has(p.id)) return false; if (!legal(p)) { bad.n++; used.add(p.id); return false; } used.add(p.id); picked[li].push(p); return true; };
  for (const li of order) {
    const quota = Math.floor(TARGET / LEVELS.length);
    const rest = [];
    for (const a of bins[li]) { let n = 0; for (const p of a) { if (n < quota) { if (take(li, p)) n++; } else rest.push(p); } }
    rest.sort((x, y) => x.score - y.score); // a level that ran short leaves room for the best of the others
    for (const p of rest) { if (picked[li].length >= TARGET) break; take(li, p); }
  }
  fs.mkdirSync(path.join(OUT, 'tx'), { recursive: true });
  const index = [];
  TACTICS.forEach((t, li) => {
    const ps = picked[li].sort((a, b) => a.rating - b.rating);
    const levels = LEVELS.map((l) => ps.filter((p) => p.rating >= l.min && p.rating <= l.max).length);
    fs.writeFileSync(path.join(OUT, 'tx', `${t.id}.json`), JSON.stringify({ id: t.id, puzzles: ps.map((p) => [p.id, p.rating, p.fen, p.moves, p.mate ? 1 : 0, p.lessons.filter((k) => k !== li)]) }) + '\n');
    index.push({ id: t.id, name: t.name, what: t.what, look: t.look, count: ps.length, min: ps.length ? ps[0].rating : 0, max: ps.length ? ps[ps.length - 1].rating : 0, levels });
    console.error(`${t.name.padEnd(32)} ${String(ps.length).padStart(5)} puzzles, ${ps[0] ? ps[0].rating : '-'}–${ps.length ? ps[ps.length - 1].rating : '-'}, by level ${levels.join(' / ')}`);
  });
  fs.writeFileSync(path.join(OUT, 'tactics.json'), JSON.stringify({ source: 'Lichess puzzle database (CC0)', sourceUrl: 'https://database.lichess.org/#puzzles', rows: rows - 1,
    levels: LEVELS, tactics: index }) + '\n');
  console.error(`${rows - 1} rows read, ${used.size - bad.n} puzzles kept, ${bad.n} dropped by the replay check`);
});
