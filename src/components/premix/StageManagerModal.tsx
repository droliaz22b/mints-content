import { useState } from 'react'
import { X, ArrowUp, ArrowDown, Trash2, Plus } from 'lucide-react'
import {
  createStage, updateStage, renameStage, deleteStage, countCardsInStage,
  STAGE_COLOR_KEYS, stageStyle, type PremixStage,
} from '../../lib/premix'

interface Props {
  stages: PremixStage[]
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

export default function StageManagerModal({ stages, onClose, onChanged }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [names, setNames] = useState<Record<string, string>>({})
  const [deleting, setDeleting] = useState<{ id: string; count: number; target: string } | null>(null)
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState('gray')

  const nameTaken = (name: string, exceptId?: string) =>
    stages.some(s => s.id !== exceptId && s.name.trim().toLowerCase() === name.trim().toLowerCase())

  async function run(fn: () => Promise<unknown>, fallback: string) {
    setBusy(true); setError('')
    try { await fn(); await onChanged() }
    catch (e) { setError(errMsg(e, fallback)) }
    finally { setBusy(false) }
  }

  function commitRename(stage: PremixStage) {
    const draft = names[stage.id]
    if (draft === undefined) return
    const name = draft.trim()
    const reset = () => setNames(n => { const m = { ...n }; delete m[stage.id]; return m })
    if (name === stage.name) { reset(); return }
    if (!name) { setError('Stage name cannot be empty.'); reset(); return }
    if (nameTaken(name, stage.id)) { setError(`A stage named "${name}" already exists.`); reset(); return }
    run(async () => { await renameStage(stage, name); reset() }, 'Rename failed')
  }

  function swap(i: number, j: number) {
    const a = stages[i], b = stages[j]
    if (!a || !b) return
    run(async () => {
      // Guard against equal sort_order values so the swap actually changes the order.
      const ao = a.sort_order, bo = b.sort_order === a.sort_order ? a.sort_order + (j > i ? 1 : -1) : b.sort_order
      await updateStage(a.id, { sort_order: bo })
      await updateStage(b.id, { sort_order: ao })
    }, 'Reorder failed')
  }

  async function startDelete(stage: PremixStage) {
    if (stages.length <= 1) { setError('You need at least one stage.'); return }
    setBusy(true); setError('')
    let count = 0
    try { count = await countCardsInStage(stage.name) }
    catch (e) { setError(errMsg(e, 'Could not count cards')); setBusy(false); return }
    setBusy(false)
    if (count === 0) {
      if (!confirm(`Delete stage "${stage.name}"?`)) return
      run(() => deleteStage(stage, null), 'Delete failed')
    } else {
      const other = stages.find(s => s.id !== stage.id)
      setDeleting({ id: stage.id, count, target: other?.name || '' })
    }
  }

  function confirmDeleteMove(stage: PremixStage) {
    if (!deleting?.target) return
    run(async () => { await deleteStage(stage, deleting.target); setDeleting(null) }, 'Delete failed')
  }

  function addStage() {
    const name = newName.trim()
    if (!name) { setError('Stage name cannot be empty.'); return }
    if (nameTaken(name)) { setError(`A stage named "${name}" already exists.`); return }
    const maxOrder = Math.max(0, ...stages.map(s => s.sort_order || 0))
    run(async () => {
      await createStage({ name, color: newColor, sort_order: maxOrder + 1000 })
      setNewName(''); setNewColor('gray')
    }, 'Could not add stage')
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-xl shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-gray-100 sticky top-0 bg-white z-10">
          <h2 className="font-semibold">Manage stages</h2>
          <button onClick={onClose} disabled={busy} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 disabled:opacity-50">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-3">
          {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</div>}

          <ul className="space-y-2">
            {stages.map((s, i) => (
              <li key={s.id} className="border border-gray-200 rounded-lg p-2.5 space-y-2">
                <div className="flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${stageStyle(s.color).dot}`} />
                  <input
                    value={names[s.id] ?? s.name}
                    disabled={busy}
                    onChange={e => setNames(n => ({ ...n, [s.id]: e.target.value }))}
                    onBlur={() => commitRename(s)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                      if (e.key === 'Escape') setNames(n => { const m = { ...n }; delete m[s.id]; return m })
                    }}
                    className="flex-1 min-w-0 text-sm border border-gray-200 rounded px-2 py-1 outline-none focus:ring-2 focus:ring-black disabled:opacity-50"
                  />
                  <button onClick={() => swap(i, i - 1)} disabled={busy || i === 0} title="Move up" className="p-1 rounded hover:bg-gray-100 disabled:opacity-30"><ArrowUp size={14} /></button>
                  <button onClick={() => swap(i, i + 1)} disabled={busy || i === stages.length - 1} title="Move down" className="p-1 rounded hover:bg-gray-100 disabled:opacity-30"><ArrowDown size={14} /></button>
                  <button
                    onClick={() => startDelete(s)} disabled={busy || stages.length <= 1}
                    title={stages.length <= 1 ? 'Cannot delete the last stage' : 'Delete stage'}
                    className="p-1 rounded text-red-600 hover:bg-red-50 disabled:opacity-30"
                  ><Trash2 size={14} /></button>
                </div>
                <ColorPicker value={s.color} disabled={busy} onPick={c => run(() => updateStage(s.id, { color: c }), 'Colour change failed')} />
                {deleting?.id === s.id && (
                  <div className="flex flex-wrap items-center gap-2 text-sm bg-red-50 border border-red-200 rounded-lg px-2.5 py-2">
                    <span>Move {deleting.count} card{deleting.count === 1 ? '' : 's'} to…</span>
                    <select
                      value={deleting.target} disabled={busy}
                      onChange={e => setDeleting({ ...deleting, target: e.target.value })}
                      className="border border-gray-200 rounded px-2 py-1 bg-white"
                    >
                      {stages.filter(o => o.id !== s.id).map(o => <option key={o.id} value={o.name}>{o.name}</option>)}
                    </select>
                    <button onClick={() => confirmDeleteMove(s)} disabled={busy || !deleting.target} className="px-2.5 py-1 text-white bg-red-600 rounded hover:bg-red-700 disabled:opacity-50">
                      Move &amp; delete
                    </button>
                    <button onClick={() => setDeleting(null)} disabled={busy} className="px-2 py-1 rounded hover:bg-white/60">Cancel</button>
                  </div>
                )}
              </li>
            ))}
          </ul>

          <div className="border border-dashed border-gray-300 rounded-lg p-2.5 space-y-2">
            <div className="flex items-center gap-2">
              <input
                value={newName} disabled={busy} placeholder="New stage name"
                onChange={e => setNewName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') addStage() }}
                className="flex-1 min-w-0 text-sm border border-gray-200 rounded px-2 py-1 outline-none focus:ring-2 focus:ring-black disabled:opacity-50"
              />
              <button onClick={addStage} disabled={busy || !newName.trim()} className="flex items-center gap-1 px-3 py-1 text-sm bg-black text-white rounded hover:bg-gray-800 disabled:opacity-50">
                <Plus size={14} /> Add stage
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
