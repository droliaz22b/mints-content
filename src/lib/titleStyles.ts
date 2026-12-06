// Title style presets + canvas renderer for the 9:16 thumbnail title block.
// A style controls fonts, outlines, shadows, 3D extrusion, glow and the box shape
// behind the text. Text and box colours come from the user's pickers (each preset
// supplies defaults), so every preset stays recolourable.

export type BoxShape = 'none' | 'rounded' | 'sharp' | 'pill' | 'ribbon' | 'banner' | 'brush' | 'highlighter' | 'slant'

export interface TextFx {
  font: string                // CSS font-family list
  weight?: number
  italic?: boolean
  tracking?: number           // letter spacing as a fraction of font size
  upper?: boolean
  skew?: number               // forward lean (0.15 ≈ italic)
  gradient?: boolean          // vertical light→base→dark fill from the line colour
  strokes?: { color: string; w: number }[]   // outline widths as a fraction of font size
  shadow?: { color: string; blur: number; x: number; y: number } // fractions of font size
  extrude?: { color: string; depth: number } // 3D depth as a fraction of font size
  glow?: { color: string; blur: number }     // blur as a fraction of font size
  legacyMetrics?: boolean     // use the original fixed 0.78/0.22 line metrics
}

export interface BoxFx {
  shape: BoxShape
  gradient?: boolean          // vertical light→dark
  sweep?: boolean             // horizontal gradient: box colour → warmer/lighter neighbour hue
  radius?: number             // corner radius for 'rounded' (px)
  border?: { color: string; w: number } // px
  shadow?: boolean
}

export interface TitleStyle {
  id: string
  name: string
  group?: 'elegant' | 'bold'
  rotate?: number             // tilt of the whole title block (radians)
  color1: string
  color2: string
  boxColor: string
  line1: TextFx
  line2: TextFx
  box: BoxFx
  paddingY?: number
  lineGap?: number
  bannerWidth?: number // default box width when the style is picked
}

// ── fonts ─────────────────────────────────────────────────────────────────────
const BRUSH_BOLD = 'MintsBrushBold'
const BRUSH_SCRIPT = 'MintsBrushScript'
const ANTON = '"Anton", Impact, "Arial Black", sans-serif'
const LILITA = '"Lilita One", "Arial Black", sans-serif'
const SERIF = '"Playfair Display", Georgia, serif'
const POPPINS = '"Poppins", "Segoe UI", sans-serif'
const MONT = '"Montserrat", "Segoe UI", sans-serif'
const DMSERIF = '"DM Serif Display", Georgia, serif'

export const TITLE_FONT_LOADS = [
  `400 100px ${BRUSH_BOLD}`, `400 100px ${BRUSH_SCRIPT}`,
  '400 100px "Anton"', '400 100px "Lilita One"', '900 100px "Playfair Display"',
  'italic 700 100px "Playfair Display"', '300 100px "Poppins"', '600 100px "Poppins"', '800 100px "Poppins"', 'italic 800 100px "Poppins"',
  '300 100px "Montserrat"', '500 100px "Montserrat"', '800 100px "Montserrat"', '400 100px "DM Serif Display"',
]

// ── presets ──────────────────────────────────────────────────────────────────
const anton = (fx: Partial<TextFx> = {}): TextFx => ({ font: ANTON, upper: true, ...fx })
const lilita = (fx: Partial<TextFx> = {}): TextFx => ({ font: LILITA, upper: true, ...fx })
const serif = (fx: Partial<TextFx> = {}): TextFx => ({ font: SERIF, weight: 900, upper: true, ...fx })
const both = (fx: TextFx) => ({ line1: fx, line2: fx })
const BLACK_OUTLINE = [{ color: '#111111', w: 0.07 }]
const SOFT_SHADOW = { color: 'rgba(0,0,0,0.45)', blur: 0.08, x: 0, y: 0.04 }
const BOXED = { paddingY: 26, lineGap: 14 }
const FREE = { paddingY: 20, lineGap: 10 }

export const MINTS_STYLE: TitleStyle = {
  id: 'mints', name: 'Mints banner', group: 'elegant',
  color1: '#F1591F', color2: '#1E6E8C', boxColor: '#FBF7E9',
  line1: { font: BRUSH_BOLD, upper: true, legacyMetrics: true },
  line2: { font: BRUSH_SCRIPT, legacyMetrics: true },
  box: { shape: 'rounded', shadow: true },
  lineGap: -26, // brush font has a tall built-in line height; -26 tightens it at the 76px default size
}

