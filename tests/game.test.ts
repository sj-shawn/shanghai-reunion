import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addPlayer, createRoom, advance, controlRoom, makeDemo, play, view, wakeAt } from '../server/game'
import { validateRules } from '../server/validate'
import { defaultLook, defaults, mm, sites, type Rules } from '../shared/domain'

const profile = (id: string) => ({ id, name: id, ...defaultLook })
function prepared(n = 4, rules: Rules = defaults) {
  const room = createRoom('000001', 'd', rules)
  for (let i = 1; i <= n; i++) addPlayer(room, profile('p' + i))
  controlRoom(room, 'd', 'assign', { goal: 'bund' }, 0)
  return room
}
function active(n = 4, rules: Rules = defaults) {
  const room = prepared(n, rules)
  for (const p of room.players) play(room, p.profile.id, 'arrive', {}, 0)
  controlRoom(room, 'd', 'start', {}, 0)
  return room
}

test('draw without replacement, private starting points, all players must be ready', () => {
  const room = prepared(8)
  assert.equal(new Set(room.players.map((x) => x.data.origin)).size, 8)
  const player = view(room, 'p1', 0)
  assert.ok(player.personal?.origin)
  assert.equal(player.control, undefined)
  assert.ok(player.players.every((p) => !('origin' in p) && !('where' in p)))
  assert.equal(view(room, 'd', 0).control?.goal, 'bund')
  assert.throws(() => view(room, 'stranger', 0), /房间/)
  assert.throws(() => controlRoom(room, 'd', 'start', {}, 0), /确认/)
  assert.throws(() => controlRoom(room, 'p1', 'unassign', {}, 0), /导演/)
  controlRoom(room, 'd', 'unassign', {}, 0)
  assert.equal(room.status, 'lobby')
  assert.equal(room.players[0].data.origin, undefined)
  assert.throws(() => addPlayer(room, profile('extra')), /已满/)
})

test('deterministic clock, targeted distribution and exactly-once after pause', () => {
  const room = active()
  const entry = {
    title: '隐藏预告',
    text: '只给一号',
    target: 'p1',
    timing: 'fixed',
    after: 30,
    kind: 'clue',
  }
  controlRoom(room, 'd', 'publish', entry, 0)
  assert.equal(wakeAt(room), 30000)
  assert.ok(!JSON.stringify(view(room, 'p1', 0)).includes('隐藏预告'))
  controlRoom(room, 'd', 'pause', {}, 15_000)
  assert.equal(wakeAt(room), null)
  assert.equal(advance(room, 500_000), false)
  assert.throws(() => play(room, 'p1', 'spend', { amount: 99, kind: '交通' }, 490_000), /进行/)
  controlRoom(room, 'd', 'resume', {}, 500_000)
  assert.equal(wakeAt(room), 515_000)
  assert.equal(advance(room, 514_999), false)
  assert.equal(advance(room, 515_000), true)
  assert.equal(advance(room, 515_001), false)
  assert.equal(room.players[0].data.clues.length, 2)
  assert.equal(room.players[1].data.clues.length, 1)
  advance(room, 485000 + 50 * mm)
  assert.equal(room.players[0].data.tasks.length, 3)
  assert.equal(room.players[0].data.clues[0].place, 'bund')
  advance(room, 485000 + 120 * mm)
  assert.equal(room.status, 'timeout')
  assert.equal(wakeAt(room), null)
  assert.equal(advance(room, 999 * mm), false)
})

test('random drop range, cancelling, manual-only mode and validation', () => {
  const room = active(3, { ...defaults, mode: 'random' })
  assert.ok(room.autoAt! >= mm * 5 && room.autoAt! <= mm * 15)
  const post = {
    kind: 'task',
    title: '观察',
    text: '看看街景',
    target: 'all',
    timing: 'random',
    after: 2,
    until: 12,
  }
  controlRoom(room, 'd', 'publish', post, 0)
  assert.ok(room.queue[0].due >= 2000 && room.queue[0].due <= 12000)
  controlRoom(room, 'd', 'cancel', { id: room.queue[0].id }, 0)
  controlRoom(room, 'd', 'mode', { mode: 'manual', interval: 5 }, 0)
  advance(room, 100 * mm)
  assert.ok(room.players.every((p) => p.data.tasks.length === 1 && p.data.clues.length === 1))
  assert.throws(() => controlRoom(room, 'd', 'publish', post, 100 * mm), /晚于/)
  assert.throws(() => validateRules({ ...defaults, pool: ['bund', 'bund'] }))
  assert.throws(() => validateRules({ ...defaults, mode: '__proto__' }))
  assert.throws(() => validateRules({ ...defaults, interval: 0 }))
  assert.throws(() => validateRules({ ...defaults, pool: sites.map((s) => s.name) }))
})

