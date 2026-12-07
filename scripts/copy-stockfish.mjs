// Copies the single-threaded WebAssembly build of Stockfish from node_modules into public/stockfish/
// and writes engine.json so the app knows which file to load. Runs automatically after `npm install`.
// It never fails the install: if the engine is missing, the Computer and Analysis pages say so.
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const srcDir = join('node_modules', 'stockfish', 'src')
const outDir = join('public', 'stockfish')

try {
  if (!existsSync(srcDir)) throw new Error('node_modules/stockfish/src not found (is the "stockfish" package installed?)')
  const files = readdirSync(srcDir)
  // Prefer the lite/single-threaded build: it needs no special HTTP headers.
  const script =
    files.find((f) => /single\.js$/.test(f) && !/lite/.test(f)) ??
    files.find((f) => /lite-single\.js$/.test(f)) ??
    files.find((f) => /single.*\.js$/.test(f))
  if (!script) throw new Error(`no single-threaded Stockfish build found in ${srcDir}: ${files.join(', ')}`)
  mkdirSync(outDir, { recursive: true })
  const stem = script.replace(/\.js$/, '')
  for (const f of files) if (f.startsWith(stem)) copyFileSync(join(srcDir, f), join(outDir, f))
  writeFileSync(join(outDir, 'engine.json'), JSON.stringify({ script }) + '\n')
  console.log(`Stockfish: copied ${script} (and its .wasm) to ${outDir}`)
} catch (err) {
  console.warn(`Stockfish: not installed (${err.message}). Computer play and analysis will be unavailable.`)
}