const poppinsItalic = (fx: Partial<TextFx> = {}): TextFx => ({ font: POPPINS, weight: 800, italic: true, ...fx })
const TAG_SHADOW = { color: 'rgba(0,0,0,0.18)', blur: 0.04, x: 0, y: 0.015 }
// Tuned to the "Chocolate Muffins" reference: ~850px box, slight upward tilt.
const TAG = { group: 'elegant' as const, rotate: -0.06, paddingY: 40, lineGap: 16, bannerWidth: 850 }
const TAG_BOX: BoxFx = { shape: 'rounded', radius: 30, sweep: true, border: { color: '#FFFFFF', w: 12 }, shadow: true }

const ELEGANT: TitleStyle[] = [
  { id: 'sunset-tag', name: 'Sunset tag', ...TAG, color1: '#FFFFFF', color2: '#FFFFFF', boxColor: '#E5604E',
    ...both(poppinsItalic({ shadow: TAG_SHADOW })), box: TAG_BOX },
  { id: 'sunset-ribbon', name: 'Sunset ribbon', ...TAG, color1: '#FFFFFF', color2: '#FFFFFF', boxColor: '#E5604E',
    ...both(poppinsItalic({ shadow: TAG_SHADOW })), box: { ...TAG_BOX, shape: 'slant', radius: 26 } },
  { id: 'teal-ribbon', name: 'Teal ribbon', ...TAG, color1: '#FFFFFF', color2: '#FFFFFF', boxColor: '#16857A',
    ...both(poppinsItalic({ shadow: TAG_SHADOW })), box: { ...TAG_BOX, shape: 'slant', radius: 26 } },
  { id: 'mint-tag', name: 'Mint tag', ...TAG, color1: '#FFFFFF', color2: '#FFFFFF', boxColor: '#16857A',
    ...both(poppinsItalic({ shadow: TAG_SHADOW })), box: TAG_BOX },
  { id: 'berry-tag', name: 'Berry tag', ...TAG, color1: '#FFFFFF', color2: '#FFFFFF', boxColor: '#B8336A',
    ...both(poppinsItalic({ shadow: TAG_SHADOW })), box: TAG_BOX },
  { id: 'peach-tag', name: 'Peach tag', ...TAG, rotate: 0.045, color1: '#7A3E2B', color2: '#7A3E2B', boxColor: '#F6CDB0',
    ...both(poppinsItalic()), box: { ...TAG_BOX, sweep: false } },
  { id: 'white-card', name: 'White card', group: 'elegant', paddingY: 30, lineGap: 4,
    color1: '#2B2B2B', color2: '#E5604E', boxColor: '#FFFFFF',
    line1: { font: POPPINS, weight: 800 }, line2: { font: POPPINS, weight: 800, italic: true },
    box: { shape: 'rounded', radius: 28, shadow: true } },
  { id: 'cream-serif', name: 'Cream serif', group: 'elegant', paddingY: 34, lineGap: 4,
    color1: '#3B2A20', color2: '#B5651D', boxColor: '#FBF7E9',
    line1: { font: DMSERIF }, line2: { font: SERIF, weight: 700, italic: true },
    box: { shape: 'rounded', radius: 24, border: { color: '#E6D9BC', w: 4 }, shadow: true } },
  { id: 'charcoal', name: 'Charcoal', group: 'elegant', paddingY: 34, lineGap: 18,
    color1: '#FFFFFF', color2: '#F2C46D', boxColor: '#1F1F1F',
    line1: { font: MONT, weight: 800 }, line2: { font: MONT, weight: 500, upper: true, tracking: 0.18 },
    box: { shape: 'rounded', radius: 22, shadow: true } },
  { id: 'soft-serif', name: 'Soft serif', group: 'elegant', paddingY: 20, lineGap: 6,
    color1: '#FFFFFF', color2: '#FFFFFF', boxColor: '#000000',
    line1: { font: SERIF, weight: 700, italic: true, shadow: { color: 'rgba(0,0,0,0.55)', blur: 0.1, x: 0, y: 0.03 } },
    line2: { font: POPPINS, weight: 600, upper: true, tracking: 0.2, shadow: { color: 'rgba(0,0,0,0.55)', blur: 0.1, x: 0, y: 0.03 } },
    box: { shape: 'none' } },
  { id: 'clean-caps', name: 'Clean caps', group: 'elegant', paddingY: 20, lineGap: 10,
    color1: '#FFFFFF', color2: '#FFE7B0', boxColor: '#000000',
    line1: { font: MONT, weight: 800, upper: true, tracking: 0.04, shadow: { color: 'rgba(0,0,0,0.5)', blur: 0.09, x: 0, y: 0.03 } },
    line2: { font: MONT, weight: 500, upper: true, tracking: 0.22, shadow: { color: 'rgba(0,0,0,0.5)', blur: 0.09, x: 0, y: 0.03 } },
    box: { shape: 'none' } },
  // Plain two-weight type: heavy line 1, light line 2. No box, outline or shadow.
  { id: 'bold-slim', name: 'Bold & slim', group: 'elegant', paddingY: 20, lineGap: 8,
    color1: '#FFFFFF', color2: '#FFFFFF', boxColor: '#000000',
    line1: { font: MONT, weight: 800, upper: true }, line2: { font: MONT, weight: 300, upper: true, tracking: 0.12 },
    box: { shape: 'none' } },
  { id: 'flat-card', name: 'Flat card', group: 'elegant', paddingY: 20, lineGap: 6,
    color1: '#222222', color2: '#222222', boxColor: '#FFFFFF',
    line1: { font: POPPINS, weight: 800 }, line2: { font: POPPINS, weight: 300 },
    box: { shape: 'rounded', radius: 24 } },
]

