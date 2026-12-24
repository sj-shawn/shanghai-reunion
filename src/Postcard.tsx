import { useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { colors, timeAt, type Profile } from '../shared/domain'
import { Avatar, eyes, outfitFilter, outfitMasks } from './ui'

const ink = '#382b25'
async function image(src: string) {
  const img = new Image()
  img.src = src
  await img.decode()
  return img
}
// Reuse the same accessory vectors as the avatar editor, including adjusted eyelines.
async function decoration(element: Element) {
  const svg = element.querySelector('svg')?.cloneNode(true) as SVGSVGElement | undefined
  if (!svg) return null
  const box = svg.viewBox.baseVal
  svg.setAttribute('color', ink)
  svg.setAttribute('width', '320')
  svg.setAttribute('height', String(Math.round((320 * box.height) / box.width)))
  return image(
    'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg)),
  )
}
function panel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = ink
  ctx.lineWidth = 6
  ctx.stroke()
}
async function paint(canvas: HTMLCanvasElement, portraits: HTMLElement, team: Profile[], elapsed: number) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('canvas unavailable')
  const [skyline, people, logo, accessories] = await Promise.all([
    image('/art/skyline.webp'),
    image('/art/players.webp'),
    image('/art/mascot.webp'),
    Promise.all([...portraits.children].map(decoration)),
    document.fonts.ready,
  ])
  const width = canvas.width,
    waterfront = 778
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#fffae9'
  ctx.fillRect(0, 0, width, canvas.height)
  ctx.drawImage(skyline, 0, 0, width, waterfront)
  ctx.save()
  ctx.translate(43, 60)
  ctx.rotate(-0.044)
  panel(ctx, 0, 0, 475, 119, 58, '#ffdc50')
  ctx.drawImage(logo, 12, -6, 126, 126)
  ctx.fillStyle = ink
  ctx.font = '900 69px "Noto Sans SC","Microsoft YaHei",sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillText('真人寻踪', 147, 56)
  ctx.restore()

  const n = team.length
  const spacing = Math.min(370, (width - 112) / n)
  const size = Math.min(460, spacing * 1.19)
  const cell = people.naturalWidth / 4
  const centers = team.map((_, i) => width / 2 + (i - (n - 1) / 2) * spacing)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, width, waterfront)
  ctx.clip()
  for (const [i, p] of team.entries()) {
    ctx.save()
    const x = centers[i] - size / 2
    const y = waterfront - size * 0.97
    const draw = () =>
      ctx.drawImage(people, (p.face % 4) * cell, Math.floor(p.face / 4) * cell, cell, cell, x, y, size, size)
    ctx.shadowColor = '#573a2899'
    ctx.shadowBlur = 11
    ctx.shadowOffsetY = 7
    draw()
    ctx.shadowColor = 'transparent'
    if (p.outfit) {
      ctx.save()
      ctx.beginPath()
      for (const [u, v] of outfitMasks[p.face]) ctx.lineTo(x + u * size, y + v * size)
      ctx.clip()
      ctx.filter = outfitFilter(p.face, p.outfit)
      draw()
      ctx.restore()
    }
    const art = accessories[i]
    if (art) {
      const glasses = p.badge === 4,
        bow = p.badge === 5
      const w = size * (glasses ? 0.62 : bow ? 0.32 : 0.26)
      const h = (w * art.height) / art.width
      ctx.translate(
        centers[i] + size * (glasses ? 0 : bow ? 0.26 : 0.27),
        y + size * (glasses ? eyes[p.face] / 100 + 0.01 : bow ? 0.3 : 0.22),
      )
      if (!glasses) ctx.rotate(0.22)
      ctx.drawImage(art, -w / 2, -h / 2, w, h)
    }
    ctx.restore()
  }
  ctx.restore()
  ctx.fillStyle = ink
  ctx.fillRect(0, waterfront - 3, width, 6)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  team.forEach((p, i) => {
    const w = Math.min(spacing - 16, Math.max([...p.name].length * 44 + 58, 180))
    panel(ctx, centers[i] - w / 2, waterfront - 43, w, 80, 32, colors[p.color])
    ctx.fillStyle = ink
    ctx.font = '900 43px "Noto Sans SC","Microsoft YaHei",sans-serif'
    ctx.fillText(p.name, centers[i], waterfront - 6, w - 26)
  })
  ctx.textAlign = 'left'
  ctx.font = '900 63px "Noto Sans SC","Microsoft YaHei",sans-serif'
  ctx.fillText('上海站  ·  ' + n + ' 人全员汇合！', 65, 904)
  ctx.textAlign = 'right'
  ctx.font = '900 55px Nunito,"Noto Sans SC","Microsoft YaHei",sans-serif'
  ctx.fillText('寻踪用时  ' + timeAt(elapsed), width - 65, 908)
}
export function Postcard({ team, elapsed }: { team: Profile[]; elapsed: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const figures = useRef<HTMLDivElement>(null)
  const [stage, setStage] = useState<'drawing' | 'ready' | 'failed'>('drawing')
  const [cast] = useState(team)
  useEffect(() => {
    let live = true
    paint(canvas.current!, figures.current!, cast, elapsed).then(
      () => {
        if (live) setStage('ready')
      },
      () => {
        if (live) setStage('failed')
      },
    )
    return () => {
      live = false
    }
  }, [cast, elapsed])
  function download() {
    canvas.current?.toBlob((blob) => {
      if (!blob) {
        setStage('failed')
        return
      }
      const href = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = href
      a.download = '真人寻踪-上海站-' + cast.length + '人汇合纪念卡.png'
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(href), 5000)
    })
  }
  return (
    <div className="postcard">
      <div ref={figures} className="reunion" style={{ display: stage === 'failed' ? 'flex' : 'none' }}>
        {cast.map((p) => (
          <Avatar key={p.id} person={p} />
        ))}
      </div>
      <canvas
        ref={canvas}
        width="2022"
        height="1000"
        hidden={stage === 'failed'}
        role="img"
        aria-label={'上海站汇合纪念卡，' + cast.map((p) => p.name).join('、') + ' 全员汇合'}
      />
      {stage === 'failed' ? (
        <small>暂时无法生成纪念卡，稍后可以从结算页重试。</small>
      ) : (
        <button className="link" onClick={download} disabled={stage !== 'ready'}>
          <Download />
          {stage === 'ready' ? '保存汇合纪念卡' : '生成纪念卡中…'}
        </button>
      )}
    </div>
  )
}
