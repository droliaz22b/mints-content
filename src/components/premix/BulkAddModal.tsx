import { useState } from 'react'
import { X, Upload } from 'lucide-react'
import { createPremix, PREMIX_STATUSES } from '../../lib/premix'
import type { PremixItem, PremixStatus } from '../../lib/premix'

interface Props {
  defaultStatus: PremixStatus
  startSortOrder: number
  onClose: () => void
  onCreated: (items: PremixItem[]) => void
}

interface ParsedRow {
  title: string
  category: string
}

// One item per line. Columns are TITLE then CATEGORY, split on a TAB if the line
// has one, otherwise on the FIRST comma. No separator → whole line is the title.
function parseLines(text: string): ParsedRow[] {
  const rows: ParsedRow[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    let title = line
    let category = ''
    if (line.includes('\t')) {
      const idx = line.indexOf('\t')
      title = line.slice(0, idx)
      category = line.slice(idx + 1)
    } else if (line.includes(',')) {
      const idx = line.indexOf(',')
      title = line.slice(0, idx)
      category = line.slice(idx + 1)
    }
    title = title.trim()
    category = category.trim()
    if (!title) continue
    rows.push({ title, category })
  }
  return rows
}

export default function BulkAddModal({ defaultStatus, startSortOrder, onClose, onCreated }: Props) {
  const [status, setStatus] = useState<PremixStatus>(defaultStatus)
  const [input, setInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState('')

  const rows = parseLines(input)
  const count = rows.length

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
              {PREMIX_STATUSES.map(s => (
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
              rows={8}
              placeholder={'Besan Premix, Flours\nIdli Premix\tBatters'}
              className="w-full border border-gray-200 rounded-lg p-3 outline-none focus:ring-2 focus:ring-black resize-y text-sm disabled:opacity-50"
            />
            <p className="mt-1.5 text-xs text-gray-500">
              One per line: Title, Category (tab or comma separated). Example: Besan Premix, Flours.
              Sub-category is left blank (filled later on the card).
            </p>
          </div>

          <div className="text-sm text-gray-600">
            {count} {count === 1 ? 'card' : 'cards'} will be added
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
