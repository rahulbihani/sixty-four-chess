// Finds the 2016 and 2018 championship games in the Lichess masters database.
// For each game: the opening (taken from TWIC) leads to the game's position, the explorer lists the
// master games through it, and each candidate's full PGN is matched against TWIC's last move and result.
// Usage: node find-masters.js engine.js outdir
const E = require(require('path').resolve(process.argv[2]));
const fs = require('fs'), out = process.argv[3];
const T = {
  r2016: { month: '2016-11', names: ['carlsen', 'karjakin'], games: [
    ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 d3 b5 Bb3 d6 a3 O-O Nc3 Nb8 Ne2 c5 Ng3 Nc6 c3 Rb8', '37...Nxd5', '1/2-1/2'],
    ['e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 O-O a4 a6 c3 d6 Re1 Ba7 h3 Ne7 d4 Ng6', '84.hxg6', '1/2-1/2'],
    ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 d3 b5 Bb3 d6 a3 O-O Nc3 Na5 Ba2 Be6 b4 Nc6 Nd5 Nd4', '38...Ra1', '0-1'],
    ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 f3 e5 Nb3 Be7 c4 a5 Be3 a4 Nc1 O-O', '50.Qh6+', '1-0'],
  ] },
  r2018: { month: '2018-11', names: ['carlsen', 'caruana'], games: [
    ['c4 e5 Nc3 Nf6 g3 Bb4 e4 O-O Nge2 c6 Bg2 a6 O-O b5 d4 d6', '55.Kh5', '1-0'],
    ['e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Nd5 Nxd5 exd5 Ne7 c4 Ng6 Qa4 Bd7 Qb4 Qb8', '28...Kh7', '0-1'],
    ['e4 c5 Nf3 e6 c4 Nc6 d4 cxd4 Nxd4 Bc5 Nc2 Nf6 Nc3 O-O Be3 b6', '51.Qg4', '1-0'],
  ] },
};
const strip = (s) => s.replace(/[+#?!]/g, '');
const uci = (m) => E.sqName(m.from) + E.sqName(m.to) + (m.promo || '');
function playSan(s, san) {
  const m = E.moves(s).find((x) => strip(E.san(s, x)) === strip(san));
  if (!m) throw new Error('illegal ' + san + ' in ' + E.fen(s));
  E.make(s, m); return m;
}
// plies and last SAN from a "N.move" / "N...move" end marker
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
  for (const [year, M] of Object.entries(T)) {
    if (process.argv[4] && process.argv[4] !== year) continue;
    const pgnCache = {}, found = [];
    for (let gi = 0; gi < M.games.length; gi++) {
      const [open, end, res] = M.games[gi], want = endInfo(end);
      const s = E.load(E.START), ucis = [];
      for (const san of open.split(' ')) ucis.push(uci(playSan(s, san)));
      let hit = null;
      for (const plies of [...new Set([ucis.length, 20, 16, 10])].filter((n) => n <= ucis.length)) {
        const d = await get(`https://explorer.lichess.ovh/masters?play=${ucis.slice(0, plies).join(',')}&topGames=15&moves=0`, true);
        await sleep(1200);
        const cands = d.topGames.filter((g) => g.month === M.month && M.names.every((n) => (g.white.name + g.black.name).toLowerCase().includes(n)));
        for (const c of cands) {
          if (!pgnCache[c.id]) { pgnCache[c.id] = await get(`https://explorer.lichess.ovh/masters/pgn/${c.id}`); await sleep(1200); }
          const pgn = pgnCache[c.id], mv = pgnMoves(pgn), r = (/\[Result "([^"]+)"\]/.exec(pgn) || [])[1];
          if (mv.length === want.plies && strip(mv[mv.length - 1]) === want.last && r === res) { hit = { id: c.id, pgn }; break; }
        }
        if (hit) break;
      }
      console.log(year, 'game', gi + 1, hit ? 'found ' + hit.id : 'NOT FOUND');
      found.push(hit ? hit.pgn.trim() : null);
    }
    fs.writeFileSync(`${out}/wcc${year}.pgn`, found.filter(Boolean).join('\n\n') + '\n');
  }
})().catch((e) => { console.error(e); process.exit(1); });
