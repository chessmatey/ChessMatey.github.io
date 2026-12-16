// Combines the shard results, fits Elo for every bot against the anchors and writes calibration.md / calibration.json.
// Usage: npx vite-node scripts/calibrate/fit.ts -- <directory with results-*.json>
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BOTS } from '../../src/lib/bots/roster'
import { fitRatings, type GameResult } from '../../src/lib/bots/calibration'
import { ANCHORS } from './anchors'

const dir = process.argv.slice(2).filter((a) => a !== '--' && !a.endsWith('.ts')).pop() ?? '.'
const games: (GameResult & { plies: number })[] = []
const walk = (d: string) => {
  for (const f of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, f.name)
    if (f.isDirectory()) walk(p)
    else if (/results-\d+\.json$/.test(f.name)) games.push(...(JSON.parse(readFileSync(p, 'utf8')) as typeof games))
  }
}
walk(dir)

const fixed = Object.fromEntries(ANCHORS.map((a) => [a.id, a.elo]))
const prior = Object.fromEntries(BOTS.map((b) => [b.id, b.elo]))
const rows = fitRatings(games, { fixed, prior, priorSd: 600 })
const byId = new Map(rows.map((r) => [r.id, r]))

let md = `# Bot Elo calibration\n\n${games.length} games. Measured with Stockfish \`UCI_Elo\` anchors (1320 to 3190), so these numbers are on **Stockfish's own scale**, not chess.com's or FIDE's. Bots under 1320 are rated through chains of games against other bots, which is less precise.\n\n`
md += '| Bot | Target | Measured | Difference | Games | Score |\n| --- | ---: | ---: | ---: | ---: | ---: |\n'
const out: Record<string, { target: number; measured: number; games: number }> = {}
for (const b of [...BOTS].sort((a, c) => a.elo - c.elo)) {
  const r = byId.get(b.id)
  if (!r) { md += `| ${b.name} | ${b.elo} | no games | | 0 | |\n`; continue }
  out[b.id] = { target: b.elo, measured: Math.round(r.rating), games: r.games }
  md += `| ${b.name} | ${b.elo} | ${Math.round(r.rating)} | ${Math.round(r.rating - b.elo) >= 0 ? '+' : ''}${Math.round(r.rating - b.elo)} | ${r.games} | ${(r.score / r.games * 100).toFixed(0)}% |\n`
}
const errs = Object.values(out).map((v) => Math.abs(v.measured - v.target))
md += `\nMean absolute difference: ${(errs.reduce((a, b) => a + b, 0) / Math.max(1, errs.length)).toFixed(0)} Elo over ${errs.length} bots.\n`
writeFileSync('calibration.md', md)
writeFileSync('calibration.json', JSON.stringify(out, null, 1))
console.log(md)
