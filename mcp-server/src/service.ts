import { z } from 'zod'
import { ClientResponseError, type RecordModel } from 'pocketbase'
import { pb, asService } from './pb.js'

// ─── Shared operations for MCP tools and REST endpoints ───────────────────────
// Recipes: READ ONLY. There is deliberately no code path here that calls
// create/update/delete on the `recipes` collection.
// YouTube videos: read, create, update. No delete.

export const YT = 'youtube_videos'

export const VIDEO_TYPES = ['New', 'Re-upload'] as const
export const YT_STATUSES = ['Script', 'Shooting', 'Editing', 'Dubbing', 'Ready to Upload', 'Scheduled', 'Published'] as const
const LANGS = ['gu', 'mr', 'ta', 'te', 'en'] as const

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

// ─── Schemas ──────────────────────────────────────────────────────────────────

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
const url = z.string().url().or(z.literal(''))
const translation = z.object({ title: z.string().optional(), description: z.string().optional() })

// Every writable youtube_videos field (all optional; used for create & update).
export const videoFieldsShape = {
  video_name: z.string().min(1).max(300).optional().describe('Working name of the video (required on create)'),
  type: z.enum(VIDEO_TYPES).optional().describe('New or Re-upload'),
  recipe_id: z.string().optional().describe('Id of an existing recipe to link (read-only reference). Empty string to unlink.'),
  upload_date: day.or(z.literal('')).optional().describe('Planned upload date, YYYY-MM-DD'),
  yt_status: z.enum(YT_STATUSES).optional(),
  current_url: url.optional().describe('Old video URL (re-uploads)'),
  new_url: url.optional().describe('URL after publishing'),
  youtube_title: z.string().max(500).optional(),
  backup_title_1: z.string().max(500).optional(),
  backup_title_2: z.string().max(500).optional(),
  thumbnail_text: z.string().max(200).optional(),
  description: z.string().optional().describe('English YouTube description'),
  tags: z.string().max(2000).optional().describe('Comma-separated tags'),
  pinned_comment: z.string().optional(),
  fb_caption: z.string().optional().describe('Facebook caption (English)'),
  script: z.string().optional().describe('Markdown script: 30-sec intro table, steps, callouts, ending line'),
  dubbing_checklist: z.array(z.object({ label: z.string(), done: z.boolean() })).optional(),
  translations: z.object(Object.fromEntries(LANGS.map(l => [l, translation.optional()])) as Record<typeof LANGS[number], z.ZodOptional<typeof translation>>)
    .strict('Unknown language key(s) in translations. Allowed: gu, mr, ta, te, en.')
    .optional().describe('Gujarati (gu), Marathi (mr), Tamil (ta), Telugu (te), English – United States (en): title + description each. On update, languages are merged (only the ones you send change).'),
  notify_subscribers: z.boolean().optional(),
  old_views: z.number().nonnegative().optional(),
  old_avg_pct_viewed: z.number().nonnegative().optional(),
  old_ctr: z.number().nonnegative().optional(),
  old_year: z.number().int().optional(),
  notes: z.string().optional(),
}
export const videoFields = z.object(videoFieldsShape).strict()
export type VideoFields = z.infer<typeof videoFields>

export const resultsShape = {
  day7_retention_30s: z.number().nonnegative().optional().describe('Day-7 retention at 30 s, %'),
  day7_ctr: z.number().nonnegative().optional().describe('Day-7 CTR, %'),
  day14_views: z.number().nonnegative().optional(),
  subs_per_1000: z.number().nonnegative().optional().describe('Subscribers gained per 1,000 views'),
}
export const resultsFields = z.object(resultsShape).strict()

export const searchRecipesShape = {
  query: z.string().optional().describe('Text in the recipe name, or an SL.No'),
  tags: z.array(z.string()).optional().describe('All of these tags must be present'),
  category: z.string().optional(),
  status: z.string().optional().describe('Draft, Ready, Edited, Posted, Uploaded or Done'),
  limit: z.number().int().min(1).max(50).default(20),
}

export const listVideosShape = {
  from_date: day.optional().describe('Upload date from (inclusive), YYYY-MM-DD'),
  to_date: day.optional().describe('Upload date to (inclusive), YYYY-MM-DD'),
  yt_status: z.enum(YT_STATUSES).optional(),
  type: z.enum(VIDEO_TYPES).optional(),
  limit: z.number().int().min(1).max(500).default(200),
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const toPbDate = (d: string) => (d ? `${d} 12:00:00.000Z` : '')
const dayOf = (d: unknown) => (typeof d === 'string' ? d.slice(0, 10) : '')

function toRecord(f: VideoFields): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined) continue
    if (k === 'recipe_id') out.recipe = v
    else if (k === 'upload_date') out.upload_date = toPbDate(v as string)
    else out[k] = v
  }
  return out
}

