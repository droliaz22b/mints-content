import { aiChat, AI_MODELS } from './ai'
import { drawTitle, MINTS_STYLE, TITLE_FONT_LOADS, type TitleStyle, type TextEffect, type CaseMode } from './titleStyles'

// 9:16 thumbnail composition + AI "best photo" selection.

export const THUMB_W = 1080
export const THUMB_H = 1920
export const DEFAULT_COLOR_1 = '#F1591F' // orange
export const DEFAULT_COLOR_2 = '#1E6E8C' // teal

// Ask AI vision to choose the most thumbnail-worthy photo. Returns a 0-based index.
export async function pickBestImage(recipeName: string, dataUrls: string[]): Promise<number> {
  if (dataUrls.length <= 1) return 0
  try {
    const data = await aiChat({
      model: AI_MODELS.vision,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are a food photo editor choosing the single most appetizing, sharp, well-composed photo to use as a vertical 9:16 social thumbnail. Prefer bright, clear, close-up hero shots of the finished dish. Reply ONLY with JSON {"index": <0-based number>}.',
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: `Recipe: ${recipeName}. Choose the best of these ${dataUrls.length} photos (0-indexed).` },
            ...dataUrls.map(url => ({ type: 'image_url' as const, image_url: { url, detail: 'low' as const } })),
          ],
        },
      ],
    })
    const parsed = JSON.parse(data.choices[0].message.content.trim())
    const idx = Number(parsed.index)
    return Number.isInteger(idx) && idx >= 0 && idx < dataUrls.length ? idx : 0
  } catch {
    return 0 // fall back to the first image on any failure
  }
}

// ── canvas composition ────────────────────────────────────────────────────────
let fontsReady = false
export async function ensureFonts(): Promise<void> {
  if (fontsReady) return
  try {
    await Promise.all(TITLE_FONT_LOADS.map(f => document.fonts.load(f)))
    await document.fonts.ready
  } catch { /* fall back to system fonts */ }
  fontsReady = true
}

export interface ThumbnailRenderOptions {
  line1: string
  line2: string
  color1: string
  color2: string
  size1?: number // desired/max px for line 1 (auto-shrinks only if it overflows width)
  size2?: number // desired/max px for line 2
  bannerWidth?: number // box width in px (centred horizontally)
  paddingY?: number // space above/below the text inside the box (px)
  lineGap?: number // vertical space between line 1 and line 2 (px; can be negative to tighten)
  style?: TitleStyle // fonts / outlines / box shape (defaults to the Mints cream banner)
  boxColor?: string // colour of the box behind the title
  autoFit?: boolean // box hugs the text with `paddingY` on all sides
  rotate?: number // title tilt in degrees (overrides the style's tilt)
  effect?: TextEffect // text effect override
  caseMode?: CaseMode // capitalisation override
  tracking?: number // extra letter spacing (fraction of font size)
  brightness?: number // photo brightness %, 100 = unchanged
  contrast?: number // photo contrast %, 100 = unchanged
  saturation?: number // photo colour %, 100 = unchanged
  warmth?: number // -100 (cool) … 100 (warm), 0 = unchanged
  shadows?: number // -100 (deepen) … 100 (lift), 0 = unchanged
}

export interface ThumbnailOptions extends ThumbnailRenderOptions { file: File }

export const DEFAULT_FONT_SIZE_1 = 76
export const DEFAULT_FONT_SIZE_2 = 76
export const MIN_FONT_SIZE = 40
export const MAX_FONT_SIZE = 240

export const DEFAULT_BANNER_WIDTH = THUMB_W - 96 // 984 — matches the original full-width banner
export const MIN_BANNER_WIDTH = 480
export const MAX_BANNER_WIDTH = THUMB_W - 16 // 1064

export const DEFAULT_PADDING_Y = 20
export const MIN_PADDING_Y = 0
export const MAX_PADDING_Y = 140

export const DEFAULT_LINE_GAP = -70
export const MIN_LINE_GAP = -80
export const MAX_LINE_GAP = 160

