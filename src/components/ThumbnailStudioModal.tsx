import { useState, useEffect, useRef, useCallback, useMemo, type ReactNode } from 'react'
import { X, Loader2, AlertCircle, FolderOpen, Sparkles, Download, RefreshCw, ImageIcon, ChevronDown, Plus } from 'lucide-react'
import type { Recipe } from '../types'
import {
  supportsFolderPicker, pickRootFolder, getStoredRoot, clearRootFolder,
  findRecipeFolder, listImages, downscaleToDataUrl,
} from '../lib/thumbnailFolder'
import {
  pickBestImage, defaultTitleLines, ensureFonts, loadCoverPhoto, renderThumbnail, canvasToPng,
  DEFAULT_FONT_SIZE_1, DEFAULT_FONT_SIZE_2, MIN_FONT_SIZE, MAX_FONT_SIZE,
  DEFAULT_BANNER_WIDTH, MIN_BANNER_WIDTH, MAX_BANNER_WIDTH,
  DEFAULT_PADDING_Y, MIN_PADDING_Y, MAX_PADDING_Y,
  DEFAULT_LINE_GAP, MIN_LINE_GAP, MAX_LINE_GAP,
} from '../lib/thumbnailImage'
import {
  TITLE_STYLES, DEFAULT_STYLE_ID, EFFECTS, getTitleStyle, renderStylePreview,
  loadSavedStyles, storeSavedStyles,
  type TitleStyle, type SavedStyle, type TextEffect, type EffectKind, type CaseMode,
} from '../lib/titleStyles'

interface LoadedImage { name: string; file: File; dataUrl: string }

type Phase = 'init' | 'need-folder' | 'loading' | 'ready' | 'error'