function videoOut(r: RecordModel, full: boolean) {
  const recipe = r.expand?.recipe as RecordModel | undefined
  const base = {
    id: r.id,
    video_name: r.video_name,
    type: r.type,
    upload_date: dayOf(r.upload_date),
    yt_status: r.yt_status || '',
    youtube_title: r.youtube_title || '',
    recipe: recipe ? { id: recipe.id, sl_no: recipe.sl_no, recipe_name: recipe.recipe_name } : null,
    current_url: r.current_url || '',
    new_url: r.new_url || '',
    updated: r.updated,
  }
  if (!full) return base
  const { collectionId, collectionName, expand, recipe: _r, upload_date, ...rest } = r
  return { ...rest, ...base }
}

async function assertRecipeExists(id: string) {
  if (!id) return
  try { await asService(() => pb.collection('recipes').getOne(id, { fields: 'id' })) }
  catch { throw new HttpError(400, `recipe_id "${id}" does not match any recipe`) }
}

export function mapError(e: unknown): HttpError {
  if (e instanceof HttpError) return e
  if (e instanceof ClientResponseError) {
    const details = e.response?.data && Object.keys(e.response.data).length ? ` ${JSON.stringify(e.response.data)}` : ''
    return new HttpError(e.status || 502, `${e.response?.message || e.message}${details}`)
  }
  if (e instanceof z.ZodError) return new HttpError(400, e.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; '))
  return new HttpError(500, e instanceof Error ? e.message : String(e))
}

// ─── Write log ────────────────────────────────────────────────────────────────

const clip = (v: unknown) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v)
  return s && s.length > 300 ? s.slice(0, 300) + '…' : s
}

async function logWrite(source: string, tool: string, recordId: string, changed: Record<string, unknown>) {
  const entry = {
    tool, record_id: recordId, source,
    changed_fields: Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, clip(v)])),
  }
  console.log(JSON.stringify({ at: new Date().toISOString(), event: 'write', ...entry }))
  try { await asService(() => pb.collection('mcp_write_log').create(entry)) }
  catch (e) { console.error('write-log failed:', mapError(e).message) }
}

// ─── Recipes (READ ONLY) ──────────────────────────────────────────────────────

