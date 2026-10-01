// One command for local development: FastAPI (with reload) + Vite (hot reload, proxies /api).
//   npm run dev
import { spawn } from 'node:child_process'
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

const stop = () => procs.forEach((p) => !p.killed && p.kill())
procs.forEach((p) => p.on('exit', (code) => { if (code) { console.error(`process exited with ${code}`); stop(); process.exit(code) } }))
process.on('SIGINT', () => { stop(); process.exit(0) })
console.log('\n  MEDORY dev: app on http://localhost:5173  (API on http://127.0.0.1:8000)\n')
