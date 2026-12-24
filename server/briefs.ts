import type { Brief, PlanStep, Site } from '../shared/domain'
import { site, districtNames } from '../shared/domain'

export const demoTasks: Brief[] = [
  {
    title: '寻味小笼包',
    text: '前往豫园，找到一家小笼包店，向店主打听伙伴的下落。',
    place: 'yu',
    icon: 'food',
  },
  {
    title: '弄堂里的老上海',
    text: '寻找像轮船一样的红砖大楼，观察它的转角，把轮廓画给随行导演看。',
    place: 'wukang',
    icon: 'camera',
  },
  {
    title: '藏在桥边的线索',
    text: '在外白渡桥附近找一找交错的钢架，数出三个三角形。',
    place: 'bridge',
    icon: 'map',
  },
]
export const fieldTasks: Brief[] = [
  { title: '街角问路', text: '找一块附近的路牌，把两条相交的路名读给跟拍导演听。', icon: 'map' },
  { title: '上海的味道', text: '在附近的小吃店找一种上海点心，记下名称和标价。无需购买。', icon: 'food' },
  { title: '城市取景框', text: '挑一个能代表所在街区的街景，带跟拍导演拍下 10 秒的空镜。', icon: 'camera' },
  {
    title: '零钱挑战',
    text: '从附近的菜单中挑出两样总价不超过 20 元的食物，向镜头报出总价。无需购买。',
    icon: 'wallet',
  },
  { title: '记忆速写', text: '观察一栋有特色的建筑，在纸上画出门窗和屋顶的大致形状。', icon: 'memo' },
  { title: '一分钟的声音', text: '在适合停留的地方静听一分钟，说出三种不同的城市声音。', icon: 'timer' },
  {
    title: '寻找同色',
    text: '在街景里找出三件和你游戏头像背景同色的物品，依次指给跟拍导演看。',
    icon: 'bag',
  },
  { title: '老城新景', text: '找一处新旧建筑同框的地方，向镜头讲讲你注意到的不同。', icon: 'camera' },
]
// The guided first round is a short route. Replays use the actual city-wide draw.
export function replayTask(place: Site, step: number): Brief {
  const p = site(place)!
  const area = districtNames[p.district]
  if (step === 0)
    return {
      place,
      title: '起点侦察',
      text: '从' + area + '的' + p.name + '出发。找出一处让伙伴一眼就能认出这里的细节，向跟拍导演描述它。',
      icon: 'camera',
    }
  if (step === 1)
    return {
      place,
      title: '下一站的暗号',
      text: '前往' + area + '的' + p.name + '。找一处适合碰面的标记，想一句不含地名的提示。',
      icon: 'map',
    }
  return {
    place,
    title: '街景明信片',
    text: '去' + area + '的' + p.name + '寻找下一位伙伴。选一个能代表这里的景物，画在随身的纸上。',
    icon: 'memo',
  }
}
const areas: Record<Site, string> = {
  people: '黄浦区的城市广场',
  bund: '黄浦江西岸',
  yu: '老城厢的园林商圈',
  pudong: '浦东的高楼之间',
  river: '黄浦江东岸的步行道',
  lane: '黄浦区的石库门街区',
  bridge: '苏州河汇入黄浦江的地方',
  wukang: '徐汇区的梧桐树下',
}

export function meetingHint(goal: Site, n: number): Brief {
  const s = site(goal)!
  if (n === 0)
    return {
      title: '共同的方向',
      text: '节目组为大家选了一处汇合点。它在' + (areas[goal] ?? districtNames[s.district]) + '。',
      icon: 'mail',
    }
  if (n === 1) return { title: '汇合点的特征', text: '大家要找的地方，就在' + s.hint + '。', icon: 'map' }
  return {
    title: '汇合点揭晓',
    text: '共同汇合点是' + s.name + '。以导演指定的现场标记为准，碰面后互验汇合码。',
    place: goal,
    icon: 'map',
  }
}

export function programSteps(goal: Site, seconds: number, demoPlayer?: string): PlanStep[] {
  // Keep the last part of a real round free for the actual rendezvous.
  const offset = (part: number) => Math.round((seconds * part) / 100) * 1000
  const fixed = { target: demoPlayer ?? 'all', review: false }
  const cue = (index: number, part: number): PlanStep => ({
    ...fixed,
    ...meetingHint(goal, index),
    kind: 'clue',
    offset: offset(part),
  })
  const reveal = cue(2, demoPlayer ? 88 : 68)
  if (demoPlayer) reveal.text = '去' + site(goal)!.name + '找伙伴吧。点地图上的地名，再选「在这里找人」。'
  return [
    cue(0, 10),
    {
      ...fixed,
      kind: 'task',
      icon: 'camera',
      title: '街角定格',
      text: '挑一个最能代表这条街的细节，给跟拍导演指一指。完成后可以领取一条伙伴线索。',
      offset: offset(demoPlayer ? 23 : 18),
      lastOffset: offset(demoPlayer ? 32 : 25),
    },
    cue(1, demoPlayer ? 47 : 36),
    {
      ...fixed,
      kind: 'task',
      icon: 'map',
      title: '下一站猜想',
      text: '根据前两条提示，说出你猜的汇合点和一个理由。猜错也能领取线索。',
      offset: offset(demoPlayer ? 60 : 47),
      lastOffset: offset(demoPlayer ? 72 : 55),
    },
    reveal,
  ]
}