export const TITLE_STYLES: TitleStyle[] = [
  MINTS_STYLE,
  ...ELEGANT,
  { id: 'classic', name: 'Classic', color1: '#FFFFFF', color2: '#FFD60A', boxColor: '#000000', ...FREE,
    ...both(anton({ strokes: BLACK_OUTLINE, shadow: SOFT_SHADOW })), box: { shape: 'none' } },
  { id: 'yellow-pop', name: 'Yellow pop', color1: '#FFD60A', color2: '#FFFFFF', boxColor: '#000000', ...FREE,
    ...both(anton({ strokes: [{ color: '#111111', w: 0.08 }], shadow: { color: '#111111', blur: 0, x: 0.03, y: 0.05 } })), box: { shape: 'none' } },
  { id: '3d', name: '3D', color1: '#FFD60A', color2: '#FFFFFF', boxColor: '#000000', ...FREE,
    ...both(anton({ strokes: [{ color: '#111111', w: 0.04 }], extrude: { color: '#7A3E00', depth: 0.08 }, shadow: SOFT_SHADOW })), box: { shape: 'none' } },
  { id: 'red-box', name: 'Red box', color1: '#FFFFFF', color2: '#FFE14D', boxColor: '#E11D2E', ...BOXED,
    ...both(anton({ shadow: { color: 'rgba(0,0,0,0.35)', blur: 0.03, x: 0, y: 0.02 } })), box: { shape: 'sharp', shadow: true } },
  { id: 'black-pill', name: 'Black pill', color1: '#FFFFFF', color2: '#FFD60A', boxColor: '#111111', ...BOXED,
    ...both(anton()), box: { shape: 'pill', shadow: true } },
  { id: 'white-box', name: 'White box', color1: '#E11D2E', color2: '#111111', boxColor: '#FFFFFF', ...BOXED,
    ...both(anton()), box: { shape: 'sharp', shadow: true } },
  { id: 'ribbon', name: 'Ribbon', color1: '#111111', color2: '#E11D2E', boxColor: '#FFD60A', ...BOXED,
    ...both(anton({ skew: 0.12 })), box: { shape: 'ribbon', shadow: true } },
  { id: 'highlighter', name: 'Highlighter', color1: '#111111', color2: '#B91C1C', boxColor: '#FFE14D', ...FREE,
    ...both(anton()), box: { shape: 'highlighter' } },
  { id: 'glow', name: 'Glow', color1: '#FFFFFF', color2: '#FFE3B0', boxColor: '#000000', ...FREE,
    ...both(anton({ glow: { color: '#FF6A00', blur: 0.22 }, strokes: [{ color: '#B33A00', w: 0.025 }] })), box: { shape: 'none' } },
  { id: 'badge', name: 'Badge', color1: '#FFFFFF', color2: '#FFF3C4', boxColor: '#F26B1D', ...BOXED,
    ...both(lilita({ skew: 0.08, strokes: [{ color: '#7C2D12', w: 0.05 }] })), box: { shape: 'pill', gradient: true, border: { color: '#FFFFFF', w: 12 }, shadow: true } },
  { id: 'red-outline', name: 'Red outline', color1: '#FFFFFF', color2: '#FFE14D', boxColor: '#000000', ...FREE,
    ...both(anton({ strokes: [{ color: '#111111', w: 0.13 }, { color: '#E11D2E', w: 0.08 }], shadow: SOFT_SHADOW })), box: { shape: 'none' } },
  { id: 'butter-brush', name: 'Butter brush', color1: '#B91C1C', color2: '#7C2D12', boxColor: '#F4C542', ...BOXED,
    ...both(anton({ strokes: [{ color: '#FFFFFF', w: 0.05 }] })), box: { shape: 'brush', shadow: true } },
  { id: 'red-brush', name: 'Red brush', color1: '#FFFFFF', color2: '#FFD60A', boxColor: '#D62828', ...BOXED,
    ...both(anton({ skew: 0.12, strokes: [{ color: '#5A0B0B', w: 0.04 }] })), box: { shape: 'brush', shadow: true } },
  { id: 'red-pill', name: 'Red pill', color1: '#FFFFFF', color2: '#FFE14D', boxColor: '#DC2626', ...BOXED,
    ...both(lilita({ skew: 0.1 })), box: { shape: 'pill', gradient: true, border: { color: '#FFFFFF', w: 10 }, shadow: true } },
  { id: 'gold-banner', name: 'Gold banner', color1: '#5B1A0E', color2: '#7A2E0E', boxColor: '#E9B949', ...BOXED,
    ...both(serif()), box: { shape: 'banner', gradient: true, shadow: true } },
  { id: 'maroon-gold', name: 'Maroon gold', color1: '#F5C451', color2: '#FFFFFF', boxColor: '#6B1020', ...BOXED,
    ...both(lilita({ gradient: true, strokes: [{ color: '#3A0710', w: 0.04 }] })), box: { shape: 'pill', border: { color: '#E0A526', w: 10 }, shadow: true } },
  { id: 'gold-pill', name: 'Gold pill', color1: '#5B1A0E', color2: '#7A2E0E', boxColor: '#E9B949', ...BOXED,
    ...both(lilita({ strokes: [{ color: '#FFF4D6', w: 0.04 }] })), box: { shape: 'pill', gradient: true, border: { color: '#8B5A00', w: 8 }, shadow: true } },
  { id: 'choco-pill', name: 'Choco pill', color1: '#FBE3C0', color2: '#F5C451', boxColor: '#3B1F12', ...BOXED,
    ...both(lilita()), box: { shape: 'pill', border: { color: '#C48A4A', w: 8 }, shadow: true } },
  { id: 'premium', name: 'Premium', color1: '#F5C451', color2: '#FFFFFF', boxColor: '#5B0F1A', ...BOXED,
    ...both(serif({ gradient: true })), box: { shape: 'banner', border: { color: '#E0A526', w: 6 }, shadow: true } },
  { id: 'bold-white', name: 'Bold white', color1: '#FFFFFF', color2: '#FFFFFF', boxColor: '#000000', ...FREE,
    ...both(anton({ strokes: [{ color: '#111111', w: 0.05 }], shadow: { color: 'rgba(0,0,0,0.7)', blur: 0.12, x: 0, y: 0.05 } })), box: { shape: 'none' } },
  { id: 'gold-3d', name: 'Gold 3D', color1: '#F5C451', color2: '#FFE9A8', boxColor: '#000000', ...FREE,
    ...both(anton({ gradient: true, strokes: [{ color: '#3B2200', w: 0.03 }], extrude: { color: '#6B3F00', depth: 0.07 }, shadow: SOFT_SHADOW })), box: { shape: 'none' } },
]

