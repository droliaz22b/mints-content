import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { ArrowLeft, Save, Sparkles, Copy, Check, Trash2, ExternalLink, AlertTriangle, X, Plus } from 'lucide-react'
import { pb } from '../lib/pocketbase'
import { useAuth } from '../context/AuthContext'
import RecipePicker from '../components/youtube/RecipePicker'
import {
  getVideo, updateVideo, getRecipeCopy, dayOf, toPbDate, displayTitle,
  YT_COLLECTION, YT_STATUSES, VIDEO_TYPES, LANGS, STATUS_STYLE, DEFAULT_DUBBING_CHECKLIST,
  type YoutubeVideo, type RecipeRef, type ChecklistItem, type Translations, type LangCode,
} from '../lib/youtube'
import { generateYoutubePackage } from '../lib/youtubePackage'

const TABS = ['Overview', 'Script', 'Description & Tags', 'Translations', 'Re-upload Info', 'Results'] as const
type Tab = typeof TABS[number]

// Fields the form is allowed to write — all on youtube_videos.
const EDITABLE: (keyof YoutubeVideo)[] = [
  'recipe', 'video_name', 'type', 'upload_date', 'yt_status', 'current_url', 'new_url',
  'youtube_title', 'backup_title_1', 'backup_title_2', 'thumbnail_text', 'description', 'tags',
  'pinned_comment', 'fb_caption', 'script', 'dubbing_checklist', 'translations', 'notify_subscribers',
  'old_views', 'old_avg_pct_viewed', 'old_ctr', 'old_year', 'notes',
  'day7_retention_30s', 'day7_ctr', 'day14_views', 'subs_per_1000',
]

const input = 'w-full px-3 py-2 text-sm border border-gray-200 rounded-lg outline-none focus:border-gray-400 disabled:bg-gray-50'
const area = input + ' font-[inherit] leading-relaxed'

