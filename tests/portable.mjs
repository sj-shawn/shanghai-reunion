import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { resolve, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'

if (process.platform !== 'win32') throw Error('This test requires Windows and Chrome.')
const archive = resolve(process.argv[2] || 'release/真人寻踪-全上海版-Windows-x64.zip')
const out = resolve('.tmp/code-nex')
mkdirSync(out, { recursive: true })
const tmp = mkdtempSync(join(out, 'portable 中文彩排 '))
const game = join(tmp, '真人寻踪-上海站')
const hash = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
execFileSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($env:ARCHIVE,$env:UNPACK)",
  ],
  { windowsHide: true, env: { ...process.env, ARCHIVE: archive, UNPACK: tmp } },
)
assert.deepEqual(readdirSync(tmp), ['真人寻踪-上海站'])
const files = readdirSync(game, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
const runtime = join(game, 'runtime/node.exe')
assert.equal(hash(runtime), 'f8d22c62786c547dc76b15c744e86c0ac1fe9dc38f2e0610dbad4d2b223a4544')
for (const e of files) {
  const path = join(e.parentPath, e.name)
  if (path === runtime) continue
  const relative = path.slice(game.length + 1).replaceAll('\\', '/')
  assert.match(
    relative,
    /^(?:启动真人寻踪\.cmd|局域网联机\.cmd|使用说明\.txt|docs\/licenses\/[\w.-]+\.txt|dist\/server\.mjs|dist\/client\/(?:index\.html|atlas\/(?:overview|district|street|places)\.json(?:\.gz)?|(?:art|assets)\/[\w.-]+\.(?:webp|css|js|woff2?)))$/,
  )
  assert.equal(hash(path), hash(resolve(relative)), relative)
}
assert.equal(existsSync(join(game, '.data')), false)
assert.ok(readFileSync(join(game, '使用说明.txt'), 'utf8').includes('一分钟试玩'))
assert.ok(readFileSync(join(game, '局域网联机.cmd'), 'utf8').includes('--lan'))
const probe = createServer()
probe.listen(0, '127.0.0.1')
await once(probe, 'listening')
const port = probe.address().port
await new Promise((r) => probe.close(r))
const url = 'http://127.0.0.1:' + port
// Keep the global Node installation off PATH. Launch only in the isolated, extracted copy.
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) => !['path', 'game_data', 'node_options'].includes(key.toLowerCase()),
  ),
)
Object.assign(env, { PATH: join(process.env.SystemRoot, 'System32'), GAME_NO_OPEN: '1', PORT: String(port) })
const options = { cwd: game, windowsHide: true, env }
const server = spawn(runtime, ['dist/server.mjs', '--open'], options)
server.stderr.on('data', (chunk) => process.stderr.write(chunk))
let browser
try {
  for (let i = 0; i < 80; i++) {
    const health = await fetch(url + '/api/health').then(
      (r) => r.json(),
      () => null,
    )
    if (health?.app === 'shanghai-reunion') break
    if (i === 79) throw Error('Packaged server did not start')
    await delay(125)
  }
  const output = execFileSync(process.env.ComSpec, ['/d', '/c', '启动真人寻踪.cmd'], {
    ...options,
    timeout: 8000,
    encoding: 'utf8',
  })
  assert.match(output, /已有运行中的真人寻踪/)
  browser = await chromium.launch({ headless: true, channel: process.env.CHROME_CHANNEL || 'chrome' })
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, locale: 'zh-CN' })
  page.setDefaultTimeout(8000)
  const problems = []
  page.on('pageerror', (err) => problems.push(err.message))
  page.on('response', (res) => {
    if (!res.ok() || !res.url().startsWith(url + '/')) problems.push(res.url())
  })
  await page.goto(url)
  await page.getByRole('button', { name: '查看任务' }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.locator('.atlas-message').waitFor({ state: 'hidden' })
  assert.equal(await page.locator('.region-badge').count(), 10)
  assert.equal((await fetch(url + '/atlas/places.json').then((r) => r.json())).length, 1843)
  await page.screenshot({ path: join(out, 'portable-home.png') })
  const press = (name) => page.getByRole('button', { name, exact: true }).click()
  await press('查找地点')
  assert.equal(await page.locator('.districts button').count(), 16)
  await press('在地图上查看长兴岛郊野公园')
  await page.getByRole('button', { name: '长兴岛郊野公园，已定位' }).waitFor()
  await press('恢复全图')
  await press('经典手绘')
  assert.equal(await page.locator('.location').count(), 8)
  await page.locator('.atlas').evaluate((img) => img.decode())
  assert.ok(await page.locator('.atlas').evaluate((img) => img.complete && img.naturalWidth >= 1200))
  await press('返回全市地图')
  for (const name of ['查看任务', '前往豫园', '在这里找人', '完成任务，领取线索'])
    await page.getByRole('button', { name, exact: true }).click()
  await page.getByText('线索详情', { exact: true }).waitFor()
  await page.reload()
  await page.locator('.id-lines').getByText('豫园', { exact: true }).waitFor()
  assert.ok(existsSync(join(game, '.data/reunion.sqlite')))
  assert.deepEqual(problems, [])
  const receipt = {
    at: new Date().toISOString(),
    archive,
    sha256: hash(archive),
    files: files.length,
    checks: [
      'unpack in a Chinese path with spaces',
      'application file hashes and license files',
      'no previous database or source files',
      'local runtime without system Node on PATH',
      'launcher detects running service',
      '16 districts, 1843 spots, island locator, classic view, task, visit, reward and reload',
      'no external responses or page errors',
    ],
  }
  writeFileSync(join(out, 'portable-result.json'), JSON.stringify(receipt, null, 2))
  console.log('✓ Windows package passed', receipt)
} finally {
  await browser?.close()
  if (server.exitCode === null && server.signalCode === null) {
    const exit = once(server, 'exit')
    server.kill()
    await exit
  }
}
