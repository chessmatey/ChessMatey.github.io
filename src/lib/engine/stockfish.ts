/**
 * Browser wrapper around the real Stockfish engine (WebAssembly, single-threaded build)
 * running in a Web Worker. Nothing here fakes a move: every move and evaluation comes from the engine.
 *
 * The engine files are copied from the `stockfish` npm package into public/stockfish/ by
 * scripts/copy-stockfish.mjs (runs on `npm install`). If they are missing, create() rejects with a clear error.
 */
import { parseBestMove, parseInfo, type InfoLine, type Score } from './uci'

export interface Level {
  id: 'beginner' | 'easy' | 'intermediate' | 'advanced' | 'expert' | 'maximum'
  label: string
  /** Stockfish "Skill Level" option, 0-20 */
  skill: number
  /** thinking time per move */
  movetime: number
  /** search depth cap (optional) */
  depth?: number
  blurb: string
}

// Strength is set with Stockfish's own Skill Level option plus a time/depth cap.
// These levels are NOT calibrated to Elo ratings.
export const LEVELS: Level[] = [
  { id: 'beginner', label: 'Beginner', skill: 0, movetime: 50, depth: 1, blurb: 'Plays quickly and makes frequent mistakes.' },
  { id: 'easy', label: 'Easy', skill: 4, movetime: 150, depth: 4, blurb: 'Sees a few moves ahead; misses most tactics.' },
  { id: 'intermediate', label: 'Intermediate', skill: 9, movetime: 400, depth: 8, blurb: 'Solid, but beatable with a plan.' },
  { id: 'advanced', label: 'Advanced', skill: 14, movetime: 800, depth: 12, blurb: 'Rarely drops material.' },
  { id: 'expert', label: 'Expert', skill: 19, movetime: 1500, blurb: 'Very strong. Punishes every error.' },
  { id: 'maximum', label: 'Maximum', skill: 20, movetime: 3000, blurb: 'Full strength Stockfish.' },
]

export interface SearchResult {
  bestMove: string | null
  score: Score | null
  pv: string[]
  depth: number
}

interface Manifest {
  script: string
}

export class EngineUnavailableError extends Error {}

export class StockfishClient {
  private worker: Worker
  private listener: ((line: string) => void) | null = null
  private chain: Promise<unknown> = Promise.resolve()
  private terminated = false

  private constructor(worker: Worker) {
    this.worker = worker
    worker.onmessage = (e: MessageEvent) => {
      const line = typeof e.data === 'string' ? e.data : String((e.data as { data?: string })?.data ?? '')
      this.listener?.(line.trim())
    }
  }

  static async create(): Promise<StockfishClient> {
    let manifest: Manifest
    try {
      const res = await fetch('/stockfish/engine.json', { cache: 'no-cache' })
      if (!res.ok) throw new Error(String(res.status))
      manifest = (await res.json()) as Manifest
    } catch {
      throw new EngineUnavailableError(
        'The Stockfish engine files are missing. Run "npm install" (it copies them into public/stockfish) and reload.',
      )
    }
    const client = new StockfishClient(new Worker(`/stockfish/${manifest.script}`))
    await client.waitFor('uci', 'uciok', 15000)
    client.send('setoption name Hash value 32')
    await client.waitFor('isready', 'readyok', 15000)
    return client
  }

  private send(cmd: string) {
    if (!this.terminated) this.worker.postMessage(cmd)
  }

  private waitFor(cmd: string, expected: string, timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.listener = null
        reject(new EngineUnavailableError('The engine did not respond.'))
      }, timeoutMs)
      this.listener = (line) => {
        if (line === expected) {
          window.clearTimeout(timer)
          this.listener = null
          resolve()
        }
      }
      this.send(cmd)
    })
  }

  /** Runs one search at a time; later calls wait for earlier ones. */
  private search(fen: string, options: { skill?: number; movetime?: number; depth?: number }): Promise<SearchResult> {
    const run = async (): Promise<SearchResult> => {
      if (this.terminated) throw new EngineUnavailableError('Engine stopped.')
      const skill = options.skill ?? 20
      this.send(`setoption name Skill Level value ${skill}`)
      this.send('ucinewgame')
      await this.waitFor('isready', 'readyok', 15000)
      return new Promise<SearchResult>((resolve) => {
        let last: InfoLine = {}
        this.listener = (line) => {
          const info = parseInfo(line, fen)
          if (info) last = { ...last, ...info }
          const best = parseBestMove(line)
          if (best !== undefined) {
            this.listener = null
            resolve({ bestMove: best, score: last.score ?? null, pv: last.pv ?? [], depth: last.depth ?? 0 })
          }
        }
        this.send(`position fen ${fen}`)
        const limits = [
          options.depth ? `depth ${options.depth}` : '',
          options.movetime ? `movetime ${options.movetime}` : '',
        ].filter(Boolean).join(' ')
        this.send(`go ${limits || 'depth 12'}`)
      })
    }
    const next = this.chain.then(run, run)
    this.chain = next.catch(() => undefined)
    return next
  }

  /** The engine's move for a position, at the strength of `level`. */
  bestMove(fen: string, level: Level): Promise<SearchResult> {
    return this.search(fen, { skill: level.skill, movetime: level.movetime, depth: level.depth })
  }

  /** Full-strength evaluation (for analysis). Score is from White's point of view. */
  analyse(fen: string, depth = 12): Promise<SearchResult> {
    return this.search(fen, { skill: 20, depth })
  }

  /** Ask a running search to finish early. Its result is still delivered to the waiting caller. */
  stop() {
    this.send('stop')
  }

  terminate() {
    this.terminated = true
    this.worker.terminate()
  }
}
