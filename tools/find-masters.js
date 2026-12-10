// Finds the 2016 and 2018 championship games in the Lichess masters database.
// For each game: the opening (taken from TWIC) leads to the game's position, the explorer lists the
// master games through it, and each candidate's full PGN is matched against TWIC's last move and result.
// Usage: node find-masters.js engine.js outdir
const E = require(require('path').resolve(process.argv[2]));
const fs = require('fs'), out = process.argv[3];
const T = {
  2016: { month: '2016-11', names: ['carlsen', 'karjakin'], games: [
    ['d4 Nf6 Bg5 d5 e3 c5 Bxf6 gxf6 dxc5 Nc6 Bb5 e6 c4 dxc4 Nd2 Bxc5', '42...Kd6', '1/2-1/2'],
    ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 d3 b5 Bb3 d6 a3 O-O Nc3 Na5 Ba2 Be6 d4 Bxa2 Rxa2 Re8', '33.Kg1', '1/2-1/2'],
    ['e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 Re1 Nd6 Nxe5 Be7 Bf1 Nxe5 Rxe5 O-O', '78...Kf2', '1/2-1/2'],
    ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O h3 Bb7 d3 d6 a3 Qd7 Nbd2 Rfe8 c3 Bf8', '94.Kf2', '1/2-1/2'],
    ['e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 O-O a4 d6 c3 a6 b4 Ba7', '51...Re4', '1/2-1/2'],
    ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O h3 Bb7 d3 d5 exd5 Nxd5 Nxe5 Nd4 Nc3 Nb4', '32...Be6', '1/2-1/2'],
    ['d4 d5 c4 c6 Nc3 Nf6 e3 a6 Bd3 dxc4 Bxc4 e6 Nf3 c5 O-O b5', '33...Rc8', '1/2-1/2'],
    ['d4 Nf6 Nf3 d5 e3 e6 Bd3 c5 b3 Be7 O-O O-O Bb2 b6 dxc5 Bxc5', '52...a2', '0-1'],
    ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O b5 Bb3 Bc5 a4 Rb8 c3 d6 d4 Bb6 axb5 axb5 Na3 O-O Nxb5 Bg4', '74...Bf6', '1/2-1/2'],
    ['e4 e5 Nf3 Nc6 Bb5 Nf6 d3 Bc5 c3 O-O Bg5 h6 Bh4 Be7 O-O d6', '75.Kf6', '1-0'],
    ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 d3 b5 Bb3 d6 a3 O-O Nc3 Be6 Nd5 Nd4 Nxd4 exd4 Nxf6+ Bxf6', '34.Qe4+', '1/2-1/2'],
    ['e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 Re1 Nd6 Nxe5 Be7 Bf1 Nxe5 Rxe5 O-O', '30...Be7', '1/2-1/2'],
  ] },
  2018: { month: '2018-11', names: ['carlsen', 'caruana'], games: [
    ['e4 c5 Nf3 Nc6 Bb5 g6 Bxc6 dxc6 d3 Bg7 h3 Nf6 Nc3 Nd7 Be3 e5', '115.Ra8', '1/2-1/2'],
    ['d4 Nf6 Nf3 d5 c4 e6 Nc3 Be7 Bf4 O-O e3 c5 dxc5 Bxc5 Qc2 Nc6', '49.Rb4', '1/2-1/2'],
    ['e4 c5 Nf3 Nc6 Bb5 g6 Bxc6 dxc6 d3 Bg7 O-O Qc7 Re1 e5 a3 Nf6', '49.exf5', '1/2-1/2'],
    ['c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Bc5 O-O O-O d3 Re8', '34.Rbc1', '1/2-1/2'],
    ['e4 c5 Nf3 Nc6 Bb5 g6 O-O Bg7 Re1 e5 b4 Nxb4 Bb2 a6 a3 axb5', '34.g4+', '1/2-1/2'],
    ['e4 e5 Nf3 Nf6 Nxe5 d6 Nd3 Nxe4 Qe2 Qe7 Nf4 Nc6 Nd5 Nd4 Nxe7 Nxe2', '80...Bxh6', '1/2-1/2'],
    ['d4 Nf6 Nf3 d5 c4 e6 Nc3 Be7 Bf4 O-O e3 c5 dxc5 Bxc5 Qc2 Nc6', '40.Kf2', '1/2-1/2'],
    ['e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Nd5 Nxd5 exd5 Nb8', '38.Rg5', '1/2-1/2'],
    ['c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Bc5 O-O O-O d3 Re8', '56...Ke6', '1/2-1/2'],
    ['e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Nd5 Nxd5 exd5 Nb8', '54.Kg3', '1/2-1/2'],
    ['e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 Nc3 Nxc3 dxc3 Be7 Be3 O-O Qd2 Nd7', '55...Bc2', '1/2-1/2'],
    ['e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Nd5 Nxd5 exd5 Ne7', '31...Ra8', '1/2-1/2'],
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
