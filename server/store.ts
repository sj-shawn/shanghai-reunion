import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { defaultLook, mm, over, type Profile, type Reply } from '../shared/domain'
import {
  addPlayer,
  advance,
  controlRoom,
  createRoom,
  makeDemo,
  member,
  play,
  view,
  wakeAt,
  type Outcome,
  type Room,
} from './game'
import { fields, label, requireGame, validateLook, validateRules, type Fields } from './validate'

const hashPass = promisify(scrypt)
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
const controls = [
  'assign',
  'unassign',
  'start',
  'pause',
  'resume',
  'end',
  'publish',
  'revise',
  'addPlan',
  'dropPlan',
  'cancel',
  'mode',
  'review',
]
interface Account {
  id: string
  username: string | null
  profile: string
  room: string | null
  salt?: string
  password?: Uint8Array
}

export class GameStore {
  private db: DatabaseSync
  constructor(filename: string) {
    this.db = new DatabaseSync(filename)
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS accounts(
        id TEXT PRIMARY KEY, username TEXT UNIQUE, salt TEXT, password BLOB,
        profile TEXT NOT NULL, room TEXT
      );
      CREATE TABLE IF NOT EXISTS sessions(
        token TEXT PRIMARY KEY, account TEXT NOT NULL, expires INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS games(
        code TEXT PRIMARY KEY, game TEXT NOT NULL, wake INTEGER, demo INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS wake ON games(wake);
      CREATE INDEX IF NOT EXISTS account_sessions ON sessions(account);
    `)
  }
  close() {
    this.db.close()
  }
  // All multi-row changes are synchronous, including reads of the latest room snapshot.
  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const value = fn()
      this.db.exec('COMMIT')
      return value
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
  }
  private code() {
    let value
    do value = String(randomInt(100000, 1000000))
    while (this.db.prepare('SELECT 1 FROM games WHERE code=?').get(value))
    return value
  }
  private account(token: string, now: number): Account {
    const user = this.db
      .prepare(
        'SELECT a.id, a.username, a.profile, a.room FROM accounts a JOIN sessions s ON a.id=s.account WHERE s.token=? AND expires>?',
      )
      .get(digest(token), now) as unknown as Account
    requireGame(user, '登录已过期，请重新登录', 401)
    return user
  }
  private save(room: Room) {
    this.db
      .prepare(
        'INSERT INTO games(code,game,wake,demo) VALUES(?,?,?,?) ON CONFLICT(code) DO UPDATE SET game=excluded.game,wake=excluded.wake',
      )
      .run(room.code, JSON.stringify(room), wakeAt(room), room.demo ? 1 : 0)
  }
  private game(code: string, now: number): Room {
    const row = this.db.prepare('SELECT game FROM games WHERE code=?').get(code)
    requireGame(row, '找不到房间，请核对房间号', 404)
    const room = JSON.parse(String(row.game)) as Room
    if (advance(room, now)) this.save(room)
    return room
  }
  tick(now: number) {
    const due = this.db.prepare('SELECT code FROM games WHERE wake<=?').all(now)
    for (const { code } of due) this.transaction(() => this.game(String(code), now))
  }
  clean(now: number) {
    this.transaction(() => {
      this.db.prepare('DELETE FROM sessions WHERE expires<=?').run(now)
      this.db
        .exec(`DELETE FROM accounts WHERE username IS NULL AND NOT EXISTS(SELECT 1 FROM sessions WHERE account=accounts.id);
        DELETE FROM games WHERE demo=1 AND NOT EXISTS(SELECT 1 FROM accounts WHERE room=games.code);`)
    })
  }
  private setRoom(user: Account, code: string | null) {
    user.room = code
    this.db.prepare('UPDATE accounts SET room=? WHERE id=?').run(code, user.id)
  }
  private result(user: Account, room: Room | null, now: number): Reply {
    return {
      state: {
        me: JSON.parse(user.profile),
        username: user.username ?? undefined,
        guest: !user.username,
        room: room ? view(room, user.id, now) : null,
      },
      now,
    }
  }
  private signIn(user: Account, now: number): Reply {
    const token = randomBytes(32).toString('base64url')
    this.db
      .prepare('INSERT INTO sessions VALUES(?,?,?)')
      .run(digest(token), user.id, now + mm * 60 * (user.username ? 24 * 7 : 24))
    const room = user.room ? this.game(user.room, now) : null
    return { ...this.result(user, room, now), token }
  }
  private guest(now: number) {
    const id = randomUUID()
    const profile = { ...defaultLook, id, name: '阿寻' }
    const room = makeDemo(profile, this.code(), now)
    this.save(room)
    const user: Account = { id, profile: JSON.stringify(profile), room: room.code, username: null }
    this.db.prepare('INSERT INTO accounts(id,profile,room) VALUES(?,?,?)').run(id, user.profile, room.code)
    return this.signIn(user, now)
  }
  private async authenticate(op: string, data: Fields, now: number) {
    const username = label(data.username, 24, '账号', 3).toLowerCase()
    requireGame(/^[\p{L}\p{N}_-]+$/u.test(username), '账号可使用汉字、字母、数字、下划线和短横线')
    requireGame(
      typeof data.password === 'string' && data.password.length >= 6 && data.password.length <= 96,
      '密码长度应为 6 至 96 位',
    )
    if (op === 'register') {
      const id = randomUUID()
      const profile = JSON.stringify({
        ...validateLook(fields(data.look ?? defaultLook)),
        name: label(data.name, 8, '昵称'),
        id,
      })
      const salt = randomBytes(16).toString('hex')
      const pass = (await hashPass(data.password, salt, 64)) as Buffer
      return this.transaction(() => {
        requireGame(
          !this.db.prepare('SELECT 1 FROM accounts WHERE username=?').get(username),
          '该账号已注册，请登录或更换账号',
        )
        this.db
          .prepare('INSERT INTO accounts(id,username,salt,password,profile) VALUES(?,?,?,?,?)')
          .run(id, username, salt, pass, profile)
        return this.signIn({ id, username, profile, room: null }, now)
      })
    }
    const record = this.db
      .prepare('SELECT salt,password FROM accounts WHERE username=?')
      .get(username) as unknown as Account | undefined
    const pass = (await hashPass(data.password, record?.salt ?? 'absent', 64)) as Buffer
    requireGame(record?.password && timingSafeEqual(record.password, pass), '账号或密码不正确')
    return this.transaction(() => {
      const user = this.db
        .prepare('SELECT id,username,profile,room FROM accounts WHERE username=?')
        .get(username) as unknown as Account
      return this.signIn(user, now)
    })
  }
  async request(token: string, data: Fields, now = Date.now()): Promise<Reply> {
    const op = label(data.op, 24, '操作')
    if (op === 'guest') return this.transaction(() => this.guest(now))
    if (op === 'register' || op === 'login') return this.authenticate(op, data, now)
    return this.transaction(() => {
      const user = this.account(token, now)
      let room = user.room ? this.game(user.room, now) : null
      if (op === 'state') return this.result(user, room, now)
      const profile = JSON.parse(user.profile) as Profile
      let outcome: Outcome = {}
      if (op === 'logout') {
        this.db.prepare('DELETE FROM sessions WHERE token=?').run(digest(token))
        return this.guest(now)
      }
      requireGame((data.room ?? null) === user.room, '房间已变更，请刷新后重试', 409)
      if (op === 'profile') {
        const name = label(data.name, 8, '昵称')
        const live = room && !room.demo && room.status !== 'lobby' && !over(room.status)
        requireGame(!live, '分配起点后不可更改形象，避免借此传递消息')
        requireGame(
          !room?.players.some((p) => p.profile.id !== user.id && p.profile.name === name),
          '这个昵称已经有人用啦',
        )
        const updated = { ...validateLook(data), id: user.id, name }
        user.profile = JSON.stringify(updated)
        this.db.prepare('UPDATE accounts SET profile=? WHERE id=?').run(user.profile, user.id)
        const self = room && member(room, user.id)
        if (room?.demo && self && self.profile.face !== updated.face) {
          const twin = room.players.find((p) => p !== self && p.profile.face === updated.face)
          if (twin) twin.profile.face = self.profile.face
        }
        if (self) self.profile = updated
        outcome.message = '形象已保存'
      } else if (op === 'demo' || op === 'create' || op === 'join') {
        requireGame(!room || room.demo || over(room.status), '请先结束或退出当前房间')
        if (room?.demo) this.db.prepare('DELETE FROM games WHERE code=?').run(room.code)
        if (op === 'demo') {
          room = makeDemo(
            profile,
            this.code(),
            now,
            room?.demo ? member(room, user.id)?.data.origin : undefined,
          )
          outcome.message = '新一局试玩开始了'
        } else {
          requireGame(user.username, '请先登录玩家账号')
          if (op === 'create') {
            room = createRoom(this.code(), user.id, validateRules(data.rules))
            outcome.message = '房间已创建'
          } else {
            const code = label(data.code, 6, '房间号', 6)
            room = this.game(code, now)
            requireGame(!room.demo, '请使用导演创建的真人房间号')
            addPlayer(room, profile)
            outcome.message = '已加入上海站'
          }
        }
        this.setRoom(user, room.code)
      } else {
        requireGame(room, '请先进入房间')
        if (op === 'leave') {
          requireGame(
            room.demo || over(room.status) || (room.status === 'lobby' && user.id !== room.owner),
            '请联系导演结束本局或撤回分配',
          )
          if (room.demo) this.db.prepare('DELETE FROM games WHERE code=?').run(room.code)
          else if (room.status === 'lobby') {
            room.players = room.players.filter((p) => p.profile.id !== user.id)
            room.queue = room.queue.filter((e) => e.target !== user.id)
            this.save(room)
          }
          this.setRoom(user, null)
          room = null
        } else if (op === 'remove') {
          requireGame(room.owner === user.id && room.status === 'lobby', '仅导演可以在等待阶段移出玩家', 403)
          const removed = member(room, data.id)
          requireGame(removed, '玩家已离开')
          room.players = room.players.filter((p) => p !== removed)
          room.queue = room.queue.filter((e) => e.target !== data.id)
          this.db
            .prepare('UPDATE accounts SET room=NULL WHERE id=? AND room=?')
            .run(removed.profile.id, room.code)
          outcome.message = '已移出玩家'
        } else if (controls.includes(op)) outcome = controlRoom(room, user.id, op, data, now)
        else outcome = play(room, user.id, op, data, now)
      }
      if (room) this.save(room)
      return { ...this.result(user, room, now), ...outcome }
    })
  }
}
