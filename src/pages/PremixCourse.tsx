import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Trash2, Check, X, Upload } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import BulkAddModal from '../components/premix/BulkAddModal'
import {
  listPremix, createPremix, updatePremix, deletePremix, premixCompare, reorderPatches,
  PREMIX_STATUSES, PREMIX_STYLE, type PremixItem, type PremixStatus,
} from '../lib/premix'

const CARD_DRAG = 'text/plain'

type MoveFn = (list: PremixItem[], movedId: string, beforeId: string | null, extra?: Partial<PremixItem>) => void

export default function PremixCourse() {
  const { user } = useAuth()
  const canEdit = user?.role !== 'viewer'

  const [items, setItems] = useState<PremixItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [bulkOpen, setBulkOpen] = useState(false)

  const load = useCallback(async () => {
    setError('')
    try { setItems(await listPremix()) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load the board.') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  // Optimistic update of one or more records.
  async function applyPatches(patches: Record<string, Partial<PremixItem>>) {
    const ids = Object.keys(patches)
    if (!ids.length) return
    setItems(vs => vs.map(v => (patches[v.id] ? { ...v, ...patches[v.id] } : v)))
    try {
      for (const id of ids) await updatePremix(id, patches[id])
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Update failed')
      load()
    }
  }

  const patch = (id: string, data: Partial<PremixItem>) => applyPatches({ [id]: data })

  const move: MoveFn = (list, movedId, beforeId, extra = {}) => {
    if (movedId === beforeId) return
    const orders = reorderPatches(list, movedId, beforeId)
    const patches: Record<string, Partial<PremixItem>> = {}
    for (const [id, sort_order] of Object.entries(orders)) patches[id] = { sort_order }
    patches[movedId] = { ...(patches[movedId] || {}), ...extra }
    applyPatches(patches)
  }

  async function add(status: PremixStatus, title: string) {
    const t = title.trim()
    if (!t) return
    const maxOrder = Math.max(0, ...items.map(i => i.sort_order || 0))
    try {
      const created = await createPremix({ title: t, status, notes: '', sort_order: maxOrder + 1000 })
      setItems(vs => [...vs, created])
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Could not add card')
    }
  }

  async function remove(id: string) {
    if (!confirm('Delete this card?')) return
    const prev = items
    setItems(vs => vs.filter(v => v.id !== id))
    setEditing(null)
    try { await deletePremix(id) }
    catch (e) { alert(e instanceof Error ? e.message : 'Delete failed'); setItems(prev) }
  }

  const sorted = useMemo(() => [...items].sort(premixCompare), [items])

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div>
          <h1 className="text-xl font-semibold">Premix Course</h1>
          <p className="text-sm text-gray-500">{items.length} card{items.length === 1 ? '' : 's'} · drag between stages to update progress</p>
        </div>
        {canEdit && (
          <button onClick={() => setBulkOpen(true)} className="flex items-center gap-1.5 px-3 py-2 text-sm bg-black text-white rounded-lg hover:bg-gray-800">
            <Upload size={14} /> Bulk add
          </button>
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading ? (
        <p className="text-sm text-gray-400 py-10 text-center">Loading…</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-start">
          {PREMIX_STATUSES.map(s => {
            const columnItems = sorted.filter(v => v.status === s)
            return (
              <BoardColumn
                key={s} status={s} items={columnItems} canEdit={canEdit}
                editing={editing} setEditing={setEditing}
                onDropEnd={id => move(columnItems, id, null, { status: s })}
                onDropBefore={(id, beforeId) => move(columnItems, id, beforeId, { status: s })}
                onAdd={title => add(s, title)}
                onPatch={patch}
                onDelete={remove}
              />
            )
          })}
        </div>
      )}

      {bulkOpen && (
        <BulkAddModal
          defaultStatus="Shooting"
          startSortOrder={Math.max(0, ...items.map(i => i.sort_order || 0)) + 1000}
          onClose={() => setBulkOpen(false)}
          onCreated={created => setItems(vs => [...vs, ...created])}
        />
      )}
    </div>
  )
}

// Drop on the empty part of a column → move to its end.
function useDropZone(onDropId: (id: string) => void, enabled: boolean) {
  const [over, setOver] = useState(false)
  return {
    over,
    props: enabled ? {
      onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(CARD_DRAG)) { e.preventDefault(); setOver(true) } },
      onDragLeave: () => setOver(false),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault(); setOver(false)
        const id = e.dataTransfer.getData(CARD_DRAG)
        if (id) onDropId(id)
      },
    } : {},
  }
}

