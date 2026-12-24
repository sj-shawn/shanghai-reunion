import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const out = resolve('.tmp/code-nex/browser')
mkdirSync(out, { recursive: true })
const data = mkdtempSync(out + '/db-')
const probe = createServer()
probe.listen(0, '127.0.0.1')
await once(probe, 'listening')
const port = probe.address().port
await new Promise((r) => probe.close(r))
const url = 'http://127.0.0.1:' + port
let server
async function startServer() {
  server = spawn(process.execPath, [resolve(process.env.TEST_APP || '.', 'dist/server.mjs')], {
    windowsHide: true,
    env: { ...process.env, PORT: String(port), GAME_DATA: data },
  })
  server.stderr.on('data', (d) => process.stderr.write(d))
  for (let tries = 0; tries < 60; tries++) {
    if (
      await fetch(url + '/api/health').then(
        (r) => r.ok,
        () => false,
      )
    )
      return
    await delay(100)
  }
  throw Error('Local test app failed to start')
}
async function stopServer() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  const exited = once(server, 'exit')
  server.kill()
  await exited
}
const errors = [],
  events = [],
  pages = []
let simulatedOutage = false
const expectedServiceDrops = []
const record = (name) => {
  console.log('✓ ' + name)
  events.push(name)
}
let browser
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' })
const click = (page, name) => button(page, name).click()
const text = (page, name) => page.getByText(name, { exact: true }).first().waitFor()
const close = (page) => click(page, '关闭')
const modal = (page) => page.getByRole('dialog')
async function shot(page, name, wait = 240) {
  await page.evaluate(() => document.fonts.ready)
  await delay(wait)
  await page.screenshot({
    path: out + '/' + name + '.png',
    animations: 'disabled',
    fullPage: !(await modal(page).last().isVisible()),
  })
}
async function pageFor(tag, width = 1366, height = 768, route = '') {
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: 'reduce',
    locale: 'zh-CN',
  })
  observe(page, tag)
  await page.goto(url + route)
  await page.locator('.game-grid').waitFor()
  return page
}
function observe(page, tag) {
  page.setDefaultTimeout(7000)
  pages.push({ tag, page })
  page.on('pageerror', (err) => errors.push(tag + ': ' + err.message))
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    if (simulatedOutage && /net::ERR_CONNECTION_(REFUSED|RESET)|net::ERR_EMPTY_RESPONSE/.test(msg.text())) {
      expectedServiceDrops.push(tag)
    } else errors.push(tag + ': ' + msg.text())
  })
  page.on('response', async (res) => {
    if (!res.ok() && res.url().endsWith('/api'))
      console.log(tag + ' /api ' + res.status() + ' ' + (await res.text().catch(() => '')))
  })
}
async function register(page, username, name) {
  if (!(await modal(page).isVisible())) await click(page, '登录或注册')
  await click(modal(page), '注册')
  await page.locator('input[name="username"]').fill(username)
  await page.locator('input[name="name"]').fill(name)
  if (name === '小七') await click(page, '星星发卡')
  await page.locator('input[name="password"]').fill('rehearsal-password')
  await click(page, '注册并进入')
}
async function solo() {
  const p = await pageFor('solo', 1440, 900)
  await shot(p, 'map')
  await click(p, '经典手绘')
  assert.equal(await p.locator('.location').count(), 8)
  await click(p, '放大一级')
  await p.locator('.zoomed').waitFor()
  await click(p, '恢复全图')
  await click(p, '定位到我的报到点')
  await click(p, '恢复全图')
  await click(p, '放大地图视图')
  await p.locator('.city.big').waitFor()
  await p.keyboard.press('Escape')
  assert.equal(await p.locator('.city.big').count(), 0)
  await click(p, '玩法帮助')
  await shot(p, 'guide')
  await click(p, '知道了')
  await click(p, '关闭提示音')
  await click(p, '开启提示音')
  record('Map controls, help and sound')
  await click(p, '编辑我的形象')
  await shot(p, 'character')
  await p.getByLabel('昵称', { exact: true }).fill('喵小鱼')
  await click(p, '红帽女孩')
  await click(p, '配饰')
  await click(p, '小花')
  await click(p, '衣服')
  await click(p, '海蓝')
  await click(p, '底色')
  await click(p, '底色 4')
  await shot(p, 'character-edited')
  await click(p, '保存形象')
  await text(p, '喵小鱼')
  await p.reload()
  await text(p, '喵小鱼')
  assert.equal(await p.locator('.headshot .deco-3').count(), 1)
  record('Character saved and retained after reload')
  await click(p, '我的背包')
  await click(p, /现金账本/)
  await p.getByLabel(/支出金额/).fill('7.50')
  await p.getByLabel(/备注/).fill('车票')
  await click(p, '记一笔支出')
  await text(p, '¥ 92.50')
  await shot(p, 'ledger')
  await click(p, '撤销')
  await click(p, '确认撤销')
  await text(p, '¥ 100')
  await close(p)
  record('Spend cash and undo')
  await click(p, '任务手册')
  await click(p, /寻味小笼包/)
  await shot(p, 'mission')
  await click(p, '前往豫园')
  await shot(p, 'place')
  await click(p, '在这里找人')
  await click(p, '完成任务，领取线索')
  await text(p, '线索详情')
  await shot(p, 'clue')
  await close(p)
  await click(p, /^线索簿/)
  await click(p, '全部已读')
  await modal(p).getByText('全部已读').waitFor({ state: 'hidden' })
  await close(p)
  record('Task, location visit, reward and journal read status')
  await click(p, '导演台')
  await shot(p, 'demo-director')
  await click(p, '暂停试玩')
  await text(p, '继续试玩')
  await close(p)
  const first = await p.getByRole('timer').innerText()
  await delay(1250)
  assert.equal(await p.getByRole('timer').innerText(), first)
  await click(p, '去继续')
  await click(p, '继续试玩')
  await click(p, '发布线索')
  await click(p, '茶楼倒影')
  await click(p, '立即发布')
  await text(p, '试玩导演台')
  await close(p)
  await click(p, /最新线索/)
  await text(p, '茶楼倒影')
  await close(p)
  record('Pause and release custom clue in demo')
  await click(p, '恢复全图')
  await click(p, '经典手绘')
  for (const name of ['武康大楼', '外滩', '陆家嘴']) {
    await click(p, new RegExp('^' + name))
    await click(p, '在这里找人')
    if (name === '武康大楼') {
      await text(p, '任务详情')
      await close(p)
    }
  }
  await text(p, '全员汇合！')
  const downloading = p.waitForEvent('download')
  await click(p, '保存汇合纪念卡')
  const photo = await downloading
  await photo.saveAs(out + '/postcard.png')
  const png = readFileSync(out + '/postcard.png')
  assert.equal(png.readUInt32BE(16), 2022)
  assert.equal(png.readUInt32BE(20), 1000)
  assert.ok(png.length > 150000)
  record('Downloaded the personalized illustrated victory card')
  await shot(p, 'win')
  await click(p, '再玩一次')
  await click(p, '重新试玩')
  await p.locator('.game-grid').waitFor()
  await p.locator('.partner.met').nth(1).waitFor({ state: 'detached' })
  await p.locator('.partner.met').first().waitFor()
  assert.equal(await p.locator('.partner.met').count(), 1)
  record('Solo four-player reunion and restart')
  await p.close()
}
async function live() {
  const d = await pageFor('director')
  await register(d, 'crew-one', '场记')
  await click(d, '创建真人局')
  await click(d, '随机间隔')
  await shot(d, 'create')
  await click(d, '创建房间')
  await d.locator('.invite-number').waitFor()
  const code = await d.locator('.invite-number').innerText()
  assert.match(code, /^\d{6}$/)
  const popup = d.context().waitForEvent('page')
  await d.getByRole('link', { name: '在本机打开玩家窗口' }).click()
  const a = await popup
  observe(a, 'one')
  await a.setViewportSize({ width: 1280, height: 800 })
  await a.getByText('登录后加入真人局').waitFor()
  assert.notEqual(
    await a.evaluate(() => sessionStorage.getItem('reunion.session.v1')),
    await d.evaluate(() => sessionStorage.getItem('reunion.session.v1')),
  )
  await register(a, 'runner-one', '秋秋')
  assert.equal(await a.locator('input.digits').inputValue(), code)
  await click(a, '加入房间')
  const b = await pageFor('two', 390, 844)
  await register(b, 'runner-two', '小七')
  await click(b, '加入真人局')
  await b.locator('input.digits').fill(code)
  await click(b, '加入房间')
  await text(a, '小七')
  await text(d, '小七')
  await shot(d, 'director-lobby')
  await shot(b, 'mobile-waiting')
  await click(d, '共同汇合点')
  await click(d, '外滩 · 黄浦区')
  await click(d, '随机分配起点')
  await button(a, '我已到达起点').waitFor()
  await button(b, '我已到达起点').waitFor()
  assert.notEqual(await a.locator('.waiting h1').innerText(), await b.locator('.waiting h1').innerText())
  await shot(a, 'assigned')
  await click(a, '我已到达起点')
  await click(b, '我已到达起点')
  await click(d, '发布线索')
  await click(d, '江畔钟声')
  await d.getByLabel('开局后分钟').fill('0')
  await d.getByLabel('开局后秒').fill('3')
  await click(d, '加入发布计划')
  await d.locator('summary').waitFor()
  await click(d, '开始游戏')
  await a.locator('.game-grid').waitFor()
  await b.locator('.game-grid').waitFor()
  assert.equal(await a.getByText('导演台').count(), 0)
  record('Independent registered accounts, invite link, draw and start')
  await a
    .locator('.dispatch-copy')
    .getByText(/有伙伴听见了/)
    .waitFor()
  await b
    .locator('.dispatch-copy')
    .getByText(/有伙伴听见了/)
    .waitFor()
  await click(d, '暂停游戏')
  await text(a, '已暂停 · 计时和发布已暂停')
  await click(d, '继续游戏')
  await a.locator('.paused-bar').waitFor({ state: 'hidden' })
  await click(d, '发布任务')
  await click(d, '街头寻声')
  await d.getByLabel(/接收对象/).selectOption({ label: '秋秋' })
  await d.getByRole('checkbox').check()
  await shot(d, 'publish')
  await click(d, '立即发布')
  await text(a, '街头寻声')
  await click(a, '查看任务')
  await a.getByRole('checkbox').check()
  await click(a, '提交导演审核')
  await text(a, '待审核')
  await shot(a, 'submitted')
  await close(a)
  await click(d, /任务审核/)
  await text(d, '街头寻声')
  await shot(d, 'review')
  await click(d, '通过')
  await click(b, '任务手册')
  assert.equal(await modal(b).getByText('街头寻声').count(), 0)
  await close(b)
  await click(a, /^线索簿/)
  await modal(a)
    .getByText(/任务奖励/)
    .first()
    .waitFor()
  await close(a)
  record('Timed broadcast, private assignment, pause, director approval and reward')
  await click(d, '发布线索')
  await click(d, '红砖转角')
  await click(d, '随机')
  await shot(d, 'random')
  await click(d, '加入发布计划')
  await d.locator('.queue-entry summary').click()
  await click(d, '取消发布')
  await d.locator('.queue-entry').waitFor({ state: 'hidden' })
  await click(d, /随机间隔/)
  await click(d, '仅手动')
  await click(d, '保存设置')
  await button(d, /仅手动/).waitFor()
  await shot(d, 'director')
  record('Random window, cancellation and switching to manual control')
  await click(d, '暂停游戏')
  await text(a, '已暂停 · 计时和发布已暂停')
  simulatedOutage = true
  await stopServer()
  await a.locator('.offline').waitFor()
  assert.ok(expectedServiceDrops.length > 0)
  await startServer()
  await a.locator('.offline').waitFor({ state: 'hidden' })
  simulatedOutage = false
  await a.reload()
  await text(a, '已暂停 · 计时和发布已暂停')
  await click(d, '继续游戏')
  await a.locator('.paused-bar').waitFor({ state: 'hidden' })
  await click(b, '账号与形象')
  await click(b, '退出登录')
  await click(modal(b), '退出登录')
  await click(b, '登录或注册')
  await b.locator('input[name="username"]').fill('runner-two')
  await b.locator('input[name="password"]').fill('rehearsal-password')
  await modal(b).locator('button[type="submit"]').click()
  await b.locator('.id-lines').getByText('小七', { exact: true }).waitFor()
  await b.getByText(code, { exact: true }).waitFor({ state: 'attached' })
  record('Production server restart, session recovery, logout and login')
  await click(a, '确认汇合')
  await click(a, '生成汇合码')
  const ticket = await a.locator('.code-ticket strong').innerText()
  await shot(a, 'ticket')
  await click(b, '确认汇合')
  await b.locator('input.digits').fill(ticket)
  await click(b, '确认组队')
  await text(b, '全员汇合！')
  await text(a, '全员汇合！')
  await text(d, '全员汇合')
  await button(b, '保存汇合纪念卡').waitFor()
  await shot(b, 'mobile-win')
  await click(d, '现场记录')
  const download = d.waitForEvent('download')
  await click(d, '导出记录')
  const file = await download
  const report = JSON.parse(readFileSync(await file.path(), 'utf8'))
  assert.equal(report.players.length, 2)
  assert.equal(report.status, '全员汇合')
  record('One-time in-person code, synchronized win and export')
  await click(d, '返回房间大厅')
  await click(d, '创建真人局')
  await click(d, '创建房间')
  const secondCode = await d.locator('.invite-number').innerText()
  await click(modal(a), '房间大厅')
  await click(a, '加入真人局')
  await a.locator('input.digits').fill(secondCode)
  await click(a, '加入房间')
  await text(a, '等待导演分配起点')
  await click(d, '结束本局')
  await click(modal(d), '结束本局')
  await text(a, '本次集合已取消')
  await click(a, '返回房间大厅')
  await button(a, '创建真人局').waitFor()
  record('New room after a win, pre-start cancellation and return to lobby')
  await Promise.all([a.close(), b.close(), d.close()])
}
async function eight() {
  // Exercise every occupied start and merge four pairs into two groups before the final union.
  const pool = ['people', 'bund', 'pudong', 'yu', 'wukang', 'river', 'lane', 'bridge']
  const names = ['上海小笼包爱好者', '柠檬汽水', '阿森', '梧桐', '海风', '小汤圆', '晴天', '糖糖']
  const password = 'eight-test-only'
  async function send(user, op, fields = {}) {
    const r = await fetch(url + '/api', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(user.token ? { Authorization: 'Bearer ' + user.token } : {}),
      },
      body: JSON.stringify({ op, room: user.room, ...fields }),
    })
    const reply = await r.json()
    assert.ok(r.ok, op + ' ' + (reply.error || r.status))
    if (reply.token) user.token = reply.token
    user.room = reply.state.room?.code
    return reply
  }
  const director = {}
  const members = names.map(() => ({}))
  await send(director, 'register', { username: 'crew-eight', name: '场务', password })
  await send(director, 'create', {
    rules: { pool, duration: 120, mode: 'manual', budget: 9999, interval: 10 },
  })
  await Promise.all(
    members.map((m, i) =>
      send(m, 'register', {
        username: 'p-eight-' + i,
        name: names[i],
        password,
        look: { face: i, badge: (i + 1) % 6, color: i % 6, outfit: (i + 2) % 6 },
      }),
    ),
  )
  for (const m of members) await send(m, 'join', { code: director.room })
  const assigned = await send(director, 'assign', { goal: 'bund' })
  assert.equal(new Set(assigned.state.room.players.map((p) => p.origin)).size, 8)
  const ready = await Promise.all(members.map((m) => send(m, 'arrive')))
  for (const result of ready) {
    assert.equal(result.state.room.control, undefined)
    assert.ok(result.state.room.players.every((p) => !p.where && p.balance === undefined))
  }
  await send(director, 'start')
  await send(members[0], 'spend', { amount: 1, kind: '交通' })
  await send(members[0], 'checkin', { place: 'bridge' })
  await send(director, 'publish', {
    kind: 'task',
    target: 'all',
    timing: 'now',
    place: 'lane',
    title: '沿着记忆中的梧桐树寻找老上海的故事',
    text: '看看路边有没有带有石库门元素的老建筑，与跟拍导演说说你观察到的细节。'.repeat(4),
  })
  await send(director, 'publish', {
    kind: 'clue',
    target: 'all',
    timing: 'now',
    place: 'river',
    title: '黄浦江边的背影',
    text: '有人在对岸看到了熟悉的身影。',
  })
  const p = await pageFor('full', 1152, 648)
  await click(p, '登录或注册')
  await p.locator('input[name="username"]').fill('p-eight-0')
  await p.locator('input[name="password"]').fill(password)
  await modal(p).locator('button[type="submit"]').click()
  await p.locator('.id-lines').getByText('外白渡桥').waitFor()
  assert.equal(await p.locator('.partner').count(), 8)
  for (const [width, height] of [
    [1152, 648],
    [1920, 832],
    [1366, 768],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [320, 740],
  ]) {
    await p.setViewportSize({ width, height })
    await shot(p, 'eight-' + width)
    const layout = await p.evaluate(() => {
      const rect = (s) => document.querySelector(s).getBoundingClientRect()
      return {
        scroll: document.documentElement.scrollWidth - window.innerWidth,
        gap: rect('.wallet').left - rect('.id-lines>span').right,
        avatars: rect('.stats').bottom - rect('.partner-mark').bottom,
        details: rect('.mission-body').bottom - rect('.mission-body p').bottom,
        over: [...document.querySelectorAll('.stats,.mission,.dispatch,.stats-top,.header-wrap')]
          .filter((e) => e.scrollWidth > e.clientWidth + 3)
          .map((e) => e.className),
      }
    })
    assert.ok(
      layout.scroll === 0 &&
        layout.avatars > 5 &&
        layout.details >= -1 &&
        layout.gap >= 3 &&
        !layout.over.length,
      width + ' ' + JSON.stringify(layout),
    )
  }
  record('Eight distinct starts, simultaneous check-in, long names, full budget and private player views')
  await p.setViewportSize({ width: 1366, height: 768 })
  const merge = async (a, b) => {
    const { ticket } = await send(members[a], 'ticket')
    await send(members[b], 'meet', { code: ticket.code })
  }
  for (const [a, b] of [
    [1, 0],
    [2, 3],
    [4, 5],
    [6, 7],
    [0, 2],
    [4, 6],
    [0, 4],
  ])
    await merge(a, b)
  await text(p, '全员汇合！')
  await shot(p, 'eight-win')
  const down = p.waitForEvent('download')
  await click(p, '保存汇合纪念卡')
  await (await down).saveAs(out + '/eight-card.png')
  const final = await send(director, 'state')
  assert.equal(final.state.room.status, 'won')
  assert.equal(new Set(final.state.room.players.map((player) => player.team)).size, 1)
  assert.equal(readFileSync(out + '/eight-card.png').readUInt32BE(16), 2022)
  record('Four pairings, two groups and all eight in one team with an exported card')
  await p.close()
}
async function responsive() {
  const page = await pageFor('responsive')
  for (const [width, height] of [
    [1920, 1080],
    [1920, 832],
    [1536, 864],
    [1440, 900],
    [1366, 768],
    [1280, 720],
    [1152, 648],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [320, 740],
  ]) {
    await page.setViewportSize({ width, height })
    await shot(page, width + 'x' + height)
    const layout = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      clips: Array.from(document.querySelectorAll('header,.stats,.mission,.dispatch,.side'))
        .filter((e) => e.scrollHeight > e.clientHeight + 3 || e.scrollWidth > e.clientWidth + 3)
        .map((e) => e.className),
      misses: [...document.querySelectorAll('.region-badge strong')]
        .filter((e) => {
          const r = e.getBoundingClientRect()
          return !e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        })
        .map((x) => x.innerText),
    }))
    assert.equal(layout.width, width, JSON.stringify(layout))
    assert.deepEqual(layout.clips, [], width + ' ' + JSON.stringify(layout))
    assert.deepEqual(layout.misses, [], width + ' ' + JSON.stringify(layout))
    if (width > 960) assert.ok(layout.height <= height + 2, width + ' ' + JSON.stringify(layout))
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await click(page, '导演台')
  await click(page, '发布任务')
  await click(page, '随机')
  await shot(page, 'mobile-publish')
  assert.equal(
    await modal(page).evaluate(
      (el) => el.querySelector('.dialog-body').scrollWidth - el.querySelector('.dialog-body').clientWidth,
    ),
    0,
  )
  await close(page)
  await click(page, '编辑我的形象')
  await shot(page, 'mobile-editor')
  record('Eleven responsive layouts, marker hit tests and mobile dialogs')
  await page.close()
}
async function atlas() {
  const p = await pageFor('atlas', 1440, 900)
  const rows = await fetch(url + '/atlas/places.json').then((r) => r.json())
  const { names } = await fetch(url + '/atlas/overview.json').then((r) => r.json())
  await p.locator('.atlas-message').waitFor({ state: 'hidden' })
  assert.equal(names.length, 16)
  assert.equal(await p.locator('.region-badge').count(), 10)
  await click(p, '查看中心七区地图')
  await p.locator('.map-spot.self').waitFor()
  await p.locator('.map-spot.task').waitFor()
  await shot(p, 'central')
  await click(p, '恢复全图')
  await click(p, '查看崇明区地图')
  await button(p, /崇明区 · \d+ 处/).waitFor()
  await shot(p, 'islands')
  await click(p, '放大一级')
  const board = await p.locator('.atlas-map canvas').boundingBox()
  await p.mouse.move(board.x + board.width * 0.54, board.y + board.height * 0.57)
  await p.mouse.down()
  await p.mouse.move(board.x + board.width * 0.39, board.y + board.height * 0.61, { steps: 5 })
  await p.mouse.up()
  await p.mouse.wheel(0, -180)
  await click(p, '放大地图视图')
  await p.locator('.atlas-map.big').waitFor()
  await p.keyboard.press('Escape')
  await p.locator('.atlas-map.big').waitFor({ state: 'hidden' })
  await click(p, '恢复全图')
  await click(p, '查找地点')
  assert.equal(await p.locator('.districts button').count(), 16)
  await shot(p, 'district-index')
  const search = p.getByRole('searchbox', { name: '搜索地点' })
  await search.fill('zjjgz')
  await click(p, '在地图上查看朱家角古镇')
  await click(p, '朱家角古镇，已定位')
  await text(p, '青浦区 · 地图定位')
  await shot(p, 'custom-spot')
  await click(p, '青浦区 · 地图定位')
  await shot(p, 'street')
  await click(p, '查找地点')
  await search.fill('滴水湖')
  await p.getByLabel('地点类型').selectOption('metro')
  await button(p, '滴水湖地铁站 · 浦东新区').waitFor()
  assert.equal(await button(p, '滴水湖 · 浦东新区').count(), 0)
  await search.fill('完全没有的地方965')
  await text(p, '没有找到地点，请换个关键词或调整筛选范围。')
  await close(p)
  record('Overview, central districts, islands, streets, zoom, pan, pinyin, category and empty state')
  for (const [i, d] of names.entries()) {
    const target = rows.find(
      (r) => r[2] === i && r[6] === 1 && !['people', 'yu', 'wukang', 'bund', 'pudong'].includes(r[0]),
    )[1]
    await click(p, '查找地点')
    await click(p, d)
    await click(p, '查看本区地图')
    await click(p, new RegExp(d + ' · [0-9]+ 处'))
    await search.fill(target)
    await click(p, '在地图上查看' + target)
    await click(p, target + '，已定位')
    await click(p, '在这里找人')
    await p.locator('.id-lines').getByText(target, { exact: true }).waitFor()
    await button(p, target + '，我的位置').waitFor()
    await click(p, '恢复全图')
    await p
      .locator('.region-badge.current')
      .getByText(i >= 9 ? '中心七区' : d)
      .waitFor()
  }
  record('Search, select, center and check into a destination in each of the 16 districts')
  await p.setViewportSize({ width: 390, height: 844 })
  await click(p, '查找地点')
  await shot(p, 'district-mobile')
  await search.fill('横沙乡')
  await click(p, '在地图上查看横沙乡')
  await button(p, '横沙乡，已定位').waitFor()
  await shot(p, 'hengsha-mobile')
  await click(p, '恢复全图')
  await p.close()
}
async function plans() {
  const p = await pageFor('plans', 1366, 850)
  await click(p, '导演台')
  await click(p, '暂停试玩')
  await button(p, '继续试玩').waitFor()
  await click(p, '预览推荐排期')
  assert.equal(await p.locator('ol.steps>li').count(), 5)
  await shot(p, 'plan-preview')
  await click(p, '采用这 5 条排期')
  await text(p, '推荐排期 · 还剩 5 条')
  await p.locator('.queue-entry summary').nth(1).click()
  await click(p.locator('.queue-entry').nth(1), '修改排期')
  await p.getByLabel('标题', { exact: true }).fill('沿岸风景线')
  await click(p, '任务地点')
  await p.getByRole('searchbox', { name: '搜索地点' }).fill('滴水湖')
  await click(p, '滴水湖 · 浦东新区')
  await shot(p, 'edit-plan')
  await click(p, '保存排期')
  await text(p, '沿岸风景线')
  await click(p, '撤回推荐排期')
  await click(p, '撤回剩余排期')
  await button(p, '预览推荐排期').waitFor()
  assert.equal(await p.locator('.queue-entry').count(), 0)
  await close(p)
  record('Director preview, adopt, edit a scheduled task location and withdraw while paused')
  await p.close()
}
async function field() {
  const d = await pageFor('field-director', 1440, 920)
  await register(d, 'd-field', '现场导演')
  await click(d, '创建真人局')
  await click(d, '选择随机起点范围')
  await click(d, '清空')
  await click(d, '崇明区')
  await click(d, '选入本区 12 个推荐点')
  await button(d, '已选 12 处 · 1 区').waitFor()
  await click(d, '移除本区推荐点')
  await click(d, '返回')
  await click(d, '设置现场标记')
  const editor = d.getByRole('dialog', { name: '设置现场标记' })
  const searchRef = async (name, region) => {
    const input = d.getByRole('searchbox', { name: '搜索参照地点' })
    await input.fill(name)
    await d.locator('.map-references button').first().click()
    await editor.getByText(new RegExp(region + ' · 图钉尖端')).waitFor()
  }
  await searchRef('长兴岛郊野公园', '崇明区')
  const surface = editor.locator('canvas')
  await surface.focus()
  await d.keyboard.press('ArrowLeft')
  await editor.getByLabel('现场标记名称').fill('长兴岛一号旗')
  await shot(d, 'mark-spot')
  await click(d, '加入起点')
  await button(d, '已选 1 处 · 1 区').waitFor()
  await d.getByLabel('地点类型').selectOption('all')
  await click(d, '滴水湖 · 浦东新区')
  await button(d, '已选 2 处 · 2 区').waitFor()
  await shot(d, 'pool')
  await click(d, '确定范围')
  await click(d, '创建房间')
  const code = await d.locator('.invite-number').innerText()
  const a = await pageFor('field-a', 1270, 830),
    b = await pageFor('field-b', 390, 844)
  for (const [p, id, name] of [
    [a, 'a-field', '圆圆'],
    [b, 'b-field', '果果'],
  ]) {
    await register(p, id, name)
    await click(p, '加入真人局')
    await p.locator('input.digits').fill(code)
    await click(p, '加入房间')
    await text(p, '等待导演分配起点')
  }
  await text(d, '果果')
  await click(d, '共同汇合点')
  await click(d, '设置现场标记')
  await searchRef('朱家角古镇', '青浦区')
  await editor.getByLabel('现场标记名称').fill('石桥边汇合旗')
  await click(d, '使用标记')
  await click(d, '随机分配起点')
  await button(a, '我已到达起点').waitFor()
  await button(b, '我已到达起点').waitFor()
  assert.deepEqual(
    new Set(
      [await a.locator('.waiting h1').innerText(), await b.locator('.waiting h1').innerText()].map((name) =>
        name.trim(),
      ),
    ),
    new Set(['长兴岛一号旗', '滴水湖']),
  )
  await click(d, '查看玩家报到地图')
  await click(d, '定位玩家圆圆')
  await shot(d, 'cast-zoom')
  await click(d, '导演全市图')
  await shot(d, 'cast-map')
  await close(d)
  await click(a, '我已到达起点')
  await click(b, '我已到达起点')
  await click(d, '开始游戏')
  await a.locator('.game-grid').waitFor()
  await b.locator('.game-grid').waitFor()
  for (const p of [a, b]) {
    assert.equal(await button(p, '查看玩家报到地图').count(), 0)
    await click(p, '查找地点')
    await p.getByRole('searchbox').fill('石桥边汇合旗')
    await text(p, '没有找到地点，请换个关键词或调整筛选范围。')
    await close(p)
  }
  await click(d, '发布任务')
  await click(d, '街头寻声')
  await d.getByLabel('接收对象').selectOption({ label: '果果' })
  await click(d, '任务地点')
  await click(d, '石桥边汇合旗 · 青浦区')
  await click(d, '立即发布')
  await text(b, '街头寻声')
  await click(b, '查看任务')
  await click(b, '去报到 · 石桥边汇合旗')
  await click(b, '我已到达，现场报到')
  await text(b, '任务详情')
  await close(b)
  await button(b, '石桥边汇合旗，我的位置').waitFor()
  await shot(b, 'report-mobile')
  await click(d, '查看玩家报到地图')
  await click(d, '定位玩家果果')
  await text(d, '果果 · 石桥边汇合旗')
  await d.locator('.report-pin.chosen').waitFor()
  await shot(d, 'cast-final')
  await close(d)
  await click(a, '查找地点')
  await a.getByRole('searchbox').fill('石桥边汇合旗')
  await text(a, '没有找到地点，请换个关键词或调整筛选范围。')
  record(
    'Cast map and field markers on custom starts, hidden goal and private task, live report back to the director',
  )
  await Promise.all([a, b, d].map((p) => p.close()))
}
async function coverage() {
  const page = await pageFor('coverage')
  await page.evaluate(() => document.fonts.ready)
  await page.mouse.move(0, 0)
  const sizes = [
    [320, 740],
    [366, 810],
    [390, 844],
    [430, 960],
    [520, 935],
    [521, 930],
    [600, 930],
    [601, 920],
    [611, 940],
    [640, 900],
    [710, 955],
    [711, 999],
    [768, 1024],
    [960, 900],
    [961, 688],
    [1024, 768],
    [1152, 648],
    [1280, 720],
    [1366, 768],
    [1440, 900],
    [1536, 864],
    [1920, 1080],
    [1920, 832],
    [2560, 1440],
  ]
  const problems = []
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(() => {
      const canvas = document.querySelector('.atlas-map canvas')
      return (
        canvas.width === canvas.clientWidth &&
        canvas.height === canvas.clientHeight &&
        document.querySelectorAll('.region-badge').length === 10
      )
    })
    await delay(130)
    const issues = await page.evaluate(() => {
      const map = document.querySelector('.atlas-map').getBoundingClientRect()
      const boxes = [
        ...document.querySelectorAll('.region-badge strong,.map-tools,.map-top>*,.map-bottom>*,.osm-credit'),
      ].map((el) => ({ label: el.textContent || el.className, box: el.getBoundingClientRect() }))
      const issues = []
      for (const [i, { label, box: b }] of boxes.entries()) {
        if (
          b.left < map.left + 1 ||
          b.right > map.right - 1 ||
          b.top < map.top + 1 ||
          b.bottom > map.bottom - 1
        )
          issues.push('clipped ' + label)
        for (const item of boxes.slice(i + 1)) {
          const a = item.box,
            w = Math.min(a.right, b.right) - Math.max(a.left, b.left),
            h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
          if (w > 2 && h > 1)
            issues.push(label + ' overlaps ' + item.label + ' by ' + Math.round(w) + 'x' + Math.round(h))
        }
      }
      return issues
    })
    if (issues.length) {
      problems.push([width, height, issues])
      await shot(page, 'overlap-' + width)
    }
  }
  assert.deepEqual(problems, [], JSON.stringify(problems))
  await page.close()
  record('Atlas district labels, toolbar and credit clear in 24 viewport sizes')
}
async function landmarks() {
  const screens = [
    [320, 740],
    [366, 810],
    [390, 844],
    [520, 935],
    [521, 930],
    [600, 930],
    [611, 940],
    [640, 900],
    [711, 999],
    [768, 1024],
    [961, 688],
    [1024, 768],
    [1152, 648],
    [1280, 720],
    [1366, 768],
    [1440, 900],
    [1536, 864],
    [1920, 1080],
    [1920, 832],
    [2560, 1440],
  ]
  const sites = ['people', 'bund', 'pudong', 'yu', 'wukang', 'river', 'lane', 'bridge']
  for (const id of sites) {
    const p = await pageFor('map-' + id)
    await click(p, '经典手绘')
    await p.evaluate(() => document.fonts.ready)
    if (id !== 'people') {
      await p.locator('.loc-' + id).click()
      await click(p, '在这里找人')
      await p.locator('.loc-' + id + '.self').waitFor()
      if (await modal(p).isVisible()) await close(p)
    }
    await p.mouse.move(1, 1)
    for (const [width, height] of screens) {
      await p.setViewportSize({ width, height })
      // Allow both the viewport and size-container queries to finish layout.
      await delay(120)
      const problems = await p.evaluate(() => {
        const rect = (s) => document.querySelector(s).getBoundingClientRect()
        const map = rect('.city')
        const boxes = [
          ...document.querySelectorAll('.location-text,.marker,.map-tools,.map-top>*,.map-bottom>*'),
        ]
          .map((el) => ({
            group: el.closest('.location'),
            name: el.className,
            box: el.getBoundingClientRect(),
          }))
          .filter(({ box }) => box.width && box.height)
        const issues = []
        for (const [i, { group, name, box: b }] of boxes.entries()) {
          if (
            b.top < map.top + 2 ||
            b.bottom > map.bottom - 2 ||
            b.left < map.left + 2 ||
            b.right > map.right - 2
          )
            issues.push('outside ' + (group?.textContent || name))
          for (const other of boxes.slice(i + 1)) {
            if (group && group === other.group) continue
            const a = other.box
            if (
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
            )
              issues.push(
                (group?.textContent || name) + ' overlaps ' + (other.group?.textContent || other.name),
              )
          }
        }
        if (rect('.stats').bottom - rect('.partner-mark').bottom < 6)
          issues.push('partner badge outside panel')
        if (rect('.mission-body').bottom - rect('.mission-body p').bottom < -1)
          issues.push('task text outside panel')
        return issues
      })
      assert.deepEqual(problems, [], id + ' ' + width + 'x' + height + ' ' + JSON.stringify(problems))
    }
    await p.close()
  }
  record('All 8 landmark pins clear controls and labels at 20 viewport sizes (160 checks)')
}
try {
  await startServer()
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', headless: true })
  const scenarios = { solo, live, eight, responsive, landmarks, atlas, plans, field, coverage }
  for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(scenarios))
    await scenarios[name]()
  assert.deepEqual(errors, [])
  writeFileSync(
    out + '/result.json',
    JSON.stringify({ at: new Date().toISOString(), events, errors }, null, 2),
  )
} catch (err) {
  for (const { tag, page } of pages)
    if (!page.isClosed()) {
      await shot(page, 'failed-' + tag).catch(() => {})
      console.log(
        tag,
        (
          await page
            .locator('body')
            .innerText()
            .catch(() => '')
        ).slice(-400),
      )
    }
  console.error(errors)
  throw err
} finally {
  await browser?.close()
  await stopServer()
}
