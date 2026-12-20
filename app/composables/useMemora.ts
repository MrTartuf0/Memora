import { computed, reactive } from 'vue'
import type { CardData, CardImage, CardPatch, Deck, DeckColor, DeckFile, DeckSource, Grade, Overlay, Progress, Settings, SourceRef } from '~/utils/types'
import { DECK_COLORS } from '~/utils/types'
import { cardState, schedule } from '~/utils/srs'
import { cleanTags, hashId, normalizeText, randomId, slugify, uniqueId } from '~/utils/ids'
import { cleanImage, isLocalImage, localImageId } from '~/utils/images'
import { cleanRef, cleanSources } from '~/utils/sources'
import { cleanQuiz } from '~/utils/exercises'
import { clearDeckLessons } from '~/utils/lesson'
import { blobToDataUrl, clearImageBlobs, dataUrlToBlob, deleteImageBlobs, isFreshImage, listImageIds, loadImageBlob, saveImageBlob } from '~/utils/imageStore'

/*
 * Archivio dell'app.
 * - I mazzi della repo (cartella decks/) vengono inclusi nella build e non si modificano mai:
 *   le modifiche fatte dall'app finiscono in un "overlay" salvato sul dispositivo.
 * - I mazzi creati nell'app, gli overlay, i progressi e le impostazioni stanno in localStorage.
 * - Le immagini salvate sul dispositivo stanno in IndexedDB (vedi utils/imageStore.ts).
 */

const STORAGE = {
  local: 'memora:v1:local-decks',
  overlays: 'memora:v1:overlays',
  progress: 'memora:v1:progress',
  settings: 'memora:v1:settings',
} as const

export const DEFAULT_SETTINGS: Settings = { newPerSession: 20, examCount: 3, exams: {}, redSheet: true, effects: true, motionAnyway: false, haptics: true, sounds: false, professor: true, voiceURI: '' }

const isDeckColor = (c: unknown): c is DeckColor => typeof c === 'string' && (DECK_COLORS as string[]).includes(c)

/** Colore assegnato a un mazzo che non ne ha scelto uno: sempre lo stesso per lo stesso id. */
function autoColor(id: string): DeckColor {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  const palette = DECK_COLORS.filter(c => c !== 'white')
  return palette[h % palette.length]!
}

type CardInput = Partial<CardData> & { front: string }

// ---------- mazzi della repo ----------

const repoModules = import.meta.glob<Partial<DeckFile>>('../../decks/*.json', { eager: true, import: 'default' })

function sanitizeCard(raw: Partial<CardData>, taken: Set<string>): CardData | null {
  const front = typeof raw.front === 'string' ? raw.front.trim() : ''
  if (!front) return null
  const base = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : hashId(front)
  const id = uniqueId(base, taken)
  taken.add(id)
  const card: CardData = { id, front, back: typeof raw.back === 'string' ? raw.back.trim() : '' }
  const tags = cleanTags(raw.tags)
  if (tags.length) card.tags = tags
  if (typeof raw.source === 'string' && raw.source.trim()) card.source = raw.source.trim()
  if (typeof raw.note === 'string' && raw.note.trim()) card.note = raw.note.trim()
  const image = cleanImage(raw.image)
  if (image) card.image = image
  const ref = cleanRef(raw.ref)
  if (ref) card.ref = ref
  const quiz = cleanQuiz(raw.quiz)
  if (quiz) card.quiz = quiz
  return card
}

function sanitizeDeck(raw: Partial<DeckFile>, id: string): DeckFile {
  const taken = new Set<string>()
  const cards = (Array.isArray(raw.cards) ? raw.cards : [])
    .map(c => sanitizeCard(c, taken))
    .filter((c): c is CardData => !!c)
  return {
    id,
    title: (typeof raw.title === 'string' && raw.title.trim()) || id,
    description: (typeof raw.description === 'string' && raw.description.trim()) || undefined,
    color: isDeckColor(raw.color) ? raw.color : undefined,
    examDate: typeof raw.examDate === 'string' && !Number.isNaN(Date.parse(raw.examDate)) ? raw.examDate : undefined,
    sources: cleanSources(raw.sources),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
    cards,
  }
}

// L'id di un mazzo della repo è il nome del file (decks/<id>.json).
const repoDecks: DeckFile[] = Object.entries(repoModules)
  .map(([path, mod]) => sanitizeDeck(mod, path.split('/').pop()!.replace(/\.json$/i, '')))
  .sort((a, b) => a.title.localeCompare(b.title, 'it'))

