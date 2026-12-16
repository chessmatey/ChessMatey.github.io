// Stockfish as a Node child process speaking UCI, exposing the same `search` shape the browser client uses.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { parseBestMove, parseInfo, type InfoLine } from '../../src/lib/engine/uci'
import type { SearchFn, SearchOptions, SearchResult } from '../../src/lib/bots/play'

export class NodeEngine {
  private proc: ChildProcessWithoutNullStreams
  private buffer = ''
  private listener: ((line: string) => void) | null = null
  private chain: Promise<unknown> = Promise.resolve()

  private constructor(proc: ChildProcessWithoutNullStreams) {
    this.proc = proc
    proc.stdout.on('data', (d: Buffer) => {
      this.buffer += d.toString()
      let i
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, i).trim()
        this.buffer = this.buffer.slice(i + 1)
        if (line) this.listener?.(line)
      }
    })
    proc.stderr.on('data', () => undefined)
  }

  static async create(): Promise<NodeEngine> {
    const dir = join('node_modules', 'stockfish', 'src')
    // The single-threaded build does not read commands from a pipe under Node; the standard build does (probed in CI) and
    // is limited to one search thread by its own option, so its strength matches what runs in the browser.
    const files = readdirSync(dir)
    const script = files.find((f) => f === 'stockfish-nnue-16.js') ?? files.find((f) => /no-simd\.js$/.test(f))
    if (!script) throw new Error('no usable Stockfish build in ' + dir)
    const e = new NodeEngine(spawn(process.execPath, [join(dir, script)]))
    await e.command('uci', 'uciok', 30000)
    await e.command('setoption name Threads value 1', null, 0)
    await e.command('setoption name Hash value 32', null, 0)
    await e.command('isready', 'readyok', 30000)
    return e
  }

  private command(cmd: string, expect: string | null, timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!expect) { this.proc.stdin.write(cmd + '\n'); resolve(); return }
      const timer = setTimeout(() => { this.listener = null; reject(new Error(`engine timeout waiting for ${expect}`)) }, timeoutMs)
      this.listener = (line) => { if (line === expect) { clearTimeout(timer); this.listener = null; resolve() } }
      this.proc.stdin.write(cmd + '\n')
    })
  }

  readonly search: SearchFn = (fen: string, options: SearchOptions, onLine?: (info: InfoLine) => void) => {
    const run = async (): Promise<SearchResult> => {
      const send = (c: string) => this.proc.stdin.write(c + '\n')
      send(`setoption name Skill Level value ${options.skill ?? 20}`)
      if (options.limitElo) { send('setoption name UCI_LimitStrength value true'); send(`setoption name UCI_Elo value ${options.limitElo}`) }
      else send('setoption name UCI_LimitStrength value false')
      send(`setoption name MultiPV value ${options.multipv ?? 1}`)
      send('ucinewgame')
      await this.command('isready', 'readyok', 30000)
      return new Promise<SearchResult>((resolve, reject) => {
        let last: InfoLine = {}
        const timer = setTimeout(() => { this.listener = null; reject(new Error('engine timeout in search')) }, 60000)
        this.listener = (line) => {
          const info = parseInfo(line, fen)
          if (info) {
            onLine?.(info)
            if (!info.multipv || info.multipv === 1) last = { ...last, ...info }
          }
          const best = parseBestMove(line)
          if (best !== undefined) {
            clearTimeout(timer)
            this.listener = null
            resolve({ bestMove: best, score: last.score ?? null, pv: last.pv ?? [], depth: last.depth ?? 0 })
          }
        }
        send(`position fen ${fen}`)
        const limits = [options.depth ? `depth ${options.depth}` : '', options.movetime ? `movetime ${options.movetime}` : ''].filter(Boolean).join(' ')
        send(`go ${limits || 'depth 12'}`)
      })
    }
    const next = this.chain.then(run, run)
    this.chain = next.catch(() => undefined)
    return next
  }

  quit() {
    try { this.proc.stdin.write('quit\n') } catch { /* already gone */ }
    setTimeout(() => this.proc.kill(), 500)
  }
}
