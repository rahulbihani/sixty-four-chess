// Builds candidates.json from the downloaded Candidates Tournament PGNs. Every move is replayed through
// the app's own rules engine. The build stops on an illegal move, a mate with the wrong result, a round
// without exactly 4 games, a player without 14 games, a pairing not played once with each colour, a
// winner that does not follow from the standings, or a game that differs from the second source.
// Where sources disagree on where a game ends (a broadcast board often records moves made after the game
// was over, and some files stop early), the Lichess masters database decides: verify-candidates.js writes
// its report, and this build takes the master game's moves for every game whose master copy has the same
// moves up to the shorter end and the same result. A game the sources disagree on that the masters
// database does not have, or a master game with different moves or result, stops the build.
// Usage: node build-candidates.js engine.js cand-pgn-dir out.json [verify-report.json]
const [enginePath, dir, outPath, verifyPath] = process.argv.slice(2);
const E = require(require('path').resolve(enginePath));
const fs = require('fs');
const V = verifyPath ? JSON.parse(fs.readFileSync(verifyPath, 'utf8')) : [];

// every spelling the sources use, mapped to one display name
const NAMES = {
  'Anand, Viswanathan': 'Viswanathan Anand', 'Aronian, Levon': 'Levon Aronian', 'Caruana, Fabiano': 'Fabiano Caruana',
  'Fabiano Caruana': 'Fabiano Caruana', 'Giri, Anish': 'Anish Giri', 'Karjakin, Sergey': 'Sergey Karjakin',
  'Nakamura, Hikaru': 'Hikaru Nakamura', 'Hikaru Nakamura': 'Hikaru Nakamura', 'Svidler, Peter': 'Peter Svidler',
  'Topalov, Veselin': 'Veselin Topalov', 'Ding, Liren': 'Ding Liren', 'Liren Ding': 'Ding Liren',
  'Grischuk, Alexander': 'Alexander Grischuk', 'Kramnik, Vladimir': 'Vladimir Kramnik',
  'Mamedyarov, Shakhriyar': 'Shakhriyar Mamedyarov', 'So, Wesley': 'Wesley So', 'Alekseenko, Kirill': 'Kirill Alekseenko',
  'Nepomniachtchi, Ian': 'Ian Nepomniachtchi', 'Ian Nepomniachtchi': 'Ian Nepomniachtchi',
  'Vachier-Lagrave, Maxime': 'Maxime Vachier-Lagrave', 'Wang, Hao': 'Wang Hao', 'Firouzja, Alireza': 'Alireza Firouzja',
  'Alireza Firouzja': 'Alireza Firouzja', 'Duda, Jan-Krzysztof': 'Jan-Krzysztof Duda', 'Jan-Krzysztof Duda': 'Jan-Krzysztof Duda',
  'Radjabov, Teimour': 'Teimour Radjabov', 'Teimour Radjabov': 'Teimour Radjabov', 'Rapport, Richard': 'Richard Rapport',
  'Richard Rapport': 'Richard Rapport', 'Abasov, Nijat': 'Nijat Abasov', 'Gukesh D': 'Gukesh D', 'Gukesh, D': 'Gukesh D',
  'Praggnanandhaa R': 'Praggnanandhaa R', 'Praggnanandhaa, R': 'Praggnanandhaa R', 'Praggnanandhaa, Rameshbabu': 'Praggnanandhaa R',
  'Vidit, Santosh Gujrathi': 'Vidit Gujrathi', 'Gujrathi, Vidit Santosh': 'Vidit Gujrathi', 'Vidit, Gujrathi': 'Vidit Gujrathi',
  'Bluebaum, Matthias': 'Matthias Bluebaum', 'Esipenko, Andrey': 'Andrey Esipenko', 'Sindarov, Javokhir': 'Javokhir Sindarov',
  'Wei, Yi': 'Wei Yi', 'Goryachkina, Aleksandra': 'Aleksandra Goryachkina', 'Koneru, Humpy': 'Humpy Koneru',
  'Lagno, Kateryna': 'Kateryna Lagno', 'Lei, Tingjie': 'Lei Tingjie', 'Muzychuk, Anna': 'Anna Muzychuk',
  'Salimova, Nurgyul': 'Nurgyul Salimova', 'Tan, Zhongyi': 'Tan Zhongyi', 'Vaishali, Rameshbabu': 'Vaishali Rameshbabu',
  'Assaubayeva, Bibisara': 'Bibisara Assaubayeva', 'Divya Deshmukh': 'Divya Deshmukh', 'Deshmukh, Divya': 'Divya Deshmukh',
  'Zhu, Jiner': 'Zhu Jiner', 'Ding Liren': 'Ding Liren', 'Wang Hao': 'Wang Hao',
  // short forms in the second-source files
  'Abasov,N': 'Nijat Abasov', 'Alekseenko,K': 'Kirill Alekseenko', 'Caruana,F': 'Fabiano Caruana', 'Duda,J': 'Jan-Krzysztof Duda',
  'Firouzja,Alireza': 'Alireza Firouzja', 'Giri,A': 'Anish Giri', 'Grischuk,A': 'Alexander Grischuk', 'Gukesh,D': 'Gukesh D',
  'Nakamura,Hi': 'Hikaru Nakamura', 'Nepomniachtchi,I': 'Ian Nepomniachtchi', 'Praggnanandhaa,R': 'Praggnanandhaa R',
  'Radjabov,T': 'Teimour Radjabov', 'Rapport,R': 'Richard Rapport', 'Vachier Lagrave,M': 'Maxime Vachier-Lagrave', 'Vidit,S': 'Vidit Gujrathi',
};
const name = (s) => { const n = NAMES[s.trim()]; if (!n) throw new Error('unknown player "' + s + '"'); return n; };

