import { useState } from 'react'
import { X, Upload } from 'lucide-react'
import { createPremix, ensureCategories } from '../../lib/premix'
import type { PremixItem, PremixStatus, PremixCategory } from '../../lib/premix'

interface Props {
  stages: string[]
  defaultStatus: PremixStatus
  startSortOrder: number
  onClose: () => void
  onCreated: (items: PremixItem[]) => void
  /** Categories from the premix_categories table (empty if not migrated). */
  categories?: PremixCategory[]
  /** True when the premix_categories table exists → new category names get added to it. */
  categoriesEnabled?: boolean
  /** Called after new categories were added to the table. */
  onCategoriesChanged?: () => void
}

interface ParsedRow {
  title: string
  category: string
}

// A heading line sets the category for the lines under it:
//   **Breakfast Premix (17)**   or   ## Breakfast Premix   (trailing "(17)" / ":" dropped)
const HEADING = /^(?:\*\*(.+?)\*\*|#{1,6}\s+(.+?))\s*:?\s*$/
// "1. ", "2) ", "- ", "* ", "• " prefixes are stripped from item lines.
const LIST_PREFIX = /^(?:\d+[.)]|[-*•])\s+/

// One item per line. Columns are TITLE then CATEGORY, split on a TAB if the line
// has one, otherwise on the FIRST comma. No separator → whole line is the title,
// and the category comes from the nearest heading above it (if any).
function parseLines(text: string): ParsedRow[] {
  const rows: ParsedRow[] = []
  let current = ''
  for (const raw of text.split('\n')) {
    let line = raw.trim()
    if (!line) continue
    const h = line.match(HEADING)
    if (h) {
      current = (h[1] ?? h[2]).replace(/\s*\(\d+\)\s*$/, '').trim()
      continue
    }
    line = line.replace(LIST_PREFIX, '').trim()
    if (!line) continue
    let title = line
    let category = ''
    if (line.includes('\t')) {
      const idx = line.indexOf('\t')
      title = line.slice(0, idx)
      category = line.slice(idx + 1)
    } else if (!current && line.includes(',')) {
      // Under a heading, commas belong to the title ("Dal, Rice Khichdi Premix").
      const idx = line.indexOf(',')
      title = line.slice(0, idx)
      category = line.slice(idx + 1)
    }
    title = title.trim()
    category = category.trim() || current
    if (!title) continue
    rows.push({ title, category })
  }
  return rows
}

export default function BulkAddModal({
  stages, defaultStatus, startSortOrder, onClose, onCreated, categories = [], categoriesEnabled = false, onCategoriesChanged,
}: Props) {
  const [status, setStatus] = useState<PremixStatus>(defaultStatus)
  const [input, setInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState('')

  const rows = parseLines(input)
  const count = rows.length
  const byCategory = rows.reduce<Record<string, number>>((m, r) => {
    const k = r.category || 'No category'
    m[k] = (m[k] || 0) + 1
    return m
  }, {})

  async function handleSubmit() {
    if (count === 0 || saving) return
    setSaving(true)
    const created: PremixItem[] = []
    let fail = 0
    for (let i = 0; i < rows.length; i++) {
      setProgress(`Adding ${i + 1} / ${rows.length}…`)
      try {
        const item = await createPremix({
          title: rows[i].title,
          category: rows[i].category,
          sub_category: '',
          notes: '',
          status,
          sort_order: startSortOrder + i * 1000,
        })
        created.push(item)
      } catch {
        fail++
      }
    }
    // Register any new category names in the categories table.
    const newCats = [...new Set(created.map(c => (c.category || '').trim()).filter(Boolean))]
    if (categoriesEnabled && newCats.length) {
      try {
        const added = await ensureCategories(newCats, categories)
        if (added.length) onCategoriesChanged?.()
      } catch {
        // Cards are created; the category list can be fixed in "Categories".
      }
    }
    setProgress(fail > 0 ? `Done — ${created.length} added, ${fail} failed.` : '')
    setSaving(false)
    onCreated(created)
    onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-xl shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-gray-100 sticky top-0 bg-white">
          <h2 className="font-semibold">Bulk add cards</h2>
          <button
            onClick={onClose}
            disabled={saving}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Stage</label>
            <select
              value={status}
              onChange={e => setStatus(e.target.value as PremixStatus)}
              disabled={saving}
              className="w-full border border-gray-200 rounded-lg p-2.5 text-sm outline-none focus:ring-2 focus:ring-black bg-white disabled:opacity-50"
            >
              {stages.map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Cards</label>
            <textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              disabled={saving}
              rows={10}
              placeholder={'**Breakfast Premix (17)**\n1. Poha Premix\n2. Upma Premix\n\n**Chutney Premix (6)**\n1. Green Chutney Premix\n\nBesan Premix, Flours'}
              className="w-full border border-gray-200 rounded-lg p-3 outline-none focus:ring-2 focus:ring-black resize-y text-sm disabled:opacity-50"
            />
            <p className="mt-1.5 text-xs text-gray-500">
              One per line. A heading line like <b>**Breakfast Premix (17)**</b> or <b>## Breakfast Premix</b> sets
              the category for the items below it (numbers like "1." are removed). You can also write
              Title, Category on one line (tab or comma). Sub-category is left blank.
            </p>
          </div>

          <div className="text-sm text-gray-600 space-y-1">
            <div>{count} {count === 1 ? 'card' : 'cards'} will be added</div>
            {count > 0 && (
              <div className="flex flex-wrap gap-1">
                {Object.entries(byCategory).map(([k, n]) => (
                  <span key={k} className="text-xs bg-gray-100 border border-gray-200 rounded px-1.5 py-0.5">{k} · {n}</span>
                ))}
              </div>
            )}
          </div>

          {progress && (
            <div className="text-sm text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-4 py-3">
              {progress}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3 px-4 sm:px-6 py-4 border-t border-gray-100 sticky bottom-0 bg-white">
          <button
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={count === 0 || saving}
            className="flex items-center gap-2 px-5 py-2 text-sm bg-black text-white rounded-lg hover:bg-gray-800 disabled:opacity-50"
          >
            <Upload size={14} /> Add {count} {count === 1 ? 'card' : 'cards'}
          </button>
        </div>
      </div>
    </div>
  )
}