export const DEFAULT_STYLE_ID = 'sunset-ribbon'

export function getTitleStyle(id: string): TitleStyle {
  return TITLE_STYLES.find(s => s.id === id) ?? MINTS_STYLE
}

// ── saved user styles (localStorage) ──────────────────────────────────────────
export interface SavedStyle {
  id: string; name: string; styleId: string
  color1: string; color2: string; boxColor: string
  size1: number; size2: number; bannerWidth: number; paddingY: number; lineGap: number
  rotate?: number; autoFit?: boolean
  effect?: TextEffect; caseMode?: CaseMode; tracking?: number
}

// ── user text effects (override the style's outline / shadow / glow / 3D) ─────
export type EffectKind = 'style' | 'none' | 'outline' | 'shadow' | 'hard' | 'pop' | 'glow' | 'neon' | '3d'
export interface TextEffect { kind: EffectKind; color: string; strength: number } // strength 0–100
export type CaseMode = 'style' | 'upper' | 'title' | 'asis'

export const EFFECTS: { kind: EffectKind; name: string; color: string }[] = [
  { kind: 'style', name: 'Style default', color: '#111111' },
  { kind: 'none', name: 'None', color: '#111111' },
  { kind: 'outline', name: 'Outline', color: '#111111' },
  { kind: 'shadow', name: 'Shadow', color: '#000000' },
  { kind: 'hard', name: 'Hard shadow', color: '#111111' },
  { kind: 'pop', name: 'Pop', color: '#111111' },
  { kind: 'glow', name: 'Glow', color: '#FF7A00' },
  { kind: 'neon', name: 'Neon', color: '#00E5FF' },
  { kind: '3d', name: '3D', color: '#6B3F00' },
]