test('only a checked-in player can submit, director may return or approve once', () => {
  const room = active()
  controlRoom(
    room,
    'd',
    'publish',
    {
      kind: 'task',
      title: '探路',
      text: '找到大楼',
      place: 'wukang',
      target: 'p1',
      timing: 'now',
      review: true,
    },
    10,
  )
  const p = room.players[0],
    task = p.data.tasks[0]
  play(room, 'p1', 'checkin', { place: 'yu' }, 20)
  assert.throws(() => play(room, 'p1', 'finish', { id: task.id }, 25), /武康大楼/)
  play(room, 'p1', 'checkin', { place: 'wukang' }, 30)
  play(room, 'p1', 'finish', { id: task.id }, 35)
  assert.equal(p.data.clues.length, 1)
  assert.equal(view(room, 'd', 35).control?.pending[0].title, '探路')
  const review = { player: 'p1', id: task.id, approve: false }
  controlRoom(room, 'd', 'review', review, 40)
  assert.equal(task.returned, true)
  play(room, 'p1', 'finish', { id: task.id }, 50)
  controlRoom(room, 'd', 'review', { ...review, approve: true }, 60)
  assert.equal(task.doneAt, 60)
  assert.throws(() => controlRoom(room, 'd', 'review', { ...review, approve: true }, 61))
  assert.throws(() => play(room, 'p1', 'finish', { id: task.id }, 62))
  assert.equal(p.data.clues.length, 2)
  assert.equal(room.players[1].data.tasks.length, 1)
})

test('cash is tracked in whole fen, cannot overspend, only undo latest', () => {
  const room = active()
  const data = room.players[0].data
  const spend = (amount: number) => play(room, 'p1', 'spend', { amount, kind: '交通', memo: '不公开' }, 10)
  for (const amount of [0, 0.1, -1, 10001, NaN, Infinity]) assert.throws(() => spend(amount))
  spend(201)
  const id = data.expenses[0].id
  spend(9799)
  assert.equal(data.balance, 0)
  assert.throws(() => spend(1))
  assert.ok(!JSON.stringify(view(room, 'd', 0)).includes('不公开'))
  assert.throws(() => play(room, 'p1', 'undo', { id }, 0))
  play(room, 'p1', 'undo', { id: data.expenses[0].id }, 0)
  assert.equal(data.balance, 9799)
})

test('expiring invitation is private, single-use and merges entire groups', () => {
  const room = active()
  const code = (name: string, t: number) => play(room, name, 'ticket', {}, t).ticket!.code
  const join = (name: string, code: string, t: number) => play(room, name, 'meet', { code }, t)
  const first = code('p1', 0)
  assert.ok(!JSON.stringify(view(room, 'd', 0)).includes('"ticket"'))
  assert.throws(() => join('p1', first, 1), /伙伴/)
  assert.throws(() => join('p2', first, 90_000), /过期/)
  const next = code('p1', 91000)
  join('p2', next, 92000)
  assert.throws(() => join('p3', next, 92500), /过期/)
  join('p4', code('p3', 95000), 96000)
  assert.equal(room.status, 'running')
  join('p2', code('p4', 97000), 98000)
  assert.equal(new Set(room.players.map((p) => p.team)).size, 1)
  assert.equal(room.status, 'won')
  assert.equal(view(room, 'p1', 120000).elapsed, 98000)
  assert.throws(() => code('p1', 120001))
})

test('demo can be completed alone by following map hints', () => {
  const room = makeDemo(profile('main'), '123456', 1000)
  const p = room.players[0]
  play(room, 'main', 'checkin', { place: 'yu' }, 2000)
  play(room, 'main', 'finish', { id: p.data.tasks[0].id }, 3000)
  assert.equal(p.data.clues.length, 2)
  assert.equal(p.data.tasks[0].place, 'wukang')
  for (let i = 0; i < 3; i++) play(room, 'main', 'checkin', { place: p.data.clues[0].place }, 4000 + i)
  assert.equal(room.status, 'won')
})
