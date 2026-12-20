import type { DeckSource, SourceRef } from './types'

/*
 * Le fonti di un mazzo (dispense, slide) e i rimandi delle carte alla pagina da rileggere.
 * Nella repo ci sono solo titolo e nome del file: i PDF restano sul dispositivo di chi studia.
 */

const SOURCE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/
const MAX_SOURCES = 50
const MAX_PAGE = 5000

/** "1_Dispensa_-_Basi_di_RM.pdf" → "1dispensabasidirm": per riconoscere un PDF anche se rinominato un po' */
export function fileKey(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036F]/g, '')
    .toLowerCase()
    .replace(/\.pdf$/, '')
    .replace(/[^a-z0-9]+/g, '')
}

export function cleanSources(raw: unknown): DeckSource[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: DeckSource[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const o = item as Record<string, unknown>
    const id = typeof o.id === 'string' ? o.id.trim().toLowerCase() : ''
    const title = typeof o.title === 'string' ? o.title.trim().slice(0, 140) : ''
    if (!SOURCE_ID.test(id) || !title || seen.has(id)) continue
    seen.add(id)
    const source: DeckSource = { id, title }
    const file = typeof o.file === 'string' ? o.file.trim().replace(/^.*[\\/]/, '').slice(0, 160) : ''
    if (file) source.file = file
    out.push(source)
    if (out.length >= MAX_SOURCES) break
  }
  return out.length ? out : undefined
}

export function cleanRef(raw: unknown): SourceRef | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const o = raw as Record<string, unknown>
  const source = typeof o.source === 'string' ? o.source.trim().toLowerCase() : ''
  if (!SOURCE_ID.test(source)) return undefined
  const ref: SourceRef = { source }
  const page = typeof o.page === 'string' ? Number(o.page) : o.page
  if (typeof page === 'number' && Number.isInteger(page) && page >= 1 && page <= MAX_PAGE) ref.page = page
  return ref
}

/** La fonte a cui appartiene un PDF scelto dall'utente, in base al nome del file (anche con prefissi o "(1)" in coda). */
export function matchSource(fileName: string, sources: DeckSource[]): DeckSource | undefined {
  const key = fileKey(fileName)
  if (!key) return undefined
  const withFile = sources.filter(s => s.file)
  return withFile.find(s => fileKey(s.file!) === key)
    ?? withFile
      .filter(s => fileKey(s.file!).length >= 6 && key.includes(fileKey(s.file!)))
      .sort((a, b) => fileKey(b.file!).length - fileKey(a.file!).length)[0]
}

/** "Dispensa 6 – Digital Forensic, pag. 12" */
export function refLabel(ref: SourceRef, sources?: DeckSource[]): string {
  const title = sources?.find(s => s.id === ref.source)?.title ?? ref.source
  return ref.page ? `${title}, pag. ${ref.page}` : title
}
