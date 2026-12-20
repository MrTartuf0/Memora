import type { CardImage, DeckSource, SourceRef } from './types'
import { cleanImage } from './images.ts'
import { cleanRef, cleanSources } from './sources.ts'
import { cleanQuiz } from './exercises.ts'

/**
 * Riconosce e converte testo incollato o file importati in carte.
 *
 * Formati supportati:
 * - JSON: un mazzo { title, cards: [{ front, back }] } oppure un array di carte
 *   (accetta anche question/answer, domanda/risposta)
 * - Testo separato da tabulazioni: domanda<TAB>risposta[<TAB>tag] (export di Anki, Quizlet, fogli di calcolo)
 * - Righe "D: ... / R: ..." (anche "Q: ... / A: ...")
 * - Markdown con titoli: "## Domanda" seguito dalla risposta
 * - Domande in grassetto, anche numerate: "1. **Domanda?**" seguito dalla risposta (rientrata o no)
 * - Una carta per riga: "domanda :: risposta"
 */

export interface ParsedCard {
  front: string
  back: string
  tags?: string[]
  source?: string
  note?: string
  /** può contenere un data: URL (export dell'app): l'import lo salva sul dispositivo */
  image?: CardImage
  /** dove rileggere l'argomento: una fonte del mazzo e la pagina */
  ref?: SourceRef
  /** scelta multipla: risposta giusta in breve e opzioni sbagliate */
  quiz?: { correct: string, wrong: string[] }
  id?: string
}

export type ImportFormat = 'json' | 'tsv' | 'qa' | 'headings' | 'bold' | 'numbered' | 'separator'

export interface ParseResult {
  format: ImportFormat | null
  formatLabel: string
  title?: string
  description?: string
  /** fonti del mazzo (solo dai file JSON) */
  sources?: DeckSource[]
  cards: ParsedCard[]
  /** carte senza risposta */
  emptyBacks: number
}

export const FORMAT_LABELS: Record<ImportFormat, string> = {
  json: 'JSON',
  tsv: 'Testo separato da tabulazioni (Anki, Quizlet, fogli di calcolo)',
  qa: 'Righe D: e R:',
  headings: 'Markdown con titoli (## Domanda)',
  bold: 'Domande in grassetto (**Domanda**)',
  numbered: 'Elenco numerato di domande',
  separator: 'Una carta per riga (domanda :: risposta)',
}

const FRONT_KEYS = ['front', 'question', 'domanda', 'q', 'fronte', 'term', 'termine']
const BACK_KEYS = ['back', 'answer', 'risposta', 'a', 'retro', 'definition', 'definizione']

function pickString(obj: Record<string, unknown>, keys: string[]): string | undefined {
  const lower = new Map(Object.keys(obj).map(k => [k.toLowerCase(), k]))
  for (const key of keys) {
    const real = lower.get(key)
    const value = real === undefined ? undefined : obj[real]
    if (typeof value === 'string') return value
    if (typeof value === 'number') return String(value)
  }
  return undefined
}