function withAlpha(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return hex
  const n = parseInt(m[1], 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

function applyUserFx(fx: TextFx, p: TitleParams): TextFx {
  let out: TextFx = { ...fx }
  if (p.caseMode === 'upper') out.upper = true
  else if (p.caseMode === 'asis' || p.caseMode === 'title') out.upper = false
  if (p.tracking) out.tracking = (fx.tracking ?? 0) + p.tracking
  const e = p.effect
  if (!e || e.kind === 'style') return out
  const k = e.strength / 100
  out = { ...out, strokes: undefined, shadow: undefined, glow: undefined, extrude: undefined }
  switch (e.kind) {
    case 'outline': out.strokes = [{ color: e.color, w: 0.015 + 0.07 * k }]; break
    case 'shadow': out.shadow = { color: withAlpha(e.color, 0.7), blur: 0.03 + 0.17 * k, x: 0, y: 0.01 + 0.05 * k }; break
    case 'hard': out.shadow = { color: e.color, blur: 0, x: 0.015 + 0.05 * k, y: 0.015 + 0.05 * k }; break
    case 'pop':
      out.strokes = [{ color: e.color, w: 0.02 + 0.05 * k }]
      out.shadow = { color: e.color, blur: 0, x: 0.02 + 0.04 * k, y: 0.02 + 0.04 * k }
      break
    case 'glow': out.glow = { color: e.color, blur: 0.08 + 0.3 * k }; break
    case 'neon':
      out.glow = { color: e.color, blur: 0.1 + 0.3 * k }
      out.strokes = [{ color: e.color, w: 0.01 + 0.02 * k }]
      break
    case '3d': out.extrude = { color: e.color, depth: 0.02 + 0.1 * k }; break
  }
  return out
}

function titleCase(t: string): string {
  return t.toLowerCase().replace(/(^|\s)(\S)/g, (_, a: string, b: string) => a + b.toUpperCase())
}
const SAVED_KEY = 'mints.thumbnail.savedStyles'

export function loadSavedStyles(): SavedStyle[] {
  try { return JSON.parse(localStorage.getItem(SAVED_KEY) || '[]') as SavedStyle[] } catch { return [] }
}
export function storeSavedStyles(list: SavedStyle[]): void {
  localStorage.setItem(SAVED_KEY, JSON.stringify(list))
}

// ── colour helpers ────────────────────────────────────────────────────────────
function shade(hex: string, amt: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return hex
  const n = parseInt(m[1], 16)
  const ch = (v: number) => Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))
  const r = ch((n >> 16) & 255), g = ch((n >> 8) & 255), b = ch(n & 255)
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`
}
function hueShift(hex: string, deg: number, light: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return hex
  const n = parseInt(m[1], 16)
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  let h = 0, sat = 0
  const l = (max + min) / 2
  if (max !== min) {
    const d = max - min
    sat = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    h *= 60
  }
  return `hsl(${(h + deg + 360) % 360}, ${Math.round(sat * 100)}%, ${Math.round(Math.min(0.95, l + light) * 100)}%)`
}
function vGradient(ctx: CanvasRenderingContext2D, color: string, top: number, bottom: number): CanvasGradient {
  const g = ctx.createLinearGradient(0, top, 0, bottom)
  g.addColorStop(0, shade(color, 0.45))
  g.addColorStop(0.5, color)
  g.addColorStop(1, shade(color, -0.35))
  return g
}

// ── geometry helpers ──────────────────────────────────────────────────────────
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  r = Math.min(r, h / 2, w / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function brushPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number): void {
  const r = rng(seed)
  const j = Math.max(6, h * 0.07)
  const step = 36
  ctx.beginPath()
  ctx.moveTo(x, y + (r() - 0.5) * j)
  for (let px = x; px <= x + w; px += step) ctx.lineTo(px, y + (r() - 0.5) * j * 2)
  for (let py = y; py <= y + h; py += step / 2) ctx.lineTo(x + w + (r() - 0.3) * j * 2.5, py)
  for (let px = x + w; px >= x; px -= step) ctx.lineTo(px, y + h + (r() - 0.5) * j * 2)
  for (let py = y + h; py >= y; py -= step / 2) ctx.lineTo(x - (r() - 0.3) * j * 2.5, py)
  ctx.closePath()
}

const SLANT = 0.32 // horizontal lean of the 'slant' ribbon's side edges (per px of height)

function shapeInset(shape: BoxShape, h: number): number {
  if (shape === 'banner') return h * 0.35
  if (shape === 'ribbon') return h * 0.25
  if (shape === 'pill') return h * 0.2
  if (shape === 'slant') return h * SLANT * 0.5
  return 0
}

function boxPath(ctx: CanvasRenderingContext2D, shape: BoxShape, x: number, y: number, w: number, h: number, radius = 36): void {
  switch (shape) {
    case 'rounded': return roundRectPath(ctx, x, y, w, h, radius)
    case 'sharp': return roundRectPath(ctx, x, y, w, h, 8)
    case 'pill': return roundRectPath(ctx, x, y, w, h, h / 2)
    case 'ribbon': {
      const s = h * 0.25
      ctx.beginPath()
      ctx.moveTo(x + s, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w - s, y + h); ctx.lineTo(x, y + h)
      ctx.closePath(); return
    }
    case 'banner': {
      const t = h * 0.35
      ctx.beginPath()
      ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w - t, y + h / 2)
      ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x + t, y + h / 2)
      ctx.closePath(); return
    }
    case 'brush': return brushPath(ctx, x, y, w, h, Math.round(w * 7 + h))
    case 'slant': {
      // Parallelogram with rounded corners: side edges lean right, ends look elongated.
      const k = h * SLANT
      const r = Math.min(radius, h / 2)
      const pts: [number, number][] = [[x + k / 2, y], [x + w + k / 2, y], [x + w - k / 2, y + h], [x - k / 2, y + h]]
      ctx.beginPath()
      ctx.moveTo((pts[0][0] + pts[1][0]) / 2, y)
      for (let i = 1; i <= 4; i++) {
        const [px, py] = pts[i % 4]
        const [nx, ny] = pts[(i + 1) % 4]
        ctx.arcTo(px, py, nx, ny, r)
      }
      ctx.closePath(); return
    }
    default: return
  }
}

function boxFill(ctx: CanvasRenderingContext2D, box: BoxFx, color: string, x: number, y: number, w: number, h: number): string | CanvasGradient {
  if (box.sweep) {
    const g = ctx.createLinearGradient(x, y, x + w, y)
    g.addColorStop(0, color)
    g.addColorStop(1, hueShift(color, 18, 0.05))
    return g
  }
  return box.gradient ? vGradient(ctx, color, y, y + h) : color
}

// ── text ─────────────────────────────────────────────────────────────────────
function fontOf(fx: TextFx, size: number): string {
  return `${fx.italic ? 'italic ' : ''}${fx.weight ?? 400} ${size}px ${fx.font}`
}

// Applies font + letter spacing (letterSpacing is Chromium-only; ignored elsewhere).
function setFont(ctx: CanvasRenderingContext2D, fx: TextFx, size: number): void {
  ctx.font = fontOf(fx, size)
  ;(ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${(fx.tracking ?? 0) * size}px`
}