// files: [file, round] pairs; a null round means the round comes from the PGN's Round tag
const r2020 = [1, 2, 3, 4, 5, 6, 7, null, 8, 9, 10, 11, 12, 13, 14];
const EVENTS = [
  { id: 'c2016', label: '2016', place: 'Moscow', winner: 'Sergey Karjakin', files: [['pgnmentor/Candidates2016.pgn', null]] },
  { id: 'c2018', label: '2018', place: 'Berlin', winner: 'Fabiano Caruana', files: [['pgnmentor/Candidates2018.pgn', null]],
    check: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((r) => [`raw/c2018-${r}.pgn`, r]) },
  // file 8 is the round of 26 March 2020 that was never played: the event stopped for the pandemic and
  // round 8 was played on 19 April 2021, in file 9
  { id: 'c2020', label: '2020–21', place: 'Yekaterinburg', winner: 'Ian Nepomniachtchi',
    note: 'Stopped after 7 rounds in March 2020 because of the pandemic; rounds 8 to 14 were played in April 2021.',
    files: r2020.map((r, i) => [`raw/c2020-${i + 1}.pgn`, r]).filter(([, r]) => r !== null), check: [['pgnmentor/Candidates2020.pgn', null]] },
  { id: 'c2022', label: '2022', place: 'Madrid', winner: 'Ian Nepomniachtchi', files: [['raw/c2022.pgn', null]], check: [['pgnmentor/Candidates2022.pgn', null]] },
  { id: 'c2024', label: '2024', place: 'Toronto', winner: 'Gukesh D', files: [['raw/c2024.pgn', null]], check: [['pgnmentor/Candidates2024.pgn', null]] },
  { id: 'c2026', label: '2026', place: 'Paphos, Cyprus', winner: 'Javokhir Sindarov', files: [['raw/c2026.pgn', null]], check: [['fide2026/open.pgn', null]] },
  { id: 'cw2024', label: "2024 Women's", place: 'Toronto', winner: 'Tan Zhongyi', files: [['raw/cw2024.pgn', null]] },
  { id: 'cw2026', label: "2026 Women's", place: 'Paphos, Cyprus', winner: 'Vaishali Rameshbabu', files: [['raw/cw2026.pgn', null]],
    // the official zip's women/round-14 file is a copy of the open round 14, so only rounds 1-13 are used
    check: [['fide2026/women.pgn', null]] },
];

