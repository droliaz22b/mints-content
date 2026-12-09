import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, Columns3, Table2, Plus, Upload, ChevronLeft, ChevronRight, Link2, RotateCcw } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import NewVideoModal from '../components/youtube/NewVideoModal'
import ImportCsvModal from '../components/youtube/ImportCsvModal'
import VideoTable from '../components/youtube/VideoTable'
import {
  listVideos, updateVideo, dayOf, toPbDate, ymd, displayTitle, manualCompare, reorderPatches,
  YT_STATUSES, STATUS_STYLE, type YoutubeVideo, type YtStatus,
} from '../lib/youtube'

type View = 'calendar' | 'board' | 'table'
const VIEW_KEY = 'yt_calendar_view_v2' // v2: Table is now the default
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const CARD_DRAG = 'text/plain'

// Move a card/row within `list` (display order), optionally changing other fields.
export type MoveFn = (list: YoutubeVideo[], movedId: string, beforeId: string | null, extra?: Partial<YoutubeVideo>) => void

export default function YouTubeCalendar() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const canEdit = user?.role !== 'viewer'

  const [videos, setVideos] = useState<YoutubeVideo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) as View) || 'table')
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [newOpen, setNewOpen] = useState<{ date: string } | null>(null)
  const [importOpen, setImportOpen] = useState(false)

  const load = useCallback(async () => {
    setError('')
    try { setVideos(await listVideos()) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load videos.') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => { localStorage.setItem(VIEW_KEY, view) }, [view])

  // Optimistic update of one or more youtube_videos records.
  async function applyPatches(patches: Record<string, Partial<YoutubeVideo>>) {
    const ids = Object.keys(patches)
    if (!ids.length) return
    setVideos(vs => vs.map(v => (patches[v.id] ? { ...v, ...patches[v.id] } : v)))
    try {
      for (const id of ids) await updateVideo(id, patches[id])
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Update failed')
      load()
    }
  }

  const patch = (id: string, data: Partial<YoutubeVideo>) => applyPatches({ [id]: data })

  const move: MoveFn = (list, movedId, beforeId, extra = {}) => {
    if (movedId === beforeId) return
    const orders = reorderPatches(list, movedId, beforeId)
    const patches: Record<string, Partial<YoutubeVideo>> = {}
    for (const [id, sort_order] of Object.entries(orders)) patches[id] = { sort_order }
    patches[movedId] = { ...(patches[movedId] || {}), ...extra }
    applyPatches(patches)
  }

  const open = (v: YoutubeVideo) => navigate(`/youtube/${v.id}`)

  return (
    <div className="max-w-[1920px] mx-auto px-3 sm:px-6 lg:px-8 py-5 space-y-4">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div>
          <h1 className="text-xl font-semibold">YouTube Calendar</h1>
          <p className="text-sm text-gray-500">{videos.length} video{videos.length === 1 ? '' : 's'} · separate from the Content Library</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex gap-0.5 p-0.5 bg-white border border-gray-200 rounded-lg">
            {([['table', Table2, 'Table'], ['calendar', CalendarDays, 'Calendar'], ['board', Columns3, 'Board']] as const).map(([v, Icon, label]) => (
              <button
                key={v}
                onClick={() => setView(v)}
                title={label}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 text-sm rounded-md ${view === v ? 'bg-gray-900 text-white' : 'text-gray-500 hover:text-black'}`}
              >
                <Icon size={14} /><span className="hidden md:inline">{label}</span>
              </button>
            ))}
          </div>
          {canEdit && (
            <>
              <button onClick={() => setImportOpen(true)} className="flex items-center gap-1.5 px-3 py-2 text-sm bg-white border border-gray-200 rounded-lg hover:border-gray-400">
                <Upload size={14} /><span className="hidden sm:inline">Import CSV</span>
              </button>
              <button onClick={() => setNewOpen({ date: '' })} className="flex items-center gap-1.5 px-3 py-2 text-sm bg-black text-white rounded-lg">
                <Plus size={14} /> New video
              </button>
            </>
          )}
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading ? (
        <p className="text-sm text-gray-400 py-10 text-center">Loading…</p>
      ) : (
        <>
          {view === 'table' && <VideoTable videos={videos} canEdit={canEdit} onOpen={open} onPatch={patch} onMove={move} />}
          {view === 'calendar' && (
            <CalendarView
              videos={videos} month={month} setMonth={setMonth} canEdit={canEdit}
              onOpen={open} onMove={move} onAdd={day => setNewOpen({ date: day })}
            />
          )}
          {view === 'board' && <BoardView videos={videos} canEdit={canEdit} onOpen={open} onMove={move} />}
        </>
      )}

      {newOpen && (
        <NewVideoModal
          defaultDate={newOpen.date}
          onClose={() => setNewOpen(null)}
          onCreated={v => { setNewOpen(null); navigate(`/youtube/${v.id}`) }}
        />
      )}
      {importOpen && <ImportCsvModal onClose={() => setImportOpen(false)} onDone={load} />}
    </div>
  )
}

// ─── Shared card (draggable, and a drop target: "place before me") ────────────

function VideoCard({ v, canEdit, onOpen, onDropBefore, compact = false }: {
  v: YoutubeVideo; canEdit: boolean; onOpen: () => void; onDropBefore?: (movedId: string) => void; compact?: boolean
}) {
  const style = STATUS_STYLE[v.yt_status || '']
  const [over, setOver] = useState(false)
  const dropProps = canEdit && onDropBefore ? {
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
      onClick={onOpen}
      title={`${displayTitle(v)} · ${v.yt_status || 'No status'}`}
      className={`border rounded-md cursor-pointer select-none hover:shadow-sm ${style.card} ${compact ? 'px-1.5 py-1 text-[11px]' : 'px-2.5 py-2 text-sm'}
        ${over ? 'shadow-[0_-3px_0_0_#3b82f6]' : ''}`}
    >
      <div className="flex items-center gap-1">
        {v.type === 'Re-upload' && <RotateCcw size={compact ? 10 : 12} className="flex-shrink-0 opacity-70" />}
        <span className="truncate font-medium">{displayTitle(v)}</span>
      </div>
      {!compact && (
        <div className="flex items-center gap-2 mt-1 text-[11px] opacity-70">
          {v.expand?.recipe && <span className="inline-flex items-center gap-0.5"><Link2 size={10} />#{v.expand.recipe.sl_no}</span>}
          {dayOf(v.upload_date) && <span>{dayOf(v.upload_date)}</span>}
          <span>{v.type}</span>
        </div>
      )}
    </div>
  )
}

// Drop on the empty part of a container (day / column / tray) → move to its end.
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

// ─── Calendar ─────────────────────────────────────────────────────────────────

function CalendarView({ videos, month, setMonth, canEdit, onOpen, onMove, onAdd }: {
  videos: YoutubeVideo[]; month: Date; setMonth: (d: Date) => void; canEdit: boolean
  onOpen: (v: YoutubeVideo) => void; onMove: MoveFn; onAdd: (day: string) => void
}) {
  const today = ymd(new Date())
  const days = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1)
    const offset = (first.getDay() + 6) % 7 // Monday-first
    const start = new Date(first); start.setDate(1 - offset)
    const cells: Date[] = []
    for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); cells.push(d) }
    return cells[35].getMonth() !== month.getMonth() ? cells.slice(0, 35) : cells
  }, [month])

  const byDay = useMemo(() => {
    const m = new Map<string, YoutubeVideo[]>()
    for (const v of [...videos].sort(manualCompare)) {
      const d = dayOf(v.upload_date)
      if (d) m.set(d, [...(m.get(d) || []), v])
    }
    return m
  }, [videos])
  const unscheduled = useMemo(() => videos.filter(v => !dayOf(v.upload_date)).sort(manualCompare), [videos])
  const tray = useDropZone(id => onMove(unscheduled, id, null, { upload_date: '' }), canEdit)

  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1))
  const label = month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button onClick={() => shift(-1)} className="p-1.5 rounded-md bg-white border border-gray-200 hover:border-gray-400"><ChevronLeft size={16} /></button>
        <button onClick={() => shift(1)} className="p-1.5 rounded-md bg-white border border-gray-200 hover:border-gray-400"><ChevronRight size={16} /></button>
        <h2 className="font-medium ml-1">{label}</h2>
        <button onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)) }} className="ml-2 text-xs text-gray-500 hover:text-black underline">Today</button>
        <StatusLegend />
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[720px] grid grid-cols-7 bg-gray-200 gap-px border border-gray-200 rounded-lg overflow-hidden">
          {WEEKDAYS.map(d => <div key={d} className="bg-gray-50 text-[11px] font-medium text-gray-500 px-2 py-1">{d}</div>)}
          {days.map(d => {
            const key = ymd(d)
            return (
              <DayCell
                key={key} day={key} date={d.getDate()} inMonth={d.getMonth() === month.getMonth()} isToday={key === today}
                videos={byDay.get(key) || []} canEdit={canEdit} onOpen={onOpen} onMove={onMove} onAdd={onAdd}
              />
            )
          })}
        </div>
      </div>

      {(unscheduled.length > 0 || tray.over) && (
        <div {...tray.props} className={`bg-white border rounded-lg p-3 ${tray.over ? 'border-blue-400' : 'border-gray-200'}`}>
          <p className="text-xs font-medium text-gray-500 mb-2">No upload date ({unscheduled.length}) — drag onto a day to schedule</p>
          <div className="flex flex-wrap gap-2">
            {unscheduled.map(v => (
              <div key={v.id} className="w-48">
                <VideoCard v={v} canEdit={canEdit} onOpen={() => onOpen(v)} compact
                  onDropBefore={id => onMove(unscheduled, id, v.id, { upload_date: '' })} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function DayCell({ day, date, inMonth, isToday, videos, canEdit, onOpen, onMove, onAdd }: {
  day: string; date: number; inMonth: boolean; isToday: boolean; videos: YoutubeVideo[]; canEdit: boolean
  onOpen: (v: YoutubeVideo) => void; onMove: MoveFn; onAdd: (day: string) => void
}) {
  const date_ = toPbDate(day)
  const { over, props } = useDropZone(id => onMove(videos, id, null, { upload_date: date_ }), canEdit)
  return (
    <div {...props} className={`group min-h-[110px] p-1 space-y-1 ${inMonth ? 'bg-white' : 'bg-gray-50'} ${over ? 'ring-2 ring-inset ring-blue-400' : ''}`}>
      <div className="flex items-center justify-between">
        <span className={`text-[11px] w-5 h-5 flex items-center justify-center rounded-full ${isToday ? 'bg-black text-white' : inMonth ? 'text-gray-600' : 'text-gray-300'}`}>{date}</span>
        {canEdit && (
          <button onClick={() => onAdd(day)} className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-black" title="New video on this day">
            <Plus size={12} />
          </button>
        )}
      </div>
      {videos.map(v => (
        <VideoCard key={v.id} v={v} canEdit={canEdit} onOpen={() => onOpen(v)} compact
          onDropBefore={id => onMove(videos, id, v.id, { upload_date: date_ })} />
      ))}
    </div>
  )
}

function StatusLegend() {
  return (
    <div className="hidden lg:flex items-center gap-3 ml-auto text-[11px] text-gray-500">
      {YT_STATUSES.map(s => (
        <span key={s} className="inline-flex items-center gap-1"><span className={`w-2 h-2 rounded-full ${STATUS_STYLE[s].dot}`} />{s}</span>
      ))}
    </div>
  )
}

// ─── Board ────────────────────────────────────────────────────────────────────

function BoardView({ videos, canEdit, onOpen, onMove }: {
  videos: YoutubeVideo[]; canEdit: boolean; onOpen: (v: YoutubeVideo) => void; onMove: MoveFn
}) {
  const sorted = useMemo(() => [...videos].sort(manualCompare), [videos])
  const noStatus = sorted.filter(v => !v.yt_status)
  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {noStatus.length > 0 && <BoardColumn title="No status" items={noStatus} canEdit={false} onOpen={onOpen} />}
      {YT_STATUSES.map(s => {
        const items = sorted.filter(v => v.yt_status === s)
        return (
          <BoardColumn
            key={s} title={s} status={s} canEdit={canEdit} onOpen={onOpen} items={items}
            onDropEnd={id => onMove(items, id, null, { yt_status: s })}
            onDropBefore={(id, beforeId) => onMove(items, id, beforeId, { yt_status: s })}
          />
        )
      })}
    </div>
  )
}

function BoardColumn({ title, status, items, canEdit, onOpen, onDropEnd, onDropBefore }: {
  title: string; status?: YtStatus; items: YoutubeVideo[]; canEdit: boolean
  onOpen: (v: YoutubeVideo) => void; onDropEnd?: (id: string) => void; onDropBefore?: (id: string, beforeId: string) => void
}) {
  const { over, props } = useDropZone(id => onDropEnd?.(id), canEdit && !!onDropEnd)
  return (
    <div {...props} className={`w-72 flex-shrink-0 bg-gray-50 border rounded-lg p-2 space-y-2 min-h-[200px] ${over ? 'border-blue-400 bg-blue-50/40' : 'border-gray-200'}`}>
      <div className="flex items-center gap-2 px-1">
        <span className={`w-2 h-2 rounded-full ${STATUS_STYLE[status || ''].dot}`} />
        <span className="text-sm font-medium">{title}</span>
        <span className="text-xs text-gray-400 ml-auto">{items.length}</span>
      </div>
      {items.map(v => (
        <VideoCard key={v.id} v={v} canEdit={canEdit} onOpen={() => onOpen(v)}
          onDropBefore={onDropBefore ? id => onDropBefore(id, v.id) : undefined} />
      ))}
    </div>
  )
}