const repoIds = new Set(repoDecks.map(d => d.id))

// ---------- stato ----------

interface State {
  localDecks: Record<string, DeckFile>
  overlays: Record<string, Overlay>
  progress: Record<string, Progress>
  settings: Settings
  /** orologio che avanza da solo: serve a far scadere le carte senza ricaricare */
  now: number
  storageError: string | null
}

const state = reactive<State>({
  localDecks: {},
  overlays: {},
  progress: {},
  settings: { ...DEFAULT_SETTINGS },
  now: Date.now(),
  storageError: null,
})

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    const value = JSON.parse(raw)
    return isObject(value) ? value as T : fallback
  }
  catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    state.storageError = null
  }
  catch {
    state.storageError = 'Non riesco a salvare sul dispositivo: spazio pieno o navigazione privata. Esporta un backup dalle impostazioni.'
  }
}

const save = {
  local: () => write(STORAGE.local, state.localDecks),
  overlays: () => write(STORAGE.overlays, state.overlays),
  progress: () => write(STORAGE.progress, state.progress),
  settings: () => write(STORAGE.settings, state.settings),
}

function normalizeEdit(e: unknown): CardPatch {
  if (!isObject(e)) return {}
  const out: CardPatch = {}
  if (typeof e.front === 'string') out.front = e.front
  if (typeof e.back === 'string') out.back = e.back
  if (Array.isArray(e.tags)) out.tags = cleanTags(e.tags)
  if (typeof e.source === 'string') out.source = e.source
  if (typeof e.note === 'string') out.note = e.note
  if (e.image === null) out.image = null
  else if (e.image !== undefined) {
    const image = cleanImage(e.image)
    if (image) out.image = image
  }
  if (e.ref === null) out.ref = null
  else if (e.ref !== undefined) {
    const ref = cleanRef(e.ref)
    if (ref) out.ref = ref
  }
  return out
}

function normalizeOverlay(o: unknown): Overlay {
  const src = isObject(o) ? o : {}
  const taken = new Set<string>()
  return {
    meta: isObject(src.meta) ? src.meta as Overlay['meta'] : undefined,
    edited: isObject(src.edited) ? Object.fromEntries(Object.entries(src.edited).map(([id, e]) => [id, normalizeEdit(e)])) : {},
    added: (Array.isArray(src.added) ? src.added : [])
      .map(c => sanitizeCard(c as Partial<CardData>, taken))
      .filter((c): c is CardData => !!c),
    deleted: Array.isArray(src.deleted) ? src.deleted.filter((x): x is string => typeof x === 'string') : [],
  }
}

function loadFromStorage() {
  const local = read<Record<string, Partial<DeckFile>>>(STORAGE.local, {})
  state.localDecks = Object.fromEntries(
    Object.entries(local).filter(([id]) => !repoIds.has(id)).map(([id, d]) => [id, sanitizeDeck(d, id)]),
  )
  const overlays = read<Record<string, unknown>>(STORAGE.overlays, {})
  state.overlays = Object.fromEntries(Object.entries(overlays).map(([id, o]) => [id, normalizeOverlay(o)]))
  state.progress = read<Record<string, Progress>>(STORAGE.progress, {})
  state.settings = mergeSettings(read<Partial<Settings>>(STORAGE.settings, {}))
}

function mergeSettings(raw: Partial<Settings>): Settings {
  // "" vuol dire: su questo dispositivo niente esame, anche se il mazzo ne propone uno
  const exams = isObject(raw.exams)
    ? Object.fromEntries(Object.entries(raw.exams).filter(([, v]) => typeof v === 'string' && (v === '' || !Number.isNaN(Date.parse(v)))))
    : {}
  const flag = (k: 'redSheet' | 'effects' | 'motionAnyway' | 'haptics' | 'sounds' | 'professor') => (typeof raw[k] === 'boolean' ? raw[k] : DEFAULT_SETTINGS[k])
  const voiceURI = typeof raw.voiceURI === 'string' ? raw.voiceURI.slice(0, 300) : ''
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    exams,
    redSheet: flag('redSheet'),
    effects: flag('effects'),
    motionAnyway: flag('motionAnyway'),
    haptics: flag('haptics'),
    sounds: flag('sounds'),
    professor: flag('professor'),
    voiceURI,
  }
}