export default function YouTubeEntry() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { user, isAdmin } = useAuth()
  const readOnly = user?.role === 'viewer'

  const [original, setOriginal] = useState<YoutubeVideo | null>(null)
  const [form, setForm] = useState<YoutubeVideo | null>(null)
  const [recipeRef, setRecipeRef] = useState<RecipeRef | null>(null)
  const [tab, setTab] = useState<Tab>('Overview')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [genOpen, setGenOpen] = useState(false)
  const [warnings, setWarnings] = useState<string[]>([])

  useEffect(() => {
    getVideo(id)
      .then(v => {
        setOriginal(v); setForm(v)
        setRecipeRef(v.expand?.recipe ? { id: v.expand.recipe.id, sl_no: v.expand.recipe.sl_no, recipe_name: v.expand.recipe.recipe_name } : null)
      })
      .catch(e => setMsg({ kind: 'err', text: e instanceof Error ? e.message : 'Not found' }))
  }, [id])

  const dirty = useMemo(() => {
    if (!form || !original) return false
    return EDITABLE.some(k => JSON.stringify(form[k] ?? null) !== JSON.stringify(original[k] ?? null))
  }, [form, original])

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault() }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  if (!form) {
    return <div className="max-w-5xl mx-auto px-4 py-10 text-sm text-gray-400">{msg?.text || 'Loading…'}</div>
  }

  const set = <K extends keyof YoutubeVideo>(k: K, v: YoutubeVideo[K]) => setForm(f => (f ? { ...f, [k]: v } : f))

  async function save() {
    if (!form) return
    if (!form.video_name.trim()) return setMsg({ kind: 'err', text: 'Video name is required.' })
    setSaving(true); setMsg(null)
    try {
      const data: Partial<YoutubeVideo> = {}
      for (const k of EDITABLE) (data as Record<string, unknown>)[k] = form[k]
      const saved = await updateVideo(form.id, data)
      setOriginal(saved); setForm(saved)
      setMsg({ kind: 'ok', text: 'Saved.' })
    } catch (e) {
      setMsg({ kind: 'err', text: e instanceof Error ? e.message : 'Save failed' })
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!form || !confirm(`Delete "${displayTitle(form)}" from the YouTube Calendar? (The linked recipe is not affected.)`)) return
    await pb.collection(YT_COLLECTION).delete(form.id)
    navigate('/youtube')
  }

  function applyPackage(fields: Partial<YoutubeVideo>, warns: string[]) {
    setForm(f => {
      if (!f) return f
      const next = { ...f, ...fields }
      // Keep "done" ticks for checklist items that already existed.
      if (fields.dubbing_checklist) {
        const done = new Map((f.dubbing_checklist || []).map(i => [i.label.toLowerCase(), i.done]))
        next.dubbing_checklist = fields.dubbing_checklist.map(i => ({ ...i, done: done.get(i.label.toLowerCase()) ?? false }))
      }
      return next
    })
    setWarnings(warns)
    setGenOpen(false)
    setMsg({ kind: 'ok', text: 'Draft filled from AI — review, edit, then Save. Nothing has been published.' })
  }

  const style = STATUS_STYLE[form.yt_status || '']

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-5 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start gap-3">
        <button onClick={() => navigate('/youtube')} className="p-2 rounded-lg bg-white border border-gray-200 hover:border-gray-400"><ArrowLeft size={16} /></button>
        <div className="flex-1 min-w-0">
          <h1 className="text-lg font-semibold truncate">{displayTitle(form)}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 mt-0.5">
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border ${style.card}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />{form.yt_status || 'No status'}
            </span>
            <span>{form.type}</span>
            {dayOf(form.upload_date) && <span>· {dayOf(form.upload_date)}</span>}
            {recipeRef && <span>· Recipe #{recipeRef.sl_no}</span>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!readOnly && (
            <button onClick={() => setGenOpen(true)} className="flex items-center gap-1.5 px-3 py-2 text-sm bg-white border border-gray-200 rounded-lg hover:border-gray-400">
              <Sparkles size={14} className="text-purple-600" /> <span className="hidden sm:inline">Generate YouTube package</span><span className="sm:hidden">Generate</span>
            </button>
          )}
          {!readOnly && (
            <button onClick={save} disabled={saving || !dirty} className="flex items-center gap-1.5 px-3 py-2 text-sm bg-black text-white rounded-lg disabled:opacity-40">
              <Save size={14} /> {saving ? 'Saving…' : 'Save'}
            </button>
          )}
        </div>
      </div>

      {msg && <p className={`text-sm ${msg.kind === 'ok' ? 'text-green-700' : 'text-red-600'}`}>{msg.text}</p>}
      {dirty && <p className="text-xs text-amber-700">Unsaved changes</p>}
      {warnings.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-900 space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-medium inline-flex items-center gap-1.5"><AlertTriangle size={14} /> Check these before saving</span>
            <button onClick={() => setWarnings([])}><X size={14} /></button>
          </div>
          {warnings.map((w, i) => <p key={i}>• {w}</p>)}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-gray-200">
        {TABS.map(t => (
          <button
            key={t} onClick={() => setTab(t)}
            className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${tab === t ? 'border-black font-medium' : 'border-transparent text-gray-500 hover:text-black'}`}
          >
            {t}
          </button>
        ))}
      </div>

      <fieldset disabled={readOnly} className="bg-white border border-gray-200 rounded-xl p-4 sm:p-5 space-y-4">
        {tab === 'Overview' && (
          <>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Video name *"><input className={input} value={form.video_name} onChange={e => set('video_name', e.target.value)} /></Field>
              <Field label="Linked recipe (read-only reference)">
                <RecipePicker value={recipeRef} onChange={r => { setRecipeRef(r); set('recipe', r?.id || '') }} />
                {recipeRef && <Link to={`/recipe/${recipeRef.id}/edit`} className="text-[11px] text-gray-500 underline">Open recipe</Link>}
              </Field>
              <Field label="Type">
                <select className={input} value={form.type} onChange={e => set('type', e.target.value as YoutubeVideo['type'])}>
                  {VIDEO_TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
              </Field>
              <Field label="Status">
                <select className={input} value={form.yt_status} onChange={e => set('yt_status', e.target.value as YoutubeVideo['yt_status'])}>
                  <option value="">—</option>
                  {YT_STATUSES.map(s => <option key={s}>{s}</option>)}
                </select>
              </Field>
              <Field label="Upload date">
                <input type="date" className={input} value={dayOf(form.upload_date)} onChange={e => set('upload_date', toPbDate(e.target.value))} />
              </Field>
              <Field label="Notify subscribers">
                <label className="flex items-center gap-2 text-sm py-2">
                  <input type="checkbox" checked={!!form.notify_subscribers} onChange={e => set('notify_subscribers', e.target.checked)} />
                  {form.notify_subscribers ? 'Yes — send notification' : 'No — publish quietly'}
                </label>
              </Field>
            </div>
            <Field label="YouTube title" right={<Counter text={form.youtube_title} max={100} />}>
              <CopyInput value={form.youtube_title} onChange={v => set('youtube_title', v)} />
            </Field>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Backup title 1"><CopyInput value={form.backup_title_1} onChange={v => set('backup_title_1', v)} /></Field>
              <Field label="Backup title 2"><CopyInput value={form.backup_title_2} onChange={v => set('backup_title_2', v)} /></Field>
            </div>
            <Field label="Thumbnail text (max 3 words)"><CopyInput value={form.thumbnail_text} onChange={v => set('thumbnail_text', v)} /></Field>
            <Field label="Published URL (after upload)">
              <UrlInput value={form.new_url} onChange={v => set('new_url', v)} />
            </Field>
            <Field label="Notes"><textarea rows={4} className={area} value={form.notes} onChange={e => set('notes', e.target.value)} /></Field>
          </>
        )}

        {tab === 'Script' && (
          <>
            <Field label="Script (markdown) — 30-sec intro table, steps, callouts, ending line" right={<CopyBtn text={form.script} />}>
              <textarea rows={24} className={area + ' font-mono text-[13px]'} value={form.script} onChange={e => set('script', e.target.value)} />
            </Field>
            <Checklist items={form.dubbing_checklist} onChange={v => set('dubbing_checklist', v)} readOnly={readOnly} />
          </>
        )}

        {tab === 'Description & Tags' && (
          <>
            <Field label="Description (English)" right={<><Counter text={form.description} max={5000} /><CopyBtn text={form.description} /></>}>
              <textarea rows={14} className={area} value={form.description} onChange={e => set('description', e.target.value)} />
            </Field>
            <Field label="Tags (comma-separated)" right={<><Counter text={form.tags} max={500} /><CopyBtn text={form.tags} /></>}>
              <textarea rows={3} className={area} value={form.tags} onChange={e => set('tags', e.target.value)} />
            </Field>
            <Field label="Pinned comment (Hindi)" right={<CopyBtn text={form.pinned_comment} />}>
              <textarea rows={3} className={area} value={form.pinned_comment} onChange={e => set('pinned_comment', e.target.value)} />
            </Field>
            <Field label="Facebook caption (English)" right={<CopyBtn text={form.fb_caption} />}>
              <textarea rows={6} className={area} value={form.fb_caption} onChange={e => set('fb_caption', e.target.value)} />
            </Field>
          </>
        )}

        {tab === 'Translations' && (
          <TranslationsEditor value={form.translations || {}} onChange={v => set('translations', v)} />
        )}

        {tab === 'Re-upload Info' && (
          <>
            <Field label="Current (old) YouTube URL"><UrlInput value={form.current_url} onChange={v => set('current_url', v)} /></Field>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <NumField label="Old views" value={form.old_views} onChange={v => set('old_views', v)} />
              <NumField label="Old avg % viewed" value={form.old_avg_pct_viewed} onChange={v => set('old_avg_pct_viewed', v)} step="0.1" />
              <NumField label="Old CTR %" value={form.old_ctr} onChange={v => set('old_ctr', v)} step="0.1" />
              <NumField label="Old year" value={form.old_year} onChange={v => set('old_year', v)} />
            </div>
          </>
        )}

        {tab === 'Results' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <NumField label="Day 7 retention @30s %" value={form.day7_retention_30s} onChange={v => set('day7_retention_30s', v)} step="0.1" />
            <NumField label="Day 7 CTR %" value={form.day7_ctr} onChange={v => set('day7_ctr', v)} step="0.1" />
            <NumField label="Day 14 views" value={form.day14_views} onChange={v => set('day14_views', v)} />
            <NumField label="Subs per 1,000 views" value={form.subs_per_1000} onChange={v => set('subs_per_1000', v)} step="0.01" />
          </div>
        )}
      </fieldset>

      {isAdmin && (
        <div className="pt-2">
          <button onClick={remove} className="inline-flex items-center gap-1.5 text-xs text-gray-400 hover:text-red-600">
            <Trash2 size={12} /> Delete this calendar entry
          </button>
        </div>
      )}

      {genOpen && (
        <GenerateModal video={form} recipe={recipeRef} onClose={() => setGenOpen(false)} onApply={applyPackage} />
      )}
    </div>
  )
}

// ─── Generate modal ───────────────────────────────────────────────────────────

function GenerateModal({ video, recipe, onClose, onApply }: {
  video: YoutubeVideo; recipe: RecipeRef | null; onClose: () => void
  onApply: (fields: Partial<YoutubeVideo>, warnings: string[]) => void
}) {
  const [recipeText, setRecipeText] = useState('')
  const [transcript, setTranscript] = useState('')
  const [loadingRecipe, setLoadingRecipe] = useState(!!recipe)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!recipe) return
    getRecipeCopy(recipe.id) // READ-ONLY
      .then(r => setRecipeText(r.recipe_copy || ''))
      .catch(() => setRecipeText(''))
      .finally(() => setLoadingRecipe(false))
  }, [recipe])

  const hasContent = !!(video.youtube_title || video.description || video.script)

  async function run() {
    if (hasContent && !confirm('This will replace the current titles, description, tags, script and translations in the form (not saved until you click Save). Continue?')) return
    setBusy(true); setError('')
    try {
      const res = await generateYoutubePackage({ videoName: video.video_name, recipeText, transcript })
      onApply(res.fields, res.warnings)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Generation failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={busy ? undefined : onClose}>
      <div className="bg-white w-full sm:max-w-2xl max-h-[90vh] overflow-auto rounded-t-2xl sm:rounded-2xl p-5 space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold inline-flex items-center gap-2"><Sparkles size={16} className="text-purple-600" /> Generate YouTube package</h2>
          {!busy && <button onClick={onClose} className="text-gray-400 hover:text-black"><X size={18} /></button>}
        </div>
        <p className="text-xs text-gray-500">
          Fills titles, thumbnail text, description, tags, pinned comment, FB caption, translations, script and dubbing checklist as a
          <strong> draft</strong>. Nothing is saved or published until you review and click Save.
        </p>

        <div className="space-y-1">
          <span className="text-xs font-medium text-gray-600">Linked recipe text {recipe ? `(#${recipe.sl_no} ${recipe.recipe_name})` : ''}</span>
          {recipe ? (
            loadingRecipe ? <p className="text-sm text-gray-400">Loading recipe…</p> : (
              recipeText
                ? <pre className="text-xs bg-gray-50 border border-gray-100 rounded-lg p-3 max-h-40 overflow-auto whitespace-pre-wrap">{recipeText}</pre>
                : <p className="text-sm text-amber-700">This recipe has no recipe text yet — paste a transcript below.</p>
            )
          ) : <p className="text-sm text-gray-400">No recipe linked.</p>}
        </div>

        <Field label={`Transcript / captions ${recipe ? '(optional extra context)' : '(required for re-uploads without a recipe)'}`}>
          <textarea rows={7} className={area} value={transcript} onChange={e => setTranscript(e.target.value)} placeholder="Paste the YouTube auto-captions or transcript of the old video…" />
        </Field>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} disabled={busy} className="px-4 py-2 text-sm rounded-lg text-gray-600 hover:bg-gray-100">Cancel</button>
          <button onClick={run} disabled={busy || loadingRecipe || (!recipeText.trim() && !transcript.trim())} className="px-4 py-2 text-sm rounded-lg bg-black text-white disabled:opacity-40">
            {busy ? 'Generating… (up to a minute)' : 'Generate draft'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Small pieces ─────────────────────────────────────────────────────────────

function Field({ label, right, children }: { label: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-gray-600">{label}</span>
        {right && <span className="flex items-center gap-2">{right}</span>}
      </div>
      {children}
    </div>
  )
}

function Counter({ text, max }: { text: string; max: number }) {
  const n = (text || '').length
  return <span className={`text-[11px] ${n > max ? 'text-red-600' : 'text-gray-400'}`}>{n}/{max}</span>
}

function CopyBtn({ text }: { text: string }) {
  const [ok, setOk] = useState(false)
  return (
    <button
      type="button"
      onClick={() => { navigator.clipboard.writeText(text || ''); setOk(true); setTimeout(() => setOk(false), 1200) }}
      className="text-gray-400 hover:text-black" title="Copy"
    >
      {ok ? <Check size={13} className="text-green-600" /> : <Copy size={13} />}
    </button>
  )
}

function CopyInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <input className={input} value={value} onChange={e => onChange(e.target.value)} />
      <CopyBtn text={value} />
    </div>
  )
}

function UrlInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <input className={input} value={value} onChange={e => onChange(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" />
      {/^https?:\/\//.test(value) && <a href={value} target="_blank" rel="noreferrer" className="text-gray-400 hover:text-black"><ExternalLink size={14} /></a>}
    </div>
  )
}

function NumField({ label, value, onChange, step = '1' }: { label: string; value: number; onChange: (v: number) => void; step?: string }) {
  return (
    <Field label={label}>
      <input type="number" step={step} className={input} value={value || ''} placeholder="—"
        onChange={e => onChange(e.target.value === '' ? 0 : Number(e.target.value))} />
    </Field>
  )
}

function Checklist({ items, onChange, readOnly }: { items: ChecklistItem[] | null; onChange: (v: ChecklistItem[]) => void; readOnly: boolean }) {
  const list = items && items.length ? items : DEFAULT_DUBBING_CHECKLIST
  const [newItem, setNewItem] = useState('')
  const done = list.filter(i => i.done).length
  return (
    <div className="space-y-2">
      <span className="text-xs font-medium text-gray-600">Dubbing checklist ({done}/{list.length})</span>
      <ul className="space-y-1">
        {list.map((it, i) => (
          <li key={i} className="flex items-center gap-2 text-sm group">
            <input type="checkbox" checked={it.done} onChange={e => onChange(list.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)))} />
            <span className={it.done ? 'line-through text-gray-400' : ''}>{it.label}</span>
            {!readOnly && (
              <button type="button" onClick={() => onChange(list.filter((_, j) => j !== i))} className="opacity-0 group-hover:opacity-100 text-gray-300 hover:text-red-500"><X size={12} /></button>
            )}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <div className="flex gap-2">
          <input className={input} value={newItem} onChange={e => setNewItem(e.target.value)} placeholder="Add checklist item…"
            onKeyDown={e => { if (e.key === 'Enter' && newItem.trim()) { onChange([...list, { label: newItem.trim(), done: false }]); setNewItem('') } }} />
          <button type="button" onClick={() => { if (newItem.trim()) { onChange([...list, { label: newItem.trim(), done: false }]); setNewItem('') } }}
            className="px-3 rounded-lg border border-gray-200 hover:border-gray-400"><Plus size={14} /></button>
        </div>
      )}
    </div>
  )
}

function TranslationsEditor({ value, onChange }: { value: Translations; onChange: (v: Translations) => void }) {
  const setLang = (code: LangCode, key: 'title' | 'description', v: string) =>
    onChange({ ...value, [code]: { ...(value[code] || {}), [key]: v } })
  return (
    <div className="grid sm:grid-cols-2 gap-5">
      {LANGS.map(l => (
        <div key={l.code} className="space-y-2">
          <h3 className="text-sm font-medium">{l.label}</h3>
          <Field label="Title" right={<CopyBtn text={value[l.code]?.title || ''} />}>
            <input className={input} value={value[l.code]?.title || ''} onChange={e => setLang(l.code, 'title', e.target.value)} />
          </Field>
          <Field label="Description" right={<CopyBtn text={value[l.code]?.description || ''} />}>
            <textarea rows={4} className={area} value={value[l.code]?.description || ''} onChange={e => setLang(l.code, 'description', e.target.value)} />
          </Field>
        </div>
      ))}
    </div>
  )
}
