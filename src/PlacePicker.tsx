import { useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronRight, MapPin, MapPinned, Search, X } from 'lucide-react'
import {
  categoryNames,
  classicSites,
  districtNames,
  districtOrder,
  featured,
  regionPlaces,
  searchPlaces,
  site,
  sites,
  isFieldSite,
  cleanTerm,
  type Site,
} from '../shared/domain'
import { useSession } from './session'
import { Button, Dialog, Empty, IconButton } from './ui'
import { DirectorMap } from './DirectorMap'

export function DistrictArt({ district }: { district: number }) {
  return (
    <span
      className="district-art"
      aria-hidden="true"
      style={{
        backgroundPosition: ((district % 4) * 100) / 3 + '% ' + (Math.floor(district / 4) * 100) / 3 + '%',
      }}
    />
  )
}
const popular = [
  '人民广场',
  '外滩',
  '朱家角古镇',
  '滴水湖',
  '武康大楼',
  '豫园',
  '长兴岛郊野公园',
  '七宝古镇',
  '大宁公园',
  '广富林文化遗址',
  '静安寺',
  '金山城市沙滩',
]
const hotSpots = popular.map((name) => featured.find((s) => s.name === name)!)
const sets = [
  { label: '全市推荐', members: featured },
  { label: '中心七区', members: featured.filter((s) => s.district >= 9) },
  { label: '经典八站', members: classicSites },
]
type Props = {
  title: string
  region?: number
  value?: Site
  clearText?: string
  onClose: () => void
  onSelect?: (id: Site) => void
  onLocate?: (destination: number | string) => void
  pool?: Site[]
  onSave?: (ids: Site[]) => void
}
export function PlacePicker({
  title,
  region = -1,
  value,
  clearText,
  onClose,
  onSelect,
  onLocate,
  pool,
  onSave,
}: Props) {
  const [district, setDistrict] = useState(region)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [onlySelected, setOnlySelected] = useState(false)
  const [limit, setLimit] = useState(24)
  const [draft, setDraft] = useState(() => new Set(pool))
  const { state, notify } = useSession()
  const [marking, setMarking] = useState(false)
  const [newSites, setNewSites] = useState<Site[]>([])
  const room = state?.room
  const issuedSites = useMemo(() => {
    const mine = room?.personal,
      board = room?.control
    const known = [
      value,
      ...(pool ?? []),
      ...newSites,
      mine?.origin,
      mine?.where,
      ...(mine?.tasks ?? []).map((t) => t.place),
      ...(mine?.clues ?? []).map((c) => c.place),
    ]
    if (board && !onLocate)
      known.push(
        board.goal,
        ...room!.rules.pool,
        ...board.queue.map((q) => q.place),
        ...room!.players.map((p) => p.where),
      )
    return [...new Set(known.filter(isFieldSite))].map((id) => site(id)!)
  }, [pool, value, room, onLocate, newSites])
  const panel = useRef<HTMLDivElement>(null)
  const setFilters = (group: number, selected = false) => {
    setDistrict(group)
    setOnlySelected(selected)
    setQuery('')
    setCategory('all')
    setLimit(24)
    panel.current?.closest('.dialog-body')?.scrollTo({ top: 0 })
  }
  const toggle = (id: string) => {
    if (!onSave) {
      onSelect?.(id)
      return
    }
    if (isFieldSite(id) && !draft.has(id)) {
      const manual = [...draft].filter(isFieldSite)
      if (manual.length >= 32) {
        notify('起点范围最多加入 32 个现场标记', true)
        return
      }
      if (manual.some((q) => q.split('.').slice(0, 3).join('.') === id.split('.').slice(0, 3).join('.'))) {
        notify('同一位置已设有现场标记，请先移除原标记', true)
        return
      }
    }
    setDraft((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  const chooseRegion = (n: number) => {
    const points = regionPlaces[n].filter((p) => p.featured)
    const remove = points.every((p) => draft.has(p.id))
    setDraft((prev) => {
      const next = new Set(prev)
      for (const p of points) {
        if (remove) next.delete(p.id)
        else next.add(p.id)
      }
      return next
    })
  }
  const filters = !!query.trim() || category !== 'all' || onlySelected
  const matches = useMemo(() => {
    const manual = issuedSites.filter(
      (p) =>
        (district < 0 || district === p.district) &&
        (category === 'all' || category === 'field') &&
        cleanTerm(districtNames[p.district] + p.name).includes(cleanTerm(query)),
    )
    const results = [...manual, ...searchPlaces(query, district, category)]
    return onlySelected ? results.filter((p) => draft.has(p.id)) : results
  }, [query, district, category, draft, onlySelected, issuedSites])
  const showAll = district < 0 && !filters
  const shown = showAll ? [...issuedSites.slice(0, 6), ...hotSpots] : matches.slice(0, limit)
  const regionCount = new Set([...draft].map((k) => site(k)?.district)).size
  return (
    <Dialog
      title={title}
      art="map"
      wide
      className="picker"
      onDismiss={onClose}
      back={district >= 0 || onlySelected ? () => setFilters(-1) : undefined}
      footer={
        onSave ? (
          <div className="pool-footer">
            <button type="button" className="link" onClick={() => setFilters(-1, true)}>
              已选 {draft.size} 处 · {regionCount} 区
            </button>
            <Button disabled={draft.size < 2} onClick={() => onSave([...draft])}>
              {draft.size < 2 ? '至少选两处' : '确定范围'}
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="picker-sticky" ref={panel}>
        <div className="query-row">
          <div className="place-query">
            <Search />
            <input
              type="search"
              aria-label="搜索地点"
              placeholder={district >= 0 ? '在' + districtNames[district] + '内搜索' : '搜地名、行政区或拼音'}
              autoComplete="off"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setLimit(24)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault()
              }}
            />
            {query && (
              <IconButton
                label="清空搜索"
                onClick={() => {
                  setQuery('')
                  setLimit(24)
                }}
              >
                <X />
              </IconButton>
            )}
          </div>
          <select
            aria-label="地点类型"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value)
              setLimit(24)
            }}
          >
            <option value="all">全部类型</option>
            <option value="featured">推荐地标</option>
            {!!issuedSites.length && <option value="field">现场标记</option>}
            {Object.entries(categoryNames).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </div>
        {district >= 0 && (
          <div className="row between wrap-row">
            <button type="button" className="link" onClick={() => setFilters(-1)}>
              {districtNames[district]} · 切换区
              <ChevronDown />
            </button>
            {onLocate && (
              <button type="button" className="link" onClick={() => onLocate(district)}>
                <MapPinned />
                查看本区地图
              </button>
            )}
            {onSave && (
              <button type="button" className="link" onClick={() => chooseRegion(district)}>
                {regionPlaces[district].filter((p) => p.featured).every((p) => draft.has(p.id))
                  ? '移除本区推荐点'
                  : '选入本区 12 个推荐点'}
              </button>
            )}
          </div>
        )}
        {onlySelected && (
          <div className="row between">
            <strong>已选地点</strong>
            <button type="button" className="link" onClick={() => setFilters(-1)}>
              回到全部地点
            </button>
          </div>
        )}
      </div>
      {!onLocate && (
        <button
          type="button"
          className="new-field"
          aria-label="设置现场标记"
          onClick={() => setMarking(true)}
        >
          <MapPinned />
          设置现场标记<small>在地图上自选位置</small>
          <ChevronRight />
        </button>
      )}
      {marking && (
        <DirectorMap
          start={value || (district >= 0 ? district : undefined)}
          addToPool={!!onSave}
          onClose={() => setMarking(false)}
          onPick={(id) => {
            setMarking(false)
            if (!onSave) {
              onSelect?.(id)
              return
            }
            setNewSites((prev) => [id, ...prev])
            if (!draft.has(id)) toggle(id)
            setFilters(-1)
            setCategory('field')
          }}
        />
      )}
      {showAll && (
        <>
          {clearText && (
            <button className="link" type="button" onClick={() => onSelect?.('')}>
              {!value && <Check />}
              {clearText}
            </button>
          )}
          {!!onSave && (
            <div className="pool-presets">
              {sets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  aria-pressed={p.members.length === draft.size && p.members.every((m) => draft.has(m.id))}
                  onClick={() => setDraft(new Set(p.members.map((m) => m.id)))}
                >
                  {p.label}
                </button>
              ))}
              <button type="button" onClick={() => setDraft(new Set())}>
                清空
              </button>
            </div>
          )}
          <div className="row between">
            <strong>全上海 · 16 区</strong>
            <button className="link" type="button" onClick={() => setCategory('featured')}>
              {featured.length} 处推荐地标
              <ChevronRight />
            </button>
          </div>
          <div className="districts">
            {districtOrder.map((i) => {
              const count =
                regionPlaces[i].filter((p) => draft.has(p.id)).length +
                issuedSites.filter((p) => p.district === i && draft.has(p.id)).length
              return (
                <button key={i} type="button" onClick={() => setFilters(i)} aria-label={districtNames[i]}>
                  <DistrictArt district={i} />
                  <span>
                    {districtNames[i]}
                    <small>{onSave && count ? '已选 ' + count : regionPlaces[i].length + ' 处'}</small>
                  </span>
                </button>
              )
            })}
          </div>
        </>
      )}
      <div className="row between">
        <strong>
          {showAll
            ? issuedSites.length
              ? '现场标记与热门地点'
              : '热门地点'
            : '找到 ' + matches.length + ' 个地点'}
        </strong>
        <small>
          {showAll
            ? '全市共 ' + sites.length.toLocaleString('zh-CN') + ' 处'
            : district >= 0
              ? districtNames[district]
              : '全市'}
        </small>
      </div>
      <div className="place-list">
        {shown.map((p) => (
          <div
            key={p.id}
            className="place-option"
            data-chosen={(onSave ? draft.has(p.id) : p.id === value) || undefined}
          >
            <button
              className="row"
              type="button"
              aria-label={p.name + ' · ' + districtNames[p.district]}
              onClick={() => toggle(p.id)}
            >
              <MapPin />
              <span>
                <strong>{p.name}</strong>
                <small>
                  {districtNames[p.district]} · {isFieldSite(p.id) ? '现场标记' : categoryNames[p.kind]}
                  {p.featured ? ' · 推荐' : ''}
                </small>
              </span>
              {(onSave ? draft.has(p.id) : p.id === value) ? (
                <Check />
              ) : onSave ? (
                <span className="empty-tick" />
              ) : (
                <ChevronRight />
              )}
            </button>
            {onLocate && (
              <IconButton label={'在地图上查看' + p.name} onClick={() => onLocate(p.id)}>
                <MapPinned />
              </IconButton>
            )}
          </div>
        ))}
        {!shown.length && <Empty>没有找到地点，请换个关键词或调整筛选范围。</Empty>}
      </div>
      {!showAll && matches.length > limit && (
        <Button variant="cream" onClick={() => setLimit((n) => n + 36)}>
          显示更多 · 还有 {matches.length - limit} 处
        </Button>
      )}
    </Dialog>
  )
}
export function BrowsePlaces({ region }: { region?: string }) {
  const { open, close, locate } = useSession()
  return (
    <PlacePicker
      title="查找地点"
      region={region === undefined ? -1 : Number(region)}
      onSelect={(id) => open('place', id)}
      onLocate={locate}
      onClose={close}
    />
  )
}

