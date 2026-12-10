import type { ReactNode } from 'react'

// Read-only, friendly rendering of a video script written in light markdown:
// "### Heading", "| a | b |" tables, "- bullets", "1. numbered" and plain lines.

type Block =
  | { t: 'h'; text: string }
  | { t: 'table'; head: string[]; rows: string[][] }
  | { t: 'ul'; items: string[] }
  | { t: 'ol'; items: string[] }
  | { t: 'p'; text: string }
  | { t: 'timeline'; label: string; rows: { time: string; lines: string[] }[] }

// "0–3s", "3-10 s", "20–30 sec" at the start of a piece.
const TIME = /^(\d+\s*[–-]\s*\d+\s*s(?:ec)?\b)[\s:.,–-]*(.*)$/i

// One-line timeline: "INTRO: 0–3s spoon… | text: … | 3–10s 'line' | 10–20s …" → rows.
function timeline(line: string): Block | null {
  const m = line.match(/^(?:\*\*)?([A-Za-z][A-Za-z ]{1,30}?)(?:\*\*)?\s*:\s*(.*)$/)
  const label = m ? m[1] : ''
  const body = m ? m[2] : line
  const pieces = body.split('|').flatMap(p => p.split(/(?=\b\d+\s*[–-]\s*\d+\s*s(?:ec)?\b)/i)).map(p => p.trim()).filter(Boolean)
  const rows: { time: string; lines: string[] }[] = []
  for (const p of pieces) {
    const t = p.match(TIME)
    if (t) rows.push({ time: t[1].replace(/\s+/g, ''), lines: t[2] ? [t[2]] : [] })
    else if (rows.length) rows[rows.length - 1].lines.push(p)
    else return null // text before the first time → not a timeline
  }
  return rows.length >= 2 ? { t: 'timeline', label, rows } : null
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())
const isSep = (line: string) => /^\|?\s*:?-{2,}/.test(line.trim()) && /^[|\s:-]+$/.test(line.trim())

function parse(src: string): Block[] {
  const lines = src.replace(/\r/g, '').split('\n')
  const out: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i].trim()
    if (!line) { i++; continue }
    const h = line.match(/^#{1,6}\s+(.*)$/)
    if (h) { out.push({ t: 'h', text: h[1] }); i++; continue }
    if (line.startsWith('|')) {
      const raw: string[] = []
      // A row may wrap onto the next line (as in the pasted scripts): join until it ends with '|'.
      while (i < lines.length && lines[i].trim()) {
        let row = lines[i].trim()
        while (!row.endsWith('|') && i + 1 < lines.length && lines[i + 1].trim()) { i++; row += ' ' + lines[i].trim() }
        raw.push(row); i++
        if (i < lines.length && !lines[i].trim().startsWith('|')) break
      }
      const rows = raw.filter(r => !isSep(r)).map(cells)
      const hasHead = raw.length > 1 && isSep(raw[1])
      out.push({ t: 'table', head: hasHead ? rows[0] : [], rows: hasHead ? rows.slice(1) : rows })
      continue
    }
    if (/^[-*•]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) items.push(lines[i++].trim().replace(/^[-*•]\s+/, ''))
      out.push({ t: 'ul', items }); continue
    }
    if (/^\d+[.)]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) items.push(lines[i++].trim().replace(/^\d+[.)]\s+/, ''))
      out.push({ t: 'ol', items }); continue
    }
    out.push(timeline(line) ?? { t: 'p', text: line }); i++
  }
  return out
}

// Inline: **bold**, 'spoken lines' / "quotes", and LABELS: like "OPEN LOOP:".
function Inline({ text }: { text: string }) {
  const parts: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*)|('[^']{3,}'|"[^"]{3,}"|‘[^’]{3,}’|“[^”]{3,}”)|(\b[A-Z][A-Z ]{2,}:)/g
  let last = 0, m: RegExpExecArray | null, k = 0
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    if (m[1]) parts.push(<strong key={k++} className="font-semibold text-gray-900">{m[1].slice(2, -2)}</strong>)
    else if (m[2]) parts.push(<span key={k++} className="italic text-indigo-700">“{m[2].slice(1, -1)}”</span>)
    else parts.push(<span key={k++} className="inline-block mr-1 px-1.5 py-px rounded text-[10px] font-semibold tracking-wide bg-amber-100 text-amber-800">{m[3].slice(0, -1)}</span>)
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return <>{parts}</>
}

const empty = (c: string) => !c || c === '—' || c === '-' || c === '–'

// Pick a colour per section by its name, so the same sections look the same in every script.
function accent(title: string) {
  const s = title.toLowerCase()
  if (s.includes('intro') && !s.includes('check')) return 'border-indigo-500 text-indigo-700'
  if (s.includes('payoff')) return 'border-emerald-500 text-emerald-700'
  if (s.includes('slow')) return 'border-orange-500 text-orange-700'
  if (s.includes('check')) return 'border-sky-500 text-sky-700'
  if (s.includes('callout')) return 'border-rose-500 text-rose-700'
  return 'border-gray-400 text-gray-700'
}

