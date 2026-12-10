// Names the opening of every game in the Masters data from its moves, so the names are the same
// across sources and every game has one (the sources name openings differently, or not at all).
// The names come from the Lichess opening table (github.com/lichess-org/chess-openings, CC0):
// each game is replayed and the last position of its first 40 plies that the table names gives the
// opening, so transpositions are recognised. Sets g.open (name) and g.eco (code) on each game.
// Run it after build-masters / build-candidates / build-worldcup, which write the sources' names.
// Usage: node add-openings.js engine.js <dir with a.tsv..e.tsv> masters.json candidates.json wc/*.json
const E = require(require('path').resolve(process.argv[2]));
const fs = require('fs'), path = require('path');
const epd = (s) => E.fen(s).split(' ').slice(0, 4).join(' ');
function play(s, san) {
  const clean = (x) => x.replace(/[+#?!]/g, '');
  const m = E.moves(s).find((x) => clean(E.san(s, x)) === clean(san));
  if (!m) return false; E.make(s, m); return true;
}
// position -> {eco, name}; a position the table names twice keeps its first (shortest-line) name
const T = new Map();
let rows = 0;
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const lines = fs.readFileSync(path.join(process.argv[3], f + '.tsv'), 'utf8').split('\n').slice(1).filter(Boolean);
  for (const l of lines) {
    const [eco, name, pgn] = l.split('\t'), s = E.load(E.START);
    const sans = pgn.split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t));
    if (!/^[A-E]\d\d$/.test(eco) || !name || !sans.every((x) => play(s, x))) throw new Error('bad table line: ' + l);
    const k = epd(s); if (!T.has(k)) T.set(k, { eco, name }); rows++;
  }
}
console.log(`${rows} table lines, ${T.size} positions`);
const name = (g) => {
  const s = E.load(E.START); let hit = null;
  for (const san of g.mv.split(' ').slice(0, 40)) { if (!play(s, san)) break; const t = T.get(epd(s)); if (t) hit = t; }
  return hit;
};
const line = (o) => JSON.stringify(o);
for (const file of process.argv.slice(4)) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const events = Array.isArray(data) ? data : [data];
  let n = 0, named = 0, changed = 0;
  for (const ev of events) for (const g of ev.games) {
    n++; if (!g.mv) continue;
    const t = name(g); if (!t) continue;
    named++; if (g.open !== t.name) changed++;
    g.open = t.name; g.eco = t.eco;
  }
  // same layout as the build scripts: one game (and one match) per line
  const block = (o) => { const { games, matches, ...rest } = o; const head = line(rest).slice(0, -1); const parts = [];
    if (matches) parts.push('"matches":[\n' + matches.map(line).join(',\n') + ']');
    parts.push('"games":[\n' + games.map(line).join(',\n') + ']');
    return (head === '{' ? '{' : head + ',') + parts.join(',\n') + '}'; };
  const out = Array.isArray(data) ? '[\n' + data.map(block).join(',\n') + '\n]\n' : block(data) + '\n';
  JSON.parse(out); // must still parse
  fs.writeFileSync(file, out);
  console.log(`${file}: ${n} games, ${named} named, ${changed} names changed, ${n - named} left as they were`);
}
