import { useLayoutEffect, useState } from 'react'
import { Check, Flag, MapPin, Minus, Plus, RotateCcw, Search, X } from 'lucide-react'
import {
  districtNames,
  districtOrder,
  fieldId,
  searchPlaces,
  site,
  type PlayerInfo,
  type Site,
} from '../shared/domain'
import { inside, maxZoom, spotPixel, intersects, type Frame } from './geo'
import { useAtlas } from './useAtlas'
import { Avatar, Button, Dialog, IconButton } from './ui'

type Props = {
  start?: string | number
  onClose: () => void
  onPick?: (id: Site) => void
  players?: PlayerInfo[]
  goal?: Site
  addToPool?: boolean
}
function groupsFor(f: Frame, players: PlayerInfo[], goal?: string) {
  const groups: { x: number; y: number; members: PlayerInfo[]; goal?: string }[] = []
  for (const p of players) {
    const place = site(p.where)
    if (!place || !inside(f, place)) continue
    const { x, y } = spotPixel(f, place)
    const group = groups.find((g) => Math.hypot(g.x - x, g.y - y) < 44)
    if (!group) groups.push({ x, y, members: [p] })
    else group.members.push(p)
  }
  const point = site(goal)
  if (point && inside(f, point)) {
    const { x, y } = spotPixel(f, point)
    const group = groups.find((g) => Math.hypot(g.x - x, g.y - y) < 41)
    if (!group) groups.push({ x, y, goal, members: [] })
    else group.goal = goal
  }
  return groups
}
export function DirectorMap({ start, onClose, onPick, players = [], goal, addToPool }: Props) {
  const [destination, setDestination] = useState({ place: start ?? (onPick ? 'people' : 'city') })
  const [name, setName] = useState('')
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<string>()
  function locate(place: string | number) {
    setDestination({ place })
    setQuery('')
    setChosen(undefined)
  }
  const { viewport, canvas, f, cam, pins, overview, zoom, moved, error, reload, root, centerDistrict } =
    useAtlas(destination, locate, { here: '' })
  const id = fieldId(centerDistrict, cam.x, cam.y, name)
  const valid = !!root && centerDistrict >= 0 && cam.z >= 10 && !!site(id)
  const found = query.trim() ? searchPlaces(query).slice(0, 6) : []
  const current = players.find((p) => p.id === chosen)
  // A selected runner can report a different position while this sheet stays open.
  useLayoutEffect(() => {
    const place = current?.where
    if (place) setDestination((d) => (d.place === place ? d : { place }))
  }, [current?.where])
  const status = !root
    ? '正在展开地图…'
    : cam.z < 10
      ? '点击地图放大，或搜索附近的地标'
      : centerDistrict === -1
        ? '请将红色图钉移至上海范围内'
        : districtNames[centerDistrict] + ' · 图钉尖端即标记位置'
  const locateReport = (who?: PlayerInfo) => {
    const place = who?.where ?? goal
    if (place) {
      locate(place)
      setChosen(who?.id ?? 'goal')
    }
  }
  const title = onPick ? '设置现场标记' : '玩家报到地图'
  const reports = groupsFor(f, players, goal)
  const labels = pins.filter(
    ({ rect }) => !reports.some(({ x, y }) => intersects(rect, { x: x - 25, y: y - 25, w: 50, h: 50 }, 3)),
  )
  return (
    <Dialog
      title={title}
      wide
      className="director-map"
      onDismiss={onClose}
      back={onPick ? onClose : undefined}
      footer={
        onPick ? (
          <div className="field-actions">
            <input
              type="text"
              aria-label="现场标记名称"
              placeholder="标记名称，例如「公园东门」"
              maxLength={20}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (valid && !e.nativeEvent.isComposing) onPick(id)
                }
              }}
            />
            <Button disabled={!valid} onClick={() => onPick(id)}>
              <Check />
              {addToPool ? '加入起点' : '使用标记'}
            </Button>
          </div>
        ) : undefined
      }
    >
      {onPick && (
        <div className="query-row">
          <div className="place-query">
            <Search />
            <input
              type="search"
              placeholder="搜索附近地标以定位"
              aria-label="搜索参照地点"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (found.length && !e.nativeEvent.isComposing) locate(found[0].id)
                }
                if (e.key === 'Escape' && query) {
                  e.preventDefault()
                  e.stopPropagation()
                  setQuery('')
                }
              }}
            />
            {!!query && (
              <IconButton label="清空参照地点" onClick={() => setQuery('')}>
                <X />
              </IconButton>
            )}
          </div>
          <select
            aria-label="标记所在区域"
            value={typeof destination.place === 'number' ? destination.place : ''}
            onChange={(e) => locate(e.target.value === '' ? 'city' : Number(e.target.value))}
          >
            <option value="">全上海</option>
            {districtOrder.map((i) => (
              <option value={i} key={i}>
                {districtNames[i]}
              </option>
            ))}
          </select>
          {query.trim() && (
            <div className="map-references">
              {found.length ? (
                found.map((p) => (
                  <button type="button" key={p.id} onClick={() => locate(p.id)}>
                    <MapPin />
                    {p.name}
                    <small>{districtNames[p.district]}</small>
                  </button>
                ))
              ) : (
                <small>没有找到参照点。可以选择区域，再拖动地图。</small>
              )}
            </div>
          )}
        </div>
      )}
      <div className="field-canvas atlas-map">
        <div {...viewport}>
          <canvas ref={canvas} tabIndex={0} aria-label="导演地图，拖动平移，点击居中，加减键缩放" />
          {overview
            ? null
            : labels.map(({ rect, place }) => (
                <span
                  aria-hidden="true"
                  key={place.id}
                  className={'map-spot normal ' + place.kind}
                  style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
                >
                  <strong>{place.name}</strong>
                </span>
              ))}
          {onPick ? (
            <span className="field-crosshair" aria-hidden="true">
              <MapPin fill="#ff754a" />
            </span>
          ) : (
            reports.map(({ members, goal: goalId, x, y }) => {
              const p = members.find((m) => m.id === chosen) ?? members[0]
              return (
                <button
                  type="button"
                  className={
                    'report-pin' +
                    ((p?.id === chosen && chosen) || (goalId && chosen === 'goal') ? ' chosen' : '')
                  }
                  style={{ left: x, top: y }}
                  key={p?.id ?? 'goal'}
                  aria-label={
                    '定位报到点 ' + members.map((m) => m.name).join('、') + (goalId ? ' 汇合点' : '')
                  }
                  onClick={(e) => {
                    if (!moved.current || !e.detail) locateReport(p)
                  }}
                >
                  {p ? <Avatar person={p} /> : <Flag />}
                  {members.length > 1 && <strong>{members.length}</strong>}
                  {p && goalId && <Flag className="report-goal" />}
                </button>
              )
            })
          )}
        </div>
        {error && (
          <button className="atlas-message float" type="button" onClick={reload}>
            加载失败，点此重试
          </button>
        )}
        <div className="map-tools">
          <IconButton className="float" label="导演全市图" onClick={() => locate('city')}>
            <RotateCcw />
          </IconButton>
          <div className="zoom-bar float">
            <IconButton label="导演地图放大" disabled={cam.z >= maxZoom} onClick={() => zoom(2)}>
              <Plus />
            </IconButton>
            <IconButton label="导演地图缩小" disabled={cam.z <= 1} onClick={() => zoom(0.5)}>
              <Minus />
            </IconButton>
          </div>
        </div>
        <a
          className="osm-credit"
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap 贡献者
        </a>
      </div>
      {onPick ? (
        <div className="field-caption">
          <strong aria-live="polite">{status}</strong>
          <small>拖动、点击或按方向键微调。拍摄前请现场核实。</small>
        </div>
      ) : (
        <>
          <div className="field-caption">
            <strong>
              {chosen
                ? chosen === 'goal'
                  ? '共同汇合点 · ' + site(goal)?.name
                  : current?.name + ' · ' + site(current?.where)?.name
                : '全员报到情况'}
            </strong>
            <small>显示起点或最近一次手动报到。数字表示附近人数。</small>
          </div>
          <div className="report-list">
            {goal && (
              <button type="button" onClick={() => locateReport()} aria-pressed={chosen === 'goal'}>
                <Flag />
                <span>
                  共同汇合点<small>{site(goal)?.name}</small>
                </span>
              </button>
            )}
            {players.map((p) => (
              <button
                type="button"
                key={p.id}
                onClick={() => locateReport(p)}
                disabled={!p.where}
                aria-pressed={p.id === chosen}
                aria-label={'定位玩家' + p.name}
              >
                <Avatar person={p} />
                <span>
                  {p.name}
                  <small>{site(p.where)?.name ?? '等待分配'}</small>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </Dialog>
  )
}
