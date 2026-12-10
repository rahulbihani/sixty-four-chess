// Looks a game up in the Lichess masters database: prints the master copy's result, length and id.
// Usage: node masters-lookup.js engine.js "<SAN moves>" <white-surname> <black-surname> <year>
const E = require(require('path').resolve(process.argv[2]));
const [sans, w, b, year] = process.argv.slice(3);
const s = E.load(E.START), line = [], strip = (x) => x.replace(/[+#?!]/g, '');
for (const san of sans.split(' ')) { const m = E.moves(s).find((x) => strip(E.san(s, x)) === strip(san)); line.push(E.sqName(m.from) + E.sqName(m.to) + (m.promo || '')); E.make(s, m); }
(async () => {
  for (const n of [40, 30, 20].map((x) => Math.min(x, line.length))) {
    const d = await (await fetch(`https://explorer.lichess.ovh/masters?play=${line.slice(0, n).join(',')}&topGames=15&moves=0`)).json();
    const hit = d.topGames.find((t) => t.white.name.toLowerCase().includes(w.toLowerCase()) && t.black.name.toLowerCase().includes(b.toLowerCase()) && String(t.year) === year);
    if (hit) { const pgn = await (await fetch(`https://explorer.lichess.ovh/masters/pgn/${hit.id}`)).text(); const r = /\[Result "([^"]+)"\]/.exec(pgn)[1]; const tail = pgn.split('\n\n').pop().trim().split(/\s+/).slice(-6).join(' '); console.log(`masters ${hit.id}: ${r}, ends ${tail}`); return; }
    await new Promise((r) => setTimeout(r, 1100));
  }
  console.log('not in the masters database');
})();