let loaded = false
function ensureLoaded() {
  if (loaded || typeof window === 'undefined') return
  loaded = true
  loadFromStorage()
  // le immagini di carte eliminate o sostituite si cancellano con calma, dopo l'avvio
  setTimeout(() => { pruneImages() }, 4000)
  setInterval(() => { state.now = Date.now() }, 20_000)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) state.now = Date.now()
  })
  // un'altra scheda ha salvato: ricarico
  window.addEventListener('storage', (e) => {
    if (e.key?.startsWith('memora:')) loadFromStorage()
  })
}

// ---------- mazzi uniti (repo + modifiche locali) ----------

function collectTags(cards: CardData[]): string[] {
  const out: string[] = []
  for (const c of cards) for (const t of c.tags ?? []) if (!out.includes(t)) out.push(t)
  return out
}

function overlayHasChanges(o?: Overlay): boolean {
  return !!o && (!!o.meta?.title || o.meta?.description !== undefined || !!o.meta?.color
    || Object.keys(o.edited).length > 0 || o.added.length > 0 || o.deleted.length > 0)
}

/** Toglie i campi vuoti: "" e null nelle modifiche servono proprio a togliere un campo del mazzo della repo. */
function stripEmpty(card: Omit<CardData, 'image' | 'ref'> & { image?: CardImage | null, ref?: SourceRef | null }): CardData {
  if (!card.tags?.length) delete card.tags
  if (!card.source) delete card.source
  if (!card.note) delete card.note
  if (!card.image) delete card.image
  if (!card.ref) delete card.ref
  return card as CardData
}

function mergeRepoDeck(base: DeckFile, o?: Overlay): Deck {
  const deleted = new Set(o?.deleted ?? [])
  const cards: CardData[] = []
  for (const c of base.cards) {
    if (deleted.has(c.id)) continue
    const edit = o?.edited[c.id]
    cards.push(edit ? stripEmpty({ ...c, ...edit, id: c.id }) : c)
  }
  for (const c of o?.added ?? []) if (!deleted.has(c.id)) cards.push(c)
  return {
    ...base,
    title: o?.meta?.title || base.title,
    description: o?.meta?.description ?? base.description,
    color: o?.meta?.color ?? base.color ?? autoColor(base.id),
    cards,
    origin: 'repo',
    modified: overlayHasChanges(o),
    tags: collectTags(cards),
  }
}

const decks = computed<Deck[]>(() => [
  ...repoDecks.map(d => mergeRepoDeck(d, state.overlays[d.id])),
  ...Object.values(state.localDecks).map(d => ({ ...d, color: d.color ?? autoColor(d.id), origin: 'local' as const, modified: false, tags: collectTags(d.cards) })),
])

function getDeck(id: string | undefined): Deck | undefined {
  return id ? decks.value.find(d => d.id === id) : undefined
}

function allDeckIds() {
  return new Set([...repoIds, ...Object.keys(state.localDecks)])
}

function overlayFor(deckId: string): Overlay {
  if (!state.overlays[deckId]) state.overlays[deckId] = { edited: {}, added: [], deleted: [] }
  return state.overlays[deckId]!
}

function touch(deck: DeckFile) {
  deck.updatedAt = new Date().toISOString()
}

// ---------- operazioni sui mazzi ----------

function createDeck(input: { title: string, description?: string, cards?: CardInput[], sources?: DeckSource[] }): string {
  const title = input.title.trim() || 'Nuovo mazzo'
  const id = uniqueId(slugify(title) || 'mazzo', allDeckIds())
  const taken = new Set<string>()
  const cards = (input.cards ?? [])
    .map(c => sanitizeCard({ ...c, id: c.id || randomId() }, taken))
    .filter((c): c is CardData => !!c)
  state.localDecks[id] = {
    id,
    title,
    description: input.description?.trim() || undefined,
    sources: cleanSources(input.sources),
    updatedAt: new Date().toISOString(),
    cards,
  }
  save.local()
  return id
}

function updateDeckMeta(deckId: string, meta: { title: string, description: string, color?: DeckColor }) {
  const title = meta.title.trim()
  const description = meta.description.trim()
  const color = isDeckColor(meta.color) ? meta.color : undefined
  const local = state.localDecks[deckId]
  if (local) {
    if (title) local.title = title
    local.description = description || undefined
    if (color) local.color = color
    touch(local)
    save.local()
    return
  }
  if (!repoIds.has(deckId)) return
  const base = repoDecks.find(d => d.id === deckId)!
  const o = overlayFor(deckId)
  const baseColor = base.color ?? autoColor(base.id)
  o.meta = {
    title: title && title !== base.title ? title : undefined,
    description: description !== (base.description ?? '') ? description : undefined,
    color: color && color !== baseColor ? color : undefined,
  }
  if (!o.meta.title && o.meta.description === undefined && !o.meta.color) delete o.meta
  save.overlays()
}