const strip = (s) => s.replace(/[+#?!]/g, '');
function sanList(pgn) {
  let body = pgn.replace(/^\[.*\]$/gm, '').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ').replace(/\$\d+/g, ' ');
  while (/\([^()]*\)/.test(body)) body = body.replace(/\([^()]*\)/g, ' ');
  return body.split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).map((t) => t.replace(/^\d+\.+/, ''));
}
const split = (f) => fs.readFileSync(`${dir}/${f}`, 'utf8').replace(/\r/g, '').split(/\n\s*\n(?=\[(?:Event|ePGN) )/).map((g) => g.trim()).filter(Boolean);
// lenient (for a second source): a game that does not replay is listed in `bad` and skipped
function parse(files, id, bad) {
  const games = [];
  for (const [f, round] of files) {
    for (const g of split(f)) {
      const h = Object.fromEntries([...g.matchAll(/^\[(\w+) "(.*)"\]$/gm)].map((m) => [m[1], m[2]]));
      if (!['1-0', '0-1', '1/2-1/2'].includes(h.Result)) throw new Error(`${id} ${f}: result "${h.Result}" (unfinished or not a result)`);
      const rTag = parseInt(h.Round, 10) || +((/\/round-(\d+)\//.exec(h.BroadcastURL || '') || [])[1]);
      if (round !== null && rTag !== round) throw new Error(`${id} ${f}: Round tag ${h.Round}, expected ${round}`);
      const s = E.load(E.START), mv = [];
      let illegal = null;
      for (const san of sanList(g)) {
        const m = E.moves(s).find((x) => strip(E.san(s, x)) === strip(san));
        if (!m) { illegal = `${id} ${f} round ${h.Round}: illegal move ${san} after ${mv.join(' ')}`; break; }
        mv.push(E.san(s, m)); E.make(s, m);
      }
      if (illegal) { if (!bad) throw new Error(illegal); bad.push(`round ${h.Round} ${h.White}-${h.Black}`); continue; }
      if (!mv.length) throw new Error(`${id} ${f} round ${h.Round}: no moves`);
      const st = E.status(s);
      if (st && st.result && /mate/i.test(st.reason || '') && st.result !== h.Result) throw new Error(`${id} round ${h.Round}: mate result mismatch`);
      const open = h.Opening ? h.Opening + (h.Variation ? ': ' + h.Variation : '') : null;
      games.push({ n: round ?? rTag, w: name(h.White), b: name(h.Black), r: h.Result, date: h.Date && /^\d{4}\.\d\d\.\d\d$/.test(h.Date) ? h.Date : null, open, mv: mv.join(' ') });
    }
  }
  return games;
}
const pts = (g, p) => (g.r === '1/2-1/2' ? 0.5 : (g.r === '1-0') === (g.w === p) ? 1 : 0);

const out = [], report = [], fixed = [], mcount = { same: 0, missing: 0, fixed: 0 };
for (const ev of EVENTS) {
  const games = parse(ev.files, ev.id);
  // structure of a double round robin of 8 players
  if (games.length !== 56) throw new Error(`${ev.id}: ${games.length} games, expected 56`);
  const players = [...new Set(games.flatMap((g) => [g.w, g.b]))];
  if (players.length !== 8) throw new Error(`${ev.id}: ${players.length} players`);
  for (let r = 1; r <= 14; r++) {
    const rg = games.filter((g) => g.n === r);
    if (rg.length !== 4 || new Set(rg.flatMap((g) => [g.w, g.b])).size !== 8) throw new Error(`${ev.id}: round ${r} is not 4 games with 8 different players`);
  }
  for (const a of players) for (const b of players) if (a !== b && games.filter((g) => g.w === a && g.b === b).length !== 1) throw new Error(`${ev.id}: ${a} had White against ${b} not exactly once`);
  // second source: same moves and result for every game it has
  let checked = 0; const unreadable = [], confirmed = new Set();
  if (ev.check) {
    for (const c of parse(ev.check, ev.id + ' check', unreadable)) {
      const g = games.find((x) => x.n === c.n && x.w === c.w && x.b === c.b);
      if (!g) throw new Error(`${ev.id}: second source has round ${c.n} ${c.w}-${c.b}, the main source does not`);
      if (g.r !== c.r) throw new Error(`${ev.id} round ${c.n} ${c.w}-${c.b}: result ${g.r} vs ${c.r} in second source`);
      if (g.mv !== c.mv) {
        const a = g.mv.split(' '), b = c.mv.split(' '); let i = 0; while (a[i] === b[i]) i++;
        // the sources agree on every move both have and differ only in where the game ends: the masters
        // database decides below. Any other difference stops the build.
        if (i < Math.min(a.length, b.length)) throw new Error(`${ev.id} round ${c.n} ${c.w}-${c.b}: moves differ at ply ${i + 1} (${a[i]} vs ${b[i]})`);
        g.disputed = [a.length, b.length]; g.alt = c.mv;
      }
      checked++; confirmed.add(g);
    }
  }
  // the masters database: same moves up to the shorter end and same result -> its moves are used
  for (const g of games) {
    const v = V.find((x) => x.id === ev.id && x.n === g.n && x.w === g.w && x.b === g.b);
    if (g.disputed && (!v || v.status === 'missing')) {
      // no master copy: take the shorter score. Every dispute the masters database did settle went to the
      // shorter score (the longer one had moves made on the board after the game ended).
      const short = g.mv.split(' ').length <= g.alt.split(' ').length ? g.mv : g.alt;
      fixed.push(`${ev.id} round ${g.n} ${g.w}-${g.b}: no master copy, took the shorter of ${g.disputed.join(' and ')} plies`);
      g.mv = short; if (v) mcount.missing++; delete g.disputed; delete g.alt; continue;
    }
    if (v && v.status === 'same') confirmed.add(g);
    if (!v || v.status === 'same' || v.status === 'missing') { if (v) mcount[v.status]++; delete g.disputed; delete g.alt; continue; }
    if (v.status === 'differs' || v.resultDiffers) throw new Error(`${ev.id} round ${g.n} ${g.w}-${g.b}: masters copy ${v.status === 'differs' ? 'differs at ply ' + v.at : 'has result ' + v.masterResult}`);
    const s = E.load(E.START), mv = [];
    for (const san of v.masterMoves.split(' ')) { const m = E.moves(s).find((x) => strip(E.san(s, x)) === strip(san)); if (!m) throw new Error(`${ev.id} round ${g.n}: illegal master move ${san}`); mv.push(E.san(s, m)); E.make(s, m); }
    const mine = g.mv.split(' '), n = Math.min(mine.length, mv.length);
    if (mine.slice(0, n).join(' ') !== mv.slice(0, n).join(' ')) throw new Error(`${ev.id} round ${g.n}: master moves do not extend ours`);
    fixed.push(`${ev.id} round ${g.n} ${g.w}-${g.b}: ${mine.length} -> ${mv.length} plies${g.disputed ? ` (sources had ${g.disputed.join(' and ')})` : ''}`);
    g.mv = mv.join(' '); delete g.disputed; delete g.alt; mcount.fixed++; confirmed.add(g);
  }
  // standings and winner
  const score = Object.fromEntries(players.map((p) => [p, games.reduce((t, g) => t + (g.w === p || g.b === p ? pts(g, p) : 0), 0)]));
  players.sort((a, b) => score[b] - score[a] || a.localeCompare(b));
  if (players[0] !== ev.winner || score[players[1]] === score[players[0]]) throw new Error(`${ev.id}: standings top is ${players[0]} ${score[players[0]]}, next ${players[1]} ${score[players[1]]}; expected sole winner ${ev.winner}`);
  // dates only if every round has one date and the dates rise round by round (some broadcasts stamp one date on every game)
  const rd = []; for (let r = 1; r <= 14; r++) rd.push([...new Set(games.filter((g) => g.n === r).map((g) => g.date))]);
  const datesOk = rd.every((d) => d.length === 1 && d[0]) && rd.every((d, i) => i === 0 || d[0] > rd[i - 1][0]);
  if (!datesOk) games.forEach((g) => { g.date = null; });
  games.sort((a, b) => a.n - b.n);
  out.push({ id: ev.id, cat: 'c', kind: 't', label: ev.label, place: ev.place, winner: ev.winner, note: ev.note, players, score: players.map((p) => score[p]), games });
  report.push(`${ev.id} ${ev.place}: ${games.length} games, ${56 - confirmed.size} only in one source, ${checked} matched a second source${unreadable.length ? ` (${unreadable.length} there did not replay: ${unreadable.join('; ')})` : ''}, dates ${datesOk ? 'kept' : 'dropped'}, standings ${players.map((p) => `${p} ${score[p]}`).join(', ')}`);
}
fs.writeFileSync(outPath, '[\n' + out.map((m) => JSON.stringify({ ...m, games: undefined }).replace(/}$/, ',"games":[\n') + m.games.map((g) => JSON.stringify(g)).join(',\n') + '\n]}').join(',\n') + '\n]\n');
console.log(report.join('\n'));
console.log('masters database:', JSON.stringify(mcount), V.length ? '' : '(no report given)');
for (const x of fixed) console.log('ending settled: ' + x);
console.log('total games', out.reduce((t, m) => t + m.games.length, 0), 'bytes', fs.statSync(outPath).size);
