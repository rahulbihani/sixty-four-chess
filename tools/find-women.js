// Finds Women's World Championship games in the Lichess masters database, using women-lookup.json.
// For each game the opening leads to a position; the explorer lists the master games through it, and a
// candidate is kept only if its players, month, length, last move and result all match.
// Writes w<event>.pgn (classical) and wr<event>.pgn (rapid tiebreaks).
// Usage: node find-women.js engine.js women-lookup.json outdir [event]
const E = require(require('path').resolve(process.argv[2]));
const fs = require('fs');
const T = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')), out = process.argv[4], only = process.argv[5];
const strip = (s) => s.replace(/[+#?!]/g, '');
const uci = (m) => E.sqName(m.from) + E.sqName(m.to) + (m.promo || '');
function playSan(s, san) {
  const m = E.moves(s).find((x) => strip(E.san(s, x)) === strip(san));
  if (!m) throw new Error('illegal ' + san + ' in ' + E.fen(s));
  E.make(s, m); return m;
}
const endInfo = (e) => { const m = /^(\d+)(\.\.\.|\.)(.+)$/.exec(e); return { plies: 2 * +m[1] - (m[2] === '.' ? 1 : 0), last: strip(m[3]) }; };
function pgnMoves(pgn) {
  const body = pgn.replace(/^\[.*\]$/gm, '').replace(/\{[^}]*\}/g, ' ').replace(/\([^)]*\)/g, ' ');
  return body.split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).map((t) => t.replace(/^\d+\.+/, ''));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, json) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url);
    if (r.status === 429) { await sleep(65000); continue; }
    if (!r.ok) throw new Error(r.status + ' ' + url);
    return json ? r.json() : r.text();
  }
  throw new Error('rate limited ' + url);
}
(async () => {
  let missing = 0;
  for (const [key, M] of Object.entries(T)) {
    if (key.startsWith('_') || (only && only !== key)) continue;
    const cl = [], rp = [];
    for (let gi = 0; gi < M.games.length; gi++) {
      const [open, end, res, rapid] = M.games[gi], want = endInfo(end);
      const s = E.load(E.START), ucis = [];
      for (const san of open.split(' ')) ucis.push(uci(playSan(s, san)));
      let hit = null;
      for (const plies of [...new Set([ucis.length, 20, 16])].filter((n) => n <= ucis.length)) {
        const d = await get(`https://explorer.lichess.ovh/masters?play=${ucis.slice(0, plies).join(',')}&topGames=15&moves=0`, true);
        await sleep(1200);
        const cands = d.topGames.filter((g) => M.months.includes(g.month) && M.names.every((n) => (g.white.name + g.black.name).toLowerCase().includes(n)));
        for (const c of cands) {
          const pgn = await get(`https://explorer.lichess.ovh/masters/pgn/${c.id}`); await sleep(1200);
          const mv = pgnMoves(pgn), r = (/\[Result "([^"]+)"\]/.exec(pgn) || [])[1];
          if (mv.length === want.plies && strip(mv[mv.length - 1]) === want.last && r === res) { hit = { id: c.id, pgn }; break; }
        }
        if (hit) break;
      }
      console.log(key, 'game', gi + 1, rapid ? '(rapid)' : '', hit ? 'found ' + hit.id : 'NOT FOUND');
      if (!hit) { missing++; continue; }
      (rapid ? rp : cl).push(hit.pgn.trim());
    }
    fs.writeFileSync(`${out}/w${key}.pgn`, cl.join('\n\n') + '\n');
    if (rp.length) fs.writeFileSync(`${out}/wr${key}.pgn`, rp.join('\n\n') + '\n');
  }
  if (missing) { console.error(missing + ' games not found'); process.exit(2); }
})().catch((e) => { console.error(e); process.exit(1); });
