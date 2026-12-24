import { randomInt, randomUUID } from 'node:crypto'
import { capacity, cashTypes, defaults, defaultLook, mm, site, timeAt } from '../shared/domain'
import type {
  Brief,
  Personal,
  PlanStep,
  Profile,
  Publication,
  RecordLine,
  Reply,
  RoomView,
  Rules,
  Schedule,
  Site,
  Status,
  Task,
} from '../shared/domain'
import { demoTasks, fieldTasks, meetingHint, programSteps, replayTask } from './briefs'
import { integer, label, requireGame, validateRules, validateSite, type Fields } from './validate'
import { isFieldSite } from '../shared/domain'

type Member = {
  profile: Profile
  team: string
  ready: boolean
  data: Personal
  checkedAt: number
  hints: number
  ticket?: { code: string; expires: number }
}
export type Room = {
  code: string
  owner: string
  demo: boolean
  replay?: { step: number; task: string }
  rules: Rules
  status: Status
  players: Member[]
  // carried counts active time in earlier intervals. since is a wall-clock timestamp.
  carried: number
  since: number
  queue: Schedule[]
  restoreMode?: Rules['mode']
  history: RecordLine[]
  autoAt?: number
  wave: number
  goal?: Site
  taskDeck: number[]
}
export type Outcome = Pick<Reply, 'message' | 'ticket'>
const sample = <T>(values: readonly T[]) => values[randomInt(values.length)]
function shuffle<T>(input: readonly T[]): T[] {
  const output = [...input]
  for (let i = output.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[output[i], output[j]] = [output[j], output[i]]
  }
  return output
}
export const member = (room: Room, id: unknown) => room.players.find((p) => p.profile.id === id)
// Take one random location from each available district before drawing a second
// from any district. A small neighbourhood-only pool still works without replacement.
export function drawStarts(pool: Site[]): Site[] {
  const groups = new Map<number, Site[]>()
  for (const id of shuffle(pool)) {
    const district = site(id)!.district
    const group = groups.get(district) ?? []
    group.push(id)
    groups.set(district, group)
  }
  const result: Site[] = []
  while (groups.size) {
    for (const [district, group] of shuffle([...groups])) {
      result.push(group.pop()!)
      if (!group.length) groups.delete(district)
    }
  }
  return result
}
const limit = (r: Room) => r.rules.duration * mm
export const elapsed = (room: Room, now: number) =>
  Math.min(limit(room), room.carried + (room.status === 'running' ? Math.max(0, now - room.since) : 0))
