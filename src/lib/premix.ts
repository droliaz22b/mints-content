import { pb } from './pocketbase'

// ─── Premix Course ──────────────────────────────────────────────────────────────
// Self-contained board for managing the Premix Course pipeline. Reads/writes ONLY
// the separate `premix_course` collection — it touches nothing else.

export const PREMIX_COLLECTION = 'premix_course'

export const PREMIX_STAGES_COLLECTION = 'premix_stages'

// Status is the name of a user-editable stage (premix_stages).
export type PremixStatus = string

export interface PremixStage {
  id: string
  name: string
  color: string
  sort_order: number
}

// Default stage names — fallback only (the real list lives in premix_stages).
export const PREMIX_STATUSES: string[] = [
  'Shooting', 'Intro Shoot', '1st Edit', 'Edit Check', 'Final Edit', 'Ready to Upload',
]

// Tailwind classes per stage colour (card background / border / dot).
// Keep full literal class strings so Tailwind picks them up.
export const STAGE_COLORS: Record<string, { card: string; dot: string }> = {
  gray:   { card: 'bg-gray-50 border-gray-200 text-gray-700',       dot: 'bg-gray-300' },
  amber:  { card: 'bg-amber-50 border-amber-300 text-amber-900',    dot: 'bg-amber-400' },
  yellow: { card: 'bg-yellow-50 border-yellow-300 text-yellow-900', dot: 'bg-yellow-500' },
  orange: { card: 'bg-orange-50 border-orange-300 text-orange-900', dot: 'bg-orange-500' },
  red:    { card: 'bg-red-50 border-red-300 text-red-900',          dot: 'bg-red-500' },
  pink:   { card: 'bg-pink-50 border-pink-300 text-pink-900',       dot: 'bg-pink-500' },
  purple: { card: 'bg-purple-50 border-purple-300 text-purple-900', dot: 'bg-purple-500' },
  sky:    { card: 'bg-sky-50 border-sky-300 text-sky-900',          dot: 'bg-sky-500' },
  teal:   { card: 'bg-teal-50 border-teal-300 text-teal-900',       dot: 'bg-teal-500' },
  green:  { card: 'bg-green-50 border-green-400 text-green-900',    dot: 'bg-green-600' },
}
export const STAGE_COLOR_KEYS = Object.keys(STAGE_COLORS)

export function stageStyle(color?: string): { card: string; dot: string } {
  return (color && STAGE_COLORS[color]) || STAGE_COLORS.gray
}

// Legacy per-status styles for the default stage names (fallback only).
export const PREMIX_STYLE: Record<string, { card: string; dot: string }> = {
  '':                STAGE_COLORS.gray,
  Shooting:          STAGE_COLORS.amber,
  'Intro Shoot':     STAGE_COLORS.yellow,
  '1st Edit':        STAGE_COLORS.orange,
  'Edit Check':      STAGE_COLORS.purple,
  'Final Edit':      STAGE_COLORS.sky,
  'Ready to Upload': STAGE_COLORS.green,
}

export interface PremixItem {
  id: string
  title: string
  category: string
  sub_category: string
  status: PremixStatus | ''
  notes: string
  sort_order: number
  created: string
  updated: string
}

// ─── Data access ──────────────────────────────────────────────────────────────

export async function listPremix(): Promise<PremixItem[]> {
  return pb.collection(PREMIX_COLLECTION).getFullList<PremixItem>({ sort: 'sort_order,title' })
}

export async function createPremix(data: Partial<PremixItem>): Promise<PremixItem> {
  return pb.collection(PREMIX_COLLECTION).create<PremixItem>(data)
}

export async function updatePremix(id: string, data: Partial<PremixItem>): Promise<PremixItem> {
  return pb.collection(PREMIX_COLLECTION).update<PremixItem>(id, data)
}

export async function deletePremix(id: string): Promise<void> {
  await pb.collection(PREMIX_COLLECTION).delete(id)
}

// ─── Stages ───────────────────────────────────────────────────────────────────

export async function listStages(): Promise<PremixStage[]> {
  return pb.collection(PREMIX_STAGES_COLLECTION).getFullList<PremixStage>({ sort: 'sort_order,name' })
}

export async function createStage(data: { name: string; color: string; sort_order: number }): Promise<PremixStage> {
  return pb.collection(PREMIX_STAGES_COLLECTION).create<PremixStage>(data)
}

export async function updateStage(id: string, data: Partial<PremixStage>): Promise<PremixStage> {
  return pb.collection(PREMIX_STAGES_COLLECTION).update<PremixStage>(id, data)
}

async function cardsInStage(name: string): Promise<PremixItem[]> {
  return pb.collection(PREMIX_COLLECTION).getFullList<PremixItem>({
    filter: pb.filter('status = {:name}', { name }),
  })
}

export async function countCardsInStage(name: string): Promise<number> {
  const res = await pb.collection(PREMIX_COLLECTION).getList(1, 1, {
    filter: pb.filter('status = {:name}', { name }),
    fields: 'id',
  })
  return res.totalItems
}

// Rename the stage and move every card that used the old name.
export async function renameStage(stage: PremixStage, newName: string): Promise<PremixStage> {
  const name = newName.trim()
  if (!name || name === stage.name) return stage
  const updated = await updateStage(stage.id, { name })
  const cards = await cardsInStage(stage.name)
  for (const c of cards) await updatePremix(c.id, { status: name })
  return updated
}

