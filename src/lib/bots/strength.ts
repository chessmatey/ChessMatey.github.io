/**
 * Turns a target Elo into engine settings.
 *
 * - 1320 and above: Stockfish's own UCI_LimitStrength / UCI_Elo option (its range is 1320-3190; its scale is
 *   calibrated by the Stockfish authors against engine-vs-engine matches, so it is NOT the same as chess.com or FIDE Elo).
 * - Below 1320 the engine cannot go lower on its own, so the bot searches the best few moves at a shallow depth
 *   and picks among them with a probability that falls off with their evaluation loss, plus an occasional outright
 *   careless move. That mapping is this project's own approximation, not a measured rating.
 * - 3200 and above: unrestricted Stockfish.
 * Nothing here is random in the engine's own play; only the weak-bot move choice uses a random number generator,
 * which is passed in so it can be tested.
 */
export const MIN_BOT_ELO = 250
export const MAX_BOT_ELO = 3200
export const UCI_ELO_MIN = 1320
export const UCI_ELO_MAX = 3190

export interface Strength {
  mode: 'uci' | 'weak' | 'full'
  /** value for the UCI_Elo option (mode "uci") */
  uciElo: number
  /** "Skill Level" option 0-20 */
  skill: number
  /** milliseconds per search */
  movetime: number
  /** depth cap (weak mode) */
  depth?: number
  /** how many candidate moves to look at (weak mode) */
  multipv: number
  /** softmax temperature in centipawns: higher = more random (weak mode) */
  temperature: number
  /** chance of playing an arbitrary legal move instead (weak mode) */
  carelessness: number
}

export function clampElo(elo: number): number {
  return Math.max(MIN_BOT_ELO, Math.min(MAX_BOT_ELO, Math.round(elo)))
}

/**
 * Calibration curve for the weak bots. A bot's label Elo is mapped to the "settings Elo" whose parameters (depth, noise,
 * careless moves) were MEASURED to play at that strength: the second calibration run (804 games, Stockfish scale) showed
 * that bots labelled 400-1300 played about 300 Elo stronger than their label when the parameters followed the label directly.
 * Points are (label, settings), interpolated linearly; re-measure with the "Calibrate bot Elo" workflow after changing them.
 */
const WEAK_CURVE: [number, number][] = [
  [250, 250], [300, 270], [350, 290], [400, 340], [450, 365], [550, 420], [700, 470], [850, 540], [1000, 700], [1150, 850], [1320, 1000],
]

export function weakSettingsElo(elo: number): number {
  const c = WEAK_CURVE
  if (elo <= c[0][0]) return c[0][1]
  for (let i = 1; i < c.length; i++) {
    if (elo <= c[i][0]) {
      const [x0, y0] = c[i - 1]
      const [x1, y1] = c[i]
      return y0 + ((y1 - y0) * (elo - x0)) / (x1 - x0)
    }
  }
  return c[c.length - 1][1]
}

export function strengthFor(rawElo: number): Strength {
  const elo = clampElo(rawElo)
  if (elo >= MAX_BOT_ELO) {
    return { mode: 'full', uciElo: UCI_ELO_MAX, skill: 20, movetime: 3000, multipv: 1, temperature: 0, carelessness: 0 }
  }
  if (elo >= UCI_ELO_MIN) {
    const movetime = elo < 1800 ? 500 : elo < 2400 ? 900 : 1500
    return { mode: 'uci', uciElo: Math.min(elo, UCI_ELO_MAX), skill: 20, movetime, multipv: 1, temperature: 0, carelessness: 0 }
  }
  // weak mode: 250..1319
  const p = weakSettingsElo(elo) // see WEAK_CURVE
  const t = (p - MIN_BOT_ELO) / (UCI_ELO_MIN - MIN_BOT_ELO) // 0..1
  return {
    mode: 'weak',
    uciElo: UCI_ELO_MIN,
    skill: Math.round(t * 8),
    movetime: 120 + Math.round(t * 280),
    // search depth stops growing at 6: above that the bot is held back by careless moves and noisy choices, not by depth
    depth: Math.min(6, Math.max(1, Math.round(1 + t * 7))),
    multipv: 6,
    temperature: 360 * Math.pow(0.1, t), // 360 cp at 250 -> 36 cp at 1320
    // chance of a random legal move: 30% at 250, falling to 12% at 700 and then slowly to 7% at 1319. (A calibration run showed
    // that dropping it to zero at 1000 made 1000-1300 bots play about 500 Elo stronger than their label.)
    carelessness: p < 700 ? 0.3 - 0.18 * ((p - 250) / 450) : 0.12 - 0.05 * ((p - 700) / 619),
  }
}

export interface Candidate {
  uci: string
  /** evaluation in centipawns from the side to move's point of view (mate scores are huge numbers) */
  cp: number
}

/**
 * Picks the weak bot's move. `candidates` must be sorted best first. `legal` is every legal move in UCI notation,
 * used for the occasional careless move. `rng` returns a number in [0, 1).
 */
export function pickWeakMove(candidates: Candidate[], legal: string[], s: Strength, rng: () => number): string | null {
  if (legal.length === 0) return null
  if (candidates.length === 0) return legal[Math.floor(rng() * legal.length)]
  if (s.carelessness > 0 && rng() < s.carelessness) return legal[Math.floor(rng() * legal.length)]
  if (candidates.length === 1 || s.temperature <= 0) return candidates[0].uci
  const best = candidates[0].cp
  const weights = candidates.map((c) => Math.exp(Math.max(-60, (c.cp - best) / s.temperature)))
  const total = weights.reduce((a, b) => a + b, 0)
  let r = rng() * total
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i]
    if (r <= 0) return candidates[i].uci
  }
  return candidates[0].uci
}

/** Minimum time a bot takes to answer, so low-rated bots do not reply instantly like a machine. */
export function humanDelayMs(elo: number, rng: () => number): number {
  const base = elo < 1000 ? 600 : elo < 1800 ? 450 : 300
  return Math.round(base + rng() * (elo < 1500 ? 900 : 500))
}
