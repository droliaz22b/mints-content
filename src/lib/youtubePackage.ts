import { aiChat, AI_MODELS } from './ai'
import type { ChecklistItem, Translations, YoutubeVideo } from './youtube'

// ─── "Generate YouTube package" ───────────────────────────────────────────────
// Same server-side AI proxy as the Facebook caption (lib/ai.ts → /api/ai/chat).
// Output is a DRAFT that fills the entry form; nothing is saved or published
// until the user clicks Save, and nothing is ever posted to YouTube.

export const YT_PACKAGE_PROMPT = `You are the YouTube packaging writer for Mints Recipes, an Indian home-cooking channel.
Audience: Indian homemakers, moms and families. Main video language: Hindi.
You receive either a RECIPE (ingredients + method) or a TRANSCRIPT of an existing video.
Return ONE JSON object, no markdown fences, with exactly these keys:

{
  "titles": [string, string, string],
  "thumbnail_text": string,
  "description": string,
  "tags": string,
  "pinned_comment": string,
  "fb_caption": string,
  "translations": {
    "gu": {"title": string, "description": string},
    "mr": {"title": string, "description": string},
    "ta": {"title": string, "description": string},
    "te": {"title": string, "description": string}
  },
  "script": string,
  "dubbing_checklist": [string, ...]
}

TITLES (3 options, best first)
- Format: "<Devanagari Hindi promise> | <English search keyword>". Example shape: "बिना ओवन 10 मिनट में सॉफ्ट केक | Eggless Cake Recipe".
- The Hindi promise comes first, then " | " and the English keyword.
- NEVER end with "| MintsRecipes" or any channel name.
- At most 3 focal points per title. Numbers as digits (10, not दस). Must read smoothly in one go.
- Under 90 characters.

THUMBNAIL TEXT
- Devanagari, 3 words maximum.
- Must NOT repeat any word used in titles[0]. It should add curiosity, not restate the title.

DESCRIPTION (English)
- 2–3 line hook paragraph.
- "Ingredients:" section with the FULL ingredient list and quantities exactly as given in the input (do not invent or drop items).
- "Chapters:" section with placeholders: 0:00 Intro, then 0:__ for each main step (leave the seconds as __).
- End with 3–5 hashtags on the last line.

TAGS: one comma-separated string, 15–25 tags, mix of English and Hindi (Devanagari and Roman Hindi), most specific first.

PINNED COMMENT: in Hindi (Devanagari), ask viewers ONE simple question related to the recipe to start comments.

FB CAPTION: English, warm and conversational, under 80 words plus up to 5 hashtags at the end.

TRANSLATIONS: for Gujarati (gu), Marathi (mr), Tamil (ta), Telugu (te) — each a native-script title (same promise | English keyword format) and a SHORT 2–3 sentence description. No ingredient list in translations.

SCRIPT (markdown, voiceover lines in Hindi Devanagari):
1. "## 30-sec intro" — a markdown table with columns: Time | Visual | Voiceover | On-screen text
   rows exactly: 0–3s (money shot of the finished dish, no talking or a 2-3 word hook),
   3–10s (the promise line — what the viewer gets),
   10–20s (quick process preview + a family line, e.g. who at home loves it),
   20–30s (start cooking: the FIRST ingredient with its exact quantity).
2. "## Steps" — numbered steps with voiceover lines. Place the subscribe line inside a waiting step
   (e.g. while something rests, boils or bakes) and only after the 1:00 mark.
   Ask exactly ONE comment question somewhere in the steps.
3. "## Callouts" — on-screen text callouts (quantities, temperatures, tips) as a bullet list.
4. "## Ending line" — one warm closing line.

DUBBING CHECKLIST: short items, always include: "Hindi voiceover recorded", "Gujarati dub", "Marathi dub",
"Tamil dub", "Telugu dub", plus any video-specific items (e.g. on-screen text to re-translate).

CLAIM RULES (strict):
- Only make claims supported by the input recipe/transcript.
- NO health claims (healthy, weight loss, diabetic-friendly, immunity, etc.).
- NO shelf-life / storage-duration claims unless the input states them.
- NO "bina maida / bina tel / bina cheeni" (without maida/oil/sugar) or "eggless"/"no oven" unless the input proves it.
- NO mention of subscribing, an app, a course or any product before 1:00 in the script.
- If information is missing (e.g. quantities), leave a clear [TODO] instead of inventing it.`

