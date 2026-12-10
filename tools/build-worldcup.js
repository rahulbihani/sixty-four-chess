// Builds the World Cup files: worldcup.json (one small entry per World Cup) and wc/<id>.json (its games).
// Every move is replayed through the app's own rules engine. Players are matched across sources by FIDE ID.
// The build stops on an illegal move in the main source, a mate with the wrong result, a game that a second
// source has with other moves or another result, or a knockout that does not add up: a player who lost a
// match must not play a later round (except the semi-final losers in the match for 3rd place), and the
// winner of the final must be the known winner. A forfeit (a decisive result with no move or one move) counts
// in its match's score but is not in the output, since there is nothing to replay.
// Usage: node build-worldcup.js engine.js wc-pgn-dir out-dir [event ...]  (with events named, only those are built)
const [enginePath, dir, outDir, ...only] = process.argv.slice(2);
// results settled by the Lichess masters database where the sources disagree (tools/wc-results.json:
// { "<event>|<round>|<game>|<white id>|<black id>": { "r": "0-1", "by": "masters <id>" } })
const RESULTS = (() => { try { return JSON.parse(require('fs').readFileSync(require('path').join(dir, '..', 'wc-results.json'), 'utf8')); } catch (e) { return {}; } })();
const E = require(require('path').resolve(enginePath));
const fs = require('fs');

// tiebreak speeds by game number in a match, from game 3 on (classical games are 1 and 2); games after the
// list are sudden-death blitz games, played one at a time until one is won. The formats follow the games
// played: 2021 ends in one armageddon game; 2023 has two blitz games, then sudden death; 2025 four blitz games
// (5+3 and 3+2, named so in the Lichess broadcast), then sudden death.
const TB2021 = ['rapid', 'rapid', 'rapid', 'rapid', 'blitz', 'blitz', 'armageddon'];
const TB2023 = ['rapid', 'rapid', 'rapid', 'rapid', 'blitz', 'blitz'];
const TB2025 = ['rapid', 'rapid', 'rapid', 'rapid', 'blitz', 'blitz', 'blitz', 'blitz'];
const EVENTS = [
  { id: 'wc2021', label: '2021', place: 'Sochi', winner: 'Duda', tb: TB2021, main: ['ccarchive/cc2021.pgn'], check: ['pgnmentor/WorldCup2021.pgn'] },
  { id: 'wc2023', label: '2023', place: 'Baku', winner: 'Carlsen', tb: TB2023, main: ['ccarchive/cc2023.pgn'], check: ['lichess/wc2023.pgn', 'pgnmentor/WorldCup2023.pgn'] },
  { id: 'wc2025', label: '2025', place: 'Goa', winner: 'Sindarov', tb: TB2025, main: ['ccarchive/cc2025.pgn'], check: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `lichess/wc2025-${i}.pgn`) },
  { id: 'ww2021', label: "2021 Women's", place: 'Sochi', winner: 'Kosteniuk', tb: TB2021, main: ['lichess/ww2021.pgn'] },
  { id: 'ww2023', label: "2023 Women's", place: 'Baku', winner: 'Goryachkina', tb: TB2023, main: ['lichess/ww2023.pgn'] },
  { id: 'ww2025', label: "2025 Women's", place: 'Batumi', winner: 'Deshmukh', tb: TB2025, main: [1, 2, 3, 4, 5, 6, 7].map((i) => `lichess/ww2025-${i}.pgn`) },
];

