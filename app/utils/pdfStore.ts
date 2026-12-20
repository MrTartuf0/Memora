/*
 * Le dispense collegate su questo dispositivo.
 * I PDF scelti da chi studia stanno in IndexedDB, in un database separato da quello delle immagini
 * (così la pulizia delle immagini non li tocca), e non escono mai dal dispositivo: niente repo, niente backup.
 */

const DB_NAME = 'memora-dispense'
const STORE = 'pdf'

export interface StoredPdf {
  /** deckId/sourceId */
  key: string
  deckId: string
  sourceId: string
  /** nome del file scelto */
  name: string
  size: number
  blob: Blob
  linkedAt: number
}

let opening: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' }).createIndex('deck', 'deckId')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => {
      opening = null
      reject(req.error)
    }
  })
  return opening
}

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(db => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const req = work(tx.objectStore(STORE))
    let result: T
    req.onsuccess = () => { result = req.result }
    tx.oncomplete = () => resolve(result)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  }))
}

export const pdfKey = (deckId: string, sourceId: string) => `${deckId}/${sourceId}`

export async function savePdf(deckId: string, sourceId: string, file: Blob, name: string) {
  const record: StoredPdf = {
    key: pdfKey(deckId, sourceId),
    deckId,
    sourceId,
    name,
    size: file.size,
    blob: file,
    linkedAt: Date.now(),
  }
  await run('readwrite', s => s.put(record))
  // il browser non deve buttarli via per fare spazio
  navigator.storage?.persist?.().catch(() => {})
}

export function loadPdf(deckId: string, sourceId: string): Promise<StoredPdf | undefined> {
  return run<StoredPdf | undefined>('readonly', s => s.get(pdfKey(deckId, sourceId)))
}

/** i PDF collegati a un mazzo, senza leggerne il contenuto */
export async function listPdfs(deckId: string): Promise<Pick<StoredPdf, 'sourceId' | 'name' | 'size'>[]> {
  const all = await run<StoredPdf[]>('readonly', s => s.index('deck').getAll(deckId))
  return all.map(({ sourceId, name, size }) => ({ sourceId, name, size }))
}

export function deletePdf(deckId: string, sourceId: string) {
  return run('readwrite', s => s.delete(pdfKey(deckId, sourceId)))
}
