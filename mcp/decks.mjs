// Lettura e scrittura dei mazzi in decks/<id>.json (stesso formato usato dall'app).
import { promises as fs } from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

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

function cleanCard(input, id) {
  const front = typeof input.front === 'string' ? input.front.trim() : ''
  if (!front) throw new Error('Ogni carta deve avere una domanda (front) non vuota.')
  const card = { id, front, back: typeof input.back === 'string' ? input.back.trim() : '' }
  const tags = cleanTags(input.tags)
  if (tags.length) card.tags = tags
  if (typeof input.source === 'string' && input.source.trim()) card.source = input.source.trim()
  if (typeof input.note === 'string' && input.note.trim()) card.note = input.note.trim()
  return card
}

export function createDeckStore(dir) {
  const decksDir = path.resolve(dir)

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
          cards: deck.cards.length,
          withoutAnswer: deck.cards.filter(c => !String(c.back ?? '').trim()).length,
          withNote: deck.cards.filter(c => String(c.note ?? '').trim()).length,
          tags,
        })
      }
      catch (e) {
        result.push({ id, error: `File non leggibile: ${e.message}` })
      }
    }
    return result
  }

  async function create({ title, description, id, color, cards = [] }) {
    const cleanTitle = String(title ?? '').trim()
    if (!cleanTitle) throw new Error('Serve un titolo per il mazzo.')
    const deckId = id ? String(id).trim() : slugify(cleanTitle)
    if (!deckId) throw new Error('Non riesco a ricavare un id dal titolo: passane uno con deck_id.')
    fileOf(deckId)
    if ((await ids()).includes(deckId)) {
      throw new Error(`Esiste già un mazzo con id "${deckId}". Per aggiungere carte usa add_cards, oppure scegli un altro deck_id.`)
    }
    const deck = { id: deckId, title: cleanTitle, description: description?.trim() || undefined, color: DECK_COLORS.includes(color) ? color : undefined, cards: [] }
    const seen = new Set()
    let skipped = 0
    for (const c of cards) {
      const key = normalizeText(c.front ?? '')
      if (seen.has(key)) {
        skipped++
        continue
      }
      seen.add(key)
      deck.cards.push(cleanCard(c, newCardId()))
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
    await write(deck)
    return card
  }

  async function deleteCards(id, cardIds) {
    const deck = await read(id)
    const wanted = new Set(cardIds)
    const deleted = deck.cards.filter(c => wanted.has(c.id)).map(c => c.id)
    const missing = cardIds.filter(x => !deleted.includes(x))
    deck.cards = deck.cards.filter(c => !wanted.has(c.id))
    if (deleted.length) await write(deck)
    return { deleted, missing, total: deck.cards.length }
  }

  async function updateDeck(id, { title, description, color }) {
    const deck = await read(id)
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

  return { decksDir, ids, list, read, create, addCards, updateCard, deleteCards, updateDeck }
}
