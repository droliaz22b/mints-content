import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, Columns3, Table2, Plus, Upload, ChevronLeft, ChevronRight, ArrowUpDown, Link2, RotateCcw } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import NewVideoModal from '../components/youtube/NewVideoModal'
import ImportCsvModal from '../components/youtube/ImportCsvModal'
import {
  listVideos, updateVideo, dayOf, toPbDate, ymd, displayTitle,
  YT_STATUSES, VIDEO_TYPES, STATUS_STYLE, type YoutubeVideo, type YtStatus,
} from '../lib/youtube'

type View = 'calendar' | 'board' | 'table'
const VIEW_KEY = 'yt_calendar_view'
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export default function YouTubeCalendar() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const canEdit = user?.role !== 'viewer'

  const [videos, setVideos] = useState<YoutubeVideo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) as View) || 'calendar')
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

  // Optimistic patch of one youtube_videos record (date or status from drag & drop).
  async function patch(id: string, data: Partial<YoutubeVideo>) {
    const before = videos
    setVideos(vs => vs.map(v => (v.id === id ? { ...v, ...data } : v)))
    try { await updateVideo(id, data) }
    catch (e) {
      setVideos(before)
      alert(e instanceof Error ? e.message : 'Update failed')
    }
  }

  const open = (v: YoutubeVideo) => navigate(`/youtube/${v.id}`)

  return (
    <div className="max-w-screen-xl mx-auto px-3 sm:px-6 py-5 space-y-4">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div>
          <h1 className="text-xl font-semibold">YouTube Calendar</h1>
          <p className="text-sm text-gray-500">{videos.length} video{videos.length === 1 ? '' : 's'} · separate from the Content Library</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex gap-0.5 p-0.5 bg-white border border-gray-200 rounded-lg">
            {([['calendar', CalendarDays, 'Calendar'], ['board', Columns3, 'Board'], ['table', Table2, 'Table']] as const).map(([v, Icon, label]) => (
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
          {view === 'calendar' && (
            <CalendarView
              videos={videos} month={month} setMonth={setMonth} canEdit={canEdit}
              onOpen={open}
              onDropDay={(id, day) => patch(id, { upload_date: toPbDate(day) })}
              onAdd={day => setNewOpen({ date: day })}
            />
          )}
          {view === 'board' && (
            <BoardView videos={videos} canEdit={canEdit} onOpen={open} onDropStatus={(id, s) => patch(id, { yt_status: s })} />
          )}
          {view === 'table' && <TableView videos={videos} onOpen={open} />}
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

// ─── Shared card ──────────────────────────────────────────────────────────────

function VideoCard({ v, canEdit, onOpen, compact = false }: { v: YoutubeVideo; canEdit: boolean; onOpen: () => void; compact?: boolean }) {
  const style = STATUS_STYLE[v.yt_status || '']
  return (
    <div
      draggable={canEdit}
      onDragStart={e => { e.dataTransfer.setData('text/plain', v.id); e.dataTransfer.effectAllowed = 'move' }}
      onClick={onOpen}
      title={`${displayTitle(v)} · ${v.yt_status || 'No status'}`}
      className={`border rounded-md cursor-pointer select-none hover:shadow-sm ${style.card} ${compact ? 'px-1.5 py-1 text-[11px]' : 'px-2.5 py-2 text-sm'}`}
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

function useDropZone(onDropId: (id: string) => void, enabled: boolean) {
  const [over, setOver] = useState(false)
  return {
    over,
    props: enabled ? {
      onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(true) },
      onDragLeave: () => setOver(false),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault(); setOver(false)
        const id = e.dataTransfer.getData('text/plain')
        if (id) onDropId(id)
      },
    } : {},
  }
}

// ─── Calendar ─────────────────────────────────────────────────────────────────

function CalendarView({ videos, month, setMonth, canEdit, onOpen, onDropDay, onAdd }: {
  videos: YoutubeVideo[]; month: Date; setMonth: (d: Date) => void; canEdit: boolean
  onOpen: (v: YoutubeVideo) => void; onDropDay: (id: string, day: string) => void; onAdd: (day: string) => void
}) {
  const today = ymd(new Date())
  const days = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1)
    const offset = (first.getDay() + 6) % 7 // Monday-first
    const start = new Date(first); start.setDate(1 - offset)
    const cells: Date[] = []
    for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); cells.push(d) }
    // Drop the trailing week if it is entirely next month.
    return cells[35].getMonth() !== month.getMonth() ? cells.slice(0, 35) : cells
  }, [month])

  const byDay = useMemo(() => {
    const m = new Map<string, YoutubeVideo[]>()
    for (const v of videos) {
      const d = dayOf(v.upload_date)
      if (d) m.set(d, [...(m.get(d) || []), v])
    }
    return m
  }, [videos])
  const unscheduled = videos.filter(v => !dayOf(v.upload_date))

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
                videos={byDay.get(key) || []} canEdit={canEdit} onOpen={onOpen} onDropDay={onDropDay} onAdd={onAdd}
              />
            )
          })}
        </div>
      </div>

      {unscheduled.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-lg p-3">
          <p className="text-xs font-medium text-gray-500 mb-2">No upload date ({unscheduled.length}) — drag onto a day to schedule</p>
          <div className="flex flex-wrap gap-2">
            {unscheduled.map(v => <div key={v.id} className="w-48"><VideoCard v={v} canEdit={canEdit} onOpen={() => onOpen(v)} compact /></div>)}
          </div>
        </div>
      )}
    </div>
  )
}

