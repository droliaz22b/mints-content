// One-off PocketBase setup for the MCP server. ADDITIVE; never touches recipes.
//
//   node --env-file=<superuser.env> setup/setup-pocketbase.mjs --url https://pb.mintsrecipes.com [--dry-run] [--tighten-review-queue] [--rotate]
//
// 1. READ-ONLY snapshot of recipes (id, sl_no, recipe_name)
// 2. creates auth collection `service_accounts` (all API rules locked: no listing, no sign-up)
// 3. creates `mcp_write_log` (service account: create only; admins: read)
// 4. lets service_accounts read/create/update `youtube_videos` (delete stays admin-only)
// 5. optional --tighten-review-queue: review_queue create/update only for CMS users
// 6. creates the service account (or, with --rotate, resets its password)
// 7. writes PB_SERVICE_EMAIL / PB_SERVICE_PASSWORD / MCP_TOKEN to a secrets file OUTSIDE the repo
// 8. second recipe snapshot + diff (must be empty)
//
// Env: PB_SUPERUSER_EMAIL, PB_SUPERUSER_PASSWORD
import { randomBytes } from 'node:crypto'
import { writeFileSync, existsSync, readFileSync } from 'node:fs'

const args = process.argv.slice(2)
const url = args.includes('--url') ? args[args.indexOf('--url') + 1] : ''
const dryRun = args.includes('--dry-run')
const tightenRQ = args.includes('--tighten-review-queue')
const rotate = args.includes('--rotate')
if (!url?.startsWith('http')) { console.error('Pass --url https://…'); process.exit(2) }

const SERVICE_EMAIL = 'mcp-server@service.mintsrecipes.local'
const host = new URL(url).host.replace(/[^a-z0-9.-]/gi, '_')
const secretsFile = `D:/dev-app-claude/pb-local/mcp-secrets-${host}.env`
const SA = '@request.auth.collectionName = "service_accounts"'

