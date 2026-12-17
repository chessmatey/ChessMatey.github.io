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

// The strongest build: Stockfish 19 with its full neural network, single-threaded (it needs no special HTTP headers). It is about 99 MB,
// so it is kept in its own folder and only downloaded by the browser when someone plays Boppy Fisher.
try {
  const maxDir = join('node_modules', 'stockfish-max', 'bin')
  if (!existsSync(maxDir)) throw new Error('node_modules/stockfish-max/bin not found')
  const files = readdirSync(maxDir)
  const script = files.find((f) => /^stockfish-[\d.]+-single\.js$/.test(f))
  if (!script) throw new Error(`no full single-threaded build in ${maxDir}: ${files.join(', ')}`)
  const outMax = join('public', 'stockfish-max')
  mkdirSync(outMax, { recursive: true })
  const stem = script.replace(/\.js$/, '')
  for (const f of files) if (f === `${stem}.js` || f === `${stem}.wasm`) copyFileSync(join(maxDir, f), join(outMax, f))
  writeFileSync(join(outMax, 'engine.json'), JSON.stringify({ script }) + '\n')
  console.log(`Stockfish (maximum): copied ${script} (and its .wasm) to ${outMax}`)
} catch (err) {
  console.warn(`Stockfish (maximum): not installed (${err.message}). Boppy Fisher will be unavailable.`)
}