/** Data dell'esame (ISO) per un mazzo; null la toglie. */
function setExamDate(deckId: string, iso: string | null) {
  const exams = { ...state.settings.exams }
  if (iso && !Number.isNaN(Date.parse(iso))) exams[deckId] = iso
  // se il mazzo propone una data, toglierla qui vuol dire "niente esame su questo dispositivo"
  else if (getDeck(deckId)?.examDate) exams[deckId] = ''
  else delete exams[deckId]
  state.settings.exams = exams
  save.settings()
}

/** Data dell'esame di un mazzo: quella scelta su questo dispositivo, altrimenti quella scritta nel mazzo. */
function examOf(deckId: string): string | null {
  const local = state.settings.exams[deckId]
  if (local === '') return null
  if (local && !Number.isNaN(Date.parse(local))) return local
  const fromDeck = getDeck(deckId)?.examDate
  return fromDeck && !Number.isNaN(Date.parse(fromDeck)) ? fromDeck : null
}

function deleteDeck(deckId: string) {
  if (!state.localDecks[deckId]) return
  delete state.localDecks[deckId]
  dropProgress(deckId)
  save.local()
  pruneImages()
}

/** Toglie tutte le modifiche locali a un mazzo della repo. */
function resetDeckChanges(deckId: string) {
  if (!state.overlays[deckId]) return
  delete state.overlays[deckId]
  save.overlays()
  pruneImages()
}

function addCards(deckId: string, cards: CardInput[], opts: { skipDuplicates?: boolean } = {}) {
  const deck = getDeck(deckId)
  if (!deck) return { added: 0, skipped: 0 }
  const seen = new Set(deck.cards.map(c => normalizeText(c.front)))
  const taken = new Set(deck.cards.map(c => c.id))
  const fresh: CardData[] = []
  let skipped = 0
  for (const c of cards) {
    const key = normalizeText(c.front)
    if (!key) continue
    if (opts.skipDuplicates && seen.has(key)) {
      skipped++
      continue
    }
    seen.add(key)
    const card = sanitizeCard({ ...c, id: c.id && !taken.has(c.id) ? c.id : randomId() }, taken)
    if (card) fresh.push(card)
  }
  const local = state.localDecks[deckId]
  if (local) {
    local.cards.push(...fresh)
    touch(local)
    save.local()
  }
  else {
    overlayFor(deckId).added.push(...fresh)
    save.overlays()
  }
  return { added: fresh.length, skipped }
}

// "" e null restano nella modifica: così sopravvivono al salvataggio in JSON e tolgono il campo anche alle carte della repo
function cleanPatch(patch: CardPatch): CardPatch {
  const out: CardPatch = {}
  if (typeof patch.front === 'string' && patch.front.trim()) out.front = patch.front.trim()
  if (typeof patch.back === 'string') out.back = patch.back.trim()
  if (patch.tags !== undefined) out.tags = cleanTags(patch.tags)
  if (patch.source !== undefined) out.source = patch.source?.trim() ?? ''
  if (patch.note !== undefined) out.note = patch.note?.trim() ?? ''
  if (patch.image !== undefined) out.image = patch.image === null ? null : (cleanImage(patch.image) ?? null)
  if (patch.ref !== undefined) out.ref = patch.ref === null ? null : (cleanRef(patch.ref) ?? null)
  return out
}

function applyPatch(card: CardData, patch: CardPatch) {
  Object.assign(card, patch)
  stripEmpty(card)
}

function updateCard(deckId: string, cardId: string, patch: CardPatch) {
  const clean = cleanPatch(patch)
  const local = state.localDecks[deckId]
  if (local) {
    const card = local.cards.find(c => c.id === cardId)
    if (!card) return
    applyPatch(card, clean)
    touch(local)
    save.local()
    return
  }
  if (!repoIds.has(deckId)) return
  const o = overlayFor(deckId)
  const added = o.added.find(c => c.id === cardId)
  if (added) applyPatch(added, clean)
  else o.edited[cardId] = { ...o.edited[cardId], ...clean }
  save.overlays()
}

