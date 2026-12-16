// Diagnostic: how does the installed Stockfish package behave as a Node child process?
import { spawn } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
const dir = 'node_modules/stockfish/src'
console.log('files:', readdirSync(dir).join(', '))
console.log('version:', JSON.parse(readFileSync('node_modules/stockfish/package.json', 'utf8')).version, process.version)
for (const f of readdirSync(dir).filter((x) => /\.js$/.test(x))) {
  await new Promise((resolve) => {
    const p = spawn(process.execPath, [`${dir}/${f}`], { stdio: 'pipe' })
    let out = '', err = ''
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d))
    p.stdin.write('uci\n')
    setTimeout(() => { p.stdin.write('isready\n') }, 3000)
    setTimeout(() => { console.log(`--- ${f}\nstdout: ${out.slice(0, 300).replace(/\n/g, ' | ')}\nstderr: ${err.slice(0, 300).replace(/\n/g, ' | ')}`); p.kill(); resolve() }, 8000)
  })
}
