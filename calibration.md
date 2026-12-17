# Bot Elo calibration

324 games. Measured with Stockfish `UCI_Elo` anchors (1320 to 3190), so these numbers are on **Stockfish's own scale**, not chess.com's or FIDE's. Bots under 1320 are rated through chains of games against other bots, which is less precise.

| Bot | Target | Measured | Difference | Games | Score |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pebble | 250 | 206 | -44 | 18 | 17% |
| Dottie | 400 | 298 | -102 | 24 | 25% |
| Nibbles | 600 | 533 | -67 | 30 | 43% |
| Tinker | 800 | 573 | -227 | 30 | 30% |
| Idris | 1000 | 1025 | +25 | 30 | 53% |
| Calla | 1200 | 1090 | -110 | 30 | 45% |
| Soren | 1300 | 1237 | -63 | 30 | 47% |
| Odette | 1400 | 1325 | -75 | 36 | 40% |
| Teodor | 1600 | 1604 | +4 | 36 | 51% |
| Mirela | 1800 | 1802 | +2 | 36 | 51% |
| Gideon | 1950 | 1820 | -130 | 36 | 39% |
| Sunniva | 2100 | 1986 | -114 | 36 | 36% |
| Evander | 2200 | 2267 | +67 | 36 | 57% |
| Rhea | 2450 | 2337 | -113 | 36 | 38% |
| Kasimir | 2700 | 2500 | -200 | 30 | 47% |
| Isolde | 2950 | 3023 | +73 | 24 | 75% |

Mean absolute difference: 89 Elo over 16 bots.