// Decode a photo once and cover-fit it to 1080x1920, so live re-renders stay fast.
export async function loadCoverPhoto(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file)
  const c = document.createElement('canvas')
  c.width = THUMB_W
  c.height = THUMB_H
  const scale = Math.max(THUMB_W / bitmap.width, THUMB_H / bitmap.height)
  const dw = bitmap.width * scale
  const dh = bitmap.height * scale
  c.getContext('2d')!.drawImage(bitmap, (THUMB_W - dw) / 2, (THUMB_H - dh) / 2, dw, dh)
  bitmap.close()
  return c
}

// Synchronously draw the full thumbnail (call ensureFonts() once beforehand).
export function renderThumbnail(canvas: HTMLCanvasElement, photo: HTMLCanvasElement, opts: ThumbnailRenderOptions): void {
  if (canvas.width !== THUMB_W) canvas.width = THUMB_W
  if (canvas.height !== THUMB_H) canvas.height = THUMB_H
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, THUMB_W, THUMB_H)

  ctx.filter = `brightness(${opts.brightness ?? 100}%) contrast(${opts.contrast ?? 100}%) saturate(${opts.saturation ?? 100}%)`
  ctx.drawImage(photo, 0, 0, THUMB_W, THUMB_H)
  ctx.filter = 'none'

  // shadows: tone curve that lifts (or deepens) dark tones, leaving highlights untouched
  const shadows = opts.shadows ?? 0
  if (shadows) {
    const s = shadows / 100
    const lut = new Uint8ClampedArray(256)
    for (let v = 0; v < 256; v++) {
      const x = v / 255
      const m = (1 - x) * (1 - x) * Math.min(1, x * 6) // strongest in shadows, fades to 0 by midtones/highlights
      lut[v] = Math.round((x + s * 0.35 * m) * 255)
    }
    const img = ctx.getImageData(0, 0, THUMB_W, THUMB_H)
    const d = img.data
    for (let i = 0; i < d.length; i += 4) {
      d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]
    }
    ctx.putImageData(img, 0, 0)
  }

  // warmth: soft-light wash of orange (warm) or blue (cool)
  const warmth = opts.warmth ?? 0
  if (warmth) {
    ctx.save()
    ctx.globalCompositeOperation = 'soft-light'
    ctx.fillStyle = warmth > 0 ? `rgba(255,140,30,${(warmth / 100) * 0.6})` : `rgba(40,120,255,${(-warmth / 100) * 0.6})`
    ctx.fillRect(0, 0, THUMB_W, THUMB_H)
    ctx.restore()
  }

  const style = opts.style ?? MINTS_STYLE
  drawTitle(ctx, {
    line1: opts.line1, line2: opts.line2,
    color1: opts.color1, color2: opts.color2, boxColor: opts.boxColor ?? style.boxColor,
    size1: opts.size1 ?? DEFAULT_FONT_SIZE_1, size2: opts.size2 ?? DEFAULT_FONT_SIZE_2,
    bannerWidth: opts.bannerWidth ?? DEFAULT_BANNER_WIDTH,
    paddingY: opts.paddingY ?? DEFAULT_PADDING_Y,
    lineGap: opts.lineGap ?? DEFAULT_LINE_GAP,
    style,
    autoFit: opts.autoFit,
    rotate: opts.rotate === undefined ? undefined : (opts.rotate * Math.PI) / 180,
    effect: opts.effect,
    caseMode: opts.caseMode,
    tracking: opts.tracking,
  }, THUMB_W, 60)
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Failed to render image'))), 'image/png')
  })
}

// Compose a 1080x1920 thumbnail PNG: cover-fit photo + styled two-line title block.
export async function composeThumbnail(opts: ThumbnailOptions): Promise<Blob> {
  await ensureFonts()
  const photo = await loadCoverPhoto(opts.file)
  const canvas = document.createElement('canvas')
  renderThumbnail(canvas, photo, opts)
  return canvasToPng(canvas)
}

// Split a recipe name into two title lines (first half / second half of words).
export function defaultTitleLines(name: string): { line1: string; line2: string } {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length <= 1) return { line1: name.trim(), line2: '' }
  const half = Math.ceil(words.length / 2)
  return { line1: words.slice(0, half).join(' '), line2: words.slice(half).join(' ') }
}
