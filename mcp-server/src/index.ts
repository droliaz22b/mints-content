import { createHash, timingSafeEqual } from 'node:crypto'
import express, { type Request, type Response, type NextFunction } from 'express'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { buildMcpServer } from './mcp.js'
import { checkConnection } from './pb.js'
import {
  searchRecipes, getRecipe, listVideos, getVideo, createVideo, updateVideo, addResults, mapError,
  videoFields, resultsFields, searchRecipesShape, listVideosShape,
} from './service.js'
import { metricsMiddleware, collectStatus, STATUS_HTML } from './status.js'
import { z } from 'zod'

const PORT = Number(process.env.PORT || 3000)
const TOKEN = process.env.MCP_TOKEN || ''
if (TOKEN.length < 32) { console.error('MCP_TOKEN must be set and at least 32 characters'); process.exit(1) }
const TOKEN_HASH = createHash('sha256').update(TOKEN).digest()

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', true) // behind Coolify's proxy (and possibly Cloudflare)
app.use(express.json({ limit: '2mb' }))
app.use(metricsMiddleware) // counts MCP + REST traffic (skips /health and /status)

// ─── Health (no auth, no data) ────────────────────────────────────────────────
app.get('/health', (_req, res) => { res.json({ ok: true }) })

// ─── Bearer token on everything else ──────────────────────────────────────────
function requireToken(req: Request, res: Response, next: NextFunction) {
  const m = /^Bearer\s+(.+)$/i.exec(req.get('authorization') || '')
  const ok = !!m && timingSafeEqual(createHash('sha256').update(m[1].trim()).digest(), TOKEN_HASH)
  if (!ok) {
    console.warn(JSON.stringify({ at: new Date().toISOString(), event: 'unauthorized', ip: req.ip, path: req.path }))
    res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Unauthorized' })
    return
  }
  next()
}

// ─── Basic rate limit (per client IP, fixed 1-minute window) ──────────────────
const LIMIT_ALL = Number(process.env.RATE_LIMIT_PER_MIN || 120)
const LIMIT_WRITES = Number(process.env.WRITE_LIMIT_PER_MIN || 30)
const hits = new Map<string, { window: number; all: number; writes: number }>()
function rateLimit(req: Request, res: Response, next: NextFunction) {
  const window = Math.floor(Date.now() / 60_000)
  const key = req.ip || 'unknown'
  let h = hits.get(key)
  if (!h || h.window !== window) { h = { window, all: 0, writes: 0 }; hits.set(key, h) }
  h.all++
  if (req.method !== 'GET' && req.path.startsWith('/api/')) h.writes++
  if (h.all > LIMIT_ALL || h.writes > LIMIT_WRITES) {
    res.status(429).set('Retry-After', '60').json({ error: 'Too many requests — try again in a minute' })
    return
  }
  if (hits.size > 5000) for (const [k, v] of hits) if (v.window !== window) hits.delete(k)
  next()
}

app.use(['/mcp', '/api'], requireToken, rateLimit)

// ─── Status page ──────────────────────────────────────────────────────────────
// /status is a public HTML shell with no secrets; the data endpoint it polls is
// token-protected, so versions, metrics and vulnerabilities never leak.
app.get('/status', (_req, res) => { res.type('html').send(STATUS_HTML) })
app.get('/status.json', requireToken, async (_req, res) => {
  try { res.json(await collectStatus()) }
  catch (e) { console.error('status error', e); res.status(500).json({ error: 'Status collection failed' }) }
})

// ─── MCP (Streamable HTTP, stateless) ─────────────────────────────────────────
app.post('/mcp', async (req, res) => {
  const server = buildMcpServer()
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  res.on('close', () => { transport.close(); server.close() })
  try {
    await server.connect(transport)
    await transport.handleRequest(req, res, req.body)
  } catch (e) {
    console.error('mcp error', e)
    if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null })
  }
})
const methodNotAllowed = (_req: Request, res: Response) => {
  res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null })
}
app.get('/mcp', methodNotAllowed)
app.delete('/mcp', methodNotAllowed)

// ─── REST API (same token, same rules) ────────────────────────────────────────
const r = express.Router()
const wrap = (fn: (req: Request) => Promise<unknown>) => async (req: Request, res: Response) => {
  try { res.json(await fn(req)) }
  catch (e) { const err = mapError(e); res.status(err.status).json({ error: err.message }) }
}
const q = (v: unknown) => (typeof v === 'string' && v !== '' ? v : undefined)
const qNum = (v: unknown) => (q(v) !== undefined ? Number(v) : undefined)

// Recipes — read only
r.get('/recipes', wrap(req => searchRecipes(z.object(searchRecipesShape).parse({
  query: q(req.query.query), category: q(req.query.category), status: q(req.query.status),
  tags: q(req.query.tags)?.split(',').map(s => s.trim()).filter(Boolean), limit: qNum(req.query.limit),
}))))
r.get('/recipes/:ref', wrap(req => {
  const ref = String(req.params.ref)
  return /^\d+$/.test(ref) ? getRecipe({ sl_no: Number(ref) }) : getRecipe({ id: ref })
}))
r.all(['/recipes', '/recipes/:ref'], (_req, res) => { res.status(405).json({ error: 'Recipes are read-only' }) })

// YouTube videos
r.get('/videos', wrap(req => listVideos(z.object(listVideosShape).parse({
  from_date: q(req.query.from_date), to_date: q(req.query.to_date),
  yt_status: q(req.query.yt_status), type: q(req.query.type), limit: qNum(req.query.limit),
}))))
r.get('/videos/:id', wrap(req => getVideo(String(req.params.id))))
r.post('/videos', wrap(req => createVideo(videoFields.parse(req.body), 'rest')))
r.patch('/videos/:id', wrap(req => updateVideo(String(req.params.id), videoFields.parse(req.body?.fields ?? req.body), 'rest')))
r.post('/videos/:id/results', wrap(req => addResults(String(req.params.id), resultsFields.parse(req.body), 'rest')))
r.delete('/videos/:id', (_req, res) => { res.status(405).json({ error: 'Deleting is not available through the API' }) })

app.use('/api/youtube', r)
app.use((_req, res) => { res.status(404).json({ error: 'Not found' }) })

// ─── Start ────────────────────────────────────────────────────────────────────
checkConnection()
  .then(() => {
    app.listen(PORT, () => console.log(`Mints MCP server on :${PORT} — POST /mcp, REST /api/youtube/*`))
  })
  .catch(e => { console.error('Cannot log in to PocketBase as the service account:', mapError(e).message); process.exit(1) })
