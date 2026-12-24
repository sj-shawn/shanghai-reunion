import { districtNames, featured, site, sites, type PlaceInfo } from '../shared/domain'

export const HOME = { x: 67600, y: 69000, z: 1 }
export const maxZoom = 220
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export type Camera = typeof HOME
export type Size = { w: number; h: number }
export type Frame = Size & Camera & { s: number; left: number; top: number; right: number; bottom: number }
export type Pixel = { x: number; y: number }
export type Box = { x: number; y: number; w: number; h: number }
type LayerName =
  | 'water'
  | 'park'
  | 'built'
  | 'other'
  | 'channel'
  | 'huangpu'
  | 'express'
  | 'avenue'
  | 'street'
  | 'local'
  | 'lane'
  | 'rail'
  | 'metro'
  | 'river'
  | 'canal'
type Row = [LayerName, string, number[]]
type RawLayer = {
  districts?: number[][][]
  outline?: number[][]
  west?: number[][]
  lines: Row[]
  names?: string[]
}
type Piece = { name: string; path: Path2D; bounds: number[]; xy: number[] }
export type Layer = {
  districts: Piece[]
  outline?: Piece
  west?: Piece
  items: Partial<Record<LayerName, Piece[]>>
}
export const baseScale = ({ w, h }: Size) =>
  Math.max(0.0005, Math.min((w - 22) / 125000, (h - Math.min(h * 0.16, 72)) / 134000))