function fitSize(ctx: CanvasRenderingContext2D, text: string, fx: TextFx, maxWidth: number, start: number): number {
  let size = start
  setFont(ctx, fx, size)
  while (size > 28 && ctx.measureText(text).width > maxWidth) {
    size -= 4
    setFont(ctx, fx, size)
  }
  return size
}

interface LineMetrics { text: string; size: number; asc: number; desc: number; width: number; pad: number; extra: number }

function measureLine(ctx: CanvasRenderingContext2D, text: string, fx: TextFx, size: number): LineMetrics {
  setFont(ctx, fx, size)
  const m = ctx.measureText(text)
  const asc = fx.legacyMetrics ? size * 0.78 : m.actualBoundingBoxAscent
  const desc = fx.legacyMetrics ? size * 0.22 : m.actualBoundingBoxDescent
  const stroke = Math.max(0, ...(fx.strokes ?? []).map(s => s.w)) * size
  const extra = (fx.extrude?.depth ?? 0) * size
  return { text, size, asc, desc, width: m.width, pad: fx.legacyMetrics ? 0 : stroke, extra }
}

function applyShadow(ctx: CanvasRenderingContext2D, fx: TextFx, size: number): void {
  if (!fx.shadow) return
  ctx.shadowColor = fx.shadow.color
  ctx.shadowBlur = fx.shadow.blur * size
  ctx.shadowOffsetX = fx.shadow.x * size
  ctx.shadowOffsetY = fx.shadow.y * size
}

