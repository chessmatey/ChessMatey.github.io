/**
 * Glicko-2 rating system (Glickman, 2013) plus rating-eligibility rules.
 *
 * Pure functions, no imports: this file is shared by the browser app and by the
 * Supabase Edge Functions (Deno), so it must stay dependency-free.
 * The server is the only place that is allowed to apply rating changes.
 */

export interface GlickoRating {
  rating: number
  rd: number
  vol: number
}

export interface GlickoResult {
  opponent: GlickoRating
  /** 1 = win, 0.5 = draw, 0 = loss, from the point of view of the player being updated. */
  score: 0 | 0.5 | 1
}

export const DEFAULT_RATING: GlickoRating = { rating: 1500, rd: 350, vol: 0.06 }

const SCALE = 173.7178
const MIN_RATING = 100
const MAX_RD = 350
const MIN_RD = 30
const EPSILON = 1e-6

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI))
const expected = (mu: number, muJ: number, phiJ: number) => 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)))

/** Updates one player's rating after a rating period made up of `results`. */
export function updateGlicko2(player: GlickoRating, results: GlickoResult[], tau = 0.5): GlickoRating {
  const mu = (player.rating - 1500) / SCALE
  const phi = player.rd / SCALE
  const sigma = player.vol

  if (results.length === 0) {
    const phiStar = Math.sqrt(phi * phi + sigma * sigma)
    return clamp({ rating: player.rating, rd: phiStar * SCALE, vol: sigma })
  }

  let vInv = 0
  let deltaSum = 0
  for (const r of results) {
    const muJ = (r.opponent.rating - 1500) / SCALE
    const phiJ = r.opponent.rd / SCALE
    const gj = g(phiJ)
    const e = expected(mu, muJ, phiJ)
    vInv += gj * gj * e * (1 - e)
    deltaSum += gj * (r.score - e)
  }
  const v = 1 / vInv
  const delta = v * deltaSum

  // New volatility via the Illinois algorithm.
  const a = Math.log(sigma * sigma)
  const f = (x: number) => {
    const ex = Math.exp(x)
    const num = ex * (delta * delta - phi * phi - v - ex)
    const den = 2 * Math.pow(phi * phi + v + ex, 2)
    return num / den - (x - a) / (tau * tau)
  }

  let A = a
  let B: number
  if (delta * delta > phi * phi + v) {
    B = Math.log(delta * delta - phi * phi - v)
  } else {
    let k = 1
    while (f(a - k * tau) < 0) k++
    B = a - k * tau
  }
  let fA = f(A)
  let fB = f(B)
  let guard = 0
  while (Math.abs(B - A) > EPSILON && guard++ < 100) {
    const C = A + ((A - B) * fA) / (fB - fA)
    const fC = f(C)
    if (fC * fB <= 0) {
      A = B
      fA = fB
    } else {
      fA = fA / 2
    }
    B = C
    fB = fC
  }
  const newSigma = Math.exp(A / 2)

  const phiStar = Math.sqrt(phi * phi + newSigma * newSigma)
  const newPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v)
  const newMu = mu + newPhi * newPhi * deltaSum

  return clamp({ rating: newMu * SCALE + 1500, rd: newPhi * SCALE, vol: newSigma })
}

function clamp(r: GlickoRating): GlickoRating {
  return {
    rating: Math.max(MIN_RATING, r.rating),
    rd: Math.min(MAX_RD, Math.max(MIN_RD, r.rd)),
    vol: r.vol,
  }
}

/** Both players' new ratings after one game. `whiteScore` is 1, 0.5 or 0. */
export function rateGame(
  white: GlickoRating,
  black: GlickoRating,
  whiteScore: 0 | 0.5 | 1,
): { white: GlickoRating; black: GlickoRating } {
  const blackScore = (1 - whiteScore) as 0 | 0.5 | 1
  return {
    white: updateGlicko2(white, [{ opponent: black, score: whiteScore }]),
    black: updateGlicko2(black, [{ opponent: white, score: blackScore }]),
  }
}

export interface RatingEligibilityInput {
  rated: boolean
  /** Number of half-moves actually played. */
  plyCount: number
  whiteId: string
  blackId: string
  /** Rated games already finished between this exact pair in the last 24h. */
  pairGamesLast24h: number
}

export const MIN_PLIES_FOR_RATING = 4
export const MAX_RATED_GAMES_PER_PAIR_PER_DAY = 6

/**
 * Whether a finished game may change ratings. Blocks abandoned-at-move-one games,
 * self-play and repeated play between the same two accounts (rating farming).
 */
export function isRatedEligible(i: RatingEligibilityInput): { eligible: boolean; reason?: string } {
  if (!i.rated) return { eligible: false, reason: 'casual game' }
  if (i.whiteId === i.blackId) return { eligible: false, reason: 'same player on both sides' }
  if (i.plyCount < MIN_PLIES_FOR_RATING) return { eligible: false, reason: 'too few moves played' }
  if (i.pairGamesLast24h >= MAX_RATED_GAMES_PER_PAIR_PER_DAY) {
    return { eligible: false, reason: 'pair limit reached' }
  }
  return { eligible: true }
}
