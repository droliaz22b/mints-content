import { pb } from './pocketbase'

// ─── Premix Course ──────────────────────────────────────────────────────────────
// Self-contained board for managing the Premix Course pipeline. Reads/writes ONLY
// the separate `premix_course` collection — it touches nothing else.

export const PREMIX_COLLECTION = 'premix_course'

export type PremixStatus =
  | 'Shooting' | 'Intro Shoot' | '1st Edit' | 'Edit Check' | 'Final Edit' | 'Ready to Upload'
export const PREMIX_STATUSES: PremixStatus[] = [
  'Shooting', 'Intro Shoot', '1st Edit', 'Edit Check', 'Final Edit', 'Ready to Upload',
]

// Tailwind classes per status (card background / border / dot).
export const PREMIX_STYLE: Record<PremixStatus | '', { card: string; dot: string }> = {
  '':                { card: 'bg-gray-50 border-gray-200 text-gray-700',       dot: 'bg-gray-300' },
  Shooting:          { card: 'bg-amber-50 border-amber-300 text-amber-900',    dot: 'bg-amber-400' },
  'Intro Shoot':     { card: 'bg-yellow-50 border-yellow-300 text-yellow-900', dot: 'bg-yellow-500' },
  '1st Edit':        { card: 'bg-orange-50 border-orange-300 text-orange-900', dot: 'bg-orange-500' },
  'Edit Check':      { card: 'bg-purple-50 border-purple-300 text-purple-900', dot: 'bg-purple-500' },
  'Final Edit':      { card: 'bg-sky-50 border-sky-300 text-sky-900',          dot: 'bg-sky-500' },
  'Ready to Upload': { card: 'bg-green-50 border-green-400 text-green-900',    dot: 'bg-green-600' },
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
