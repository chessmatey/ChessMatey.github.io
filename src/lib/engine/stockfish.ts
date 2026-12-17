/**
 * Browser wrapper around the real Stockfish engine (WebAssembly, single-threaded build)
 * running in a Web Worker. Nothing here fakes a move: every move and evaluation comes from the engine.
 *
 * The engine files are copied from the `stockfish` npm package into public/stockfish/ by
 * scripts/copy-stockfish.mjs (runs on `npm install`). If they are missing, create() rejects with a clear error.
 */
import { parseBestMove, parseInfo, scoreToCp, type InfoLine } from './uci'
import { chooseBotMove, type SearchResult } from '../bots/play'
import type { StyleId } from '../bots/style'

export type { SearchResult }

interface Manifest {
  script: string
}

export class EngineUnavailableError extends Error {}

/** 'standard' is the small engine used everywhere; 'max' is Stockfish 19 with its full network (about 99 MB), used only by Boppy Fisher. */
export type EngineVariant = 'standard' | 'max'

export class StockfishClient {
  private worker: Worker
  private listener: ((line: string) => void) | null = null
  private chain: Promise<unknown> = Promise.resolve()
  private terminated = false
  readonly variant: EngineVariant = 'standard'

  private constructor(worker: Worker, variant: EngineVariant) {
    this.variant = variant
    this.worker = worker
    worker.onmessage = (e: MessageEvent) => {
      const line = typeof e.data === 'string' ? e.data : String((e.data as { data?: string })?.data ?? '')
      this.listener?.(line.trim())
    }
  }

  static async create(variant: EngineVariant = 'standard'): Promise<StockfishClient> {
    let manifest: Manifest
    const dir = variant === 'max' ? '/stockfish-max' : '/stockfish'
    try {
      const res = await fetch(`${dir}/engine.json`, { cache: 'no-cache' })
      if (!res.ok) throw new Error(String(res.status))
      manifest = (await res.json()) as Manifest
    } catch {
      throw new EngineUnavailableError(
        variant === 'max'
          ? 'The maximum-strength engine is not part of this build. Pick another bot.'
          : 'The Stockfish engine files are missing. Run "npm install" (it copies them into public/stockfish) and reload.',
      )
    }
    const client = new StockfishClient(new Worker(`${dir}/${manifest.script}`), variant)
    // the 99 MB engine has to be downloaded and compiled first, which can take a while on a slow connection
    const patience = variant === 'max' ? 240000 : 15000
    await client.waitFor('uci', 'uciok', patience, 1500)
    client.send('setoption name Hash value 32')
    await client.waitFor('isready', 'readyok', patience, 1500)
    return client
  }

  private send(cmd: string) {
    if (!this.terminated) this.worker.postMessage(cmd)
  }

  /**
   * Sends a command and waits for the reply line. With `resendMs` the command is sent again at that interval until the reply arrives:
   * the engine's worker can still be starting up (compiling its WebAssembly) when the first command is posted, and a command that
   * arrives that early is not always answered. Repeating "uci" or "isready" is harmless.
   */
  private waitFor(cmd: string, expected: string, timeoutMs: number, resendMs?: number): Promise<void> {
    return new Promise((resolve, reject) => {
      let again: number | undefined
      const done = () => { window.clearTimeout(timer); if (again !== undefined) window.clearInterval(again) }
      const timer = window.setTimeout(() => {
        done()
        this.listener = null
        reject(new EngineUnavailableError('The engine did not respond.'))
      }, timeoutMs)
      this.listener = (line) => {
        if (line === expected) {
          done()
          this.listener = null
          resolve()
        }
      }
      this.send(cmd)
      if (resendMs) again = window.setInterval(() => this.send(cmd), resendMs)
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
  botMove(fen: string, elo: number, legal: string[], rng: () => number = Math.random, style: StyleId = 'balanced', thinkMs?: number): Promise<SearchResult> {
    return chooseBotMove((f, o, cb) => this.search(f, o, cb), fen, elo, legal, rng, style, thinkMs)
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
