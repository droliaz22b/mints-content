import * as XLSX from 'xlsx'
import { pb } from './pocketbase'
import {
  YT_COLLECTION, newVideoDefaults, toPbDate, ymd, dayOf,
  type RecipeRef, type VideoType, type YoutubeVideo, type YtStatus,
} from './youtube'

// Notion CSV export → youtube_videos. Writes ONLY to youtube_videos.
// Recipes are read (to auto-link exact name matches) but never written.

export interface ImportRow {
  line: number
  data: Partial<YoutubeVideo>
  recipeMatch: RecipeRef | null
  warnings: string[]
  duplicate: boolean
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

// Normalised Notion header → our field.
const HEADER_MAP: Record<string, keyof YoutubeVideo> = {
  recipename: 'video_name',
  videoname: 'video_name',
  name: 'video_name',
  uploaddate: 'upload_date',
  type: 'type',
  editingstatus: 'yt_status',
  status: 'yt_status',
  youtubetitle: 'youtube_title',
  description: 'description',
  tags: 'tags',
  thumbnailtext: 'thumbnail_text',
  script: 'script',
  currenturl: 'current_url',
  notes: 'notes',
}

export function mapStatus(raw: string): YtStatus | '' {
  const s = raw.toLowerCase()
  if (!s.trim()) return ''
  if (s.includes('ready')) return 'Ready to Upload'
  if (s.includes('schedul')) return 'Scheduled'
  if (s.includes('publish') || s.includes('live') || s.includes('done') || s.includes('uploaded')) return 'Published'
  if (s.includes('dub')) return 'Dubbing'
  if (s.includes('edit')) return 'Editing'
  if (s.includes('shoot')) return 'Shooting'
  if (s.includes('script')) return 'Script'
  return ''
}

export function mapType(raw: string): VideoType {
  const s = norm(raw)
  return s.includes('reupload') || s === 're' ? 'Re-upload' : 'New'
}

// Notion dates: "December 9, 2026", "2026/12/09", "Dec 9, 2026 10:00 AM", ranges "A → B".
export function parseNotionDate(raw: string): string {
  const first = raw.split('→')[0].trim()
  if (!first) return ''
  const iso = first.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`
  const t = Date.parse(first)
  return Number.isNaN(t) ? '' : ymd(new Date(t))
}

// Re-upload stats written in Notes, e.g.
// "Old: 51K views, 50.1% avg viewed (+9.9), CTR 1.3%, 2019, 3.9 min."
export function parseOldStats(notes: string): Partial<YoutubeVideo> {
  const m = notes.match(/Old:\s*([^\n]*)/i)
  if (!m) return {}
  const line = m[1]
  const out: Partial<YoutubeVideo> = {}
  const views = line.match(/([\d.,]+)\s*([KkMm])?\s*views/)
  if (views) {
    const n = Number(views[1].replace(/,/g, ''))
    const mult = /k/i.test(views[2] || '') ? 1_000 : /m/i.test(views[2] || '') ? 1_000_000 : 1
    if (!Number.isNaN(n)) out.old_views = Math.round(n * mult)
  }
  const avg = line.match(/([\d.]+)\s*%\s*avg/i)
  if (avg) out.old_avg_pct_viewed = Number(avg[1])
  const ctr = line.match(/CTR\s*([\d.]+)\s*%/i)
  if (ctr) out.old_ctr = Number(ctr[1])
  const year = line.match(/CTR[^,]*,\s*((?:19|20)\d{2})\b/i) || line.match(/\b((?:19|20)\d{2})\b/)
  if (year) out.old_year = Number(year[1])
  return out
}

export async function parseNotionCsv(file: File): Promise<{ rows: ImportRow[]; unmappedHeaders: string[] }> {
  const wb = XLSX.read(await file.text(), { type: 'string', raw: true })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const raw = XLSX.utils.sheet_to_json<Record<string, string>>(sheet, { defval: '', raw: false })

  const headers = raw.length ? Object.keys(raw[0]) : []
  const unmappedHeaders = headers.filter(h => !HEADER_MAP[norm(h)])

  // READ-ONLY lookups for auto-linking and duplicate detection.
  const [recipes, existing] = await Promise.all([
    pb.collection('recipes').getFullList<RecipeRef>({ fields: 'id,sl_no,recipe_name', batch: 500 }),
    pb.collection(YT_COLLECTION).getFullList<YoutubeVideo>({ fields: 'video_name,upload_date', batch: 500 }),
  ])
  const byName = new Map<string, RecipeRef[]>()
  for (const r of recipes) {
    const k = norm(r.recipe_name)
    byName.set(k, [...(byName.get(k) || []), r])
  }
  const existingKeys = new Set(existing.map(v => `${norm(v.video_name)}|${dayOf(v.upload_date)}`))

  const rows: ImportRow[] = raw.map((rec, i) => {
    const fields: Record<string, string> = {}
    for (const [h, val] of Object.entries(rec)) {
      const f = HEADER_MAP[norm(h)]
      if (f && !fields[f]) fields[f] = String(val ?? '').trim()
    }
    const warnings: string[] = []
    const type = mapType(fields.type || '')
    const data: Partial<YoutubeVideo> = { ...newVideoDefaults(type), yt_status: '' }

    data.video_name = fields.video_name || ''
    if (!data.video_name) warnings.push('No Recipe Name — row will be skipped')

    const day = parseNotionDate(fields.upload_date || '')
    if (fields.upload_date && !day) warnings.push(`Unreadable date "${fields.upload_date}"`)
    data.upload_date = toPbDate(day)

    const status = mapStatus(fields.yt_status || '')
    data.yt_status = status
    if (fields.yt_status && !status) warnings.push(`Unknown status "${fields.yt_status}" — kept in notes`)

    for (const k of ['youtube_title', 'description', 'tags', 'thumbnail_text', 'script', 'notes'] as const) {
      if (fields[k]) data[k] = fields[k]
    }
    if (fields.current_url) {
      if (/^https?:\/\//i.test(fields.current_url)) data.current_url = fields.current_url
      else warnings.push(`Current URL is not a link — kept in notes`)
    }

    const extraNotes: string[] = []
    if (fields.yt_status && !status) extraNotes.push(`Notion Editing Status: ${fields.yt_status}`)
    if (fields.current_url && !data.current_url) extraNotes.push(`Notion Current URL: ${fields.current_url}`)
    if (extraNotes.length) data.notes = [data.notes, ...extraNotes].filter(Boolean).join('\n')
    if (fields.notes) Object.assign(data, parseOldStats(fields.notes))

    const matches = byName.get(norm(data.video_name || '')) || []
    const recipeMatch = matches.length === 1 ? matches[0] : null
    if (matches.length > 1) warnings.push(`${matches.length} recipes share this name — not linked`)
    if (recipeMatch) data.recipe = recipeMatch.id

    const duplicate = existingKeys.has(`${norm(data.video_name || '')}|${day}`)

    return { line: i + 2, data, recipeMatch, warnings, duplicate }
  })

  return { rows, unmappedHeaders }
}

export async function importRows(
  rows: ImportRow[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ created: number; failed: { line: number; error: string }[] }> {
  const todo = rows.filter(r => r.data.video_name && !r.duplicate)
  const failed: { line: number; error: string }[] = []
  let created = 0
  for (const r of todo) {
    try {
      await pb.collection(YT_COLLECTION).create(r.data)
      created++
    } catch (e) {
      failed.push({ line: r.line, error: e instanceof Error ? e.message : String(e) })
    }
    onProgress?.(created + failed.length, todo.length)
  }
  return { created, failed }
}
