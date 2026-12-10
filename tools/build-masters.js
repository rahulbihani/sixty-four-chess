// Builds masters.json from the downloaded championship PGNs. Every move is replayed through the
// app's own rules engine: an illegal move, a game that ends in mate for the wrong side, or a missing
// game stops the build. Comments, clocks and engine evaluations are dropped; only moves are kept.
// Usage: node build-masters.js engine.js open-pgn-dir women-pgn-dir out.json
const [enginePath, dir, wdir, outPath] = process.argv.slice(2);
const E = require(require('path').resolve(enginePath));
const fs = require('fs');
const NAMES = { carlsen: 'Magnus Carlsen', karjakin: 'Sergey Karjakin', caruana: 'Fabiano Caruana', nepomniachtchi: 'Ian Nepomniachtchi', ding: 'Ding Liren', gukesh: 'Gukesh D', sindarov: 'Javokhir Sindarov',
  yifan: 'Hou Yifan', 'muzychuk, m': 'Mariya Muzychuk', 'muzychuk, a': 'Anna Muzychuk', zhongyi: 'Tan Zhongyi', wenjun: 'Ju Wenjun', lagno: 'Kateryna Lagno', goryachkina: 'Aleksandra Goryachkina', tingjie: 'Lei Tingjie' };
const name = (s) => { const k = Object.keys(NAMES).find((x) => s.toLowerCase().includes(x)); if (!k) throw new Error('unknown player ' + s); return NAMES[k]; };
const MATCHES = [
  { id: '2016', place: 'New York', expect: 16, winner: 'Magnus Carlsen', tb: '3–1', tbIn: true },
  { id: '2018', place: 'London', expect: 15, winner: 'Magnus Carlsen', tb: '3–0', tbIn: true },
  { id: '2021', place: 'Dubai', expect: 11 },
  { id: '2023', place: 'Astana', expect: 18, winner: 'Ding Liren', tb: '2½–1½', tbIn: true },
  { id: '2024', place: 'Singapore', expect: 14 },
  { id: '2026', place: 'Geneva', expect: null, live: true, note: 'Match in progress (14 games scheduled). Games finished by 7 December 2026 are included.' },
  // Women's World Championship: files w<file>.pgn and wr<file>.pgn in the women's folder. 2017 and November 2018 were
  // 64-player knockouts; only their finals are kept.
  { id: 'w2016', cat: 'w', label: '2016', file: '2016', place: 'Lviv', expect: 9, winner: 'Hou Yifan', note: 'Hou Yifan clinched the title after 9 of the 10 scheduled games.' },
  { id: 'w2017', cat: 'w', label: '2017', file: '2017', place: 'Tehran', expect: 6, winner: 'Tan Zhongyi', tb: '1½–½', tbIn: true, note: 'Final of the 64-player knockout championship.' },
  { id: 'w2018a', cat: 'w', label: '2018 May', file: '2018-05', place: 'Shanghai & Chongqing', expect: 10, winner: 'Ju Wenjun' },
  { id: 'w2018b', cat: 'w', label: '2018 Nov', file: '2018-11', place: 'Khanty-Mansiysk', expect: 8, winner: 'Ju Wenjun', tb: '3–1', tbIn: true, note: 'Final of the 64-player knockout championship.' },
  { id: 'w2020', cat: 'w', label: '2020', file: '2020', place: 'Shanghai & Vladivostok', expect: 16, winner: 'Ju Wenjun', tb: '2½–1½', tbIn: true },
  { id: 'w2023', cat: 'w', label: '2023', file: '2023', place: 'Shanghai & Chongqing', expect: 12, winner: 'Ju Wenjun' },
  { id: 'w2025', cat: 'w', label: '2025', file: '2025', place: 'Shanghai & Chongqing', expect: 9, winner: 'Ju Wenjun', note: 'Ju Wenjun clinched the title after 9 of the 12 scheduled games.' },
];
const strip = (s) => s.replace(/[+#?!]/g, '');
function sanList(pgn) {
  const body = pgn.replace(/^\[.*\]$/gm, '').replace(/\{[^}]*\}/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/\$\d+/g, ' ');
  return body.split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).map((t) => t.replace(/^\d+\.+/, ''));
}
const out = [], report = [];
for (const M of MATCHES) {
  // a separate wccr<year>.pgn holds rapid tiebreak games (the masters-database records carry no time control)
  const split = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split(/\n\s*\n(?=\[Event )/).map((g) => g.trim()).filter(Boolean) : []);
  const [d, a, b] = M.cat === 'w' ? [wdir, 'w', 'wr'] : [dir, 'wcc', 'wccr'], f = M.file || M.id;
  const raw = [...split(`${d}/${a}${f}.pgn`).map((g) => [g, false]), ...split(`${d}/${b}${f}.pgn`).map((g) => [g, true])];
  const games = [];
  let rapid = 0, cls = 0;
  for (const [g, rapidFile] of raw) {
    const h = Object.fromEntries([...g.matchAll(/^\[(\w+) "(.*)"\]$/gm)].map((m) => [m[1], m[2]]));
    const sans = sanList(g);
    if (h.Result === '*' || !sans.length) { report.push(`${M.id} round ${h.Round}: skipped (${h.Result === '*' ? 'not finished' : 'no moves'})`); continue; }
    const s = E.load(E.START), mv = [];
    for (const san of sans) {
      const m = E.moves(s).find((x) => strip(E.san(s, x)) === strip(san));
      if (!m) throw new Error(`${M.id} round ${h.Round}: illegal move ${san} after ${mv.join(' ')}`);
      mv.push(E.san(s, m)); E.make(s, m);
    }
    const st = E.status(s);
    if (st && st.result && /mate/i.test(st.reason || '') && st.result !== h.Result) throw new Error(`${M.id} round ${h.Round}: mate result mismatch`);
    const isRapid = rapidFile || /^1500\+10$|^900\+10$|rapid/i.test(h.TimeControl || '');
    // knockout rounds are labelled 6.1, 6.2, ...: number those games in file order
    const n = isRapid ? ++rapid : /^\d+$/.test(h.Round) ? +h.Round : ++cls;
    games.push({ n, rapid: isRapid || undefined, w: name(h.White), b: name(h.Black), r: h.Result, date: h.Date || null, open: h.Opening || null, mv: mv.join(' ') });
  }
  if (M.expect !== null && games.length !== M.expect) throw new Error(`${M.id}: expected ${M.expect} games, got ${games.length}`);
  // the 2026 broadcast stamps every game with the match's first date, so its dates are not used
  if (new Set(games.map((g) => g.date)).size === 1 && games.length > 1) games.forEach((g) => { g.date = null; });
  games.sort((a, b) => (a.rapid ? 1 : 0) - (b.rapid ? 1 : 0) || a.n - b.n);
  const players = [...new Set(games.flatMap((g) => [g.w, g.b]))];
  const score = Object.fromEntries(players.map((p) => [p, 0]));
  for (const g of games.filter((x) => !x.rapid)) { if (g.r === '1-0') score[g.w] += 1; else if (g.r === '0-1') score[g.b] += 1; else { score[g.w] += 0.5; score[g.b] += 0.5; } }
  out.push({ id: M.id, cat: M.cat, label: M.label, place: M.place, live: M.live || undefined, winner: M.winner, tb: M.tb, tbIn: M.tbIn, note: M.note || undefined, players, games });
  const rs = Object.fromEntries(players.map((p) => [p, 0])); for (const g of games.filter((x) => x.rapid)) { if (g.r === '1-0') rs[g.w] += 1; else if (g.r === '0-1') rs[g.b] += 1; else { rs[g.w] += 0.5; rs[g.b] += 0.5; } }
  report.push(`rapid score ${players.map((p) => `${p} ${rs[p]}`).join(', ')}`);
  // the recorded result must follow from the games: classical leader, or a tie decided by the rapid score in tb
  const half = (x) => String(Math.floor(x)).replace(/^0$/, x % 1 ? '' : '0') + (x % 1 ? '½' : '');
  const lead = (sc) => players.slice().sort((x, y) => sc[y] - sc[x]);
  if (M.winner && !M.live) {
    const [p, q] = lead(score);
    if (M.tb) { if (score[p] !== score[q] || lead(rs)[0] !== M.winner || `${half(rs[M.winner])}–${half(rs[players.find((x) => x !== M.winner)])}` !== M.tb) throw new Error(`${M.id}: tiebreak result does not match the games`); }
    else if (p !== M.winner || score[p] === score[q]) throw new Error(`${M.id}: winner does not match the games`);
  }
  report.push(`${M.id} ${M.place}: ${games.length} games (${games.filter((g) => g.rapid).length} rapid), classical score ${players.map((p) => `${p} ${score[p]}`).join(', ')}, plies ${games.reduce((t, g) => t + g.mv.split(' ').length, 0)}`);
}
fs.writeFileSync(outPath, '[\n' + out.map((m) => JSON.stringify({ ...m, games: undefined }).replace(/}$/, ',"games":[\n') + m.games.map((g) => JSON.stringify(g)).join(',\n') + '\n]}').join(',\n') + '\n]\n');
console.log(report.join('\n'));
console.log('total games', out.reduce((t, m) => t + m.games.length, 0), 'bytes', fs.statSync(outPath).size);
