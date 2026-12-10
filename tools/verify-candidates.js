// Compares every game in candidates.json with the Lichess masters database (third source).
// The explorer only indexes positions up to about move 25, so each game is looked up by its opening
// (the first 48, 40 or 30 plies), candidates are filtered by both players' names and the year, and the
// full move list of the master game is compared with ours.
// Writes a JSON report: one entry per game with status same | masters-shorter | masters-longer | differs | missing,
// and the master game's moves when they are not the same.
// Usage: node verify-candidates.js engine.js candidates.json report.json [event ...]
const E = require(require('path').resolve(process.argv[2]));
const fs = require('fs');
const T = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')), outPath = process.argv[4], only = process.argv.slice(5);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strip = (s) => s.replace(/[+#?!]/g, '');
const uci = (m) => E.sqName(m.from) + E.sqName(m.to) + (m.promo || '');
const keys = (n) => n.toLowerCase().split(/[\s,.]+/).filter((t) => t.length > 1);
const named = (master, ours) => keys(ours).some((k) => keys(master).includes(k));
async function get(url, json) {
  for (let i = 0; i < 5; i++) {
    let r;
    try { r = await fetch(url); } catch (err) { await sleep(5000); continue; } // network blip: wait and retry
    if (r.status === 429) { await sleep(65000); continue; }
    if (!r.ok) throw new Error(r.status + ' ' + url);
    return json ? r.json() : r.text();
  }
  throw new Error('rate limited ' + url);
}
function pgnSans(pgn) {
  const body = pgn.replace(/^\[.*\]$/gm, '').replace(/\{[^}]*\}/g, ' ');
  return body.split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).map((t) => t.replace(/^\d+\.+/, ''));
}
(async () => {
  const report = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, 'utf8')) : [];
  const done = new Set(report.map((x) => `${x.id}|${x.n}|${x.w}|${x.b}`));
  for (const ev of T) {
    if (only.length && !only.includes(ev.id)) continue;
    for (const g of ev.games) {
      const k = `${ev.id}|${g.n}|${g.w}|${g.b}`;
      if (done.has(k)) continue;
      const ours = g.mv.split(' '), s = E.load(E.START), line = [];
      for (const san of ours) { const m = E.moves(s).find((x) => E.san(s, x) === san); line.push(uci(m)); E.make(s, m); }
      const years = ev.id === 'c2020' ? [2020, 2021] : [+ev.id.replace(/\D/g, '')];
      let hit = null;
      for (const plies of [...new Set([48, 40, 30].map((n) => Math.min(n, line.length)))]) {
        const d = await get(`https://explorer.lichess.ovh/masters?play=${line.slice(0, plies).join(',')}&topGames=15&moves=0`, true); await sleep(1100);
        hit = d.topGames.find((t) => named(t.white.name, g.w) && named(t.black.name, g.b) && years.includes(+t.year));
        if (hit) break;
      }
      const e = { id: ev.id, n: g.n, w: g.w, b: g.b, r: g.r, plies: ours.length };
      if (!hit) e.status = 'missing';
      else {
        const pgn = await get(`https://explorer.lichess.ovh/masters/pgn/${hit.id}`); await sleep(1100);
        const theirs = pgnSans(pgn).map(strip), mine = ours.map(strip), res = (/\[Result "([^"]+)"\]/.exec(pgn) || [])[1];
        let i = 0; while (i < mine.length && mine[i] === theirs[i]) i++;
        e.master = hit.id; e.masterPlies = theirs.length; e.masterResult = res;
        e.status = i === mine.length && i === theirs.length ? 'same' : i === theirs.length ? 'masters-shorter' : i === mine.length ? 'masters-longer' : 'differs';
        if (e.status === 'differs') e.at = i + 1;
        if (e.status !== 'same') e.masterMoves = pgnSans(pgn).join(' ');
        if (res !== g.r) e.resultDiffers = true;
      }
      report.push(e); fs.writeFileSync(outPath, JSON.stringify(report, null, 1));
      console.log(`${ev.id} r${g.n} ${g.w}-${g.b}: ${e.status}${e.status === 'same' || e.status === 'missing' ? '' : ` (ours ${e.plies}, masters ${e.masterPlies})`}${e.resultDiffers ? ' RESULT DIFFERS ' + e.masterResult : ''}`);
    }
  }
  const c = {}; for (const x of report) c[x.status] = (c[x.status] || 0) + 1;
  console.log('summary', JSON.stringify(c));
})().catch((e) => { console.error(e); process.exit(1); });
