# chessmatey Game Review

Game review for chessmatey, served at `/review/`. It is based on
[JohanBruns/chess-game-review](https://github.com/JohanBruns/chess-game-review) (MIT, see `LICENSE`) and adapted to
run as a static sub-app: served from `/review/`, no serverless functions, no analytics, no service worker or push
notifications. Stockfish 18 (lite, single-thread) runs in the browser.

```
npm ci
npm test
npm run build      # outputs review/dist, which the Pages workflow copies to /review/
```