function drawLine(ctx: CanvasRenderingContext2D, L: LineMetrics, fx: TextFx, color: string, cx: number, baseline: number): void {
  const { text, size } = L
  ctx.save()
  ctx.translate(cx, baseline)
  if (fx.skew) ctx.transform(1, 0, -fx.skew, 1, 0, 0)
  setFont(ctx, fx, size)
  // letter spacing adds trailing space after the last glyph; shift to keep it centred
  if (fx.tracking) ctx.translate((fx.tracking * size) / 2, 0)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'
  ctx.miterLimit = 2

  const strokes = [...(fx.strokes ?? [])].sort((a, b) => b.w - a.w)
  let shadowPending = !!fx.shadow

  if (fx.glow) {
    ctx.save()
    ctx.shadowColor = fx.glow.color
    ctx.shadowBlur = fx.glow.blur * size
    ctx.fillStyle = fx.glow.color
    for (let i = 0; i < 3; i++) ctx.fillText(text, 0, 0)
    ctx.restore()
  }

  if (fx.extrude) {
    const depth = Math.max(1, Math.round(fx.extrude.depth * size))
    const sw = strokes[0] ? strokes[0].w * size * 2 : 0
    ctx.save()
    ctx.fillStyle = fx.extrude.color
    ctx.strokeStyle = fx.extrude.color
    ctx.lineWidth = sw
    for (let i = depth; i >= 1; i--) {
      if (i === depth && shadowPending) { applyShadow(ctx, fx, size); shadowPending = false }
      if (sw) ctx.strokeText(text, i * 0.35, i)
      ctx.fillText(text, i * 0.35, i)
      if (i === depth) { ctx.shadowColor = 'transparent' }
    }
    ctx.restore()
  }

  for (const s of strokes) {
    ctx.save()
    if (shadowPending) { applyShadow(ctx, fx, size); shadowPending = false }
    ctx.strokeStyle = s.color
    ctx.lineWidth = s.w * size * 2
    ctx.strokeText(text, 0, 0)
    ctx.restore()
  }

  ctx.save()
  if (shadowPending) applyShadow(ctx, fx, size)
  ctx.fillStyle = fx.gradient ? vGradient(ctx, color, -L.asc, L.desc) : color
  ctx.fillText(text, 0, 0)
  ctx.restore()

  ctx.restore()
}

// ── title block ──────────────────────────────────────────────────────────────
export interface TitleParams {
  line1: string; line2: string
  color1: string; color2: string; boxColor: string
  size1: number; size2: number
  bannerWidth: number; paddingY: number; lineGap: number
  style: TitleStyle
  fitBoxToText?: boolean // size the box to the text (used for style previews)
  autoFit?: boolean      // hug the text with `paddingY` on all four sides
  rotate?: number        // radians; overrides the style's tilt when set
  effect?: TextEffect    // overrides the style's text effects unless kind = 'style'
  caseMode?: CaseMode    // overrides the style's capitalisation unless 'style'
  tracking?: number      // extra letter spacing (fraction of font size)
}

interface TitleLayout { l1?: LineMetrics; l2?: LineMetrics; fx1: TextFx; fx2: TextFx; bw: number; bh: number; gap: number; padY: number }

function layoutTitle(ctx: CanvasRenderingContext2D, p: TitleParams, canvasW: number): TitleLayout | null {
  const { style } = p
  const fx1 = applyUserFx(style.line1, p)
  const fx2 = applyUserFx(style.line2, p)
  const caseOf = (t: string, fx: TextFx) => (fx.upper ? t.toUpperCase() : p.caseMode === 'title' ? titleCase(t) : t)
  const text1 = caseOf((p.line1 || '').trim(), fx1)
  const text2 = caseOf((p.line2 || '').trim(), fx2)
  if (!text1 && !text2) return null

  const inset = shapeInset(style.box.shape, (text1 ? p.size1 : 0) + (text2 ? p.size2 : 0))
  const maxTextW = (p.fitBoxToText || p.autoFit ? canvasW - 160 : p.bannerWidth - 80) - inset * 2

  const l1 = text1 ? measureLine(ctx, text1, fx1, fitSize(ctx, text1, fx1, maxTextW, p.size1)) : undefined
  const l2 = text2 ? measureLine(ctx, text2, fx2, fitSize(ctx, text2, fx2, maxTextW, p.size2)) : undefined
  const gap = l1 && l2 ? p.lineGap : 0
  const padY = p.paddingY

  const h1 = l1 ? l1.asc + l1.desc + l1.pad * 2 + l1.extra : 0
  const h2 = l2 ? l2.asc + l2.desc + l2.pad * 2 + l2.extra : 0
  const bh = padY * 2 + h1 + h2 + gap

  let bw = p.bannerWidth
  if (p.fitBoxToText || p.autoFit) {
    const widthOf = (l?: LineMetrics) => (l ? l.width + l.pad * 2 + l.extra * 0.35 : 0)
    const maxW = Math.max(widthOf(l1), widthOf(l2))
    const padX = p.autoFit ? padY : Math.max(48, Math.max(l1?.size ?? 0, l2?.size ?? 0) * 0.28)
    bw = Math.min(canvasW - 16, maxW + padX * 2 + shapeInset(style.box.shape, bh) * 2)
  }
  return { l1, l2, fx1, fx2, bw, bh, gap, padY }
}

