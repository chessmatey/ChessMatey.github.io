// The Game Review app (review/) is a separate page served at /review/, so it is opened with a full page
// load (never the client-side router) and receives the game as a ?pgn= link.
export const REVIEW_PATH = '/review/'

export function reviewUrl(pgn?: string | null): string {
  return pgn ? `${REVIEW_PATH}?pgn=${encodeURIComponent(pgn)}` : REVIEW_PATH
}

export function openReview(pgn?: string | null): void {
  window.location.assign(reviewUrl(pgn))
}
