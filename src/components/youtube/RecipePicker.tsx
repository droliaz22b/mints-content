import { useEffect, useState } from 'react'
import { Search, X, Link2 } from 'lucide-react'
import { searchRecipes, type RecipeRef } from '../../lib/youtube'

// READ-ONLY recipe search & select. Never writes to the recipes collection.
export default function RecipePicker({ value, onChange, placeholder = 'Search recipe by name or SL.No…' }: {
  value: RecipeRef | null
  onChange: (r: RecipeRef | null) => void
  placeholder?: string
}) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<RecipeRef[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!q.trim()) { setResults([]); return }
    let cancelled = false
    setLoading(true)
    const t = setTimeout(() => {
      searchRecipes(q)
        .then(r => { if (!cancelled) setResults(r) })
        .catch(() => { if (!cancelled) setResults([]) })
        .finally(() => { if (!cancelled) setLoading(false) })
    }, 250)
    return () => { cancelled = true; clearTimeout(t) }
  }, [q])

  if (value) {
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm">
        <Link2 size={14} className="text-gray-400 flex-shrink-0" />
        <span className="text-gray-400 font-mono text-xs">#{value.sl_no}</span>
        <span className="truncate flex-1">{value.recipe_name}</span>
        <button type="button" onClick={() => onChange(null)} className="text-gray-400 hover:text-red-500" title="Unlink recipe">
          <X size={14} />
        </button>
      </div>
    )
  }

  return (
    <div className="relative">
      <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 bg-white focus-within:border-gray-400">
        <Search size={14} className="text-gray-400" />
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder={placeholder}
          className="flex-1 text-sm outline-none bg-transparent"
        />
        {loading && <span className="text-xs text-gray-400">…</span>}
      </div>
      {results.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full max-h-64 overflow-auto bg-white border border-gray-200 rounded-lg shadow-lg">
          {results.map(r => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => { onChange(r); setQ(''); setResults([]) }}
                className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex gap-2"
              >
                <span className="text-gray-400 font-mono text-xs w-12 flex-shrink-0">#{r.sl_no}</span>
                <span className="truncate">{r.recipe_name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
