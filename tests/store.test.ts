import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { existsSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GameStore } from '../server/store'
import { gameServer } from '../server/http'
import { defaultLook, defaults, mm } from '../shared/domain'

const password = 'local-rehearsal'
const register = async (store: GameStore, name: string) =>
  store.request('', { op: 'register', username: name + '-01', name, password })
function createStore(t: test.TestContext) {
  const db = new GameStore(':memory:')
  t.after(() => db.close())
  return db
}
async function cast(store: GameStore) {
  const [d, a, b] = await Promise.all(['导演', '蓝仔', '红豆'].map((name) => register(store, name)))
  const director = d.token!,
    first = a.token!,
    second = b.token!
  const setup = await store.request(director, { op: 'create', rules: defaults })
  const room = setup.state.room!.code
  const join = (token: string) => store.request(token, { op: 'join', code: room })
  await Promise.all([join(first), join(second)])
  return { director, first, second, room, a: a.state.me, b: b.state.me }
}
test('Account names, case-insensitive login, logout, expiry and session privacy', async (t) => {
  const store = createStore(t)
  const signup = await register(store, 'Mika')
  assert.equal(signup.state.username, 'mika-01')
  await assert.rejects(register(store, 'mika'), /已注册/)
  await assert.rejects(
    store.request('', { op: 'login', username: 'mika-01', password: 'incorrect' }),
    /不正确/,
  )
  const login = await store.request('', { op: 'login', username: 'MIKA-01', password })
  assert.equal(login.state.me.id, signup.state.me.id)
  assert.notEqual(login.token, signup.token)
  const state = await store.request(login.token!, { op: 'state' })
  assert.equal(state.token, undefined)
  assert.ok(!JSON.stringify(state).includes(password))
  const guest = await store.request(login.token!, { op: 'logout' })
  assert.equal(guest.state.guest, true)
  await assert.rejects(store.request(login.token!, { op: 'state' }), /过期/)
  await assert.rejects(
    store.request(guest.token!, { op: 'create', room: guest.state.room!.code, rules: defaults }),
    /登录/,
  )
  store.clean(Date.now() + 25 * 60 * mm)
  await assert.rejects(store.request(guest.token!, { op: 'state' }), /过期/)
  assert.equal((await store.request(signup.token!, { op: 'state' })).state.guest, false)
})
test('Permissions, queue targeted to only one account, and recovery after all clients leave', async (t) => {
  const store = createStore(t)
  const { director, first, second, room, a } = await cast(store)
  await assert.rejects(store.request(first, { op: 'assign', room }), /导演/)
  await assert.rejects(store.request(first, { op: 'profile', room, name: '红豆', ...defaultLook }), /昵称/)
  await store.request(director, { op: 'assign', room, goal: 'yu' })
  await assert.rejects(
    store.request(first, { op: 'profile', room, name: '这是信号', ...defaultLook }),
    /不可更改/,
  )
  await assert.rejects(store.request(second, { op: 'leave', room }), /导演/)
  await assert.rejects(store.request(second, { op: 'pause', room }), /导演/)
  await Promise.all([first, second].map((tok) => store.request(tok, { op: 'arrive', room })))
  const secret = {
    op: 'publish',
    room,
    kind: 'clue',
    title: '专属线索',
    text: '只有蓝仔看得到',
    timing: 'fixed',
    after: 2,
    target: a.id,
  }
  await store.request(director, secret)
  await assert.rejects(store.request(first, secret), /导演/)
  const t0 = Date.now()
  await store.request(director, { op: 'start', room }, t0)
  const initial = (await store.request(first, { op: 'state' }, t0 + 1999)).state.room!
  assert.equal(initial.control, undefined)
  assert.equal(initial.players[1].where, undefined)
  assert.ok(!JSON.stringify(initial).includes('专属线索'))
  store.tick(t0 + 2600)
  store.tick(t0 + 2800)
  const arr = await Promise.all(
    [first, second, director].map((token) => store.request(token, { op: 'state' }, t0 + 3000)),
  )
  assert.equal(arr[0].state.room!.personal!.clues.length, 2)
  assert.equal(arr[0].state.room!.personal!.clues[0].title, '专属线索')
  assert.equal(arr[1].state.room!.personal!.clues.length, 1)
  assert.ok(!JSON.stringify(arr[1]).includes('专属线索'))
  assert.equal(arr[2].state.room!.control!.queue.length, 0)
  assert.equal(arr[2].state.room!.personal, undefined)
  await assert.rejects(store.request(first, { op: 'end', room }), /导演/)
  await store.request(director, { op: 'end', room }, t0 + 3100)
  await store.request(first, { op: 'leave', room }, t0 + 3200)
  const other = await store.request(first, { op: 'create', rules: defaults }, t0 + 3300)
  await assert.rejects(store.request(first, { op: 'end', room }, t0 + 3400), /房间已变更/)
  assert.equal(other.state.room?.status, 'lobby')
})
test('Two service connections share a room and deliver one director plan without duplicate drops', async (t) => {
  const path = join(tmpdir(), 'shanghai-test-' + randomUUID() + '.sqlite')
  const local = new GameStore(path),
    secondService = new GameStore(path)
  t.after(() => {
    secondService.close()
    local.close()
    for (const suffix of ['', '-wal', '-shm']) if (existsSync(path + suffix)) unlinkSync(path + suffix)
  })
  const { director, first, second, room } = await cast(local)
  await local.request(director, { op: 'assign', goal: 'bund', room })
  await secondService.request(first, { op: 'arrive', room })
  await secondService.request(second, { op: 'arrive', room })
  await local.request(director, { op: 'addPlan', room, goal: 'bund' })
  const at = Date.now()
  const opening = await local.request(director, { op: 'start', room }, at)
  const schedule = opening.state.room!.control!.queue
  assert.equal(schedule.length, 5)
  for (const q of schedule) {
    const when = at + q.due
    const connections = q.random ? [local, secondService] : [secondService, local]
    for (const conn of connections) conn.tick(when)
    for (const [idx, token] of [first, second].entries()) {
      const result = (await connections[idx].request(token, { op: 'state' }, when)).state.room!
      const delivered = [...result.personal!.clues, ...result.personal!.tasks].filter(
        (item) => item.title === q.title,
      )
      assert.equal(delivered.length, 1)
      assert.equal(delivered[0].at, q.due)
    }
  }
  const end = at + schedule.at(-1)!.due + 100
  const { ticket } = await secondService.request(first, { op: 'ticket', room }, end)
  await local.request(second, { op: 'meet', room, code: ticket!.code }, end + 50)
  assert.equal((await secondService.request(director, { op: 'state' }, end + 150)).state.room?.status, 'won')
})
test('Waiting-room removal cancels private posts without leaking them to a replacement', async (t) => {
  const store = createStore(t)
  const { director, first, second, room, a, b } = await cast(store)
  await store.request(director, {
    op: 'publish',
    room,
    target: a.id,
    kind: 'task',
    timing: 'fixed',
    title: '私有预告',
    text: '单人任务',
    after: 5,
  })
  await assert.rejects(store.request(second, { op: 'remove', room, id: a.id }), /导演/)
  const next = await store.request(director, { op: 'remove', room, id: a.id })
  assert.equal(next.state.room!.control!.queue.length, 0)
  assert.equal(next.state.room!.players[0].id, b.id)
  assert.equal((await store.request(first, { op: 'state' })).state.room, null)
  await store.request(second, { op: 'leave', room })
  assert.equal((await store.request(director, { op: 'state' })).state.room!.players.length, 0)
})
test('Session survives validation rollback; simultaneous payments cannot overdraw', async (t) => {
  const store = createStore(t)
  const guest = await store.request('', { op: 'guest' })
  const token = guest.token!,
    room = guest.state.room!.code
  const purchase = () => store.request(token, { op: 'spend', amount: 6000, kind: '餐饮', memo: '测试', room })
  const payments = await Promise.allSettled([purchase(), purchase()])
  assert.equal(payments.filter((p) => p.status === 'fulfilled').length, 1)
  await assert.rejects(
    store.request(token, { op: 'profile', room, name: '测试', ...defaultLook, face: 17 }),
    /形象/,
  )
  const me = (await store.request(token, { op: 'state' })).state
  assert.equal(me.room!.personal!.balance, 4000)
  assert.equal(me.me.face, 0)
})
test('A player whose name matches a demo partner can start and restart a unique cast', async (t) => {
  const store = createStore(t)
  const named = await register(store, '小桃')
  const token = named.token!
  const start = await store.request(token, { op: 'demo' })
  const first = start.state.room!
  assert.equal(new Set(first.players.map((p) => p.name)).size, 4)
  const rounds = [first.personal!.origin]
  let code = first.code
  for (let i = 0; i < 8; i++) {
    const next = await store.request(token, { op: 'demo', room: code })
    code = next.state.room!.code
    assert.notEqual(next.state.room!.personal!.origin, rounds.at(-1))
    rounds.push(next.state.room!.personal!.origin)
  }
  assert.ok(new Set(rounds).size > 1)
})
test('HTTP contract for local app: types, invalid origin, invalid requests, private state', async (t) => {
  const store = createStore(t)
  const server = gameServer(store, 'public')
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('missing port')
  const url = 'http://127.0.0.1:' + address.port
  const post = (body: string, origin = url) =>
    fetch(url + '/api', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body })
  assert.equal((await fetch(url + '/api/health')).status, 200)
  assert.equal((await fetch(url + '/art/mascot.webp')).headers.get('content-type'), 'image/webp')
  assert.equal((await fetch(url + '/api')).status, 405)
  assert.equal((await post('{}', 'https://example.invalid')).status, 403)
  assert.equal((await post('no')).status, 400)
  assert.equal((await post('{"op":"state"}')).status, 401)
  assert.equal((await post('x'.repeat(65537))).status, 413)
  const atlas = await fetch(url + '/atlas/overview.json')
  assert.match(atlas.headers.get('content-type')!, /application\/json/)
  assert.equal(atlas.headers.get('content-encoding'), 'gzip')
  assert.equal((await atlas.json()).districts.length, 16)
  assert.equal((await fetch(url + '/package.json')).status, 404)
  const response = await post('{"op":"guest"}')
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.ok((await response.json()).state.room.demo)
})
