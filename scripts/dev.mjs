// One command for local development: FastAPI (with reload) + Vite (hot reload, proxies /api).
//   npm run dev
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const win = process.platform === 'win32'
const venvPython = join(root, 'backend', '.venv', win ? 'Scripts/python.exe' : 'bin/python')
const python = existsSync(venvPython) ? venvPython : 'python'

const procs = [
  spawn(python, ['-m', 'uvicorn', 'app.main:app', '--reload', '--host', '127.0.0.1', '--port', '8000'], {
    cwd: join(root, 'backend'), stdio: 'inherit',
  }),
  spawn(win ? 'npm.cmd' : 'npm', ['run', 'dev', '--', '--strictPort', '--port', '5173'], {
    cwd: join(root, 'frontend'), stdio: 'inherit', shell: win,
  }),
]

// Kill each server with its children. On Windows p.kill() only ends the parent: uvicorn's reload worker would live
// on, keep port 8000 and keep answering with stale code. taskkill /T ends the whole tree.
const stop = () => procs.forEach((p) => {
  if (p.exitCode !== null) return
  if (win) spawnSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore' })
  else p.kill()
})
procs.forEach((p) => p.on('exit', (code) => { if (code) { console.error(`process exited with ${code}`); stop(); process.exit(code) } }))
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { stop(); process.exit(0) })  // SIGHUP: console window closed
process.on('exit', stop)
console.log('\n  MEDORY dev: app on http://localhost:5173  (API on http://127.0.0.1:8000)\n')
