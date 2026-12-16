# Fair play and usernames

## What exists, and what each part can and cannot do

Nothing in chessmatey bans anyone automatically. Every suspension for cheating is a moderator's decision.

| Layer | What it does | Limits |
| --- | --- | --- |
| Server-side move validation | The `make-move` Edge Function replays the game with chess.js and rejects illegal moves, wrong-turn moves and stale moves. The server owns the clock. | Cannot tell a human move from an engine move. |
| Server-measured move times | Every move is timestamped by the database, so the browser cannot fake think time. | Engines can add random delays; people who play fast are not cheating. |
| Focus telemetry | The browser reports how often the window lost focus before each move. Shown to moderators only. | Advisory: it can be spoofed or have innocent causes (notifications, a second monitor). It is never enough on its own. |
| Automatic flags | When a rated game ends, timing regularity, share of moves played while the window was away, and performance far above rating add up to a score. A score of 40 or more creates a flag for review. | Statistics, not proof. A strong player on a fast connection can look unusual. |
| Daily sweep | Finds win-trading pairs (the same two accounts, many short games, one side nearly always wins) and accounts scoring far above what their rating predicts. | Needs enough games; patient cheaters stay under the thresholds. |
| Moderator engine check | A moderator runs Stockfish on the game in their browser: top-move match, top-three match and average centipawn loss, ignoring the opening, forced moves and decided positions. The result is stored with the flag. | Strong humans also match the engine often; the number is shown next to timing evidence, never alone. |
| Player reports | Every finished (or started) game has a Report button (cheating, abuse, username, stalling, other). Reports go through `report_user`, which checks you were in the game, allows one open report per player and game, and for cheating reports adds a low-score flag (0) so moderators see it next to the game. | Reports are claims, never evidence. |
| Shared-browser signal | Each signed-in browser has a random token; only its SHA-256 hash is stored (at most 20 per account, deleted after 180 days). Moderators can see which accounts share a browser. The daily sweep scores win-trading between accounts that share a browser at 85. | Not an IP check. Family members, school computers and cleared storage make it noisy, so it is moderator context only and never causes action by itself. |
| Rapid climb | A flag (score 40) for gaining 350+ Elo within 10 to 40 rated games. | Improving players, and players who picked a low skill level, can trigger it. |
| Human decision | Clear the flag, or confirm with a written reason. Confirming suspends the account for a year, reverses that game's rating changes (the opponent gets their points back) and is written to the moderation log. | Needs moderators. Administrator accounts cannot be confirmed through this tool. |

## Known gaps (not detected)

* Someone running an engine on a second device and typing the moves in, while playing at a human pace, leaves almost no server-side trace.
* Several accounts owned by one person are only noticed when they use the same browser. A second browser, device or cleared site data defeats it, and there are no IP checks.
* Players who choose a lower skill level at sign-up and then play far above it can look like cheaters (and the reverse).
* The word list for usernames is English-centred and cannot be complete.

This is a layered, evidence-based system with human review. It has not been compared against chess.com's system (which is not public), so it makes no claim to be better than it.

## Usernames

The database refuses a bad username on every sign-up and rename (`username_problem`, enforced by a trigger), so no client can bypass it. It normalises the name first (case, digits standing in for letters such as `4`→`a`, separators, stretched letters), then checks `blocked_terms` using four match modes that avoid blocking innocent names (the "Scunthorpe problem"). Impersonating names (`admin…`, `moderator…`, anything containing `chessmatey`, `stockfish`, `support`…) are reserved. Profile bios get the same check for the long unambiguous terms. The sign-up form shows the result live. To block another word, insert a row into `blocked_terms`; player reports and the moderation page cover everything the list misses.

## Reports, suspensions and appeals

Everyone involved is told: reporters get a notification when a moderator closes their report; a suspended player sees a banner with the reason and can write an appeal (one open appeal at a time, none after an appeal has been upheld). A moderator must write a note to lift or uphold a suspension, the player is notified of the outcome, and every step is in the moderation log. Lifting a suspension does not restore rating changes that were already reversed.
