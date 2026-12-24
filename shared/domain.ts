/** Only values a browser may see. Invitations, badges and game time are separate from identity. */
import catalog from './atlas.json' with { type: 'json' }
export const classicSites = [
  {
    id: 'people',
    name: '人民广场',
    x: 23,
    y: 35,
    note: '从圆形博物馆走到喷泉旁，看看树荫下有没有熟悉的身影。',
    hint: '圆形博物馆前的喷泉边',
  },
  {
    id: 'bund',
    name: '外滩',
    x: 53,
    y: 39,
    note: '沿着江边的老建筑寻找钟楼，留意来往的渡船。',
    hint: '江边成排的老建筑和大钟楼附近',
  },
  {
    id: 'pudong',
    name: '陆家嘴',
    x: 81,
    y: 46,
    note: '东方明珠的两颗大球就在眼前，抬头能看见好几座摩天大楼。',
    hint: '两颗粉红色大球串成的高塔下',
  },
  {
    id: 'yu',
    name: '豫园',
    x: 53,
    y: 76,
    note: '绕过池塘和九曲桥，沿着小吃的香味找一找。',
    hint: '九曲桥旁的湖心亭一带',
  },
  {
    id: 'wukang',
    name: '武康大楼',
    x: 15.5,
    y: 74,
    note: '红砖大楼像一艘停在梧桐树下的巨轮。',
    hint: '梧桐树下那栋像船头的红砖楼旁',
  },
  {
    id: 'bridge',
    name: '外白渡桥',
    x: 42.5,
    y: 12,
    note: '在苏州河口的钢桁架桥边，看看两岸的景色。',
    hint: '苏州河口的钢桁架桥边',
  },
  {
    id: 'lane',
    name: '新天地',
    x: 30,
    y: 89,
    note: '在石库门的红砖弄堂里，找一找旧式的门楣。',
    hint: '石库门改造的步行街区里',
  },
  {
    id: 'river',
    name: '滨江大道',
    x: 75,
    y: 54,
    note: '站在浦东沿江的步道上，可以望见对岸的外滩。',
    hint: '浦东江边能望见外滩的步道上',
  },
] as const
export const districtNames = [
  '崇明区',
  '嘉定区',
  '宝山区',
  '浦东新区',
  '青浦区',
  '松江区',
  '闵行区',
  '奉贤区',
  '金山区',
  '黄浦区',
  '徐汇区',
  '静安区',
  '长宁区',
  '普陀区',
  '虹口区',
  '杨浦区',
] as const
export const districtOrder = [9, 10, 11, 12, 13, 14, 15, 3, 6, 2, 1, 5, 4, 7, 8, 0]
export const categoryNames = {
  sight: '城市地标',
  park: '公园风景',
  culture: '文化场馆',
  town: '街区古镇',
  market: '商圈',
  sport: '运动场馆',
  metro: '轨交站点',
  transit: '交通枢纽',
}
export type Category = keyof typeof categoryNames
export type Site = string
export type PlaceInfo = {
  id: Site
  name: string
  district: number
  kind: Category
  east: number
  south: number
  featured: boolean
  hint: string
  note: string
  x: number
  y: number
}
type CatalogRow = [Site, string, number, Category, number, number, number, string, string, string]
const original = new Map<string, (typeof classicSites)[number]>(classicSites.map((s) => [s.id, s]))
const searchable = new Map<Site, string>()
const otherNames: Record<string, string> = {
  外滩: 'bund 上海外滩',
  人民广场: 'people square 人广',
  上海火车站: '上海站',
  M50创意园: '莫干山路50号',
  上海邮政总局大楼: '上海邮政博物馆',
  徐家汇: '徐家汇商圈',
  滴水湖: '临港 滴水湖庆典广场',
  东方明珠: '东方明珠广播电视塔 东方明珠塔',
  大宁公园: '大宁灵石公园',
  佘山: '佘山国家森林公园 西佘山',
  上海之鱼: '金海湖',
  朱家角古镇: '朱家角旅游区',
  上海天文馆: '临港天文馆',
  上海国际旅游度假区: '迪士尼度假区',
  长兴岛郊野公园: '长兴岛',
}
export const cleanTerm = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[\s·\-—（()）]/g, '')
export const sites: PlaceInfo[] = (catalog as CatalogRow[]).map(
  ([id, name, district, kind, east, south, rank, clue, , roman]) => {
    const old = original.get(id)
    const d = districtNames[district]
    const hint =
      clue ||
      d +
        '的一处' +
        categoryNames[kind] +
        '附近，名字以「' +
        name.slice(0, name.length > 4 ? 2 : 1) +
        '」开头'
    const note =
      old?.note ??
      (clue
        ? '找找看，伙伴会不会就在' + clue + '？'
        : '这里是' + d + '的' + name + '。请按导演指定的现场标记报到。')
    searchable.set(
      id,
      cleanTerm(
        name +
          '|' +
          d +
          '|' +
          d.replace(/(新区|区)$/, '') +
          name +
          '|' +
          (otherNames[name] ?? '') +
          '|' +
          roman.replace(' ', '|'),
      ),
    )
    return {
      id,
      name,
      district,
      kind,
      east,
      south,
      featured: rank === 1,
      hint,
      note,
      x: old?.x ?? 50,
      y: old?.y ?? 50,
    }
  },
)
const byId = new Map(sites.map((s) => [s.id, s]))
// A director-created point is self-contained. Only the room that issued it may use it.
export const isFieldSite = (id?: Site | null) => typeof id === 'string' && id.startsWith('@')
export function fieldId(district: number, east: number, south: number, name: string) {
  return '@' + district + '.' + Math.round(east) + '.' + Math.round(south) + '.' + name.trim()
}
function fieldSite(id: Site): PlaceInfo | undefined {
  if (!isFieldSite(id) || id.length > 72) return
  const parts = /^@(\d{1,2})\.(\d{1,6})\.(\d{1,6})\.(.+)$/u.exec(id)
  if (!parts) return
  const district = Number(parts[1]),
    east = Number(parts[2]),
    south = Number(parts[3]),
    name = parts[4]
  const region = districtNames[district]
  if (
    !region ||
    east > 156000 ||
    south > 145000 ||
    /[\p{Cc}\p{Cf}]/u.test(name) ||
    [...name].length > 20 ||
    fieldId(district, east, south, name) !== id
  )
    return
  const hint =
    region + '内，名字以「' + [...name].slice(0, name.length > 4 ? 2 : 1).join('') + '」开头的现场标记附近'
  const note = '这是导演在' + region + '标记的「' + name + '」。到达现场后，请核对节目组的标志再报到。'
  return { id, name, district, east, south, kind: 'sight', featured: false, hint, note, x: 50, y: 50 }
}
export const site = (id?: Site | null) => (id ? (byId.get(id) ?? fieldSite(id)) : undefined)
export const isClassic = (id?: Site) => !!id && original.has(id)
export const featured = sites.filter((s) => s.featured)
export const regionPlaces = districtNames.map((_, index) => sites.filter((s) => s.district === index))
export const maxPlayers = 8
export const capacity = (rules: Rules) => Math.min(maxPlayers, rules.pool.length)
export function searchPlaces(query: string, group = -1, kind = 'all'): PlaceInfo[] {
  const terms = query.toLowerCase().trim().split(/\s+/).map(cleanTerm).filter(Boolean)
  const matches = (regionPlaces[group] ?? sites).filter(
    (p) =>
      (kind === 'all' || (kind === 'featured' ? p.featured : p.kind === kind)) &&
      terms.every((t) => searchable.get(p.id)!.includes(t)),
  )
  if (!terms.length) return matches
  const rank = (p: PlaceInfo) =>
    cleanTerm(p.name) === terms[0] ? 0 : cleanTerm(p.name).startsWith(terms[0]) ? 1 : p.featured ? 2 : 3
  return matches.sort((a, b) => rank(a) - rank(b))
}
export const colors = ['#FFDF80', '#FFBAB6', '#A3E5C3', '#D7C4FF', '#B9E0FF', '#FFC490']
export const badges = ['无装饰', '小星星', '爱心', '小花', '墨镜', '蝴蝶结']
export const outfits = ['原色', '蜜桃', '紫藤', '海蓝', '薄荷', '橘子']
export type Appearance = { face: number; color: number; badge: number; outfit: number }
export type Profile = Appearance & { id: string; name: string }
export const defaultLook: Appearance = { face: 0, color: 0, badge: 0, outfit: 0 }
export type Status = 'lobby' | 'ready' | 'running' | 'paused' | 'won' | 'timeout' | 'ended'
export const phases: Record<Status, string> = {
  lobby: '等待加入',
  ready: '前往起点',
  running: '寻踪中',
  paused: '已暂停',
  won: '全员汇合',
  timeout: '时间到',
  ended: '已结束',
}
export const over = (status: Status) => ['won', 'timeout', 'ended'].includes(status)
export const modes = { fixed: '定时发布', random: '随机间隔', manual: '仅手动' }
export type Rules = {
  duration: number
  budget: number
  mode: keyof typeof modes
  interval: number
  pool: Site[]
}
export const defaults: Rules = {
  duration: 120,
  budget: 100,
  mode: 'fixed',
  interval: 10,
  pool: featured.map((s) => s.id),
}
export const items = ['mascot', 'mail', 'wallet', 'food', 'timer', 'bag', 'memo', 'camera', 'map'] as const
export type ItemName = (typeof items)[number]
export type Brief = { title: string; text: string; place?: Site; icon: ItemName }
export type Task = Brief & {
  id: string
  at: number
  doneAt?: number
  review: boolean
  submittedAt?: number
  returned?: boolean
}
export type Clue = Brief & { id: string; at: number; read: boolean; source: string }
export type Expense = { id: string; at: number; amount: number; kind: string; memo: string }
export const cashTypes = ['交通', '餐饮', '任务', '其他']
export type PlayerInfo = Profile & {
  team: string
  ready: boolean
  completed?: number
  origin?: Site
  where?: Site
  balance?: number
}
export type Personal = {
  tasks: Task[]
  clues: Clue[]
  balance: number
  expenses: Expense[]
  origin?: Site
  where?: Site
}
export type Publication = Brief & { kind: 'task' | 'clue'; target: string; review: boolean }
export type Schedule = Publication & {
  id: string
  due: number
  random: boolean
  earliest?: number
  latest?: number
  fromPlan?: boolean
  revision?: number
}
// Preview offsets are relative to the time the director confirms the plan, in milliseconds.
export type PlanStep = Publication & { offset: number; lastOffset?: number }
export type RecordLine = { at: number; text: string }
export type Control = {
  queue: Schedule[]
  suggested?: PlanStep[]
  restoreMode?: Rules['mode']
  history: RecordLine[]
  goal?: Site
  pending: { player: string; id: string; title: string }[]
}
export type RoomView = {
  code: string
  playerLimit: number
  demo: boolean
  status: Status
  rules: Rules
  elapsed: number
  players: PlayerInfo[]
  personal?: Personal
  control?: Control
  next?: number
}
export type SessionView = { me: Profile; guest: boolean; username?: string; room: RoomView | null }
// Every started game issues an opening task. A room can also close before the draw.
export const cancelledBeforeStart = (room: RoomView) =>
  room.status === 'ended' && room.personal?.tasks.length === 0
export type Reply = {
  state: SessionView
  token?: string
  message?: string
  ticket?: { code: string; expires: number }
  now: number
}
export const mm = 60_000
export function clock(ms: number, full = false) {
  const sec = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(sec / 3600),
    m = Math.floor((sec % 3600) / 60)
  const p = (v: number) => String(v).padStart(2, '0')
  return (h || full ? p(h) + ':' : '') + p(m) + ':' + p(sec % 60)
}
export const timeAt = (ms: number) => clock(Math.floor(ms / 1000) * 1000, true)
export const cash = (fen: number) => (fen / 100).toFixed(fen % 100 ? 2 : 0)
export function titleOf(id: string, players: PlayerInfo[]) {
  return id === 'all' ? '全体玩家' : (players.find((p) => p.id === id)?.name ?? '未知玩家')
}