function deleteCard(deckId: string, cardId: string) {
  const local = state.localDecks[deckId]
  if (local) {
    local.cards = local.cards.filter(c => c.id !== cardId)
    touch(local)
    save.local()
  }
  else if (repoIds.has(deckId)) {
    const o = overlayFor(deckId)
    const before = o.added.length
    o.added = o.added.filter(c => c.id !== cardId)
    if (o.added.length === before && !o.deleted.includes(cardId)) o.deleted.push(cardId)
    delete o.edited[cardId]
    save.overlays()
  }
  delete state.progress[progressKey(deckId, cardId)]
  save.progress()
  pruneImages()
}

/**
 * Mazzo in formato file, pronto per decks/<id>.json.
 * Le immagini salvate sul dispositivo vengono incluse nel file (embed) oppure lasciate fuori (omit):
 * omitted dice quante sono rimaste fuori o non si sono trovate.
 */
async function exportDeck(deckId: string, opts: { images?: 'embed' | 'omit' } = {}): Promise<{ data: DeckFile, omitted: number } | null> {
  const deck = getDeck(deckId)
  if (!deck) return null
  let omitted = 0
  const cards: CardData[] = []
  for (const c of deck.cards) {
    const card: CardData = {
      id: c.id,
      front: c.front,
      back: c.back,
      ...(c.tags?.length ? { tags: c.tags } : {}),
      ...(c.source ? { source: c.source } : {}),
      ...(c.ref ? { ref: { ...c.ref } } : {}),
      ...(c.quiz ? { quiz: { correct: c.quiz.correct, wrong: [...c.quiz.wrong] } } : {}),
      ...(c.note ? { note: c.note } : {}),
    }
    if (c.image) {
      if (!isLocalImage(c.image.src)) card.image = { ...c.image }
      else if (opts.images === 'embed') {
        const blob = await loadImageBlob(localImageId(c.image.src)).catch(() => undefined)
        if (blob) card.image = { ...c.image, src: await blobToDataUrl(blob) }
        else omitted++
      }
      else omitted++
    }
    cards.push(card)
  }
  return {
    data: {
      id: deck.id,
      title: deck.title,
      ...(deck.description ? { description: deck.description } : {}),
      color: deck.color,
      ...(examOf(deck.id) ? { examDate: new Date(examOf(deck.id)!).toISOString() } : {}),
      ...(deck.sources?.length ? { sources: deck.sources.map(s => ({ ...s })) } : {}),
      updatedAt: new Date().toISOString(),
      cards,
    },
    omitted,
  }
}

// ---------- immagini del dispositivo ----------

/** Immagini del dispositivo usate da mazzi locali e modifiche (anche quelle delle carte non ancora salvate altrove). */
function referencedImageIds(): Set<string> {
  const ids = new Set<string>()
  const add = (src: string | undefined) => { if (isLocalImage(src)) ids.add(localImageId(src)) }
  for (const d of Object.values(state.localDecks)) for (const c of d.cards) add(c.image?.src)
  for (const o of Object.values(state.overlays)) {
    for (const c of o.added) add(c.image?.src)
    for (const e of Object.values(o.edited)) add(e.image?.src)
  }
  return ids
}

/** Cancella le immagini che nessuna carta usa più (foto sostituite, carte eliminate, modifiche annullate). */
let pruning: Promise<void> | null = null
function pruneImages(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  pruning = (pruning ?? Promise.resolve()).then(async () => {
    try {
      const keep = referencedImageIds()
      const all = await listImageIds()
      await deleteImageBlobs(all.filter(id => !keep.has(id) && !isFreshImage(id)))
    }
    catch { /* IndexedDB non disponibile: niente da pulire */ }
  })
  return pruning
}

// ---------- progressi ----------

function progressKey(deckId: string, cardId: string) {
  return `${deckId}/${cardId}`
}

function progressOf(deckId: string, cardId: string): Progress | undefined {
  return state.progress[progressKey(deckId, cardId)]
}

/** Data dell'esame del mazzo (ms), solo se è ancora da venire: serve a non rimandare le carte oltre l'esame. */
function deadlineOf(deckId: string, now = Date.now()): number | null {
  const iso = examOf(deckId)
  const t = iso ? Date.parse(iso) : Number.NaN
  return Number.isFinite(t) && t > now ? t : null
}

function review(deckId: string, cardId: string, grade: Grade) {
  const now = Date.now()
  state.progress[progressKey(deckId, cardId)] = schedule(progressOf(deckId, cardId), grade, now, deadlineOf(deckId, now))
  state.now = now
  save.progress()
}

