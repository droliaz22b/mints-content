import { useState } from 'react'
import { X, Upload, AlertTriangle, Link2 } from 'lucide-react'
import { parseNotionCsv, importRows, type ImportRow } from '../../lib/youtubeImport'
import { dayOf } from '../../lib/youtube'

// Imports a Notion CSV export into youtube_videos ONLY.
export default function ImportCsvModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [rows, setRows] = useState<ImportRow[] | null>(null)
  const [unmapped, setUnmapped] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [result, setResult] = useState<{ created: number; failed: { line: number; error: string }[] } | null>(null)
  const [error, setError] = useState('')

  async function onFile(f: File | undefined) {
    if (!f) return
    setError(''); setResult(null); setBusy(true)
    try {
      const parsed = await parseNotionCsv(f)
      setRows(parsed.rows)
      setUnmapped(parsed.unmappedHeaders)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the CSV.')
    } finally {
      setBusy(false)
    }
  }

  async function runImport() {
    if (!rows) return
    setBusy(true)
    try {
      const res = await importRows(rows, (d, t) => setProgress(`${d} / ${t}`))
      setResult(res)
      if (res.created) onDone()
    } finally {
      setBusy(false); setProgress('')
    }
  }

  const importable = rows?.filter(r => r.data.video_name && !r.duplicate).length ?? 0
  const dupes = rows?.filter(r => r.duplicate).length ?? 0

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-4xl max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <div>
            <h2 className="font-semibold">Import from Notion CSV</h2>
            <p className="text-xs text-gray-500 mt-0.5">Imports into the YouTube Calendar only — never creates or changes recipes.</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-black"><X size={18} /></button>
        </div>

        <div className="p-5 overflow-auto space-y-4">
          {!rows && (
            <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-gray-200 rounded-xl py-10 cursor-pointer hover:border-gray-400">
              <Upload size={20} className="text-gray-400" />
              <span className="text-sm">{busy ? 'Reading…' : 'Choose the Notion export .csv'}</span>
              <span className="text-xs text-gray-400">
                Columns: Recipe Name, Upload Date, Type, Editing Status, YouTube Title, Description, Tags, Thumbnail Text, Script, Current URL, Notes
              </span>
              <input type="file" accept=".csv,text/csv" className="hidden" onChange={e => onFile(e.target.files?.[0])} />
            </label>
          )}

          {error && <p className="text-sm text-red-600">{error}</p>}

          {rows && (
            <>
              <div className="text-sm flex flex-wrap gap-x-4 gap-y-1">
                <span><strong>{rows.length}</strong> rows</span>
                <span className="text-green-700"><strong>{importable}</strong> will be imported</span>
                {dupes > 0 && <span className="text-amber-700"><strong>{dupes}</strong> already exist (same name + date) — skipped</span>}
                <span className="text-gray-500"><strong>{rows.filter(r => r.recipeMatch).length}</strong> auto-linked to a recipe (exact name)</span>
              </div>
              {unmapped.length > 0 && (
                <p className="text-xs text-gray-500">Ignored columns: {unmapped.join(', ')}</p>
              )}
              <div className="border border-gray-100 rounded-lg overflow-auto">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 text-gray-500">
                    <tr>
                      <th className="text-left px-2 py-1.5">Line</th>
                      <th className="text-left px-2 py-1.5">Video name</th>
                      <th className="text-left px-2 py-1.5">Date</th>
                      <th className="text-left px-2 py-1.5">Type</th>
                      <th className="text-left px-2 py-1.5">Status</th>
                      <th className="text-left px-2 py-1.5">Recipe link</th>
                      <th className="text-left px-2 py-1.5">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(r => (
                      <tr key={r.line} className={`border-t border-gray-100 ${r.duplicate || !r.data.video_name ? 'opacity-40' : ''}`}>
                        <td className="px-2 py-1.5 text-gray-400">{r.line}</td>
                        <td className="px-2 py-1.5">{r.data.video_name}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">{dayOf(r.data.upload_date)}</td>
                        <td className="px-2 py-1.5">{r.data.type}</td>
                        <td className="px-2 py-1.5">{r.data.yt_status || '—'}</td>
                        <td className="px-2 py-1.5">
                          {r.recipeMatch && <span className="inline-flex items-center gap-1 text-gray-600"><Link2 size={11} />#{r.recipeMatch.sl_no}</span>}
                        </td>
                        <td className="px-2 py-1.5 text-amber-700">
                          {r.duplicate && <span>Already imported. </span>}
                          {r.warnings.map((w, i) => <span key={i} className="inline-flex items-center gap-1"><AlertTriangle size={11} />{w} </span>)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {result && (
            <div className="text-sm space-y-1">
              <p className="text-green-700">Imported {result.created} video(s).</p>
              {result.failed.map(f => <p key={f.line} className="text-red-600">Line {f.line}: {f.error}</p>)}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-gray-100">
          {rows && !result && (
            <button onClick={() => { setRows(null); setUnmapped([]) }} className="px-4 py-2 text-sm rounded-lg text-gray-600 hover:bg-gray-100">
              Choose another file
            </button>
          )}
          {rows && !result ? (
            <button
              onClick={runImport}
              disabled={busy || importable === 0}
              className="px-4 py-2 text-sm rounded-lg bg-black text-white disabled:opacity-50"
            >
              {busy ? `Importing ${progress}…` : `Import ${importable} video(s)`}
            </button>
          ) : (
            <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg bg-black text-white">Close</button>
          )}
        </div>
      </div>
    </div>
  )
}
