import { useAtlas } from './useAtlas'
import {
  ChevronDown,
  ChevronRight,
  Crosshair,
  Handshake,
  Map as PaperMap,
  MapPin,
  Maximize,
  Minimize,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Trophy,
} from 'lucide-react'
import { clock, districtNames, isClassic, mm, over, site, sites } from '../shared/domain'
import { usePlayer } from './session'
import { Art, Button, IconButton } from './ui'
import { ClassicMap, Marker } from './Map'
import { DistrictArt } from './PlacePicker'
import { MapDetails } from './MapDetails'
import { countByDistrict, maxZoom } from './geo'
import { indexLabels } from './atlasLabels'

export function CityMap() {
  const { destination, locate, personal } = usePlayer()
  if (destination.place === 'classic' && isClassic(personal.where))
    return <ClassicMap onCity={() => locate('city')} />
  return <AtlasMap />
}
function AtlasMap() {
  const { room, open, personal, currentTask, elapsed, locate, destination } = usePlayer()
  const here = personal.where!
  const done = over(room.status)
  const target = !done && currentTask?.submittedAt === undefined ? currentTask?.place : undefined
  const clue = done
    ? undefined
    : personal.clues.find(
        (c) => c.place && c.place !== here && c.place !== target && (!room.demo || c === personal.clues[0]),
      )?.place
  const remain = room.rules.duration * mm - elapsed
  const {
    viewport,
    canvas,
    f,
    cam,
    active,
    overview,
    central,
    big,
    setBig,
    zoom,
    pins,
    moved,
    error,
    reload,
    root,
  } = useAtlas(destination, locate, { here, target, clue }, (id) => open('place', id))
  const region = site(here)!.district
  const badge = (d: number) => d === (region >= 9 ? -1 : region)
  return (
    <section className={'city card atlas-map' + (big ? ' big' : '')} aria-label="上海寻踪地图">
      <div {...viewport}>
        <canvas
          ref={canvas}
          aria-label="上海全市游戏地图，方向键移动，加减键缩放，Home 恢复全图"
          tabIndex={0}
        />
        {overview && f.w > 0 && (
          <>
            <MapDetails />
            <div className="atlas-compass" aria-hidden="true">
              <b>北</b>
              <i />
            </div>
            {indexLabels(f).map(({ d, title, x, y }) => (
              <button
                className={'region-badge' + (badge(d) ? ' current' : '')}
                key={d}
                aria-label={'查看' + title + '地图'}
                style={{ left: x, top: y }}
                onClick={(e) => {
                  if (!moved.current || !e.detail) locate(d < 0 ? 'center' : d)
                }}
              >
                {badge(d) ? <Marker type="self" /> : <DistrictArt district={d < 0 ? 9 : d} />}
                <strong>
                  {title}
                  <ChevronRight />
                </strong>
              </button>
            ))}
          </>
        )}
        {!overview && (
          <svg className="atlas-leaders" aria-hidden="true">
            {pins.map(({ place, rect, dot }) => (
              <line key={place.id} x1={dot.x} y1={dot.y} x2={rect.x + rect.w / 2} y2={rect.y + rect.h / 2} />
            ))}
          </svg>
        )}
        {pins.map(({ place, type, rect, pinSize }) => (
          <button
            key={place.id}
            className={'map-spot ' + type + ' ' + place.kind}
            aria-label={
              place.name +
              {
                self: '，我的位置',
                task: '，任务地点',
                mystery: '，线索地点',
                focus: '，已定位',
                normal: '',
              }[type]
            }
            title={place.name}
            style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
            onClick={(e) => {
              if (!moved.current || !e.detail) open('place', place.id)
            }}
          >
            {type === 'self' || type === 'task' || type === 'mystery' ? (
              <span className="spot-marker" style={{ width: pinSize }}>
                <Marker type={type} />
              </span>
            ) : type === 'focus' ? (
              <MapPin />
            ) : null}
            <strong>{place.name}</strong>
          </button>
        ))}
      </div>
      <div className="map-top">
        <button className="station float" onClick={() => open('rooms')} title="房间与玩法">
          <MapPin fill="#ff674f" className="station-pin" />
          <strong>上海站</strong>
          <span className="station-tag">{room.demo ? '试玩局' : room.code}</span>
        </button>
        <button className="atlas-search float" aria-label="查找地点" onClick={() => open('browse')}>
          <Search />
          <strong>找地点</strong>
          <span>16 区 · {sites.length.toLocaleString('zh-CN')} 处</span>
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
      {!overview && (
        <button
          className="area-context float"
          onClick={() => open('browse', active >= 0 ? String(active) : undefined)}
        >
          {active >= 0 ? (
            <>
              <DistrictArt district={active} />
              {districtNames[active]} · {countByDistrict[active]} 处
            </>
          ) : central ? (
            '中心七区 · 选区'
          ) : (
            '切换区域'
          )}
          <ChevronDown />
        </button>
      )}
      {error ? (
        <button className="atlas-message float" onClick={reload}>
          地图未加载完整，点击重试
        </button>
      ) : (
        !root && (
          <div className="atlas-message float" role="status">
            正在展开上海地图…
          </div>
        )
      )}
      <div className="map-tools">
        <IconButton
          className="float"
          label={big ? '退出大地图' : '放大地图视图'}
          onClick={() => setBig(!big)}
        >
          {big ? <Minimize /> : <Maximize />}
        </IconButton>
        <IconButton className="float" label="定位到我的报到点" onClick={() => locate(here)}>
          <Crosshair />
        </IconButton>
        <div className="zoom-bar float">
          <IconButton label="放大一级" disabled={cam.z >= maxZoom} onClick={() => zoom(2)}>
            <Plus />
          </IconButton>
          <IconButton label="缩小一级" disabled={cam.z <= 1} onClick={() => zoom(0.5)}>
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
        {cam.z > 1 ? (
          <button className="atlas-toggle float" aria-label="恢复全图" onClick={() => locate('city')}>
            <RotateCcw />
            全市
          </button>
        ) : isClassic(here) ? (
          <button className="atlas-toggle float" onClick={() => locate('classic')}>
            <PaperMap />
            经典手绘
          </button>
        ) : (
          <button className="atlas-toggle float" onClick={() => open('guide')}>
            <PaperMap />
            地图说明
          </button>
        )}
      </div>
      <a
        className="osm-credit"
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
      >
        © OpenStreetMap 贡献者
      </a>
    </section>
  )
}
