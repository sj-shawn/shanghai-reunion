import { createRoot } from 'react-dom/client'
import { RefreshCw, WifiOff } from 'lucide-react'
import { cancelledBeforeStart, cash, modes, titleOf, type Site } from '../shared/domain'
import { Dashboard, Header } from './Dashboard'
import { BrowsePlaces } from './PlacePicker'
import { AutoSettings, CreateRoom, Director, PlanPreview, Publish } from './Director'
import { Bag, CashBook, ClueDetail, Journal, PlaceDialog, Roster, Summary, TaskDetail } from './Journal'
import { Account, Auth, Character, Guide, JoinRoom, Lobby, Meeting, RoomChoices, Waiting } from './People'
import { Provider, useSession, type Panel } from './session'
import { Art, Button, Confirm, Dialog, Toast } from './ui'
import './base.css'
import './map.css'
import './panels.css'
import './atlas.css'

function Overlay({ panel }: { panel: Panel }) {
  const { state, act, open, close } = useSession()
  const room = state!.room
  const id = panel.id
  const thenClose = async (op: string, fields = {}) => {
    if (await act(op, fields)) close()
  }
  switch (panel.key) {
    case 'guide':
      return <Guide />
    case 'auth':
      return <Auth intent={id} />
    case 'profile':
      return <Character />
    case 'account':
      return <Account />
    case 'rooms':
      return (
        <Dialog title="房间大厅" art="map">
          <RoomChoices mini />
        </Dialog>
      )
    case 'join':
      return <JoinRoom />
    case 'create':
      return <CreateRoom />
    case 'logout':
      return (
        <Confirm
          title="退出登录？"
          body="本窗口将返回游客试玩。真人局仍会继续，重新登录即可回到房间。"
          ok="退出登录"
          action={() => thenClose('logout')}
        />
      )
    case 'leave':
      return (
        <Confirm
          title="退出房间？"
          body="你将返回房间大厅。已结束的对局退出后无法再从大厅打开。"
          ok="退出房间"
          action={() => thenClose('leave')}
        />
      )
    case 'restart':
      return (
        <Confirm
          title="重新试玩？"
          body="保留你的形象，从全上海 16 区的推荐地标重新抽取 4 个不同区的起点。计时、现金和任务将重置。"
          ok="重新试玩"
          action={() => thenClose('demo')}
        />
      )
  }
  if (!room) return null
  if (room.control)
    switch (panel.key) {
      case 'director':
        return room.demo ? <Director /> : null
      case 'post':
        return <Publish initial={id} />
      case 'plan':
        return <PlanPreview />
      case 'withdraw':
        return (
          <Confirm
            title="撤回推荐排期？"
            danger
            ok="撤回剩余排期"
            body={
              '只撤回尚未发出的推荐内容，包括修改过的条目。单独安排的内容会保留。' +
              (room.control.restoreMode
                ? '发布设置将恢复为「' + modes[room.control.restoreMode] + '」。'
                : '')
            }
            action={async () => {
              if (await act('dropPlan')) {
                if (room.demo) open('director')
                else close()
              }
            }}
          />
        )
      case 'redraw':
        return (
          <Confirm
            title="撤回起点与推荐排期？"
            danger
            ok="确认撤回"
            body="更换汇合点后，旧线索将不再适用。此次会同时撤回推荐排期，保留单独安排的内容。"
            action={() => thenClose('unassign', { discardPlan: true })}
          />
        )
      case 'auto':
        return <AutoSettings />
      case 'remove':
        return (
          <Confirm
            danger
            title="移出玩家？"
            body={'玩家「' + titleOf(id!, room.players) + '」将离开房间，给该玩家单独安排的内容也会被取消。'}
            ok="确认移出"
            action={() => thenClose('remove', { id })}
          />
        )
      case 'end':
        return (
          <Confirm
            danger
            title="确定结束本局？"
            body="所有玩家将进入结算，未发布的任务和线索将停止发送。本局无法恢复。"
            ok="结束本局"
            action={() => thenClose('end')}
          />
        )
    }
  if (!room.personal) return null
  switch (panel.key) {
    case 'tasks':
    case 'clues':
      return <Journal kind={panel.key} />
    case 'task':
      return <TaskDetail id={id!} />
    case 'clue':
      return <ClueDetail id={id!} />
    case 'place':
      return <PlaceDialog id={id as Site} />
    case 'browse':
      return <BrowsePlaces region={id} />
    case 'meet':
      return <Meeting />
    case 'roster':
      return <Roster />
    case 'bag':
      return <Bag />
    case 'cash':
      return <CashBook />
    case 'spent':
      return (
        <Confirm
          title="撤销这笔支出？"
          body={'将 ¥' + cash(room.personal.expenses[0]?.amount ?? 0) + ' 还原到现金余额。'}
          ok="确认撤销"
          action={async () => {
            if (await act('undo', { id })) open('cash')
          }}
        />
      )
    case 'summary':
      return <Summary />
    default:
      return null
  }
}
function App() {
  const { state, panel, offline, refresh } = useSession()
  if (!state)
    return (
      <div className="startup">
        <Art name="mascot" />
        <h2>{offline ? '暂时连不上游戏服务' : '正在打开上海站…'}</h2>
        {offline && (
          <>
            <p>请检查游戏服务是否已启动，页面会自动重连。</p>
            <Button onClick={refresh}>
              <RefreshCw />
              重试
            </Button>
          </>
        )}
      </div>
    )
  const { room } = state
  return (
    <>
      <Header />
      {!room ? (
        <Lobby />
      ) : room.demo || room.personal ? (
        ['lobby', 'ready'].includes(room.status) || cancelledBeforeStart(room) ? (
          <Waiting />
        ) : (
          <Dashboard />
        )
      ) : (
        <Director />
      )}
      {offline && (
        <span role="status" className="offline">
          <WifiOff />
          连接已断开，正在重连…
        </span>
      )}
      {panel ? <Overlay key={panel.key + '-' + panel.id} panel={panel} /> : <Toast />}
    </>
  )
}
createRoot(document.getElementById('root')!).render(
  <Provider>
    <App />
  </Provider>,
)
