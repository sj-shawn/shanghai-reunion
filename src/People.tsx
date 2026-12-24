import { useState, type FormEvent } from 'react'
import { districtNames } from '../shared/domain'
import {
  ArrowRight,
  Check,
  ChevronRight,
  Clapperboard,
  Dices,
  DoorOpen,
  Eye,
  EyeOff,
  Handshake,
  KeyRound,
  LogOut,
  MapPin,
  Pencil,
  Play,
  Search,
  Send,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react'
import {
  badges,
  cancelledBeforeStart,
  colors,
  defaultLook,
  outfits,
  over,
  phases,
  site,
  type Appearance,
} from '../shared/domain'
import { invite, useGame, usePlayer, useSession } from './session'
import { Art, Avatar, Button, Dialog, IconButton, Note } from './ui'
import { SiteImage } from './Journal'

const faceNames = [
  '黄帽少年',
  '红帽女孩',
  '圆框眼镜',
  '星星发卡',
  '橙色耳机',
  '棒球少女',
  '蓝色渔夫帽',
  '卷发女孩',
]
const random = (n: number) => Math.floor(Math.random() * n)

export function Character() {
  const { state, close, act, busy } = useSession()
  const [name, setName] = useState(state!.me.name)
  const [look, setLook] = useState<Appearance>(state!.me)
  const [tab, setTab] = useState('角色')
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (await act('profile', { ...look, name })) close()
  }
  return (
    <Dialog title="编辑形象" art="camera">
      <form className="stack" onSubmit={save}>
        <div className="portrait-studio">
          <Avatar person={look} className="large" />
          <IconButton
            className="dice float"
            label="随机造型"
            onClick={() =>
              setLook({ face: random(8), color: random(6), outfit: random(6), badge: random(6) })
            }
          >
            <Dices />
          </IconButton>
        </div>
        <label className="horizontal">
          昵称
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="起个好记的名字"
            maxLength={8}
            required
          />
        </label>
        <div className="tabs even">
          {['角色', '配饰', '衣服', '底色'].map((t) => (
            <button
              key={t}
              type="button"
              className={tab === t ? 'selected' : ''}
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
        <div className={'choices ' + (tab === '角色' ? 'faces' : '')}>
          {tab === '角色'
            ? faceNames.map((name, i) => (
                <button
                  type="button"
                  key={name}
                  aria-label={name}
                  aria-pressed={look.face === i}
                  title={name}
                  onClick={() => setLook({ ...look, face: i })}
                >
                  <Avatar person={{ ...defaultLook, face: i, color: i % 6 }} />
                </button>
              ))
            : tab === '底色'
              ? colors.map((color, i) => (
                  <button
                    type="button"
                    key={color}
                    aria-pressed={look.color === i}
                    aria-label={'底色 ' + (i + 1)}
                    onClick={() => setLook({ ...look, color: i })}
                  >
                    <span className="swatch" style={{ backgroundColor: color }}>
                      {look.color === i && <Check />}
                    </span>
                  </button>
                ))
              : (tab === '配饰' ? badges : outfits).map((item, i) => {
                  const key = tab === '配饰' ? 'badge' : 'outfit'
                  const choice = { ...look, [key]: i }
                  return (
                    <button
                      type="button"
                      key={item}
                      aria-pressed={look[key] === i}
                      onClick={() => setLook(choice)}
                    >
                      <Avatar person={choice} />
                      <small>{item}</small>
                    </button>
                  )
                })}
        </div>
        <Button type="submit" disabled={busy || !name.trim()}>
          <Check />
          保存形象
        </Button>
      </form>
    </Dialog>
  )
}

export function Account() {
  const { state, open, toggleSound, sound } = useSession()
  const { guest, me, username, room } = state!
  const edit = !room || room.demo || room.status === 'lobby' || over(room.status)
  return (
    <Dialog title="我的账号" art="mascot">
      <div className="profile-hero">
        <Avatar person={me} className="large" />
        <div>
          <h2>{me.name}</h2>
          <p>{guest ? '游客试玩' : '账号 · ' + username}</p>
        </div>
      </div>
      {edit ? (
        <Button onClick={() => open('profile')}>
          <Pencil />
          编辑形象
        </Button>
      ) : (
        <Note>本局已分配起点。为避免传递消息，结束后才能修改形象。</Note>
      )}
      <button className="list-item" onClick={() => open('rooms')}>
        <DoorOpen />
        <strong className="expand">房间大厅</strong>
        <ChevronRight />
      </button>
      <button className="list-item" onClick={toggleSound}>
        {sound ? <Volume2 /> : <VolumeX />}
        <strong className="expand">提示音</strong>
        {sound ? '已开启' : '已关闭'}
      </button>
      {guest ? (
        <Button onClick={() => open('auth')}>登录或注册</Button>
      ) : (
        <Button variant="plain" onClick={() => open('logout')}>
          <LogOut />
          退出登录
        </Button>
      )}
    </Dialog>
  )
}
export function Auth({ intent }: { intent?: string }) {
  const { state, busy, act, open, close } = useSession()
  const [register, setRegister] = useState(intent === 'register')
  const [show, setShow] = useState(false)
  const [look, setLook] = useState<Appearance>(state!.me)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const body = Object.fromEntries(new FormData(e.currentTarget))
    const result = await act(register ? 'register' : 'login', { ...body, look })
    if (!result) return
    const room = result.state.room
    if ((!room || over(room.status) || room.demo) && (intent === 'join' || intent === 'create')) open(intent)
    else close()
  }
  return (
    <Dialog
      title={intent === 'create' ? '登录后创建真人局' : intent === 'join' ? '登录后加入真人局' : '玩家账号'}
      art="mascot"
    >
      <div className="tabs even">
        {['登录', '注册'].map((k, i) => (
          <button
            key={k}
            className={i === Number(register) ? 'selected' : ''}
            onClick={() => setRegister(!!i)}
          >
            {k}
          </button>
        ))}
      </div>
      <form className="stack" onSubmit={submit}>
        <label>
          账号
          <input
            name="username"
            autoComplete="username"
            required
            minLength={3}
            maxLength={24}
            placeholder="3–24 位汉字、字母或数字"
            data-initial=""
          />
        </label>
        {register && (
          <label>
            游戏昵称
            <input
              name="name"
              defaultValue={state!.me.name === '阿寻' ? '' : state!.me.name}
              maxLength={8}
              placeholder="伙伴在游戏里看到的名字"
              required
            />
          </label>
        )}
        <label>
          密码
          <span className="password-field">
            <input
              type={show ? 'text' : 'password'}
              name="password"
              autoComplete={register ? 'new-password' : 'current-password'}
              minLength={6}
              maxLength={96}
              required
              placeholder="至少 6 位"
            />
            <IconButton type="button" label={show ? '隐藏密码' : '显示密码'} onClick={() => setShow(!show)}>
              {show ? <EyeOff /> : <Eye />}
            </IconButton>
          </span>
        </label>
        {register && (
          <div className="stack slim">
            <span className="field-name">选择形象</span>
            <div className="face-row">
              {faceNames.map((name, i) => (
                <button
                  type="button"
                  aria-pressed={look.face === i}
                  key={name}
                  title={name}
                  aria-label={name}
                  onClick={() => setLook({ ...look, face: i, color: i % 6 })}
                >
                  <Avatar person={{ ...look, face: i, color: look.face === i ? look.color : i % 6 }} />
                </button>
              ))}
            </div>
          </div>
        )}
        <Note>
          {register
            ? '账号保存在本机游戏服务中，请使用专门的彩排密码。进入大厅后可以继续换装。'
            : '使用这台游戏服务器上注册的账号。切换账号会离开当前游客试玩局。'}
        </Note>
        <Button type="submit" disabled={busy}>
          {register ? '注册并进入' : '登录'}
          <ArrowRight />
        </Button>
      </form>
    </Dialog>
  )
}
export function RoomChoices({ mini = false }: { mini?: boolean }) {
  const { state, open, close, busy, act } = useSession()
  const { guest, room } = state!
  const go = (key: 'create' | 'join') => open(guest ? 'auth' : key, key)
  const canSwitch = !room || room.demo || over(room.status)
  return (
    <div className="stack">
      {room && (
        <div className="profile-hero">
          <Art name="map" />
          <div className="expand">
            <h3>上海站 · {room.demo ? '试玩局' : room.code}</h3>
            <p>
              {phases[room.status]} · {room.players.length} 人 · {room.rules.duration} 分钟
            </p>
          </div>
          <Button variant="cream" className="small" onClick={close}>
            返回
          </Button>
        </div>
      )}
      {canSwitch ? (
        <div className="stack">
          <Button onClick={() => go('join')}>
            <Users />
            加入真人局
          </Button>
          <Button variant="mint" onClick={() => go('create')}>
            <Clapperboard />
            创建真人局
          </Button>
          {room?.demo ? (
            <Button variant="cream" onClick={() => open('restart')}>
              重新试玩
            </Button>
          ) : (
            <Button
              variant="cream"
              disabled={busy}
              onClick={async () => {
                if (await act('demo')) close()
              }}
            >
              <Play />
              单人试玩
            </Button>
          )}
          {guest && <Note>真人局需要本地账号。导演创建房间，2–8 名玩家用各自的账号加入。</Note>}
        </div>
      ) : (
        <Note>
          正在参加真人局。{room.personal ? '收到线索后，请在线下寻找伙伴。' : '回到导演台可以管理本局。'}
        </Note>
      )}
      {mini && (
        <button className="link centered" onClick={() => open('account')}>
          账号与形象
          <ChevronRight />
        </button>
      )}
      {room && !room.demo && (over(room.status) || (room.personal && room.status === 'lobby')) && (
        <button className="link centered" onClick={() => open('leave')}>
          退出房间
        </button>
      )}
    </div>
  )
}
export function JoinRoom() {
  const { busy, act, close } = useSession()
  const [code, setCode] = useState(invite ?? '')
  const join = async (e: FormEvent) => {
    e.preventDefault()
    if (await act('join', { code })) {
      history.replaceState(null, '', location.pathname)
      close()
    }
  }
  return (
    <Dialog title="加入真人局" art="map">
      <form className="stack" onSubmit={join}>
        <label>
          导演提供的 6 位房间号
          <input
            className="digits"
            data-initial=""
            required
            value={code}
            placeholder="000000"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
        </label>
        <Note>加入后，在等待区可以调整形象。导演分配起点后，你只会看到自己的出发地。</Note>
        <Button disabled={busy || code.length !== 6} type="submit">
          <DoorOpen />
          加入房间
        </Button>
      </form>
    </Dialog>
  )
}

export function Lobby() {
  const { state, open } = useSession()
  return (
    <main className="lobby wrap">
      <div className="lobby-art card">
        <div className="lobby-banner">
          <Art name="mascot" />
          <h1>上海站</h1>
        </div>
      </div>
      <section className="card waiting">
        <button className="profile-hero" onClick={() => open('profile')}>
          <Avatar person={state!.me} className="large" />
          <div>
            <small>欢迎回来</small>
            <h2>{state!.me.name}</h2>
          </div>
          <Pencil />
        </button>
        <h1>房间大厅</h1>
        <RoomChoices />
        <button className="link centered" onClick={() => open('guide')}>
          第一次参加？查看玩法
          <ChevronRight />
        </button>
      </section>
    </main>
  )
}

export function Waiting() {
  const { me, room, act, open, busy } = useGame()
  const p = room.players.find((p) => p.id === me.id)!
  const place = room.personal?.origin
  if (cancelledBeforeStart(room))
    return (
      <main className="lobby wrap">
        <div className="card waiting">
          <Art name="map" className="hero-art" />
          <h1>本次集合已取消</h1>
          <p>导演在开局前关闭了房间 {room.code}，你可以返回大厅加入新一局。</p>
          <Button disabled={busy} onClick={() => act('leave')}>
            返回房间大厅
            <ArrowRight />
          </Button>
        </div>
      </main>
    )
  return (
    <main className="lobby wrap">
      <div className="card waiting">
        <div className="row between">
          <h2>上海站 · {room.code}</h2>
          <span className="pill green">{phases[room.status]}</span>
        </div>
        {place ? (
          <>
            <SiteImage place={place} />
            <h1>
              <MapPin /> {site(place)!.name}
            </h1>
            <span className="pill">{districtNames[site(place)!.district]}</span>
            <p>请跟随工作人员前往出发点，抵达后确认就位，等待导演开局。</p>
            <Button disabled={busy} variant={p.ready ? 'cream' : 'mint'} onClick={() => act('arrive')}>
              {p.ready ? '已就位 · 取消确认' : '我已到达起点'}
              <Check />
            </Button>
          </>
        ) : (
          <>
            <div className="profile-hero">
              <Avatar person={me} className="large" />
              <div>
                <small>我的角色</small>
                <h2>{me.name}</h2>
              </div>
              <Button variant="cream" className="small" onClick={() => open('profile')}>
                编辑
              </Button>
            </div>
            <h1>等待导演分配起点</h1>
            <p>开局后只能使用现金，不能用手机与伙伴联系。留意任务和线索，争取在倒计时结束前全员汇合。</p>
            <Button variant="cream" onClick={() => open('leave')}>
              退出房间
            </Button>
          </>
        )}
      </div>
      <div className="card waiting">
        <div className="row between">
          <h2>本局伙伴</h2>
          <strong>
            {room.players.length} / {room.playerLimit} 人
          </strong>
        </div>
        <div className="waiting-players">
          {room.players.map((player) => (
            <div key={player.id}>
              <Avatar person={player} />
              <strong>{player.name}</strong>
              <small>{player.ready ? '已就位' : place ? '前往起点' : '已加入'}</small>
            </div>
          ))}
        </div>
        <Note>
          本局限时 {room.rules.duration} 分钟，每人现金 ¥{room.rules.budget}。
          {room.rules.mode === 'manual'
            ? '留意导演发来的任务和线索。'
            : room.rules.mode === 'fixed'
              ? '系统每隔 ' + room.rules.interval + ' 分钟自动发送任务或线索。'
              : '游戏过程中会不定时收到任务和线索。'}
        </Note>
        <button className="link centered" onClick={() => open('guide')}>
          查看玩法
          <ChevronRight />
        </button>
      </div>
    </main>
  )
}

export function Meeting() {
  const { room, act, close, open, busy, now, personal } = usePlayer()
  const [code, setCode] = useState('')
  const [ticket, setTicket] = useState<{ code: string; until: number } | null>(null)
  const seconds = ticket ? Math.max(0, Math.ceil((ticket.until - now) / 1000)) : 0
  async function generate() {
    const r = await act('ticket')
    if (r?.ticket) setTicket({ code: r.ticket.code, until: Date.now() + (r.ticket.expires - r.now) })
  }
  async function meet(e: FormEvent) {
    e.preventDefault()
    const r = await act('meet', { code })
    if (r && r.state.room?.status !== 'won') close()
  }
  if (room.demo)
    return (
      <Dialog title="和伙伴汇合" art="map">
        <div className="celebrate">
          <Art name="mascot" className="hero-art" />
          <h2>到地标找一找</h2>
        </div>
        <p>试玩局中有 3 名模拟伙伴。跟着线索点开地标，选择「在这里找人」，遇到伙伴就会自动组队。</p>
        <Note>
          真人局在这里生成 90 秒有效的汇合码。与伙伴见面后，一人出示、另一人输入，即可把两组人合成一队。
        </Note>
        <Button onClick={() => (personal.clues.length ? open('clue', personal.clues[0].id) : open('clues'))}>
          <Search />
          查看最新线索
        </Button>
        <button className="link centered" onClick={() => open('rooms')}>
          进入真人局
          <ArrowRight />
        </button>
      </Dialog>
    )
  if (room.status !== 'running')
    return (
      <Dialog title="确认汇合" art="map">
        <Note>游戏已暂停或结束，不能发起汇合。</Note>
      </Dialog>
    )
  return (
    <Dialog title="确认汇合" art="map">
      <Note>请先与伙伴碰面。两人中一人出示汇合码，另一人输入即可。每次汇合会合并双方队伍。</Note>
      <div className="code-ticket">
        {ticket && seconds > 0 ? (
          <>
            <small>我的汇合码 · {seconds} 秒内有效</small>
            <strong>{ticket.code}</strong>
          </>
        ) : (
          <small>{ticket ? '汇合码已失效' : '我是出示方'}</small>
        )}
        <Button variant="cream" disabled={busy} onClick={generate}>
          <KeyRound />
          {ticket ? '重新生成' : '生成汇合码'}
        </Button>
      </div>
      <form className="stack" onSubmit={meet}>
        <label>
          或输入伙伴的汇合码
          <input
            className="digits"
            required
            inputMode="numeric"
            value={code}
            placeholder="000000"
            maxLength={6}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
        </label>
        <Button variant="mint" type="submit" disabled={busy || code.length !== 6}>
          <Handshake />
          确认组队
        </Button>
      </form>
    </Dialog>
  )
}

export function Guide() {
  const { state, open, close } = useSession()
  const { room } = state!
  return (
    <Dialog title="玩法与地图说明" art="map">
      <div className="guide-intro">
        <Art className="hero-art" name="mascot" />
        <div>
          <h2>在上海找到彼此</h2>
          <p>倒计时结束前，让所有伙伴汇合。</p>
        </div>
      </div>
      <ol className="instructions">
        <li>
          <strong>随机出发</strong>
          <p>导演分配起点，玩家到达后在等待区确认。开局后不打电话、不发消息，只使用节目组发放的现金。</p>
        </li>
        <li>
          <strong>在全上海找地点</strong>
          <p>
            点区名放大，在「找地点」中可按 16
            个区、类型、地名或拼音查找。点列表右侧的地图图标可定位，点地名查看报到详情。
          </p>
        </li>
        <li>
          <strong>接任务，找线索</strong>
          <p>
            总览中头像代表所在区域，放大后可查看报到点。黄色叹号代表任务，紫色问号代表线索。完成任务可以解锁新线索。
          </p>
        </li>
        <li>
          <strong>当面汇合</strong>
          <p>真人局见面后用汇合码合队。试玩局在地标点「在这里找人」即可。可在背包里记录现金支出。</p>
        </li>
      </ol>
      <Note>地图和虚线仅作游戏示意，没有实时定位或导航。遇到紧急情况请暂停游戏并联系现场工作人员。</Note>
      <div className="actions">
        {(!room || room.demo) && (
          <Button variant="cream" onClick={() => open('rooms')}>
            <Send />
            真人局
          </Button>
        )}
        <Button onClick={close}>
          知道了
          <Check />
        </Button>
      </div>
    </Dialog>
  )
}
