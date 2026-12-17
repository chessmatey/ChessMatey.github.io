# chessmatey

A chess platform built with React, TypeScript, Vite, Tailwind, chess.js, Stockfish (WebAssembly) and Supabase (PostgreSQL, Auth, Realtime, Edge Functions).

> **Read this first.** The code was written in a sandbox with no network access, so `npm install`, a browser, Stockfish and a real Supabase project were not available. The database layer and the pure logic were tested for real; the React app, the Edge Function and the Stockfish integration have **never been run**. Expect some first-run bugs. The CI workflow in `.github/workflows/ci.yml` runs the checks that could not run here: push the repo and see what it says. Nothing is deployed.

## Status

| Area | State |
| --- | --- |
| Glicko-2 ratings, rating eligibility, time controls, clock maths (`shared/`) | **Tested** (18 tests, incl. the worked example from Glickman's paper) |
| UCI parsing, evaluation maths, move judgement (`src/lib/engine/uci.ts`), puzzle and opening helpers | **Tested** (tests run with a stand-in test runner, not real vitest) |
| Database: schema, row-level security, privilege hardening, rate limits, matchmaking, game lifecycle, clocks, timeouts, draw offers, rating updates, puzzles, achievements, sweeper | **Tested** on PostgreSQL 16 with a stand-in for Supabase's `auth` schema: 338 checks in four suites (`supabase/tests/`), including a real two-session race on the same move |
| Migration 0004: privacy/notification settings, suspensions and moderation, daily missions, bookmarks and archive search, statistics, saved mistakes, knockout tournaments, puzzle battles | **Tested** in `extras.test.sql` (170 checks): access rules, validation, tournament bracket/bye/draw-replay/no-show logic, battle timing and hidden scores |
| Glicko-2 in SQL | **Cross-checked** against the TypeScript version on three vectors |
| Chess rules wrapper, premove and board-editor helpers (`src/lib/chess/`) | Tests written, **not run** (chess.js unavailable in the sandbox); CI runs them |
| Lesson and opening data (`src/content/`) | Positions checked by hand and by tests that **have not been run**; the CI job validates every position and answer with chess.js |
| Board (incl. premoves), local game, online lobby and game page, computer play (incl. custom start positions), analysis, puzzles, lessons, opening explorer, friends, messages, profiles, leaderboards, settings, sign-in, and the new pages: More, missions, archive, statistics, practice, tournaments, puzzle battle, board editor, moderation | Written and type-checked against hand-written stubs; **never executed or viewed in a browser** |
| `make-move` Edge Function (server-side move validation with chess.js) | Written, **never run or deployed** |
| Stockfish integration | Written; **never run**. The copy script and the exact build filenames of the `stockfish` package are unverified |

### Features

Built (untested in a browser unless noted above): local two-player game with clocks, resign, draw offers, takebacks; online play with matchmaking, private rooms and links, challenges, rematch, spectating public games, draw offers, abort, reconnection and abandonment handling; **premoves** (queue a move on the opponent's turn; played if still legal, right-click or Esc cancels); computer play against 16 named bots (Elo 250-2950) or Stockfish at any strength 250-3200, optionally from a custom position; post-game analysis with evaluation graph, mistake/blunder/missed-win labels, better-move suggestions and free variation exploring; **practise your mistakes** (save your own mistakes from an analysed game and replay them); puzzles with hints, themes, streak, daily puzzle and server-checked rating; **puzzle battle** (asynchronous head-to-head, same puzzles, 3-minute server-timed runs, hidden scores until both finish); nine interactive lessons; opening explorer; **board editor** with FEN import/export and legality checks; **tournaments** (single-elimination for 4/8/16 players, rating-based seeding, byes, replay on draw, server-created games); friends, requests, presence, messages, notifications, block and report; **game archive** with filters and bookmarks; **statistics** with rating-history charts; leaderboards (global, friends, weekly, monthly, per time control, puzzles); XP, levels, daily streak, **daily missions**, achievements; **privacy and notification settings** enforced in the database (who may challenge or message you, hide presence, hide stats, mute notification kinds); **moderation** (reports queue, resolve, timed suspensions with an audit log; admins only); settings (theme, five board colours, piece style, sound, animations, legal-move dots, language, profile edit, account deletion); guest play without an account.

**Language support is partial:** menus, the More page and the new settings sections are translated into Spanish, French and German (hand-written, not reviewed by native speakers). Everything else is English.

**Not built / known gaps:** OAuth provider setup (the buttons call Supabase; you must enable the providers), email templates, a CAPTCHA, IP-based rate limiting. Tournaments have no Swiss/arena format and no scheduled start (the organiser starts them); if a player deletes their account mid-tournament their unfinished match can stall until the game's clock ends it. Puzzle battles are not rating-bearing, and solutions are publicly readable like all puzzles. Missions use UTC days. Premoves are on online games only (not Computer or local play).

**Making yourself a moderator:** run in the SQL editor `insert into public.admins (user_id) values ('<your user uuid>');`. The browser can never read or write that table.

## Quick start

Requires Node 20+.

```bash
npm install            # also copies the Stockfish engine into public/stockfish (see below)
cp .env.example .env.local
npm run dev
```

Local play (`/play`), lessons, openings, and computer play work with no backend. Accounts, online play, rankings, puzzles and friends need Supabase.

## Supabase setup

1. Create a project at <https://supabase.com> (or run `supabase start` locally).
2. Apply the migrations **in order**: `supabase/migrations/0001_schema.sql`, `0002_multiplayer.sql`, `0003_puzzles_lessons.sql`, `0004_extras.sql` (SQL editor, or `supabase db push`).
3. Put the project URL and the anon/publishable key in `.env.local` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).
4. Authentication: enable Email, and optionally Google and GitHub. Add your site URL and `http://localhost:5173` to the allowed redirect URLs.
5. Deploy the move-validation function (online games cannot work without it):
   ```bash
   supabase functions deploy make-move
   ```
   `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are provided to Edge Functions automatically.
6. Schedule the sweeper so abandoned games finish. In the SQL editor with pg_cron enabled:
   ```sql
   select cron.schedule('sweep-games', '* * * * *', 'select public.sweep_games()');
   select cron.schedule('sweep-battles', '*/10 * * * *', 'select public.sweep_battles()');
   ```
7. Realtime is enabled on `games`, `moves`, `messages`, `notifications` by the migration.

Never put the `service_role` key in a `VITE_` variable. Only the puzzle import script uses it, from your own machine.

## Stockfish

`npm install` runs `scripts/copy-stockfish.mjs`, which copies the single-threaded WebAssembly build from the `stockfish` package into `public/stockfish/` and writes `engine.json`. If the copy fails, the Computer and Analysis pages say the engine is missing and the rest of the site still works. Bots at 1320 and above use Stockfish's own `UCI_LimitStrength`/`UCI_Elo` option (its scale, not FIDE or chess.com). Below 1320 the engine cannot be limited further, so the bot looks at its best six moves at shallow depth and chooses among them with a probability that falls with evaluation loss, plus occasional careless moves (`src/lib/bots/strength.ts`). That mapping is this project's own approximation and **has not been calibrated against real ratings**; bot games are never rated.

## Puzzles

The puzzle table starts empty (no fake data). Import the Lichess open puzzle database (CC0):

```bash
# download https://database.lichess.org/lichess_db_puzzle.csv.zst and decompress it
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
  node scripts/import-puzzles.mjs lichess_db_puzzle.csv --limit 50000 --min-popularity 80
```

Every puzzle is replayed with chess.js before import; illegal ones are skipped and counted. Known limitation: puzzles are publicly readable (the browser needs them), so a determined user can read solutions. The server verifies the submitted moves against the stored solution and counts only the first attempt per puzzle, but puzzle ratings are less tamper-proof than game ratings.

## Security model

- Browsers have read-only access to games, moves, ratings and progress. Write privileges on those tables are revoked and RLS policies back that up (tested).
- A player can edit only `username`, `bio` and `avatar_url` on their profile (column grants), so XP, level and streaks cannot be self-assigned (tested).
- Moves go through the `make-move` Edge Function, which replays the game with chess.js, validates the move and any game-ending condition, then calls `apply_move` (service role only). `apply_move` checks the turn, the ply token (a stale or racing move is rejected, tested with two real sessions) and the server clock.
- Results, draw offers, timeouts, abandonment and Glicko-2 rating changes are computed in the database. Rated games need at least 4 half-moves and a limit of 6 rated games per pair per 24 hours.
- Rate limits live in the database: messages, friend requests, reports, open games, challenges.
- Account deletion cascades through every owned row (`delete_my_account()`).
- Known gaps: no CAPTCHA or email-verification enforcement beyond Supabase defaults, no IP-based rate limiting, and no moderation UI.

## Tests

```bash
npm run typecheck
npm test                  # vitest: ratings, clocks, rules, UCI, lessons, openings, puzzles
```

Database tests (scratch PostgreSQL, not a real Supabase project):

```bash
createdb chessmatey_test
psql -v ON_ERROR_STOP=1 -d chessmatey_test -f supabase/tests/supabase_stub.sql
for f in supabase/migrations/*.sql; do psql -v ON_ERROR_STOP=1 -d chessmatey_test -f $f; done
for t in rls multiplayer puzzles extras; do psql -v ON_ERROR_STOP=1 -d chessmatey_test -f supabase/tests/$t.test.sql; done
```

Every line prints `PASS`; a failure aborts with an error.

## Deployment (Vercel)

1. Import the repository in Vercel (framework preset: Vite).
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables.
3. `vercel.json` rewrites all routes to `index.html` for client-side routing.
4. In Supabase, add the deployed URL to the allowed redirect URLs.

## What still needs verifying, in order

1. `npm install && npm run typecheck && npm test && npm run build`, then fix whatever breaks.
2. Click through every page in a browser (desktop and phone width, light and dark).
3. Create a Supabase project, apply the migrations, deploy `make-move`, and play a real game between two browsers.
4. Confirm Stockfish loads (the engine filename depends on the installed package version).
5. Import puzzles and try the puzzle flow.

## Project layout

```
shared/                 Pure logic shared by browser and Edge Functions (ratings, clocks, time controls)
src/components/         Board, move list, clock, layout, logo
src/lib/chess/          chess.js wrapper (outcomes, legal targets, timeout adjudication)
src/lib/engine/         Stockfish worker client, UCI parsing, analysis
src/lib/online.ts       Typed client for the multiplayer database functions and make-move
src/content/            Lessons and openings
src/pages/              Home, Play, Lobby, Game, Computer, Analysis, Puzzles, Learn, Openings, Friends, Profile, Leaderboard, Settings, Login, More, Missions, Archive, Stats, Practice, Tournaments, PuzzleBattle, Editor, Moderation
supabase/migrations/    Schema, RLS, multiplayer, ratings, puzzles
supabase/functions/     make-move Edge Function
supabase/tests/         SQL behaviour tests
scripts/                Stockfish copy, puzzle import
```

### Skill level at sign-up

New accounts choose a level, as on chess.com, which sets the starting Elo (Glicko-2 then moves it quickly, rd 350; the floor is 100, as on chess.com):

| Level | Starting Elo |
| --- | --- |
| New to chess | 100 |
| Beginner | 400 |
| Casual player | 800 |
| Chess larper | 800 (same as casual) |
| Tournament player | 1500 |
| Advanced | 1800 |

The mapping lives in `skill_start_rating()` / `handle_new_user()` (migrations `0005_skill_levels.sql`, values set in `0007_elo_start_values.sql`) and is whitelisted server-side: an unknown or missing level becomes casual, and clients cannot change `profiles.skill_level` or their rating afterwards. Chess.com's own sign-up numbers have changed over the years, so these are close approximations rather than a copy. Accounts created through Google or GitHub skip the picker and start as casual (800).

### Chess clock (over-the-board)

`/clock` is a tap clock for games with a real board: presets from 1 minute to 90 | 30, custom times, increment or simple delay, a different time for Black (handicap), the top clock turned upside down for face-to-face play, tenths of a second under 20 s, pause/reset, sound and vibration, wake lock (screen stays on) and full screen. The logic lives in `src/lib/clock/physicalClock.ts` and is unit-tested with an injected clock.


## Game Review (`/review/`)

`review/` is a separate Vite app, based on [JohanBruns/chess-game-review](https://github.com/JohanBruns/chess-game-review) (MIT, see `review/LICENSE`),
served by the Pages workflow at `/review/`. It runs Stockfish 18 in the browser and classifies every move (Brilliant, Great, Best, Book, Mistake, Blunder...),
shows accuracy and an evaluation graph, and turns your mistakes into puzzles. Finished computer, local and online games have a **Full game review** button
that opens it with the game as a `?pgn=` link. Not carried over from the original: the Vercel serverless functions, push notifications, service worker and analytics.
CI builds and tests it (`review` job) and the deploy workflow analyses a real game with Stockfish in headless Chromium before publishing (`scripts/smoke-review.mjs`).


## Computer opponents: openings, Coach, ladder, evaluation bar

* 16 named bots (Elo 250 to 2950, four per group) each have a playing style (attacker, turtle, trader, gambiteer, hypermodern and so on: small preferences for checks, captures, pawn pushes or bishop moves that only decide between moves of similar value), a signature opening book that lasts as long as their strength allows, a quirk, and their own things to say (including remarks when a queen changes hands). Bots from 1000 up resign a hopeless game after a few moves, except the stubborn ones (Soren, Teodor, Rhea).
* **Coach** adapts: it starts near 800 and moves 100 up after each win and down after each loss (`chessmatey.adaptive.v1` in your browser).
* **Bot ladder** tracks which bots you have beaten (stored in your browser, bot games are never rated) and suggests the next challenge.
* Optional **evaluation bar** and **move feedback** (best, good, inaccuracy, mistake, blunder) come from Stockfish at depth 10. Each counts as help used, so crowns are not awarded the same way.
* The **Calibrate bot Elo** workflow (Actions, manual) plays the bots against Stockfish anchors and fits a measured rating; until it has been run and reviewed, bot Elo is an approximation. Stockfish runs single-threaded because multi-threaded WASM needs special HTTP headers that GitHub Pages cannot send.
* The site is an installable app (manifest and service worker): play the computer, the clock and analysis keep working offline.

## Fair play and usernames

How cheating is detected (and what is not), and how usernames are filtered: see [docs/FAIR_PLAY.md](docs/FAIR_PLAY.md).