function dropProgress(deckId: string) {
  const prefix = `${deckId}/`
  for (const key of Object.keys(state.progress)) if (key.startsWith(prefix)) delete state.progress[key]
  save.progress()
  // le carte tornano nuove: anche la lezione a livelli in corso riparte da capo
  clearDeckLessons(deckId)
}

function isHard(p?: Progress) {
  return !!p && (p.lastGrade === 1 || p.lastGrade === 2)
}

function deckStats(deck: Deck, now = state.now) {
  const stats = { total: deck.cards.length, new: 0, due: 0, learning: 0, learned: 0, hard: 0 }
  for (const c of deck.cards) {
    const p = progressOf(deck.id, c.id)
    stats[cardState(p, now)]++
    if (isHard(p)) stats.hard++
  }
  return stats
}

// ---------- impostazioni e backup ----------

function updateSettings(patch: Partial<Settings>) {
  const clamp = (n: unknown, min: number, max: number, fallback: number) => {
    const v = Math.round(Number(n))
    return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
  }
  if (patch.newPerSession !== undefined) state.settings.newPerSession = clamp(patch.newPerSession, 1, 999, DEFAULT_SETTINGS.newPerSession)
  if (patch.examCount !== undefined) state.settings.examCount = clamp(patch.examCount, 1, 30, DEFAULT_SETTINGS.examCount)
  for (const k of ['redSheet', 'effects', 'motionAnyway', 'haptics', 'sounds', 'professor'] as const) {
    if (typeof patch[k] === 'boolean') state.settings[k] = patch[k]
  }
  if (typeof patch.voiceURI === 'string') state.settings.voiceURI = patch.voiceURI.slice(0, 300)
  save.settings()
}

/** Backup completo: le immagini del dispositivo viaggiano dentro il file. */
async function exportBackup() {
  const images: Record<string, string> = {}
  for (const id of referencedImageIds()) {
    const blob = await loadImageBlob(id).catch(() => undefined)
    if (blob) images[id] = await blobToDataUrl(blob)
  }
  return {
    app: 'memora',
    version: 1,
    exportedAt: new Date().toISOString(),
    localDecks: state.localDecks,
    overlays: state.overlays,
    progress: state.progress,
    settings: state.settings,
    images,
  }
}

const IMAGE_ID = /^[a-z0-9][a-z0-9-]{5,63}$/
const IMAGE_DATA = /^data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/

async function importBackup(data: unknown): Promise<boolean> {
  if (!isObject(data) || data.app !== 'memora' || data.version !== 1) return false
  if (isObject(data.images)) {
    for (const [id, url] of Object.entries(data.images)) {
      if (!IMAGE_ID.test(id) || typeof url !== 'string' || !IMAGE_DATA.test(url)) continue
      try {
        await saveImageBlob(dataUrlToBlob(url), id)
      }
      catch { /* immagine persa: la carta mostrerà il riquadro vuoto */ }
    }
  }
  const localDecks = isObject(data.localDecks) ? data.localDecks : {}
  state.localDecks = Object.fromEntries(
    Object.entries(localDecks).filter(([id]) => !repoIds.has(id)).map(([id, d]) => [id, sanitizeDeck(d as Partial<DeckFile>, id)]),
  )
  state.overlays = Object.fromEntries(Object.entries(isObject(data.overlays) ? data.overlays : {}).map(([id, o]) => [id, normalizeOverlay(o)]))
  state.progress = (isObject(data.progress) ? data.progress : {}) as Record<string, Progress>
  state.settings = mergeSettings(isObject(data.settings) ? data.settings as Partial<Settings> : {})
  save.local()
  save.overlays()
  save.progress()
  save.settings()
  pruneImages()
  return true
}

function clearAll() {
  state.localDecks = {}
  state.overlays = {}
  state.progress = {}
  state.settings = { ...DEFAULT_SETTINGS, exams: {} }
  clearImageBlobs().catch(() => {})
  for (const key of Object.values(STORAGE)) {
    try {
      localStorage.removeItem(key)
    }
    catch { /* niente da fare */ }
  }
}

export function useMemora() {
  ensureLoaded()
  return {
    state,
    decks,
    getDeck,
    createDeck,
    updateDeckMeta,
    setExamDate,
    examOf,
    deleteDeck,
    resetDeckChanges,
    addCards,
    updateCard,
    deleteCard,
    exportDeck,
    progressOf,
    deadlineOf,
    review,
    resetProgress: dropProgress,
    deckStats,
    isHard,
    updateSettings,
    exportBackup,
    importBackup,
    clearAll,
  }
}
