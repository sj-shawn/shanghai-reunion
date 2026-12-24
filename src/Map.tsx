import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import {
  Crosshair,
  Handshake,
  MapPin,
  Maximize,
  Minimize,
  Minus,
  Plus,
  RotateCcw,
  Route,
  Trophy,
} from 'lucide-react'
import { clock, mm, over, site, classicSites, isClassic, type Site } from '../shared/domain'
import { Art, Avatar, Button, IconButton } from './ui'
import { usePlayer } from './session'

const clamp = (value: number, from: number, to: number) => Math.min(to, Math.max(value, from))
type Camera = { k: number; x: number; y: number }
const start: Camera = { k: 1, x: 0, y: 0 }
// Keep the route and its endpoints aligned when the map is narrow.
const compactPoints: Record<Site, { x: number; y: number }> = {
  bridge: { x: 41, y: 22 },
  people: { x: 23, y: 44 },
  bund: { x: 61, y: 43 },
  pudong: { x: 84, y: 43 },
  wukang: { x: 15.5, y: 72 },
  yu: { x: 43, y: 71 },
  river: { x: 70, y: 69 },
  lane: { x: 53, y: 91 },
}
const point = (id: Site, compact: boolean) => {
  if (compact) return compactPoints[id]
  const p = site(id)!
  switch (id) {
    case 'people':
      return { x: 28, y: 41 }
    case 'bridge':
      return { x: 43, y: 19 }
    case 'river':
      return { x: 70, y: 62 }
    case 'pudong':
      return { x: 84, y: 46 }
    case 'bund':
      return { x: 60, y: 39 }
    case 'yu':
      return { x: 51, y: 77 }
    case 'lane':
      return { x: 38, y: 87 }
    default:
      return p
  }
}
function markers(id: Site, current: Site, target?: Site, clue?: Site) {
  if (current === id) return 'self'
  if (target === id) return 'task'
  if (clue === id) return 'mystery'
  return 'plain'
}
function camera(k: number, x: number, y: number) {
  return { k, x: clamp(x, 1 - k, 0), y: clamp(y, 1 - k, 0) }
}

