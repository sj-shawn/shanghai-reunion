import { useEffect, useState, type FormEvent } from 'react'
import { districtNames, isClassic } from '../shared/domain'
import { DistrictArt } from './PlacePicker'
import {
  ArrowRight,
  Banknote,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  Flag,
  HandCoins,
  MapPin,
  RotateCcw,
  Search,
  Wallet,
} from 'lucide-react'
import { cash, cashTypes, over, site, timeAt, type Clue, type Site, type Task } from '../shared/domain'
import { usePlayer } from './session'
import { Postcard } from './Postcard'
import { Art, Avatar, Button, Dialog, Empty, Note } from './ui'

function taskLabel(t: Task) {
  if (t.doneAt !== undefined) return '已完成'
  if (t.submittedAt !== undefined) return '待审核'
  return t.returned ? '需重试' : '进行中'
}
export function Journal({ kind }: { kind: 'tasks' | 'clues' }) {
  const { personal, open, act, busy } = usePlayer()
  const [filter, setFilter] = useState('all')
  const tasks = kind === 'tasks'
  const isNew = (item: Task | Clue) => ('read' in item ? !item.read : item.doneAt === undefined)
  const items: (Task | Clue)[] = personal[kind]
  const unread = items.filter(isNew).length
  const list = items.filter((item) => filter === 'all' || (filter === 'new' ? isNew(item) : !isNew(item)))
  return (
    <Dialog title={tasks ? '任务手册' : '线索簿'} art={tasks ? 'memo' : 'mail'}>
      <div className="row between">
        <div className="tabs">
          {[
            ['all', '全部'],
            ['new', tasks ? '待完成' : '未读'],
            ['old', tasks ? '已完成' : '已读'],
          ].map(([k, v]) => (
            <button
              className={k === filter ? 'selected' : ''}
              aria-pressed={k === filter}
              onClick={() => setFilter(k)}
              key={k}
            >
              {v}
              {k === 'new' && unread > 0 ? ' ' + unread : ''}
            </button>
          ))}
        </div>
        {!tasks && unread > 0 && (
          <button className="link" disabled={busy} onClick={() => act('read', { id: 'all' })}>
            全部已读
          </button>
        )}
      </div>
      <div className="stack slim">
        {list.map((item) => (
          <button key={item.id} className="list-item" onClick={() => open(tasks ? 'task' : 'clue', item.id)}>
            <Art name={item.icon} />
            <span className="expand">
              <strong>{item.title}</strong>
              <small>
                {'read' in item ? item.source : item.place ? site(item.place)?.name : '不限地点'} ·{' '}
                {timeAt(item.at)}
              </small>
            </span>
            {'read' in item ? (
              !item.read && <span className="pill coral">未读</span>
            ) : (
              <span className={'pill' + (item.doneAt !== undefined ? ' green' : '')}>{taskLabel(item)}</span>
            )}
            <ChevronRight />
          </button>
        ))}
        {!list.length && <Empty>{tasks ? '这里暂时没有任务' : '这里暂时没有线索'}</Empty>}
      </div>
    </Dialog>
  )
}
export function TaskDetail({ id }: { id: string }) {
  const { personal, room, open, act, busy } = usePlayer()
  const [checked, setChecked] = useState(false)
  const task = personal.tasks.find((t) => t.id === id)
  if (!task) return <Journal kind="tasks" />
  const place = site(task.place)
  const needsVisit = place && personal.where !== place.id
  const done = task.doneAt !== undefined,
    submitted = task.submittedAt !== undefined
  async function finish() {
    const result = await act('finish', { id })
    if (result) {
      const clue = result.state.room?.personal?.clues[0]
      if (clue && !task?.review) open('clue', clue.id)
      else setChecked(false)
    }
  }
  return (
    <Dialog title="任务详情" back={() => open('tasks')}>
      <div className="sheet mission-sheet">
        <Art name={task.icon} className="hero-art" />
        <div className="row">
          <span className={'pill ' + (done ? 'green' : '')}>{taskLabel(task)}</span>
          <small>发布于 {timeAt(task.at)}</small>
        </div>
        <h2>{task.title}</h2>
        <p>{task.text}</p>
        <div className="detail-line">
          <MapPin />
          {place?.name ?? '不限地点'}
          <span />
          <Art name="mail" />
          线索 × 1
        </div>
      </div>
      {done ? (
        <Note className="success">已在 {timeAt(task.doneAt!)} 完成，奖励已存入线索簿。</Note>
      ) : over(room.status) ? (
        <Note>本局已结束。</Note>
      ) : submitted ? (
        <Note>任务已提交，导演确认后会自动发放线索。</Note>
      ) : (
        <>
          {task.returned && <Note>导演退回了这项任务，请核对要求后重新提交。</Note>}
          {room.demo ? (
            <Note>试玩时可点地标模拟到达，随后确认完成，领取伙伴线索。</Note>
          ) : needsVisit ? (
            <Note>到达现场后，在对应地标报到。</Note>
          ) : (
            <label className="check">
              <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
              我已在现场完成任务
            </label>
          )}
          {needsVisit ? (
            <Button className="block" onClick={() => open('place', place.id)}>
              <MapPin />
              {room.demo ? '前往' : '去报到 · '}
              {place.name}
              <ArrowRight />
            </Button>
          ) : (
            <Button
              className="block"
              disabled={busy || room.status !== 'running' || (!room.demo && !checked)}
              onClick={finish}
            >
              <CircleCheck />
              {room.status === 'paused' ? '暂停中' : task.review ? '提交导演审核' : '完成任务，领取线索'}
            </Button>
          )}
        </>
      )}
      {(done || submitted) && (
        <Button onClick={() => open(done ? 'clues' : 'tasks')}>
          {done ? '查看线索簿' : '返回任务手册'}
          <ArrowRight />
        </Button>
      )}
    </Dialog>
  )
}

