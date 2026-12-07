import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { LESSONS, type Step } from './lessons'

const strip = (s: string) => s.replace(/[+#]/g, '')

function position(step: Step): Chess {
  const chess = new Chess(step.fen)
  for (const m of step.moves ?? []) chess.move(m)
  return chess
}

describe('lesson content', () => {
  for (const lesson of LESSONS) {
    describe(lesson.id, () => {
      lesson.steps.forEach((step, i) => {
        it(`step ${i + 1} (${step.title}) has a legal position`, () => {
          expect(() => position(step)).not.toThrow()
        })
        if (step.exercise) {
          const ex = step.exercise
          it(`step ${i + 1} exercise: every accepted answer is a legal move`, () => {
            for (const a of ex.answers) {
              const moves = position(step).moves().map(strip)
              expect(moves.includes(strip(a))).toBe(true)
            }
          })
        }
      })
    })
  }

  it('checkmate exercises really are checkmate', () => {
    const mates = ['mates-patterns']
    for (const lesson of LESSONS.filter((l) => mates.includes(l.id))) {
      for (const step of lesson.steps) {
        if (!step.exercise) continue
        const chess = position(step)
        chess.move(step.exercise.answers[0])
        expect(chess.isCheckmate()).toBe(true)
      }
    }
  })

  it('has unique lesson ids and the stalemate example is a stalemate', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length)
    const stale = LESSONS.find((l) => l.id === 'endgame-basics')!.steps.find((s) => s.title.startsWith('Beware'))!
    expect(position(stale).isStalemate()).toBe(true)
  })
})
