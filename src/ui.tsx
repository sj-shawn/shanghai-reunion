import { useEffect, useRef, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react'
import { Bird, Check, ChevronLeft, CircleAlert, Flower, Heart, Star, X } from 'lucide-react'
import { colors, items, type Appearance, type ItemName } from '../shared/domain'
import { useSession } from './session'

export function Art({ name, className = '' }: { name: ItemName; className?: string }) {
  const i = items.indexOf(name)
  return (
    <span
      aria-hidden="true"
      className={'art art-' + name + ' ' + className}
      style={{ backgroundPosition: (i % 3) * 50 + '% ' + Math.floor(i / 3) * 50 + '%' }}
    />
  )
}
export const eyes = [52, 53, 51, 52, 55, 56, 55, 55]
// Each silhouette follows the neckline and hair in one 192 px reference cell.
// Use the same normalized vertices in the editor, map, roster and souvenir.
export const outfitMasks = [
  [
    [16, 184],
    [40, 151],
    [45, 132],
    [57, 126],
    [87, 139],
    [91, 144],
    [103, 153],
    [115, 143],
    [117, 136],
    [131, 130],
    [144, 137],
    [148, 152],
    [172, 186],
    [170, 192],
    [16, 192],
  ],
  [
    [47, 184],
    [54, 161],
    [64, 148],
    [76, 141],
    [87, 140],
    [91, 146],
    [103, 150],
    [113, 147],
    [119, 143],
    [128, 143],
    [138, 154],
    [144, 177],
    [146, 192],
    [46, 192],
  ],
  [
    [22, 185],
    [36, 152],
    [42, 137],
    [60, 129],
    [86, 137],
    [87, 145],
    [98, 152],
    [111, 149],
    [115, 139],
    [132, 129],
    [154, 140],
    [158, 153],
    [170, 183],
    [167, 192],
    [22, 192],
  ],
  [
    [32, 185],
    [44, 157],
    [48, 145],
    [58, 136],
    [81, 142],
    [92, 153],
    [98, 156],
    [105, 148],
    [116, 140],
    [128, 136],
    [139, 145],
    [142, 156],
    [156, 184],
    [156, 192],
    [32, 192],
  ],
  [
    [24, 182],
    [46, 151],
    [57, 135],
    [72, 133],
    [89, 139],
    [95, 152],
    [112, 154],
    [118, 146],
    [124, 135],
    [145, 136],
    [169, 180],
    [170, 192],
    [24, 192],
  ],
  [
    [35, 182],
    [49, 164],
    [58, 154],
    [66, 143],
    [79, 140],
    [93, 145],
    [101, 161],
    [111, 159],
    [115, 145],
    [128, 142],
    [137, 148],
    [147, 163],
    [163, 187],
    [159, 192],
    [35, 192],
  ],
  [
    [24, 182],
    [33, 148],
    [45, 132],
    [68, 130],
    [92, 139],
    [105, 148],
    [119, 149],
    [126, 144],
    [124, 136],
    [139, 133],
    [158, 155],
    [171, 186],
    [168, 192],
    [24, 192],
  ],
  [
    [35, 188],
    [45, 170],
    [55, 158],
    [63, 155],
    [63, 143],
    [69, 135],
    [77, 134],
    [97, 141],
    [115, 136],
    [126, 132],
    [136, 135],
    [142, 148],
    [147, 162],
    [158, 178],
    [154, 192],
    [35, 192],
  ],
].map((points) => points.map(([x, y]) => [x / 192, y / 192]))
const shirtPaths = outfitMasks.map(
  (points) => 'polygon(' + points.map(([x, y]) => x * 100 + '% ' + y * 100 + '%').join(',') + ')',
)
export function outfitFilter(face: number, outfit: number) {
  const baseHue = [44, 32, 122, 277, 178, 51, 215, 344][face]
  const rotation = [0, 345, 270, 201, 147, 19][outfit] - baseHue
  return 'hue-rotate(' + rotation + 'deg) saturate(' + (face === 1 ? 2 : 1.34) + ')'
}
export function Avatar({ person, className = '' }: { person: Appearance; className?: string }) {
  const { face, color, badge, outfit } = person
  const pos = { backgroundPosition: ((face % 4) * 100) / 3 + '% ' + (face < 4 ? '0%' : '100%') }
  const accessory = [
    null,
    <Star fill="#ffda48" />,
    <Heart fill="#ff6b6b" />,
    <Flower fill="#fff4f7" />,
    <svg viewBox="0 0 100 32" fill="#342c2c" stroke="#241e1d" strokeWidth="3">
      <path d="M1 3h98v5l-5 2c-2 22-34 25-38 3l-2-4H46L44 13C39 35 7 32 6 10L1 8Z" />
      <path stroke="white" opacity=".7" d="M14 17l10-9m-2 11L34 8m33 10L79 8" />
    </svg>,
    <svg viewBox="0 0 46 30" strokeWidth="2.5" stroke="#542d28" fill="#ff6773">
      <path d="M22 12Q2-9 2 7v16q0 13 20-4M24 12Q44-9 44 7v16q0 13-20-4" />
      <rect x="17" y="9" width="12" height="12" rx="4" />
    </svg>,
  ][badge]
  return (
    <span
      className={'avatar ' + className}
      aria-hidden="true"
      style={{ backgroundColor: colors[color], '--eye': eyes[face] + '%' } as CSSProperties}
    >
      <span className="portrait" style={pos} />
      {outfit > 0 && (
        <span
          className="portrait shirt"
          style={{ ...pos, clipPath: shirtPaths[face], filter: outfitFilter(face, outfit) }}
        />
      )}
      {accessory && <span className={'decoration deco-' + badge}>{accessory}</span>}
    </span>
  )
}
export function Button({
  className = '',
  variant = 'yellow',
  children,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'yellow' | 'cream' | 'mint' | 'red' | 'plain' | 'blue'
}) {
  return (
    <button type={type} className={'button ' + variant + ' ' + className} {...props}>
      {children}
    </button>
  )
}
export function IconButton({
  label,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" className={'icon-btn ' + className} title={label} aria-label={label} {...props}>
      {children}
    </button>
  )
}
export function Note({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={'note ' + className}>{children}</div>
}
export function Toast() {
  const { toast } = useSession()
  if (!toast) return null
  return (
    <div role={toast.bad ? 'alert' : 'status'} className={'toast' + (toast.bad ? ' bad' : '')}>
      {toast.bad ? <CircleAlert /> : <Check />}
      {toast.text}
    </div>
  )
}
export function Dialog({
  title,
  art,
  back,
  children,
  footer,
  onDismiss,
  wide = false,
  className = '',
}: {
  title: string
  art?: ItemName
  back?: () => void
  children: ReactNode
  footer?: ReactNode
  onDismiss?: () => void
  wide?: boolean
  className?: string
}) {
  const { close: closePanel, busy } = useSession()
  const close = onDismiss ?? closePanel
  const ref = useRef<HTMLDialogElement>(null)
  const outside = useRef(false)
  useEffect(() => {
    const el = ref.current!
    const original = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    el.showModal()
    el.querySelector<HTMLElement>('[data-initial]')?.focus({ preventScroll: true })
    return () => {
      el.close()
      document.body.style.overflow = original
    }
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={(wide ? 'wide ' : '') + className}
      onCancel={(e) => {
        e.stopPropagation()
        e.preventDefault()
        if (!busy) close()
      }}
      onPointerDown={(e) => {
        outside.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && outside.current && !busy) close()
      }}
    >
      <div className="dialog-inner">
        <div className="dialog-head">
          {back ? (
            <IconButton className="soft" onClick={back} label="返回">
              <ChevronLeft />
            </IconButton>
          ) : art ? (
            <Art name={art} />
          ) : null}
          <h2>{title}</h2>
          <IconButton className="soft" label="关闭" onClick={close}>
            <X />
          </IconButton>
        </div>
        <div className="dialog-body">{children}</div>
        {footer && <div className="dialog-footer">{footer}</div>}
      </div>
      <Toast />
    </dialog>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Bird />
      {children}
    </div>
  )
}
export function Confirm({
  title,
  body,
  action,
  ok,
  danger = false,
}: {
  title: string
  body: string
  action: () => void
  ok: string
  danger?: boolean
}) {
  const { close, busy } = useSession()
  return (
    <Dialog title={title} art="mascot">
      <p>{body}</p>
      <div className="actions">
        <Button variant="cream" onClick={close}>
          取消
        </Button>
        <Button disabled={busy} variant={danger ? 'red' : 'yellow'} onClick={action}>
          {ok}
        </Button>
      </div>
    </Dialog>
  )
}
