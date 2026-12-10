Rebuilding masters.json (not published; kept for refreshing the games)

1. Re-download the live 2026 match from Lichess (broadcast id qfkdt8mn):
   curl -s -o tools/wcc-pgn/wcc2026.pgn https://lichess.org/api/broadcast/qfkdt8mn.pgn
2. Rebuild and re-check every move:
   node tools/build-masters.js engine.js tools/wcc-pgn tools/wwcc-pgn masters.json
   (2026 has no fixed game count, so new finished games are picked up; edit its note date in build-masters.js.
   The build also stops if a recorded winner or tiebreak score does not follow from the games.)

Open championship sources: 2021, 2023, 2024, 2026 from Lichess broadcasts; 2016 and 2018 (classical and
rapid tiebreaks) from the Lichess masters database, found with find-masters.js / find-rapid.js and matched to
The Week in Chess.

Women's championship sources (tools/wwcc-pgn):
- 2020 (broadcast ids Dn540fW3 ... 8mMNzEMb, tiebreaks HBDndl5t k0wVKwLd WYsDaNKL 1JvsCOWZ), 2023 (2adDCe7c)
  and 2025 (238ze7J9) from Lichess broadcasts.
- 2016, 2017 final, 2018 May and 2018 November final from the Lichess masters database:
  node tools/find-women.js engine.js tools/women-lookup.json tools/wwcc-pgn
  Each game is kept only if its players, month, length, last move and result match The Week in Chess.
- A 2026 Women's match (Ju Wenjun vs Vaishali Rameshbabu) had no dates announced as of 7 December 2026.