function DayCell({ day, date, inMonth, isToday, videos, canEdit, onOpen, onDropDay, onAdd }: {
  day: string; date: number; inMonth: boolean; isToday: boolean; videos: YoutubeVideo[]; canEdit: boolean
  onOpen: (v: YoutubeVideo) => void; onDropDay: (id: string, day: string) => void; onAdd: (day: string) => void
}) {
  const { over, props } = useDropZone(id => onDropDay(id, day), canEdit)
  return (
    <div {...props} className={`group min-h-[96px] p-1 space-y-1 ${inMonth ? 'bg-white' : 'bg-gray-50'} ${over ? 'ring-2 ring-inset ring-blue-400' : ''}`}>
      <div className="flex items-center justify-between">
        <span className={`text-[11px] w-5 h-5 flex items-center justify-center rounded-full ${isToday ? 'bg-black text-white' : inMonth ? 'text-gray-600' : 'text-gray-300'}`}>{date}</span>
        {canEdit && (
          <button onClick={() => onAdd(day)} className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-black" title="New video on this day">
            <Plus size={12} />
          </button>
        )}
      </div>
      {videos.map(v => <VideoCard key={v.id} v={v} canEdit={canEdit} onOpen={() => onOpen(v)} compact />)}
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

function BoardView({ videos, canEdit, onOpen, onDropStatus }: {
  videos: YoutubeVideo[]; canEdit: boolean; onOpen: (v: YoutubeVideo) => void; onDropStatus: (id: string, s: YtStatus) => void
}) {
  const noStatus = videos.filter(v => !v.yt_status)
  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {noStatus.length > 0 && <BoardColumn title="No status" items={noStatus} canEdit={false} onOpen={onOpen} />}
      {YT_STATUSES.map(s => (
        <BoardColumn
          key={s} title={s} status={s} canEdit={canEdit} onOpen={onOpen}
          items={videos.filter(v => v.yt_status === s)}
          onDropId={id => onDropStatus(id, s)}
        />
      ))}
    </div>
  )
}

function BoardColumn({ title, status, items, canEdit, onOpen, onDropId }: {
  title: string; status?: YtStatus; items: YoutubeVideo[]; canEdit: boolean
  onOpen: (v: YoutubeVideo) => void; onDropId?: (id: string) => void
}) {
  const { over, props } = useDropZone(id => onDropId?.(id), canEdit && !!onDropId)
  return (
    <div {...props} className={`w-64 flex-shrink-0 bg-gray-50 border rounded-lg p-2 space-y-2 ${over ? 'border-blue-400 bg-blue-50/40' : 'border-gray-200'}`}>
      <div className="flex items-center gap-2 px-1">
        <span className={`w-2 h-2 rounded-full ${STATUS_STYLE[status || ''].dot}`} />
        <span className="text-sm font-medium">{title}</span>
        <span className="text-xs text-gray-400 ml-auto">{items.length}</span>
      </div>
      {items.map(v => <VideoCard key={v.id} v={v} canEdit={canEdit} onOpen={() => onOpen(v)} />)}
    </div>
  )
}

// ─── Table ────────────────────────────────────────────────────────────────────

type SortKey = 'upload_date' | 'video_name' | 'type' | 'yt_status' | 'youtube_title' | 'updated'

function TableView({ videos, onOpen }: { videos: YoutubeVideo[]; onOpen: (v: YoutubeVideo) => void }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'upload_date', dir: 1 })
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [month, setMonth] = useState('') // YYYY-MM

  const rows = useMemo(() => {
    const statusOrder = (s: string) => (s ? YT_STATUSES.indexOf(s as YtStatus) : -1)
    return videos
      .filter(v => (!type || v.type === type) && (!status || (v.yt_status || '') === status) && (!month || dayOf(v.upload_date).startsWith(month)))
      .sort((a, b) => {
        const k = sort.key
        let x: string | number = k === 'yt_status' ? statusOrder(a.yt_status) : (k === 'upload_date' ? dayOf(a.upload_date) : (a[k] || '').toString().toLowerCase())
        let y: string | number = k === 'yt_status' ? statusOrder(b.yt_status) : (k === 'upload_date' ? dayOf(b.upload_date) : (b[k] || '').toString().toLowerCase())
        if (k === 'upload_date') { x = x || '9999'; y = y || '9999' } // undated last
        return x < y ? -sort.dir : x > y ? sort.dir : 0
      })
  }, [videos, sort, type, status, month])

  const th = (key: SortKey, label: string) => (
    <th className="text-left px-3 py-2 font-medium">
      <button onClick={() => setSort(s => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : 1 }))} className="inline-flex items-center gap-1 hover:text-black">
        {label}<ArrowUpDown size={11} className={sort.key === key ? 'text-black' : 'text-gray-300'} />
      </button>
    </th>
  )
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
        <span className="text-xs text-gray-400 ml-auto">{rows.length} shown</span>
      </div>
      <div className="bg-white border border-gray-200 rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-xs text-gray-500">
            <tr>
              {th('upload_date', 'Upload date')}
              {th('video_name', 'Video')}
              {th('type', 'Type')}
              {th('yt_status', 'Status')}
              {th('youtube_title', 'YouTube title')}
              <th className="text-left px-3 py-2 font-medium">Recipe</th>
              {th('updated', 'Updated')}
            </tr>
          </thead>
          <tbody>
            {rows.map(v => (
              <tr key={v.id} onClick={() => onOpen(v)} className="border-t border-gray-100 hover:bg-gray-50 cursor-pointer">
                <td className="px-3 py-2 whitespace-nowrap text-gray-600">{dayOf(v.upload_date) || '—'}</td>
                <td className="px-3 py-2 font-medium">{displayTitle(v)}</td>
                <td className="px-3 py-2 text-gray-600">{v.type}</td>
                <td className="px-3 py-2">
                  <span className="inline-flex items-center gap-1.5"><span className={`w-2 h-2 rounded-full ${STATUS_STYLE[v.yt_status || ''].dot}`} />{v.yt_status || '—'}</span>
                </td>
                <td className="px-3 py-2 text-gray-600 max-w-xs truncate">{v.youtube_title}</td>
                <td className="px-3 py-2 text-gray-500 text-xs">{v.expand?.recipe ? `#${v.expand.recipe.sl_no}` : ''}</td>
                <td className="px-3 py-2 text-gray-400 text-xs whitespace-nowrap">{v.updated?.slice(0, 10)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={7} className="px-3 py-8 text-center text-gray-400">No videos match.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