const strip = (s) => s.replace(/[+#?!]/g, '');
function sanList(pgn) {
  let body = pgn.replace(/^\[.*\]$/gm, '').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ').replace(/\$\d+/g, ' ');
  while (/\([^()]*\)/.test(body)) body = body.replace(/\([^()]*\)/g, ' ');
  return body.split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).map((t) => t.replace(/^\d+\.+/, ''));
}
const split = (f) => fs.readFileSync(`${dir}/${f}`, 'utf8').replace(/\r/g, '').split(/\n\s*\n(?=\[(?:Event|ePGN) )/).map((g) => g.trim()).filter(Boolean);
// round and game number in the match: "3.2" (round 3, game 2), or "3.2.1" in some broadcasts (round 3, match 2, game 1)
function roundGame(h) {
  const parts = (h.Round || '').split('.').map(Number);
  if (parts.length === 3) return [parts[0], parts[2]];
  if (parts.length === 2) return parts;
  return [NaN, NaN];
}
// Names are shown as "Surname, Given". FIDE's own "Van Zyl Charlize (RSA)" (surname first, no comma) loses
// the country here; where the surname ends is found later (see spell)
const FIDE_STYLE = new Set();
const clean = (n) => {
  n = n.replace(/\s+/g, ' ').trim();
  const fide = /^(.*?) \([A-Z]{3}\)$/.exec(n);
  if (fide) { n = fide[1]; if (!n.includes(',')) FIDE_STYLE.add(n); }
  return n.replace(/\s*,\s*/, ', ');
};
const letters = (n) => n.toLowerCase().replace(/[^a-z]/g, '');
// names that no source spells as "Surname, Given"
const FIX = Object.fromEntries([
  ['Deshmukh, Divya', 'Divya Deshmukh'], ['Agrawal, Vantika', 'Vantika Agrawal'], ['Vaishali, Rameshbabu', 'Vaishali R'],
  ['Dronavalli, Harika', 'Harika, Dronavalli'], ['Al Maamari, Wafia Darwish', 'Al Maamari Wafia Darwish'],
  ['Forgas Moreno, Yaniela', 'Forgas Moreno Yaniela'], ['Van Zyl, Charlize', 'Van Zyl Charlize'], ['Banh, Gia Huy', 'Banh Gia Huy'], ['Lalit Babu, M R', 'Lalit Babu M R'],
].map(([to, from]) => [letters(from), to]));
// Lichess broadcasts: the round and the game come from the broadcast's address, as "round-3-game-1" or
// "round-3-day-1", "round-3-tiebreaks" (all tiebreak games of round 3, in the order they were played),
// or a broadcast per round ("...-round-3", "...-quarterfinals") with "game-1", "tiebreak-2-rapid-1",
// "tiebreak-2-game-1" or "sudden-death". Returns [stage, game number or null when only the order tells].
function lichessRoundGame(h) {
  const u = /broadcast\/([^/]+)\/([^/]+)/.exec(h.GameURL || h.BroadcastURL || '');
  if (!u) return [null, null];
  const stageRe = /(round-\d+|quarterfinals|semifinals|finals)/;
  let stage, rest;
  const t = new RegExp(`-${stageRe.source}$`).exec(u[1]);
  if (t) { stage = t[1]; rest = u[2]; } else { const r = new RegExp(`^${stageRe.source}-(.*)$`).exec(u[2]); if (!r) return [null, null]; stage = r[1]; rest = r[2]; }
  let m;
  if ((m = /^(?:game|day)-([12])$/.exec(rest))) return [stage, +m[1]];
  if ((m = /^tiebreak-(\d+)-(?:rapid|blitz|game)-([12])$/.exec(rest))) return [stage, 2 + 2 * (m[1] - 1) + +m[2]];
  if (rest === 'tiebreaks' || rest === 'sudden-death') return [stage, null];
  return [null, null];
}
const nameId = (n) => 'n:' + clean(n).toLowerCase().replace(/[^a-z]/g, '');

function parse(files, id, lenient) {
  const games = [], bad = [], pending = [], seen = new Set();
  for (const f of files) {
    for (const g of split(f)) {
      const h = Object.fromEntries([...g.matchAll(/^\[(\w+) "(.*)"\]$/gm)].map((m) => [m[1], m[2]]));
      const sans = sanList(g);
      if (!sans.length && !/^(1-0|0-1|1\/2-1\/2)$/.test(h.Result)) continue; // unplayed
      if (!['1-0', '0-1', '1/2-1/2'].includes(h.Result)) { if (lenient) { bad.push(`${h.Round} unfinished`); continue; } throw new Error(`${id} ${f} round ${h.Round}: result "${h.Result}"`); }
      const lichess = f.startsWith('lichess/');
      let [n, gn] = lichess ? lichessRoundGame(h) : roundGame(h);
      if (lichess ? !n : !(n > 0 && gn > 0)) throw new Error(`${id} ${f}: cannot read round "${h.Round}" ${h.GameURL || ''}`);
      // players by FIDE ID; the 2021 Women's broadcast has none, and its players are told apart by name
      const wid = /^\d+$/.test(h.WhiteFideId || '') ? h.WhiteFideId : lichess && !h.WhiteFideId ? nameId(h.White) : null;
      const bid = /^\d+$/.test(h.BlackFideId || '') ? h.BlackFideId : lichess && !h.BlackFideId ? nameId(h.Black) : null;
      if (!wid || !bid) throw new Error(`${id} ${f} round ${h.Round}: missing FIDE ID`);
      const date = lichess ? null : /^\d{4}\.\d\d\.\d\d$/.test(h.Date || '') ? h.Date : null; // Lichess dates are often the broadcast's first day
      if (!sans.length && h.Result === '1/2-1/2') { // a drawn game whose moves are missing: settled from a second source
        if (lenient) { bad.push(`${h.Round} no moves`); continue; }
        games.push({ n, gn, wid, bid, wn: clean(h.White), bn: clean(h.Black), r: h.Result, date, broken: 'no moves', mv: '' });
        continue;
      }
      if (sans.length < 2 && h.Result !== '1/2-1/2') { games.push({ n, gn, wid, bid, wn: clean(h.White), bn: clean(h.Black), r: h.Result, ff: true, mv: '' }); continue; } // forfeit
      const s = E.load(E.START), mv = [];
      let illegal = null;
      for (const san of sans) {
        const m = E.moves(s).find((x) => strip(E.san(s, x)) === strip(san));
        if (!m) { illegal = `round ${h.Round} ${h.White}-${h.Black}: illegal ${san} after ${mv.length} plies`; break; }
        mv.push(E.san(s, m)); E.make(s, m);
      }
      if (illegal) {
        if (lenient) { bad.push(illegal); continue; }
        // a broadcast board error in the main source: kept with the moves before it, to be settled from the
        // masters database or a second source (see below)
        games.push({ n, gn, wid, bid, wn: clean(h.White), bn: clean(h.Black), r: h.Result, date, broken: illegal, mv: mv.join(' ') });
        continue;
      }
      const st = E.status(s);
      if (st && st.result && /mate/i.test(st.reason || '') && st.result !== h.Result) throw new Error(`${id} round ${h.Round}: mate result mismatch`);
      // a broadcast sometimes has the same game twice (a second board feed): kept once
      const dup = `${n}|${wid}|${bid}|${h.Result}|${mv.join(' ')}`;
      if (seen.has(dup)) { bad.push(`round ${h.Round} ${h.White}-${h.Black}: the same game twice`); continue; }
      seen.add(dup);
      games.push({ n, gn, wid, bid, wn: clean(h.White), bn: clean(h.Black), r: h.Result, date, open: h.Opening ? h.Opening + (h.Variation ? ': ' + h.Variation : '') : null, mv: mv.join(' ') });
    }
  }
  // Lichess stages: "round-N" is round N; the quarter-finals, semi-finals and finals follow the last numbered round
  if (games.some((g) => typeof g.n === 'string')) {
    const nums = games.filter((g) => /^round-/.test(g.n)).map((g) => +g.n.slice(6)), top = nums.length ? Math.max(...nums) : 0;
    const has = (x) => games.some((g) => g.n === x), qf = top + 1, sf = qf + (has('quarterfinals') ? 1 : 0), fin = sf + (has('semifinals') ? 1 : 0);
    for (const g of games) g.n = /^round-/.test(g.n) ? +g.n.slice(6) : { quarterfinals: qf, semifinals: sf, finals: fin }[g.n];
    // games known only by their order (tiebreaks, sudden death) come after the numbered games of their match, in file order
    const pair = (g) => `${g.n}|${[g.wid, g.bid].sort().join('-')}`, top2 = new Map();
    for (const g of games) if (g.gn) top2.set(pair(g), Math.max(top2.get(pair(g)) || 0, g.gn));
    for (const g of games) if (!g.gn) { const t = (top2.get(pair(g)) || 0) + 1; g.gn = t; top2.set(pair(g), t); }
  }
  return { games, bad };
}
const key = (g) => `${g.n}|${g.gn}|${g.wid}|${g.bid}`;
const pts = (g, id) => (g.r === '1/2-1/2' ? 0.5 : (g.r === '1-0') === (g.wid === id) ? 1 : 0);

// "Surname, Given" names by FIDE ID, from every file
const COMMA = {};
for (const f of [...new Set(EVENTS.flatMap((e) => [...e.main, ...(e.check || [])]))]) {
  for (const g of split(f)) {
    for (const c of ['White', 'Black']) {
      const n = (new RegExp(`^\\[${c} "(.*)"\\]$`, 'm').exec(g) || [])[1], id = (new RegExp(`^\\[${c}FideId "(\\d+)"\\]$`, 'm').exec(g) || [])[1];
      if (n && n.includes(',')) { if (id && !COMMA[id]) COMMA[id] = clean(n); if (!COMMA[letters(n)]) COMMA[letters(n)] = clean(n); }
    }
  }
}
fs.mkdirSync(`${outDir}/wc`, { recursive: true });
const index = [], report = [], unresolved = [], todo = [];
let masterSame = 0;
for (const ev of EVENTS.filter((x) => !only.length || only.includes(x.id))) {
  const { games, bad: dups } = parse(ev.main, ev.id, false);
  const seen = new Set();
  for (const g of games) { if (seen.has(key(g))) throw new Error(`${ev.id}: game ${key(g)} twice`); seen.add(key(g)); }
  // second sources. A game is confirmed when another source has the same moves and result. A game that
  // differs and that no source confirms is settled by tools/wc-results.json (written by settle-worldcup.js
  // from the Lichess masters database); without an entry there the build stops and lists it.
  const confirmed = new Set(), notes = [], differ = new Map(), settled = [];
  // a broadcast split into one file per round is read as one source, so that its stages can be numbered
  const lich = (ev.check || []).filter((f) => f.startsWith('lichess/')), groups = (ev.check || []).filter((f) => !f.startsWith('lichess/')).map((f) => [f]);
  if (lich.length) groups.push(lich);
  for (const fs_ of groups) {
    const f = fs_.length > 1 ? fs_[0].replace(/-\d+\.pgn$/, '-*.pgn') : fs_[0];
    const { games: other, bad } = parse(fs_, ev.id + ' check ' + f, true);
    // a check game is the same game as a main one when the round and the players with their colours are the
    // same and the moves agree; failing that, the game of the same players with the longest common start
    // (at least 8 plies) is taken as the same game. Game numbers are not compared: the sources number
    // tiebreak games differently.
    let m = 0, extra = 0;
    const byPair = new Map();
    for (const g of games) { const k = `${g.n}|${g.wid}|${g.bid}`; if (!byPair.has(k)) byPair.set(k, []); byPair.get(k).push(g); }
    const common = (a, b) => { const x = a.split(' '), y = b.split(' '); let i = 0; while (i < x.length && i < y.length && strip(x[i]) === strip(y[i])) i++; return i; };
    for (const c of other) {
      const cands = byPair.get(`${c.n}|${c.wid}|${c.bid}`) || [];
      let g = cands.find((x) => x.mv === c.mv && x.r === c.r && !confirmed.has(x)) || cands.find((x) => x.mv === c.mv && x.r === c.r);
      if (!g && !c.ff) { const empty = cands.filter((x) => x.broken && !x.mv && x.r === c.r); if (empty.length === 1) g = empty[0]; }
      if (!g && !c.ff) { let best = 0; for (const x of cands) { const k = x.ff ? 0 : common(x.mv, c.mv); if (k > best) { best = k; g = x; } } if (best < Math.min(8, c.mv.split(' ').length)) g = null; }
      if (!g) { extra++; continue; }
      if (g.ff && c.ff && g.r === c.r) { m++; confirmed.add(g); continue; } // the same forfeit
      if (g.r === c.r && g.mv === c.mv) { m++; confirmed.add(g); continue; }
      if (!differ.has(g)) differ.set(g, []);
      differ.get(g).push({ f, r: c.r, mv: c.mv });
    }
    notes.push(`${f}: ${m} same, ${other.length - m - extra} differ${extra ? `, ${extra} not in the main source` : ''}${bad.length ? `, ${bad.length} unreadable` : ''}`);
  }
  for (const g of games) if (g.broken && !differ.has(g)) differ.set(g, []);
  for (const [g, alts] of differ) {
    if (confirmed.has(g) && !g.broken) continue; // another source agrees with the main one
    const o = RESULTS[`${ev.id}|${key(g)}`];
    if (!o) { unresolved.push({ event: ev.id, key: key(g), w: g.wn, b: g.bn, year: (g.date || ev.label).slice(0, 4), versions: [{ f: ev.main[0], r: g.r, mv: g.mv, broken: g.broken }, ...alts] }); continue; }
    const before = `${g.r}, ${g.mv.split(' ').length} plies${g.broken ? ' (illegal move after them)' : ''}`;
    if (o.drop) { g.ff = true; g.mv = ''; settled.push(`${key(g)} ${g.wn}-${g.bn}: left out, ${g.r} counted (${o.by})`); continue; }
    if (g.broken && !o.mv) throw new Error(`${ev.id} ${key(g)}: a settled broken game needs moves or drop`);
    delete g.broken;
    if (o.mv) {
      const s2 = E.load(E.START), mv = [];
      for (const san of o.mv.split(' ')) { const m = E.moves(s2).find((x) => strip(E.san(s2, x)) === strip(san)); if (!m) throw new Error(`${ev.id} ${key(g)}: illegal settled move ${san}`); mv.push(E.san(s2, m)); E.make(s2, m); }
      g.mv = mv.join(' ');
    }
    if (o.r) g.r = o.r;
    settled.push(`${key(g)} ${g.wn}-${g.bn}: ${before} -> ${g.r}, ${g.mv.split(' ').length} plies (${o.by})`);
  }
  // games that only one source has: the classical ones are compared with the Lichess masters database by
  // settle-worldcup.js (run with WC_TODO=1 to list them); a master copy found there is used
  for (const g of games) {
    if (g.ff || confirmed.has(g) || differ.has(g)) continue;
    const o = RESULTS[`${ev.id}|${key(g)}`];
    if (!o) { if (process.env.WC_TODO && g.gn <= 2) todo.push({ event: ev.id, key: key(g), w: g.wn, b: g.bn, year: (g.date || ev.label).slice(0, 4), only: true, versions: [{ f: ev.main[0], r: g.r, mv: g.mv }] }); continue; }
    if (!o.mv) continue; // no master copy
    const before = `${g.r}, ${g.mv.split(' ').length} plies`, s2 = E.load(E.START), mv = [];
    for (const san of o.mv.split(' ')) { const m = E.moves(s2).find((x) => strip(E.san(s2, x)) === strip(san)); if (!m) throw new Error(`${ev.id} ${key(g)}: illegal master move ${san}`); mv.push(E.san(s2, m)); E.make(s2, m); }
    if (mv.join(' ') === g.mv && (o.r || g.r) === g.r) { masterSame++; continue; }
    g.mv = mv.join(' '); if (o.r) g.r = o.r;
    settled.push(`${key(g)} ${g.wn}-${g.bn}: ${before} -> ${g.r}, ${g.mv.split(' ').length} plies (${o.by})`);
  }
  if (unresolved.length) continue; // results must be settled first (see the end)
  // players and names, by FIDE ID (the main source's spelling, or a "Surname, Given" spelling of the same
  // player from any other file when the main source has the name without a comma)
  const name = {};
  for (const g of games) { name[g.wid] = name[g.wid] || g.wn; name[g.bid] = name[g.bid] || g.bn; }
  const spell = (n, id) => FIX[letters(n)] || (n.includes(',') ? n : COMMA[id] || COMMA[letters(n)] || (FIDE_STYLE.has(n) ? n.replace(' ', ', ') : n));
  for (const id of Object.keys(name)) name[id] = spell(name[id], id);
  // matches: games in a round between the same two players, in game order
  const R = Math.max(...games.map((g) => g.n));
  const matches = new Map();
  for (const g of games) {
    const k = `${g.n}|${[g.wid, g.bid].sort().join('-')}`;
    if (!matches.has(k)) matches.set(k, { n: g.n, ids: [g.wid, g.bid].sort(), games: [] });
    matches.get(k).games.push(g);
  }
  const problems = [];
  for (const m of matches.values()) {
    m.games.sort((a, b) => a.gn - b.gn);
    m.games.forEach((g, i) => { if (g.gn !== i + 1) throw new Error(`${ev.id} round ${m.n} ${name[m.ids[0]]}-${name[m.ids[1]]}: game numbers ${m.games.map((x) => x.gn).join(',')}`); });
    const [a, b] = m.ids, sa = m.games.reduce((t, g) => t + pts(g, a), 0), sb = m.games.reduce((t, g) => t + pts(g, b), 0);
    const last = m.games[m.games.length - 1];
    // a level match is decided by an armageddon game (2021), where a draw counts as a win for Black
    m.winner = sa > sb ? a : sb > sa ? b : last.r === '1/2-1/2' && ev.tb[last.gn - 3] === 'armageddon' ? last.bid : null;
    m.score = [sa, sb];
    if (!m.winner) throw new Error(`${ev.id} round ${m.n} ${name[a]}-${name[b]}: no winner from the games (${sa}-${sb})`);
    m.loser = m.winner === a ? b : a;
    for (const g of m.games) if (g.gn > 2) g.tb = ev.tb[g.gn - 3] || 'sudden death';
    // the match ends with its deciding game: no game after an armageddon, and in sudden death every game but the last is drawn
    if (m.games.some((g) => g.tb === 'armageddon' && g !== last)) throw new Error(`${ev.id} round ${m.n} ${name[a]}-${name[b]}: games after the armageddon`);
    // a match stops once it is decided: after each pair of games (and each single sudden-death game) that
    // leaves one player ahead, no more games follow
    {
      const pairs = 2 + ev.tb.filter((t) => t !== 'armageddon').length; // games played in pairs
      let x = 0, y = 0;
      m.games.forEach((g, i) => {
        x += pts(g, a); y += pts(g, b);
        const end = g.gn <= pairs ? g.gn % 2 === 0 : true;
        if (end && x !== y && i < m.games.length - 1) problems.push(`${ev.id} round ${m.n} ${name[a]}-${name[b]}: ${m.games.length - i - 1} game(s) after the match was decided at game ${g.gn} (${x}-${y}); results ${m.games.map((z) => z.r).join(', ')}`);
      });
    }
    const sd = m.games.filter((g) => g.tb === 'sudden death');
    if (sd.length && (last.r === '1/2-1/2' || sd.slice(0, -1).some((g) => g.r !== '1/2-1/2'))) throw new Error(`${ev.id} round ${m.n} ${name[a]}-${name[b]}: sudden-death games do not add up (${sd.map((g) => g.r).join(', ')})`);
  }
  if (problems.length) throw new Error(problems.join('\n'));
  // knockout structure
  const all = [...matches.values()];
  const playersIn = (r) => new Set(all.filter((m) => m.n === r).flatMap((m) => m.ids));
  const sfLosers = new Set(all.filter((m) => m.n === R - 1).map((m) => m.loser));
  for (const m of all.filter((x) => x.n < R)) {
    for (let r = m.n + 1; r <= R; r++) {
      if (playersIn(r).has(m.loser) && !(r === R && m.n === R - 1)) throw new Error(`${ev.id}: ${name[m.loser]} lost in round ${m.n} but plays round ${r}`);
    }
  }
  const finals = all.filter((m) => m.n === R), final = finals.find((m) => !m.ids.some((x) => sfLosers.has(x)));
  if (!final) throw new Error(`${ev.id}: no final found in round ${R}`);
  const third = finals.find((m) => m !== final);
  if (!name[final.winner].toLowerCase().includes(ev.winner.toLowerCase())) throw new Error(`${ev.id}: the final was won by ${name[final.winner]}, expected ${ev.winner}`);
  for (const m of all.filter((x) => x.n === R - 1)) if (!final.ids.includes(m.winner)) throw new Error(`${ev.id}: semi-final winner ${name[m.winner]} is not in the final`);
  // output
  const out = [], mout = [];
  for (const m of all.sort((a, b) => a.n - b.n || (b === final) - (a === final) || name[a.ids[0]].localeCompare(name[b.ids[0]]))) {
    // each match: its players (the winner first), the score with forfeits counted, and whether one was forfeited
    const wi = m.ids.indexOf(m.winner);
    mout.push({ n: m.n, p: [name[m.winner], name[m.loser]], s: [m.score[wi], m.score[1 - wi]], ff: m.games.some((g) => g.ff) || undefined });
    for (const g of m.games.filter((x) => !x.ff)) out.push({ n: g.n, gn: g.gn, tb: g.tb, w: name[g.wid], b: name[g.bid], r: g.r, date: g.date, open: g.open, mv: g.mv });
  }
  const cl = (m) => m.games.filter((g) => g.gn <= 2), sc = (m, gs, id) => gs.reduce((t, g) => t + pts(g, id), 0);
  const fw = final.winner, fl = final.loser;
  const finalLine = { w: name[fw], l: name[fl], cl: [sc(final, cl(final), fw), sc(final, cl(final), fl)], tb: final.games.length > 2 ? [sc(final, final.games.filter((g) => g.gn > 2), fw), sc(final, final.games.filter((g) => g.gn > 2), fl)] : null };
  const players = new Set(all.flatMap((m) => m.ids)).size;
  fs.writeFileSync(`${outDir}/wc/${ev.id}.json`, '{"matches":[\n' + mout.map((x) => JSON.stringify(x)).join(',\n') + '\n],\n"games":[\n' + out.map((g) => JSON.stringify(g)).join(',\n') + '\n]}\n');
  index.push({ id: ev.id, cat: 'k', kind: 'k', label: ev.label, place: ev.place, file: `wc/${ev.id}.json`, rounds: R, players, count: out.length, final: finalLine, third: third ? name[third.winner] : undefined });
  report.push(`${ev.id} ${ev.place}: ${out.length} games, ${players} players, ${R} rounds, ${matches.size} matches; final ${name[fw]} beat ${name[fl]} ${finalLine.cl.join('-')}${finalLine.tb ? ' then ' + finalLine.tb.join('-') : ''}${third ? `; 3rd ${name[third.winner]}` : ''}; checks: ${notes.join('; ') || 'none'}; only in the main source ${out.length - [...confirmed].filter((g) => !g.ff).length - settled.length}${games.some((g) => g.ff) ? `; forfeits ${games.filter((g) => g.ff).length}` : ''}${dups.length ? `; duplicates dropped ${dups.length}` : ''}`);
  for (const x of dups) report.push(`  dropped: ${x}`);
  for (const x of settled) report.push(`  settled: ${x}`);
  if (masterSame) report.push(`  ${masterSame} single-source games are the same in the masters database`); masterSame = 0;
}
if (process.env.WC_TODO) { fs.writeFileSync(`${outDir}/wc-todo.json`, JSON.stringify(todo, null, 1)); console.error(`${todo.length} single-source classical games listed in ${outDir}/wc-todo.json`); }
const seenU = new Set(), uniq = unresolved.filter((u) => !seenU.has(u.event + u.key) && seenU.add(u.event + u.key));
if (uniq.length) {
  fs.writeFileSync(`${outDir}/wc-disputes.json`, JSON.stringify(uniq, null, 1));
  console.error(`${uniq.length} results differ between sources and are not settled yet: see ${outDir}/wc-disputes.json (run settle-worldcup.js, then build again)`);
  process.exit(3);
}
fs.writeFileSync(`${outDir}/worldcup.json`, JSON.stringify(index, null, 1) + '\n');
console.log(report.join('\n'));