function toTags(input: unknown): string[] | undefined {
  const raw = Array.isArray(input) ? input : typeof input === 'string' ? input.split(/[,;\s]+/) : []
  const tags = raw
    .filter((t): t is string => typeof t === 'string')
    .map(t => t.trim().toLowerCase().replace(/^#/, ''))
    .filter(Boolean)
  return tags.length ? [...new Set(tags)] : undefined
}

function cardFromObject(o: unknown): ParsedCard | null {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null
  const obj = o as Record<string, unknown>
  const front = pickString(obj, FRONT_KEYS)?.trim()
  if (!front) return null
  const card: ParsedCard = { front, back: (pickString(obj, BACK_KEYS) ?? '').trim() }
  const tags = toTags(obj.tags ?? obj.tag)
  if (tags) card.tags = tags
  const source = pickString(obj, ['source', 'fonte'])
  if (source?.trim()) card.source = source.trim()
  const note = pickString(obj, ['note', 'nota', 'postit', 'post-it', 'mnemonic'])
  if (note?.trim()) card.note = note.trim()
  const image = cleanImage(obj.image ?? obj.immagine, { allowData: true })
  if (image) card.image = image
  const ref = cleanRef(obj.ref)
  if (ref) card.ref = ref
  const quiz = cleanQuiz(obj.quiz)
  if (quiz) card.quiz = quiz
  if (typeof obj.id === 'string' && obj.id.trim()) card.id = obj.id.trim()
  return card
}

function parseJson(text: string): Omit<ParseResult, 'formatLabel' | 'emptyBacks'> | null {
  let data: unknown
  try {
    data = JSON.parse(text)
  }
  catch {
    return null
  }
  if (Array.isArray(data)) {
    return { format: 'json', cards: data.map(cardFromObject).filter((c): c is ParsedCard => !!c) }
  }
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>
    const list = Array.isArray(obj.cards) ? obj.cards : Array.isArray(obj.carte) ? obj.carte : null
    if (!list) return null
    const title = pickString(obj, ['title', 'titolo', 'name', 'nome'])?.trim()
    const description = pickString(obj, ['description', 'descrizione'])?.trim()
    return {
      format: 'json',
      title: title || undefined,
      description: description || undefined,
      sources: cleanSources(obj.sources),
      cards: list.map(cardFromObject).filter((c): c is ParsedCard => !!c),
    }
  }
  return null
}

/** Gli export di Anki contengono HTML: lo trasformo in testo semplice con gli a capo. */
function htmlToText(s: string): string {
  if (!/[<&]/.test(s)) return s.trim()
  return s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|li)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<(b|strong)>(.*?)<\/\1>/gi, '**$2**')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, '\'')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function unquote(s: string): string {
  const t = s.trim()
  return t.length >= 2 && t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1).replace(/""/g, '"') : t
}

function parseTsv(lines: string[]): ParsedCard[] {
  const cards: ParsedCard[] = []
  for (const line of lines) {
    if (!line.trim() || line.startsWith('#')) continue
    const cols = line.split('\t')
    const front = htmlToText(unquote(cols[0] ?? ''))
    if (!front) continue
    const card: ParsedCard = { front, back: htmlToText(unquote(cols[1] ?? '')) }
    const tags = cols[2] ? toTags(cols[2]) : undefined
    if (tags) card.tags = tags
    cards.push(card)
  }
  return cards
}

/** Toglie righe vuote in testa e in coda, righe separatrici e il rientro comune. */
function cleanBlock(lines: string[]): string {
  const ls = lines
    .map(l => l.replace(/\t/g, '    ').replace(/\s+$/, ''))
    .filter(l => !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(l))
  while (ls.length && !ls[0]!.trim()) ls.shift()
  while (ls.length && !ls[ls.length - 1]!.trim()) ls.pop()
  const indents = ls.filter(l => l.trim()).map(l => l.match(/^ */)![0].length)
  const cut = indents.length ? Math.min(...indents) : 0
  return ls.map(l => l.slice(cut)).join('\n').replace(/\n{3,}/g, '\n\n')
}

function parseQa(lines: string[]): ParsedCard[] {
  const Q = /^\s*(?:d|q|domanda|question)\s*:\s?(.*)$/i
  const A = /^\s*(?:r|a|risposta|answer)\s*:\s?(.*)$/i
  const cards: ParsedCard[] = []
  let front: string[] | null = null
  let back: string[] | null = null
  const push = () => {
    if (front) {
      const f = cleanBlock(front)
      if (f) cards.push({ front: f, back: cleanBlock(back ?? []) })
    }
  }
  for (const line of lines) {
    const q = line.match(Q)
    const a = line.match(A)
    if (q) {
      push()
      front = [q[1]!]
      back = null
    }
    else if (a && front && !back) {
      back = [a[1]!]
    }
    else if (back) {
      back.push(line)
    }
    else if (front) {
      front.push(line)
    }
  }
  push()
  return cards
}

const HEADING = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/
const BOLD_LINE = /^\s*(?:\d+\s*[.)]\s*)?\*\*(.+?)\*\*\s*:?\s*$/
const NUMBERED_QUESTION = /^(?:\d+\s*[.)])\s+(.+\?)\s*$/