function Heading({ text }: { text: string }) {
  // "Intro (0–30 sec) — show the result…" → title "Intro", tag "0–30 sec", subtitle "show the result…"
  const m = text.match(/^(.+?)\s*(?:\(([^)]*)\))?(?:\s+[—–-]\s+(.*))?$/)
  const title = (m?.[1] ?? text).trim()
  const tag = m?.[2]
  const sub = m?.[3]
  return (
    <div className={`mt-5 first:mt-0 mb-2 pl-2.5 border-l-[3px] ${accent(text)}`}>
      <div className="flex items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wider">{title}</h4>
        {tag && <span className="px-1.5 py-px rounded-full text-[10px] font-medium bg-gray-100 text-gray-600">{tag}</span>}
      </div>
      {sub && <p className="text-xs text-gray-500 mt-0.5">{sub}</p>}
    </div>
  )
}

function ShotTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="rounded-lg border border-gray-200 overflow-hidden">
      <table className="w-full text-[13px] leading-snug">
        {head.length > 0 && (
          <thead className="bg-gray-50 text-[10px] uppercase tracking-wider text-gray-500">
            <tr>{head.map((c, i) => <th key={i} className="text-left font-semibold px-2.5 py-1.5">{c}</th>)}</tr>
          </thead>
        )}
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className="border-t border-gray-100 align-top">
              {r.map((c, ci) => (
                <td key={ci} className={`px-2.5 py-2 ${ci === 0 ? 'whitespace-nowrap' : ''}`}>
                  {empty(c) ? <span className="text-gray-300">—</span>
                    : ci === 0 ? <span className="inline-block px-1.5 py-0.5 rounded bg-gray-900 text-white text-[11px] font-medium tabular-nums">{c}</span>
                    : <Inline text={c} />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function TimelineTable({ rows }: { rows: { time: string; lines: string[] }[] }) {
  return (
    <div className="rounded-lg border border-gray-200 overflow-hidden">
      <table className="w-full text-[13px] leading-snug">
        <thead className="bg-gray-50 text-[10px] uppercase tracking-wider text-gray-500">
          <tr>
            <th className="text-left font-semibold px-2.5 py-1.5 w-20">Time</th>
            <th className="text-left font-semibold px-2.5 py-1.5">What to do</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className="border-t border-gray-100 align-top">
              <td className="px-2.5 py-2 whitespace-nowrap">
                <span className="inline-block px-1.5 py-0.5 rounded bg-gray-900 text-white text-[11px] font-medium tabular-nums">{r.time}</span>
              </td>
              <td className="px-2.5 py-2 space-y-1">
                {r.lines.map((l, li) => {
                  // "text: आंवला ठेचा" → small label + value on its own line
                  const lab = l.match(/^([A-Za-z][A-Za-z -]{1,20}):\s*(.*)$/)
                  return lab
                    ? <div key={li}><span className="mr-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-400">{lab[1]}</span><Inline text={lab[2]} /></div>
                    : <div key={li}><Inline text={l} /></div>
                })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function ScriptView({ text }: { text: string }) {
  const blocks = parse(text)
  if (!blocks.length) return <p className="text-sm text-gray-400">No script yet.</p>
  let inCheck = false
  return (
    <div className="text-sm text-gray-700 leading-relaxed space-y-2">
      {blocks.map((b, i) => {
        if (b.t === 'h') { inCheck = b.text.toLowerCase().includes('check'); return <Heading key={i} text={b.text} /> }
        if (b.t === 'table') return <ShotTable key={i} head={b.head} rows={b.rows} />
        if (b.t === 'timeline') return (
          <div key={i}>
            {b.label && <Heading text={b.label} />}
            <TimelineTable rows={b.rows} />
          </div>
        )
        if (b.t === 'ul') return (
          <ul key={i} className="space-y-1">
            {b.items.map((it, j) => (
              <li key={j} className="flex gap-2"><span className="mt-2 w-1.5 h-1.5 shrink-0 rounded-full bg-gray-300" /><span><Inline text={it} /></span></li>
            ))}
          </ul>
        )
        if (b.t === 'ol') return (
          <ol key={i} className="space-y-1">
            {b.items.map((it, j) => (
              <li key={j} className="flex gap-2 items-start">
                {inCheck
                  ? <span className="mt-[3px] w-3.5 h-3.5 shrink-0 rounded border border-gray-300" />
                  : <span className="mt-px w-5 h-5 shrink-0 rounded-full bg-gray-100 text-[10px] font-semibold text-gray-600 flex items-center justify-center">{j + 1}</span>}
                <span><Inline text={it} /></span>
              </li>
            ))}
          </ol>
        )
        return <p key={i}><Inline text={b.text} /></p>
      })}
    </div>
  )
}