export interface PackageInput {
  videoName: string
  recipeText?: string     // linked recipe's recipe_copy (ingredients + method)
  transcript?: string     // pasted transcript/captions (re-uploads)
}

export interface PackageResult {
  fields: Partial<YoutubeVideo>
  warnings: string[]
}

interface RawPackage {
  titles?: string[]
  thumbnail_text?: string
  description?: string
  tags?: string | string[]
  pinned_comment?: string
  fb_caption?: string
  translations?: Translations
  script?: string
  dubbing_checklist?: string[]
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '\n…[truncated]' : s)

export function cleanTitle(t: string): string {
  return t.replace(/\s*[|\-–—]\s*mints\s*recipes?\s*$/i, '').replace(/\s+/g, ' ').trim()
}

// Words of 2+ letters, in any script.
const words = (s: string) => (s.match(/[\p{L}\p{M}\p{N}]{2,}/gu) || []).map(w => w.toLowerCase())

export async function generateYoutubePackage(input: PackageInput): Promise<PackageResult> {
  const parts = [`VIDEO NAME: ${input.videoName}`]
  if (input.recipeText?.trim()) parts.push(`RECIPE (ingredients + method):\n${clip(input.recipeText.trim(), 15000)}`)
  if (input.transcript?.trim()) parts.push(`TRANSCRIPT / CAPTIONS OF THE EXISTING VIDEO:\n${clip(input.transcript.trim(), 30000)}`)
  if (parts.length === 1) throw new Error('Link a recipe or paste a transcript first — the AI needs the real recipe to avoid made-up claims.')

  const data = await aiChat({
    model: AI_MODELS.smart,
    temperature: 0.7,
    max_tokens: 8000,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: YT_PACKAGE_PROMPT },
      { role: 'user', content: parts.join('\n\n') },
    ],
  })

  let raw: RawPackage
  try { raw = JSON.parse(data.choices[0].message.content) }
  catch { throw new Error('The AI returned an unreadable answer. Please try again.') }

  const warnings: string[] = []
  const titles = (raw.titles || []).map(cleanTitle).filter(Boolean)
  if (titles.length < 3) warnings.push(`Only ${titles.length} title(s) returned.`)
  titles.forEach((t, i) => {
    if (!t.includes('|')) warnings.push(`Title ${i + 1} is missing the "| English keyword" part.`)
    if (!/[ऀ-ॿ]/.test(t.split('|')[0])) warnings.push(`Title ${i + 1} does not start with Devanagari.`)
  })

  const thumb = (raw.thumbnail_text || '').trim()
  const thumbWords = words(thumb)
  if (thumbWords.length > 3) warnings.push(`Thumbnail text has ${thumbWords.length} words (max 3).`)
  if (titles[0]) {
    const tw = new Set(words(titles[0]))
    const repeated = thumbWords.filter(w => tw.has(w))
    if (repeated.length) warnings.push(`Thumbnail text repeats title words: ${repeated.join(', ')}`)
  }

  const fields: Partial<YoutubeVideo> = {
    youtube_title: titles[0] || '',
    backup_title_1: titles[1] || '',
    backup_title_2: titles[2] || '',
    thumbnail_text: thumb,
    description: (raw.description || '').trim(),
    tags: Array.isArray(raw.tags) ? raw.tags.join(', ') : (raw.tags || '').trim(),
    pinned_comment: (raw.pinned_comment || '').trim(),
    fb_caption: (raw.fb_caption || '').trim(),
    script: (raw.script || '').trim(),
  }
  if (raw.translations && typeof raw.translations === 'object') fields.translations = raw.translations
  if (Array.isArray(raw.dubbing_checklist) && raw.dubbing_checklist.length) {
    fields.dubbing_checklist = raw.dubbing_checklist
      .filter(x => typeof x === 'string' && x.trim())
      .map((label): ChecklistItem => ({ label: label.trim(), done: false }))
  }
  return { fields, warnings }
}
