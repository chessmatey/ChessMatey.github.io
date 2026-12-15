/**
 * Browser wrapper around the real Stockfish engine (WebAssembly, single-threaded build)
 * running in a Web Worker. Nothing here fakes a move: every move and evaluation comes from the engine.
 *
 * The engine files are copied from the `stockfish` npm package into public/stockfish/ by
 * scripts/copy-stockfish.mjs (runs on `npm install`). If they are missing, create() rejects with a clear error.
 */
import { parseBestMove, parseInfo, scoreToCp, type InfoLine, type Score } from './uci'
import { pickWeakMove, strengthFor, type Candidate } from '../bots/strength'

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

  /** Runs one search at a time; later calls wait for earlier ones. Every call sets every option, so settings never leak between uses. */
  private search(
    fen: string,
    options: { skill?: number; movetime?: number; depth?: number; limitElo?: number; multipv?: number },
    onLine?: (info: InfoLine) => void,
  ): Promise<SearchResult> {
    const run = async (): Promise<SearchResult> => {
      if (this.terminated) throw new EngineUnavailableError('Engine stopped.')
      this.send(`setoption name Skill Level value ${options.skill ?? 20}`)
      if (options.limitElo) {
        this.send('setoption name UCI_LimitStrength value true')
        this.send(`setoption name UCI_Elo value ${options.limitElo}`)
      } else {
        this.send('setoption name UCI_LimitStrength value false')
      }
      this.send(`setoption name MultiPV value ${options.multipv ?? 1}`)
      this.send('ucinewgame')
      await this.waitFor('isready', 'readyok', 15000)
      return new Promise<SearchResult>((resolve) => {
        let last: InfoLine = {}
        this.listener = (line) => {
          const info = parseInfo(line, fen)
          if (info) {
            onLine?.(info)
            if (!info.multipv || info.multipv === 1) last = { ...last, ...info }
          }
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

  /**
   * The bot's move for a position at a target Elo (see bots/strength.ts for how the Elo is produced).
   * `legal` lists every legal move in UCI notation (used for the occasional careless move of the weakest bots).
   */
  async botMove(fen: string, elo: number, legal: string[], rng: () => number = Math.random): Promise<SearchResult> {
    const s = strengthFor(elo)
    if (s.mode !== 'weak') {
      return this.search(fen, { skill: 20, movetime: s.movetime, limitElo: s.mode === 'uci' ? s.uciElo : undefined })
    }
    // Weak bot: look at the best few moves, then choose among them like a human who misses things.
    const lines = new Map<number, { uci: string; cp: number; depth: number }>()
    const mover = fen.split(' ')[1] === 'b' ? -1 : 1
    const res = await this.search(fen, { skill: s.skill, movetime: s.movetime, depth: s.depth, multipv: s.multipv }, (info) => {
      const first = info.pv?.[0]
      if (!info.score || !first) return
      const rank = info.multipv ?? 1
      const prev = lines.get(rank)
      if (!prev || (info.depth ?? 0) >= prev.depth) lines.set(rank, { uci: first, cp: scoreToCp(info.score) * mover, depth: info.depth ?? 0 })
    })
    const candidates: Candidate[] = [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => ({ uci: v.uci, cp: v.cp }))
    const move = pickWeakMove(candidates, legal, s, rng) ?? res.bestMove
    return { ...res, bestMove: move }
  }

  /** Full-strength evaluation (for analysis and hints). Score is from White's point of view. */
  analyse(fen: string, depth = 12): Promise<SearchResult> {
    return this.search(fen, { skill: 20, depth })
  }

  /** The engine's best `count` moves for a position at full strength, best first, centipawns from White's point of view (used by the moderators' fair-play check). */
  async topMoves(fen: string, depth: number, count: number): Promise<{ uci: string; cp: number }[]> {
    const lines = new Map<number, { uci: string; cp: number; depth: number }>()
    await this.search(fen, { depth, multipv: count }, (info) => {
      const first = info.pv?.[0]
      if (!info.score || !first) return
      const rank = info.multipv ?? 1
      const prev = lines.get(rank)
      if (!prev || (info.depth ?? 0) >= prev.depth) lines.set(rank, { uci: first, cp: scoreToCp(info.score), depth: info.depth ?? 0 })
    })
    return [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => ({ uci: v.uci, cp: v.cp }))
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