export function ClueDetail({ id }: { id: string }) {
  const { personal, room, open, act, close } = usePlayer()
  const c = personal.clues.find((clue) => clue.id === id)
  useEffect(() => {
    if (c && !c.read) void act('read', { id })
  }, [id, c?.read, act])
  if (!c) return <Journal kind="clues" />
  return (
    <Dialog title="线索详情" back={() => open('clues')}>
      <div className="sheet letter">
        <Art name="mail" className="hero-art" />
        <div className="row">
          <span className="pill blue">{c.source}</span>
          <small>{timeAt(c.at)}</small>
        </div>
        <h2>{c.title}</h2>
        <p>{c.text}</p>
      </div>
      {c.place && !over(room.status) ? (
        <Button onClick={() => open('place', c.place)}>
          <Search />
          查看地标 · {site(c.place)?.name}
        </Button>
      ) : (
        <Button onClick={close}>
          返回地图
          <ArrowRight />
        </Button>
      )}
    </Dialog>
  )
}

export function SiteImage({ place }: { place: Site }) {
  const { x, y, district } = site(place)!
  if (!isClassic(place))
    return (
      <div className="district-scene">
        <DistrictArt district={district} />
        <span>{districtNames[district]}</span>
      </div>
    )
  return (
    <div
      className="site-image"
      role="img"
      aria-label={site(place)!.name + '地标插画'}
      style={{
        backgroundPosition:
          Math.max(0, Math.min(100, (x * 2.35 - 50) / 1.35)) +
          '% ' +
          Math.max(0, Math.min(100, (y * 5.2 - 50) / 4.2)) +
          '%',
      }}
    />
  )
}
export function PlaceDialog({ id }: { id: Site }) {
  const { personal, room, open, close, act, busy, locate, destination } = usePlayer()
  const spot = site(id)!
  const task = personal.tasks.find(
    (t) => t.place === id && t.doneAt === undefined && t.submittedAt === undefined,
  )
  const clue = personal.clues.find((c) => c.place === id)
  const here = personal.where === id
  async function visit() {
    const result = await act('checkin', { place: id })
    if (!result || result.state.room?.status === 'won') return
    if (destination.place !== 'classic' || !isClassic(id)) locate(id)
    if (task) open('task', task.id)
    else close()
  }
  return (
    <Dialog title={spot.name} art="map">
      <SiteImage place={id} />
      <div className="row tags">
        <button className="link on-atlas" onClick={() => locate(id)}>
          <MapPin />
          {districtNames[spot.district]} · 地图定位
        </button>
        {here && (
          <span className="pill green">
            <MapPin />
            我的报到点
          </span>
        )}
        {personal.origin === id && <span className="pill">出发点</span>}
        {task && (
          <span className="pill">
            <Flag />
            任务地点
          </span>
        )}
        {clue && <span className="pill purple">线索地点</span>}
      </div>
      <p>{spot.note}</p>
      {task && (
        <button className="list-item" onClick={() => open('task', task.id)}>
          <Art name={task.icon} />
          <span className="expand">
            <strong>{task.title}</strong>
            <small>相关任务</small>
          </span>
          <ChevronRight />
        </button>
      )}
      {clue && (
        <button className="list-item" onClick={() => open('clue', clue.id)}>
          <Art name="mail" />
          <span className="expand">
            <strong>{clue.title}</strong>
            <small>相关线索</small>
          </span>
          <ChevronRight />
        </button>
      )}
      {over(room.status) ? (
        <Note>本局已结束。</Note>
      ) : (
        <>
          <Note>
            {room.demo
              ? '试玩中，点击下方按钮即可模拟到访。遇到伙伴会自动汇合。'
              : '请到达现场后再报到。导演能看到你的报到点，伙伴可能获得与此地点有关的线索。'}
          </Note>
          {here && task ? (
            <Button onClick={() => open('task', task.id)}>
              继续当前任务
              <ArrowRight />
            </Button>
          ) : (
            <Button disabled={busy || room.status !== 'running'} onClick={visit}>
              <MapPin />
              {room.status === 'paused'
                ? '暂停中'
                : room.demo
                  ? '在这里找人'
                  : here
                    ? '更新报到时间'
                    : '我已到达，现场报到'}
            </Button>
          )}
        </>
      )}
    </Dialog>
  )
}

