import { useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clapperboard,
  Flag,
  MapPin,
  Pencil,
  Radio,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { cancelledBeforeStart, cash, over, phases, site, type ItemName } from '../shared/domain'
import { useGame, usePlayer, useSession, type Screen } from './session'
import { Art, Avatar, Button, IconButton } from './ui'
import { CityMap } from './CityMap'

const links: { label: string; icon: ItemName; key: Screen | 'map' }[] = [
  { label: '寻踪地图', icon: 'map', key: 'map' },
  { label: '任务手册', icon: 'memo', key: 'tasks' },
  { label: '线索簿', icon: 'mail', key: 'clues' },
  { label: '我的背包', icon: 'bag', key: 'bag' },
]
export function Header() {
  const { state, open, close, toggleSound, sound } = useSession()
  const { me, room, guest } = state!
  const inGame = room?.personal && !['ready', 'lobby'].includes(room.status) && !cancelledBeforeStart(room)
  const newClues = room?.personal?.clues.filter((c) => !c.read).length ?? 0
  const nav = (key: Screen | 'map') => {
    if (key === 'map') {
      close()
      window.scrollTo({ top: 0, behavior: 'instant' })
    } else open(key)
  }
  return (
    <header className="top-bar">
      <div className="header-wrap">
        <button className="logo" aria-label="真人寻踪，房间大厅" onClick={() => open('rooms')}>
          <Art name="mascot" />
          <span>
            真人<span>寻踪</span>
          </span>
        </button>
        {inGame && (
          <nav aria-label="游戏菜单">
            {links.map((link) => (
              <button
                key={link.key}
                className={link.key === 'map' ? 'active' : ''}
                aria-current={link.key === 'map' ? 'page' : undefined}
                onClick={() => nav(link.key)}
              >
                <Art name={link.icon} />
                {link.label}
                {link.key === 'clues' && newClues > 0 && (
                  <span className="red-dot" aria-label={newClues + ' 条未读'} />
                )}
              </button>
            ))}
          </nav>
        )}
        <div className="tools">
          {room?.demo ? (
            <button className="director-link" onClick={() => open('director')}>
              <Clapperboard />
              <span>导演台</span>
            </button>
          ) : (
            <button className="director-link" onClick={() => open('rooms')}>
              <Radio />
              <span>房间大厅</span>
            </button>
          )}
          <IconButton
            className="header-tool sound"
            label={sound ? '关闭提示音' : '开启提示音'}
            onClick={toggleSound}
          >
            {sound ? <Volume2 /> : <VolumeX />}
          </IconButton>
          <IconButton className="header-tool" label="玩法帮助" onClick={() => open('guide')}>
            <CircleHelp />
          </IconButton>
          <button
            className="my-menu"
            aria-label={guest ? '登录或注册' : '账号与形象'}
            onClick={() => open(guest ? 'auth' : 'account')}
          >
            <Avatar person={me} />
            <span>{guest ? '登录' : me.name}</span>
            <ChevronDown />
          </button>
        </div>
      </div>
    </header>
  )
}
function MyStatus() {
  const { me, room, team, personal, open } = usePlayer()
  const canEdit = room.demo || over(room.status)
  const members = [room.players.find((p) => p.id === me.id)!, ...room.players.filter((p) => p.id !== me.id)]
  return (
    <section className="card stats">
      <div className="stats-top">
        <button
          className="identity"
          onClick={() => open(canEdit ? 'profile' : 'account')}
          aria-label={canEdit ? '编辑我的形象' : '查看我的账号'}
        >
          <span className="headshot">
            <Avatar person={me} />
            {canEdit && (
              <span className="edit-bubble">
                <Pencil />
              </span>
            )}
          </span>
          <span className="id-lines">
            <strong>{me.name}</strong>
            <span title={site(personal.where)?.name}>
              <MapPin />
              <span>{site(personal.where)?.name}</span>
            </span>
          </span>
        </button>
        <button className="wallet" onClick={() => open('cash')} aria-label="查看剩余现金并记账">
          <span>
            <Art name="wallet" />
            剩余现金
          </span>
          <strong>
            <small>¥</small>
            {cash(personal.balance)}
          </strong>
        </button>
      </div>
      <button className="progress" onClick={() => open('roster')}>
        <span className="section-line">
          <strong>
            <Users />
            汇合进度
          </strong>
          <span className="progress-num">
            <b>{team.length}</b> / {members.length} 人<ChevronRight />
          </span>
        </span>
        <span className={'partners' + (members.length > 5 ? ' many' : '')}>
          {members.map((p) => {
            const met = team.some((t) => t.id === p.id)
            return (
              <span
                className={'partner' + (met ? ' met' : '')}
                key={p.id}
                title={p.name + (met ? ' · 已汇合' : ' · 未汇合')}
              >
                <Avatar person={p} />
                <span className="partner-mark">{met ? <Check /> : '?'}</span>
              </span>
            )
          })}
        </span>
      </button>
    </section>
  )
}
function CurrentTask() {
  const { currentTask, open, room } = usePlayer()
  const task = over(room.status) ? undefined : currentTask
  const status = !task
    ? ''
    : task.submittedAt !== undefined
      ? '等待审核'
      : task.returned
        ? '需重试'
        : '进行中'
  return (
    <section className="card mission">
      <div className="section-line">
        <h2>
          <Flag fill="#ff7052" />
          当前任务
        </h2>
        <button className="all" onClick={() => open('tasks')}>
          全部任务
          <ChevronRight />
        </button>
      </div>
      {task ? (
        <>
          <div className="mission-body">
            <Art name={task.icon} className="mission-image" />
            <span className="mission-status">{status}</span>
            <h3>{task.title}</h3>
            <p>{task.text}</p>
          </div>
          <div className="reward">
            <Art name="mail" />
            任务奖励<span>线索 × 1</span>
          </div>
          <Button className="go-task" onClick={() => open('task', task.id)}>
            查看任务
            <ArrowRight />
          </Button>
        </>
      ) : (
        <div className="no-task">
          <Art name="mascot" />
          <strong>{over(room.status) ? '本局已结束' : '已完成全部任务'}</strong>
          <p>{over(room.status) ? '看看大家的汇合情况吧。' : '去看看新线索，或等待导演发布任务。'}</p>
          <Button onClick={() => open(over(room.status) ? 'summary' : 'clues')}>
            {over(room.status) ? '查看结算' : '打开线索簿'}
            <ArrowRight />
          </Button>
        </div>
      )}
    </section>
  )
}
function LatestClue() {
  const { personal, open } = usePlayer()
  const unread = personal.clues.filter((c) => !c.read)
  const c = unread[0] ?? personal.clues[0]
  return (
    <button className="card dispatch" onClick={() => (c ? open('clue', c.id) : open('clues'))}>
      <Art name="mail" />
      <span className="dispatch-copy">
        <strong>
          最新线索
          {unread.length > 0 && <span className="count">{unread.length > 99 ? '99+' : unread.length}</span>}
        </strong>
        <span>{c ? c.text : '等待导演发来线索'}</span>
      </span>
      <ChevronRight />
    </button>
  )
}
function PauseBar() {
  const { room, open } = useGame()
  const [hide, setHide] = useState(false)
  if (room.status !== 'paused' || hide) return null
  return (
    <div className="paused-bar">
      <span>{phases[room.status]} · 计时和发布已暂停</span>
      <button onClick={() => (room.demo ? open('director') : setHide(true))}>
        {room.demo ? '去继续' : '知道了'}
      </button>
    </div>
  )
}
export function Dashboard() {
  const { room } = usePlayer()
  return (
    <main className="game-grid wrap" key={room.code}>
      <CityMap />
      <aside className="side">
        <MyStatus />
        <CurrentTask />
        <LatestClue />
      </aside>
      {room.status === 'paused' && <PauseBar />}
    </main>
  )
}
