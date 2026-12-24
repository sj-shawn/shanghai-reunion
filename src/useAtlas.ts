import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { site } from '../shared/domain'
import {
  cameraFor,
  constrain,
  districtAt,
  frame,
  HOME,
  loadLayer,
  renderTerrain,
  zoomAt,
  type SiteFlags,
  type Layer,
  type Camera,
  type Pixel,
  type Size,
} from './geo'
import { nearestPlace, pointLabels } from './atlasLabels'

type Destination = { place: string | number }
export function useAtlas(
  destination: Destination,
  locate: (dest: string | number) => void,
  selection: SiteFlags,
  onPlace?: (id: string) => void,
) {
  const { here, target, clue } = selection
  const director = !onPlace
  const container = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState<Size>({ w: 0, h: 0 })
  const [cam, setCam] = useState<Camera>(HOME)
  const [big, setBig] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [layers, setLayers] = useState<(Layer | undefined)[]>([])
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [focus, setFocus] = useState<string>()
  const [area, setArea] = useState(-1)
  const [central, setCentral] = useState(false)
  const pointers = useRef(new Map<number, Pixel>())
  const moved = useRef(false)
  const lastVisit = useRef<typeof destination | null>(null)
  const settledAt = useRef<Camera>(HOME)
  const overview = cam.z <= 1.001
  const depth = cam.z > 7 ? 2 : cam.z > 1.65 ? 1 : 0
  const root = layers[0]
  const f = useMemo(() => frame(size, cam), [size, cam])
  const [centerDistrict, setCenterDistrict] = useState(-1)
  const flags = useMemo(() => ({ here, target, clue, focus }), [here, target, clue, focus])
  const active = overview ? -1 : area
  const { pins, reserved } = useMemo(
    () => (overview ? { pins: [], reserved: [] } : pointLabels(f, active, flags)),
    [overview, f, active, flags],
  )
  useLayoutEffect(() => {
    const el = container.current!
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    const observer = new ResizeObserver(update)
    update()
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    let current = true
    setError(false)
    for (let tier = 0; tier <= depth; tier++) {
      loadLayer(tier)
        .then((result) => {
          if (!current) return
          setLayers((old) => {
            if (old[tier] === result) return old
            const next = [...old]
            next[tier] = result
            return next
          })
        })
        .catch(() => {
          if (current) setError(true)
        })
    }
    return () => {
      current = false
    }
  }, [depth, retry])
  useLayoutEffect(() => {
    if (!root || !size.w || !size.h || lastVisit.current === destination) return
    lastVisit.current = destination
    const dest = destination.place
    const spot = typeof dest === 'string' ? site(dest) : undefined
    setFocus(spot?.id)
    setArea(typeof dest === 'number' ? dest : (spot?.district ?? -1))
    setCentral(dest === 'center')
    settledAt.current = cameraFor(dest, root, size)
    setCam(settledAt.current)
  }, [destination, root, size])
  useLayoutEffect(() => {
    const el = canvas.current
    if (!el || !f.w || !f.h) return
    const ratio = Math.min(devicePixelRatio || 1, 2)
    const w = Math.round(f.w * ratio),
      h = Math.round(f.h * ratio)
    if (el.width !== w) el.width = w
    if (el.height !== h) el.height = h
    const ctx = el.getContext('2d')
    if (ctx) {
      renderTerrain(ctx, f, layers, ratio, active, flags, reserved)
      if (root && (director || f.z > 7)) setCenterDistrict(districtAt(root, ctx, f, f.w / 2, f.h / 2))
    }
  }, [f, layers, active, flags, reserved, director, root])
  useEffect(() => {
    const el = container.current!
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey || (!big && !director && innerWidth < 960)) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const factor = Math.exp(
        -Math.sign(e.deltaY) * Math.min(0.46, Math.max(0.02, Math.abs(e.deltaY) * 0.0038)),
      )
      setCam((c) => zoomAt(size, c, e.clientX - r.left, e.clientY - r.top, factor))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [size, big, director])
  useEffect(() => {
    if (!big) return
    const exit = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setBig(false)
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [big])
  function zoom(factor: number) {
    setCam((c) => zoomAt(size, c, size.w / 2, size.h / 2, factor))
  }
  function keys(e: KeyboardEvent) {
    const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
    const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
    if (dx || dy) setCam((c) => constrain({ ...c, x: c.x + (dx * 60) / f.s, y: c.y + (dy * 60) / f.s }))
    else if (e.key === '+' || e.key === '=') zoom(2)
    else if (e.key === '-') zoom(0.5)
    else if (e.key === 'Home') locate('city')
    else return
    e.preventDefault()
  }
  function coords(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    if (!pointers.current.size) moved.current = false
    pointers.current.set(e.pointerId, coords(e))
    if (pointers.current.size > 1) moved.current = true
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const points = pointers.current,
      prev = points.get(e.pointerId)
    if (!prev) return
    const p = coords(e)
    if (!moved.current && Math.hypot(p.x - prev.x, p.y - prev.y) < 5) return
    moved.current = true
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId)
    points.set(e.pointerId, p)
    setDragging(true)
    if (points.size === 2) {
      const other = [...points.values()].find((q) => q !== p)!
      const dist = (q: Pixel) => Math.max(12, Math.hypot(other.x - q.x, other.y - q.y))
      setCam((c) => zoomAt(size, c, other.x, other.y, dist(p) / dist(prev)))
    } else if (points.size === 1 && cam.z > 1) {
      setCam((c) => constrain({ ...c, x: c.x - (p.x - prev.x) / f.s, y: c.y - (p.y - prev.y) / f.s }))
    }
  }
  function release(e: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(e.pointerId)) return
    if (pointers.current.size === 0) setDragging(false)
    if (moved.current || e.type !== 'pointerup' || e.target !== canvas.current || !root) return
    const ctx = canvas.current.getContext('2d')
    if (!ctx) return
    const { x, y } = coords(e)
    if (director) {
      // For a manual field marker, a tap moves the exact tapped point under the crosshair.
      setCam(
        constrain({
          x: f.left + x / f.s,
          y: f.top + y / f.s,
          z: cam.z < 11 ? Math.min(cam.z * 2.9, 15) : cam.z,
        }),
      )
      return
    }
    const p = overview ? undefined : nearestPlace(f, x, y)
    if (p) {
      onPlace(p.id)
      return
    }
    const d = districtAt(root, ctx, f, x, y)
    if (d < 0) return
    if (overview || central || (f.z < 3 && active !== d)) locate(d)
    else setArea(d)
  }
  const viewport = {
    ref: container,
    className: 'viewport' + (cam.z > 1 ? ' zoomed' : '') + (dragging ? ' dragging' : ''),
    onPointerDown: down,
    onPointerMove: move,
    onPointerUp: release,
    onPointerCancel: release,
    onPointerLeave: (e: PointerEvent<HTMLDivElement>) => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) release(e)
    },
    onKeyDown: keys,
  }
  const changed = cam.x !== settledAt.current.x || cam.y !== settledAt.current.y
  const visibleArea = f.z > 7 && changed && centerDistrict >= 0 ? centerDistrict : active
  return {
    viewport,
    canvas,
    f,
    cam,
    active: visibleArea,
    overview,
    central,
    big,
    setBig,
    zoom,
    pins,
    moved,
    error,
    reload: () => setRetry((n) => n + 1),
    root,
    centerDistrict,
  }
}
