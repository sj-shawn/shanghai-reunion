import { mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gameServer } from './http'
import { GameStore } from './store'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const dir = resolve(process.env.GAME_DATA || resolve(root, '.data'))
mkdirSync(dir, { recursive: true })
const db = new GameStore(resolve(dir, 'reunion.sqlite'))
const lan = process.argv.includes('--lan')
const port = Number(process.env.PORT || (lan ? 4175 : 4173))
const address = 'http://127.0.0.1:' + port
const launch = process.argv.includes('--open')
function showPage() {
  if (!launch || process.env.GAME_NO_OPEN === '1' || process.platform !== 'win32') return
  const child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', address], {
    windowsHide: true,
    stdio: 'ignore',
    detached: true,
  })
  child.once('error', () => console.log('请在浏览器打开 ' + address))
  child.unref()
}
const server = gameServer(db, resolve(root, 'dist/client'), process.argv.includes('--dev'))
server.once('error', async (err: NodeJS.ErrnoException) => {
  db.close()
  if (launch && err.code === 'EADDRINUSE') {
    const running = await fetch(address + '/api/health', { signal: AbortSignal.timeout(1800) })
      .then(
        (r) => r.json(),
        () => null,
      )
      .catch(() => null)
    if (running?.app === 'shanghai-reunion') {
      console.log('此端口已有运行中的真人寻踪，打开原来的游戏服务。')
      showPage()
      return
    }
  }
  console.error('无法启动，请检查端口是否已被占用。', err.message)
  process.exitCode = 1
})
server.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
  console.log('\n真人寻踪 · 上海站\n本机入口   ' + address)
  if (lan) {
    console.log('仅用于可信的封闭局域网，连接使用 HTTP。')
    for (const list of Object.values(networkInterfaces()))
      for (const a of list ?? []) {
        if (!a.internal && a.family === 'IPv4') console.log('局域网入口   http://' + a.address + ':' + port)
      }
  }
  console.log('\n游戏期间请保留本窗口。按 Ctrl+C 关闭服务，停拍前请先在导演台暂停游戏。\n')
  showPage()
})
for (const event of ['SIGINT', 'SIGTERM']) process.once(event, () => server.close(() => db.close()))