function splitByStarts(lines: string[], startOf: (line: string) => string | null) {
  const cards: ParsedCard[] = []
  let front: string | null = null
  let body: string[] = []
  for (const line of lines) {
    const start = startOf(line)
    if (start !== null) {
      if (front) cards.push({ front, back: cleanBlock(body) })
      front = start.trim()
      body = []
    }
    else if (front !== null) {
      body.push(line)
    }
  }
  if (front) cards.push({ front, back: cleanBlock(body) })
  return cards
}

function parseStructured(lines: string[]): Omit<ParseResult, 'formatLabel' | 'emptyBacks'> | null {
  // Titoli: se c'è un solo "# Titolo" e altri livelli sotto, quello è il nome del mazzo.
  const headings = lines.map(l => l.match(HEADING)).filter((m): m is RegExpMatchArray => !!m)
  let title: string | undefined
  let cardLevel = 0
  if (headings.length) {
    const levels = headings.map(m => m[1]!.length)
    const h1 = levels.filter(l => l === 1).length
    const others = levels.filter(l => l > 1)
    if (h1 === 1 && others.length) {
      title = headings.find(m => m[1]!.length === 1)![2]!.trim()
      cardLevel = Math.min(...others)
    }
    else {
      cardLevel = Math.min(...levels)
    }
  }
  const atCardLevel = headings.filter(m => m[1]!.length === cardLevel).length

  if (atCardLevel >= 2) {
    const cards = splitByStarts(lines, (l) => {
      const m = l.match(HEADING)
      return m && m[1]!.length === cardLevel ? m[2]! : null
    })
    return { format: 'headings', title, cards }
  }

  const boldCount = lines.filter(l => BOLD_LINE.test(l)).length
  if (boldCount >= 1) {
    const cards = splitByStarts(lines, l => l.match(BOLD_LINE)?.[1] ?? null)
    const firstHeading = headings[0]?.[2]?.trim()
    return { format: 'bold', title: title ?? firstHeading, cards }
  }

  const numbered = lines.filter(l => NUMBERED_QUESTION.test(l)).length
  if (numbered >= 2) {
    const cards = splitByStarts(lines, l => l.match(NUMBERED_QUESTION)?.[1] ?? null)
    return { format: 'numbered', title: title ?? headings[0]?.[2]?.trim(), cards }
  }
  return null
}

function parseSeparator(lines: string[]): ParsedCard[] {
  return lines
    .filter(l => l.includes('::'))
    .map((l) => {
      const idx = l.indexOf('::')
      return { front: l.slice(0, idx).trim(), back: l.slice(idx + 2).trim() }
    })
    .filter(c => c.front)
}

function finish(partial: Omit<ParseResult, 'formatLabel' | 'emptyBacks'>): ParseResult {
  const cards = partial.cards.filter(c => c.front.trim())
  return {
    ...partial,
    cards,
    formatLabel: partial.format ? FORMAT_LABELS[partial.format] : 'Formato non riconosciuto',
    emptyBacks: cards.filter(c => !c.back.trim()).length,
  }
}

export function parseImport(input: string): ParseResult {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const trimmed = text.trim()
  if (!trimmed) return finish({ format: null, cards: [] })

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const json = parseJson(trimmed)
    if (json) return finish(json)
  }

  const lines = text.split('\n')
  const content = lines.filter(l => l.trim() && !l.startsWith('#separator') && !l.startsWith('#html') && !l.startsWith('#tags') && !l.startsWith('#notetype') && !l.startsWith('#deck') && !l.startsWith('#columns') && !l.startsWith('#guid'))

  const withTabs = content.filter(l => l.includes('\t')).length
  if (content.length && withTabs / content.length >= 0.6) {
    return finish({ format: 'tsv', cards: parseTsv(lines) })
  }

  const qLines = content.filter(l => /^\s*(?:d|q|domanda|question)\s*:/i.test(l)).length
  const aLines = content.filter(l => /^\s*(?:r|a|risposta|answer)\s*:/i.test(l)).length
  if (qLines >= 1 && aLines >= 1) {
    return finish({ format: 'qa', cards: parseQa(lines) })
  }

  const structured = parseStructured(lines)
  if (structured && structured.cards.length) return finish(structured)

  const withSep = content.filter(l => l.includes('::')).length
  if (content.length && withSep / content.length >= 0.5) {
    return finish({ format: 'separator', cards: parseSeparator(lines) })
  }

  return finish({ format: null, cards: [] })
}