function BoardColumn({ status, items, canEdit, editing, setEditing, onDropEnd, onDropBefore, onAdd, onPatch, onDelete }: {
  status: PremixStatus; items: PremixItem[]; canEdit: boolean
  editing: string | null; setEditing: (id: string | null) => void
  onDropEnd: (id: string) => void; onDropBefore: (id: string, beforeId: string) => void
  onAdd: (title: string) => void; onPatch: (id: string, data: Partial<PremixItem>) => void; onDelete: (id: string) => void
}) {
  const { over, props } = useDropZone(onDropEnd, canEdit)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')

  function submit() {
    if (draft.trim()) onAdd(draft)
    setDraft(''); setAdding(false)
  }

  return (
    <div {...props} className={`min-w-0 bg-gray-50 border rounded-lg p-2 space-y-2 min-h-[200px] ${over ? 'border-blue-400 bg-blue-50/40' : 'border-gray-200'}`}>
      <div className="flex items-center gap-2 px-1">
        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${PREMIX_STYLE[status].dot}`} />
        <span className="text-sm font-medium truncate" title={status}>{status}</span>
        <span className="text-xs text-gray-400 ml-auto flex-shrink-0">{items.length}</span>
      </div>

      {items.map(v => (
        <PremixCard
          key={v.id} v={v} canEdit={canEdit}
          isEditing={editing === v.id}
          onEdit={() => setEditing(v.id)}
          onClose={() => setEditing(null)}
          onDropBefore={id => onDropBefore(id, v.id)}
          onPatch={onPatch} onDelete={onDelete}
        />
      ))}

      {canEdit && (adding ? (
        <div className="bg-white border border-gray-300 rounded-md p-1.5">
          <textarea
            autoFocus value={draft} onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() } if (e.key === 'Escape') { setDraft(''); setAdding(false) } }}
            rows={2} placeholder="Card title…"
            className="w-full text-sm resize-none outline-none"
          />
          <div className="flex items-center gap-1 justify-end">
            <button onClick={submit} className="p-1 rounded text-green-700 hover:bg-green-50"><Check size={14} /></button>
            <button onClick={() => { setDraft(''); setAdding(false) }} className="p-1 rounded text-gray-500 hover:bg-gray-100"><X size={14} /></button>
          </div>
        </div>
      ) : (
        <button onClick={() => setAdding(true)} className="w-full flex items-center gap-1.5 px-2 py-1.5 text-xs text-gray-500 hover:text-black hover:bg-gray-100 rounded-md">
          <Plus size={13} /> Add card
        </button>
      ))}
    </div>
  )
}

function PremixCard({ v, canEdit, isEditing, onEdit, onClose, onDropBefore, onPatch, onDelete }: {
  v: PremixItem; canEdit: boolean; isEditing: boolean
  onEdit: () => void; onClose: () => void; onDropBefore: (movedId: string) => void
  onPatch: (id: string, data: Partial<PremixItem>) => void; onDelete: (id: string) => void
}) {
  const style = PREMIX_STYLE[v.status || '']
  const [over, setOver] = useState(false)
  const [title, setTitle] = useState(v.title)
  const [category, setCategory] = useState(v.category || '')
  const [subCategory, setSubCategory] = useState(v.sub_category || '')
  const [notes, setNotes] = useState(v.notes || '')

  useEffect(() => {
    if (isEditing) {
      setTitle(v.title); setCategory(v.category || ''); setSubCategory(v.sub_category || ''); setNotes(v.notes || '')
    }
  }, [isEditing, v.title, v.category, v.sub_category, v.notes])

  function save() {
    const data: Partial<PremixItem> = {}
    if (title.trim() && title !== v.title) data.title = title.trim()
    if (category !== (v.category || '')) data.category = category.trim()
    if (subCategory !== (v.sub_category || '')) data.sub_category = subCategory.trim()
    if (notes !== (v.notes || '')) data.notes = notes
    if (Object.keys(data).length) onPatch(v.id, data)
    onClose()
  }

  if (isEditing) {
    return (
      <div className={`border rounded-md p-2 space-y-2 ${style.card}`}>
        <input
          autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder="Title"
          className="w-full text-sm font-medium bg-white/70 border border-gray-300 rounded px-1.5 py-1 outline-none"
        />
        <div className="grid grid-cols-2 gap-1.5">
          <input
            value={category} onChange={e => setCategory(e.target.value)} placeholder="Category"
            className="w-full text-xs bg-white/70 border border-gray-300 rounded px-1.5 py-1 outline-none"
          />
          <input
            value={subCategory} onChange={e => setSubCategory(e.target.value)} placeholder="Sub-category"
            className="w-full text-xs bg-white/70 border border-gray-300 rounded px-1.5 py-1 outline-none"
          />
        </div>
        <textarea
          value={notes} onChange={e => setNotes(e.target.value)} rows={3} placeholder="Notes…"
          className="w-full text-xs bg-white/70 border border-gray-300 rounded px-1.5 py-1 outline-none resize-none"
        />
        <div className="flex items-center gap-1">
          <button onClick={save} className="flex items-center gap-1 px-2 py-1 text-xs bg-black text-white rounded"><Check size={12} /> Save</button>
          <button onClick={onClose} className="px-2 py-1 text-xs text-gray-600 hover:bg-white/60 rounded">Cancel</button>
          <button onClick={() => onDelete(v.id)} className="ml-auto p-1 text-red-600 hover:bg-red-50 rounded" title="Delete"><Trash2 size={13} /></button>
        </div>
      </div>
    )
  }

  const dropProps = canEdit ? {
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(CARD_DRAG)) { e.preventDefault(); e.stopPropagation(); setOver(true) } },
    onDragLeave: () => setOver(false),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault(); e.stopPropagation(); setOver(false)
      const id = e.dataTransfer.getData(CARD_DRAG)
      if (id && id !== v.id) onDropBefore(id)
    },
  } : {}

  return (
    <div
      draggable={canEdit}
      onDragStart={e => { e.dataTransfer.setData(CARD_DRAG, v.id); e.dataTransfer.effectAllowed = 'move' }}
      {...dropProps}
      onClick={() => canEdit && onEdit()}
      title={v.notes || v.title}
      className={`border rounded-md select-none px-2.5 py-2 text-sm ${canEdit ? 'cursor-pointer hover:shadow-sm' : ''} ${style.card}
        ${over ? 'shadow-[0_-3px_0_0_#3b82f6]' : ''}`}
    >
      <span className="font-medium break-words">{v.title || '(untitled)'}</span>
      {(v.category || v.sub_category) && (
        <div className="mt-1 flex flex-wrap gap-1">
          {v.category && <span className="inline-block text-[10px] font-medium bg-white/70 border border-current/20 rounded px-1 py-px opacity-80">{v.category}</span>}
          {v.sub_category && <span className="inline-block text-[10px] bg-white/50 border border-current/20 rounded px-1 py-px opacity-70">{v.sub_category}</span>}
        </div>
      )}
      {v.notes && <p className="mt-1 text-[11px] opacity-70 line-clamp-2 whitespace-pre-wrap">{v.notes}</p>}
    </div>
  )
}
