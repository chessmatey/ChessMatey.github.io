import type { MoveClass } from './classify'
import { asset } from '../asset'

// Display order for the SummaryCard classification table, matching a live chess.com Game
// Review (2026-07-08 checkpoint, game 171190174548). Forced is our own proprietary class
// (no chess.com equivalent) and is intentionally excluded.
export const CLASS_DISPLAY_ORDER: MoveClass[] = [
  'Brilliant', 'Great', 'Book', 'Best', 'Excellent', 'Good', 'Inaccuracy', 'Mistake', 'Miss', 'Blunder',
]

export const CLASS_ICON: Record<MoveClass, string> = {
  Book:        asset('/marks/book_128x.png'),
  Brilliant:   asset('/marks/brilliant_128x.png'),
  Great:       asset('/marks/great_find_128x.png'),
  Best:        asset('/marks/best_128x.png'),
  Excellent:   asset('/marks/excellent_128x.png'),
  Good:        asset('/marks/good_128x.png'),
  Inaccuracy:  asset('/marks/inaccuracy_128x.png'),
  Mistake:     asset('/marks/mistake_128x.png'),
  Blunder:     asset('/marks/blunder_128x.png'),
  Miss:        asset('/marks/miss.svg'),
  Forced:      asset('/marks/forced_128x.png'),
}
