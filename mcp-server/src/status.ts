import os from 'node:os'
import { readFile, stat } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import type { Request, Response, NextFunction } from 'express'
import { pb } from './pb.js'

// ─── Server status / health metrics ───────────────────────────────────────────
// Powers GET /status (public HTML shell) and GET /status.json (token-protected).
// Everything here is read-only and best-effort: a failure in any probe degrades
// to nulls rather than breaking the page.

const startedAt = Date.now()
const cpuCount = os.cpus().length
const version = (() => {
  try { return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version as string }
  catch { return 'unknown' }
})()

// ─── Request counters ───────────────────────────────────────────────────────
// Counts MCP + REST client traffic only; /status, /status.json and /health are
// excluded so the page (and Docker health checks) don't inflate the numbers.
const counters = {
  total: 0,
  mcpCalls: 0,
  restWrites: 0,
  unauthorized: 0,
  rateLimited: 0,
  byClass: { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 } as Record<string, number>,
}

// Per-second ring buffer (60 slots) for a rolling "requests in the last minute".
const ring = new Array<{ sec: number; n: number } | undefined>(60)
function bump(now: number) {
  const sec = Math.floor(now / 1000)
  const slot = ring[sec % 60]
  if (!slot || slot.sec !== sec) ring[sec % 60] = { sec, n: 1 }
  else slot.n++
}
function lastMinute(): number {
  const sec = Math.floor(Date.now() / 1000)
  let sum = 0
  for (const e of ring) if (e && sec - e.sec < 60) sum += e.n
  return sum
}

function counted(path: string): boolean {
  return path !== '/health' && !path.startsWith('/status')
}

export function metricsMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!counted(req.path)) return next()
  counters.total++
  bump(Date.now())
  if (req.path === '/mcp' && req.method === 'POST') counters.mcpCalls++
  if (req.path.startsWith('/api/') && req.method !== 'GET') counters.restWrites++
  res.on('finish', () => {
    const cls = `${Math.floor(res.statusCode / 100)}xx`
    if (counters.byClass[cls] !== undefined) counters.byClass[cls]++
    if (res.statusCode === 401) counters.unauthorized++
    if (res.statusCode === 429) counters.rateLimited++
  })
  next()
}

// ─── CPU usage (percent of one core, measured since the previous call) ────────
let prevCpu = process.cpuUsage()
let prevCpuAt = Date.now()
function cpuPct(): number {
  const now = Date.now()
  const diff = process.cpuUsage(prevCpu) // microseconds used since prevCpu
  const elapsed = now - prevCpuAt
  prevCpu = process.cpuUsage()
  prevCpuAt = now
  if (elapsed <= 0) return 0
  const usedMs = (diff.user + diff.system) / 1000
  return Math.min(100 * cpuCount, (usedMs / elapsed) * 100)
}

// ─── Container memory limit (cgroup v2, then v1); null = no cap / unknown ──────
async function containerMemLimit(): Promise<number | null> {
  const total = os.totalmem()
  for (const p of ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes']) {
    try {
      const raw = (await readFile(p, 'utf8')).trim()
      if (raw === 'max') return null
      const n = Number(raw)
      if (!Number.isFinite(n) || n <= 0) continue
      return n >= total ? null : n // sentinel "unlimited" values are >= host memory
    } catch { /* cgroup file not present on this platform */ }
  }
  return null
}

// ─── npm audit report, generated at build time into ../audit.json ─────────────
const SEV_RANK: Record<string, number> = { critical: 4, high: 3, moderate: 2, low: 1, info: 0 }
type Advisory = { package: string; severity: string; title: string; url: string }

async function auditReport() {
  const empty = { ok: false, counts: null, dependencies: null, auditedAt: null, advisories: [] as Advisory[] }
  try {
    const url = new URL('../audit.json', import.meta.url)
    const [raw, st] = await Promise.all([readFile(url, 'utf8'), stat(url)])
    const a = JSON.parse(raw)
    const advisories: Advisory[] = []
    const seen = new Set<string>()
    for (const [name, v] of Object.entries<any>(a?.vulnerabilities ?? {})) {
      for (const via of v?.via ?? []) {
        const key = via?.url || via?.title
        if (via && typeof via === 'object' && via.title && key && !seen.has(key)) {
          seen.add(key)
          advisories.push({ package: name, severity: via.severity, title: via.title, url: via.url || '' })
        }
      }
    }
    advisories.sort((x, y) => (SEV_RANK[y.severity] ?? 0) - (SEV_RANK[x.severity] ?? 0))
    return {
      ok: true,
      counts: a?.metadata?.vulnerabilities ?? null,
      dependencies: a?.metadata?.dependencies ?? null,
      auditedAt: st.mtime.toISOString(),
      advisories: advisories.slice(0, 15),
    }
  } catch { return empty }
}