// Delete a stage. Cards in it move to `moveCardsTo`; with null, refuses if any exist.
export async function deleteStage(stage: PremixStage, moveCardsTo: string | null): Promise<void> {
  const cards = await cardsInStage(stage.name)
  if (cards.length) {
    if (moveCardsTo === null) throw new Error('Stage has cards')
    for (const c of cards) await updatePremix(c.id, { status: moveCardsTo })
  }
  await pb.collection(PREMIX_STAGES_COLLECTION).delete(stage.id)
}

// ─── Categories ───────────────────────────────────────────────────────────────
// Managed list in premix_categories. Cards still store the category NAME as text
// in premix_course.category. Colours use the same palette as stages
// (STAGE_COLORS / stageStyle).

export const PREMIX_CATEGORIES_COLLECTION = 'premix_categories'

export interface PremixCategory {
  id: string
  name: string
  color: string
  sort_order: number
}

export async function listCategories(): Promise<PremixCategory[]> {
  return pb.collection(PREMIX_CATEGORIES_COLLECTION).getFullList<PremixCategory>({ sort: 'sort_order,name' })
}

export async function createCategory(data: { name: string; color: string; sort_order: number }): Promise<PremixCategory> {
  return pb.collection(PREMIX_CATEGORIES_COLLECTION).create<PremixCategory>(data)
}

export async function updateCategory(id: string, data: Partial<PremixCategory>): Promise<PremixCategory> {
  return pb.collection(PREMIX_CATEGORIES_COLLECTION).update<PremixCategory>(id, data)
}

async function cardsInCategory(name: string): Promise<PremixItem[]> {
  return pb.collection(PREMIX_COLLECTION).getFullList<PremixItem>({
    filter: pb.filter('category = {:name}', { name }),
  })
}

export async function countCardsInCategory(name: string): Promise<number> {
  const res = await pb.collection(PREMIX_COLLECTION).getList(1, 1, {
    filter: pb.filter('category = {:name}', { name }),
    fields: 'id',
  })
  return res.totalItems
}

// Rename the category and update every card that used the old name.
export async function renameCategory(cat: PremixCategory, newName: string): Promise<PremixCategory> {
  const name = newName.trim()
  if (!name || name === cat.name) return cat
  const updated = await updateCategory(cat.id, { name })
  const cards = await cardsInCategory(cat.name)
  for (const c of cards) await updatePremix(c.id, { category: name })
  return updated
}

// Delete a category. Its cards move to `moveCardsTo`; with null they become uncategorised ('').
export async function deleteCategory(cat: PremixCategory, moveCardsTo: string | null): Promise<void> {
  const target = moveCardsTo ?? ''
  const cards = await cardsInCategory(cat.name)
  for (const c of cards) await updatePremix(c.id, { category: target })
  await pb.collection(PREMIX_CATEGORIES_COLLECTION).delete(cat.id)
}

// Create records (gray, appended after the current max sort_order) for any
// trimmed, non-empty names not already in `existing` (case-insensitive).
// Returns the newly created categories; individual failures are skipped.
export async function ensureCategories(names: string[], existing: PremixCategory[]): Promise<PremixCategory[]> {
  const known = new Set(existing.map(c => c.name.trim().toLowerCase()))
  let max = existing.reduce((m, c) => Math.max(m, c.sort_order || 0), 0)
  const created: PremixCategory[] = []
  for (const raw of names) {
    const name = (raw || '').trim()
    const key = name.toLowerCase()
    if (!name || known.has(key)) continue
    known.add(key)
    try {
      max += 1000
      created.push(await createCategory({ name, color: 'gray', sort_order: max }))
    } catch {
      // ignore (e.g. created concurrently / unique-index clash)
    }
  }
  return created
}

// ─── Manual order ─────────────────────────────────────────────────────────────
// sort_order > 0 = placed manually (ascending). 0/unset sorts after, by title.

export function premixCompare(a: PremixItem, b: PremixItem): number {
  const x = a.sort_order > 0 ? a.sort_order : 0
  const y = b.sort_order > 0 ? b.sort_order : 0
  if (x && y && x !== y) return x - y
  if (x && !y) return -1
  if (!x && y) return 1
  return (a.title || '').localeCompare(b.title || '')
}

// Move `movedId` before `beforeId` (null = to the end) inside `list` (already in
// display order). Returns the sort_order patches to save — usually just one
// (midpoint between neighbours); renumbers the list only when it has to.
export function reorderPatches(list: PremixItem[], movedId: string, beforeId: string | null): Record<string, number> {
  const rest = list.filter(v => v.id !== movedId)
  const idx = beforeId ? Math.max(0, rest.findIndex(v => v.id === beforeId)) : rest.length
  const prev = rest[idx - 1], next = rest[idx]
  const p = prev?.sort_order > 0 ? prev.sort_order : null
  const n = next?.sort_order > 0 ? next.sort_order : null
  const prevOk = !prev || p !== null, nextOk = !next || n !== null
  if (prevOk && nextOk) {
    let pos: number | null = null
    if (p !== null && n !== null) pos = p < n && (p + n) / 2 !== p && (p + n) / 2 !== n ? (p + n) / 2 : null
    else if (p !== null) pos = p + 1000
    else if (n !== null) pos = n / 2
    else pos = 1000
    if (pos !== null) return { [movedId]: pos }
  }
  // Renumber the whole list in its new order.
  const moved = list.find(v => v.id === movedId)
  const ordered = [...rest]
  if (moved) ordered.splice(idx, 0, moved)
  const out: Record<string, number> = {}
  ordered.forEach((v, i) => { const s = (i + 1) * 1000; if (v.sort_order !== s || v.id === movedId) out[v.id] = s })
  return out
}
