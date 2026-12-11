/**
 * Skill levels offered at sign-up, modelled on chess.com's "what's your chess level?" step.
 * The starting Elo values are mirrored in the database (`skill_start_rating()` in
 * supabase/migrations/0007_elo_start_values.sql), which is what actually decides the Elo: the value
 * chosen here is only sent as sign-up metadata and is whitelisted server-side.
 */
export type SkillLevel = 'new' | 'beginner' | 'casual' | 'larper' | 'tournament' | 'advanced'

export interface SkillOption {
  id: SkillLevel
  label: string
  rating: number
  blurb: string
  icon: string
}

export const DEFAULT_SKILL: SkillLevel = 'casual'

export const SKILL_OPTIONS: readonly SkillOption[] = [
  { id: 'new', label: 'New to chess', rating: 100, icon: '🌱', blurb: 'I am just learning how the pieces move.' },
  { id: 'beginner', label: 'Beginner', rating: 400, icon: '♟️', blurb: 'I know the rules and play now and then.' },
  { id: 'casual', label: 'Casual player', rating: 800, icon: '☕', blurb: 'I play for fun and know some openings and tactics.' },
  { id: 'larper', label: 'Chess larper', rating: 800, icon: '🎭', blurb: 'I like the look of chess more than the grind. Same start as casual.' },
  { id: 'tournament', label: 'Tournament player', rating: 1500, icon: '🏆', blurb: 'I have played in tournaments or at a club.' },
  { id: 'advanced', label: 'Advanced', rating: 1800, icon: '👑', blurb: 'I study seriously and win against most players.' },
]

const BY_ID = new Map(SKILL_OPTIONS.map((o) => [o.id as string, o]))

export function isSkillLevel(value: unknown): value is SkillLevel {
  return typeof value === 'string' && BY_ID.has(value)
}

/** Looks a stored level up; anything unknown is treated as the default, matching the database. */
export function skillOption(value: unknown): SkillOption {
  return (isSkillLevel(value) ? BY_ID.get(value) : BY_ID.get(DEFAULT_SKILL)) as SkillOption
}

export function startingRating(value: unknown): number {
  return skillOption(value).rating
}
