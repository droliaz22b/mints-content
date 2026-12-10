import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, ArrowDown, ExternalLink, GripVertical } from 'lucide-react'
import ScriptView from './ScriptView'
import {
  dayOf, toPbDate, displayTitle, manualCompare, YT_STATUSES, VIDEO_TYPES, STATUS_STYLE,
  type YoutubeVideo, type YtStatus,
} from '../../lib/youtube'

// Notion-style table for the YouTube Calendar.
// - One-line cells; clicking a text cell opens an expanding editor over the cell.
// - Status / Type → pick list, Upload date → date picker.
// - Clicking the video name opens the entry page (unchanged behaviour).
// - Drag a header to reorder columns (saved per browser).
// Writes go to youtube_videos only, via onPatch.

type Kind = 'title' | 'longtext' | 'text' | 'status' | 'type' | 'date' | 'url' | 'recipe'
interface Col { key: string; label: string; kind: Kind; width: number }

const COLUMNS: Col[] = [
  { key: 'video_name', label: 'Video name', kind: 'title', width: 230 },
  { key: 'script', label: 'Script', kind: 'longtext', width: 320 },
  { key: 'youtube_title', label: 'YouTube Title', kind: 'text', width: 260 },
  { key: 'description', label: 'Description', kind: 'longtext', width: 260 },
  { key: 'yt_status', label: 'Status', kind: 'status', width: 150 },
  { key: 'tags', label: 'Tags', kind: 'longtext', width: 220 },
  { key: 'thumbnail_text', label: 'Thumbnail Text', kind: 'text', width: 170 },
  { key: 'type', label: 'Type', kind: 'type', width: 120 },
  { key: 'upload_date', label: 'Upload Date', kind: 'date', width: 140 },
  { key: 'current_url', label: 'Current URL', kind: 'url', width: 220 },
  { key: 'notes', label: 'Notes', kind: 'longtext', width: 260 },
  { key: 'recipe', label: 'Recipe', kind: 'recipe', width: 110 },
]
const ORDER_KEY = 'yt_table_column_order'
const COL_DRAG = 'application/x-yt-column'

function loadOrder(): string[] {
  const all = COLUMNS.map(c => c.key)
  try {
    const saved = JSON.parse(localStorage.getItem(ORDER_KEY) || '[]') as string[]
    const valid = saved.filter(k => all.includes(k))
    return [...valid, ...all.filter(k => !valid.includes(k))]
  } catch { return all }
}

const WIDTHS_KEY = 'yt_table_column_widths'
const MIN_W = 70, MAX_W = 900

function loadWidths(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(WIDTHS_KEY) || '{}') } catch { return {} }
}

type Editing = { id: string; col: Col; rect: DOMRect } | null

const ROW_DRAG = 'application/x-yt-row'
const HANDLE_W = 28

