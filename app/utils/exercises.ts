import type { CardData, CardQuiz, Progress } from './types'
import { plainText } from './markdown.ts'
import { shuffle } from './srs.ts'

/*
 * Gli esercizi a livelli, dal più facile al più difficile:
 * 1. riconosci la risposta tra quattro (scelta multipla);
 * 2. completa le parole chiave, o metti in ordine le fasi;
 * 3. ricordala tutta (la flashcard).
 * Funzioni pure: le pagine le usano per costruire la lezione.
 */

export interface ChoiceOption {
  text: string
  correct: boolean
}

export const LESSON_SIZE = 8

const KEYWORD = /\*\*(?!\s)([^*]+?)\*\*|__(?!\s)([^_]+?)__/g

/** le parole chiave (in grassetto) della risposta, nell'ordine in cui compaiono */
export function keywordsOf(markdown: string): string[] {
  return [...markdown.matchAll(KEYWORD)].map(m => (m[1] ?? m[2] ?? '').trim()).filter(Boolean)
}

const norm = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036F]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

export function sameWord(a: string, b: string) {
  return norm(a) === norm(b)
}

/** la prima frase della risposta, per le opzioni ricavate dalle altre carte */
function gist(markdown: string, max = 140): string {
  const text = plainText(markdown).replace(/\s+/g, ' ').trim()
  const first = text.split(/(?<=[.!?])\s/)[0] ?? text
  return first.length > max ? `${first.slice(0, max - 1).trimEnd()}…` : first
}

export function cleanQuiz(raw: unknown): CardQuiz | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const o = raw as Record<string, unknown>
  const correct = typeof o.correct === 'string' ? o.correct.trim().slice(0, 400) : ''
  const wrong: string[] = []
  for (const w of Array.isArray(o.wrong) ? o.wrong : []) {
    const t = typeof w === 'string' ? w.trim().slice(0, 400) : ''
    if (t && !sameWord(t, correct) && !wrong.some(x => sameWord(x, t))) wrong.push(t)
  }
  wrong.splice(5)
  if (!correct || !wrong.length) return undefined
  return { correct, wrong }
}

/**
 * Le opzioni della scelta multipla, mescolate: quelle scritte per la carta (quiz) se ci sono,
 * altrimenti la prima frase della sua risposta contro quelle di altre carte dello stesso argomento.
 */
export function choiceOptions(card: CardData, deck: CardData[], random: () => number = Math.random): ChoiceOption[] {
  if (card.quiz) {
    const wrong = shuffle(card.quiz.wrong, random).slice(0, 3)
    return shuffle([{ text: card.quiz.correct, correct: true }, ...wrong.map(text => ({ text, correct: false }))], random)
  }
  const correct = gist(card.back)
  const tags = new Set(card.tags ?? [])
  const others = shuffle(deck.filter(c => c.id !== card.id && c.back.trim()), random)
    .sort((a, b) => Number((b.tags ?? []).some(t => tags.has(t))) - Number((a.tags ?? []).some(t => tags.has(t))))
  const wrong: string[] = []
  for (const c of others) {
    const g = gist(c.back)
    if (g && !sameWord(g, correct) && !wrong.some(w => sameWord(w, g))) wrong.push(g)
    if (wrong.length === 3) break
  }
  return shuffle([{ text: correct, correct: true }, ...wrong.map(text => ({ text, correct: false }))], random)
}

/** le voci di un elenco numerato nella risposta (1. … 2. … 3. …), almeno tre: si possono mettere in ordine */
export function sequenceOf(markdown: string): string[] | null {
  const items = markdown
    .split('\n')
    .map(line => /^\s*\d+[.)]\s+(.+)$/.exec(line)?.[1]?.trim())
    .filter((s): s is string => !!s)
  if (items.length < 3) return null
  // per ordinare bastano i nomi: la parola chiave all'inizio della voce, se c'è
  return items.map((item) => {
    const lead = /^\*\*([^*]+)\*\*/.exec(item)?.[1]
    return (lead ?? plainText(item)).replace(/[:.]\s*$/, '').trim()
  })
}

export interface Cloze {
  /** indici delle parole chiave (nell'ordine di keywordsOf) da nascondere */
  hidden: number[]
  /** le parole tra cui scegliere: quelle nascoste più qualche intrusa, mescolate */
  bank: string[]
}

/** completa le parole: nasconde fino a 4 parole chiave e aggiunge 2-3 intruse prese da altre carte dello stesso argomento */
export function clozeOf(card: CardData, deck: CardData[], random: () => number = Math.random): Cloze | null {
  const words = keywordsOf(card.back)
  if (!words.length) return null
  // le parole chiave lunghe (frasi intere, comandi) sono difficili da scegliere: si preferiscono quelle brevi
  const candidates = words.map((w, i) => ({ w, i })).filter(({ w }) => w.length <= 48 && !/[`]/.test(w))
  const pool = candidates.length ? candidates : words.map((w, i) => ({ w, i }))
  const hidden = shuffle(pool, random).slice(0, 4).map(x => x.i).sort((a, b) => a - b)
  const hiddenWords = hidden.map(i => words[i]!)
  const tags = new Set(card.tags ?? [])
  const intruders: string[] = []
  const others = shuffle(deck.filter(c => c.id !== card.id), random)
    .sort((a, b) => Number((b.tags ?? []).some(t => tags.has(t))) - Number((a.tags ?? []).some(t => tags.has(t))))
  for (const c of others) {
    for (const w of shuffle(keywordsOf(c.back), random)) {
      if (w.length > 48 || words.some(x => sameWord(x, w)) || intruders.some(x => sameWord(x, w))) continue
      intruders.push(w)
      break
    }
    if (intruders.length >= (hidden.length <= 2 ? 3 : 2)) break
  }
  return { hidden, bank: shuffle([...hiddenWords, ...intruders], random) }
}

/**
 * Le carte della prossima lezione: prima le nuove (nell'ordine del mazzo), poi quelle che l'ultima volta
 * sono andate male, dalla più vecchia.
 */
export function lessonCards(cards: CardData[], progressOf: (id: string) => Progress | undefined, size = LESSON_SIZE): CardData[] {
  const fresh = cards.filter(c => !progressOf(c.id))
  const weak = cards
    .filter((c) => {
      const p = progressOf(c.id)
      return !!p && (p.lastGrade ?? 3) <= 2
    })
    .sort((a, b) => (progressOf(a.id)?.last ?? 0) - (progressOf(b.id)?.last ?? 0))
  return [...fresh, ...weak].slice(0, size)
}
