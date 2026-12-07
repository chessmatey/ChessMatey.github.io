# CHECKMATE

A chess platform built with React, TypeScript, Vite, Tailwind, chess.js, Stockfish (WebAssembly) and Supabase (PostgreSQL, Auth, Realtime, Edge Functions).

> **Read this first.** The code was written in a sandbox with no network access, so `npm install`, a browser, Stockfish and a real Supabase project were not available. The database layer and the pure logic were tested for real; the React app, the Edge Function and the Stockfish integration have **never been run**. Expect some first-run bugs. The CI workflow in `.github/workflows/ci.yml` runs the checks that could not run here: push the repo and see what it says. Nothing is deployed.

## Status

| Area | State |
| --- | --- |
| Glicko-2 ratings, rating eligibility, time controls, clock maths (`shared/`) | **Tested** (18 tests, incl. the worked example from Glickman's paper) |
| UCI parsing, evaluation maths, move judgement (`src/lib/engine/uci.ts`), puzzle and opening helpers | **Tested** (tests run with a stand-in test runner, not real vitest) |
| Database: schema, row-level security, privilege hardening, rate limits, matchmaking, game lifecycle, clocks, timeouts, draw offers, rating updates, puzzles, achievements, sweeper | **Tested** on PostgreSQL 16 with a stand-in for Supabase's `auth` schema: 168 checks (`supabase/tests/`), including a real two-session race on the same move |
| Glicko-2 in SQL | **Cross-checked** against the TypeScript version on three vectors |
| Chess rules wrapper (`src/lib/chess/engine.ts`) | Tests written, **not run** (chess.js unavailable in the sandbox) |
| Lesson and opening data (`src/content/`) | Positions checked by hand and by tests that **have not been run**; the CI job validates every position and answer with chess.js |
| Board, local game, online lobby and game page, computer play, analysis, puzzles, lessons, opening explorer, friends, messages, profiles, leaderboards, settings, sign-in | Written and type-checked against hand-written stubs; **never executed or viewed in a browser** |
| `make-move` Edge Function (server-side move validation with chess.js) | Written, **never run or deployed** |
| Stockfish integration | Written; **never run**. The copy script and the exact build filenames of the `stockfish` package are unverified |

### Features

Built (untested in a browser unless noted above): local two-player game with clocks, resign, draw offers, takebacks; online play with matchmaking, private rooms and links, challenges, rematch, spectating public games, draw offers, abort, reconnection and abandonment handling; computer play at six levels; post-game analysis with evaluation graph, mistake/blunder/missed-win labels, better-move suggestions and free variation exploring; puzzles with hints, themes, streak, daily puzzle and server-checked rating; nine interactive lessons; opening explorer; friends, requests, presence, messages, notifications, block and report; leaderboards (global, friends, weekly, monthly, per time control, puzzles); XP, levels, daily streak, achievements; settings (theme, five board colours, piece style, sound, animations, legal-move dots, profile edit, account deletion); guest play without an account.

**Not built:** board editor, tournaments, daily missions, game bookmarks and archive search, detailed statistics charts, practice-your-mistakes, premoves, puzzle battle, language settings, privacy and notification preference screens, a moderation dashboard (reports are stored; nothing reads them yet), OAuth provider setup (the buttons call Supabase; you must enable the providers), email templates.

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
2. Apply the migrations **in order**: `supabase/migrations/0001_schema.sql`, `0002_multiplayer.sql`, `0003_puzzles_lessons.sql` (SQL editor, or `supabase db push`).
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
   ```
7. Realtime is enabled on `games`, `moves`, `messages`, `notifications` by the migration.

Never put the `service_role` key in a `VITE_` variable. Only the puzzle import script uses it, from your own machine.

## Stockfish

`npm install` runs `scripts/copy-stockfish.mjs`, which copies the single-threaded WebAssembly build from the `stockfish` package into `public/stockfish/` and writes `engine.json`. If the copy fails, the Computer and Analysis pages say the engine is missing and the rest of the site still works. Difficulty uses Stockfish's own *Skill Level* plus a time/depth limit; the levels are **not calibrated to Elo ratings**.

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
createdb checkmate_test
psql -v ON_ERROR_STOP=1 -d checkmate_test -f supabase/tests/supabase_stub.sql
for f in supabase/migrations/*.sql; do psql -v ON_ERROR_STOP=1 -d checkmate_test -f $f; done
for t in rls multiplayer puzzles; do psql -v ON_ERROR_STOP=1 -d checkmate_test -f supabase/tests/$t.test.sql; done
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
src/pages/              Home, Play, Lobby, Game, Computer, Analysis, Puzzles, Learn, Openings, Friends, Profile, Leaderboard, Settings, Login
supabase/migrations/    Schema, RLS, multiplayer, ratings, puzzles
supabase/functions/     make-move Edge Function
supabase/tests/         SQL behaviour tests
scripts/                Stockfish copy, puzzle import
```