Rebuilding candidates.json (Candidates Tournaments 2016-2026, open and women's)
1. Sources in tools/cand-pgn:
   - pgnmentor/Candidates2016.pgn, 2018, 2020, 2022, 2024 from https://www.pgnmentor.com/events/
   - raw/c2018-3 .. c2018-14 (Lichess has no broadcast of 2018 rounds 1 and 2), raw/c2020-1 .. c2020-15
     (file 8 is the round of 26 March 2020 that was never played), raw/c2022, c2024, c2026, cw2024, cw2026
     from Lichess broadcasts (ids in build-candidates.js history: 2022 kAvAGI7N, 2024 wEuVhT9c, women 2024
     PqLAYX1D, 2026 BLA70Vds, women 2026 xj4qM8Nw).
   Main source: PGN Mentor for 2016 and 2018, Lichess for the rest. The other file, where there is one,
   must have the same moves and result for every game.
2. Third source, the Lichess masters database (slow: about 20 minutes; it resumes where it stopped):
   node tools/verify-candidates.js engine.js candidates.json tools/cand-verify.json
3. Build, letting the masters database decide where a game ends when the sources disagree:
   node tools/build-candidates.js engine.js tools/cand-pgn candidates.json tools/cand-verify.json
   The build also checks the round-robin structure (14 rounds of 4 games, each pairing once with each colour)
   and that the stated winner tops the standings alone.

Rebuilding worldcup.json and wc/*.json (FIDE World Cups 2021-2025, open and women's; every round)
1. Sources in tools/wc-pgn:
   - ccarchive/cc2021.pgn, cc2023.pgn, cc2025.pgn: chess.com's World Cup games, from the zips in
     https://github.com/ianrastall/cc-events-archive (2021-07-12-krasnaya-polyana, 2023-07-30-baku,
     2025-11-01-goa). Round "3.2" is round 3, game 2 of the match. Main source for the open events.
   - pgnmentor/WorldCup2021.pgn and WorldCup2023.pgn from https://www.pgnmentor.com/events/
   - lichess/: Lichess broadcasts, from https://lichess.org/api/broadcast/<id>.pgn
     open 2023 l40HBYGJ; open 2025 per round CBWLKDSY C8xGMEpX sOK6GBCf xLyRWYPA zb9ruNEJ 4Zfj97D4 25zoKzpI DqmmnYSq;
     women 2021 DUvTfcTK; women 2023 KoYKUfEm; women 2025 per round 1Nrsz7yB VO98xVVA PvJr6nSP wC1tDyqU
     ckxYpvoV D8vMwkm8 OX9co2G6. The women's events have no other source.
   2017 and 2019 are not included: no full copy could be downloaded here (The Week in Chess refuses scripts).
2. Build (writes worldcup.json and wc/<event>.json):
   node tools/build-worldcup.js engine.js tools/wc-pgn .
   Where sources disagree and tools/wc-results.json has no answer, the build stops (exit 3) and lists the
   games in ./wc-disputes.json. Settle them from the Lichess masters database, then build again:
   node tools/settle-worldcup.js engine.js wc-disputes.json tools/wc-results.json
   The women's classical games are looked up the same way (about 40 minutes; it resumes):
   WC_TODO=1 node tools/build-worldcup.js engine.js tools/wc-pgn .   (lists them in ./wc-todo.json)
   node tools/settle-worldcup.js engine.js wc-todo.json tools/wc-results.json
3. The build checks: every move is legal; each match is numbered 1..n, stops once decided, and ends the
   way the format says (2021: armageddon; 2023 and 2025: sudden death); no loser plays a later round
   (except the semi-final losers, who meet for 3rd place); the final is won by the known winner.
   Forfeits count in the match score but are not shown. A game a broadcast has twice is kept once.

Naming openings (all Masters data)
----------------------------------
The sources name openings differently (or not at all), so every game's opening is named from its moves,
using the Lichess opening table (github.com/lichess-org/chess-openings, CC0 public domain):
download a.tsv .. e.tsv from that repository into an empty folder of their own, then run, as the last step
after any rebuild of masters.json, candidates.json or wc/*.json (those builds write the sources' names):
  node tools/add-openings.js engine.js <folder with a.tsv..e.tsv> masters.json candidates.json wc/*.json
Each game is replayed; the last position in its first 40 plies that the table names gives g.open (name)
and g.eco (code), so transpositions are recognised. The Masters tab's Opening filter groups games by the
part of the name before the first ":" or "," (the family) and by the part before the first "," (the variation).

Rebuilding openings.json (Openings tab)
---------------------------------------
After add-openings.js has named every game:
  node tools/build-openings.js engine.js <folder with a.tsv..e.tsv> masters.json candidates.json wc/*.json > openings.json
It ranks opening families by number of games (catch-all names such as Queen's Pawn Game, Indian Defense and
Zukertort Opening are skipped) and keeps the top 10 for White and the top 10 for Black. A Defense or
Countergambit is Black's; an Attack, Opening or System is White's; any other name goes by whose move ends its
line in the Lichess table. For each it writes the family's own line from the Lichess
table and the moves played in each position of its games (first 24 plies; moves in fewer than 2 games dropped),
keyed by a hash of the position that index.html computes the same way. The build stops if a family's own line
cannot be played through the table.

Endgames tab (endgames.json)
  node tools/build-endgames.js engine.js masters.json candidates.json wc/*.json > endgames.json
It replays every Masters game and counts, for each kind of endgame (each side has at most one piece besides
king and pawns: rook endgame, pawn endgame, bishop vs knight, rook vs pawns, ...), how many games passed
through it. The drills are written in the script, grouped under those kinds; the build checks each one is
legal and not already over. Then open tools/check-endgames.html through the local server: it scores every
drill with Stockfish from your side. Win drills should score clearly winning (or forced mate), draw drills
close to 0. Add ?try=FEN|side;FEN|side to score candidate positions before adding them.

Tactics tab (tactics.json and tx/*.json)
  zstd -dc lichess_db_puzzle.csv.zst | node tools/build-tactics.js engine.js . 3000
The lessons follow the list at chessfox.com/chess-tactics-list; their text is written in build-tactics.js.
Puzzles come from the Lichess puzzle database (CC0, database.lichess.org/#puzzles), read as a stream;
the published set came from the whole file (6,217,718 puzzles): 66,000 kept, 3,000 per tactic.
Only puzzles rated above 1500 are kept. Each lesson keeps up to 3,000 with its Lichess theme, about 1,000 in each of
three levels (Advanced 1501-1799, Expert 1800-2199, Master 2200+); a level that runs
short leaves room for the others. Better-rated, much-played puzzles and puzzles with few other tactic themes come
first, under-promotions come first in the promotion lesson, and no puzzle is used in two lessons (the rarest lessons
choose first). Every kept puzzle is replayed with engine.js: all moves legal, and mate puzzles must end in checkmate.
tactics.json holds the lessons and counts; tx/<id>.json holds one lesson's puzzles, loaded when the lesson is opened.
