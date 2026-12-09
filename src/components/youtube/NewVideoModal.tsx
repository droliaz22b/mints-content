import { useState } from 'react'
import { X, ChefHat, RotateCcw } from 'lucide-react'
import RecipePicker from './RecipePicker'
import { createVideo, newVideoDefaults, toPbDate, type RecipeRef, type YoutubeVideo } from '../../lib/youtube'

type Mode = 'recipe' | 'reupload'

// Creates a record in `youtube_videos` ONLY. Linking a recipe stores its id as a
// reference — the recipe record itself is never created or modified.
export default function NewVideoModal({ onClose, onCreated, defaultDate = '' }: {
  onClose: () => void
  onCreated: (v: YoutubeVideo) => void
  defaultDate?: string
}) {
  const [mode, setMode] = useState<Mode>('recipe')
  const [recipe, setRecipe] = useState<RecipeRef | null>(null)
  const [videoName, setVideoName] = useState('')
  const [currentUrl, setCurrentUrl] = useState('')
  const [uploadDate, setUploadDate] = useState(defaultDate)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  function pickRecipe(r: RecipeRef | null) {
    setRecipe(r)
    if (r && (!videoName || mode === 'recipe')) setVideoName(r.recipe_name)
  }

  async function submit() {
    setError('')
    if (mode === 'recipe' && !recipe) return setError('Pick a recipe.')
    if (mode === 'reupload' && !/^https?:\/\//i.test(currentUrl.trim())) return setError('Paste the current YouTube URL.')
    if (!videoName.trim()) return setError('Video name is required.')
    setSaving(true)
    try {
      const type = mode === 'recipe' ? 'New' : 'Re-upload'
      const v = await createVideo({
        ...newVideoDefaults(type),
        video_name: videoName.trim(),
        recipe: recipe?.id || '',
        current_url: mode === 'reupload' ? currentUrl.trim() : '',
        upload_date: toPbDate(uploadDate),
      })
      onCreated(v)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the video.')
    } finally {
      setSaving(false)
    }
  }

  const tab = (m: Mode, Icon: typeof ChefHat, label: string) => (
    <button
      type="button"
      onClick={() => { setMode(m); setError('') }}
      className={`flex-1 flex items-center justify-center gap-2 py-2 text-sm rounded-md transition-colors ${mode === m ? 'bg-white shadow-sm font-medium' : 'text-gray-500'}`}
    >
      <Icon size={14} /> {label}
    </button>
  )

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl p-5 space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">New video</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-black"><X size={18} /></button>
        </div>

        <div className="flex gap-1 p-1 bg-gray-100 rounded-lg">
          {tab('recipe', ChefHat, 'From a recipe')}
          {tab('reupload', RotateCcw, 'Re-upload of old video')}
        </div>

        {mode === 'reupload' && (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-gray-600">Current YouTube URL *</span>
            <input
              value={currentUrl}
              onChange={e => setCurrentUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=…"
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg outline-none focus:border-gray-400"
            />
          </label>
        )}

        <div className="space-y-1">
          <span className="text-xs font-medium text-gray-600">
            {mode === 'recipe' ? 'Recipe *' : 'Link an existing recipe (optional)'}
          </span>
          <RecipePicker value={recipe} onChange={pickRecipe} />
          <p className="text-[11px] text-gray-400">Read-only link — the recipe itself is never changed.</p>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-gray-600">Video name *</span>
          <input
            value={videoName}
            onChange={e => setVideoName(e.target.value)}
            placeholder="e.g. Rasmalai Re-upload"
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg outline-none focus:border-gray-400"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-gray-600">Upload date</span>
          <input
            type="date"
            value={uploadDate}
            onChange={e => setUploadDate(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg outline-none focus:border-gray-400"
          />
        </label>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg text-gray-600 hover:bg-gray-100">Cancel</button>
          <button
            onClick={submit}
            disabled={saving}
            className="px-4 py-2 text-sm rounded-lg bg-black text-white disabled:opacity-50"
          >
            {saving ? 'Creating…' : 'Create video'}
          </button>
        </div>
      </div>
    </div>
  )
}