function log(room: Room, at: number, text: string) {
  room.history.unshift({ at, text })
  if (room.history.length > 400) room.history.length = 400
}
export function createRoom(code: string, owner: string, rules: Rules): Room {
  return {
    code,
    owner,
    rules,
    demo: false,
    status: 'lobby',
    players: [],
    carried: 0,
    since: 0,
    queue: [],
    history: [],
    wave: 0,
    taskDeck: [],
  }
}
export function addPlayer(room: Room, profile: Profile) {
  requireGame(room.status === 'lobby', '已经分配起点，暂时不能加入')
  requireGame(room.players.length < capacity(room.rules), '本局人数已满')
  requireGame(!member(room, profile.id) && (room.demo || room.owner !== profile.id), '你已经在房间中')
  requireGame(!room.players.some((p) => p.profile.name === profile.name), '房间已有同名玩家，请先改个昵称')
  const data: Personal = { tasks: [], clues: [], balance: room.rules.budget * 100, expenses: [] }
  room.players.push({ profile, team: profile.id, ready: false, data, checkedAt: 0, hints: 0 })
  log(room, 0, profile.name + ' 加入房间')
}
function newTask(p: Member, brief: Brief, at: number, review = false) {
  p.data.tasks.unshift({ ...brief, id: randomUUID(), at, review })
}
function newClue(p: Member, brief: Brief, at: number, source: string) {
  p.data.clues.unshift({ ...brief, id: randomUUID(), at, read: false, source })
}
function partnerClue(room: Room, p: Member, at: number, source: string) {
  const next = room.players.indexOf(p) + 1
  const others = [...room.players.slice(next), ...room.players.slice(0, next)].filter(
    (x) => x.team !== p.team,
  )
  if (!others.length) return
  const other = others[p.hints++ % others.length]
  const stop = site(other.data.where)!
  const text = room.demo
    ? other.profile.name + ' 在' + stop.hint + '等你，去地图上找找吧！'
    : other.profile.name +
      (other.checkedAt ? ' 在开局后 ' + timeAt(other.checkedAt) + ' 报到的位置' : ' 的出发点') +
      '在' +
      stop.hint +
      '。伙伴可能已经离开。'
  newClue(
    p,
    { title: other.profile.name + ' 的踪迹', text, icon: 'mail', place: room.demo ? stop.id : undefined },
    at,
    source,
  )
}
function setAuto(room: Room, at: number) {
  const { interval, mode } = room.rules
  const seconds = interval * 60
  const earliest = Math.ceil(seconds / 2)
  const latest = Math.min(Math.floor(seconds * 1.5), Math.ceil((limit(room) - at) / 1000) - 1)
  const due =
    at + 1000 * (mode === 'random' && latest >= earliest ? randomInt(earliest, latest + 1) : seconds)
  room.autoAt = mode !== 'manual' && due < limit(room) ? due : undefined
}
function nextFieldTask(room: Room): Brief {
  if (!room.taskDeck.length) room.taskDeck = shuffle(fieldTasks.map((_, i) => i))
  return fieldTasks[room.taskDeck.pop()!]
}
export function makeDemo(profile: Profile, code: string, now: number, previous?: Site): Room {
  const room = createRoom(code, profile.id, { ...defaults, pool: [...defaults.pool] })
  room.demo = true
  const faces = [1, 2, 3, 4, 5, 6, 7, 0].filter((n) => n !== profile.face)
  const bots = ['小桃', '阿森', '可可', '七仔']
    .filter((name) => name !== profile.name)
    .slice(0, 3)
    .map((name, i) => ({ ...defaultLook, name, id: 'npc-' + i, face: faces[i], color: faces[i] % 6 }))
  // Keep the very first walkthrough easy to follow. Replays draw new spots without replacement.
  const origins: Site[] = previous
    ? drawStarts(room.rules.pool.filter((id) => id !== previous))
    : ['people', 'bund', 'wukang', 'pudong']
  for (const [index, person] of [profile, ...bots].entries()) {
    addPlayer(room, person)
    const p = room.players[index]
    p.data.origin = p.data.where = origins[index]
    p.ready = true
  }
  room.status = 'running'
  room.since = now
  room.goal = origins[1]
  setAuto(room, 0)
  const me = room.players[0]
  newTask(me, previous ? replayTask(origins[0], 0) : demoTasks[0], 0)
  if (previous) room.replay = { step: 0, task: me.data.tasks[0].id }
  partnerClue(room, me, 0, '初始线索')
  log(room, 0, '上海站试玩开始')
  return room
}
function announce(room: Room, entry: Publication, at: number) {
  const { kind, target, title, text, icon, place, review } = entry
  const list = room.players.filter((p) => target === 'all' || p.profile.id === target)
  for (const p of list) {
    const brief = { title, text, icon, place }
    if (kind === 'task') newTask(p, brief, at, review)
    else newClue(p, brief, at, '导演发布')
  }
  const to = target === 'all' ? '全体玩家' : list[0]?.profile.name
  log(room, at, '向' + to + '发布' + (kind === 'task' ? '任务' : '线索') + '「' + title + '」')
}
function autoPublish(room: Room, at: number) {
  const isClue = room.wave % 2 === 0
  const index = Math.floor(room.wave / 2)
  const task = !isClue && nextFieldTask(room)
  for (const p of room.players) {
    if (task) newTask(p, task, at)
    else if (!room.demo && index < 3) newClue(p, meetingHint(room.goal!, index), at, '汇合提示')
    else partnerClue(room, p, at, '自动发布')
  }
  log(room, at, task ? '自动发布任务「' + task.title + '」' : '自动发布寻踪线索')
  room.wave++
  setAuto(room, at)
}
function halt(room: Room, status: Status, at: number, text: string) {
  room.carried = at
  room.status = status
  room.since = 0
  for (const p of room.players) delete p.ticket
  log(room, at, text)
}
// Absolute wall time never appears in the queue. Replaying after downtime processes each
// due event once in chronological order, including scheduled messages between auto drops.
export function advance(room: Room, now: number): boolean {
  if (room.status !== 'running') return false
  const at = elapsed(room, now)
  let changed = false
  while (true) {
    const manual = room.queue[0]?.due ?? Infinity
    const auto = room.autoAt ?? Infinity
    if (Math.min(manual, auto) > at) break
    if (manual <= auto) {
      const entry = room.queue.shift()!
      announce(room, entry, manual)
      if (entry.fromPlan && !room.queue.some((q) => q.fromPlan)) delete room.restoreMode
    } else autoPublish(room, auto)
    changed = true
  }
  if (at >= limit(room)) {
    halt(room, 'timeout', limit(room), '本局时间已到')
    changed = true
  }
  return changed
}
export function wakeAt(room: Room) {
  if (room.status !== 'running') return null
  return (
    room.since - room.carried + Math.min(room.queue[0]?.due ?? Infinity, room.autoAt ?? Infinity, limit(room))
  )
}
function merge(room: Room, p: Member, q: Member, at: number) {
  requireGame(p.team !== q.team, '你们已经汇合啦')
  const team = q.team
  for (const partner of room.players) {
    if (partner.team === team) partner.team = p.team
    if (partner.team === p.team) delete partner.ticket
  }
  log(room, at, p.profile.name + ' 与 ' + q.profile.name + ' 汇合')
  if (room.players.every((x) => x.team === p.team)) halt(room, 'won', at, '全员汇合，挑战成功！')
}
function complete(room: Room, p: Member, task: Task, at: number) {
  task.doneAt = at
  delete task.submittedAt
  partnerClue(room, p, at, '任务奖励')
  log(room, at, p.profile.name + ' 完成「' + task.title + '」')
  if (room.replay) {
    if (room.replay.task === task.id && room.replay.step < 2) {
      const next = p.data.clues[0]?.place
      if (next) {
        newTask(p, replayTask(next, ++room.replay.step), at)
        room.replay.task = p.data.tasks[0].id
      }
    }
  } else if (room.demo) {
    const idx = demoTasks.findIndex((t) => t.title === task.title)
    if (idx >= 0 && demoTasks[idx + 1]) newTask(p, demoTasks[idx + 1], at)
  }
}
function suggested(room: Room, at: number): PlanStep[] | undefined {
  if (
    !['ready', 'running', 'paused'].includes(room.status) ||
    room.queue.some((q) => q.fromPlan) ||
    room.queue.length > 75
  )
    return
  const left = Math.floor((limit(room) - at) / 1000)
  if (left < 60) return
  const goal = room.demo ? room.players.find((p) => p.team !== room.players[0].team)?.data.where : room.goal
  if (!goal) return
  return programSteps(goal, room.demo ? 60 : Math.round(left / 30) * 30, room.demo ? room.owner : undefined)
}
function schedule(
  entry: Publication,
  earliest: number,
  latest: number,
  random: boolean,
  prior?: Schedule,
): Schedule {
  const reuse = prior?.earliest === earliest && prior.latest === latest && prior.random === random
  const due = reuse
    ? prior.due
    : earliest === latest
      ? earliest
      : 1000 * randomInt(earliest / 1000, latest / 1000 + 1)
  return {
    ...entry,
    id: prior?.id ?? randomUUID(),
    due,
    random,
    earliest,
    latest,
    fromPlan: prior?.fromPlan,
    revision: prior ? (prior.revision ?? 0) + 1 : 0,
  }
}
function usePlan(room: Room, at: number, goal: unknown): Outcome {
  const steps = suggested(room, at)
  requireGame(steps, '当前无法添加推荐排期，请查看发布计划')
  requireGame(steps.at(-1)?.place === goal, '汇合点已变更，请重新预览')
  const base = Math.ceil(at / 1000) * 1000
  // Build all five entries before changing the queue. Preserve separately scheduled posts.
  const entries = steps.map(({ offset, lastOffset, ...entry }) => ({
    ...schedule(entry, base + offset, base + (lastOffset ?? offset), !!lastOffset),
    fromPlan: true,
  }))
  requireGame(
    entries.every((e) => e.due < limit(room)),
    '剩余时间不足，无法安排整套内容',
  )
  room.queue = [...room.queue, ...entries].sort((a, b) => a.due - b.due)
  room.restoreMode = room.rules.mode
  room.rules = { ...room.rules, mode: 'manual' }
  delete room.autoAt
  log(room, at, '采用上海寻踪排期，安排了 3 条线索和 2 项任务')
  return { message: '已加入 5 条排期，可展开修改' }
}
function withdrawPlan(room: Room, at: number) {
  room.queue = room.queue.filter((q) => !q.fromPlan)
  if (room.restoreMode) {
    room.rules = { ...room.rules, mode: room.restoreMode }
    delete room.restoreMode
    if (room.status === 'running' || room.status === 'paused') setAuto(room, at)
  }
  log(room, at, '撤回剩余的推荐排期')
}
function publish(room: Room, data: Fields, at: number, prior?: Schedule): Outcome {
  const { kind, target } = data
  requireGame(kind === 'task' || kind === 'clue', '请选择任务或线索')
  requireGame(typeof target === 'string' && (target === 'all' || member(room, target)), '请选择接收玩家')
  const entry: Publication = {
    kind,
    target,
    title: label(data.title, 24, '标题'),
    text: label(data.text, 180, '内容'),
    place: data.place ? validateSite(data.place) : undefined,
    icon: prior?.kind === kind ? prior.icon : kind === 'clue' ? 'mail' : 'memo',
    review: kind === 'task' && data.review === true,
  }
  const { timing } = data
  if (timing === 'now') {
    requireGame(!prior, '修改排期时请选择定时或随机发布')
    requireGame(room.status === 'running', '请先开始或继续游戏')
    announce(room, entry, at)
    return { message: '已发布到玩家端' }
  }
  requireGame(timing === 'fixed' || timing === 'random', '请选择发布时间')
  requireGame(prior || room.queue.length < 80, '待发布内容已满，请先整理')
  const a = integer(data.after, 1, room.rules.duration * 60 - 1, '发布秒数')
  const b = timing === 'fixed' ? a : integer(data.until, a, room.rules.duration * 60 - 1, '随机截止秒数')
  const unchanged =
    prior &&
    prior.earliest === a * 1000 &&
    prior.latest === b * 1000 &&
    prior.random === (timing === 'random')
  requireGame(unchanged || a * 1000 > at, '发布时间必须晚于当前游戏时间')
  const next = schedule(entry, a * 1000, b * 1000, timing === 'random', prior)
  if (prior) room.queue = room.queue.filter((e) => e.id !== prior.id)
  room.queue.push(next)
  room.queue.sort((a, b) => a.due - b.due)
  log(room, at, (prior ? '调整' : '安排') + '「' + entry.title + '」于 ' + timeAt(next.due) + ' 发布')
  return { message: '已安排在 ' + timeAt(next.due) + ' 发布' }
}
export function controlRoom(room: Room, id: string, op: string, data: Fields, now: number): Outcome {
  requireGame(room.owner === id, '只有导演能进行这项操作', 403)
  const at = elapsed(room, now)
  switch (op) {
    case 'assign': {
      requireGame(room.status === 'lobby' && room.players.length >= 2, '至少需要两位玩家加入后才能分配')
      const origins = drawStarts(room.rules.pool)
      room.players.forEach((p, i) => {
        p.data.origin = p.data.where = origins[i]
        p.ready = false
      })
      const unused = origins.slice(room.players.length)
      room.goal = data.goal ? validateSite(data.goal) : sample(unused.length ? unused : origins)
      room.status = 'ready'
      log(room, at, '已为每位玩家随机分配不同起点')
      return { message: '起点已分别发给玩家' }
    }
    case 'unassign': {
      requireGame(room.status === 'ready', '当前无法撤回分配')
      if (room.queue.some((q) => q.fromPlan)) {
        requireGame(data.discardPlan === true, '请确认撤回随汇合点生成的排期')
        withdrawPlan(room, at)
      }
      for (const p of room.players) {
        delete p.data.origin
        delete p.data.where
        p.ready = false
      }
      delete room.goal
      room.status = 'lobby'
      log(room, at, '撤回分配，重新开放房间')
      return { message: '房间已重新开放' }
    }
    case 'start':
      requireGame(room.status === 'ready' && room.players.every((p) => p.ready), '请等所有玩家到达起点并确认')
      room.status = 'running'
      room.since = now
      setAuto(room, 0)
      for (const p of room.players) {
        newTask(p, nextFieldTask(room), at)
        partnerClue(room, p, at, '初始线索')
      }
      log(room, at, '开始寻踪')
      return { message: '游戏开始！' }
    case 'pause':
      requireGame(room.status === 'running', '本局未在进行中')
      halt(room, 'paused', at, '导演暂停了游戏')
      return { message: '已暂停计时和发布' }
    case 'resume':
      requireGame(room.status === 'paused', '本局未暂停')
      room.status = 'running'
      room.since = now
      log(room, at, '继续游戏')
      return { message: '继续寻踪' }
    case 'end':
      requireGame(['lobby', 'ready', 'running', 'paused'].includes(room.status), '本局已结束')
      halt(room, 'ended', at, '导演提前结束了本局')
      return { message: '已结束本局' }
    case 'publish':
      requireGame(['lobby', 'ready', 'running', 'paused'].includes(room.status), '本局已结束')
      return publish(room, data, at)
    case 'revise': {
      requireGame(['lobby', 'ready', 'running', 'paused'].includes(room.status), '本局已结束')
      const prior = room.queue.find((e) => e.id === data.id)
      requireGame(prior, '该内容已发布或已取消')
      requireGame((prior.revision ?? 0) === data.revision, '排期已被修改，请重新打开')
      return publish(room, data, at, prior)
    }
    case 'addPlan':
      return usePlan(room, at, data.goal)
    case 'dropPlan': {
      requireGame(
        ['ready', 'running', 'paused'].includes(room.status) && room.queue.some((q) => q.fromPlan),
        '暂无可撤回的推荐排期',
      )
      withdrawPlan(room, at)
      return { message: '已撤回剩余推荐排期' }
    }
    case 'cancel': {
      requireGame(['lobby', 'ready', 'running', 'paused'].includes(room.status), '本局已结束')
      const index = room.queue.findIndex((e) => e.id === data.id)
      requireGame(index >= 0, '该内容已发布或已取消')
      const [removed] = room.queue.splice(index, 1)
      if (removed.fromPlan && !room.queue.some((e) => e.fromPlan)) withdrawPlan(room, at)
      log(room, at, '取消发布「' + removed.title + '」')
      return { message: '已取消定时发布' }
    }
    case 'mode': {
      requireGame(['lobby', 'ready', 'running', 'paused'].includes(room.status), '本局已结束')
      room.rules = validateRules({ ...room.rules, mode: data.mode, interval: data.interval })
      delete room.restoreMode
      if (room.status === 'running' || room.status === 'paused') setAuto(room, at)
      log(room, at, '更新自动发布设置')
      return { message: '自动发布设置已保存' }
    }
    case 'review': {
      requireGame(room.status === 'running', '请先继续游戏')
      const p = member(room, data.player)
      const task = p?.data.tasks.find((t) => t.id === data.id)
      requireGame(
        p && task && task.submittedAt !== undefined && task.doneAt === undefined,
        '任务不在待审核列表中',
      )
      if (data.approve === true) {
        complete(room, p, task, at)
        return { message: '已通过并发放线索' }
      }
      delete task.submittedAt
      task.returned = true
      log(room, at, '退回 ' + p.profile.name + ' 的「' + task.title + '」')
      return { message: '已退回，请玩家重试' }
    }
    default:
      throw new Error('Unknown control')
  }
}

