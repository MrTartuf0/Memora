/** Giorni di calendario tra oggi e una data (0 = oggi, 1 = domani). */
export function daysUntil(date: Date, now = new Date()): number {
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const b = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  return Math.round((b - a) / 86_400_000)
}

export function countdown(date: Date, now = new Date()): string {
  const d = daysUntil(date, now)
  if (d < 0) return 'passato'
  if (d === 0) return 'oggi'
  if (d === 1) return 'domani'
  return `tra ${d} giorni`
}

/** "lun 21 dic, 15:00" */
export function formatExamDate(date: Date): string {
  const day = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }).format(date)
  const time = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' }).format(date)
  return `${day}, ${time}`
}

/** Valore per <input type="datetime-local"> nell'ora locale. */
export function toLocalInput(iso: string | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
