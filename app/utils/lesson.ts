/*
 * La lezione di "Impara a livelli" in corso, salvata sul dispositivo a ogni risposta:
 * chiudendo la pagina (o se il telefono la ricarica) si riprende dal punto in cui si era.
 * Il livello 3 sono le flashcard: lì i voti finiscono nello schedario, e una carta conta come fatta
 * quando ha un voto più recente del momento in cui è cominciato il livello 3.
 */

export type LessonLevel = 1 | 2 | 3

export interface SavedLesson {
  /** le carte della lezione, nell'ordine */
  ids: string[]
  level: LessonLevel
  /** carte già superate nel livello in corso (1 o 2) */
  passed: string[]
  /** carte sbagliate nel livello in corso: tornano come "Di nuovo" */
  wrong: string[]
  /** carte sbagliate almeno una volta in tutta la lezione */
  missed: string[]
  firstTry: { 1: number, 2: number }
  /** lezione di ripasso a caso (tutte le carte già viste) */
  reviewing: boolean
  /** ultimo salvataggio; per il livello 3 è l'inizio delle flashcard */
  savedAt: number
}

const KEY = 'memora:v1:lessons'
/** una lezione lasciata a metà da più di una settimana non si riprende più */
const MAX_AGE = 7 * 24 * 3600 * 1000

const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && !!x))] : [])
const count = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : 0)

export function cleanLesson(raw: unknown, now = Date.now()): SavedLesson | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  const list = ids(o.ids)
  const level = o.level === 1 || o.level === 2 || o.level === 3 ? o.level : null
  const savedAt = typeof o.savedAt === 'number' && Number.isFinite(o.savedAt) ? o.savedAt : 0
  if (!list.length || !level || !savedAt || now - savedAt > MAX_AGE) return null
  const inLesson = (x: string) => list.includes(x)
  const first = (o.firstTry && typeof o.firstTry === 'object' ? o.firstTry : {}) as Record<string, unknown>
  return {
    ids: list,
    level,
    passed: ids(o.passed).filter(inLesson),
    wrong: ids(o.wrong).filter(inLesson),
    missed: ids(o.missed).filter(inLesson),
    firstTry: { 1: Math.min(count(first[1]), list.length), 2: Math.min(count(first[2]), list.length) },
    reviewing: o.reviewing === true,
    savedAt,
  }
}

/** chiave della lezione: mazzo e, se c'è, argomento */
export function lessonKey(deckId: string, tag?: string | null) {
  return `${deckId}|${tag ?? ''}`
}

function readAll(): Record<string, unknown> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  }
  catch {
    return {}
  }
}

function writeAll(all: Record<string, unknown>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  }
  catch { /* senza spazio la lezione vale finché la pagina resta aperta */ }
}

export function loadLesson(key: string): SavedLesson | null {
  return cleanLesson(readAll()[key])
}

export function saveLesson(key: string, lesson: SavedLesson) {
  const all = readAll()
  all[key] = lesson
  writeAll(all)
}

export function clearLesson(key: string) {
  const all = readAll()
  if (!(key in all)) return
  delete all[key]
  writeAll(all)
}

/** tutte le lezioni di un mazzo (per esempio quando si rimettono le carte tra le nuove) */
export function clearDeckLessons(deckId: string) {
  const all = readAll()
  const prefix = `${deckId}|`
  let changed = false
  for (const k of Object.keys(all)) {
    if (k.startsWith(prefix)) {
      delete all[k]
      changed = true
    }
  }
  if (changed) writeAll(all)
}
