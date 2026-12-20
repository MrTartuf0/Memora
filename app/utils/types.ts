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
  /** Dove rileggere l'argomento: una fonte del mazzo e la pagina del PDF */
  ref?: SourceRef
  /** Scelta multipla del primo livello: la risposta giusta in breve e 3 sbagliate verosimili */
  quiz?: CardQuiz
  /** Post-it attaccato alla carta: un trucco per ricordare, scritto a mano */
  note?: string
  /** Immagine fissata sulla carta: uno schema, una foto, uno screenshot di una slide */
  image?: CardImage
}

/** Scelta multipla di una carta: opzioni brevi e simili tra loro, così non si indovina dalla lunghezza */
export interface CardQuiz {
  correct: string
  wrong: string[]
}

/** Una fonte del mazzo (dispensa, slide). Nella repo ci sono titolo e nome del file; il PDF resta sul dispositivo. */
export interface DeckSource {
  /** breve e stabile, es. "dispensa-6" */
  id: string
  /** come appare sulla carta, es. "Dispensa 6 – Digital Forensic" */
  title: string
  /** nome del file PDF, per riconoscerlo quando lo colleghi sul dispositivo */
  file?: string
}

/** Rimando a una fonte del mazzo: page è la pagina del PDF (quella del lettore, non il numero stampato) */
export interface SourceRef {
  source: string
  page?: number
}

/** Immagine di una carta. Sulla carta appare come una stampa fissata con lo scotch. */
export interface CardImage {
  /**
   * Da dove arriva:
   * - local:<id> = salvata su questo dispositivo (IndexedDB)
   * - /images/... = file nella cartella public/images della repo
   * - https://... = sul web
   */
  src: string
  /** Didascalia scritta a mano sotto la stampa */
  caption?: string
  /** back = sul retro con la risposta (predefinito); front = sul fronte, come indizio */
  side?: 'front' | 'back'
}

/** Modifica a una carta. "" e null tolgono un campo (servono a togliere anche quelli dei mazzi della repo). */
export type CardPatch = Partial<Omit<CardData, 'id' | 'image' | 'ref' | 'quiz'>> & { image?: CardImage | null, ref?: SourceRef | null }

/** Quello che l'editor di una carta restituisce quando salvi */
export interface CardEditorPatch {
  front: string
  back: string
  tags: string[]
  source: string
  note: string
  image: CardImage | null
  ref: SourceRef | null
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
  /** data dell'esame proposta dal mazzo (ISO): vale su ogni dispositivo finché non la cambi nell'app */
  examDate?: string
  /** dispense e slide da cui vengono le risposte: le carte ci rimandano con ref */
  sources?: DeckSource[]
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
  edited: Record<string, CardPatch>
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
  /** data e ora dell'esame per mazzo (ISO), scelta su questo dispositivo; "" = nessun esame anche se il mazzo ne indica uno */
  exams: Record<string, string>
  /** foglio rosso sulle risposte: copre le parole chiave finché non lo togli */
  redSheet: boolean
  /** dopo ogni voto un segno a penna rossa sulla carta e, per le risposte giuste, i coriandoli */
  effects: boolean
  /** coriandoli anche quando il dispositivo chiede di ridurre il movimento (di solito si rispetta la richiesta) */
  motionAnyway: boolean
  /** vibrazione a ogni voto (dove il telefono la permette) */
  haptics: boolean
  /** suoni a ogni voto: spenti di partenza, per chi studia in biblioteca */
  sounds: boolean
  /** nella simulazione orale il professore legge la domanda ad alta voce */
  professor: boolean
  /** voce scelta per il professore (voiceURI della sintesi vocale); "" = la sceglie l'app */
  voiceURI: string
}

/** Scomparto dello schedario: 0 = carte nuove, fuori dalla scatola; 1-5 = scomparti */
export type Box = 0 | 1 | 2 | 3 | 4 | 5

export type CardState = 'new' | 'due' | 'learning' | 'learned'

export type StudyMode = 'srs' | 'all' | 'hard' | 'retry'
