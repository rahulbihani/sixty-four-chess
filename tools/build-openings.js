// Builds openings.json for the Openings tab: the 10 most played opening families for White and the 10 for
// Black in the Masters games (World Championships, Candidates and World Cups, 2016-2026), ranked by number of
// games, each with the moves the players chose, to practise from the side that picks that opening.
// The side is the one that picks the opening (see sideOf): Ruy Lopez (3.Bb5) is White's, Sicilian Defense
// (1...c5) is Black's.
// Families come from the names add-openings.js gives each game (the part before the first ":" or ",").
// Catch-all names for games that left the named openings early (Queen's Pawn Game, Indian Defense,
// Zukertort Opening, King's Pawn Game) are not ranked: they have no line of their own to learn.
// Tree: the first MAX_PLY moves of every game in the family, merged; a move played in fewer than
// MIN games is left out, so every branch is one that several games share.
// Usage: node build-openings.js engine.js <folder with a.tsv..e.tsv> masters.json candidates.json wc/*.json > openings.json
const E = require(require('path').resolve(process.argv[2]));
const fs = require('fs'), path = require('path');
const TOP = 10, MAX_PLY = 24, MIN = 2;
const SKIP = new Set(["Queen's Pawn Game", 'Indian Defense', 'Zukertort Opening', "King's Pawn Game"]);
const fam = (n) => (n || '').split(/[:,]/)[0].trim();
const strip = (x) => x.replace(/[+#?!]/g, '');

// each family's own line in the Lichess table, for its starting moves, its ECO code and the side that picks it
const root = {};
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  for (const l of fs.readFileSync(path.join(process.argv[3], f + '.tsv'), 'utf8').split('\n').slice(1).filter(Boolean)) {
    const [eco, name, pgn] = l.split('\t');
    // the family's own entry (named exactly after it), else its shortest line; shortest first in either case
    const f = fam(name), line = pgn.split(/\s+/).filter((t) => t && !/^\d+\./.test(t)), exact = name === f, cur = root[f];
    if (!cur || (exact && !cur.exact) || (exact === cur.exact && line.length < cur.line.length)) root[f] = { eco, line, exact };
  }
}
const games = [];
for (const file of process.argv.slice(4)) {
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const ev of Array.isArray(d) ? d : [d]) for (const g of ev.games) if (g.mv && g.open) games.push(g);
}
const count = new Map();
for (const g of games) { const f = fam(g.open); if (!SKIP.has(f)) count.set(f, (count.get(f) || 0) + 1); }
// a Defense (or Countergambit) is Black's and an Attack, Opening or System White's, whatever move ends its line
// in the table (King's Indian Defense is listed after White's 3.Nc3); other names go by whose move ends the line
const sideOf = (f) => (!root[f] ? null : /Defen[cs]e|Countergambit/.test(f) ? 'b' : /Attack|Opening|System/.test(f) ? 'w' : root[f].line.length % 2 ? 'w' : 'b');
for (const f of count.keys()) if (!sideOf(f)) console.error(`no line of its own in the table, not ranked: ${f}`);
const all = [...count].filter(([f]) => sideOf(f)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const ranked = ['w', 'b'].flatMap((side) => all.filter(([f]) => sideOf(f) === side).slice(0, TOP).map(([f, n], i) => [f, n, side, i + 1]));

// Moves by position (so different move orders that reach the same position share their statistics):
// key = hash of the position (pieces, side to move, castling, en passant), the same hash the page computes;
// value = [[san, games], ...], most played first, moves played in fewer than MIN games left out.
// Only positions reachable from the start along the family's own line and then the kept moves are written.
const epd = (s) => E.fen(s).split(' ').slice(0, 4).join(' ');
const hash = (str) => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
function positions(list, line) {
  const at = new Map(); // epd -> Map(san -> games)
  for (const g of list) {
    const s = E.load(E.START);
    for (const san of g.mv.split(' ').slice(0, MAX_PLY)) {
      const m = E.moves(s).find((x) => strip(E.san(s, x)) === strip(san)); if (!m) break;
      const k = epd(s), key = E.san(s, m);
      if (!at.has(k)) at.set(k, new Map());
      at.get(k).set(key, (at.get(k).get(key) || 0) + 1);
      E.make(s, m);
    }
  }
  const out = {}, seen = new Set();
  const walk = (s, ply) => {
    const k = epd(s); if (seen.has(k) || ply >= MAX_PLY) return; seen.add(k);
    const book = ply < line.length ? line[ply] : null;
    const mv = [...(at.get(k) || [])].filter(([san, n]) => n >= MIN || san === book).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (!mv.length) return;
    out[hash(k)] = mv;
    for (const [san] of ply < line.length ? [[book]] : mv) {
      const m = E.moves(s).find((x) => E.san(s, x) === san); if (!m) throw new Error('lost move ' + san);
      E.make(s, m); walk(s, ply + 1); E.unmake(s, m);
    }
  };
  walk(E.load(E.START), 0);
  // the family's own line must be playable from the table
  const s = E.load(E.START);
  for (const san of line) { const k = hash(epd(s)); if (!out[k] || !out[k].some(([x]) => x === san)) throw new Error('line not in games: ' + line.join(' ')); E.make(s, E.moves(s).find((x) => E.san(s, x) === san)); }
  return out;
}
const out = ranked.map(([name, n, side, rank]) => {
  const list = games.filter((g) => fam(g.open) === name);
  const vars = new Map(); for (const g of list) { const v = g.open.split(',')[0].trim(); if (v !== name) vars.set(v, (vars.get(v) || 0) + 1); }
  const r = root[name] || { eco: '', line: [] };
  return {
    side, rank, name, games: n, eco: r.eco, line: r.line.join(' '),
    variations: [...vars].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([v, c]) => [v.slice(name.length).replace(/^:\s*/, ''), c]),
    pos: positions(list, r.line),
  };
});
const res = { total: games.length, from: 2016, to: 2026, minGames: MIN, maxPly: MAX_PLY, openings: out };
for (const o of out) console.error(`${o.side} ${o.rank}. ${o.name} ${o.games} [${o.line}] ${o.eco}`);
process.stdout.write(JSON.stringify(res) + '\n');
