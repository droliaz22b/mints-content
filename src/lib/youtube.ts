import { pb } from './pocketbase'

// ─── YouTube Calendar ─────────────────────────────────────────────────────────
// Everything here reads/writes ONLY the separate `youtube_videos` collection.
// The `recipes` collection is only ever READ (search + linking by id) — never
// created, updated or deleted from this feature.

export const YT_COLLECTION = 'youtube_videos'

export type VideoType = 'New' | 'Re-upload'
export const VIDEO_TYPES: VideoType[] = ['New', 'Re-upload']

export type YtStatus =
  | 'Script' | 'Shooting' | 'Editing' | 'Dubbing' | 'Ready to Upload' | 'Scheduled' | 'Published'
export const YT_STATUSES: YtStatus[] = [
  'Script', 'Shooting', 'Editing', 'Dubbing', 'Ready to Upload', 'Scheduled', 'Published',
]

// Tailwind classes per status (card background / border / dot).
export const STATUS_STYLE: Record<YtStatus | '', { card: string; dot: string }> = {
  '':                { card: 'bg-gray-50 border-gray-200 text-gray-700',       dot: 'bg-gray-300' },
  Script:            { card: 'bg-slate-50 border-slate-300 text-slate-800',    dot: 'bg-slate-400' },
  Shooting:          { card: 'bg-amber-50 border-amber-300 text-amber-900',    dot: 'bg-amber-400' },
  Editing:           { card: 'bg-orange-50 border-orange-300 text-orange-900', dot: 'bg-orange-500' },
  Dubbing:           { card: 'bg-purple-50 border-purple-300 text-purple-900', dot: 'bg-purple-500' },
  'Ready to Upload': { card: 'bg-sky-50 border-sky-300 text-sky-900',          dot: 'bg-sky-500' },
  Scheduled:         { card: 'bg-blue-50 border-blue-400 text-blue-900',       dot: 'bg-blue-600' },
  Published:         { card: 'bg-green-50 border-green-400 text-green-900',    dot: 'bg-green-600' },
}

export const LANGS = [
  { code: 'gu', label: 'Gujarati' },
  { code: 'mr', label: 'Marathi' },
  { code: 'ta', label: 'Tamil' },
  { code: 'te', label: 'Telugu' },
] as const
export type LangCode = typeof LANGS[number]['code']
export type Translations = Partial<Record<LangCode, { title?: string; description?: string }>>

export interface ChecklistItem { label: string; done: boolean }

export const DEFAULT_DUBBING_CHECKLIST: ChecklistItem[] = [
  { label: 'Hindi voiceover recorded', done: false },
  { label: 'Hindi audio synced & mixed', done: false },
  { label: 'Gujarati dub', done: false },
  { label: 'Marathi dub', done: false },
  { label: 'Tamil dub', done: false },
  { label: 'Telugu dub', done: false },
  { label: 'Dubbed audio tracks uploaded to YouTube', done: false },
]

export interface RecipeRef { id: string; sl_no: number; recipe_name: string }

export interface YoutubeVideo {
  id: string
  recipe: string
  video_name: string
  type: VideoType
  upload_date: string
  yt_status: YtStatus | ''
  current_url: string
  new_url: string
  youtube_title: string
  backup_title_1: string
  backup_title_2: string
  thumbnail_text: string
  description: string
  tags: string
  pinned_comment: string
  fb_caption: string
  script: string
  dubbing_checklist: ChecklistItem[] | null
  translations: Translations | null
  notify_subscribers: boolean
  old_views: number
  old_avg_pct_viewed: number
  old_ctr: number
  old_year: number
  notes: string
  day7_retention_30s: number
  day7_ctr: number
  day14_views: number
  subs_per_1000: number
  created: string
  updated: string
  expand?: { recipe?: RecipeRef }
}

// ─── Dates ────────────────────────────────────────────────────────────────────
// upload_date is a calendar day. We store it as "YYYY-MM-DD 12:00:00.000Z" and
// always read it with slice(0, 10), so it never shifts across timezones.

export function toPbDate(day: string): string {
  return day ? `${day} 12:00:00.000Z` : ''
}
export function dayOf(pbDate: string | undefined | null): string {
  return pbDate ? pbDate.slice(0, 10) : ''
}
export function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

// ─── Data access ──────────────────────────────────────────────────────────────

const SUMMARY_FIELDS = [
  'id', 'video_name', 'type', 'upload_date', 'yt_status', 'youtube_title', 'thumbnail_text', 'recipe',
  'current_url', 'new_url', 'updated', 'description', 'tags', 'script', 'notes', 'expand.recipe.id', 'expand.recipe.sl_no', 'expand.recipe.recipe_name',
].join(',')

export async function listVideos(): Promise<YoutubeVideo[]> {
  return pb.collection(YT_COLLECTION).getFullList<YoutubeVideo>({
    sort: 'upload_date,video_name',
    expand: 'recipe',
    fields: SUMMARY_FIELDS,
  })
}

export async function getVideo(id: string): Promise<YoutubeVideo> {
  return pb.collection(YT_COLLECTION).getOne<YoutubeVideo>(id, { expand: 'recipe' })
}

export async function createVideo(data: Partial<YoutubeVideo>): Promise<YoutubeVideo> {
  return pb.collection(YT_COLLECTION).create<YoutubeVideo>(data)
}

export async function updateVideo(id: string, data: Partial<YoutubeVideo>): Promise<YoutubeVideo> {
  return pb.collection(YT_COLLECTION).update<YoutubeVideo>(id, data, { expand: 'recipe' })
}

// READ-ONLY recipe search by name or SL.No (for linking a video to a recipe).
export async function searchRecipes(q: string, limit = 15): Promise<RecipeRef[]> {
  const term = q.trim()
  if (!term) return []
  const num = Number(term.replace(/^#/, ''))
  const filter = Number.isInteger(num) && num > 0
    ? pb.filter('sl_no = {:n} || recipe_name ~ {:q}', { n: num, q: term })
    : pb.filter('recipe_name ~ {:q}', { q: term })
  const res = await pb.collection('recipes').getList<RecipeRef>(1, limit, {
    filter, sort: '-sl_no', fields: 'id,sl_no,recipe_name',
  })
  return res.items
}

// READ-ONLY: the recipe text (ingredients + method) used as AI input.
export async function getRecipeCopy(id: string): Promise<{ recipe_name: string; recipe_copy: string }> {
  return pb.collection('recipes').getOne(id, { fields: 'recipe_name,recipe_copy' })
}

export function newVideoDefaults(type: VideoType): Partial<YoutubeVideo> {
  return {
    type,
    yt_status: 'Script',
    notify_subscribers: type === 'New',
    dubbing_checklist: DEFAULT_DUBBING_CHECKLIST.map(i => ({ ...i })),
    translations: {},
  }
}

export function displayTitle(v: Pick<YoutubeVideo, 'video_name' | 'youtube_title'>): string {
  return v.video_name || v.youtube_title || '(untitled)'
}