export default function VideoTable({ videos, canEdit, onOpen, onPatch, onMove }: {
  videos: YoutubeVideo[]
  canEdit: boolean
  onOpen: (v: YoutubeVideo) => void
  onPatch: (id: string, data: Partial<YoutubeVideo>) => Promise<void> | void
  onMove: (list: YoutubeVideo[], movedId: string, beforeId: string | null) => void
}) {
  const [rowDrag, setRowDrag] = useState<string | null>(null)
  const [rowOver, setRowOver] = useState<{ id: string; after: boolean } | null>(null)
  const [order, setOrder] = useState<string[]>(loadOrder)
  const [dragKey, setDragKey] = useState<string | null>(null)
  const [overKey, setOverKey] = useState<string | null>(null)
  // 'manual' = the team's saved drag order (default); otherwise a column sort.
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: 'manual', dir: 1 })
  const manual = sort.key === 'manual'
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [month, setMonth] = useState('')
  const [editing, setEditing] = useState<Editing>(null)

  const [widths, setWidths] = useState<Record<string, number>>(loadWidths)
  const resizingRef = useRef(false)

  useEffect(() => { localStorage.setItem(ORDER_KEY, JSON.stringify(order)) }, [order])
  useEffect(() => { localStorage.setItem(WIDTHS_KEY, JSON.stringify(widths)) }, [widths])
  const cols = order
    .map(k => COLUMNS.find(c => c.key === k))
    .filter((c): c is Col => !!c)
    .map(c => ({ ...c, width: widths[c.key] ?? c.width }))

  // Drag the right edge of a header to resize that column.
  function startResize(e: React.MouseEvent, key: string, startW: number) {
    e.preventDefault(); e.stopPropagation()
    resizingRef.current = true
    const x0 = e.clientX
    const onMove = (ev: MouseEvent) =>
      setWidths(w => ({ ...w, [key]: Math.round(Math.min(MAX_W, Math.max(MIN_W, startW + ev.clientX - x0))) }))
    const onUp = () => {
      resizingRef.current = false
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }
  const resetWidth = (key: string) => setWidths(w => { const n = { ...w }; delete n[key]; return n })

  const rows = useMemo(() => {
    const val = (v: YoutubeVideo, k: string): string | number => {
      if (k === 'upload_date') return dayOf(v.upload_date) || '9999' // undated last
      if (k === 'yt_status') return v.yt_status ? YT_STATUSES.indexOf(v.yt_status as YtStatus) : -1
      if (k === 'recipe') return v.expand?.recipe?.sl_no ?? 0
      return String((v as unknown as Record<string, unknown>)[k] ?? '').toLowerCase()
    }
    return videos
      .filter(v => (!type || v.type === type) && (!status || (v.yt_status || '') === status) && (!month || dayOf(v.upload_date).startsWith(month)))
      .sort((a, b) => {
        if (sort.key === 'manual') return manualCompare(a, b)
        const x = val(a, sort.key), y = val(b, sort.key); return x < y ? -sort.dir : x > y ? sort.dir : 0
      })
  }, [videos, sort, type, status, month])

  function moveColumn(from: string, to: string) {
    if (from === to) return
    setOrder(o => {
      const next = o.filter(k => k !== from)
      next.splice(next.indexOf(to), 0, from)
      return next
    })
  }

  const editingVideo = editing ? videos.find(v => v.id === editing.id) : undefined
  const sel = 'px-2.5 py-1.5 text-sm bg-white border border-gray-200 rounded-lg'

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <select value={type} onChange={e => setType(e.target.value)} className={sel}>
          <option value="">All types</option>
          {VIDEO_TYPES.map(t => <option key={t}>{t}</option>)}
        </select>
        <select value={status} onChange={e => setStatus(e.target.value)} className={sel}>
          <option value="">All statuses</option>
          {YT_STATUSES.map(s => <option key={s}>{s}</option>)}
        </select>
        <input type="month" value={month} onChange={e => setMonth(e.target.value)} className={sel} />
        {(type || status || month) && (
          <button onClick={() => { setType(''); setStatus(''); setMonth('') }} className="text-xs text-gray-500 underline">Clear</button>
        )}
        <button onClick={() => { setOrder(COLUMNS.map(c => c.key)); setWidths({}) }} className="text-xs text-gray-400 hover:text-black ml-2" title="Reset column order and widths">
          Reset columns
        </button>
        <button
          onClick={() => setSort({ key: 'manual', dir: 1 })}
          className={`text-xs px-2 py-1 rounded-md border ${manual ? 'bg-gray-900 text-white border-gray-900' : 'border-gray-200 text-gray-500 hover:text-black'}`}
          title="Show the saved manual order (drag rows to change it)"
        >
          Manual order
        </button>
        <span className="text-xs text-gray-400 ml-auto">
          {rows.length} shown · drag a header to move a column{manual && canEdit ? ' · drag ⠿ to move a row' : ''}
        </span>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg overflow-auto" style={{ maxHeight: 'calc(100vh - 220px)' }}>
        <table className="text-sm table-fixed border-collapse" style={{ width: HANDLE_W + cols.reduce((s, c) => s + c.width, 0) }}>
          <colgroup><col style={{ width: HANDLE_W }} />{cols.map(c => <col key={c.key} style={{ width: c.width }} />)}</colgroup>
          <thead>
            <tr className="text-xs text-gray-500">
              <th className="sticky top-0 z-10 border-b border-r border-gray-300 bg-gray-50" />
              {cols.map(c => (
                <th
                  key={c.key}
                  draggable
                  onDragStart={e => {
                    if (resizingRef.current) { e.preventDefault(); return }
                    e.dataTransfer.setData(COL_DRAG, c.key); e.dataTransfer.effectAllowed = 'move'; setDragKey(c.key)
                  }}
                  onDragEnd={() => { setDragKey(null); setOverKey(null) }}
                  onDragOver={e => { if (dragKey) { e.preventDefault(); setOverKey(c.key) } }}
                  onDrop={e => { e.preventDefault(); const from = e.dataTransfer.getData(COL_DRAG); if (from) moveColumn(from, c.key); setDragKey(null); setOverKey(null) }}
                  className={`group sticky top-0 z-10 text-left font-medium px-2 py-2 border-b border-r border-gray-300 last:border-r-0 bg-gray-50 select-none cursor-grab
                    ${dragKey === c.key ? 'opacity-40' : ''} ${overKey === c.key && dragKey !== c.key ? 'shadow-[inset_3px_0_0_0_#60a5fa]' : ''}`}
                >
                  <div className="flex items-center gap-1">
                    <GripVertical size={12} className="text-gray-300 opacity-0 group-hover:opacity-100 flex-shrink-0" />
                    <button
                      onClick={() => setSort(s => ({ key: c.key, dir: s.key === c.key ? (s.dir === 1 ? -1 : 1) : 1 }))}
                      className="truncate hover:text-black inline-flex items-center gap-1"
                      title="Click to sort"
                    >
                      {c.label}
                      {sort.key === c.key && (sort.dir === 1 ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
                    </button>
                  </div>
                  <span
                    draggable={false}
                    onMouseDown={e => startResize(e, c.key, c.width)}
                    onDoubleClick={() => resetWidth(c.key)}
                    onClick={e => e.stopPropagation()}
                    title="Drag to resize · double-click to reset"
                    className="absolute top-0 -right-1 h-full w-2 z-20 cursor-col-resize hover:bg-blue-400/60 active:bg-blue-500/70"
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(v => (
              <tr
                key={v.id}
                onDragOver={e => {
                  if (!rowDrag || !e.dataTransfer.types.includes(ROW_DRAG)) return
                  e.preventDefault()
                  const r = e.currentTarget.getBoundingClientRect()
                  setRowOver({ id: v.id, after: e.clientY > r.top + r.height / 2 })
                }}
                onDrop={e => {
                  const moved = e.dataTransfer.getData(ROW_DRAG)
                  if (!moved) return
                  e.preventDefault()
                  const r = e.currentTarget.getBoundingClientRect()
                  const after = e.clientY > r.top + r.height / 2
                  const i = rows.findIndex(x => x.id === v.id)
                  const beforeId = after ? (rows[i + 1]?.id ?? null) : v.id
                  if (beforeId !== moved) onMove(rows, moved, beforeId)
                  setRowDrag(null); setRowOver(null)
                }}
                className={`group/row hover:bg-gray-50/70 ${rowDrag === v.id ? 'opacity-40' : ''}
                  ${rowOver?.id === v.id && rowDrag !== v.id ? (rowOver.after ? 'shadow-[inset_0_-2px_0_0_#3b82f6]' : 'shadow-[inset_0_2px_0_0_#3b82f6]') : ''}`}
              >
                <td className="border-b border-r border-gray-300 align-top pt-2 text-center">
                  {manual && canEdit ? (
                    <span
                      draggable
                      onDragStart={e => {
                        e.dataTransfer.setData(ROW_DRAG, v.id); e.dataTransfer.effectAllowed = 'move'
                        const row = (e.currentTarget as HTMLElement).closest('tr')
                        if (row) e.dataTransfer.setDragImage(row, 20, 16)
                        setRowDrag(v.id)
                      }}
                      onDragEnd={() => { setRowDrag(null); setRowOver(null) }}
                      className="inline-flex cursor-grab text-gray-300 hover:text-gray-600 opacity-0 group-hover/row:opacity-100"
                      title="Drag to move this row"
                    >
                      <GripVertical size={14} />
                    </span>
                  ) : null}
                </td>
                {cols.map(c => (
                  <Cell
                    key={c.key} v={v} col={c}
                    active={editing?.id === v.id && editing.col.key === c.key}
                    onOpen={() => onOpen(v)}
                    onEdit={rect => setEditing({ id: v.id, col: c, rect })}
                  />
                ))}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={cols.length + 1} className="px-3 py-8 text-center text-gray-400">No videos match.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {editing && editingVideo && (
        <CellEditor
          key={`${editing.id}:${editing.col.key}`}
          video={editingVideo} col={editing.col} rect={editing.rect} readOnly={!canEdit}
          onClose={() => setEditing(null)}
          onSave={data => onPatch(editing.id, data)}
        />
      )}
    </div>
  )
}

// ─── One cell (display) ───────────────────────────────────────────────────────

function Cell({ v, col, active, onOpen, onEdit }: {
  v: YoutubeVideo; col: Col; active: boolean; onOpen: () => void; onEdit: (rect: DOMRect) => void
}) {
  const base = `px-2 py-2 border-b border-r border-gray-300 last:border-r-0 align-top ${active ? 'ring-2 ring-inset ring-blue-400' : ''}`
  const click = (e: React.MouseEvent<HTMLTableCellElement>) => onEdit(e.currentTarget.getBoundingClientRect())

  if (col.kind === 'title') {
    return (
      <td className={base}>
        <button onClick={onOpen} className="w-full text-left font-medium truncate hover:underline block" title="Open video page">
          {displayTitle(v)}
        </button>
      </td>
    )
  }
  if (col.kind === 'recipe') {
    return <td className={`${base} text-xs text-gray-500`}>{v.expand?.recipe ? `#${v.expand.recipe.sl_no}` : ''}</td>
  }
  if (col.kind === 'status') {
    const s = STATUS_STYLE[v.yt_status || '']
    return (
      <td className={`${base} cursor-pointer`} onClick={click}>
        {v.yt_status && (
          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-xs ${s.card}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />{v.yt_status}
          </span>
        )}
      </td>
    )
  }
  if (col.kind === 'type') {
    return (
      <td className={`${base} cursor-pointer`} onClick={click}>
        <span className={`text-xs px-2 py-0.5 rounded-full ${v.type === 'Re-upload' ? 'bg-amber-50 text-amber-800' : 'bg-gray-100 text-gray-700'}`}>{v.type}</span>
      </td>
    )
  }
  if (col.kind === 'date') {
    const d = dayOf(v.upload_date)
    return (
      <td className={`${base} cursor-pointer whitespace-nowrap text-gray-700`} onClick={click}>
        {d ? new Date(d + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}
      </td>
    )
  }
  const text = String((v as unknown as Record<string, unknown>)[col.key] ?? '')
  return (
    <td className={`${base} cursor-pointer text-gray-700`} onClick={click} title="">
      <div className="truncate">{text.replace(/\s*\n\s*/g, ' ')}</div>
    </td>
  )
}

// ─── Editor that opens over the cell ──────────────────────────────────────────

function CellEditor({ video, col, rect, readOnly, onClose, onSave }: {
  video: YoutubeVideo; col: Col; rect: DOMRect; readOnly: boolean
  onClose: () => void; onSave: (data: Partial<YoutubeVideo>) => Promise<void> | void
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const initial = col.kind === 'date' ? dayOf(video.upload_date) : String((video as unknown as Record<string, unknown>)[col.key] ?? '')
  const [value, setValue] = useState(initial)
  const valueRef = useRef(value)
  valueRef.current = value

  const isPicker = col.kind === 'status' || col.kind === 'type'
  const isScript = col.key === 'script'
  // Script opens as a formatted read view; "Edit" switches to the raw text box.
  const [mode, setMode] = useState<'read' | 'edit'>(isScript && initial.trim() ? 'read' : 'edit')
  const width = isScript ? Math.min(760, window.innerWidth - 32)
    : isPicker || col.kind === 'date' ? Math.max(rect.width, 200) : Math.max(rect.width, col.kind === 'longtext' ? 500 : 380)
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 16))
  const [top, setTop] = useState(isPicker || col.kind === 'date' ? rect.bottom + 4 : rect.top)

  // Save (if changed) and close.
  const commit = () => {
    const v = valueRef.current
    if (!readOnly && v !== initial) {
      if (col.kind === 'date') onSave({ upload_date: toPbDate(v) })
      else onSave({ [col.key]: v } as Partial<YoutubeVideo>)
    }
    onClose()
  }
  const commitRef = useRef(commit)
  commitRef.current = commit

  // Outside click / Esc / scroll → save & close (Notion-like).
  useEffect(() => {
    const down = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) commitRef.current() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); commitRef.current() } }
    const scroll = (e: Event) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) commitRef.current() }
    const resize = () => commitRef.current()
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    window.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', resize)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
      window.removeEventListener('scroll', scroll, true)
      window.removeEventListener('resize', resize)
    }
  }, [])

  // Grow the textarea with its content; keep the box on screen.
  useLayoutEffect(() => {
    const ta = areaRef.current
    if (ta) {
      ta.style.height = 'auto'
      ta.style.height = Math.min(ta.scrollHeight, window.innerHeight * 0.7) + 'px'
    }
    const box = boxRef.current
    if (box) {
      const overflow = box.getBoundingClientRect().bottom - (window.innerHeight - 8)
      if (overflow > 0) setTop(t => Math.max(8, t - overflow))
    }
  }, [value, mode])

  useEffect(() => {
    const ta = areaRef.current
    if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length) }
  }, [mode])

  const pick = (v: string) => {
    if (!readOnly && v !== initial) onSave({ [col.key]: v } as Partial<YoutubeVideo>)
    onClose()
  }

  return (
    <div
      ref={boxRef}
      className="fixed z-50 bg-white rounded-lg shadow-xl border border-gray-200"
      style={{ top, left, width }}
    >
      {isPicker && (
        <ul className="py-1">
          {(col.kind === 'status' ? YT_STATUSES : VIDEO_TYPES).map(opt => (
            <li key={opt}>
              <button
                disabled={readOnly}
                onClick={() => pick(opt)}
                className={`w-full text-left px-3 py-1.5 text-sm flex items-center gap-2 hover:bg-gray-50 disabled:cursor-default ${opt === initial ? 'font-medium' : ''}`}
              >
                {col.kind === 'status' && <span className={`w-2 h-2 rounded-full ${STATUS_STYLE[opt as YtStatus].dot}`} />}
                {opt}
              </button>
            </li>
          ))}
        </ul>
      )}

      {col.kind === 'date' && (
        <div className="p-2 flex items-center gap-2">
          <input
            type="date" autoFocus disabled={readOnly} value={value}
            onChange={e => setValue(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') commit() }}
            className="flex-1 px-2 py-1.5 text-sm border border-gray-200 rounded-md outline-none"
          />
          {!readOnly && value && <button onClick={() => setValue('')} className="text-xs text-gray-400 hover:text-red-500">Clear</button>}
        </div>
      )}

      {isScript && (
        <div className="flex items-center justify-between px-4 py-2 border-b border-gray-100">
          <span className="text-xs font-semibold text-gray-900 truncate">{video.video_name || 'Script'}</span>
          {!readOnly && (
            <div className="flex rounded-md bg-gray-100 p-0.5 text-xs">
              {(['read', 'edit'] as const).map(m => (
                <button key={m} onClick={() => setMode(m)}
                  className={`px-2.5 py-1 rounded ${mode === m ? 'bg-white shadow-sm font-medium text-gray-900' : 'text-gray-500 hover:text-gray-800'}`}>
                  {m === 'read' ? 'Read' : 'Edit'}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {isScript && mode === 'read' && (
        <div className="px-4 py-3 overflow-y-auto" style={{ maxHeight: '75vh' }}>
          <ScriptView text={value} />
        </div>
      )}

      {!isPicker && col.kind !== 'date' && !(isScript && mode === 'read') && (
        <div>
          <textarea
            ref={areaRef}
            value={value}
            readOnly={readOnly}
            onChange={e => setValue(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commit() } }}
            rows={col.kind === 'longtext' ? 3 : 1}
            className="block w-full resize-none px-3 py-2.5 text-sm leading-relaxed outline-none rounded-lg"
            placeholder={readOnly ? '' : 'Empty'}
          />
          {col.kind === 'url' && /^https?:\/\//.test(value) && (
            <a href={value} target="_blank" rel="noreferrer" className="flex items-center gap-1 px-3 pb-2 text-xs text-gray-500 hover:text-black">
              <ExternalLink size={11} /> Open link
            </a>
          )}
          {!readOnly && (
            <p className="px-3 pb-1.5 text-[10px] text-gray-400">Saves when you click outside · Esc to close</p>
          )}
        </div>
      )}
    </div>
  )
}
