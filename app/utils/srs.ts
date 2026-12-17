import type { Box, CardState, Grade, Progress } from './types'

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

const MIN_EASE = 1.3
const MAX_EASE = 3.2
const round2 = (n: number) => Math.round(n * 100) / 100

export function emptyProgress(now: number): Progress {
  return { due: now, interval: 0, ease: 2.5, reps: 0, lapses: 0, seen: 0 }
}

/**
 * Con la data dell'esame nessuna carta viene rimandata a dopo l'esame:
 * il prossimo ripasso arriva al massimo a metà del tempo che manca,
 * così ogni carta passa ancora qualche volta prima dell'esame (anche la mattina stessa).
 * Nell'ultima mezz'ora prima dell'esame non cambia più niente.
 */
export function capToDeadline(due: number, now: number, deadline?: number | null): number {
  if (!deadline) return due
  const left = deadline - now
  if (left <= 40 * MINUTE) return due
  return Math.min(due, now + Math.max(left / 2, 20 * MINUTE))
}

/**
 * Calcola il nuovo stato di una carta dopo una risposta.
 * - Di nuovo: torna tra 1 minuto (e nella sessione dopo poche carte)
 * - Difficile: 10 minuti se è in apprendimento, altrimenti intervallo ×1,2
 * - Bene: 1 giorno la prima volta, poi intervallo × facilità
 * - Facile: 3 giorni la prima volta, poi intervallo × facilità × 1,3
 * Con deadline (la data dell'esame) il ritorno non va oltre capToDeadline.
 */
export function schedule(prev: Progress | undefined, grade: Grade, now = Date.now(), deadline?: number | null): Progress {
  const p: Progress = { ...(prev ?? emptyProgress(now)) }
  const learning = p.interval < 1
  p.seen += 1
  p.last = now
  p.lastGrade = grade

  switch (grade) {
    case 1:
      if (!learning) p.lapses += 1
      p.reps = 0
      p.interval = 0
      p.ease = Math.max(MIN_EASE, p.ease - 0.2)
      p.due = now + MINUTE
      break
    case 2:
      p.ease = Math.max(MIN_EASE, p.ease - 0.15)
      if (learning) {
        p.interval = 0
        p.due = now + 10 * MINUTE
      }
      else {
        p.interval = round2(Math.max(1, p.interval * 1.2))
        p.due = now + p.interval * DAY
      }
      break
    case 3:
      p.interval = learning ? 1 : round2(Math.max(p.interval + 1, p.interval * p.ease))
      p.reps += 1
      p.due = now + p.interval * DAY
      break
    case 4:
      p.ease = Math.min(MAX_EASE, p.ease + 0.15)
      p.interval = learning ? 3 : round2(Math.max(p.interval + 2, p.interval * p.ease * 1.3))
      p.reps += 1
      p.due = now + p.interval * DAY
      break
  }
  p.due = capToDeadline(p.due, now, deadline)
  return p
}

/** Fra quanto tornerebbe la carta per ogni risposta (per i suggerimenti sotto i pulsanti). */
export function previewIntervals(prev: Progress | undefined, now = Date.now(), deadline?: number | null): Record<Grade, number> {
  return {
    1: schedule(prev, 1, now, deadline).due - now,
    2: schedule(prev, 2, now, deadline).due - now,
    3: schedule(prev, 3, now, deadline).due - now,
    4: schedule(prev, 4, now, deadline).due - now,
  }
}

export function formatInterval(ms: number): string {
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / MINUTE))} min`
  if (ms < DAY) return `${Math.round(ms / HOUR)} h`
  const days = ms / DAY
  if (days < 30) return `${Math.round(days)} g`
  if (days < 365) return `${Math.round(days / 30)} mesi`
  return `${Math.round(days / 365)} anni`
}

export function cardState(p: Progress | undefined, now = Date.now()): CardState {
  if (!p) return 'new'
  if (p.due <= now) return 'due'
  return p.interval < 1 ? 'learning' : 'learned'
}

/** Mescola una copia dell'array (Fisher–Yates). */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

/**
 * Scomparto dello schedario (metodo Leitner) in base all'intervallo:
 * le carte avanzano di uno scomparto ogni volta che le sai e tornano nel primo quando le sbagli.
 */
export function boxOf(p: Progress | undefined): Box {
  if (!p) return 0
  if (p.interval < 1) return 1
  if (p.interval < 3) return 2
  if (p.interval < 8) return 3
  if (p.interval < 21) return 4
  return 5
}

export const BOX_HINTS: Record<Box, string> = {
  0: 'mai viste',
  1: 'da rivedere presto',
  2: 'tornano in 1-2 giorni',
  3: 'tornano in pochi giorni',
  4: 'tornano in 1-3 settimane',
  5: 'tornano più avanti',
}