// ─── PocketBase reachability (unauthenticated health ping, timed) ─────────────
async function pbPing() {
  const t = Date.now()
  try {
    await pb.health.check()
    return { ok: true, ms: Date.now() - t, error: null as string | null }
  } catch (e) {
    return { ok: false, ms: Date.now() - t, error: e instanceof Error ? e.message : String(e) }
  }
}

export async function collectStatus() {
  const mem = process.memoryUsage()
  const [containerLimit, security, pocketbase] = await Promise.all([containerMemLimit(), auditReport(), pbPing()])
  return {
    status: 'ok' as const,
    now: new Date().toISOString(),
    server: {
      version,
      node: process.version,
      env: process.env.NODE_ENV || 'development',
      pid: process.pid,
      host: os.hostname(),
      platform: `${os.platform()} ${os.arch()}`,
      startedAt: new Date(startedAt).toISOString(),
      uptimeSec: Math.floor(process.uptime()),
      hostUptimeSec: Math.floor(os.uptime()),
    },
    pocketbase,
    resources: {
      cpuCount,
      loadAvg: os.loadavg().map(n => Number(n.toFixed(2))),
      processCpuPct: Number(cpuPct().toFixed(1)),
      memory: {
        rss: mem.rss,
        heapUsed: mem.heapUsed,
        heapTotal: mem.heapTotal,
        external: mem.external,
        systemTotal: os.totalmem(),
        systemFree: os.freemem(),
        containerLimit,
      },
    },
    load: {
      totalRequests: counters.total,
      lastMinute: lastMinute(),
      mcpCalls: counters.mcpCalls,
      restWrites: counters.restWrites,
      unauthorized: counters.unauthorized,
      rateLimited: counters.rateLimited,
      byClass: counters.byClass,
    },
    security,
  }
}

