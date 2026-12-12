import { useEffect, useState } from 'react'
import { X, ArrowUp, ArrowDown, Trash2, Plus } from 'lucide-react'
import {
  createCategory, updateCategory, renameCategory, deleteCategory, countCardsInCategory,
  STAGE_COLOR_KEYS, stageStyle, type PremixCategory,
} from '../../lib/premix'

interface Props {
  categories: PremixCategory[]
  onClose: () => void
  onChanged: () => void | Promise<void>
}

const errMsg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback)

function ColorPicker({ value, onPick, disabled }: { value: string; onPick: (c: string) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1">
      {STAGE_COLOR_KEYS.map(c => (
        <button
          key={c} type="button" title={c} disabled={disabled}
          onClick={() => c !== value && onPick(c)}
          className={`w-4 h-4 rounded-full ${stageStyle(c).dot} ${c === value ? 'ring-2 ring-offset-1 ring-black' : 'opacity-70 hover:opacity-100'} disabled:opacity-40`}
        />
      ))}
    </div>
  )
}

export default function CategoryManagerModal({ categories, onClose, onChanged }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [names, setNames] = useState<Record<string, string>>({})
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [deleting, setDeleting] = useState<{ id: string; count: number; target: string } | null>(null)
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState('gray')

  // Card count per category (refreshed whenever the list changes).
  useEffect(() => {
    let alive = true
    Promise.all(categories.map(c => countCardsInCategory(c.name).then(n => [c.id, n] as const, () => [c.id, -1] as const)))
      .then(entries => { if (alive) setCounts(Object.fromEntries(entries)) })
    return () => { alive = false }
  }, [categories])

  const nameTaken = (name: string, exceptId?: string) =>
    categories.some(c => c.id !== exceptId && c.name.trim().toLowerCase() === name.trim().toLowerCase())

  async function run(fn: () => Promise<unknown>, fallback: string) {
    setBusy(true); setError('')
    try { await fn(); await onChanged() }
    catch (e) { setError(errMsg(e, fallback)) }
    finally { setBusy(false) }
  }

  function commitRename(cat: PremixCategory) {
    const draft = names[cat.id]
    if (draft === undefined) return
    const name = draft.trim()
    const reset = () => setNames(n => { const m = { ...n }; delete m[cat.id]; return m })
    if (name === cat.name) { reset(); return }
    if (!name) { setError('Category name cannot be empty.'); reset(); return }
    if (nameTaken(name, cat.id)) { setError(`A category named "${name}" already exists.`); reset(); return }
    run(async () => { await renameCategory(cat, name); reset() }, 'Rename failed')
  }

  function swap(i: number, j: number) {
    const a = categories[i], b = categories[j]
    if (!a || !b) return
    run(async () => {
      const ao = a.sort_order, bo = b.sort_order === a.sort_order ? a.sort_order + (j > i ? 1 : -1) : b.sort_order
      await updateCategory(a.id, { sort_order: bo })
      await updateCategory(b.id, { sort_order: ao })
    }, 'Reorder failed')
  }

  async function startDelete(cat: PremixCategory) {
    setBusy(true); setError(''); setDeleting(null)
    let count = 0
    try { count = await countCardsInCategory(cat.name) }
    catch (e) { setError(errMsg(e, 'Could not count cards')); setBusy(false); return }
    setBusy(false)
    if (count === 0) {
      if (!confirm(`Delete category "${cat.name}"?`)) return
      run(() => deleteCategory(cat, null), 'Delete failed')
    } else {
      const other = categories.find(c => c.id !== cat.id)
      setDeleting({ id: cat.id, count, target: other?.name || '' })
    }
  }

  function confirmDelete(cat: PremixCategory, target: string | null) {
    if (!deleting) return
    const n = deleting.count
    const what = target
      ? `move ${n} card${n === 1 ? '' : 's'} to "${target}"`
      : `leave ${n} card${n === 1 ? '' : 's'} with no category`
    if (!confirm(`Delete category "${cat.name}" and ${what}?`)) return
    run(async () => { await deleteCategory(cat, target); setDeleting(null) }, 'Delete failed')
  }

  function addCategory() {
    const name = newName.trim()
    if (!name) { setError('Category name cannot be empty.'); return }
    if (nameTaken(name)) { setError(`A category named "${name}" already exists.`); return }
    const maxOrder = Math.max(0, ...categories.map(c => c.sort_order || 0))
    run(async () => {
      await createCategory({ name, color: newColor, sort_order: maxOrder + 1000 })
      setNewName(''); setNewColor('gray')
    }, 'Could not add category')
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-xl shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-gray-100 sticky top-0 bg-white z-10">
          <h2 className="font-semibold">Manage categories</h2>
          <button onClick={onClose} disabled={busy} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 disabled:opacity-50">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-3">
          {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</div>}

          {categories.length === 0 && <p className="text-sm text-gray-500">No categories yet.</p>}

          <ul className="space-y-2">
            {categories.map((c, i) => {
              const others = categories.filter(o => o.id !== c.id)
              const n = counts[c.id]
              return (
                <li key={c.id} className="border border-gray-200 rounded-lg p-2.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${stageStyle(c.color).dot}`} />
                    <input
                      value={names[c.id] ?? c.name}
                      disabled={busy}
                      onChange={e => setNames(m => ({ ...m, [c.id]: e.target.value }))}
                      onBlur={() => commitRename(c)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                        if (e.key === 'Escape') setNames(m => { const x = { ...m }; delete x[c.id]; return x })
                      }}
                      className="flex-1 min-w-0 text-sm border border-gray-200 rounded px-2 py-1 outline-none focus:ring-2 focus:ring-black disabled:opacity-50"
                    />
                    <span className="text-xs text-gray-400 flex-shrink-0 w-14 text-right" title="Cards in this category">
                      {n === undefined || n < 0 ? '…' : `${n} card${n === 1 ? '' : 's'}`}
                    </span>
                    <button onClick={() => swap(i, i - 1)} disabled={busy || i === 0} title="Move up" className="p-1 rounded hover:bg-gray-100 disabled:opacity-30"><ArrowUp size={14} /></button>
                    <button onClick={() => swap(i, i + 1)} disabled={busy || i === categories.length - 1} title="Move down" className="p-1 rounded hover:bg-gray-100 disabled:opacity-30"><ArrowDown size={14} /></button>
                    <button
                      onClick={() => startDelete(c)} disabled={busy}
                      title="Delete category"
                      className="p-1 rounded text-red-600 hover:bg-red-50 disabled:opacity-30"
                    ><Trash2 size={14} /></button>
                  </div>
                  <ColorPicker value={c.color} disabled={busy} onPick={col => run(() => updateCategory(c.id, { color: col }), 'Colour change failed')} />
                  {deleting?.id === c.id && (
                    <div className="space-y-2 text-sm bg-red-50 border border-red-200 rounded-lg px-2.5 py-2">
                      <p>{deleting.count} card{deleting.count === 1 ? '' : 's'} use this category. What should happen to {deleting.count === 1 ? 'it' : 'them'}?</p>
                      {others.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span>Move {deleting.count} card{deleting.count === 1 ? '' : 's'} to</span>
                          <select
                            value={deleting.target} disabled={busy}
                            onChange={e => setDeleting({ ...deleting, target: e.target.value })}
                            className="border border-gray-200 rounded px-2 py-1 bg-white"
                          >
                            {others.map(o => <option key={o.id} value={o.name}>{o.name}</option>)}
                          </select>
                          <button onClick={() => confirmDelete(c, deleting.target)} disabled={busy || !deleting.target} className="px-2.5 py-1 text-white bg-red-600 rounded hover:bg-red-700 disabled:opacity-50">
                            Move &amp; delete
                          </button>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <button onClick={() => confirmDelete(c, null)} disabled={busy} className="px-2.5 py-1 text-red-700 border border-red-300 bg-white rounded hover:bg-red-100 disabled:opacity-50">
                          Leave them with no category &amp; delete
                        </button>
                        <button onClick={() => setDeleting(null)} disabled={busy} className="px-2 py-1 rounded hover:bg-white/60">Cancel</button>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>

          <div className="border border-dashed border-gray-300 rounded-lg p-2.5 space-y-2">
            <div className="flex items-center gap-2">
              <input
                value={newName} disabled={busy} placeholder="New category name"
                onChange={e => setNewName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') addCategory() }}
                className="flex-1 min-w-0 text-sm border border-gray-200 rounded px-2 py-1 outline-none focus:ring-2 focus:ring-black disabled:opacity-50"
              />
              <button onClick={addCategory} disabled={busy || !newName.trim()} className="flex items-center gap-1 px-3 py-1 text-sm bg-black text-white rounded hover:bg-gray-800 disabled:opacity-50">
                <Plus size={14} /> Add category
              </button>
            </div>
            <ColorPicker value={newColor} disabled={busy} onPick={setNewColor} />
          </div>
        </div>

        <div className="flex justify-end px-4 sm:px-6 py-4 border-t border-gray-100 sticky bottom-0 bg-white">
          <button onClick={onClose} disabled={busy} className="px-4 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50">
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
