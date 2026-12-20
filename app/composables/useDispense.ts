import type { DeckSource, SourceRef } from '~/utils/types'
import { matchSource } from '~/utils/sources'
import { deletePdf, listPdfs, loadPdf, pdfKey, savePdf } from '~/utils/pdfStore'

/*
 * Le dispense collegate a un mazzo su questo dispositivo, e l'apertura del PDF alla pagina giusta.
 * Gli indirizzi dei PDF si preparano prima (preload), così il tocco su "pag. 12" apre subito la scheda:
 * dopo un'attesa il browser potrebbe bloccarla come finestra non richiesta.
 */

type Linked = Record<string, { name: string, size: number }>

const linkedByDeck = reactive<Record<string, Linked>>({})
const urls = new Map<string, string>()

async function refresh(deckId: string) {
  try {
    const list = await listPdfs(deckId)
    linkedByDeck[deckId] = Object.fromEntries(list.map(p => [p.sourceId, { name: p.name, size: p.size }]))
  }
  catch {
    linkedByDeck[deckId] = {}
  }
}

async function ensureUrl(deckId: string, sourceId: string): Promise<string | undefined> {
  const key = pdfKey(deckId, sourceId)
  const ready = urls.get(key)
  if (ready) return ready
  const stored = await loadPdf(deckId, sourceId).catch(() => undefined)
  if (!stored) return undefined
  const url = URL.createObjectURL(stored.blob.type === 'application/pdf' ? stored.blob : new Blob([stored.blob], { type: 'application/pdf' }))
  urls.set(key, url)
  return url
}

function dropUrl(deckId: string, sourceId: string) {
  const key = pdfKey(deckId, sourceId)
  const url = urls.get(key)
  if (url) URL.revokeObjectURL(url)
  urls.delete(key)
}

const withPage = (url: string, page?: number) => (page ? `${url}#page=${page}` : url)

export function useDispense() {
  /** fonti del mazzo collegate su questo dispositivo */
  function linked(deckId: string): Linked {
    return linkedByDeck[deckId] ?? {}
  }

  /** legge l'elenco e prepara gli indirizzi dei PDF già collegati */
  async function preload(deckId: string) {
    await refresh(deckId)
    await Promise.all(Object.keys(linked(deckId)).map(id => ensureUrl(deckId, id)))
  }

  /**
   * Collega i PDF scelti alle fonti del mazzo, riconoscendoli dal nome del file.
   * Con only, un solo PDF va a quella fonte qualunque sia il suo nome.
   */
  async function link(deckId: string, sources: DeckSource[], files: File[], only?: string) {
    const done: DeckSource[] = []
    const unmatched: string[] = []
    for (const file of files) {
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
      const source = only ? sources.find(s => s.id === only) : matchSource(file.name, sources)
      if (!isPdf || !source) {
        unmatched.push(file.name)
        continue
      }
      dropUrl(deckId, source.id)
      await savePdf(deckId, source.id, file, file.name)
      if (!done.includes(source)) done.push(source)
    }
    await preload(deckId)
    return { linked: done, unmatched }
  }

  async function unlink(deckId: string, sourceId: string) {
    dropUrl(deckId, sourceId)
    await deletePdf(deckId, sourceId).catch(() => {})
    await refresh(deckId)
  }

  /**
   * Apre il PDF alla pagina del rimando. Va chiamata dentro il tocco dell'utente.
   * opened = aperto; missing = il PDF non è su questo dispositivo; blocked = il browser ha bloccato la scheda.
   */
  function open(deckId: string, ref: SourceRef): 'opened' | 'missing' | 'blocked' {
    if (!linked(deckId)[ref.source]) return 'missing'
    const url = urls.get(pdfKey(deckId, ref.source))
    if (url) return window.open(withPage(url, ref.page), '_blank') ? 'opened' : 'blocked'
    // collegato ma non ancora pronto: apro la scheda subito e la riempio appena il PDF è letto
    const tab = window.open('', '_blank')
    if (!tab) return 'blocked'
    void ensureUrl(deckId, ref.source).then((ready) => {
      if (ready) tab.location.href = withPage(ready, ref.page)
      else tab.close()
    })
    return 'opened'
  }

  return { linked, preload, link, unlink, open }
}