const DEFAULT_EFFECT: TextEffect = { kind: 'style', color: '#111111', strength: 50 }
const CASES: { mode: CaseMode; label: string }[] = [
  { mode: 'style', label: 'Style' }, { mode: 'upper', label: 'ABC' }, { mode: 'title', label: 'Abc' }, { mode: 'asis', label: 'As typed' },
]
function useIsDesktop(): boolean {
  const query = '(min-width: 768px)'
  const [match, setMatch] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setMatch(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return match
}

const toDeg = (rad?: number) => Math.round(((rad ?? 0) * 180) / Math.PI * 2) / 2

export default function ThumbnailStudioModal({ recipe, onClose }: { recipe: Recipe; onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>('init')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [images, setImages] = useState<LoadedImage[]>([])
  const [selected, setSelected] = useState(0)
  const [aiPicking, setAiPicking] = useState(false)

  // ── title + style state ─────────────────────────────────────────────────────
  const init = defaultTitleLines(recipe.recipe_name)
  const initStyle = getTitleStyle(DEFAULT_STYLE_ID)
  const [line1, setLine1] = useState(init.line1)
  const [line2, setLine2] = useState(init.line2)
  const [color1, setColor1] = useState(initStyle.color1)
  const [color2, setColor2] = useState(initStyle.color2)
  const [size1, setSize1] = useState(DEFAULT_FONT_SIZE_1)
  const [size2, setSize2] = useState(DEFAULT_FONT_SIZE_2)
  const [bannerWidth, setBannerWidth] = useState(initStyle.bannerWidth ?? DEFAULT_BANNER_WIDTH)
  const [paddingY, setPaddingY] = useState(DEFAULT_PADDING_Y)
  const [lineGap, setLineGap] = useState(initStyle.lineGap ?? DEFAULT_LINE_GAP)
  const [styleId, setStyleId] = useState(initStyle.id)
  const [boxColor, setBoxColor] = useState(initStyle.boxColor)
  const [autoFit, setAutoFit] = useState(false)
  const [rotateDeg, setRotateDeg] = useState(toDeg(initStyle.rotate))
  const [effect, setEffect] = useState<TextEffect>(DEFAULT_EFFECT)
  const [caseMode, setCaseMode] = useState<CaseMode>('style')
  const [spacing, setSpacing] = useState(0) // hundredths of font size

  // ── photo adjustments ──────────────────────────────────────────────────────
  const [brightness, setBrightness] = useState(100)
  const [contrast, setContrast] = useState(100)
  const [saturation, setSaturation] = useState(100)
  const [warmth, setWarmth] = useState(0)
  const [shadows, setShadows] = useState(0)

  const [saved, setSaved] = useState<SavedStyle[]>(() => loadSavedStyles())
  const [tiles, setTiles] = useState<Record<string, string>>({})
  const [fontsReady, setFontsReady] = useState(false)
  const style = getTitleStyle(styleId)
  const savedTiles = useMemo(() => {
    if (!fontsReady) return {} as Record<string, string>
    return Object.fromEntries(saved.map(sv => [sv.id, renderStylePreview(getTitleStyle(sv.styleId), { color1: sv.color1, boxColor: sv.boxColor })]))
  }, [saved, fontsReady])

  // Load title fonts, then render the small "STYLE" preview tiles.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      await ensureFonts()
      if (cancelled) return
      setFontsReady(true)
      const out: Record<string, string> = {}
      for (const st of TITLE_STYLES) out[st.id] = renderStylePreview(st)
      setTiles(out)
    })()
    return () => { cancelled = true }
  }, [])

  function applyPreset(st: TitleStyle) {
    setStyleId(st.id)
    setColor1(st.color1); setColor2(st.color2); setBoxColor(st.boxColor)
    setLineGap(st.lineGap ?? DEFAULT_LINE_GAP)
    setPaddingY(DEFAULT_PADDING_Y)
    setSize1(DEFAULT_FONT_SIZE_1); setSize2(DEFAULT_FONT_SIZE_2)
    setBannerWidth(st.bannerWidth ?? DEFAULT_BANNER_WIDTH)
    setRotateDeg(toDeg(st.rotate))
  }

  function applySaved(sv: SavedStyle) {
    setStyleId(sv.styleId)
    setColor1(sv.color1); setColor2(sv.color2); setBoxColor(sv.boxColor)
    setSize1(sv.size1); setSize2(sv.size2)
    setBannerWidth(sv.bannerWidth); setPaddingY(sv.paddingY); setLineGap(sv.lineGap)
    setRotateDeg(sv.rotate ?? 0); setAutoFit(sv.autoFit ?? false)
    setEffect(sv.effect ?? DEFAULT_EFFECT); setCaseMode(sv.caseMode ?? 'style'); setSpacing(Math.round((sv.tracking ?? 0) * 100))
  }

  function saveCurrentStyle() {
    let n = saved.length + 1
    while (saved.some(sv => sv.name === `My style ${n}`)) n++
    const next = [...saved, {
      id: `${Date.now()}`, name: `My style ${n}`, styleId,
      color1, color2, boxColor, size1, size2, bannerWidth, paddingY, lineGap,
      rotate: rotateDeg, autoFit, effect, caseMode, tracking: spacing / 100,
    }]
    setSaved(next); storeSavedStyles(next)
  }

  function deleteSaved(id: string) {
    const next = saved.filter(sv => sv.id !== id)
    setSaved(next); storeSavedStyles(next)
  }

  function pickEffect(kind: EffectKind) {
    const def = EFFECTS.find(e => e.kind === kind)!
    setEffect(e => ({ kind, color: e.kind === kind ? e.color : def.color, strength: e.strength }))
  }

  // ── Load images from the matching sl_no folder ──────────────────────────────
  const loadFromRoot = useCallback(async (root: FileSystemDirectoryHandle) => {
    setPhase('loading'); setError(''); setStatus('Finding the photo folder…')
    const folder = await findRecipeFolder(root, recipe.sl_no, recipe.recipe_name)
    if (!folder) {
      setError(`No folder matching "${recipe.recipe_name}" or #${recipe.sl_no} was found in the selected root folder. The folder name should contain the recipe name or its number.`)
      setPhase('error'); return
    }
    let files
    try { files = await listImages(folder) } catch { setError('Could not read that folder.'); setPhase('error'); return }
    if (!files.length) { setError(`No images (.jpg/.png/.webp) found in folder "${recipe.sl_no}".`); setPhase('error'); return }

    await loadFiles(files, 'from OneDrive')
  }, [recipe.sl_no, recipe.recipe_name]) // eslint-disable-line react-hooks/exhaustive-deps

  // Shared by the folder flow and the "Choose photos" picker (phones / Safari / Firefox).
  async function loadFiles(files: { name: string; file: File }[], source = '') {
    setPhase('loading'); setError('')
    setStatus(`Loading ${files.length} photo${files.length !== 1 ? 's' : ''} ${source}…`)
    const loaded: LoadedImage[] = []
    for (const f of files) {
      try { loaded.push({ ...f, dataUrl: await downscaleToDataUrl(f.file) }) }
      catch { /* online-only file couldn't hydrate — skip it */ }
    }
    if (!loaded.length) {
      setError("Couldn't read the images — make sure OneDrive is running and online, then try again.")
      setPhase('error'); return
    }
    setImages(loaded)
    setSelected(0)
    setPhase('ready')

    // AI auto-pick the best photo
    if (loaded.length > 1) {
      setAiPicking(true); setStatus('AI is choosing the best photo…')
      try {
        const idx = await pickBestImage(recipe.recipe_name, loaded.map(i => i.dataUrl))
        setSelected(idx)
      } catch { /* keep index 0 */ }
      setAiPicking(false); setStatus('')
    }
  }

  const fileInputRef = useRef<HTMLInputElement>(null)
  function onPickFiles(list: FileList | null) {
    const files = Array.from(list ?? []).filter(f => f.type.startsWith('image/')).map(f => ({ name: f.name, file: f }))
    if (files.length) loadFiles(files)
  }

  // ── Initial run ─────────────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      if (!supportsFolderPicker()) { setPhase('need-folder'); return }
      const root = await getStoredRoot()
      if (!root) { setPhase('need-folder'); return }
      await loadFromRoot(root)
    })()
  }, [loadFromRoot])

  async function chooseFolder() {
    try {
      const root = await pickRootFolder()
      await loadFromRoot(root)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') { setError('Could not open the folder.'); setPhase('error') }
    }
  }

  async function changeFolder() {
    await clearRootFolder()
    setError('')
    setPhase('need-folder')
  }

  async function retry() {
    const root = await getStoredRoot()
    if (!root) { setError(''); setPhase('need-folder'); return }
    await loadFromRoot(root)
  }

  async function regenerateAiPick() {
    if (images.length < 2) return
    setAiPicking(true)
    try { setSelected(await pickBestImage(recipe.recipe_name, images.map(i => i.dataUrl))) }
    catch { /* ignore */ }
    setAiPicking(false)
  }

  // ── Live preview: decode the photo once, then redraw instantly on every change ─
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null)
  const [photoLoading, setPhotoLoading] = useState(false)

  useEffect(() => {
    const img = images[selected]
    if (phase !== 'ready' || !img) return
    let cancelled = false
    setPhotoLoading(true)
    loadCoverPhoto(img.file)
      .then(c => { if (!cancelled) setPhoto(c) })
      .catch(() => { if (!cancelled) setError('Could not render the thumbnail from this image.') })
      .finally(() => { if (!cancelled) setPhotoLoading(false) })
    return () => { cancelled = true }
  }, [phase, images, selected])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !photo || !fontsReady) return
    const raf = requestAnimationFrame(() => renderThumbnail(canvas, photo, {
      line1, line2, color1, color2, size1, size2, bannerWidth, paddingY, lineGap, style, boxColor,
      autoFit, rotate: rotateDeg, effect, caseMode, tracking: spacing / 100,
      brightness, contrast, saturation, warmth, shadows,
    }))
    return () => cancelAnimationFrame(raf)
  }, [photo, fontsReady, line1, line2, color1, color2, size1, size2, bannerWidth, paddingY, lineGap, style, boxColor,
      autoFit, rotateDeg, effect, caseMode, spacing, brightness, contrast, saturation, warmth, shadows])

  const isDesktop = useIsDesktop()
  const [previewH, setPreviewH] = useState(500) // on-screen preview height (px) on desktop; output is always 1080×1920
  // Phones: a compact preview pinned to the top so the controls below stay reachable.
  const viewH = isDesktop ? previewH : Math.round(Math.min(window.innerHeight * 0.36, 380))
  const [downloading, setDownloading] = useState(false)
  async function download() {
    if (!canvasRef.current || !photo) return
    setDownloading(true)
    try {
      const blob = await canvasToPng(canvasRef.current)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${recipe.recipe_name.replace(/[^\w\s-]/g, '').trim() || 'thumbnail'}-9x16.png`
      a.click()
      URL.revokeObjectURL(url)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 z-[60] flex items-center justify-center p-0 sm:p-6" onClick={onClose}>
      <div className="bg-white sm:rounded-2xl w-full max-w-6xl h-full sm:h-auto max-h-full sm:max-h-[92vh] flex flex-col shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-3 sm:py-4 border-b border-gray-100">
          <div className="min-w-0">
            <h2 className="text-lg font-bold flex items-center gap-2"><ImageIcon size={17} className="text-amber-500" /> Make Thumbnail</h2>
            <p className="text-xs text-gray-500 mt-0.5 truncate">#{recipe.sl_no} · {recipe.recipe_name}</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-700 flex-shrink-0"><X size={16} /></button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {error && (
            <div className="m-5 mb-0 flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
              <AlertCircle size={15} className="flex-shrink-0 mt-0.5" /> <span>{error}</span>
            </div>
          )}

          {phase === 'error' && (
            <div className="px-5 py-5 flex flex-wrap gap-3">
              <button onClick={() => fileInputRef.current?.click()} className="inline-flex items-center gap-2 px-4 py-2.5 text-sm border border-gray-200 rounded-lg hover:bg-gray-50">
                <ImageIcon size={15} /> Choose photos
              </button>
            </div>
          )}

          {phase === 'error' && supportsFolderPicker() && (
            <div className="px-5 pb-5 flex flex-wrap gap-3">
              <button onClick={chooseFolder} className="inline-flex items-center gap-2 px-4 py-2.5 text-sm bg-black text-white rounded-lg hover:bg-gray-800">
                <FolderOpen size={15} /> Choose a different folder
              </button>
              <button onClick={retry} className="inline-flex items-center gap-2 px-4 py-2.5 text-sm border border-gray-200 rounded-lg hover:bg-gray-50">
                <RefreshCw size={15} /> Try again
              </button>
            </div>
          )}

          <input
            ref={fileInputRef} type="file" accept="image/*" multiple className="hidden"
            onChange={e => { onPickFiles(e.target.files); e.target.value = '' }}
          />

          {phase === 'need-folder' && (
            <div className="p-8 text-center">
              {supportsFolderPicker() ? (
                <>
                  <FolderOpen size={28} className="mx-auto mb-3 text-gray-400" />
                  <p className="text-sm text-gray-600 mb-1">Choose your thumbnail photos folder.</p>
                  <p className="text-xs text-gray-400 mb-4">Pick the parent folder that contains the numbered sub-folders (one per recipe sl_no). You only do this once.</p>
                  <div className="flex flex-wrap justify-center gap-3">
                    <button onClick={chooseFolder} className="inline-flex items-center gap-2 px-4 py-2.5 text-sm bg-black text-white rounded-lg hover:bg-gray-800">
                      <FolderOpen size={15} /> Select folder
                    </button>
                    <button onClick={() => fileInputRef.current?.click()} className="inline-flex items-center gap-2 px-4 py-2.5 text-sm border border-gray-200 rounded-lg hover:bg-gray-50">
                      <ImageIcon size={15} /> Choose photos
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <ImageIcon size={28} className="mx-auto mb-3 text-gray-400" />
                  <p className="text-sm text-gray-600 mb-1">Choose photos for this thumbnail.</p>
                  <p className="text-xs text-gray-400 mb-4">Pick one or more photos from your gallery or files.</p>
                  <button onClick={() => fileInputRef.current?.click()} className="inline-flex items-center gap-2 px-5 py-3 text-sm bg-black text-white rounded-lg hover:bg-gray-800">
                    <ImageIcon size={15} /> Choose photos
                  </button>
                </>
              )}
            </div>
          )}

          {(phase === 'init' || phase === 'loading') && (
            <div className="p-12 text-center text-gray-500">
              <Loader2 size={24} className="animate-spin mx-auto mb-3" />
              <p className="text-sm">{status || 'Loading…'}</p>
            </div>
          )}

          {phase === 'ready' && (
            <div className="grid md:grid-cols-[290px_1fr_300px]">
              {/* ── Left: photo ── */}
              <div className="p-4 md:p-5 space-y-5 border-b md:border-b-0 md:border-r border-gray-100">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Photo {aiPicking && <span className="text-amber-600 normal-case font-normal">· AI choosing…</span>}</label>
                    {images.length > 1 && (
                      <button onClick={regenerateAiPick} disabled={aiPicking} className="text-xs text-gray-500 hover:text-black flex items-center gap-1 disabled:opacity-50">
                        {aiPicking ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />} AI pick
                      </button>
                    )}
                  </div>
                  <div className="flex gap-1.5 overflow-x-auto pb-1 md:pb-0 md:grid md:grid-cols-3 md:max-h-56 md:overflow-y-auto">
                    {images.map((img, i) => (
                      <button
                        key={img.name}
                        onClick={() => setSelected(i)}
                        className={`relative w-16 flex-shrink-0 md:w-auto aspect-square rounded-lg overflow-hidden border-2 ${selected === i ? 'border-black' : 'border-transparent hover:border-gray-300'}`}
                        title={img.name}
                      >
                        <img src={img.dataUrl} alt={img.name} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide">Photo adjust</label>
                  <Slider label="Brightness" min={50} max={150} value={brightness} onChange={setBrightness} unit="%" />
                  <Slider label="Contrast" min={50} max={150} value={contrast} onChange={setContrast} unit="%" />
                  <Slider label="Colour" min={0} max={200} value={saturation} onChange={setSaturation} unit="%" />
                  <Slider label="Warmth" min={-100} max={100} value={warmth} onChange={setWarmth} />
                  <Slider label="Shadows" min={-100} max={100} value={shadows} onChange={setShadows} />
                  <button
                    type="button"
                    onClick={() => { setBrightness(100); setContrast(100); setSaturation(100); setWarmth(0); setShadows(0) }}
                    className="text-[11px] text-gray-400 hover:text-gray-700 mt-1.5"
                  >
                    Reset photo
                  </button>
                </div>

                <Section title="Style" hint={style.name} bare>
                  <div className="md:max-h-80 md:overflow-y-auto pr-0.5 space-y-2">
                    {(['elegant', 'bold'] as const).map(group => (
                      <div key={group}>
                        <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">{group === 'elegant' ? 'Elegant' : 'Bold'}</p>
                        <div className="grid grid-cols-4 md:grid-cols-3 gap-1.5">
                          {TITLE_STYLES.filter(st => (st.group ?? 'bold') === group).map(st => (
                            <StyleTile key={st.id} name={st.name} src={tiles[st.id]} active={styleId === st.id} onClick={() => applyPreset(st)} />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={saveCurrentStyle}
                    className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-50"
                  >
                    <Plus size={12} /> Save current style
                  </button>
                  {saved.length > 0 && (
                    <div className="grid grid-cols-4 md:grid-cols-3 gap-1.5">
                      {saved.map(sv => (
                        <div key={sv.id} className="relative">
                          <StyleTile name={sv.name} src={savedTiles[sv.id]} active={false} onClick={() => applySaved(sv)} />
                          <button
                            type="button"
                            onClick={() => deleteSaved(sv.id)}
                            title="Delete saved style"
                            className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-gray-600 text-white flex items-center justify-center hover:bg-black"
                          >
                            <X size={10} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </Section>

                <div className="flex flex-wrap gap-4">
                  <button onClick={() => fileInputRef.current?.click()} className="text-xs text-gray-400 hover:text-gray-700 flex items-center gap-1">
                    <ImageIcon size={11} /> Choose photos
                  </button>
                  {supportsFolderPicker() && (
                    <button onClick={changeFolder} className="text-xs text-gray-400 hover:text-gray-700 flex items-center gap-1">
                      <RefreshCw size={11} /> Change folder
                    </button>
                  )}
                </div>
              </div>

              {/* ── Centre: live preview (stays put while the side panels scroll) ── */}
              <div className="order-first md:order-none sticky top-0 z-20 md:static p-3 md:p-5 bg-gray-50 border-b md:border-b-0 md:border-r border-gray-100 shadow-sm md:shadow-none">
                <div className="md:sticky md:top-5 flex flex-col items-center overflow-x-auto">
                  <div className="hidden md:block w-full max-w-[260px] mb-3">
                    <Slider label="View size" min={280} max={900} step={10} value={previewH} onChange={setPreviewH} unit="px" />
                  </div>
                  <div
                    className="relative rounded-xl overflow-hidden border border-gray-200 bg-white flex items-center justify-center flex-shrink-0"
                    style={{ height: viewH, width: Math.round((viewH * 9) / 16) }}
                  >
                    <canvas ref={canvasRef} className={`w-full h-full ${photo ? '' : 'hidden'}`} />
                    {!photo && <Loader2 size={20} className="animate-spin text-gray-300" />}
                    {photoLoading && photo && (
                      <div className="absolute top-2 right-2 bg-white/80 rounded-full p-1"><Loader2 size={12} className="animate-spin text-gray-500" /></div>
                    )}
                  </div>
                  <p className="hidden md:block text-xs text-gray-400 mt-2">1080 × 1920 (9:16)</p>
                  <button
                    onClick={download}
                    disabled={!photo || downloading}
                    className="mt-2 md:mt-4 flex items-center gap-2 px-5 py-2.5 text-sm bg-black text-white rounded-lg hover:bg-gray-800 disabled:opacity-50"
                  >
                    {downloading ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} Download PNG
                  </button>
                </div>
              </div>

              {/* ── Right: text styling ── */}
              <div className="p-4 md:p-5 space-y-1">
                <Section title="Title text">
                  <div>
                    <p className="text-[11px] text-gray-500 mb-1">Line 1</p>
                    <div className="flex gap-2">
                      <input value={line1} onChange={e => setLine1(e.target.value)} className="input flex-1 text-base md:text-sm" placeholder="Line 1" />
                      <input type="color" value={color1} onChange={e => setColor1(e.target.value)} className="w-9 h-9 rounded border border-gray-200 cursor-pointer flex-shrink-0" title="Line 1 colour" />
                    </div>
                    <Slider label="Size" min={MIN_FONT_SIZE} max={MAX_FONT_SIZE} step={2} value={size1} onChange={setSize1} />
                  </div>
                  <div>
                    <p className="text-[11px] text-gray-500 mb-1">Line 2</p>
                    <div className="flex gap-2">
                      <input value={line2} onChange={e => setLine2(e.target.value)} className="input flex-1 text-base md:text-sm" placeholder="Line 2" />
                      <input type="color" value={color2} onChange={e => setColor2(e.target.value)} className="w-9 h-9 rounded border border-gray-200 cursor-pointer flex-shrink-0" title="Line 2 colour" />
                    </div>
                    <Slider label="Size" min={MIN_FONT_SIZE} max={MAX_FONT_SIZE} step={2} value={size2} onChange={setSize2} />
                  </div>
                </Section>

                <Section title="Text effects" hint={EFFECTS.find(e => e.kind === effect.kind)?.name}>
                  <div className="flex flex-wrap gap-1">
                    {EFFECTS.map(e => (
                      <Chip key={e.kind} active={effect.kind === e.kind} onClick={() => pickEffect(e.kind)}>{e.name}</Chip>
                    ))}
                  </div>
                  {effect.kind !== 'style' && effect.kind !== 'none' && (
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={effect.color}
                        onChange={e => setEffect(x => ({ ...x, color: e.target.value }))}
                        className="w-7 h-7 rounded border border-gray-200 cursor-pointer flex-shrink-0"
                        title="Effect colour"
                      />
                      <div className="flex-1">
                        <Slider label="Strength" min={0} max={100} value={effect.strength} onChange={v => setEffect(x => ({ ...x, strength: v }))} />
                      </div>
                    </div>
                  )}
                  <div>
                    <p className="text-[11px] text-gray-500 mb-1">Case</p>
                    <div className="flex flex-wrap gap-1">
                      {CASES.map(c => <Chip key={c.mode} active={caseMode === c.mode} onClick={() => setCaseMode(c.mode)}>{c.label}</Chip>)}
                    </div>
                  </div>
                  <Slider label="Spacing" min={-5} max={40} value={spacing} onChange={setSpacing} />
                  <button
                    type="button"
                    onClick={() => { setEffect(DEFAULT_EFFECT); setCaseMode('style'); setSpacing(0) }}
                    className="text-[11px] text-gray-400 hover:text-gray-700"
                  >
                    Reset text effects
                  </button>
                </Section>

                <Section title="Box & layout" defaultOpen={false}>
                  {style.box.shape !== 'none' && (
                    <div className="flex items-center gap-2">
                      <input type="color" value={boxColor} onChange={e => setBoxColor(e.target.value)} className="w-7 h-7 rounded border border-gray-200 cursor-pointer" title="Box colour" />
                      <span className="text-[11px] text-gray-500">Box colour</span>
                    </div>
                  )}
                  <label className="flex items-center gap-2 text-[11px] text-gray-600 cursor-pointer">
                    <input type="checkbox" checked={autoFit} onChange={e => setAutoFit(e.target.checked)} className="rounded" />
                    Auto-fit box to text (padding on all sides)
                  </label>
                  <Slider label="Width" min={MIN_BANNER_WIDTH} max={MAX_BANNER_WIDTH} step={8} value={bannerWidth} onChange={setBannerWidth} disabled={autoFit} />
                  <Slider label="Padding" min={MIN_PADDING_Y} max={MAX_PADDING_Y} value={paddingY} onChange={setPaddingY} />
                  <Slider label="Line gap" min={MIN_LINE_GAP} max={MAX_LINE_GAP} step={2} value={lineGap} onChange={setLineGap} />
                  <Slider label="Rotate" min={-20} max={20} step={0.5} value={rotateDeg} onChange={setRotateDeg} unit="°" />
                  <button
                    type="button"
                    onClick={() => {
                      setBannerWidth(style.bannerWidth ?? DEFAULT_BANNER_WIDTH); setPaddingY(DEFAULT_PADDING_Y)
                      setLineGap(style.lineGap ?? DEFAULT_LINE_GAP); setBoxColor(style.boxColor)
                      setAutoFit(false); setRotateDeg(toDeg(style.rotate))
                    }}
                    className="text-[11px] text-gray-400 hover:text-gray-700"
                  >
                    Reset box & layout
                  </button>
                </Section>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function Section({ title, hint, defaultOpen = true, bare, children }: { title: string; hint?: string; defaultOpen?: boolean; bare?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className={bare ? '' : 'border-b border-gray-100 last:border-b-0 py-2.5'}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between text-xs font-semibold text-gray-600 uppercase tracking-wide"
      >
        <span>{title}{hint && <span className="normal-case font-normal text-gray-400"> · {hint}</span>}</span>
        <ChevronDown size={14} className={`transition-transform ${open ? '' : '-rotate-90'}`} />
      </button>
      {open && <div className="mt-2.5 space-y-2.5">{children}</div>}
    </div>
  )
}

function Slider({ label, min, max, step = 1, value, onChange, unit = '', disabled }: {
  label: string; min: number; max: number; step?: number; value: number; onChange: (v: number) => void; unit?: string; disabled?: boolean
}) {
  return (
    <div className={`flex items-center gap-2 mt-2 py-1 md:py-0 ${disabled ? 'opacity-40' : ''}`}>
      <span className="text-[11px] text-gray-400 w-16 flex-shrink-0">{label}</span>
      <input
        type="range" min={min} max={max} step={step} value={value} disabled={disabled}
        onChange={e => onChange(Number(e.target.value))}
        className="flex-1 min-w-0 accent-black cursor-pointer disabled:cursor-not-allowed"
      />
      <span className="text-[11px] text-gray-500 tabular-nums w-10 text-right flex-shrink-0">{value}{unit}</span>
    </div>
  )
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-xs md:text-[11px] px-2.5 md:px-2 py-1.5 md:py-1 rounded-md border transition-colors ${active ? 'border-black bg-black text-white' : 'border-gray-200 text-gray-600 hover:border-gray-400'}`}
    >
      {children}
    </button>
  )
}

function StyleTile({ name, src, active, onClick }: { name: string; src?: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={name}
      className={`w-full rounded-lg border overflow-hidden text-center transition-colors ${active ? 'border-black ring-1 ring-black' : 'border-gray-200 hover:border-gray-400'}`}
    >
      <div className="aspect-[9/5] bg-[#D9D0BF] flex items-center justify-center">
        {src ? <img src={src} alt={name} className="w-full h-full object-cover" /> : <Loader2 size={12} className="animate-spin text-gray-400" />}
      </div>
      <div className="text-[10px] text-gray-600 py-0.5 truncate px-1">{name}</div>
    </button>
  )
}
