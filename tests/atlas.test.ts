import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import test from 'node:test'
import { addPlayer, advance, controlRoom, createRoom, drawStarts, makeDemo, play, view } from '../server/game'
import { onLand, validateRules, validateSite } from '../server/validate'
import { fieldId } from '../shared/domain'
import {
  capacity,
  classicSites,
  defaultLook,
  defaults,
  districtNames,
  featured,
  mm,
  regionPlaces,
  searchPlaces,
  site,
  sites,
} from '../shared/domain'
import { cameraFor, constrain, frame, HOME, inside, maxZoom, zoomAt } from '../src/geo'
import { pointLabels } from '../src/atlasLabels'

const profile = (id: string) => ({ id, name: id, ...defaultLook })
function assigned(goal = 'bund') {
  const room = createRoom('123456', 'host', defaults)
  for (let i = 0; i < 8; i++) addPlayer(room, profile('p' + i))
  controlRoom(room, 'host', 'assign', { goal }, 0)
  return room
}
test('all district, map and search datasets agree', () => {
  assert.equal(districtNames.length, 16)
  assert.equal(sites.length, 1843)
  assert.equal(new Set(sites.map((p) => p.id)).size, sites.length)
  assert.equal(featured.length, 192)
  assert.equal(new Set(featured.map((p) => p.hint)).size, 192)
  assert.deepEqual(readFileSync('shared/atlas.json'), readFileSync('public/atlas/places.json'))
  for (const name of ['overview', 'district', 'street']) {
    const file = 'public/atlas/' + name + '.json'
    const raw = readFileSync(file)
    assert.deepEqual(gunzipSync(readFileSync(file + '.gz')), raw)
    const map = JSON.parse(String(raw))
    if (name === 'overview') {
      assert.deepEqual(map.names, districtNames)
      assert.equal(map.districts.length, 16)
    }
    assert.ok(map.lines.length > 700)
    for (const [, , coords] of map.lines)
      assert.ok(coords.length >= 4 && coords.length % 2 === 0 && coords.every(Number.isFinite))
  }
  for (const [d, spots] of regionPlaces.entries()) {
    assert.ok(spots.length >= 40)
    assert.equal(spots.filter((p) => p.featured).length, 12)
    assert.ok(searchPlaces(districtNames[d]).some((p) => p.district === d))
    for (const p of spots) assert.equal(site(p.id), p)
  }
  for (const p of classicSites) assert.equal(site(p.id)?.name, p.name)
  assert.equal(searchPlaces('  朱家角古镇  ')[0].district, 4)
  assert.equal(searchPlaces('崇明 长兴岛')[0].district, 0)
  assert.equal(searchPlaces('dIsHuiHu')[0].name, '滴水湖')
  assert.equal(searchPlaces('zjjgz')[0].name, '朱家角古镇')
  assert.equal(searchPlaces('上海站')[0].name, '上海火车站')
  assert.ok(searchPlaces('金山', 8, 'park').some((p) => p.name === '金山城市沙滩'))
  assert.equal(searchPlaces('朱家角古镇', 3).length, 0)
})
test('every named destination can be centered and selected at phone and desktop sizes', () => {
  for (const size of [
    { w: 289, h: 438 },
    { w: 878, h: 647 },
  ]) {
    for (const p of sites) {
      const f = frame(size, cameraFor(p.id, undefined, size))
      assert.ok(inside(f, p), p.name)
      assert.equal(
        pointLabels(f, p.district, { focus: p.id, here: 'people', target: 'yu' }).pins[0]?.place.id,
        p.id,
        p.name,
      )
    }
    const next = zoomAt(size, HOME, 65, 116, 9)
    assert.deepEqual(zoomAt(size, next, 65, 116, 1 / 9), HOME)
    assert.equal(constrain({ ...HOME, z: 1e6 }).z, maxZoom)
  }
})
test('starts use every eligible district once before any repeats and caps stay at eight', () => {
  const all = validateRules({ ...defaults, pool: sites.map((p) => p.id) })
  assert.equal(capacity(all), 8)
  assert.ok(Buffer.byteLength(JSON.stringify({ op: 'create', rules: all })) < 65536)
  const sequence = drawStarts(all.pool)
  assert.equal(sequence.length, sites.length)
  assert.equal(new Set(sequence).size, sites.length)
  assert.equal(new Set(sequence.slice(0, 16).map((id) => site(id)?.district)).size, 16)
  const room = assigned()
  assert.equal(new Set(room.players.map((p) => site(p.data.origin)?.district)).size, 8)
  const custom = ['people', 'bund', 'wukang', 'river', 'lane']
  assert.equal(
    new Set(
      drawStarts(custom)
        .slice(0, 3)
        .map((id) => site(id)?.district),
    ).size,
    3,
  )
  const again = makeDemo(profile('viewer'), '223344', 0, 'people')
  assert.equal(new Set(again.players.map((p) => site(p.data.origin)?.district)).size, 4)
  assert.ok(again.players.every((p) => p.data.origin !== 'people'))
})
test('a non-classic site can be a goal, a task and a private field check-in', () => {
  const island = searchPlaces('横沙乡')[0]
  assert.ok(!island.featured)
  const room = assigned(island.id)
  for (const p of room.players) play(room, p.profile.id, 'arrive', {}, 0)
  controlRoom(room, 'host', 'start', {}, 0)
  controlRoom(
    room,
    'host',
    'publish',
    { kind: 'task', title: '渡口标记', text: '查看现场标记', place: island.id, target: 'p1', timing: 'now' },
    1,
  )
  const id = room.players[1].data.tasks[0].id
  play(room, 'p1', 'checkin', { place: 'bund' }, 5)
  assert.throws(() => play(room, 'p1', 'finish', { id }, 10), /横沙乡/)
  assert.throws(() => play(room, 'p1', 'checkin', { place: '______' }, 11))
  play(room, 'p1', 'checkin', { place: island.id }, 12)
  play(room, 'p1', 'finish', { id }, 15)
  assert.equal(view(room, 'host', 16).players[1].where, island.id)
  assert.equal(view(room, 'p2', 16).players[1].where, undefined)
  advance(room, 50 * mm)
  assert.equal(room.players[0].data.clues[0].place, island.id)
})
test('city-wide replays adapt the entire mission chain to the draw and remain winnable', () => {
  for (let i = 0; i < 20; i++) {
    const room = makeDemo(profile('viewer'), '223344', 0, 'people')
    const me = room.players[0]
    assert.equal(me.data.tasks[0].place, me.data.origin)
    for (let n = 0; n < 3; n++) {
      const task = me.data.tasks[0]
      assert.ok(task.text.includes(site(task.place)?.name ?? 'missing'))
      if (n) play(room, 'viewer', 'checkin', { place: task.place }, n * 2000)
      play(room, 'viewer', 'finish', { id: task.id }, n * 2000 + 100)
      if (n < 2) assert.equal(me.data.tasks[0].place, me.data.clues[0].place)
    }
    play(room, 'viewer', 'checkin', { place: me.data.clues[0].place }, 8100)
    assert.equal(room.status, 'won')
  }
})
test('director schedule changes preserve random time, reject stale writes and rollback independently', () => {
  const room = assigned()
  const before = view(room, 'host', 0).control?.suggested
  assert.equal(before?.length, 5)
  assert.equal(view(room, 'p1', 0).control, undefined)
  controlRoom(
    room,
    'host',
    'publish',
    { kind: 'clue', title: '自行安排', text: '开局', timing: 'fixed', after: 3, target: 'all' },
    0,
  )
  assert.throws(() => controlRoom(room, 'host', 'addPlan', { goal: 'people' }, 0), /汇合点/)
  controlRoom(room, 'host', 'addPlan', { goal: 'bund' }, 0)
  assert.equal(room.queue.length, 6)
  assert.equal(room.rules.mode, 'manual')
  assert.throws(() => controlRoom(room, 'host', 'addPlan', { goal: 'bund' }, 0))
  assert.throws(() => controlRoom(room, 'host', 'unassign', {}, 0), /排期/)
  const post = room.queue.find((q) => q.random)!
  const change = {
    ...post,
    title: '新脚本',
    timing: 'random',
    after: post.earliest! / 1000,
    until: post.latest! / 1000,
  }
  controlRoom(room, 'host', 'revise', change, 0)
  const revised = room.queue.find((q) => q.id === post.id)!
  assert.equal(revised.title, '新脚本')
  assert.equal(revised.due, post.due)
  assert.equal(revised.revision, 1)
  assert.throws(() => controlRoom(room, 'host', 'revise', change, 0), /被修改/)
  controlRoom(room, 'host', 'dropPlan', {}, 0)
  assert.deepEqual(
    room.queue.map((q) => q.title),
    ['自行安排'],
  )
  assert.equal(room.rules.mode, 'fixed')
  controlRoom(room, 'host', 'addPlan', { goal: 'bund' }, 0)
  controlRoom(room, 'host', 'unassign', { discardPlan: true }, 0)
  assert.equal(room.status, 'lobby')
  assert.equal(room.queue[0].title, '自行安排')
  assert.equal(room.queue.length, 1)
})
test('60-second rehearsal respects pause and delivers the five cues exactly once', () => {
  const room = makeDemo(profile('host'), '223311', 0)
  const steps = view(room, 'host', 0).control!.suggested!
  controlRoom(room, 'host', 'addPlan', { goal: steps.at(-1)!.place }, 0)
  assert.equal(room.queue.filter((q) => q.random).length, 2)
  controlRoom(room, 'host', 'pause', {}, 2000)
  assert.equal(advance(room, 94000), false)
  assert.equal(room.queue.length, 5)
  controlRoom(room, 'host', 'resume', {}, 102000)
  assert.equal(advance(room, 160000), true)
  const p = room.players[0].data
  assert.equal(p.tasks.length, 3)
  assert.equal(p.clues.length, 4)
  assert.equal(p.clues[0].place, 'bund')
  assert.equal(room.queue.length, 0)
  assert.equal(advance(room, 160000), false)
})
test('manual field pins must be on Shanghai land and issued individually, with no shared pool leak', () => {
  const base = site('people')!
  assert.ok(onLand(9, base.east, base.south))
  const point = fieldId(9, base.east + 20, base.south, '节目组红色标记')
  const goal = fieldId(9, base.east - 10, base.south + 15, '节目组黄色标记')
  const secret = fieldId(9, base.east - 38, base.south + 21, '一号任务标志')
  assert.equal(validateSite(point), point)
  assert.equal(site(point)?.name, '节目组红色标记')
  assert.throws(() => validateSite(fieldId(3, base.east, base.south, '错误行政区')))
  assert.throws(() => validateSite(fieldId(3, 132000, 138000, '海面')))
  assert.throws(() => validateSite(fieldId(9, base.east, base.south, '某个地方'.repeat(6))))
  assert.throws(() => validateSite(fieldId(9, base.east, base.south, 'bad\nname')))
  assert.throws(() => validateSite({ id: point }))
  const rules = validateRules({ ...defaults, pool: [point, 'bund'] })
  const room = createRoom('616161', 'host', rules)
  for (const id of ['p1', 'p2']) addPlayer(room, profile(id))
  controlRoom(room, 'host', 'assign', { goal }, 0)
  const runner = room.players.find((p) => p.data.origin === point)!.profile.id
  const other = runner === 'p1' ? 'p2' : 'p1'
  const otherView = view(room, other, 0)
  assert.deepEqual(otherView.rules.pool, [])
  assert.equal(otherView.playerLimit, 2)
  assert.ok(!JSON.stringify(otherView).includes('红色标记'))
  assert.ok(!JSON.stringify(view(room, runner, 0)).includes('黄色标记'))
  for (const id of ['p1', 'p2']) play(room, id, 'arrive', {}, 0)
  controlRoom(room, 'host', 'start', {}, 0)
  play(room, runner, 'checkin', { place: point }, 0)
  assert.throws(() => play(room, other, 'checkin', { place: point }, 0), /未发给你/)
  assert.throws(() => play(room, runner, 'checkin', { place: goal }, 0), /未发给你/)
  controlRoom(
    room,
    'host',
    'publish',
    { kind: 'task', title: '找标志', text: '寻找标志', place: secret, target: runner, timing: 'now' },
    5,
  )
  play(room, runner, 'checkin', { place: secret }, 10)
  assert.throws(() => play(room, other, 'checkin', { place: secret }, 0), /未发给你/)
  assert.equal(view(room, 'host', 10).players.find((p) => p.id === runner)?.where, secret)
  advance(room, 50 * mm)
  play(room, runner, 'checkin', { place: goal }, 50 * mm)
  play(room, other, 'checkin', { place: goal }, 50 * mm)
})