function Trail({ from, to, compact }: { from: Site; to: Site; compact: boolean }) {
  if (from === to) return null
  const a = point(from, compact),
    b = point(to, compact)
  const x = a.x * 10,
    y = a.y * 8,
    u = b.x * 10,
    v = b.y * 8
  const dx = u - x,
    dy = v - y
  const bend = Math.min(110, Math.hypot(dx, dy) * 0.35)
  const angle = Math.atan2(dy, dx)
  const cx = bend * Math.sin(angle),
    cy = bend * Math.cos(angle)
  const d = [
    'M',
    x,
    y,
    'C',
    x + dx * 0.5 + cx,
    y + dy * 0.5 - cy,
    u - dx * 0.5 - cx,
    v - dy * 0.5 + cy,
    u,
    v,
  ].join(' ')
  return (
    <svg className="trail" viewBox="0 0 1000 800" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} stroke="#fffae9" strokeWidth="10" />
      <path d={d} stroke="#e75332" strokeWidth="6" strokeDasharray="9 13" />
    </svg>
  )
}
export function Marker({ type }: { type: 'self' | 'task' | 'mystery' }) {
  const { me } = usePlayer()
  return (
    <span className={'marker marker-' + type} aria-hidden="true">
      <svg className="pin-shape" viewBox="0 0 80 93">
        <path
          fill="currentColor"
          d="M40 3C20 3 4 19 4 39C4 57 13 66 26 73L36 87Q40 92 44 87L54 73C67 67 76 56 76 39C76 19 60 3 40 3Z"
        />
        <path
          d="M14 36Q16 20 31 14"
          stroke="white"
          strokeWidth="5"
          opacity=".75"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
      {type === 'self' ? <Avatar person={me} /> : <b>{type === 'task' ? '!' : '?'}</b>}
    </span>
  )
}
export function ClassicMap({ onCity }: { onCity: () => void }) {
  const { room, open, personal, currentTask, elapsed, notify } = usePlayer()
  const [cam, setCam] = useState(start)
  const [big, setBig] = useState(false)
  const [dragging, setDragging] = useState(false)
  const map = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)
  useLayoutEffect(() => {
    const el = map.current!
    const fit = () => setCompact(el.clientWidth < 570)
    const observer = new ResizeObserver(fit)
    fit()
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const drag = useRef<{ id: number; x: number; y: number; start: Camera } | null>(null)
  const moved = useRef(false)
  const here = personal.where!
  const target =
    currentTask?.submittedAt === undefined && isClassic(currentTask?.place) ? currentTask?.place : undefined
  const clue = personal.clues.find(
    (c) => c.place && c.place !== here && c.place !== target && (!room.demo || c === personal.clues[0]),
  )?.place
  const remain = room.rules.duration * mm - elapsed
  const done = over(room.status)
  const reset = () => setCam(start)
  function zoom(change: number, fx = 0.5, fy = 0.5) {
    setCam((c) => {
      const k = clamp(c.k + change, 1, 3)
      return camera(k, fx - ((fx - c.x) * k) / c.k, fy - ((fy - c.y) * k) / c.k)
    })
  }
  function center() {
    const pos = point(here, compact)
    const k = 1.65
    setCam(camera(k, 0.5 - (k * pos.x) / 100, 0.54 - (k * pos.y) / 100))
    notify('当前报到点 · ' + site(here)?.name)
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    moved.current = false
    if (cam.k === 1 || !e.isPrimary) return
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: cam }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (Math.hypot(dx, dy) < 4 && !moved.current) return
    if (!moved.current) {
      moved.current = true
      setDragging(true)
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    setCam(
      camera(
        d.start.k,
        d.start.x + dx / e.currentTarget.clientWidth,
        d.start.y + dy / e.currentTarget.clientHeight,
      ),
    )
  }
  function release() {
    drag.current = null
    setDragging(false)
  }
  useEffect(() => {
    if (!big) return
    const exit = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setBig(false)
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [big])
  useEffect(() => {
    const el = map.current
    if (!el) return
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || window.innerWidth < 960) return
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      zoom(
        e.deltaY < 0 ? 0.2 : -0.2,
        (e.clientX - rect.left) / rect.width,
        (e.clientY - rect.top) / rect.height,
      )
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  return (
    <section
      className={'city card' + (big ? ' big' : '') + (compact ? ' compact-map' : '')}
      aria-label="上海寻踪地图"
    >
      <div
        className={'viewport' + (cam.k > 1 ? ' zoomed' : '') + (dragging ? ' dragging' : '')}
        ref={map}
        onPointerDown={down}
        onPointerMove={move}
        onPointerLeave={() => {
          if (!moved.current) release()
        }}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <div
          className="world"
          style={{
            left: cam.x * 100 + '%',
            top: cam.y * 100 + '%',
            width: cam.k * 100 + '%',
            height: cam.k * 100 + '%',
          }}
        >
          <img
            className="atlas"
            src="/art/shanghai.webp"
            draggable={false}
            alt="手绘上海地标示意图，供游戏使用"
          />
          {target && !done && <Trail from={here} to={target} compact={compact} />}
          {classicSites.map((s) => {
            const type = markers(s.id, here, done ? undefined : target, done ? undefined : clue)
            const { x, y } = point(s.id, compact)
            const secondary = s.id === 'lane' || s.id === 'river'
            return (
              <button
                key={s.id}
                className={'location loc-' + s.id + ' ' + type + (secondary ? ' minor' : '')}
                aria-label={
                  s.name + { plain: '', self: '，我的位置', task: '，任务地点', mystery: '，线索地点' }[type]
                }
                title={s.name}
                onClick={(e) => {
                  if (!moved.current || !e.detail) open('place', s.id)
                }}
                style={{ left: x + '%', top: y + '%' }}
              >
                {type !== 'plain' && <Marker type={type} />}
                <span className="location-text">{s.name}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="map-top">
        <button className="station float" onClick={onCity} title="返回全市地图" aria-label="返回全市地图">
          <MapPin fill="#ff674f" className="station-pin" />
          <strong>全市地图</strong>
        </button>
        <div
          role="timer"
          aria-label={'剩余时间 ' + clock(remain, true)}
          className={'timer float' + (remain < mm * 5 ? ' low' : '')}
        >
          <Art name="timer" />
          <span>{room.status === 'paused' ? '已暂停' : '剩余时间'}</span>
          <strong>{clock(remain, true)}</strong>
        </div>
      </div>
      <div className="map-tools">
        <IconButton
          className="float"
          label={big ? '退出大地图' : '放大地图视图'}
          onClick={() => setBig(!big)}
        >
          {big ? <Minimize /> : <Maximize />}
        </IconButton>
        <IconButton className="float" label="定位到我的报到点" onClick={center}>
          <Crosshair />
        </IconButton>
        <div className="zoom-bar float">
          <IconButton label="放大一级" disabled={cam.k >= 3} onClick={() => zoom(0.35)}>
            <Plus />
          </IconButton>
          <IconButton label="缩小一级" disabled={cam.k <= 1} onClick={() => zoom(-0.35)}>
            <Minus />
          </IconButton>
        </div>
      </div>
      <div className="map-bottom">
        {done ? (
          <Button onClick={() => open('summary')}>
            <Trophy />
            查看结算
          </Button>
        ) : (
          <Button variant="mint" className="meet-button" onClick={() => open('meet')}>
            <Handshake />
            确认汇合
          </Button>
        )}
        {cam.k > 1 ? (
          <IconButton label="恢复全图" className="float" onClick={reset}>
            <RotateCcw />
          </IconButton>
        ) : (
          <button className="legend-link" onClick={() => open('guide')}>
            <Route />
            地图说明
          </button>
        )}
      </div>
    </section>
  )
}