// ─── Public HTML shell ────────────────────────────────────────────────────────
// Contains no secrets. It asks for the Bearer token, keeps it in localStorage,
// and polls /status.json. The data endpoint is what enforces auth.
export const STATUS_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Mints MCP — Server status</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.5 ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
         background: #0b0f14; color: #d6dee8; }
  header { display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
           padding: 18px 24px; border-bottom: 1px solid #1c2530; background: #0e141c; }
  header h1 { font-size: 16px; margin: 0; font-weight: 600; }
  .dot { width: 10px; height: 10px; border-radius: 50%; background: #475569; }
  .dot.ok { background: #22c55e; box-shadow: 0 0 0 3px rgba(34,197,94,.18); }
  .dot.bad { background: #ef4444; box-shadow: 0 0 0 3px rgba(239,68,68,.18); }
  .muted { color: #7b8ba0; }
  .spacer { flex: 1; }
  main { padding: 24px; max-width: 1100px; margin: 0 auto; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
  .card { background: #0e141c; border: 1px solid #1c2530; border-radius: 12px; padding: 16px 18px; }
  .card h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .08em; margin: 0 0 12px; color: #93a4ba; }
  .row { display: flex; justify-content: space-between; gap: 12px; padding: 4px 0; border-bottom: 1px dashed #18212c; }
  .row:last-child { border-bottom: 0; }
  .row b { font-weight: 600; color: #eaf1f8; font-variant-numeric: tabular-nums; }
  .bar { height: 7px; border-radius: 4px; background: #182029; overflow: hidden; margin-top: 6px; }
  .bar > span { display: block; height: 100%; background: #3b82f6; }
  .bar.warn > span { background: #f59e0b; } .bar.crit > span { background: #ef4444; }
  .pills { display: flex; gap: 8px; flex-wrap: wrap; }
  .pill { padding: 2px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; background: #182029; }
  .pill.n { color: #64748b; } .pill.has { color: #0b0f14; }
  .pill.critical.has { background: #ef4444; } .pill.high.has { background: #f97316; }
  .pill.moderate.has { background: #f59e0b; } .pill.low.has { background: #eab308; }
  .pill.info.has { background: #38bdf8; }
  .adv { padding: 8px 0; border-bottom: 1px solid #18212c; font-size: 13px; }
  .adv:last-child { border-bottom: 0; }
  .adv a { color: #93c5fd; text-decoration: none; } .adv a:hover { text-decoration: underline; }
  .sev { font-size: 11px; text-transform: uppercase; font-weight: 700; margin-right: 6px; }
  .sev.critical { color: #f87171; } .sev.high { color: #fb923c; }
  .sev.moderate { color: #fbbf24; } .sev.low { color: #facc15; } .sev.info { color: #38bdf8; }
  input { background: #0b0f14; border: 1px solid #27323f; color: #d6dee8; border-radius: 8px; padding: 7px 10px; font: inherit; }
  button { background: #2563eb; color: #fff; border: 0; border-radius: 8px; padding: 7px 14px; font: inherit; font-weight: 600; cursor: pointer; }
  button.ghost { background: #182029; color: #d6dee8; }
  .gate { max-width: 440px; margin: 10vh auto; text-align: center; }
  .gate .card { text-align: left; }
  .err { color: #f87171; min-height: 18px; margin-top: 8px; font-size: 13px; }
  code { color: #9fb3c8; }
</style>
</head>
<body>
<div id="gate" class="gate" hidden>
  <div class="card">
    <h2>Mints MCP — Server status</h2>
    <p class="muted">Enter the server Bearer token (<code>MCP_TOKEN</code>) to view status.</p>
    <form id="gateForm" style="display:flex; gap:8px;">
      <input id="token" type="password" placeholder="Bearer token" autocomplete="off" style="flex:1" />
      <button type="submit">View</button>
    </form>
    <div class="err" id="gateErr"></div>
  </div>
</div>

<div id="app" hidden>
  <header>
    <span class="dot" id="statusDot"></span>
    <h1>Mints MCP — Server status</h1>
    <span class="muted" id="sub"></span>
    <span class="spacer"></span>
    <span class="muted" id="updated"></span>
    <button class="ghost" id="signout">Sign out</button>
  </header>
  <main>
    <div class="grid" id="cards"></div>
  </main>
</div>

<script>
const KEY = 'mints_mcp_status_token';
const $ = (id) => document.getElementById(id);
let timer = null;

function fmtBytes(n) {
  if (n == null) return '—';
  const u = ['B','KB','MB','GB','TB']; let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return n.toFixed(n < 10 && i > 0 ? 1 : 0) + ' ' + u[i];
}
function fmtDur(s) {
  if (s == null) return '—';
  const d = Math.floor(s/86400), h = Math.floor(s%86400/3600), m = Math.floor(s%3600/60);
  if (d) return d + 'd ' + h + 'h'; if (h) return h + 'h ' + m + 'm';
  if (m) return m + 'm ' + (s%60) + 's'; return s + 's';
}
function row(label, value) { return '<div class="row"><span class="muted">' + label + '</span><b>' + value + '</b></div>'; }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function bar(used, total, label) {
  if (!total) return '';
  const pct = Math.min(100, used / total * 100);
  const cls = pct > 90 ? 'crit' : pct > 70 ? 'warn' : '';
  return '<div class="row"><span class="muted">' + label + '</span><b>' + fmtBytes(used) + ' / ' + fmtBytes(total) +
         ' (' + pct.toFixed(0) + '%)</b></div><div class="bar ' + cls + '"><span style="width:' + pct + '%"></span></div>';
}

function render(d) {
  $('statusDot').className = 'dot ' + (d.pocketbase.ok ? 'ok' : 'bad');
  $('sub').textContent = 'v' + d.server.version + ' · node ' + d.server.node + ' · ' + d.server.env + ' · ' + d.server.host;
  $('updated').textContent = 'updated ' + new Date(d.now).toLocaleTimeString();

  const r = d.resources, m = r.memory;
  const hostTotal = m.containerLimit || m.systemTotal;

  const vc = (d.security.counts) || {};
  const sevs = ['critical','high','moderate','low','info'];
  const pills = sevs.map(s => '<span class="pill ' + s + ' ' + ((vc[s]||0) ? 'has' : 'n') + '">' + (vc[s]||0) + ' ' + s + '</span>').join('');
  const advs = (d.security.advisories || []).map(a =>
    '<div class="adv"><span class="sev ' + a.severity + '">' + a.severity + '</span>' +
    '<b>' + esc(a.package) + '</b> — ' + (a.url ? '<a href="' + esc(a.url) + '" target="_blank" rel="noopener">' + esc(a.title) + '</a>' : esc(a.title)) +
    '</div>').join('') || '<div class="muted">No known advisories' + (d.security.ok ? '' : ' (audit data unavailable)') + '.</div>';

  const cards = [
    ['Server',
      row('Status', d.pocketbase.ok ? '<span style="color:#22c55e">● operational</span>' : '<span style="color:#ef4444">● degraded</span>') +
      row('Version', esc(d.server.version)) +
      row('Node', esc(d.server.node)) +
      row('Environment', esc(d.server.env)) +
      row('Process uptime', fmtDur(d.server.uptimeSec)) +
      row('Host uptime', fmtDur(d.server.hostUptimeSec)) +
      row('Started', new Date(d.server.startedAt).toLocaleString()) +
      row('Platform', esc(d.server.platform))],
    ['PocketBase backend',
      row('Reachable', d.pocketbase.ok ? 'yes' : 'no') +
      row('Latency', d.pocketbase.ms + ' ms') +
      (d.pocketbase.error ? row('Error', esc(d.pocketbase.error)) : '')],
    ['CPU & load',
      row('Process CPU', r.processCpuPct + '% of 1 core') +
      row('CPU cores', r.cpuCount) +
      row('Load avg (1 / 5 / 15m)', r.loadAvg.join(' / ')) +
      (function(){ var l=r.loadAvg[0]/r.cpuCount*100; var cls=l>90?'crit':l>70?'warn':''; return '<div class="bar '+cls+'"><span style="width:'+Math.min(100,l)+'%"></span></div>'; })()],
    ['Memory',
      bar(m.rss, hostTotal, 'Process RSS') +
      row('Heap used', fmtBytes(m.heapUsed) + ' / ' + fmtBytes(m.heapTotal)) +
      row('External', fmtBytes(m.external)) +
      bar(m.systemTotal - m.systemFree, m.systemTotal, 'System memory') +
      row('Container limit', m.containerLimit ? fmtBytes(m.containerLimit) : 'none / host')],
    ['Request load (since start)',
      row('Total requests', d.load.totalRequests) +
      row('In last minute', d.load.lastMinute) +
      row('MCP calls', d.load.mcpCalls) +
      row('REST writes', d.load.restWrites) +
      row('2xx / 4xx / 5xx', d.load.byClass['2xx'] + ' / ' + d.load.byClass['4xx'] + ' / ' + d.load.byClass['5xx']) +
      row('Unauthorized (401)', d.load.unauthorized) +
      row('Rate-limited (429)', d.load.rateLimited)],
    ['Dependency vulnerabilities',
      '<div class="pills" style="margin-bottom:10px">' + pills + '</div>' +
      row('Dependencies scanned', (d.security.dependencies && d.security.dependencies.total) || '—') +
      row('Audited at', d.security.auditedAt ? new Date(d.security.auditedAt).toLocaleString() : '—') +
      '<div style="margin-top:10px">' + advs + '</div>'],
  ];
  $('cards').innerHTML = cards.map(c => '<section class="card"><h2>' + c[0] + '</h2>' + c[1] + '</section>').join('');
}

async function tick() {
  const token = localStorage.getItem(KEY);
  if (!token) return showGate();
  try {
    const res = await fetch('/status.json', { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' });
    if (res.status === 401) { localStorage.removeItem(KEY); return showGate('That token was rejected.'); }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    render(await res.json());
    $('app').hidden = false; $('gate').hidden = true;
  } catch (e) {
    $('statusDot').className = 'dot bad';
    $('updated').textContent = 'fetch failed: ' + e.message;
  }
}
function showGate(msg) {
  if (timer) { clearInterval(timer); timer = null; }
  $('app').hidden = true; $('gate').hidden = false; $('gateErr').textContent = msg || '';
  $('token').focus();
}
function start() {
  tick();
  if (!timer) timer = setInterval(tick, 5000);
}
$('gateForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('token').value.trim();
  if (!v) return;
  localStorage.setItem(KEY, v); $('token').value = '';
  start();
});
$('signout').addEventListener('click', () => { localStorage.removeItem(KEY); showGate(); });
if (localStorage.getItem(KEY)) start(); else showGate();
</script>
</body>
</html>`
