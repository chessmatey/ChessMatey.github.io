/**
 * Maximum-likelihood Elo fit for the calibration job: from game results between bots and anchor engines whose
 * strength is known (Stockfish with UCI_Elo), estimate what each bot really plays like. Pure maths, unit-tested.
 */
export interface GameResult {
  white: string
  black: string
  /** 1 = White won, 0.5 = draw, 0 = Black won */
  score: 0 | 0.5 | 1
}

export interface FitOptions {
  /** players whose rating is known and never moves */
  fixed: Record<string, number>
  /** soft starting point / pull for the others (their target Elo) */
  prior: Record<string, number>
  /** standard deviation of the pull, in Elo (default 400: nearly no pull when there is data) */
  priorSd?: number
  iterations?: number
}

export interface FitRow { id: string; rating: number; games: number; score: number }

const K = Math.LN10 / 400
const expected = (a: number, b: number) => 1 / (1 + Math.pow(10, (b - a) / 400))

export function fitRatings(games: GameResult[], opt: FitOptions): FitRow[] {
  const ids = new Set<string>()
  for (const g of games) { ids.add(g.white); ids.add(g.black) }
  const rating = new Map<string, number>()
  for (const id of ids) rating.set(id, opt.fixed[id] ?? opt.prior[id] ?? 1500)
  const sd2 = Math.pow(opt.priorSd ?? 400, 2)
  const free = [...ids].filter((id) => opt.fixed[id] === undefined)
  const iters = opt.iterations ?? 400

  for (let it = 0; it < iters; it++) {
    // one Newton step per player on the (separable) log-likelihood plus the weak pull towards the prior
    const grad = new Map<string, number>()
    const hess = new Map<string, number>()
    for (const id of free) { grad.set(id, 0); hess.set(id, 0) }
    for (const g of games) {
      const rw = rating.get(g.white)!, rb = rating.get(g.black)!
      const e = expected(rw, rb)
      const d = g.score - e
      const h = e * (1 - e)
      if (grad.has(g.white)) { grad.set(g.white, grad.get(g.white)! + K * d); hess.set(g.white, hess.get(g.white)! + K * K * h) }
      if (grad.has(g.black)) { grad.set(g.black, grad.get(g.black)! - K * d); hess.set(g.black, hess.get(g.black)! + K * K * h) }
    }
    let move = 0
    for (const id of free) {
      const r = rating.get(id)!
      const p = opt.prior[id] ?? r
      const gr = grad.get(id)! - (r - p) / sd2
      const he = hess.get(id)! + 1 / sd2
      const step = Math.max(-200, Math.min(200, gr / he))
      rating.set(id, r + step)
      move = Math.max(move, Math.abs(step))
    }
    if (move < 0.01) break
  }

  const rows = new Map<string, FitRow>()
  for (const id of ids) rows.set(id, { id, rating: rating.get(id)!, games: 0, score: 0 })
  for (const g of games) {
    const w = rows.get(g.white)!, b = rows.get(g.black)!
    w.games++; b.games++
    w.score += g.score; b.score += 1 - g.score
  }
  return [...rows.values()]
}

/** Opponent pairings for the calibration run: each bot against its two nearest stronger bots and the two nearest anchors (one below, one above its Elo). */
export function planPairs(bots: { id: string; elo: number }[], anchors: { id: string; elo: number }[]): [string, string][] {
  const sorted = [...bots].sort((a, b) => a.elo - b.elo)
  const out: [string, string][] = []
  sorted.forEach((b, i) => {
    for (const j of [i + 1, i + 2]) if (sorted[j]) out.push([b.id, sorted[j].id])
    const a = [...anchors].sort((x, y) => x.elo - y.elo)
    const below = [...a].reverse().find((x) => x.elo <= b.elo)
    const above = a.find((x) => x.elo > b.elo)
    // the weakest anchor is the floor: bots below it are rated through the bot-vs-bot chain
    if (below) out.push([b.id, below.id])
    if (above) out.push([b.id, above.id])
  })
  return out
}
