import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Trash2, Check, X, Upload, ChevronDown, ChevronRight, CheckSquare, Square, Pencil, Layers, Tags } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import BulkAddModal from '../components/premix/BulkAddModal'
import StageManagerModal from '../components/premix/StageManagerModal'
import CategoryManagerModal from '../components/premix/CategoryManagerModal'
import {
  listPremix, createPremix, updatePremix, deletePremix, premixCompare, reorderPatches,
  listStages, stageStyle, PREMIX_STATUSES, type PremixItem, type PremixStatus, type PremixStage,
  listCategories, createCategory, ensureCategories, type PremixCategory,
} from '../lib/premix'

const CARD_DRAG = 'text/plain'
const COLLAPSE_KEY = 'premix-collapsed-groups'
const NO_CATEGORY = 'No category'
const UNASSIGNED = 'Unassigned'
const FALLBACK_COLORS = ['amber', 'yellow', 'orange', 'purple', 'sky', 'green']
const FALLBACK_STAGES: PremixStage[] = PREMIX_STATUSES.map((name, i) => ({
  id: `default-${i}`, name, color: FALLBACK_COLORS[i] || 'gray', sort_order: (i + 1) * 1000,
}))
// Column key for cards whose status matches no stage (kept distinct from any real stage name).
const UNASSIGNED_KEY = '\u0000unassigned'

// Collapse key for one category group inside one stage column.
const groupKey = (status: string, category: string) => `${status}|${category}`
// Category names are matched case-insensitively against the categories table.
const catKey = (name: string) => name.trim().toLowerCase()
const CATEGORY_DATALIST = 'premix-category-options'

type MoveFn = (list: PremixItem[], movedId: string, beforeId: string | null, extra?: Partial<PremixItem>) => void

