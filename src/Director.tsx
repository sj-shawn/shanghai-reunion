import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Check,
  ChevronRight,
  Clapperboard,
  Clock3,
  Copy,
  Dices,
  Download,
  Flag,
  Mail,
  MapPin,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Send,
  Settings2,
  Shuffle,
  Square,
  UserMinus,
  Users,
} from 'lucide-react'
import {
  cash,
  clock,
  defaults,
  mm,
  modes,
  over,
  phases,
  site,
  capacity,
  timeAt,
  titleOf,
  type Rules,
} from '../shared/domain'
import { useSession, useGame } from './session'
import { Art, Avatar, Button, Dialog, Empty, IconButton, Note } from './ui'
import { LocationField, StartPicker } from './PlacePicker'
import { DirectorMap } from './DirectorMap'

type Automation = Pick<Rules, 'mode' | 'interval'>
function AutoChoices({ value, onChange }: { value: Automation; onChange: (value: Automation) => void }) {
  const { mode, interval } = value
  return (
    <>
      <div className="stack slim">
        <strong className="field-name">自动发布</strong>
        <div className="tabs even">
          {(Object.keys(modes) as Rules['mode'][]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={mode === key}
              className={mode === key ? 'selected' : ''}
              onClick={() =>
                onChange({
                  interval:
                    key === 'manual' && (!Number.isInteger(interval) || interval < 1 || interval > 180)
                      ? defaults.interval
                      : interval,
                  mode: key,
                })
              }
            >
              {modes[key]}
            </button>
          ))}
        </div>
      </div>
      {mode !== 'manual' && (
        <label className="horizontal">
          间隔（分钟）
          <input
            type="number"
            min="1"
            max="180"
            required
            value={interval || ''}
            onChange={(e) => onChange({ mode, interval: Number(e.target.value) })}
          />
        </label>
      )}
      <Note>
        {mode === 'manual'
          ? '开场任务和线索照常发放，其余内容由导演手动发布或单独排期。'
          : (mode === 'fixed'
              ? '每隔 ' + (interval || '…') + ' 分钟'
              : interval
                ? '每隔 ' + interval / 2 + ' 至 ' + interval * 1.5 + ' 分钟随机'
                : '在指定区间内随机') +
            '交替发布线索和任务。前三轮自动线索逐步提示共同汇合点。暂停期间停止计时。'}
      </Note>
    </>
  )
}

export function CreateRoom() {
  const { act, close, busy } = useSession()
  const [rules, setRules] = useState<Rules>(defaults)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (await act('create', { rules })) close()
  }
  return (
    <Dialog title="创建真人局" art="map">
      <form className="stack" onSubmit={submit}>
        <div className="row between">
          <h3>上海站</h3>
          <span className="pill green">你的身份 · 导演</span>
        </div>
        <div className="pair">
          <label>
            游戏时长（分钟）
            <input
              type="number"
              min="5"
              max="720"
              required
              value={rules.duration || ''}
              onChange={(e) => setRules({ ...rules, duration: Number(e.target.value) })}
            />
          </label>
          <label>
            每人现金（元）
            <input
              type="number"
              min="0"
              max="9999"
              required
              value={rules.budget}
              onChange={(e) => setRules({ ...rules, budget: Number(e.target.value) })}
            />
          </label>
        </div>
        <StartPicker pool={rules.pool} onChange={(pool) => setRules({ ...rules, pool })} />
        <AutoChoices value={rules} onChange={(v) => setRules({ ...rules, ...v })} />
        <Button type="submit" disabled={busy || rules.pool.length < 2}>
          <Clapperboard />
          创建房间
        </Button>
      </form>
    </Dialog>
  )
}