async function main() {
  const auth = await fetch(`${url}/api/collections/_superusers/auth-with-password`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identity: process.env.PB_SUPERUSER_EMAIL, password: process.env.PB_SUPERUSER_PASSWORD }),
  })
  if (!auth.ok) { console.error(`Superuser login failed (${auth.status}): ${(await auth.text()).slice(0, 200)}`); process.exitCode = 1; return }
  const H = { Authorization: (await auth.json()).token, 'Content-Type': 'application/json' }
  const api = async (method, path, body) => {
    const r = await fetch(url + path, { method, headers: H, body: body ? JSON.stringify(body) : undefined })
    const text = await r.text()
    let json; try { json = JSON.parse(text) } catch { json = text }
    return { ok: r.ok, status: r.status, json }
  }
  const step = (msg) => console.log((dryRun ? '[dry-run] ' : '') + msg)

  async function snapshot() {
    const rows = []
    for (let page = 1; ; page++) {
      const r = await api('GET', `/api/collections/recipes/records?page=${page}&perPage=500&sort=id&fields=id,sl_no,recipe_name&skipTotal=1`)
      if (!r.ok) throw new Error(`recipes list failed: ${r.status}`)
      rows.push(...r.json.items.map(x => `${x.id}|${x.sl_no}|${x.recipe_name}`))
      if (r.json.items.length < 500) break
    }
    return rows
  }

  const before = await snapshot()
  console.log(`Recipes before: ${before.length}`)

  // 2. service_accounts
  const sa = await api('GET', '/api/collections/service_accounts')
  if (sa.ok) step('service_accounts: exists')
  else {
    step('service_accounts: create (auth collection, all API rules locked)')
    if (!dryRun) {
      const c = await api('POST', '/api/collections', {
        name: 'service_accounts', type: 'auth',
        listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
        passwordAuth: { enabled: true, identityFields: ['email'] },
        fields: [{ name: 'label', type: 'text', max: 100 }],
      })
      if (!c.ok) throw new Error(`create service_accounts failed: ${c.status} ${JSON.stringify(c.json)}`)
    }
  }

  // 3. mcp_write_log
  const wl = await api('GET', '/api/collections/mcp_write_log')
  if (wl.ok) step('mcp_write_log: exists')
  else {
    step('mcp_write_log: create (service account create-only, admins read)')
    if (!dryRun) {
      const admin = '@request.auth.collectionName = "users" && @request.auth.role = "admin"'
      const c = await api('POST', '/api/collections', {
        name: 'mcp_write_log', type: 'base',
        listRule: admin, viewRule: admin, createRule: SA, updateRule: null, deleteRule: null,
        fields: [
          { name: 'tool', type: 'text', required: true, max: 100 },
          { name: 'record_id', type: 'text', max: 50 },
          { name: 'source', type: 'text', max: 20 },
          { name: 'changed_fields', type: 'json', maxSize: 200000 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        ],
        indexes: ['CREATE INDEX idx_mcp_write_log_created ON mcp_write_log (created)'],
      })
      if (!c.ok) throw new Error(`create mcp_write_log failed: ${c.status} ${JSON.stringify(c.json)}`)
    }
  }

  // 4. youtube_videos rules
  const yt = await api('GET', '/api/collections/youtube_videos')
  if (!yt.ok) throw new Error('youtube_videos does not exist — run Part 1 setup first')
  const patch = {}
  for (const k of ['listRule', 'viewRule', 'createRule', 'updateRule']) {
    const cur = yt.json[k] || ''
    if (!cur.includes('service_accounts')) patch[k] = cur ? `(${cur}) || ${SA}` : SA
  }
  if (Object.keys(patch).length) {
    step(`youtube_videos: allow service account → ${Object.keys(patch).join(', ')} (deleteRule unchanged)`)
    if (!dryRun) {
      const u = await api('PATCH', '/api/collections/youtube_videos', patch)
      if (!u.ok) throw new Error(`update youtube_videos rules failed: ${u.status} ${JSON.stringify(u.json)}`)
    }
  } else step('youtube_videos: service account already allowed')

  // 5. review_queue (optional)
  if (tightenRQ) {
    const rq = await api('GET', '/api/collections/review_queue')
    if (rq.ok) {
      const p = {}
      for (const k of ['createRule', 'updateRule']) {
        const cur = rq.json[k]
        if (cur !== null && !cur.includes('collectionName = "users"')) p[k] = `(${cur}) && @request.auth.collectionName = "users"`
      }
      if (Object.keys(p).length) {
        step(`review_queue: restrict ${Object.keys(p).join(', ')} to CMS users`)
        if (!dryRun) {
          const u = await api('PATCH', '/api/collections/review_queue', p)
          if (!u.ok) throw new Error(`update review_queue failed: ${u.status}`)
        }
      } else step('review_queue: already restricted')
    }
  }

  // 6. service account record
  let password = ''
  const found = dryRun && !sa.ok ? { ok: true, json: { items: [] } }
    : await api('GET', `/api/collections/service_accounts/records?filter=${encodeURIComponent(`email="${SERVICE_EMAIL}"`)}`)
  const existing = found.json.items?.[0]
  if (!existing) {
    step(`service account ${SERVICE_EMAIL}: create`)
    password = randomBytes(24).toString('base64url')
    if (!dryRun) {
      const c = await api('POST', '/api/collections/service_accounts/records', {
        email: SERVICE_EMAIL, password, passwordConfirm: password, verified: true, label: 'MCP server',
      })
      if (!c.ok) throw new Error(`create service account failed: ${c.status} ${JSON.stringify(c.json)}`)
    }
  } else if (rotate) {
    step(`service account ${SERVICE_EMAIL}: reset password (--rotate)`)
    password = randomBytes(24).toString('base64url')
    if (!dryRun) {
      const u = await api('PATCH', `/api/collections/service_accounts/records/${existing.id}`, { password, passwordConfirm: password })
      if (!u.ok) throw new Error(`reset password failed: ${u.status}`)
    }
  } else step(`service account ${SERVICE_EMAIL}: exists (password unchanged; use --rotate to reset)`)

  // 7. secrets file
  if (password && !dryRun) {
    let token = randomBytes(32).toString('base64url')
    if (existsSync(secretsFile)) {
      const m = readFileSync(secretsFile, 'utf8').match(/^MCP_TOKEN=(.+)$/m)
      if (m) token = m[1]
    }
    writeFileSync(secretsFile, [
      '# Secrets for the MCP server (Coolify env vars). Do NOT commit or paste in chat.',
      `PB_URL=${url}`, `PB_SERVICE_EMAIL=${SERVICE_EMAIL}`, `PB_SERVICE_PASSWORD=${password}`, `MCP_TOKEN=${token}`, '',
    ].join('\n'))
    console.log(`Secrets written to ${secretsFile} (not printed here).`)
  }

  // 8. diff
  const after = await snapshot()
  const a = new Set(before), b = new Set(after)
  const diff = [...a].filter(x => !b.has(x)).length + [...b].filter(x => !a.has(x)).length
  console.log(diff ? `RECIPE DIFF: ${diff} difference(s)!` : `RECIPE DIFF: empty — ${after.length} recipes identical`)
  process.exitCode = diff ? 1 : 0
}

await main().catch(e => { console.error(e.message); process.exitCode = 1 })
