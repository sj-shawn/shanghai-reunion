import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { GameStore } from './store'
import { fields, GameError, requireGame } from './validate'

const mime: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
}
function json(res: ServerResponse, body: unknown, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}
async function read(req: IncomingMessage) {
  requireGame(req.headers['content-type']?.split(';')[0] === 'application/json', '仅支持 JSON 格式', 415)
  const chunks: Buffer[] = []
  let total = 0
  for await (const bytes of req) {
    total += bytes.length
    requireGame(total <= 65_536, '内容太长', 413)
    chunks.push(bytes)
  }
  try {
    return fields(JSON.parse(Buffer.concat(chunks).toString()))
  } catch {
    throw new GameError('请求内容有误')
  }
}
export function gameServer(store: GameStore, root: string, dev = false) {
  root = resolve(root)
  const buckets = new Map<string, { count: number; until: number }>()
  function guard(key: string, max: number) {
    const now = Date.now()
    let bucket = buckets.get(key)
    if (!bucket || bucket.until <= now) {
      bucket = { count: 0, until: now + 60_000 }
      buckets.set(key, bucket)
    }
    requireGame(++bucket.count <= max, '操作过于频繁，请稍后重试', 429)
  }
  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    )
    try {
      const path = new URL(req.url || '/', 'http://localhost').pathname
      if (path === '/api/health' && req.method === 'GET') return json(res, { app: 'shanghai-reunion' })
      if (path === '/api') {
        requireGame(req.method === 'POST', '请使用 POST', 405)
        const origin = req.headers.origin
        requireGame(
          !origin ||
            origin === 'http://' + req.headers.host ||
            origin === 'https://' + req.headers.host ||
            (dev && /^http:\/\/(localhost|127\.0\.0\.1):517\d$/.test(origin)),
          '来源错误',
          403,
        )
        const token = req.headers.authorization?.replace(/^Bearer /, '') || ''
        const data = await read(req)
        const ip = req.socket.remoteAddress ?? 'local'
        if (data.op === 'guest' || data.op === 'login' || data.op === 'register') guard(ip + ':auth', 60)
        else if (data.op === 'meet' || data.op === 'join') guard(ip + ':attempt', 35)
        else if (data.op !== 'state') guard(ip + ':action', 500)
        return json(res, await store.request(token, data))
      }
      requireGame(req.method === 'GET' || req.method === 'HEAD', '不支持的请求', 405)
      const file = resolve(root, path === '/' ? 'index.html' : '.' + path)
      const type = mime[extname(file)]
      requireGame(
        file.startsWith(root + sep) &&
          type &&
          (await stat(file).then(
            (s) => s.isFile(),
            () => false,
          )),
        '页面不存在',
        404,
      )
      res.setHeader(
        'Cache-Control',
        path.startsWith('/assets/') ? 'public,max-age=31536000,immutable' : 'no-cache',
      )
      res.setHeader('Content-Type', type)
      const zipped =
        path.startsWith('/atlas/') &&
        path.endsWith('.json') &&
        /\bgzip\b/.test(req.headers['accept-encoding'] || '') &&
        (await stat(file + '.gz').then(
          (s) => s.isFile(),
          () => false,
        ))
      if (path.startsWith('/atlas/')) res.setHeader('Vary', 'Accept-Encoding')
      if (zipped) res.setHeader('Content-Encoding', 'gzip')
      if (req.method === 'HEAD') res.end()
      else res.end(await readFile(zipped ? file + '.gz' : file))
    } catch (err) {
      if (err instanceof GameError) return json(res, { error: err.message }, err.status)
      console.error(err)
      json(res, { error: '服务暂时不可用，请稍后再试' }, 500)
    }
  })
  let lastClean = 0
  const timer = setInterval(() => {
    const now = Date.now()
    try {
      store.tick(now)
      if (now - lastClean >= 600_000) {
        store.clean(now)
        for (const [key, value] of buckets) if (value.until < now) buckets.delete(key)
        lastClean = now
      }
    } catch (err) {
      console.error('定时发布失败，下次将重试', err)
    }
  }, 500).unref()
  server.on('close', () => clearInterval(timer))
  return server
}