export function play(room: Room, id: string, op: string, data: Fields, now: number): Outcome {
  const p = member(room, id)
  requireGame(p, '只有本局玩家可参与', 403)
  const me = p.data
  const at = elapsed(room, now)
  if (op === 'arrive') {
    requireGame(room.status === 'ready', '还没有分配起点')
    p.ready = !p.ready
    return { message: p.ready ? '已就位，等待导演开局' : '取消就位' }
  }
  if (op === 'read') {
    for (const clue of me.clues) if (data.id === clue.id || data.id === 'all') clue.read = true
    return {}
  }
  requireGame(room.status === 'running', '请在游戏进行时操作')
  switch (op) {
    case 'checkin': {
      const where = validateSite(data.place)
      if (isFieldSite(where))
        requireGame(
          where === me.origin ||
            where === me.where ||
            me.tasks.some((t) => t.place === where) ||
            me.clues.some((c) => c.place === where),
          '此现场标记尚未发给你',
        )
      me.where = where
      p.checkedAt = at
      log(room, at, p.profile.name + ' 报到 · ' + site(where)!.name)
      if (room.demo) {
        const found = room.players.find((o) => o.team !== p.team && o.data.where === where)
        if (found) {
          merge(room, p, found, at)
          if (room.status === 'running') partnerClue(room, p, at, '伙伴提示')
          return { message: '找到 ' + found.profile.name + ' 啦！你们已经汇合' }
        }
        return { message: '到了' + site(where)!.name + '，这里暂时没有新伙伴' }
      }
      return { message: '已在' + site(where)!.name + '报到' }
    }
    case 'finish': {
      const task = me.tasks.find((t) => t.id === data.id)
      requireGame(task && task.doneAt === undefined && task.submittedAt === undefined, '该任务已提交')
      requireGame(!task.place || me.where === task.place, '请先到' + site(task.place)?.name + '报到')
      if (task.review) {
        task.submittedAt = at
        delete task.returned
        log(room, at, p.profile.name + ' 提交了「' + task.title + '」')
        return { message: '已提交，等待导演确认' }
      }
      complete(room, p, task, at)
      return { message: '任务完成！收到一条新线索' }
    }
    case 'spend': {
      const amount = integer(data.amount, 1, 999900, '支出金额（分）')
      requireGame(amount <= me.balance, '剩余现金不足')
      requireGame(typeof data.kind === 'string' && cashTypes.includes(data.kind), '请选择支出类型')
      requireGame(me.expenses.length < 500, '本局记录已达上限')
      const memo = label(data.memo ?? '', 32, '备注', 0)
      me.balance -= amount
      me.expenses.unshift({ id: randomUUID(), amount, kind: data.kind, memo, at })
      return { message: '已记下这笔现金支出' }
    }
    case 'undo': {
      const last = me.expenses[0]
      requireGame(last && data.id === last.id, '只能撤销最近一笔记录')
      me.expenses.shift()
      me.balance += last.amount
      return { message: '已撤销最近一笔支出' }
    }
    case 'ticket': {
      requireGame(!room.demo, '请在真人局使用汇合码')
      let code: string
      do code = String(randomInt(100000, 1000000))
      while (room.players.some((m) => m.ticket?.code === code))
      p.ticket = { code, expires: now + 90000 }
      return { ticket: p.ticket }
    }
    case 'meet': {
      requireGame(!room.demo && typeof data.code === 'string', '请在真人局使用汇合码')
      const other = room.players.find(
        (m) => m.ticket && m.ticket.code === data.code && m.ticket.expires > now,
      )
      requireGame(other, '汇合码无效或已过期，请重新生成')
      requireGame(other !== p, '请输入伙伴的汇合码')
      merge(room, p, other, at)
      return { message: '和 ' + other.profile.name + ' 汇合成功！' }
    }
    default:
      requireGame(false, '未知操作')
  }
}