export default function PremixCourse() {
  const { user } = useAuth()
  const canEdit = user?.role !== 'viewer'

  const [items, setItems] = useState<PremixItem[]>([])
  const [stages, setStages] = useState<PremixStage[]>([])
  const [stagesMissing, setStagesMissing] = useState(false)
  const [stagesOpen, setStagesOpen] = useState(false)
  const [catTable, setCatTable] = useState<PremixCategory[]>([])
  const [categoriesMissing, setCategoriesMissing] = useState(false)
  const [catsOpen, setCatsOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '[]')) } catch { return new Set() }
  })

  useEffect(() => { localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...collapsed])) }, [collapsed])

  const toggleCollapse = (k: string) => setCollapsed(s => {
    const n = new Set(s)
    if (n.has(k)) n.delete(k); else n.add(k)
    return n
  })

  const selectMany = (ids: string[], on: boolean) => setSelected(s => {
    const n = new Set(s)
    for (const id of ids) { if (on) n.add(id); else n.delete(id) }
    return n
  })

  const load = useCallback(async () => {
    setError('')
    try {
      const [its, sts, cats] = await Promise.all([
        listPremix(),
        // premix_stages may not exist yet (migration 0004 not applied) → fall back to
        // the built-in stages so the board still loads.
        listStages().then(
          s => { setStagesMissing(false); return s },
          () => { setStagesMissing(true); return FALLBACK_STAGES },
        ),
        // premix_categories may not exist yet (migration 0005 not applied) → no table categories.
        listCategories().then(
          c => { setCategoriesMissing(false); return c },
          () => { setCategoriesMissing(true); return [] as PremixCategory[] },
        ),
      ])
      setItems(its); setStages(sts); setCatTable(cats)
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load the board.') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  const reloadCategories = useCallback(async () => {
    try { setCatTable(await listCategories()); setCategoriesMissing(false) }
    catch { /* keep what we have */ }
  }, [])

  // Add a category name to the table if it's new (no-op when the table isn't migrated).
  async function ensureCategory(name: string) {
    const n = name.trim()
    if (!n || categoriesMissing || catTable.some(c => catKey(c.name) === catKey(n))) return
    try {
      const added = await ensureCategories([n], catTable)
      if (added.length) await reloadCategories()
    } catch { /* card keeps its category text either way */ }
  }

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

  // Card edit form save: also registers a newly typed category.
  const patchCard = (id: string, data: Partial<PremixItem>) => {
    patch(id, data)
    if (data.category) ensureCategory(data.category)
  }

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
  const stageNames = useMemo(() => stages.map(s => s.name), [stages])
  const stageByName = useMemo(() => new Map(stages.map(s => [s.name, s])), [stages])
  const colKey = useCallback((status: string) => (stageByName.has(status) ? status : UNASSIGNED_KEY), [stageByName])
  const cardClass = useCallback((status: string) => stageStyle(stageByName.get(status)?.color).card, [stageByName])
  const hasUnassigned = useMemo(() => items.some(i => !stageByName.has(i.status)), [items, stageByName])
  const columnCount = stages.length + (hasUnassigned ? 1 : 0)
  // Table categories (by sort_order) first, then names only found on cards (first-appearance order).
  const catIndex = useMemo(() => new Map(catTable.map((c, i) => [catKey(c.name), i])), [catTable])
  const catColor = useMemo(() => new Map(catTable.map(c => [catKey(c.name), c.color])), [catTable])
  const categories = useMemo(() => {
    const out = catTable.map(c => c.name)
    const seen = new Set(out.map(catKey))
    for (const v of sorted) {
      const c = (v.category || '').trim()
      if (c && !seen.has(catKey(c))) { seen.add(catKey(c)); out.push(c) }
    }
    return out
  }, [catTable, sorted])
  const categoryRank = useCallback((name: string) => {
    if (!name) return Number.MAX_SAFE_INTEGER
    const i = catIndex.get(catKey(name))
    return i === undefined ? catTable.length + categories.findIndex(c => catKey(c) === catKey(name)) : i
  }, [catIndex, catTable.length, categories])
  const categoryDot = useCallback((name: string) => stageStyle(catColor.get(catKey(name))).dot, [catColor])
  const allGroupKeys = useMemo(
    () => [...new Set(items.map(i => groupKey(colKey(i.status), (i.category || '').trim())))],
    [items, colKey],
  )

  function exitSelect() { setSelectMode(false); setSelected(new Set()) }

  // Bulk: move selected cards to a stage (appended to the end of that column).
  function bulkStatus(status: PremixStatus) {
    const ids = sorted.filter(v => selected.has(v.id)).map(v => v.id)
    if (!ids.length) return
    const maxOrder = Math.max(0, ...items.map(i => i.sort_order || 0))
    const patches: Record<string, Partial<PremixItem>> = {}
    ids.forEach((id, i) => { patches[id] = { status, sort_order: maxOrder + (i + 1) * 1000 } })
    applyPatches(patches)
  }

  function bulkCategory(category: string) {
    const patches: Record<string, Partial<PremixItem>> = {}
    for (const id of selected) patches[id] = { category }
    applyPatches(patches)
  }

  async function bulkNewCategory(name: string) {
    const existing = catTable.find(c => catKey(c.name) === catKey(name))
    if (existing) { bulkCategory(existing.name); return }
    if (!categoriesMissing) {
      try {
        const maxOrder = Math.max(0, ...catTable.map(c => c.sort_order || 0))
        await createCategory({ name, color: 'gray', sort_order: maxOrder + 1000 })
        await reloadCategories()
      } catch (e) {
        alert(e instanceof Error ? e.message : 'Could not create category')
        return
      }
    }
    bulkCategory(name)
  }

  async function bulkDelete() {
    const ids = [...selected]
    if (!ids.length || !confirm(`Delete ${ids.length} card${ids.length === 1 ? '' : 's'}? This cannot be undone.`)) return
    setItems(vs => vs.filter(v => !selected.has(v.id)))
    setSelected(new Set())
    const results = await Promise.allSettled(ids.map(id => deletePremix(id)))
    const failed = results.filter(r => r.status === 'rejected').length
    if (failed) { alert(`${failed} card${failed === 1 ? '' : 's'} could not be deleted.`); load() }
  }

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div>
          <h1 className="text-xl font-semibold">Premix Course</h1>
          <p className="text-sm text-gray-500">{items.length} card{items.length === 1 ? '' : 's'} · drag between stages to update progress</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => setCollapsed(new Set(allGroupKeys))} className="px-3 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50">
            Collapse all
          </button>
          <button onClick={() => setCollapsed(new Set())} className="px-3 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50">
            Expand all
          </button>
          {canEdit && (
            <button
              onClick={() => (selectMode ? exitSelect() : (setSelectMode(true), setEditing(null)))}
              className={`flex items-center gap-1.5 px-3 py-2 text-sm border rounded-lg ${selectMode ? 'bg-blue-50 border-blue-300 text-blue-800' : 'border-gray-200 hover:bg-gray-50'}`}
            >
              <CheckSquare size={14} /> {selectMode ? 'Done selecting' : 'Select'}
            </button>
          )}
          {canEdit && (
            <button onClick={() => setStagesOpen(true)} className="flex items-center gap-1.5 px-3 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50">
              <Layers size={14} /> Stages
            </button>
          )}
          {canEdit && !categoriesMissing && (
            <button onClick={() => setCatsOpen(true)} className="flex items-center gap-1.5 px-3 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50">
              <Tags size={14} /> Categories
            </button>
          )}
          {canEdit && (
            <button onClick={() => setBulkOpen(true)} className="flex items-center gap-1.5 px-3 py-2 text-sm bg-black text-white rounded-lg hover:bg-gray-800">
              <Upload size={14} /> Bulk add
            </button>
          )}
        </div>
      </div>

      {selectMode && (
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 bg-white border border-blue-200 shadow-sm rounded-lg px-3 py-2 text-sm">
          <span className="font-medium">{selected.size} selected</span>
          <button onClick={() => setSelected(new Set(items.map(i => i.id)))} className="px-2 py-1 rounded hover:bg-gray-100">Select all</button>
          <button onClick={() => setSelected(new Set())} disabled={!selected.size} className="px-2 py-1 rounded hover:bg-gray-100 disabled:opacity-40">Clear</button>
          <span className="w-px h-5 bg-gray-200" />
          <select
            value="" disabled={!selected.size}
            onChange={e => { if (e.target.value) bulkStatus(e.target.value as PremixStatus) }}
            className="border border-gray-200 rounded-lg px-2 py-1 bg-white disabled:opacity-40"
          >
            <option value="">Move to stage…</option>
            {stageNames.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select
            value="" disabled={!selected.size}
            onChange={e => {
              const val = e.target.value
              if (!val) return
              if (val === '__new') {
                const name = prompt('New category name')?.trim()
                if (name) bulkNewCategory(name)
              } else if (val === '__none') bulkCategory('')
              else bulkCategory(val)
            }}
            className="border border-gray-200 rounded-lg px-2 py-1 bg-white disabled:opacity-40"
          >
            <option value="">Move to category…</option>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
            <option value="__new">+ New category…</option>
            <option value="__none">Remove category</option>
          </select>
          <button
            onClick={bulkDelete} disabled={!selected.size}
            className="flex items-center gap-1 px-2.5 py-1 text-red-700 border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-40"
          >
            <Trash2 size={13} /> Delete
          </button>
          <button onClick={exitSelect} className="ml-auto p-1 rounded text-gray-500 hover:bg-gray-100" title="Exit select mode"><X size={16} /></button>
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}
      {(stagesMissing || categoriesMissing) && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {stagesMissing && categoriesMissing
            ? 'Using the default stages. Editing stages and categories will work after the database updates (migrations 1797000004 and 1797000005) are applied.'
            : stagesMissing
              ? 'Using the default stages. Editing stages will work after the database update (migration 1797000004) is applied.'
              : 'Category editing will work after the database update (migration 1797000005) is applied.'}
        </p>
      )}
      <datalist id={CATEGORY_DATALIST}>
        {categories.map(c => <option key={c} value={c} />)}
      </datalist>
      {loading ? (
        <p className="text-sm text-gray-400 py-10 text-center">Loading…</p>
      ) : (
        <div
          className="grid grid-cols-2 sm:grid-cols-3 lg:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))] gap-3 items-start"
          style={{ '--cols': Math.max(1, columnCount) } as React.CSSProperties}
        >
          {stages.map(st => {
            const s = st.name
            const columnItems = sorted.filter(v => v.status === s)
            return (
              <BoardColumn
                key={st.id} status={s} label={s} dotClass={stageStyle(st.color).dot} cardClass={cardClass}
                items={columnItems} canEdit={canEdit} droppable
                editing={editing} setEditing={setEditing}
                selectMode={selectMode} selected={selected} onSelectMany={selectMany}
                collapsed={collapsed} onToggleCollapse={toggleCollapse}
                categoryRank={categoryRank} categoryDot={categoryDot}
                onManageCategories={categoriesMissing ? undefined : () => setCatsOpen(true)}
                onDropEnd={id => move(columnItems, id, null, { status: s })}
                onDropBefore={(id, beforeId) => move(columnItems, id, beforeId, {
                  status: s,
                  // Dropping onto a card also moves the dragged card into that card's category group.
                  category: (columnItems.find(x => x.id === beforeId)?.category || '').trim(),
                })}
                onAdd={title => add(s, title)}
                onManage={() => setStagesOpen(true)}
                onPatch={patchCard}
                onDelete={remove}
              />
            )
          })}
          {hasUnassigned && (() => {
            const columnItems = sorted.filter(v => !stageByName.has(v.status))
            return (
              <BoardColumn
                key={UNASSIGNED_KEY} status={UNASSIGNED_KEY} label={UNASSIGNED} dotClass={stageStyle().dot} cardClass={cardClass}
                items={columnItems} canEdit={canEdit} droppable={false}
                editing={editing} setEditing={setEditing}
                selectMode={selectMode} selected={selected} onSelectMany={selectMany}
                collapsed={collapsed} onToggleCollapse={toggleCollapse}
                categoryRank={categoryRank} categoryDot={categoryDot}
                onManageCategories={categoriesMissing ? undefined : () => setCatsOpen(true)}
                onDropEnd={() => {}} onDropBefore={() => {}} onAdd={() => {}}
                onPatch={patchCard}
                onDelete={remove}
              />
            )
          })()}
        </div>
      )}

      {bulkOpen && (
        <BulkAddModal
          stages={stageNames}
          defaultStatus={stageNames[0] || ''}
          startSortOrder={Math.max(0, ...items.map(i => i.sort_order || 0)) + 1000}
          onClose={() => setBulkOpen(false)}
          onCreated={created => setItems(vs => [...vs, ...created])}
          categories={catTable}
          categoriesEnabled={!categoriesMissing}
          onCategoriesChanged={reloadCategories}
        />
      )}

      {stagesOpen && (
        <StageManagerModal stages={stages} onClose={() => setStagesOpen(false)} onChanged={load} />
      )}

      {catsOpen && (
        <CategoryManagerModal categories={catTable} onClose={() => setCatsOpen(false)} onChanged={load} />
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

function BoardColumn({
  status, label, dotClass, cardClass, items, canEdit, droppable, editing, setEditing, selectMode, selected, onSelectMany,
  collapsed, onToggleCollapse, categoryRank, categoryDot, onManageCategories, onDropEnd, onDropBefore, onAdd, onManage, onPatch, onDelete,
}: {
  status: string; label: string; dotClass: string; cardClass: (status: string) => string
  items: PremixItem[]; canEdit: boolean; droppable: boolean; onManage?: () => void
  editing: string | null; setEditing: (id: string | null) => void
  selectMode: boolean; selected: Set<string>; onSelectMany: (ids: string[], on: boolean) => void
  collapsed: Set<string>; onToggleCollapse: (key: string) => void
  categoryRank: (name: string) => number; categoryDot: (name: string) => string; onManageCategories?: () => void
  onDropEnd: (id: string) => void; onDropBefore: (id: string, beforeId: string) => void
  onAdd: (title: string) => void; onPatch: (id: string, data: Partial<PremixItem>) => void; onDelete: (id: string) => void
}) {
  const { over, props } = useDropZone(onDropEnd, canEdit && droppable && !selectMode)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')

  // Group by category: table order first, then card-only categories (first appearance), uncategorised last.
  const groups = useMemo(() => {
    const m = new Map<string, PremixItem[]>()
    for (const v of items) {
      const k = (v.category || '').trim()
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(v)
    }
    return [...m.entries()]
      .sort(([a], [b]) => categoryRank(a) - categoryRank(b))
      .map(([category, list]) => ({ category, list }))
  }, [items, categoryRank])
  // No headers when nothing in the column has a category.
  const showHeaders = groups.some(g => g.category !== '')

  const allIds = items.map(v => v.id)
  const allSelected = allIds.length > 0 && allIds.every(id => selected.has(id))

  function submit() {
    if (draft.trim()) onAdd(draft)
    setDraft(''); setAdding(false)
  }

  return (
    <div {...props} className={`min-w-0 bg-gray-50 border rounded-lg p-2 space-y-2 min-h-[200px] ${over ? 'border-blue-400 bg-blue-50/40' : 'border-gray-200'}`}>
      <div className="flex items-center gap-2 px-1">
        {selectMode && (
          <button onClick={() => onSelectMany(allIds, !allSelected)} disabled={!allIds.length} title="Select whole stage" className="text-gray-500 hover:text-black disabled:opacity-30">
            {allSelected ? <CheckSquare size={14} /> : <Square size={14} />}
          </button>
        )}
        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${dotClass}`} />
        <span className="text-sm font-medium truncate" title={label}>{label}</span>
        <span className="text-xs text-gray-400 ml-auto flex-shrink-0">{items.length}</span>
        {canEdit && !selectMode && onManage && (
          <button onClick={onManage} title="Edit stages" className="p-0.5 rounded text-gray-400 hover:text-black hover:bg-gray-100 flex-shrink-0">
            <Pencil size={12} />
          </button>
        )}
      </div>

      {groups.map(({ category, list }) => {
        const key = groupKey(status, category)
        const isCollapsed = showHeaders && collapsed.has(key)
        const ids = list.map(v => v.id)
        const groupAll = ids.every(id => selected.has(id))
        return (
          <div key={key} className="space-y-1.5">
            {showHeaders && (
              <div className="flex items-center gap-1 px-0.5 pt-1">
                {selectMode && (
                  <button onClick={() => onSelectMany(ids, !groupAll)} title="Select this category" className="text-gray-500 hover:text-black flex-shrink-0">
                    {groupAll ? <CheckSquare size={13} /> : <Square size={13} />}
                  </button>
                )}
                <button
                  onClick={() => onToggleCollapse(key)}
                  className="flex items-center gap-1 min-w-0 flex-1 text-left text-xs font-semibold text-gray-600 hover:text-black rounded px-0.5 py-0.5 hover:bg-gray-100"
                >
                  {isCollapsed ? <ChevronRight size={13} className="flex-shrink-0" /> : <ChevronDown size={13} className="flex-shrink-0" />}
                  {category && <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${categoryDot(category)}`} />}
                  <span className="truncate" title={category || NO_CATEGORY}>{category || NO_CATEGORY}</span>
                  <span className="ml-auto font-normal text-gray-400 flex-shrink-0">{list.length}</span>
                </button>
                {canEdit && !selectMode && onManageCategories && (
                  <button onClick={onManageCategories} title="Edit categories" className="p-0.5 rounded text-gray-400 hover:text-black hover:bg-gray-100 flex-shrink-0">
                    <Pencil size={11} />
                  </button>
                )}
              </div>
            )}
            {!isCollapsed && list.map(v => (
              <PremixCard
                key={v.id} v={v} canEdit={canEdit} styleCard={cardClass(v.status)} droppable={droppable}
                isEditing={!selectMode && editing === v.id}
                selectMode={selectMode} isSelected={selected.has(v.id)}
                onToggleSelect={() => onSelectMany([v.id], !selected.has(v.id))}
                onEdit={() => setEditing(v.id)}
                onClose={() => setEditing(null)}
                onDropBefore={id => onDropBefore(id, v.id)}
                onPatch={onPatch} onDelete={onDelete}
              />
            ))}
          </div>
        )
      })}

      {canEdit && droppable && !selectMode && (adding ? (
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

function PremixCard({ v, canEdit, styleCard, droppable, isEditing, selectMode, isSelected, onToggleSelect, onEdit, onClose, onDropBefore, onPatch, onDelete }: {
  v: PremixItem; canEdit: boolean; styleCard: string; droppable: boolean; isEditing: boolean
  selectMode: boolean; isSelected: boolean; onToggleSelect: () => void
  onEdit: () => void; onClose: () => void; onDropBefore: (movedId: string) => void
  onPatch: (id: string, data: Partial<PremixItem>) => void; onDelete: (id: string) => void
}) {
  const style = { card: styleCard }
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
            value={category} onChange={e => setCategory(e.target.value)} placeholder="Category" list={CATEGORY_DATALIST}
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

  if (selectMode) {
    return (
      <div
        onClick={onToggleSelect}
        className={`flex items-start gap-2 border rounded-md select-none px-2.5 py-2 text-sm cursor-pointer ${style.card}
          ${isSelected ? 'ring-2 ring-blue-500' : 'hover:shadow-sm'}`}
      >
        <span className="mt-0.5 flex-shrink-0">{isSelected ? <CheckSquare size={14} /> : <Square size={14} className="opacity-50" />}</span>
        <span className="font-medium break-words min-w-0">{v.title || '(untitled)'}</span>
      </div>
    )
  }

  const dropProps = canEdit && droppable ? {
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
