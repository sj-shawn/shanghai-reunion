import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const api = spawn(process.execPath, ['--import', 'tsx', '--watch', 'server/main.ts', '--dev'], {
  stdio: 'inherit',
  env: { ...process.env, PORT: '4174', GAME_DATA: process.env.GAME_DATA || '.data/dev' },
})
const ui = await createServer()
await ui.listen()
ui.printUrls()
const stop = async () => {
  api.kill()
  await ui.close()
}
api.on('exit', () => ui.close())
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