export function AutoSettings() {
  const { room, open, close, act, busy } = useGame()
  const [value, setValue] = useState<Automation>({ mode: room.rules.mode, interval: room.rules.interval })
  const back = () => (room.demo ? open('director') : close())
  return (
    <Dialog title="发布设置" back={back}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault()
          if (await act('mode', value)) back()
        }}
      >
        <AutoChoices value={value} onChange={setValue} />
        <small>从保存时重新计算自动间隔，已排好的单条内容不变。</small>
        <Button type="submit" disabled={busy}>
          保存设置
        </Button>
      </form>
    </Dialog>
  )
}

const presets = {
  task: [
    ['街头寻声', '找一处适合停留的地方，向随行导演描述周围三种有特点的声音。'],
    ['一张城市名片', '找一处能代表当前街区的景物，请跟拍导演拍一段十秒画面。'],
    ['弄堂美食', '找一家本地小吃店，记住三种点心的名字和价格。无需消费。'],
  ],
  clue: [
    ['江畔钟声', '有伙伴听见了江边的钟声。留意外滩一带的老建筑。'],
    ['茶楼倒影', '池面上有一座茶楼，桥在水上转了好几个弯。'],
    ['红砖转角', '梧桐树下，红砖大楼的转角像一艘大船的船头。'],
  ],
}
function Seconds({ title, field, value }: { title: string; field: string; value: number }) {
  return (
    <div className="time-input">
      <strong className="field-name">{title}</strong>
      <div className="row">
        <label>
          <input
            aria-label={title + '分钟'}
            name={field + '-m'}
            type="number"
            min="0"
            max="719"
            required
            defaultValue={Math.floor(value / 60)}
          />
          分
        </label>
        <label>
          <input
            aria-label={title + '秒'}
            name={field + '-s'}
            type="number"
            min="0"
            max="59"
            required
            defaultValue={value % 60}
          />
          秒
        </label>
      </div>
    </div>
  )
}
export function Publish({ initial }: { initial?: string }) {
  const { room, me, busy, act, open, close, elapsed } = useGame()
  const editing = initial !== undefined && initial !== 'task' && initial !== 'clue'
  const live = room.control!.queue.find((q) => q.id === initial)
  const [original] = useState(live)
  const [kind, setKind] = useState<'task' | 'clue'>(original?.kind ?? (initial === 'clue' ? 'clue' : 'task'))
  const [title, setTitle] = useState(original?.title ?? ''),
    [text, setText] = useState(original?.text ?? '')
  const [timing, setTiming] = useState(
    original ? (original.random ? 'random' : 'fixed') : room.status === 'running' ? 'now' : 'fixed',
  )
  const [target, setTarget] = useState(original?.target ?? (room.demo ? me.id : 'all'))
  const [place, setPlace] = useState<string>(original?.place ?? '')
  const [review, setReview] = useState(original?.review ?? false)
  const last = room.rules.duration * 60 - 1
  const [initialTime] = useState(() =>
    original
      ? (original.earliest ?? original.due) / 1000
      : Math.min(last, Math.floor(elapsed / mm) * 60 + 120),
  )
  const initialUntil = original?.random
    ? (original.latest ?? original.due) / 1000
    : Math.min(last, initialTime + 120)
  const back = () => (room.demo ? open('director') : close())
  if (editing && (!live || live.revision !== original?.revision || over(room.status))) {
    return (
      <Dialog title="排期已变更" back={back}>
        <p>这条内容已发出、撤回或被修改。请回到发布计划查看最新状态。</p>
        <Button onClick={back}>返回发布计划</Button>
      </Dialog>
    )
  }
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const seconds = (field: string) =>
      Number(fields.get(field + '-m')) * 60 + Number(fields.get(field + '-s'))
    const after = seconds('after'),
      until = seconds('until')
    if (
      await act(editing ? 'revise' : 'publish', {
        ...(editing ? { id: initial, revision: original?.revision ?? 0 } : {}),
        kind,
        target,
        title,
        text: text.replace(/[\r\n\t]+/g, ' '),
        place,
        review,
        timing,
        after,
        until,
      })
    )
      back()
  }
  const publishButton = (
    <Button
      type="submit"
      form="publication"
      className="block"
      disabled={busy || !text.trim() || !title.trim() || (timing === 'now' && room.status !== 'running')}
    >
      <Send />
      {editing ? '保存排期' : timing === 'now' ? '立即发布' : '加入发布计划'}
    </Button>
  )
  return (
    <Dialog
      title={editing ? '修改排期' : '发布任务与线索'}
      back={back}
      wide
      className="compose"
      footer={publishButton}
    >
      <form className="stack" onSubmit={submit} id="publication">
        <div className="tabs even">
          <button
            type="button"
            aria-pressed={kind === 'task'}
            className={kind === 'task' ? 'selected' : ''}
            onClick={() => setKind('task')}
          >
            <Flag />
            任务
          </button>
          <button
            type="button"
            aria-pressed={kind === 'clue'}
            className={kind === 'clue' ? 'selected' : ''}
            onClick={() => setKind('clue')}
          >
            <Mail />
            线索
          </button>
        </div>
        <div className="pair">
          <label>
            接收对象
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="all">全体玩家</option>
              {room.players
                .filter((p) => !room.demo || p.id === me.id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.id === me.id ? '（我）' : ''}
                  </option>
                ))}
            </select>
          </label>
          <LocationField
            label={kind === 'task' ? '任务地点' : '线索地点'}
            value={place}
            onChange={setPlace}
            placeholder={kind === 'task' ? '不限地点' : '不标记地点'}
          />
        </div>
        <label>
          标题
          <input
            required
            maxLength={24}
            placeholder={kind === 'task' ? '给任务起个名字' : '这条线索叫什么？'}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          内容
          <textarea
            required
            rows={3}
            maxLength={180}
            placeholder={kind === 'task' ? '写下要完成的挑战和验收方式' : '给玩家一句找人的提示'}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div className="row wrap-row templates">
          <small>示例</small>
          {presets[kind].map(([t, b]) => (
            <button
              type="button"
              key={t}
              onClick={() => {
                setTitle(t)
                setText(b)
              }}
            >
              {t}
            </button>
          ))}
        </div>
        {kind === 'task' && (
          <label className="check">
            <input type="checkbox" checked={review} onChange={(e) => setReview(e.target.checked)} />
            需要导演审核后才发放奖励线索
          </label>
        )}
        <div className="row between">
          <strong className="field-name">发布时间</strong>
          <small>
            已用时 {timeAt(elapsed)} / {clock(room.rules.duration * mm, true)}
          </small>
        </div>
        <div className="tabs even">
          {[
            ['now', '立即'],
            ['fixed', '定时'],
            ['random', '随机'],
          ].map(([k, v]) => (
            <button
              key={k}
              type="button"
              disabled={k === 'now' && (editing || room.status !== 'running')}
              aria-pressed={k === timing}
              className={k === timing ? 'selected' : ''}
              onClick={() => setTiming(k)}
            >
              {v}
            </button>
          ))}
        </div>
        {timing !== 'now' && (
          <>
            <div className={timing === 'random' ? 'pair time-pair' : ''}>
              <Seconds
                title={timing === 'random' ? '最早 · 开局后' : '开局后'}
                field="after"
                value={initialTime}
              />
              {timing === 'random' && <Seconds title="最晚 · 开局后" field="until" value={initialUntil} />}
            </div>
            <small>
              {timing === 'random'
                ? original?.random
                  ? '保留原区间时不重新抽取时间。'
                  : '系统在区间内抽取一次发布时间。'
                : ''}
              时间按游戏累计用时计算，不计暂停时长。
            </small>
          </>
        )}
      </form>
    </Dialog>
  )
}
function RoomActions() {
  const { room, act, open, busy, notify } = useGame()
  const [goal, setGoal] = useState('')
  const count = room.players.length
  const allReady = room.players.every((p) => p.ready)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(room.code)
      notify('已复制房间号')
    } catch {
      const el = document.querySelector('.invite-number')
      if (el) window.getSelection()?.selectAllChildren(el)
      notify('房间号 ' + room.code + '，请手动复制')
    }
  }
  if (over(room.status))
    return (
      <div className="stack">
        <Note>
          {room.status === 'won' ? '挑战成功，所有玩家都已汇合。' : '本局已结束，可在现场记录中回顾过程。'}
        </Note>
        <Button onClick={() => open(room.demo ? 'restart' : 'rooms')}>
          <RotateCcw />
          {room.demo ? '重新试玩' : '返回房间大厅'}
        </Button>
      </div>
    )
  if (room.demo)
    return (
      <div className="actions">
        {room.status === 'running' ? (
          <Button variant="cream" disabled={busy} onClick={() => act('pause')}>
            <Pause />
            暂停试玩
          </Button>
        ) : (
          <Button disabled={busy} onClick={() => act('resume')}>
            <Play />
            继续试玩
          </Button>
        )}
        <Button variant="mint" onClick={() => open('rooms')}>
          <Users />
          真人局
        </Button>
      </div>
    )
  return (
    <div className="stack console-actions">
      <div className="room-invite">
        <div>
          <small>房间号</small>
          <strong className="invite-number">{room.code}</strong>
        </div>
        <Button className="small" variant="cream" onClick={copy}>
          <Copy />
          复制房间号
        </Button>
      </div>
      {room.status === 'lobby' ? (
        <>
          <p>让玩家分别登录，选择「加入真人局」并输入房间号。至少两人加入后才能分配起点。</p>
          <a className="link centered" href={'/?join=' + room.code} target="_blank" rel="noopener noreferrer">
            在本机打开玩家窗口
            <ChevronRight />
          </a>
          <LocationField label="共同汇合点" value={goal} onChange={setGoal} placeholder="随机抽取" />
          <Button disabled={busy || count < 2} onClick={() => act('assign', { goal })}>
            <Shuffle />
            随机分配起点
          </Button>
          <small>分配后停止加入，起点不会重复。开局前可以撤回分配。</small>
        </>
      ) : (
        <>
          <div className="row between">
            <strong>
              <MapPin /> 共同汇合点
            </strong>
            <span className="pill">{site(room.control!.goal)?.name}</span>
          </div>
          {room.status === 'ready' ? (
            <>
              <Button disabled={busy || !allReady} onClick={() => act('start')}>
                <Play />
                {allReady ? '开始游戏' : '等待玩家就位'}
              </Button>
              <Button
                variant="cream"
                disabled={busy}
                onClick={() =>
                  room.control!.queue.some((q) => q.fromPlan) ? open('redraw') : act('unassign')
                }
              >
                <RotateCcw />
                撤回分配
              </Button>
            </>
          ) : room.status === 'running' ? (
            <Button disabled={busy} variant="cream" onClick={() => act('pause')}>
              <Pause />
              暂停游戏
            </Button>
          ) : (
            <Button disabled={busy} variant="mint" onClick={() => act('resume')}>
              <Play />
              继续游戏
            </Button>
          )}
        </>
      )}
      <button className="link danger centered" onClick={() => open('end')}>
        <Square />
        结束本局
      </button>
    </div>
  )
}
export function PlanPreview() {
  const { room, busy, act, open, close } = useGame()
  const { suggested: steps, queue } = room.control!
  const back = () => (room.demo ? open('director') : close())
  if (!steps?.length)
    return (
      <Dialog title="预览排期" back={back}>
        <p>当前排期或剩余时间已变化，请返回导演台查看。</p>
        <Button onClick={back}>返回导演台</Button>
      </Dialog>
    )
  const goal = steps.at(-1)?.place
  const apply = async () => {
    if (await act('addPlan', { goal })) back()
  }
  return (
    <Dialog
      title="预览推荐排期"
      back={back}
      wide
      className="plan-preview"
      footer={
        <Button className="block" disabled={busy} onClick={apply}>
          <Check />
          采用这 5 条排期
        </Button>
      }
    >
      <div className="plan-heading">
        <Art name="map" />
        <div>
          <h3>
            {room.demo ? '60 秒彩排' : '上海寻踪'} · {site(goal)?.name}
          </h3>
          <small>
            {room.status === 'ready' ? '从开局起计时' : '从采用时起计时，暂停不计时'} ·{' '}
            {room.demo ? '仅发给你' : '发给全体玩家'}
          </small>
        </div>
      </div>
      <ol className="steps">
        {steps.map((step, i) => (
          <li key={step.title}>
            <span className="step-index">{i + 1}</span>
            <div className="step-copy">
              <div className="row wrap-row">
                <span className={'pill ' + (step.kind === 'clue' ? 'blue' : '')}>
                  {step.kind === 'clue' ? '线索' : '任务'}
                </span>
                <strong>{step.title}</strong>
                <time>
                  {step.lastOffset ? '随机 ' : ''}
                  {clock(step.offset)}
                  {step.lastOffset ? '–' + clock(step.lastOffset) : ''}
                </time>
              </div>
              <p>{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <Note>
        采用后发布设置为「仅手动」，避免重复投放。
        {queue.length ? '保留已有的 ' + queue.length + ' 条单独排期。' : ''}每一条都可以在发出前修改或撤回。
      </Note>
    </Dialog>
  )
}
function ProgramBoard() {
  const { room, open, act, busy, elapsed } = useGame()
  const { queue, history, pending, suggested } = room.control!
  const planned = queue.filter((e) => e.fromPlan).length
  const ended = over(room.status)
  const [tab, setTab] = useState(ended ? 'history' : 'program')
  const previousLength = useRef(queue.length)
  useEffect(() => {
    if (ended) setTab('history')
    else if (queue.length > previousLength.current) setTab('program')
    previousLength.current = queue.length
  }, [queue.length, ended])
  const mode = room.rules.mode
  const download = () => {
    const report = {
      room: room.code,
      status: phases[room.status],
      used: timeAt(elapsed),
      city: '上海',
      rules: room.rules,
      players: room.players.map((p) => ({
        name: p.name,
        origin: site(p.origin)?.name,
        last: site(p.where)?.name,
        completed: p.completed,
        remainingYuan: p.balance === undefined ? null : cash(p.balance),
        team: titleOf(p.team, room.players),
      })),
      events: [...history].reverse().map((h) => ({ time: timeAt(h.at), event: h.text })),
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = '真人寻踪-上海站-' + room.code + '.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 3000)
  }
  return (
    <div className="stack board">
      {!ended && (
        <>
          <div className="actions">
            <Button disabled={busy} onClick={() => open('post', 'task')}>
              <Flag />
              发布任务
            </Button>
            <Button disabled={busy} variant="blue" onClick={() => open('post', 'clue')}>
              <Mail />
              发布线索
            </Button>
          </div>
          <button className="list-item" onClick={() => open('auto')}>
            {mode === 'random' ? <Dices /> : <Clock3 />}
            <div className="expand">
              <strong>
                {modes[mode]}
                {mode === 'manual'
                  ? ''
                  : mode === 'fixed'
                    ? ' · 每 ' + room.rules.interval + ' 分钟'
                    : ' · ' + room.rules.interval / 2 + '–' + room.rules.interval * 1.5 + ' 分钟'}
              </strong>
              <small>
                {mode === 'manual'
                  ? '可单条排期，或在开局后立即发布'
                  : room.next
                    ? '下次自动发布 · ' + clock(room.next - elapsed, true) + ' 后'
                    : ['lobby', 'ready'].includes(room.status)
                      ? '开局后开始计时'
                      : '本局内无后续自动发布'}
              </small>
            </div>
            <Settings2 />
          </button>
        </>
      )}
      <div className="tabs even">
        {[
          ['program', '发布计划'],
          ['review', '任务审核'],
          ['history', '现场记录'],
        ].map(([k, v]) => (
          <button key={k} className={tab === k ? 'selected' : ''} onClick={() => setTab(k)}>
            {v}
            {k === 'review' && pending.length > 0 && <span className="count">{pending.length}</span>}
          </button>
        ))}
      </div>
      {tab === 'program' && (
        <div className="stack slim">
          {!ended && suggested && (
            <button
              className="list-item suggested-plan"
              onClick={() => open('plan')}
              aria-label="预览推荐排期"
            >
              <Art name="map" />
              <div className="expand">
                <strong>{room.demo ? '试试 60 秒彩排' : '推荐排期 · 上海寻踪'}</strong>
                <small>3 条线索和 2 项随机任务，可预览和修改</small>
              </div>
              <ChevronRight />
            </button>
          )}
          {!ended && planned > 0 && (
            <div className="row between wrap-row">
              <small>推荐排期 · 还剩 {planned} 条</small>
              <button className="link" onClick={() => open('withdraw')}>
                撤回推荐排期
              </button>
            </div>
          )}
          {!queue.length && !suggested && (
            <Empty>
              {ended
                ? '没有未发出的内容'
                : room.status === 'lobby'
                  ? '分配起点后，可按共同汇合点生成推荐排期'
                  : '暂无单独排期的任务或线索'}
            </Empty>
          )}
          {queue.map((entry) => (
            <details className="queue-entry" key={entry.id}>
              <summary>
                <ChevronRight />
                <span className={'pill ' + (entry.kind === 'clue' ? 'blue' : '')}>
                  {entry.kind === 'clue' ? '线索' : '任务'}
                </span>
                <strong>{entry.title}</strong>
                <small>{timeAt(entry.due)}</small>
              </summary>
              <p>{entry.text}</p>
              <div className="row wrap-row between">
                <small>
                  {entry.fromPlan ? '推荐 · ' : ''}
                  {entry.random ? '随机' : '定时'} · {titleOf(entry.target, room.players)}
                  {entry.place ? ' · ' + site(entry.place)?.name : ''}
                  {entry.review ? ' · 需审核' : ''}
                </small>
                {!ended && (
                  <span className="row">
                    <button className="link" disabled={busy} onClick={() => open('post', entry.id)}>
                      修改排期
                    </button>
                    <button
                      className="link danger"
                      disabled={busy}
                      onClick={() => act('cancel', { id: entry.id })}
                    >
                      取消发布
                    </button>
                  </span>
                )}
              </div>
            </details>
          ))}
        </div>
      )}
      {tab === 'review' && (
        <div className="stack slim">
          {!pending.length && <Empty>暂无待审核的任务</Empty>}
          {pending.map((t) => (
            <div key={t.id} className="list-item wrap-row">
              <span className="expand">
                <strong>{t.title}</strong>
                <small>提交人 · {titleOf(t.player, room.players)}</small>
              </span>
              <div className="row">
                <Button
                  className="small"
                  variant="cream"
                  disabled={busy || room.status !== 'running'}
                  onClick={() => act('review', { ...t, approve: false })}
                >
                  退回
                </Button>
                <Button
                  className="small"
                  variant="mint"
                  disabled={busy || room.status !== 'running'}
                  onClick={() => act('review', { ...t, approve: true })}
                >
                  <Check />
                  通过
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
      {tab === 'history' && (
        <div className="stack slim">
          <div className="row between">
            <small>最新记录在前 · 最多保留 400 条</small>
            <button className="link" onClick={download}>
              <Download />
              导出记录
            </button>
          </div>
          {!history.length && <Empty>还没有现场记录</Empty>}
          {history.map((e, i) => (
            <div key={i} className="event-line">
              <time>{timeAt(e.at)}</time>
              <span>{e.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Cast() {
  const { room, open } = useGame()
  const [mapOpen, setMapOpen] = useState(false)
  const ready = room.status === 'ready',
    waiting = room.status === 'lobby'
  const groups = [...new Set(room.players.map((p) => p.team))]
  return (
    <section className="card console-panel stack">
      <div className="row between">
        <h2>
          <Users /> 玩家
        </h2>
        <strong>
          {ready
            ? room.players.filter((p) => p.ready).length + ' / ' + room.players.length + ' 已就位'
            : waiting
              ? room.players.length + ' / ' + capacity(room.rules) + ' 人'
              : groups.length + ' 组 · ' + room.players.length + ' 人'}
        </strong>
      </div>
      {!room.players.length && <Empty>等待玩家输入房间号</Empty>}
      {room.players.some((p) => p.where) && (
        <Button variant="mint" className="small" onClick={() => setMapOpen(true)}>
          <MapPin />
          查看玩家报到地图
        </Button>
      )}
      {mapOpen && (
        <DirectorMap players={room.players} goal={room.control?.goal} onClose={() => setMapOpen(false)} />
      )}
      {room.players.map((player) => (
        <div key={player.id} className="cast-line">
          <Avatar person={player} />
          <span className="expand">
            <strong>{player.name}</strong>
            <small>
              {waiting
                ? '等待分配'
                : ready
                  ? '起点 · ' + site(player.origin)?.name
                  : '报到 · ' +
                    (site(player.where)?.name ?? '尚未分配') +
                    ' · 任务 ' +
                    player.completed +
                    ' 项'}
            </small>
          </span>
          {waiting ? (
            <IconButton label={'移出' + player.name} onClick={() => open('remove', player.id)}>
              <UserMinus />
            </IconButton>
          ) : ready ? (
            <span className={'pill ' + (player.ready ? 'green' : '')}>
              {player.ready ? '已就位' : '路上'}
            </span>
          ) : (
            <span className="cast-team">
              <span className="pill green">第 {groups.indexOf(player.team) + 1} 组</span>
              <small>¥{cash(player.balance!)}</small>
            </span>
          )}
        </div>
      ))}
    </section>
  )
}
export function Director() {
  const { room, elapsed, open } = useGame()
  const remaining = room.rules.duration * mm - elapsed
  if (room.demo)
    return (
      <Dialog title="试玩导演台" art="camera" wide>
        <div className="row between">
          <span className="pill green">{phases[room.status]}</span>
          <strong>剩余 {clock(remaining, true)}</strong>
        </div>
        <Note>在这里试发任务和线索，你可以直接在地图页收到。正式录制请创建真人局，导演和玩家分开登录。</Note>
        <RoomActions />
        <ProgramBoard />
        {!over(room.status) && (
          <button className="link centered" onClick={() => open('restart')}>
            <RotateCcw />
            重开试玩局
          </button>
        )}
      </Dialog>
    )
  return (
    <main className="wrap console">
      <div className="row between console-title">
        <h1>
          <Clapperboard /> 导演台 <span>上海站</span>
        </h1>
        <div className="row">
          <span className="pill green">
            <Radio />
            {phases[room.status]}
          </span>
          <strong>{clock(remaining, true)}</strong>
        </div>
      </div>
      <div className="console-columns">
        <div className="stack">
          <section className="card console-panel stack">
            <div className="row between">
              <h2>现场控制</h2>
              <small>
                {room.rules.duration} 分钟 · 每人 ¥{room.rules.budget}
              </small>
            </div>
            <RoomActions />
          </section>
          <Cast />
        </div>
        <section className="card console-panel stack">
          <div className="row between">
            <h2>任务与线索</h2>
            <small>已用时 {timeAt(elapsed)}</small>
          </div>
          <ProgramBoard />
        </section>
      </div>
    </main>
  )
}
