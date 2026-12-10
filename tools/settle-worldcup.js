// Settles World Cup games whose sources differ (wc-disputes.json from build-worldcup.js) and adds the
// answers to tools/wc-results.json, which the build then applies.
// 1. The Lichess masters database has the game (same players, same year, found through its opening):
//    its moves and result are used.
// 2. It does not (most rapid and blitz games are not in it): if every source has the same result and the
//    scores differ only in where they end, the shortest score is kept (a broadcast board often records a
//    move made after the game was over); otherwise the main source's version is kept and marked unconfirmed.
// 3. Games only one source has (wc-todo.json, from a build run with WC_TODO=1) are looked up the same way:
//    a master copy replaces the source's moves and result; without one the game stays as it is.
// Usage: node settle-worldcup.js engine.js wc-disputes.json|wc-todo.json wc-results.json
const E = require(require('path').resolve(process.argv[2]));
const fs = require('fs');
const D = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')), outPath = process.argv[4];
const R = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, 'utf8')) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strip = (s) => s.replace(/[+#?!]/g, '');
const surname = (n) => n.split(',')[0].trim().toLowerCase().split(/[\s-]+/)[0];
async function get(url, json) {
  for (let i = 0; i < 6; i++) {
    let r;
    try { r = await fetch(url); } catch (e) { await sleep(5000); continue; }
    if (r.status === 429) { await sleep(65000); continue; }
    if (!r.ok) throw new Error(r.status + ' ' + url);
    return json ? r.json() : r.text();
  }
  throw new Error('gave up on ' + url);
}
function uciLine(sans) {
  const s = E.load(E.START), out = [];
  for (const san of sans) { const m = E.moves(s).find((x) => strip(E.san(s, x)) === strip(san)); if (!m) break; out.push(E.sqName(m.from) + E.sqName(m.to) + (m.promo || '')); E.make(s, m); }
  return out;
}
(async () => {
  let n = 0;
  for (const d of D) {
    const k = `${d.event}|${d.key}`;
    if (R[k]) continue;
    // looked up by the longest version's opening (the main one may have no moves at all)
    const longest = d.versions.reduce((a, v) => (v.mv.split(' ').length > a.mv.split(' ').length ? v : a)), line = uciLine(longest.mv.split(' '));
    let hit = null;
    for (const p of [...new Set([40, 30, 20].map((x) => Math.min(x, line.length)))]) {
      const q = await get(`https://explorer.lichess.ovh/masters?play=${line.slice(0, p).join(',')}&topGames=15&moves=0`, true); await sleep(1100);
      hit = q.topGames.find((t) => t.white.name.toLowerCase().includes(surname(d.w)) && t.black.name.toLowerCase().includes(surname(d.b)) && String(t.year) === d.year);
      if (hit) break;
    }
    if (hit) {
      const pgn = await get(`https://explorer.lichess.ovh/masters/pgn/${hit.id}`); await sleep(1100);
      const res = /\[Result "([^"]+)"\]/.exec(pgn)[1];
      const mv = pgn.replace(/^\[.*\]$/gm, '').replace(/\{[^}]*\}/g, ' ').split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).map((t) => t.replace(/^\d+\.+/, ''));
      // the master copy must be one of the versions, or one of them with moves added or cut at the end;
      // otherwise it may be another game between the same players, and the main source is kept
      const a = mv.map(strip), fits = d.versions.filter((v) => v.mv.split(' ').length >= 8).some((v) => { const b = v.mv.split(' ').map(strip), n = Math.min(a.length, b.length); return a.slice(0, n).every((x, i) => x === b[i]); });
      if (fits) R[k] = { r: res, mv: mv.join(' '), by: `masters ${hit.id}` };
      else if (!d.versions[0].broken) R[k] = { by: `masters ${hit.id} is a different score; main source kept (unconfirmed)` };
    }
    if (R[k]) { /* settled above */ } else if (d.only) {
      // a game only one source has: noted as looked up, and left as it is
      R[k] = { by: 'only one source, no master copy' };
    } else if (d.versions[0].broken) {
      // the main source has an illegal move: a second source's score, or else the game is left out (its result still counts)
      const alt = d.versions.slice(1).find((v) => v.r === d.versions[0].r);
      R[k] = alt ? { mv: alt.mv, by: `no master copy; the main source ${d.versions[0].broken === 'no moves' ? 'has no moves' : 'has an illegal move'}, ${alt.f} used` } : { drop: true, by: 'no master copy; the only source has an illegal move' };
    } else {
      const rs = new Set(d.versions.map((v) => v.r)), ms = d.versions.map((v) => v.mv.split(' '));
      const shortest = ms.reduce((a, b) => (b.length < a.length ? b : a));
      const prefixOnly = ms.every((m) => shortest.every((x, i) => m[i] === x));
      if (rs.size === 1 && prefixOnly) R[k] = { mv: shortest.join(' '), by: 'no master copy; same result, kept the shortest score' };
      else R[k] = { by: 'no master copy; sources differ, main source kept (unconfirmed)' };
    }
    n++;
    console.log(`${k} ${d.w} - ${d.b}: ${R[k].by}${R[k].r ? ' ' + R[k].r : ''}`);
    fs.writeFileSync(outPath, JSON.stringify(R, null, 1));
  }
  console.log(`${n} settled, ${Object.keys(R).length} in ${outPath}`);
})().catch((e) => { console.error(e); process.exit(1); });
