# CHECKMATE

A chess platform built with React, TypeScript, Vite, Tailwind, chess.js and Supabase (PostgreSQL, Auth, Realtime).

> **Project status: early build (Phases 1-2 of 8).** This README says exactly what exists, what has been tested, and what has not. Nothing here is deployed yet.

## Status

| Area | State |
| --- | --- |
| Project scaffold, design system, light/dark mode, navigation, responsive layout | Written, **not yet compiled or viewed in a browser** |
| Local two-player game (board, drag and click moves, legal-move dots, promotion, clocks, resign, draw offer, takeback, move history, result screen, PGN copy) | Written, **not yet run** |
| Chess rules (via chess.js: castling, en passant, promotion, mate, stalemate, repetition, fifty-move) | Tests written in `src/lib/chess/engine.test.ts`, **not yet run** (chess.js could not be installed in the build environment) |
| Glicko-2 ratings, rating-eligibility rules, time controls, clock maths (`shared/`) | **Tested**: 18 tests pass, including the worked example from Glickman's Glicko-2 paper |
| Database schema, row-level security, rate limits, account deletion, leaderboard function | **Tested**: 44 checks pass against PostgreSQL 16 (with a stand-in for Supabase's `auth` schema) |
| Sign-in / sign-up / OAuth, dashboard, settings, profile edit, account deletion UI | Written, **not yet tested against a real Supabase project** |
| Play the computer (Stockfish), puzzles, lessons, game analysis | **Not built** (pages show an honest "not built yet" notice) |
| Online multiplayer, matchmaking, server-side move validation (Edge Functions) | **Not built** (database foundations exist: `games.ply` concurrency token, unique `(game_id, ply)` moves, no client write access) |
| Friends UI, leaderboards UI, achievements logic, tournaments, spectating, etc. | **Not built** (tables and rules exist for friends, messages, blocks, reports, achievements) |

Everything in the "not built" rows is still to do; none of it is faked with sample data.

## Quick start

Requires Node 20+.

```bash
npm install
cp .env.example .env.local   # then fill in your Supabase values
npm run dev
```

Local play (`/play`) works without any backend. Accounts, the dashboard and rankings need Supabase.

## Supabase setup

1. Create a project at <https://supabase.com>.
2. In the SQL editor (or with the Supabase CLI), run `supabase/migrations/0001_schema.sql`.
3. Put the project URL and the **anon/publishable** key in `.env.local`:
   ```
   VITE_SUPABASE_URL=...
   VITE_SUPABASE_ANON_KEY=...
   ```
4. Authentication -> Providers: enable Email, and optionally Google and GitHub. Add your site URL and `http://localhost:5173` to the redirect URLs.
5. Never put the `service_role` key in a `VITE_` variable. It belongs only in Edge Function secrets.

## Security model

- Browsers have **read-only** access to games, moves, ratings and progress. Write privileges on those tables are revoked, and RLS policies back that up.
- Players can edit only `username`, `bio` and `avatar_url` on their own profile (column-level grants), so XP, level and streaks cannot be self-assigned.
- Game results and rating changes are meant to be computed by server-side functions. `shared/rating.ts` is dependency-free so a Supabase Edge Function can import it unchanged.
- Rate limits live in the database: messages, friend requests and reports.
- Account deletion cascades through every owned row (`delete_my_account()`).

## Tests

```bash
npm test                  # vitest: rating, time controls, clock, chess rules
npm run typecheck
```

Database tests need a scratch PostgreSQL (not a real Supabase project):

```bash
createdb checkmate_test
psql -v ON_ERROR_STOP=1 -d checkmate_test -f supabase/tests/supabase_stub.sql
psql -v ON_ERROR_STOP=1 -d checkmate_test -f supabase/migrations/0001_schema.sql
psql -v ON_ERROR_STOP=1 -d checkmate_test -f supabase/tests/rls.test.sql
```

Every line should print `PASS`; any failure aborts with an error.

## Deployment (Vercel)

1. Import this repository in Vercel (framework preset: Vite).
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables.
3. `vercel.json` already rewrites all routes to `index.html` for client-side routing.

## Roadmap

1. **Verify what is written**: `npm install`, `npm run typecheck`, `npm test`, play-test in a browser, fix what breaks.
2. Stockfish (WASM) in a Web Worker with six difficulty levels, plus post-game analysis.
3. Edge Functions for create/join game, make move, resign, draw, timeout; Realtime sync, matchmaking, reconnection.
4. Profiles, friends, leaderboards and achievements UIs.
5. Puzzle import (Lichess open database, with solutions verified by chess.js) and lessons.
6. Secondary features: spectating, tournaments, opening explorer, board editor, and so on.

## Project layout

```
shared/               Pure logic shared by browser and Edge Functions (ratings, clocks, time controls)
src/components/       Board, move list, layout, logo
src/lib/chess/        chess.js wrapper (outcomes, legal targets, timeout adjudication)
src/pages/            Home/dashboard, Play, Login, Settings, placeholders
supabase/migrations/  Database schema + RLS
supabase/tests/       SQL behaviour tests
```
