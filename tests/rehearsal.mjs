// Real time, no virtual clock. Let the server run without polling between the checks.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, writeFileSync, existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { resolve, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { DatabaseSync } from 'node:sqlite'

const root = resolve(process.argv[2] || '.')
const out = resolve('.tmp/code-nex/rehearsal')
mkdirSync(out, { recursive: true })
const data = mkdtempSync(join(out, 'run-'))
const listener = createServer()
listener.listen(0, '127.0.0.1')
await once(listener, 'listening')
const port = listener.address().port
await new Promise((r) => listener.close(r))
const base = 'http://127.0.0.1:' + port
const portable = join(root, 'runtime/node.exe')
const server = spawn(existsSync(portable) ? portable : process.execPath, ['dist/server.mjs'], {
  cwd: root,
  env: { ...process.env, PORT: String(port), GAME_DATA: data },
  windowsHide: true,
})
server.stderr.on('data', (d) => process.stderr.write(d))
const timeline = []
function mark(label, elapsed) {
  timeline.push({ label, gameTimeMs: elapsed, at: new Date().toISOString() })
  console.log('✓', label, elapsed)
}
async function send(user, op, fields = {}) {
  const res = await fetch(base + '/api', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(user.token ? { Authorization: 'Bearer ' + user.token } : {}),
    },
    body: JSON.stringify({ op, room: user.room, ...fields }),
  })
  const body = await res.json()
  assert.ok(res.ok, body.error)
  if (body.token) user.token = body.token
  user.room = body.state.room?.code
  return body
}
try {
  for (let n = 0; n < 80; n++) {
    if (
      await fetch(base + '/api/health').then(
        (r) => r.ok,
        () => false,
      )
    )
      break
    await delay(100)
  }
  const d = {},
    a = {},
    b = {}
  for (const [user, username] of [
    [d, 'director'],
    [a, 'north'],
    [b, 'south'],
  ])
    await send(user, 'register', { username, name: username, password: 'rehearsal-only' })
  await send(d, 'create', {
    rules: { duration: 5, mode: 'fixed', interval: 1, budget: 100, pool: ['bridge', 'lane', 'people'] },
  })
  for (const player of [a, b]) await send(player, 'join', { code: d.room })
  await send(d, 'assign', { goal: 'bund' })
  for (const player of [a, b]) await send(player, 'arrive')
  const target = (await send(a, 'state')).state.me.id
  await send(d, 'publish', {
    kind: 'clue',
    title: '定时广播',
    text: '听一听钟声。',
    timing: 'fixed',
    target: 'all',
    after: 10,
  })
  const scheduled = await send(d, 'publish', {
    kind: 'task',
    title: '随机定向任务',
    text: '找一个方形的路牌。',
    timing: 'random',
    target,
    after: 18,
    until: 27,
  })
  const due = scheduled.state.room.control.queue.find((q) => q.random).due
  assert.ok(due >= 18000 && due <= 27000)
  await send(d, 'start')
  mark('start', 0)
  await delay(4100)
  const paused = await send(d, 'pause')
  const elapsed = paused.state.room.elapsed
  assert.ok(elapsed < 10000)
  await delay(8200)
  const during = (await send(a, 'state')).state.room
  assert.equal(during.elapsed, elapsed)
  assert.equal(during.personal.clues.length, 1)
  mark('wall clock advanced past first due time while paused, no delivery', elapsed)
  await send(d, 'resume')
  const resumed = Date.now()
  const waitUntil = async (when) => delay(Math.max(0, when - elapsed - (Date.now() - resumed)))
  // Inspect the test database first. A /state call alone could also trigger a due event.
  const snapshot = () => {
    const db = new DatabaseSync(join(data, 'reunion.sqlite'), { readOnly: true })
    try {
      return JSON.parse(db.prepare('SELECT game FROM games WHERE code=?').get(d.room).game)
    } finally {
      db.close()
    }
  }
  await waitUntil(12500)
  const first = snapshot()
  for (const p of first.players) {
    assert.deepEqual(
      p.data.clues.filter((c) => c.title === '定时广播').map((c) => c.at),
      [10000],
    )
    assert.equal(p.data.tasks.length, 1)
  }
  mark('timed broadcast delivered by background timer to both players', 10000)
  await waitUntil(30000)
  const second = snapshot()
  assert.deepEqual(
    second.players[0].data.tasks.filter((t) => t.title === '随机定向任务').map((t) => t.at),
    [due],
  )
  assert.equal(second.players[1].data.tasks.length, 1)
  mark('random private delivery at the selected time, no copy to peer', due)
  await waitUntil(63000)
  assert.ok(
    snapshot().players.every((p) => p.data.clues.some((c) => c.at === 60000 && c.title === '共同的方向')),
  )
  mark('first automatic clue to both players', 60000)
  await waitUntil(123000)
  assert.ok(snapshot().players.every((p) => p.data.tasks.filter((t) => t.at === 120000).length === 1))
  mark('automatic task follows clue with no connected browser', 120000)
  const ticket = (await send(a, 'ticket')).ticket
  const won = await send(b, 'meet', { code: ticket.code })
  assert.equal(won.state.room.status, 'won')
  mark('one-time meeting confirmed', won.state.room.elapsed)
  writeFileSync(
    join(out, 'result.json'),
    JSON.stringify({ ok: true, embedded: existsSync(portable), timeline }, null, 2),
  )
} finally {
  if (server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, 'exit')
    server.kill()
    await stopped
  }
}
