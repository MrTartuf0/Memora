/** Una carta così come sta nei file JSON di decks/ (e come la scrive il server MCP). */
export interface CardData {
  id: string
  /** Domanda (markdown) */
  front: string
  /** Risposta (markdown: **grassetto** = evidenziato, `codice`, elenchi) */
  back: string
  tags?: string[]
  /** Da dove viene la risposta, es. "Dispensa 6, p. 12" */
  source?: string
  /** Post-it attaccato alla carta: un trucco per ricordare, scritto a mano */
  note?: string
}

/** Colore del cartoncino di un mazzo */
export type DeckColor = 'yellow' | 'pink' | 'blue' | 'green' | 'orange' | 'lilac' | 'white'

export const DECK_COLORS: DeckColor[] = ['orange', 'green', 'pink', 'yellow', 'lilac', 'blue', 'white']

export const DECK_COLOR_LABELS: Record<DeckColor, string> = {
  yellow: 'Giallo',
  pink: 'Rosa',
  blue: 'Azzurro',
  green: 'Verde',
  orange: 'Arancio',
  lilac: 'Lilla',
  white: 'Bianco',
}

/** Formato di un file in decks/<id>.json */
export interface DeckFile {
  id: string
  title: string
  description?: string
  color?: DeckColor
  updatedAt?: string
  cards: CardData[]
}

/** Mazzo pronto per l'interfaccia: unione del file della repo e delle modifiche locali. */
export interface Deck extends DeckFile {
  /** colore effettivo: quello scelto o uno assegnato in base all'id */
  color: DeckColor
  /** repo = arriva da decks/ (sola lettura, le modifiche restano sul dispositivo); local = creato nell'app */
  origin: 'repo' | 'local'
  /** true se un mazzo della repo ha modifiche fatte sul dispositivo */
  modified: boolean
  /** tutti i tag usati dalle carte, in ordine di apparizione */
  tags: string[]
}

/** Modifiche locali a un mazzo della repo: il file originale non viene mai toccato. */
export interface Overlay {
  meta?: { title?: string, description?: string, color?: DeckColor }
  edited: Record<string, Partial<Omit<CardData, 'id'>>>
  added: CardData[]
  deleted: string[]
}

/** 1 = Di nuovo, 2 = Difficile, 3 = Bene, 4 = Facile */
export type Grade = 1 | 2 | 3 | 4

/** Stato di ripetizione spaziata di una carta (variante semplificata di SM-2). */
export interface Progress {
  /** prossima revisione (ms) */
  due: number
  /** intervallo attuale in giorni (0 = in apprendimento) */
  interval: number
  ease: number
  /** risposte corrette di fila */
  reps: number
  /** volte dimenticata dopo averla imparata */
  lapses: number
  /** revisioni totali */
  seen: number
  last?: number
  lastGrade?: Grade
}

export interface Settings {
  /** carte nuove per sessione di studio */
  newPerSession: number
  /** domande estratte nella simulazione orale */
  examCount: number
  /** data e ora dell'esame per mazzo (ISO), mostrata sul post-it della scrivania */
  exams: Record<string, string>
}

/** Scomparto dello schedario: 0 = carte nuove, fuori dalla scatola; 1-5 = scomparti */
export type Box = 0 | 1 | 2 | 3 | 4 | 5

export type CardState = 'new' | 'due' | 'learning' | 'learned'

export type StudyMode = 'srs' | 'all' | 'hard' | 'retry'