/** Whitelist outward fields at this boundary, including in demo director mode.
 * Never serialize tickets, unpublished content or other players' private ledgers. */
export function view(room: Room, id: string, now: number): RoomView {
  const director = id === room.owner
  const mine = member(room, id)
  requireGame(director || mine, '你不在此房间', 403)
  const { code, demo, status, rules } = room
  const players = room.players.map((p) => {
    const common = { ...p.profile, team: p.team, ready: p.ready }
    if (!director || demo) return common
    const { origin, where, balance, tasks } = p.data
    return {
      ...common,
      origin,
      where,
      balance,
      completed: tasks.filter((t) => t.doneAt !== undefined).length,
    }
  })
  // Do not disclose the pool to runners. In small rooms it could reveal other starts.
  const visibleRules = director ? rules : { ...rules, pool: [] }
  const result: RoomView = {
    code,
    demo,
    status,
    rules: visibleRules,
    playerLimit: capacity(rules),
    players,
    elapsed: elapsed(room, now),
  }
  if (mine) result.personal = mine.data
  if (director) {
    const pending = room.players.flatMap((p) =>
      p.data.tasks
        .filter((t) => t.submittedAt !== undefined)
        .map((t) => ({ player: p.profile.id, id: t.id, title: t.title })),
    )
    result.control = {
      history: room.history,
      queue: room.queue,
      goal: demo ? undefined : room.goal,
      pending,
      suggested: suggested(room, result.elapsed),
      restoreMode: room.restoreMode,
    }
    result.next = room.autoAt
  }
  return result
}