export function frame(size: Size, cam: Camera): Frame {
  const s = baseScale(size) * cam.z
  const dx = size.w / (2 * s),
    dy = size.h / (2 * s)
  return { ...size, ...cam, s, left: cam.x - dx, top: cam.y - dy, right: cam.x + dx, bottom: cam.y + dy }
}
export const pixel = (f: Frame, x: number, y: number) => ({ x: (x - f.left) * f.s, y: (y - f.top) * f.s })
export const spotPixel = (f: Frame, p: PlaceInfo) => pixel(f, p.east, p.south)
export function constrain(cam: Camera): Camera {
  const z = clamp(cam.z, 1, maxZoom)
  if (z <= 1.001) return HOME
  const weight = Math.min(1, (z - 1) * 1.8)
  return {
    x: clamp(cam.x, HOME.x - 65000 * weight, HOME.x + 88500 * weight),
    y: clamp(cam.y, HOME.y - 67000 * weight, HOME.y + 72500 * weight),
    z,
  }
}
export function zoomAt(size: Size, cam: Camera, x: number, y: number, multiplier: number) {
  const z = clamp(cam.z * multiplier, 1, maxZoom)
  const delta = (1 / cam.z - 1 / z) / baseScale(size)
  return constrain({ x: cam.x + (x - size.w / 2) * delta, y: cam.y + (y - size.h / 2) * delta, z })
}
function piece(lines: number[][], closed: boolean, name = ''): Piece {
  const path = new Path2D()
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity
  for (const line of lines) {
    for (let i = 0; i < line.length; i += 2) {
      const x = line[i],
        y = line[i + 1]
      if (i === 0) path.moveTo(x, y)
      else path.lineTo(x, y)
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
    if (closed) path.closePath()
  }
  return { name, path, bounds: [x0, y0, x1, y1], xy: lines[0] }
}
function unpack(raw: RawLayer): Layer {
  const items: Layer['items'] = {}
  for (const [kind, name, coords] of raw.lines) {
    const bucket = items[kind] ?? (items[kind] = [])
    bucket.push(piece([coords], ['water', 'park', 'built', 'other'].includes(kind), name))
  }
  return {
    districts: raw.districts?.map((rings, i) => piece(rings, true, districtNames[i])) ?? [],
    outline: raw.outline && piece(raw.outline, true),
    west: raw.west && piece(raw.west, true),
    items,
  }
}
const requests = new Map<number, Promise<Layer>>()
export function loadLayer(tier: number) {
  let promise = requests.get(tier)
  if (!promise) {
    const name = ['overview', 'district', 'street'][tier]
    promise = fetch('/atlas/' + name + '.json')
      .then(async (r) => {
        if (!r.ok) throw Error('地图加载失败')
        const raw: RawLayer = await r.json()
        if (!raw.lines || (tier === 0 && raw.names?.join() !== districtNames.join()))
          throw Error('地图数据不匹配')
        return unpack(raw)
      })
      .catch((e) => {
        requests.delete(tier)
        throw e
      })
    requests.set(tier, promise)
  }
  return promise
}
export function cameraFor(dest: string | number, layer: Layer | undefined, size: Size): Camera {
  if (dest === 'city') return HOME
  if (typeof dest === 'number' || dest === 'center') {
    const surface = typeof dest === 'number' ? layer?.districts[dest] : undefined
    const [x0, y0, x1, y1] = surface?.bounds ?? [54000, 63500, 78500, 89000]
    // Fit the inhabited islands of Chongming, ignoring tiny offshore sandbars.
    const wide = Math.min(123500, x1) - x0,
      high = dest === 0 ? 73000 - y0 : y1 - y0
    const s = Math.min((size.w - 85) / wide, (size.h - 140) / high)
    return constrain({ x: x0 + wide / 2, y: y0 + high / 2, z: clamp(s / baseScale(size), 1.82, 45) })
  }
  const p = site(dest)
  if (!p) return HOME
  const span = p.district >= 9 ? 2400 : 6000
  return constrain({
    x: p.east,
    y: p.south,
    z: clamp(Math.min(size.w, size.h) / (span * baseScale(size)), 11, 125),
  })
}
const landTints = [
  '#c9e4a7',
  '#f6dc9e',
  '#addfba',
  '#ffdf98',
  '#bfdfb7',
  '#ffe09c',
  '#ffd1a7',
  '#c9e598',
  '#ffc9a0',
  '#ffbc99',
  '#ffdea2',
  '#ffe398',
  '#c3e6af',
  '#fac9a1',
  '#b1e3cd',
  '#fee2b2',
]
export const countByDistrict = districtNames.map((_, d) => sites.filter((s) => s.district === d).length)
function inFrame(f: Frame, p: Piece) {
  const b = p.bounds
  return !(b[0] > f.right || b[2] < f.left || b[1] > f.bottom || b[3] < f.top)
}
export const inside = (f: Frame, p: PlaceInfo, margin = 0) =>
  p.east >= f.left - margin &&
  p.east <= f.right + margin &&
  p.south >= f.top - margin &&
  p.south <= f.bottom + margin
export function districtAt(layer: Layer, ctx: CanvasRenderingContext2D, f: Frame, x: number, y: number) {
  ctx.save()
  ctx.resetTransform()
  const n = layer.districts.findIndex((p) =>
    ctx.isPointInPath(p.path, Math.round(f.left + x / f.s), Math.round(f.top + y / f.s), 'evenodd'),
  )
  ctx.restore()
  return n
}
export function intersects(a: Box, b: Box, pad = 0) {
  return a.x + a.w + pad > b.x && b.x + b.w + pad > a.x && a.y + a.h + pad > b.y && b.y + b.h + pad > a.y
}
function waterPattern(ctx: CanvasRenderingContext2D, f: Frame) {
  const sky = ctx.createLinearGradient(0, 0, f.w * 0.35, f.h)
  sky.addColorStop(0, '#beefe9')
  sky.addColorStop(0.6, '#8adfdf')
  sky.addColorStop(1, '#78d4df')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, f.w, f.h)
  ctx.strokeStyle = '#e7fffa8c'
  ctx.lineWidth = 1.6
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let row = -1; row < f.h / 28 + 2; row++)
    for (let col = -1; col < f.w / 65 + 2; col++) {
      const x = col * 65 + (row % 2) * 32 - ((f.x * f.s) % 65),
        y = row * 28 - ((f.y * f.s) % 28)
      ctx.moveTo(x, y)
      ctx.quadraticCurveTo(x + 5, y + 3, x + 10, y)
      ctx.quadraticCurveTo(x + 15, y + 3, x + 20, y)
    }
  ctx.stroke()
}
function label(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  color: string,
  size: number,
  bg = '#fff8e3',
  angle = 0,
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.font = '700 ' + size + 'px "Noto Sans SC","Microsoft YaHei",sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = bg
  ctx.lineWidth = 3.2
  ctx.strokeText(text, 0, 0)
  ctx.fillStyle = color
  ctx.fillText(text, 0, 0)
  ctx.restore()
}
function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.beginPath()
  ctx.fillStyle = color
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}
// A stable set of spots along the actual road network, independent of random game draws.
function roadNames(ctx: CanvasRenderingContext2D, f: Frame, roads: Piece[], reserved: Box[]) {
  const names = new Set<string>()
  for (const road of roads) {
    const n = road.name
    if (!n || n.length > 13 || names.has(n)) continue
    const points = road.xy
    const w = n.length * 12 + 18
    let best = 0,
      dx = 0,
      dy = 0,
      x = 0,
      y = 0
    for (let i = 0; i + 3 < points.length; i += 2) {
      const a = pixel(f, points[i], points[i + 1])
      const b = pixel(f, points[i + 2], points[i + 3])
      const vx = b.x - a.x,
        vy = b.y - a.y
      const length = Math.hypot(vx, vy)
      if (length < best || length < w * 0.48) continue
      const cx = clamp((a.x + b.x) / 2, 60, f.w - 60),
        cy = clamp((a.y + b.y) / 2, 65, f.h - 60)
      const t = clamp(((cx - a.x) * vx + (cy - a.y) * vy) / (length * length), 0.12, 0.88)
      const px = a.x + t * vx,
        py = a.y + t * vy
      if (px < 45 || py < 68 || px > f.w - 45 || py > f.h - 34) continue
      best = length
      dx = vx
      dy = vy
      x = px
      y = py
    }
    if (!best) continue
    const angle = Math.atan2(dy, dx) + (dx < 0 ? Math.PI : 0)
    const wide = Math.abs(w * Math.cos(angle)) + 15,
      high = Math.abs(w * Math.sin(angle)) + 13
    const box = { x: x - wide / 2, y: y - high / 2, w: wide, h: high }
    if (reserved.some((p) => intersects(p, box, 11))) continue
    names.add(n)
    reserved.push(box)
    label(ctx, x, y, n, '#957253', 11, '#fffaf0', angle)
    if (names.size >= 50) return
  }
}
export function renderTerrain(
  ctx: CanvasRenderingContext2D,
  f: Frame,
  layers: (Layer | undefined)[],
  ratio: number,
  active: number,
  selected: SiteFlags,
  reserved: Box[],
) {
  const root = layers[0]
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  waterPattern(ctx, f)
  if (!root) return
  ctx.save()
  ctx.scale(f.s, f.s)
  ctx.translate(-f.left, -f.top)
  const fill = (path: Path2D, color: string) => {
    ctx.fillStyle = color
    ctx.fill(path, 'evenodd')
  }
  const stroke = (path: Path2D, color: string, width: number) => {
    ctx.strokeStyle = color
    ctx.lineWidth = width / f.s
    ctx.stroke(path)
  }
  if (root.west) fill(root.west.path, '#e2edc3')
  if (root.outline) {
    stroke(root.outline.path, '#3f999c50', 14)
    stroke(root.outline.path, '#fffade', 10)
    stroke(root.outline.path, '#655844', 3)
    fill(root.outline.path, '#fff0c6')
  }
  root.districts.forEach((p, i) => {
    if (!inFrame(f, p)) return
    fill(p.path, landTints[i])
    if (f.z > 2) fill(p.path, 'rgba(255,249,223,' + clamp((f.z - 2) * 0.13, 0, 0.82) + ')')
    if (active === i) fill(p.path, '#ffdf5e42')
  })
  const visible: Partial<Record<LayerName, Piece[]>> = {}
  const detail = f.z > 7 ? 2 : f.z > 1.65 ? 1 : 0
  for (let i = 0; i <= detail; i++) {
    const layer = layers[i]
    if (!layer) continue
    for (const [key, list] of Object.entries(layer.items)) {
      const k = key as LayerName
      const bucket = visible[k] ?? (visible[k] = [])
      for (const item of list) if (inFrame(f, item)) bucket.push(item)
    }
  }
  const draw = (kind: LayerName, color: string, width?: number) => {
    const list = visible[kind]
    if (!list) return
    if (width) {
      ctx.strokeStyle = color
      ctx.lineWidth = width / f.s
      for (const p of list) ctx.stroke(p.path)
    } else {
      ctx.fillStyle = color
      for (const p of list) ctx.fill(p.path)
    }
  }
  draw('built', '#f6ddb7a6')
  draw('other', '#ffe5b1')
  draw('park', '#a7d787')
  draw('water', '#79d7e1')
  if (f.z > 5) draw('canal', '#8fd9df', clamp(12 * f.s, 1, 7))
  draw('river', '#86d9e4', clamp(29 * f.s, 1.3, 13))
  draw('channel', '#6bcede', clamp(72 * f.s, 1.65, 24))
  const depth = Math.log2(f.z)
  if (f.z > 2.4) {
    const d = clamp(depth, 1.5, 6)
    draw('lane', '#ead3af', d * 0.68)
    draw('lane', '#fffdf2', d * 0.51)
    draw('local', '#e5ceb0', d)
    draw('local', '#fffdf4', d * 0.78)
    draw('street', '#dec196', d * 1.15)
    draw('street', '#fffbee', d * 0.95)
  }
  const small = clamp(0.94 + depth * 0.95, 0.94, 9)
  if (f.z > 1.4) draw('avenue', '#e2b873', small + 1)
  draw('avenue', f.z > 1.5 ? '#fff9dc' : '#fff9e1bd', small)
  draw('express', '#d89958', small + 1.75)
  draw('express', f.z > 2 ? '#ffd478' : '#fff0b0', small + 0.6)
  if (f.z > 4) {
    draw('rail', '#a69b88', 1.9)
    ctx.setLineDash([3 / f.s, 4 / f.s])
    draw('rail', '#fffdf8', 1.2)
    ctx.setLineDash([])
    if (f.z > 16) draw('metro', '#997eaa82', 1.5)
  }
  // Exaggerate narrow water at overview scale to keep the river visible.
  draw('huangpu', '#409aa9', clamp(390 * f.s, 4.3, 190))
  draw('huangpu', '#79d7df', clamp(390 * f.s - 1.7, 2.8, 188))
  root.districts.forEach((p, i) => {
    if (!inFrame(f, p)) return
    stroke(p.path, '#fbfff099', 1.6)
    ctx.setLineDash([4 / f.s, 4 / f.s])
    stroke(p.path, i === active ? '#bc6334' : '#8c735ea8', i === active ? 2 : 1.1)
    ctx.setLineDash([])
  })
  ctx.restore()
  if (f.z < 4) {
    const water = [
      [95700, 35200, '长  江', 0.24],
      [128000, 100000, '东  海', -0.12],
      [74500, 136000, '杭州湾', -0.12],
    ] as const
    for (const [u, v, n, a] of water) {
      const p = pixel(f, u, v)
      if (p.x < 38 || p.x > f.w - 45 || p.y < 70 || p.y > f.h - 34) continue
      const r = { x: p.x - 33, y: p.y - 15, w: 66, h: 30 }
      if (!reserved.some((q) => intersects(q, r))) label(ctx, p.x, p.y, n, '#268b9b', 14, '#bbf5f4cc', a)
    }
  }
  if (f.z > 7)
    roadNames(
      ctx,
      f,
      [
        ...(visible.avenue ?? []),
        ...(visible.street ?? []),
        ...(visible.express ?? []),
        ...(visible.local ?? []),
        ...(visible.lane ?? []),
      ],
      [...reserved],
    )
  if (f.z > 1.38) {
    for (const p of f.z < 5 ? featured : sites) {
      if (!inside(f, p)) continue
      const pos = spotPixel(f, p)
      const radius = p.featured ? 3.4 : 2.4
      dot(ctx, pos.x, pos.y, radius + 1.2, '#fffdf5')
      dot(
        ctx,
        pos.x,
        pos.y,
        radius,
        p.kind === 'metro' ? '#7875b1' : p.kind === 'park' ? '#349e73' : p.featured ? '#da6736' : '#aa8254',
      )
    }
    const a = site(selected.here),
      b = site(selected.target)
    if (a && b && a.id !== b.id) {
      const from = spotPixel(f, a),
        to = spotPixel(f, b)
      const dx = to.x - from.x,
        dy = to.y - from.y
      ctx.beginPath()
      ctx.moveTo(from.x, from.y)
      ctx.quadraticCurveTo(from.x + dx * 0.56 + dy * 0.2, from.y + dy * 0.56 - dx * 0.2, to.x, to.y)
      ctx.lineWidth = 5.7
      ctx.strokeStyle = '#fffbe6'
      ctx.stroke()
      ctx.setLineDash([6, 9])
      ctx.lineWidth = 3.5
      ctx.strokeStyle = '#f16a44'
      ctx.stroke()
      ctx.setLineDash([])
    }
  }
}
export type SiteFlags = { here: string; target?: string; clue?: string; focus?: string }