export async function searchRecipes(input: z.infer<z.ZodObject<typeof searchRecipesShape>>) {
  const parts: string[] = []
  const params: Record<string, unknown> = {}
  const q = input.query?.trim()
  if (q) {
    const n = Number(q.replace(/^#/, ''))
    params.q = q
    if (Number.isInteger(n) && n > 0) { params.n = n; parts.push('(sl_no = {:n} || recipe_name ~ {:q})') }
    else parts.push('recipe_name ~ {:q}')
  }
  input.tags?.forEach((t, i) => { params[`t${i}`] = t; parts.push(`tags ~ {:t${i}}`) })
  if (input.category) { params.c = input.category; parts.push('categories ~ {:c}') }
  if (input.status) { params.s = input.status; parts.push('status = {:s}') }

  const res = await asService(() => pb.collection('recipes').getList(1, input.limit, {
    filter: parts.length ? pb.filter(parts.join(' && '), params) : '',
    sort: '-sl_no',
    fields: 'id,sl_no,recipe_name,tags,categories,status',
  }))
  return {
    total: res.totalItems,
    recipes: res.items.map(r => ({ id: r.id, sl_no: r.sl_no, name: r.recipe_name, tags: r.tags || [], categories: r.categories || [], status: r.status })),
  }
}

export async function getRecipe(ref: { id?: string; sl_no?: number }) {
  if (!ref.id && !ref.sl_no) throw new HttpError(400, 'Pass id or sl_no')
  const r = await asService(() => ref.id
    ? pb.collection('recipes').getOne(ref.id)
    : pb.collection('recipes').getFirstListItem(pb.filter('sl_no = {:n}', { n: ref.sl_no })))
  const videos = await asService(() => pb.collection(YT).getFullList({
    filter: pb.filter('recipe = {:id}', { id: r.id }), sort: 'upload_date', fields: 'id,video_name,type,upload_date,yt_status',
  }))
  return {
    id: r.id,
    sl_no: r.sl_no,
    name: r.recipe_name,
    recipe_text: r.recipe_copy || '',
    note: 'recipe_text contains the ingredients and method as written in the CMS.',
    tags: r.tags || [],
    categories: r.categories || [],
    status: r.status,
    date: dayOf(r.date),
    platforms: r.platforms || [],
    orientation: r.orientation || '',
    youtube_videos: videos.map(v => ({ id: v.id, video_name: v.video_name, type: v.type, upload_date: dayOf(v.upload_date), yt_status: v.yt_status })),
  }
}

// ─── YouTube videos ───────────────────────────────────────────────────────────

export async function listVideos(input: z.infer<z.ZodObject<typeof listVideosShape>>) {
  const parts: string[] = []
  const params: Record<string, unknown> = {}
  if (input.from_date) { params.f = `${input.from_date} 00:00:00.000Z`; parts.push('upload_date >= {:f}') }
  if (input.to_date) { params.t = `${input.to_date} 23:59:59.999Z`; parts.push('upload_date <= {:t}') }
  if (input.yt_status) { params.s = input.yt_status; parts.push('yt_status = {:s}') }
  if (input.type) { params.ty = input.type; parts.push('type = {:ty}') }
  const res = await asService(() => pb.collection(YT).getList(1, input.limit, {
    filter: parts.length ? pb.filter(parts.join(' && '), params) : '',
    sort: 'upload_date,video_name',
    expand: 'recipe',
  }))
  return { total: res.totalItems, videos: res.items.map(r => videoOut(r, false)) }
}

export async function getVideo(id: string) {
  const r = await asService(() => pb.collection(YT).getOne(id, { expand: 'recipe' }))
  return videoOut(r, true)
}

const DEFAULT_CHECKLIST = ['Hindi voiceover recorded', 'Hindi audio synced & mixed', 'Gujarati dub', 'Marathi dub', 'Tamil dub', 'Telugu dub', 'Dubbed audio tracks uploaded to YouTube']
  .map(label => ({ label, done: false }))

export async function createVideo(input: VideoFields, source: string) {
  if (!input.video_name) throw new HttpError(400, 'video_name is required')
  if (!input.type) throw new HttpError(400, 'type is required (New or Re-upload)')
  if (input.recipe_id) await assertRecipeExists(input.recipe_id)
  const data = {
    yt_status: 'Script',
    notify_subscribers: input.type === 'New',
    dubbing_checklist: DEFAULT_CHECKLIST,
    translations: {},
    ...toRecord(input),
  }
  const r = await asService(() => pb.collection(YT).create(data, { expand: 'recipe' }))
  await logWrite(source, 'create_video', r.id, toRecord(input))
  return videoOut(r, true)
}

export async function updateVideo(id: string, fields: VideoFields, source: string, tool = 'update_video') {
  const data = toRecord(fields)
  if (!Object.keys(data).length) throw new HttpError(400, 'No fields to update')
  if (typeof fields.recipe_id === 'string' && fields.recipe_id) await assertRecipeExists(fields.recipe_id)
  const before = await asService(() => pb.collection(YT).getOne(id))
  // Merge translations per language so updating one language never wipes the others.
  if (data.translations && typeof data.translations === 'object') {
    const existing = before.translations && typeof before.translations === 'object' ? before.translations as Record<string, unknown> : {}
    data.translations = { ...existing, ...(data.translations as Record<string, unknown>) }
  }
  const changed = Object.fromEntries(Object.entries(data).filter(([k, v]) => JSON.stringify(before[k] ?? null) !== JSON.stringify(v ?? null)))
  const r = await asService(() => pb.collection(YT).update(id, data, { expand: 'recipe' }))
  if (Object.keys(changed).length) await logWrite(source, tool, id, changed)
  return { changed_fields: Object.keys(changed), video: videoOut(r, true) }
}

export async function addResults(id: string, results: z.infer<typeof resultsFields>, source: string) {
  const data = Object.fromEntries(Object.entries(results).filter(([, v]) => v !== undefined))
  if (!Object.keys(data).length) throw new HttpError(400, 'Pass at least one result value')
  const r = await asService(() => pb.collection(YT).update(id, data))
  await logWrite(source, 'add_results', id, data)
  return {
    id: r.id,
    day7_retention_30s: r.day7_retention_30s, day7_ctr: r.day7_ctr, day14_views: r.day14_views, subs_per_1000: r.subs_per_1000,
  }
}