export function measureTitleHeight(ctx: CanvasRenderingContext2D, p: TitleParams, canvasW: number): number {
  return layoutTitle(ctx, p, canvasW)?.bh ?? 0
}

// Draws the title block centred horizontally with its top at `top`. Returns its height.
export function drawTitle(ctx: CanvasRenderingContext2D, p: TitleParams, canvasW: number, top: number): number {
  const L = layoutTitle(ctx, p, canvasW)
  if (!L) return 0
  const { style } = p
  const box = style.box
  const bx = (canvasW - L.bw) / 2
  const cx = canvasW / 2

  const rotate = p.rotate ?? style.rotate ?? 0
  ctx.save()
  if (rotate) {
    ctx.translate(cx, top + L.bh / 2)
    ctx.rotate(rotate)
    ctx.translate(-cx, -(top + L.bh / 2))
  }

  if (box.shape !== 'none' && box.shape !== 'highlighter') {
    // The border is drawn outside the box (double-width stroke under the fill),
    // so the padding inside stays exactly `paddingY`.
    ctx.save()
    if (box.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.25)'
      ctx.shadowBlur = 30
      ctx.shadowOffsetY = 10
    }
    boxPath(ctx, box.shape, bx, top, L.bw, L.bh, box.radius)
    if (box.border) {
      ctx.lineWidth = box.border.w * 2
      ctx.strokeStyle = box.border.color
      ctx.lineJoin = 'round'
      ctx.stroke()
      ctx.shadowColor = 'transparent'
    }
    ctx.fillStyle = boxFill(ctx, box, p.boxColor, bx, top, L.bw, L.bh)
    ctx.fill()
    ctx.restore()
  }

  const lines: { m: LineMetrics; fx: TextFx; color: string; baseline: number }[] = []
  let y = top + L.padY
  if (L.l1) {
    lines.push({ m: L.l1, fx: L.fx1, color: p.color1, baseline: y + L.l1.pad + L.l1.asc })
    y += L.l1.asc + L.l1.desc + L.l1.pad * 2 + L.l1.extra + L.gap
  }
  if (L.l2) {
    lines.push({ m: L.l2, fx: L.fx2, color: p.color2, baseline: y + L.l2.pad + L.l2.asc })
  }

  if (box.shape === 'highlighter') {
    for (const { m, baseline } of lines) {
      const pad = m.size * 0.14
      const w = m.width + pad * 2
      const h = m.asc + m.desc + pad * 0.9
      ctx.save()
      ctx.translate(cx, baseline - m.asc / 2)
      ctx.rotate(-0.025)
      brushPath(ctx, -w / 2, -h / 2 - pad * 0.1, w, h, Math.round(w + h))
      ctx.fillStyle = p.boxColor
      ctx.fill()
      ctx.restore()
    }
  }

  for (const { m, fx, color, baseline } of lines) drawLine(ctx, m, fx, color, cx, baseline)
  ctx.restore()
  return L.bh
}

// Small tile image showing "STYLE" in the given style (for the picker grid).
export function renderStylePreview(style: TitleStyle, colors?: { color1?: string; boxColor?: string }): string {
  const W = 1080, H = 600, scale = 0.25
  const canvas = document.createElement('canvas')
  canvas.width = W * scale
  canvas.height = H * scale
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#E4DCCD'); bg.addColorStop(1, '#CFC4B0')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  const p: TitleParams = {
    line1: 'Style', line2: '',
    color1: colors?.color1 ?? style.color1, color2: style.color2, boxColor: colors?.boxColor ?? style.boxColor,
    size1: 230, size2: 200, bannerWidth: W - 96,
    paddingY: style.paddingY ?? 20, lineGap: 0, style, fitBoxToText: true,
  }
  const h = measureTitleHeight(ctx, p, W)
  drawTitle(ctx, p, W, (H - h) / 2)
  return canvas.toDataURL('image/png')
}
