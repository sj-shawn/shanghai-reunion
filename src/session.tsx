import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { cancelledBeforeStart, mm, over, type Reply, type RoomView, type SessionView } from '../shared/domain'

export type Screen =
  | 'tasks'
  | 'task'
  | 'clues'
  | 'clue'
  | 'bag'
  | 'cash'
  | 'meet'
  | 'place'
  | 'browse'
  | 'roster'
  | 'guide'
  | 'profile'
  | 'account'
  | 'auth'
  | 'create'
  | 'join'
  | 'director'
  | 'plan'
  | 'withdraw'
  | 'redraw'
  | 'post'
  | 'auto'
  | 'rooms'
  | 'summary'
  | 'restart'
  | 'end'
  | 'remove'
  | 'leave'
  | 'spent'
  | 'logout'
export type Panel = { key: Screen; id?: string }
type Fields = Record<string, unknown>
const storageKey = 'reunion.session.v1'
const joinParam = new URLSearchParams(location.search).get('join')
export const invite = joinParam && /^\d{6}$/.test(joinParam) ? joinParam : undefined
let audio: AudioContext | undefined
function chime() {
  if (!window.AudioContext) return
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    for (const [i, n] of [659, 880].entries()) {
      const t = audio.currentTime + i * 0.1,
        tone = audio.createOscillator(),
        gain = audio.createGain()
      tone.frequency.value = n
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(0.06, t + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
      tone.connect(gain).connect(audio.destination)
      tone.start(t)
      tone.stop(t + 0.32)
    }
  } catch {
    /* Browser audio can be disabled on a recording machine. */
  }
}
class RequestError extends Error {
  constructor(
    message: string,
    readonly code: number,
  ) {
    super(message)
  }
}
async function send(op: string, token: string, data: Fields = {}) {
  const resp = await fetch('/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify({ ...data, op }),
    signal: AbortSignal.timeout(8500),
  })
  const body = await resp.json()
  if (!resp.ok) throw new RequestError(body.error || '操作未完成', resp.status)
  return body as Reply
}
function useController() {
  const [state, setState] = useState<SessionView | null>(null)
  const [busy, setBusy] = useState(false)
  const [offline, setOffline] = useState(false)
  const [sound, setSound] = useState(localStorage.getItem('reunion.sound') !== 'off')
  const [panel, setPanel] = useState<Panel | null>(null)
  const [destination, setDestination] = useState<{ place: string | number }>({ place: 'city' })
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null)
  const [now, setNow] = useState(Date.now)
  const latest = useRef<SessionView | null>(null)
  const clockBase = useRef(0)
  const epoch = useRef(0)
  const token = useRef(sessionStorage.getItem(storageKey) || '')
  const locked = useRef(false),
    refreshing = useRef(false)
  const hideToast = useRef<number | undefined>(undefined)
  const open = useCallback((key: Screen, id?: string) => {
    setToast(null)
    setPanel({ key, id })
  }, [])
  const close = useCallback(() => setPanel(null), [])
  const locate = useCallback(
    (place: string | number) => {
      setDestination({ place })
      close()
      window.scrollTo({ top: 0, behavior: 'instant' })
    },
    [close],
  )
  const notify = useCallback((text: string, bad = false) => {
    window.clearTimeout(hideToast.current)
    setToast({ text, bad })
    hideToast.current = window.setTimeout(() => setToast(null), bad ? 4500 : 3000)
  }, [])
  const toggleSound = () => {
    localStorage.setItem('reunion.sound', sound ? 'off' : 'on')
    if (!sound) chime()
    notify(sound ? '提示音已关闭' : '提示音已开启')
    setSound(!sound)
  }
  const apply = useCallback(
    (reply: Reply, automatic: boolean) => {
      if (reply.token) {
        sessionStorage.setItem(storageKey, reply.token)
        token.current = reply.token
      }
      const old = latest.current?.room,
        current = reply.state.room
      const t = Date.now()
      clockBase.current = t
      setNow(t)
      setState(reply.state)
      setOffline(false)
      if (automatic && old && current && old.code === current.code) {
        const was = old.personal,
          is = current.personal
        let tip = ''
        if (old.status !== current.status) {
          if (current.status === 'running')
            tip = old.status === 'paused' ? '游戏继续！' : '游戏开始，出发吧！'
          if (current.status === 'paused') tip = '导演暂停了游戏'
          if (current.status === 'ready') tip = '起点已分配，请前往自己的起点'
        } else if (is && was) {
          if (is.clues.length > was.clues.length) tip = '收到新线索，快去看看！'
          if (is.tasks.length > was.tasks.length) tip = '收到新任务，打开任务手册查看'
          if (is.tasks.some((x) => x.returned && !was.tasks.find((y) => y.id === x.id)?.returned))
            tip = '有任务需要重新完成'
          const mine = (r: RoomView) => r.players.find((p) => p.id === reply.state.me.id)?.team
          const size = (r: RoomView) => r.players.filter((p) => p.team === mine(r)).length
          if (size(current) > size(old)) {
            tip = '有新伙伴汇合啦！'
            setPanel((p) => (p?.key === 'meet' ? null : p))
          }
        }
        if (tip) {
          notify(tip)
          if (localStorage.getItem('reunion.sound') !== 'off') chime()
        }
      }
      if (old && old.code !== current?.code) {
        close()
        setDestination({ place: 'city' })
      }
      if (
        current &&
        over(current.status) &&
        old &&
        !over(old.status) &&
        old.code === current.code &&
        current.personal
      ) {
        if (cancelledBeforeStart(current)) close()
        else open('summary')
      }
      if (!latest.current && invite && (!current || current.demo || over(current.status)))
        open(reply.state.guest ? 'auth' : 'join', 'join')
      latest.current = reply.state
      if (reply.message) notify(reply.message)
    },
    [open, close, notify],
  )
  const refresh = useCallback(async () => {
    if (refreshing.current || locked.current) return
    refreshing.current = true
    const seq = epoch.current
    try {
      const result = await send(token.current ? 'state' : 'guest', token.current)
      if (seq === epoch.current) apply(result, true)
    } catch (err) {
      if (seq !== epoch.current) return
      if (err instanceof RequestError && err.code === 401) {
        sessionStorage.removeItem(storageKey)
        token.current = ''
        close()
        setState(null)
        latest.current = null
        notify('登录已过期，请重新登录', true)
      } else setOffline(true)
    } finally {
      refreshing.current = false
    }
  }, [apply, notify, close])
  useEffect(() => {
    void refresh()
    const poll = window.setInterval(() => {
      if (!document.hidden) void refresh()
    }, 1800)
    const timer = window.setInterval(() => setNow(Date.now()), 500)
    const visible = () => {
      if (!document.hidden) void refresh()
    }
    window.addEventListener('online', visible)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.clearInterval(poll)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('online', visible)
    }
  }, [refresh])
  const act = useCallback(
    async (op: string, data: Fields = {}): Promise<Reply | null> => {
      if (locked.current) return null
      locked.current = true
      epoch.current++
      setBusy(true)
      try {
        const reply = await send(op, token.current, { ...data, room: latest.current?.room?.code ?? null })
        apply(reply, false)
        return reply
      } catch (err) {
        if (err instanceof RequestError) notify(err.message, true)
        else {
          setOffline(true)
          notify('暂时连不上服务，正在重新连接', true)
        }
        return null
      } finally {
        locked.current = false
        setBusy(false)
      }
    },
    [apply, notify],
  )
  const room = state?.room
  const elapsed = room
    ? Math.min(
        room.rules.duration * mm,
        room.elapsed + (room.status === 'running' ? Math.max(0, now - clockBase.current) : 0),
      )
    : 0
  return {
    state,
    elapsed,
    busy,
    offline,
    act,
    panel,
    destination,
    locate,
    open,
    close,
    toast,
    notify,
    refresh,
    sound,
    toggleSound,
    now,
  }
}

type Session = ReturnType<typeof useController>
const Context = createContext<Session | null>(null)
export function Provider({ children }: { children: React.ReactNode }) {
  const controller = useController()
  return <Context.Provider value={controller}>{children}</Context.Provider>
}
export function useSession() {
  return useContext(Context)!
}
export function useGame() {
  const api = useSession()
  const state = api.state!
  const room = state.room!
  return { ...api, state, room, me: state.me }
}
export function usePlayer() {
  const api = useGame()
  const mine = api.room.players.find((p) => p.id === api.me.id)!
  const team = api.room.players.filter((p) => p.team === mine.team)
  const personal = api.room.personal!
  const tasks = personal.tasks.filter((t) => t.doneAt === undefined)
  return {
    ...api,
    team,
    personal,
    tasks,
    currentTask: tasks.find((t) => t.submittedAt === undefined) ?? tasks[0],
  }
}
