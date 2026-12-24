import { badges, colors, modes, outfits, site, sites, isFieldSite } from '../shared/domain'
import atlas from '../public/atlas/overview.json' with { type: 'json' }
import type { Appearance, Rules } from '../shared/domain'

export class GameError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}
export function requireGame(ok: unknown, message: string, status?: number): asserts ok {
  if (!ok) throw new GameError(message, status)
}
export type Fields = Record<string, unknown>
export function fields(value: unknown): Fields {
  requireGame(value && typeof value === 'object' && !Array.isArray(value), '操作格式不正确')
  return value as Fields
}
export function label(input: unknown, max: number, desc: string, min = 1): string {
  requireGame(typeof input === 'string', '请填写' + desc)
  const val = input.trim()
  requireGame(
    val.length >= min && [...val].length <= max && !/[\p{Cc}\p{Cf}]/u.test(val),
    desc + '需要 ' + min + ' 至 ' + max + ' 个有效字符',
  )
  return val
}
export function integer(value: unknown, min: number, max: number, desc: string) {
  requireGame(
    typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max,
    desc + '须为 ' + min + ' 至 ' + max + ' 的整数',
  )
  return value
}
export function validateLook(data: Fields): Appearance {
  return {
    face: integer(data.face, 0, 7, '形象编号'),
    color: integer(data.color, 0, colors.length - 1, '底色'),
    badge: integer(data.badge, 0, badges.length - 1, '配饰'),
    outfit: integer(data.outfit, 0, outfits.length - 1, '衣服颜色'),
  }
}
// Same even-odd test as the client, using the shipped district rings (including islands).
export function onLand(d: number, x: number, y: number) {
  let inside = false
  for (const ring of atlas.districts[d] ?? []) {
    for (let a = 0, b = ring.length - 2; a < ring.length; b = a, a += 2) {
      const ay = ring[a + 1],
        by = ring[b + 1]
      if (ay > y !== by > y && x < ((ring[b] - ring[a]) * (y - ay)) / (by - ay) + ring[a]) inside = !inside
    }
  }
  return inside
}
export function validateSite(id: unknown) {
  const s = typeof id === 'string' ? site(id) : undefined
  requireGame(s, '请选择有效地标')
  if (isFieldSite(s.id)) requireGame(onLand(s.district, s.east, s.south), '请在所选上海区界内标记现场地点')
  return s.id
}
export function validateRules(input: unknown): Rules {
  const data = fields(input)
  requireGame(typeof data.mode === 'string' && Object.hasOwn(modes, data.mode), '请选择发布方式')
  requireGame(Array.isArray(data.pool) && data.pool.length <= sites.length + 32, '请选择起点')
  const pool = [...new Set(data.pool.map(validateSite))]
  const custom = pool.filter(isFieldSite)
  requireGame(custom.length <= 32, '起点范围最多加入 32 个现场标记')
  const coords = custom.map((id) => id.split('.').slice(0, 3).join('.'))
  requireGame(new Set(coords).size === coords.length, '同一位置只需要添加一个现场标记')
  requireGame(pool.length >= 2, '请至少选择两个出发地标')
  const duration = integer(data.duration, 5, 720, '游戏时长')
  const interval = integer(data.interval, 1, 180, '发布间隔')
  requireGame(data.mode === 'manual' || interval < duration, '发布间隔需要小于游戏时长')
  return {
    duration,
    budget: integer(data.budget, 0, 9999, '起始现金'),
    mode: data.mode as Rules['mode'],
    interval,
    pool,
  }
}
