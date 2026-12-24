import { districtNames, featured, regionPlaces, site, sites, type PlaceInfo } from '../shared/domain'
import { clamp, inside, intersects, spotPixel, type Box, type Frame, type SiteFlags } from './geo'

// Positions on the illustrated district index. A closer view always uses map coordinates.
const anchors = [
  [0, 0.56, 0.204],
  [1, 0.293, 0.395],
  [2, 0.446, 0.337],
  [4, 0.165, 0.563],
  [5, 0.32, 0.676],
  [6, 0.493, 0.7],
  [7, 0.642, 0.836],
  [8, 0.392, 0.882],
  [3, 0.743, 0.574],
  [-1, 0.543, 0.508],
]
export function indexLabels(f: Frame) {
  const width = Math.min(f.w - 10, 1.21 * f.h)
  const inset = f.w < 541 ? 45 : 70
  const tall = Math.min(f.h - inset * 2, width * 1.15)
  const top = (f.h - tall) / 2
  return anchors.map(([d, x, y]) => {
    const ratio =
      f.w < 541
        ? d === 3
          ? 0.774
          : d === 8
            ? 0.331
            : d === 4
              ? 0.137
              : d === 1
                ? 0.226
                : d === 2
                  ? 0.431
                  : d < 0
                    ? 0.552
                    : x
        : x
    const a = Math.round(f.w / 2 + (ratio - 0.5) * width)
    const b = Math.round(top + tall * (d === 8 ? 0.853 : y))
    return { d, x: a, y: b, title: d < 0 ? '中心七区' : districtNames[d] }
  })
}
export type PinKind = 'self' | 'task' | 'mystery' | 'focus' | 'normal'
type Pin = { place: PlaceInfo; type: PinKind; rect: Box; dot: { x: number; y: number }; pinSize: number }
export function pointLabels(f: Frame, active: number, flags: SiteFlags) {
  const small = f.w < 540
  const top = small ? 54 : 79,
    bot = small ? 64 : 90
  const reserved: Box[] = [
    { x: 0, y: 0, w: f.w, h: top },
    { x: 0, y: f.h - bot, w: small ? 210 : 300, h: bot },
    { x: f.w - (small ? 52 : 80), y: f.h - (small ? 205 : 260), w: 90, h: 280 },
    { x: 0, y: top, w: small ? 144 : 195, h: small ? 34 : 47 },
    { x: f.w - 145, y: f.h - 22, w: 145, h: 22 },
  ]
  const pins: Pin[] = []
  const marked = new Set<string>()
  const focus = site(flags.focus)
  function add(place: PlaceInfo | undefined) {
    if (!place || marked.has(place.id) || !inside(f, place)) return
    marked.add(place.id)
    const { id, name } = place
    const type: PinKind =
      flags.here === id
        ? 'self'
        : flags.target === id
          ? 'task'
          : flags.clue === id
            ? 'mystery'
            : focus === place
              ? 'focus'
              : 'normal'
    const primary = type !== 'normal'
    const dot = spotPixel(f, place)
    const pinSize = primary ? (small ? 35 : 50) + (type === 'self' ? 10 : 0) : 0
    const font = primary ? (small ? 12 : 14) : small ? 11 : 13
    const w = Math.min(name.length * font + (primary ? 32 : 24), small ? 136 : 202)
    const h = primary ? (small ? 27 : 34) : small ? 23 : 28
    const { x, y } = dot
    const choices = [
      [x - w / 2, y + 6],
      [x - w / 2, y - h - 6],
      [x + 8, y - h / 2],
      [x - w - 8, y - h / 2],
    ]
    if (primary)
      choices.splice(
        1,
        3,
        [x - w / 2, y + pinSize + 6],
        [x + pinSize * 0.75, y + 6],
        [x - w - pinSize * 0.75, y + 6],
      )
    for (const [left, up] of choices) {
      const a = clamp(left, 5, f.w - w - 5)
      const rect = { x: Math.round(a), y: Math.round(up), w, h }
      const body = pinSize ? { x: rect.x, y: rect.y - pinSize * 1.14, w, h: h + pinSize * 1.14 } : rect
      if (body.y < 3 || rect.y + h > f.h - 5 || reserved.some((b) => intersects(body, b, primary ? 2 : 5)))
        continue
      if (!primary && reserved.some((b) => intersects({ x: x - 3, y: y - 3, w: 6, h: 6 }, b, 1))) continue
      pins.push({ place, type, rect, dot, pinSize })
      reserved.push(body, { x: x - 3, y: y - 3, w: 6, h: 6 })
      return
    }
  }
  add(focus)
  add(site(flags.here))
  add(site(flags.target))
  add(site(flags.clue))
  const max = clamp(Math.floor((f.w * f.h) / (small ? 7300 : 12300)), 10, 70)
  const ranked = active < 0 ? featured : regionPlaces[active].filter((p) => p.featured)
  for (const group of [ranked, featured, ...(f.z >= 5 ? [sites] : [])]) {
    for (const p of group) {
      if (pins.length >= max) break
      add(p)
    }
  }
  return { pins, reserved }
}
export function nearestPlace(f: Frame, x: number, y: number) {
  let best: PlaceInfo | undefined,
    distance = 16
  for (const p of f.z < 5 ? featured : sites) {
    if (!inside(f, p)) continue
    const pos = spotPixel(f, p)
    const delta = Math.hypot(pos.x - x, pos.y - y)
    if (delta < distance) {
      best = p
      distance = delta
    }
  }
  return best
}