export function Bag() {
  const { open, personal, room } = usePlayer()
  const completed = personal.tasks.filter((t) => t.doneAt !== undefined)
  return (
    <Dialog title="我的背包" art="bag">
      <div className="bag-hero">
        <Art name="bag" className="hero-art" />
        <div>
          <small>本局物品</small>
          <h2>上海站 · {room.demo ? '试玩局' : room.code}</h2>
          <p>记下花销，收好每一条线索。</p>
        </div>
      </div>
      <div className="stack slim">
        <button className="list-item" onClick={() => open('cash')}>
          <Art name="wallet" />
          <span className="expand">
            <strong>现金账本</strong>
            <small>剩余 ¥{cash(personal.balance)} · 记一笔支出</small>
          </span>
          <ChevronRight />
        </button>
        <button className="list-item" onClick={() => open('clues')}>
          <Art name="mail" />
          <span className="expand">
            <strong>线索簿</strong>
            <small>收集了 {personal.clues.length} 条线索</small>
          </span>
          <ChevronRight />
        </button>
        <button className="list-item" onClick={() => open('tasks')}>
          <Art name="memo" />
          <span className="expand">
            <strong>任务手册</strong>
            <small>
              完成 {completed.length} / {personal.tasks.length} 项任务
            </small>
          </span>
          <ChevronRight />
        </button>
        <button className="list-item" onClick={() => open('roster')}>
          <Art name="map" />
          <span className="expand">
            <strong>伙伴名册</strong>
            <small>从{site(personal.origin)?.name}出发</small>
          </span>
          <ChevronRight />
        </button>
      </div>
    </Dialog>
  )
}
export function CashBook() {
  const { personal, room, act, busy, notify, open } = usePlayer()
  const [amount, setAmount] = useState('')
  const [memo, setMemo] = useState('')
  const [kind, setKind] = useState(cashTypes[0])
  async function spend(e: FormEvent) {
    e.preventDefault()
    if (!/^\d{1,4}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0)
      return notify('请输入大于零的金额，最多保留两位小数', true)
    const result = await act('spend', { amount: Math.round(Number(amount) * 100), kind, memo })
    if (result) {
      setAmount('')
      setMemo('')
    }
  }
  const active = room.status === 'running'
  return (
    <Dialog title="现金账本" art="wallet">
      <div className="cash-strip">
        <div>
          <small>剩余现金</small>
          <strong>¥ {cash(personal.balance)}</strong>
        </div>
        <div>
          <small>起始 ¥{room.rules.budget}</small>
          <small>已花 ¥{cash(room.rules.budget * 100 - personal.balance)}</small>
        </div>
      </div>
      {active ? (
        <form className="stack" onSubmit={spend}>
          <div className="tabs even">
            {cashTypes.map((c) => (
              <button
                type="button"
                key={c}
                className={kind === c ? 'selected' : ''}
                aria-pressed={kind === c}
                onClick={() => setKind(c)}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="pair">
            <label>
              支出金额（元）
              <input
                required
                data-initial=""
                placeholder="0.00"
                inputMode="decimal"
                maxLength={7}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <label>
              备注（选填）
              <input
                maxLength={32}
                placeholder="例如 地铁票"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
              />
            </label>
          </div>
          <Button type="submit" disabled={busy || !amount}>
            <HandCoins />
            记一笔支出
          </Button>
        </form>
      ) : (
        <Note>本局{room.status === 'paused' ? '暂停中' : '已结束'}，暂时不能记账。</Note>
      )}
      <div className="row between">
        <h3>支出记录</h3>
        <small>仅作记录，不会扣款</small>
      </div>
      <div className="stack slim">
        {personal.expenses.map((e, i) => (
          <div className="ledger-line" key={e.id}>
            <Banknote />
            <div className="expand">
              <strong>
                {e.kind}
                {e.memo ? ' · ' + e.memo : ''}
              </strong>
              <small>{timeAt(e.at)}</small>
            </div>
            <b>− ¥{cash(e.amount)}</b>
            {i === 0 && active && (
              <button className="link" onClick={() => open('spent', e.id)}>
                <RotateCcw />
                撤销
              </button>
            )}
          </div>
        ))}
        {!personal.expenses.length && <Empty>还没有花过现金</Empty>}
      </div>
    </Dialog>
  )
}

export function Roster() {
  const { me, team, room, open } = usePlayer()
  return (
    <Dialog title="汇合进度" art="map">
      <div className="row between">
        <h3>
          已汇合 {team.length} / {room.players.length} 人
        </h3>
        <span className="pill green">{Math.floor((team.length * 100) / room.players.length)}%</span>
      </div>
      <progress value={team.length} max={room.players.length} aria-label="已汇合人数" />
      <div className="stack slim">
        {room.players.map((p) => (
          <div className="list-item" key={p.id}>
            <Avatar person={p} />
            <span className="expand">
              <strong>
                {p.name}
                {me.id === p.id ? '（我）' : ''}
              </strong>
            </span>
            {team.some((q) => q.id === p.id) ? (
              <span className="pill green">
                <Check />
                已汇合
              </span>
            ) : (
              <span className="pill plain">寻找中</span>
            )}
          </div>
        ))}
      </div>
      {!over(room.status) && (
        <Button variant="mint" onClick={() => open('meet')}>
          确认汇合
          <ArrowRight />
        </Button>
      )}
    </Dialog>
  )
}

export function Summary() {
  const { open, close, room, team, personal } = usePlayer()
  const won = room.status === 'won'
  return (
    <Dialog title={won ? '全员汇合！' : '本局结算'} art="mascot" wide={won}>
      {won ? (
        <Postcard team={team} elapsed={room.elapsed} />
      ) : (
        <div className="celebrate">
          <div className="reunion">
            {team.map((p) => (
              <Avatar person={p} key={p.id} />
            ))}
          </div>
          <h1>{room.status === 'timeout' ? '时间到啦' : '本局已结束'}</h1>
          <p>
            这次有 {team.length} / {room.players.length} 人汇合。
          </p>
        </div>
      )}
      <div className="summary-grid">
        <div>
          <Clock3 />
          用时<strong>{timeAt(room.elapsed)}</strong>
        </div>
        <div>
          <Check />
          任务<strong>{personal.tasks.filter((t) => t.doneAt !== undefined).length} 项</strong>
        </div>
        <div>
          <Wallet />
          剩余<strong>¥{cash(personal.balance)}</strong>
        </div>
      </div>
      <div className="actions">
        <Button variant="cream" onClick={close}>
          回看地图
        </Button>
        <Button onClick={() => open(room.demo ? 'restart' : 'rooms')}>
          {room.demo ? '再玩一次' : '房间大厅'}
        </Button>
      </div>
    </Dialog>
  )
}
