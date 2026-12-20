// Lettura e scrittura dei mazzi in decks/<id>.json (stesso formato usato dall'app).
import { promises as fs } from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createImageStore, DATA_SRC, decodeDataUrl, isRepoSrc, isWebSrc } from './images.mjs'

const ID_RE = /^[a-z0-9][a-z0-9-]{0,79}$/
export const DECK_COLORS = ['yellow', 'pink', 'blue', 'green', 'orange', 'lilac', 'white']

export function slugify(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036F]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
}

export function newCardId() {
  return `c${crypto.randomBytes(5).toString('hex')}`
}

export function cleanTags(input) {
  const raw = Array.isArray(input) ? input : typeof input === 'string' ? input.split(/[,;]+/) : []
  const out = []
  for (const t of raw) {
    if (typeof t !== 'string') continue
    const tag = t.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-')
    if (tag && !out.includes(tag)) out.push(tag)
  }
  return out
}

export function normalizeText(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036F]/g, '')
    .toLowerCase()
    .replace(/[*_`#>]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const CARD_ID_RE = /^[A-Za-z0-9_-]{1,64}$/

/** Data dell'esame: accetta "2026-12-21T15:00" (ora locale) o una data ISO; "" o null la tolgono. */
export function cleanExamDate(input) {
  if (input === undefined) return undefined
  if (input === null || String(input).trim() === '') return null
  const t = Date.parse(String(input).trim())
  if (Number.isNaN(t)) throw new Error(`Data dell'esame non valida: "${input}". Usa per esempio "2026-12-21T15:00".`)
  return new Date(t).toISOString()
}

/** Immagine di una carta come la scrive l'LLM: oggetto { src, caption, side } o solo l'indirizzo. */
export function cleanImageInput(image) {
  if (image === undefined || image === null) return image
  const obj = typeof image === 'string' ? { src: image } : image
  if (!obj || typeof obj !== 'object') throw new Error('Immagine non valida.')
  const src = String(obj.src ?? '').trim()
  if (!isRepoSrc(src) && !isWebSrc(src) && !DATA_SRC.test(src)) {
    throw new Error(`Immagine non valida: "${src.slice(0, 60)}". Usa un percorso /images/... della repo o un indirizzo https://; per un file o uno schema SVG usa attach_image.`)
  }
  const out = { src }
  const caption = typeof obj.caption === 'string' ? obj.caption.trim() : ''
  if (caption) out.caption = caption.slice(0, 200)
  if (obj.side === 'front') out.side = 'front'
  return out
}

const SOURCE_ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/

/**
 * Fonti del mazzo (dispense, slide): [{ id, title, file }]. Il PDF non va nella repo: file è solo il nome,
 * serve all'app per riconoscerlo quando chi studia lo collega sul suo dispositivo.
 * undefined = nessun cambio; null o [] = togli le fonti.
 */
export function cleanSourcesInput(input) {
  if (input === undefined) return undefined
  if (input === null) return null
  if (!Array.isArray(input)) throw new Error('sources deve essere un elenco di { id, title, file }.')
  const out = []
  const seen = new Set()
  for (const s of input) {
    const id = String(s?.id ?? '').trim().toLowerCase()
    const title = String(s?.title ?? '').trim()
    if (!SOURCE_ID_RE.test(id)) throw new Error(`Id di fonte non valido: "${s?.id}". Usa minuscole, numeri e trattini, es. "dispensa-3".`)
    if (!title) throw new Error(`La fonte "${id}" non ha un titolo.`)
    if (seen.has(id)) throw new Error(`La fonte "${id}" compare due volte.`)
    seen.add(id)
    const source = { id, title: title.slice(0, 140) }
    const file = String(s?.file ?? '').trim().replace(/^.*[\\/]/, '')
    if (file) source.file = file.slice(0, 160)
    out.push(source)
  }
  return out.length ? out : null
}

/** Rimando di una carta: { source, page }, la pagina del PDF da rileggere. undefined = nessun cambio; null = toglilo. */
export function cleanRefInput(input) {
  if (input === undefined || input === null) return input
  if (typeof input !== 'object' || Array.isArray(input)) throw new Error('ref deve essere { source, page }.')
  const source = String(input.source ?? '').trim().toLowerCase()
  if (!SOURCE_ID_RE.test(source)) throw new Error(`ref.source non valido: "${input.source}". Usa l'id di una fonte del mazzo (sources).`)
  const ref = { source }
  if (input.page !== undefined && input.page !== null) {
    const page = Number(input.page)
    if (!Number.isInteger(page) || page < 1 || page > 5000) throw new Error(`ref.page non valida: "${input.page}". È il numero della pagina del PDF, da 1.`)
    ref.page = page
  }
  return ref
}

/**
 * Scelta multipla del primo livello: { correct, wrong[] }. La giusta è la risposta in breve;
 * le sbagliate (da 2 a 5) sono verosimili e lunghe quanto la giusta. undefined = nessun cambio; null = toglila.
 */
export function cleanQuizInput(input) {
  if (input === undefined || input === null) return input
  if (typeof input !== 'object' || Array.isArray(input)) throw new Error('quiz deve essere { correct, wrong: [...] }.')
  const correct = String(input.correct ?? '').trim()
  if (!correct) throw new Error('quiz.correct è vuota: scrivi la risposta giusta in breve.')
  if (correct.length > 400) throw new Error('quiz.correct è troppo lunga (max 400 caratteri): è un\'opzione da leggere in un attimo.')
  const wrong = []
  for (const w of Array.isArray(input.wrong) ? input.wrong : []) {
    const t = String(w ?? '').trim()
    // si confrontano tenendo la punteggiatura: "SYN, ACK" e "ACK, SYN" sono opzioni diverse
    const same = (x, y) => x.toLowerCase().replace(/\s+/g, ' ') === y.toLowerCase().replace(/\s+/g, ' ')
    if (!t || t.length > 400 || same(t, correct) || wrong.some(x => same(x, t))) continue
    wrong.push(t)
  }
  if (wrong.length < 2) throw new Error('quiz.wrong deve avere almeno 2 opzioni sbagliate diverse dalla giusta (meglio 3).')
  return { correct, wrong: wrong.slice(0, 5) }
}

/** Il rimando deve puntare a una fonte del mazzo: altrimenti l'app non sa quale PDF aprire. */
function assertRefSource(deck, ref) {
  if (!ref) return
  if (!(deck.sources ?? []).some(s => s.id === ref.source)) {
    const known = (deck.sources ?? []).map(s => s.id)
    throw new Error(`La fonte "${ref.source}" non è tra quelle del mazzo${known.length ? ` (${known.join(', ')})` : ''}: aggiungila con update_deck (sources).`)
  }
}

function cleanCard(input, id) {
  const front = typeof input.front === 'string' ? input.front.trim() : ''
  if (!front) throw new Error('Ogni carta deve avere una domanda (front) non vuota.')
  const card = { id, front, back: typeof input.back === 'string' ? input.back.trim() : '' }
  const tags = cleanTags(input.tags)
  if (tags.length) card.tags = tags
  if (typeof input.source === 'string' && input.source.trim()) card.source = input.source.trim()
  if (typeof input.note === 'string' && input.note.trim()) card.note = input.note.trim()
  const image = cleanImageInput(input.image)
  if (image) card.image = image
  const ref = cleanRefInput(input.ref)
  if (ref) card.ref = ref
  const quiz = cleanQuizInput(input.quiz)
  if (quiz) card.quiz = quiz
  return card
}

export function createDeckStore(dir, opts = {}) {
  const decksDir = path.resolve(dir)
  const images = createImageStore(opts.imagesDir ?? path.join(decksDir, '..', 'public', 'images'))

  /** Le immagini incorporate (data:) diventano file; i percorsi della repo devono esistere. */
  async function settleImage(deckId, card) {
    const src = card.image?.src
    if (!src) return
    if (src.startsWith('data:')) {
      const { buf, ext } = decodeDataUrl(src)
      card.image.src = await images.save(deckId, card.id, buf, ext)
    }
    else if (isRepoSrc(src) && !(await images.exists(src))) {
      throw new Error(`L'immagine ${src} non esiste in ${images.imagesDir}. Per aggiungerne una usa attach_image.`)
    }
  }

  /** Cancella i file di immagini che nessuna carta del mazzo usa più. */
  async function dropUnused(deck, srcs) {
    const used = new Set(deck.cards.map(c => c.image?.src).filter(Boolean))
    for (const src of srcs) {
      if (src && isRepoSrc(src) && src.startsWith(`/images/${deck.id}/`) && !used.has(src)) await images.remove(src)
    }
  }

  function fileOf(id) {
    if (typeof id !== 'string' || !ID_RE.test(id)) {
      throw new Error(`Id di mazzo non valido: "${id}". Usa solo lettere minuscole, numeri e trattini (es. "reti-di-calcolatori").`)
    }
    return path.join(decksDir, `${id}.json`)
  }

  async function ids() {
    try {
      const files = await fs.readdir(decksDir)
      return files.filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).filter(id => ID_RE.test(id)).sort()
    }
    catch (e) {
      if (e.code === 'ENOENT') return []
      throw e
    }
  }

  async function read(id) {
    let raw
    try {
      raw = await fs.readFile(fileOf(id), 'utf8')
    }
    catch (e) {
      if (e.code !== 'ENOENT') throw e
      const known = await ids()
      throw new Error(`Il mazzo "${id}" non esiste. ${known.length ? `Mazzi disponibili: ${known.join(', ')}.` : 'Non ci sono ancora mazzi: creane uno con create_deck.'}`)
    }
    const deck = JSON.parse(raw)
    if (!Array.isArray(deck.cards)) deck.cards = []
    return { ...deck, id }
  }

  async function write(deck) {
    await fs.mkdir(decksDir, { recursive: true })
    const out = {
      id: deck.id,
      title: deck.title,
      ...(deck.description ? { description: deck.description } : {}),
      ...(DECK_COLORS.includes(deck.color) ? { color: deck.color } : {}),
      ...(deck.examDate && !Number.isNaN(Date.parse(deck.examDate)) ? { examDate: deck.examDate } : {}),
      ...(Array.isArray(deck.sources) && deck.sources.length ? { sources: deck.sources } : {}),
      updatedAt: new Date().toISOString(),
      cards: deck.cards,
    }
    const file = fileOf(deck.id)
    const tmp = `${file}.tmp-${process.pid}`
    await fs.writeFile(tmp, `${JSON.stringify(out, null, 2)}\n`, 'utf8')
    await fs.rename(tmp, file)
    return out
  }

  async function list() {
    const result = []
    for (const id of await ids()) {
      try {
        const deck = await read(id)
        const tags = {}
        for (const c of deck.cards) for (const t of c.tags ?? []) tags[t] = (tags[t] ?? 0) + 1
        result.push({
          id,
          title: deck.title ?? id,
          description: deck.description ?? '',
          color: deck.color ?? null,
          examDate: deck.examDate ?? null,
          cards: deck.cards.length,
          withoutAnswer: deck.cards.filter(c => !String(c.back ?? '').trim()).length,
          withNote: deck.cards.filter(c => String(c.note ?? '').trim()).length,
          withImage: deck.cards.filter(c => c.image?.src).length,
          sources: (deck.sources ?? []).map(s => s.id),
          withRef: deck.cards.filter(c => c.ref?.source).length,
          tags,
        })
      }
      catch (e) {
        result.push({ id, error: `File non leggibile: ${e.message}` })
      }
    }
    return result
  }

  async function create({ title, description, id, color, examDate, sources, cards = [] }) {
    const cleanTitle = String(title ?? '').trim()
    if (!cleanTitle) throw new Error('Serve un titolo per il mazzo.')
    const deckId = id ? String(id).trim() : slugify(cleanTitle)
    if (!deckId) throw new Error('Non riesco a ricavare un id dal titolo: passane uno con deck_id.')
    fileOf(deckId)
    if ((await ids()).includes(deckId)) {
      throw new Error(`Esiste già un mazzo con id "${deckId}". Per aggiungere carte usa add_cards, oppure scegli un altro deck_id.`)
    }
    const deck = {
      id: deckId,
      title: cleanTitle,
      description: description?.trim() || undefined,
      color: DECK_COLORS.includes(color) ? color : undefined,
      examDate: cleanExamDate(examDate) ?? undefined,
      sources: cleanSourcesInput(sources) ?? undefined,
      cards: [],
    }
    const seen = new Set()
    let skipped = 0
    for (const c of cards) {
      const key = normalizeText(c.front ?? '')
      if (seen.has(key)) {
        skipped++
        continue
      }
      seen.add(key)
      const card = cleanCard(c, newCardId())
      assertRefSource(deck, card.ref)
      await settleImage(deckId, card)
      deck.cards.push(card)
    }
    await write(deck)
    return { deck, skipped }
  }

  async function addCards(id, cards, { skipDuplicates = true } = {}) {
    const deck = await read(id)
    const seen = new Set(deck.cards.map(c => normalizeText(c.front)))
    const added = []
    const skipped = []
    for (const c of cards) {
      const key = normalizeText(c.front ?? '')
      if (skipDuplicates && seen.has(key)) {
        skipped.push(c.front)
        continue
      }
      seen.add(key)
      const card = cleanCard(c, newCardId())
      assertRefSource(deck, card.ref)
      await settleImage(id, card)
      deck.cards.push(card)
      added.push(card)
    }
    if (added.length) await write(deck)
    return { added, skipped, total: deck.cards.length }
  }

  async function updateCard(id, cardId, patch) {
    const deck = await read(id)
    const card = deck.cards.find(c => c.id === cardId)
    if (!card) throw new Error(`Nel mazzo "${id}" non c'è una carta con id "${cardId}". Usa get_deck per vedere gli id.`)
    if (patch.front !== undefined) {
      if (!String(patch.front).trim()) throw new Error('La domanda (front) non può essere vuota.')
      card.front = String(patch.front).trim()
    }
    if (patch.back !== undefined) card.back = String(patch.back).trim()
    if (patch.tags !== undefined) {
      const tags = cleanTags(patch.tags)
      if (tags.length) card.tags = tags
      else delete card.tags
    }
    if (patch.source !== undefined) {
      if (String(patch.source).trim()) card.source = String(patch.source).trim()
      else delete card.source
    }
    if (patch.note !== undefined) {
      if (String(patch.note).trim()) card.note = String(patch.note).trim()
      else delete card.note
    }
    if (patch.ref === null) delete card.ref
    else if (patch.ref !== undefined) {
      const ref = cleanRefInput(patch.ref)
      assertRefSource(deck, ref)
      card.ref = ref
    }
    if (patch.quiz === null) delete card.quiz
    else if (patch.quiz !== undefined) card.quiz = cleanQuizInput(patch.quiz)
    const old = card.image?.src
    if (patch.image === null) delete card.image
    else if (patch.image !== undefined) {
      card.image = cleanImageInput(patch.image)
      await settleImage(id, card)
    }
    await write(deck)
    if (old && old !== card.image?.src) await dropUnused(deck, [old])
    return card
  }

  /** Attacca un'immagine (file, URL o SVG) a una carta: il file va in public/images/<mazzo>/. */
  async function attachImage(id, cardId, source, { caption, side } = {}) {
    const deck = await read(id)
    const card = deck.cards.find(c => c.id === cardId)
    if (!card) throw new Error(`Nel mazzo "${id}" non c'è una carta con id "${cardId}". Usa get_deck per vedere gli id.`)
    const { buf, ext } = await images.load(source)
    const old = card.image?.src
    const src = await images.save(id, card.id, buf, ext)
    card.image = { src }
    const cap = typeof caption === 'string' ? caption.trim() : ''
    if (cap) card.image.caption = cap.slice(0, 200)
    if (side === 'front') card.image.side = 'front'
    await write(deck)
    if (old && old !== src) await dropUnused(deck, [old])
    return { card, bytes: buf.length, format: ext }
  }

  /**
   * Porta nella repo un mazzo esportato dall'app (Esporta JSON), con le immagini incluse nel file.
   * Le immagini del telefono non incluse (local:) non si possono recuperare e vengono saltate.
   */
  async function importFile(filePath, { id, replace = false } = {}) {
    if (!path.isAbsolute(filePath)) throw new Error('file_path deve essere un percorso assoluto.')
    const stat = await fs.stat(filePath).catch(() => null)
    if (!stat?.isFile()) throw new Error(`Non trovo il file ${filePath}.`)
    if (stat.size > 80 * 1024 * 1024) throw new Error('File troppo grande (massimo 80 MB).')
    let data
    try {
      data = JSON.parse(await fs.readFile(filePath, 'utf8'))
    }
    catch {
      throw new Error('Il file non è un JSON valido.')
    }
    if (data?.app === 'memora') throw new Error('Questo è un backup dell\'app, non un mazzo: dall\'app usa "Esporta JSON" nella pagina del mazzo.')
    const list = Array.isArray(data) ? data : Array.isArray(data?.cards) ? data.cards : null
    if (!list) throw new Error('Nel file non trovo un elenco di carte (cards).')
    const title = String(data.title ?? '').trim()
    const deckId = String(id ?? data.id ?? slugify(title)).trim()
    fileOf(deckId)
    const exists = (await ids()).includes(deckId)
    if (exists && !replace) throw new Error(`Esiste già il mazzo "${deckId}". Passa replace: true per sostituirlo, oppure un altro deck_id.`)
    const previous = exists ? await read(deckId) : null

    const deck = {
      id: deckId,
      title: title || previous?.title || deckId,
      description: typeof data.description === 'string' ? data.description.trim() || undefined : previous?.description,
      color: DECK_COLORS.includes(data.color) ? data.color : previous?.color,
      sources: (data.sources !== undefined ? cleanSourcesInput(data.sources) : previous?.sources) ?? undefined,
      cards: [],
    }
    const taken = new Set()
    let images_ = 0
    let skippedImages = 0
    let skippedCards = 0
    for (const raw of list) {
      if (!raw || typeof raw !== 'object' || !String(raw.front ?? '').trim()) {
        skippedCards++
        continue
      }
      const wanted = typeof raw.id === 'string' && CARD_ID_RE.test(raw.id) && !taken.has(raw.id) ? raw.id : newCardId()
      taken.add(wanted)
      const { image, ...rest } = raw
      const card = cleanCard(rest, wanted)
      if (image?.src) {
        try {
          card.image = cleanImageInput(image)
          await settleImage(deckId, card)
          images_++
        }
        catch {
          delete card.image
          skippedImages++
        }
      }
      deck.cards.push(card)
    }
    await write(deck)
    if (previous) await dropUnused(deck, previous.cards.map(c => c.image?.src))
    return { deck, images: images_, skippedImages, skippedCards, replaced: !!previous }
  }

  async function deleteCards(id, cardIds) {
    const deck = await read(id)
    const wanted = new Set(cardIds)
    const gone = deck.cards.filter(c => wanted.has(c.id))
    const deleted = gone.map(c => c.id)
    const missing = cardIds.filter(x => !deleted.includes(x))
    deck.cards = deck.cards.filter(c => !wanted.has(c.id))
    if (deleted.length) {
      await write(deck)
      await dropUnused(deck, gone.map(c => c.image?.src))
    }
    return { deleted, missing, total: deck.cards.length }
  }

  async function updateDeck(id, { title, description, color, examDate, sources }) {
    const deck = await read(id)
    const nextSources = cleanSourcesInput(sources)
    if (nextSources === null) delete deck.sources
    else if (nextSources) deck.sources = nextSources
    const exam = cleanExamDate(examDate)
    if (exam === null) delete deck.examDate
    else if (exam) deck.examDate = exam
    if (color !== undefined) {
      if (!DECK_COLORS.includes(color)) throw new Error(`Colore non valido: usa uno tra ${DECK_COLORS.join(', ')}.`)
      deck.color = color
    }
    if (title !== undefined) {
      if (!String(title).trim()) throw new Error('Il titolo non può essere vuoto.')
      deck.title = String(title).trim()
    }
    if (description !== undefined) deck.description = String(description).trim() || undefined
    return write(deck)
  }

  /**
   * Controlla un mazzo come farebbe un revisore: risposte troppo lunghe per l'orale, parole chiave mancanti,
   * doppioni, carte senza argomento o fonte, immagini mancanti o file non usati.
   */
  async function check(id) {
    const deck = await read(id)
    const issues = []
    const seen = new Map()
    const tags = {}
    for (const [i, c] of deck.cards.entries()) {
      const problems = []
      const back = String(c.back ?? '')
      const lines = back.split('\n').filter(l => l.trim()).length
      const bold = (back.match(/\*\*(?!\s)[^*]+?\*\*/g) ?? []).length
      if (!back.trim()) problems.push('senza risposta')
      else {
        if (back.length > 750 || lines > 9) problems.push(`risposta lunga (${back.length} caratteri, ${lines} righe): per un orale di 30-60 secondi accorciala o dividila in due carte`)
        if (!bold && back.length > 60) problems.push('nessuna parola chiave in **grassetto**: il foglio rosso non ha niente da coprire')
        if (bold > 12) problems.push(`${bold} parole chiave in grassetto: tieni solo quelle da dire all'esame`)
      }
      const key = normalizeText(c.front)
      if (seen.has(key)) problems.push(`stessa domanda della carta ${seen.get(key)}`)
      else seen.set(key, c.id)
      if (!c.tags?.length) problems.push('senza argomento (tags)')
      for (const t of c.tags ?? []) tags[t] = (tags[t] ?? 0) + 1
      if (!String(c.source ?? '').trim()) problems.push('senza fonte (source)')
      if (String(c.note ?? '').length > 160) problems.push('post-it lungo: un trucco per ricordare sta in una o due righe')
      if (c.image?.src && isRepoSrc(c.image.src) && !(await images.exists(c.image.src))) problems.push(`immagine mancante: ${c.image.src}`)
      if (c.ref?.source && !(deck.sources ?? []).some(s => s.id === c.ref.source)) problems.push(`rimanda alla fonte "${c.ref.source}", che il mazzo non ha (sources)`)
      if (c.quiz) {
        const longest = Math.max(...(c.quiz.wrong ?? []).map(w => String(w).length), 0)
        if (String(c.quiz.correct ?? '').length > longest * 1.4 + 10) problems.push('scelta multipla: la risposta giusta è molto più lunga delle sbagliate, si indovina dalla lunghezza')
        if ((c.quiz.wrong ?? []).length < 3) problems.push('scelta multipla con meno di 3 opzioni sbagliate')
      }
      if (problems.length) issues.push({ id: c.id, number: i + 1, front: c.front, problems })
    }
    // file di immagini del mazzo che nessuna carta usa più
    const used = new Set(deck.cards.map(c => c.image?.src).filter(Boolean))
    let unused = []
    try {
      unused = (await fs.readdir(path.join(images.imagesDir, id))).map(f => `/images/${id}/${f}`).filter(src => !used.has(src))
    }
    catch { /* nessuna cartella di immagini */ }
    return {
      deck: id,
      title: deck.title,
      cards: deck.cards.length,
      withImage: deck.cards.filter(c => c.image?.src).length,
      withNote: deck.cards.filter(c => String(c.note ?? '').trim()).length,
      examDate: deck.examDate ?? null,
      sources: (deck.sources ?? []).map(s => s.id),
      withRef: deck.cards.filter(c => c.ref?.source).length,
      withQuiz: deck.cards.filter(c => c.quiz?.correct).length,
      tags,
      issues,
      unusedImages: unused,
    }
  }

  return { decksDir, imagesDir: images.imagesDir, ids, list, read, create, addCards, updateCard, deleteCards, updateDeck, attachImage, importFile, check }
}