export function LocationField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string
  value: string
  onChange: (id: string) => void
  placeholder: string
}) {
  const [picking, setPicking] = useState(false)
  const p = site(value)
  return (
    <div className="place-field">
      <strong className="field-name">{label}</strong>
      <button type="button" className="place-control" aria-label={label} onClick={() => setPicking(true)}>
        <span>{p ? districtNames[p.district] + ' · ' + p.name : placeholder}</span>
        <Search />
      </button>
      {picking && (
        <PlacePicker
          title={label}
          value={value}
          clearText={placeholder}
          onSelect={(id) => {
            onChange(id)
            setPicking(false)
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  )
}
export function StartPicker({ pool, onChange }: { pool: Site[]; onChange: (pool: Site[]) => void }) {
  const [picking, setPicking] = useState(false)
  const included = new Set(pool)
  const preset = sets.find(
    (s) => s.members.length === pool.length && s.members.every((m) => included.has(m.id)),
  )
  const count = new Set(pool.map((p) => site(p)!.district)).size
  return (
    <div className="stack slim">
      <strong className="field-name">随机起点范围</strong>
      <button
        type="button"
        className="list-item starting"
        aria-label="选择随机起点范围"
        onClick={() => setPicking(true)}
      >
        <DistrictArt district={site(pool[0])?.district ?? 3} />
        <span className="expand">
          <strong>
            {preset?.label ?? '自选范围'} · {pool.length} 处
          </strong>
          <small>
            {count} 个区，优先分散到不同区，最多 {Math.min(pool.length, 8)} 人
          </small>
        </span>
        <ChevronRight />
      </button>
      {picking && (
        <PlacePicker
          title="选择随机起点"
          pool={pool}
          onSave={(ids) => {
            onChange(ids)
            setPicking(false)
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  )
}
