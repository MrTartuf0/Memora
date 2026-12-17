import { isLocalImage, localImageId } from './images'

/*
 * Immagini salvate sul dispositivo.
 * Stanno in IndexedDB (localStorage è troppo piccolo per le foto): le carte tengono solo "local:<id>".
 * Le foto vengono ridotte prima di salvarle, così un telefono ne tiene centinaia senza problemi.
 */

const DB_NAME = 'memora'
const STORE = 'images'
const MAX_SIDE = 1800
const QUALITY = 0.86

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB non disponibile'))
        return
      }
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE)
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error ?? new Error('IndexedDB non disponibile'))
      req.onblocked = () => reject(new Error('IndexedDB bloccato da un\'altra scheda'))
    })
    dbPromise.catch(() => { dbPromise = null })
  }
  return dbPromise
}

function request<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(db => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const req = run(tx.objectStore(STORE))
    tx.oncomplete = () => resolve(req.result)
    tx.onerror = () => reject(tx.error ?? req.error)
    tx.onabort = () => reject(tx.error ?? new Error('Salvataggio annullato'))
  }))
}

export function newImageId(): string {
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  return `img-${Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')}`
}

// immagini salvate in questa visita e non ancora attaccate a una carta (editor aperto, import in corso):
// la pulizia delle immagini inutilizzate non le tocca
const fresh = new Set<string>()
export function isFreshImage(id: string): boolean {
  return fresh.has(id)
}

/** Salva un'immagine e restituisce l'indirizzo da mettere nella carta (local:<id>). */
export async function saveImageBlob(blob: Blob, id = newImageId()): Promise<string> {
  fresh.add(id)
  await request('readwrite', store => store.put(blob, id))
  // chiede al browser di non cancellare i dati quando manca spazio (se lo concede)
  navigator.storage?.persist?.().catch(() => {})
  return `local:${id}`
}

export function loadImageBlob(id: string): Promise<Blob | undefined> {
  return request<Blob | undefined>('readonly', store => store.get(id) as IDBRequest<Blob | undefined>)
}

export async function listImageIds(): Promise<string[]> {
  const keys = await request<IDBValidKey[]>('readonly', store => store.getAllKeys())
  return keys.filter((k): k is string => typeof k === 'string')
}

export async function deleteImageBlobs(ids: string[]): Promise<void> {
  if (!ids.length) return
  await openDb().then(db => new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    for (const id of ids) tx.objectStore(STORE).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  }))
  for (const id of ids) forgetImageUrl(id)
}

export async function clearImageBlobs(): Promise<void> {
  await request('readwrite', store => store.clear())
  for (const id of [...urlCache.keys()]) forgetImageUrl(id)
}

// ---------- indirizzi da mostrare nella pagina ----------

const urlCache = new Map<string, string>()

/** Indirizzo da usare in <img>: per le immagini del dispositivo crea un blob: URL (una volta sola). */
export async function resolveImageSrc(src: string): Promise<string | null> {
  if (!isLocalImage(src)) return src
  const id = localImageId(src)
  const hit = urlCache.get(id)
  if (hit) return hit
  try {
    const blob = await loadImageBlob(id)
    if (!blob) return null
    const url = URL.createObjectURL(blob)
    urlCache.set(id, url)
    return url
  }
  catch {
    return null
  }
}

function forgetImageUrl(id: string) {
  const url = urlCache.get(id)
  if (url) URL.revokeObjectURL(url)
  urlCache.delete(id)
}

// ---------- conversioni ----------

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Immagine non leggibile'))
    img.src = url
  })
}

/**
 * Riduce una foto o uno screenshot a una JPEG di al massimo 1800 px per lato.
 * Lo sfondo trasparente diventa bianco, come una stampa.
 */
export async function compressImage(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    const w0 = img.naturalWidth
    const h0 = img.naturalHeight
    if (!w0 || !h0) throw new Error('Immagine vuota')
    const scale = Math.min(1, MAX_SIDE / Math.max(w0, h0))
    const w = Math.max(1, Math.round(w0 * scale))
    const h = Math.max(1, Math.round(h0 * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas non disponibile')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    const out = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', QUALITY))
    if (!out) throw new Error('Conversione non riuscita')
    // una JPEG piccola già pronta resta com'è
    if (scale === 1 && file.type === 'image/jpeg' && file.size <= out.size) return file
    return out
  }
  finally {
    URL.revokeObjectURL(url)
  }
}

/** Foto scelta dal telefono → immagine salvata sul dispositivo. */
export async function storeImageFile(file: Blob): Promise<string> {
  if (file.type && !file.type.startsWith('image/')) throw new Error('Il file non è un\'immagine')
  return saveImageBlob(await compressImage(file))
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',')
  const type = dataUrl.slice(5, dataUrl.indexOf(';'))
  const bin = atob(dataUrl.slice(comma + 1))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type })
}

/** Le immagini incluse in un file importato (data:...) diventano immagini del dispositivo. */
export async function materializeImages<T extends { image?: { src: string } }>(cards: T[]): Promise<{ cards: T[], saved: number, failed: number }> {
  let saved = 0
  let failed = 0
  const out: T[] = []
  for (const card of cards) {
    const src = card.image?.src
    if (!src?.startsWith('data:')) {
      out.push(card)
      continue
    }
    try {
      const local = await saveImageBlob(dataUrlToBlob(src))
      out.push({ ...card, image: { ...card.image, src: local } })
      saved++
    }
    catch {
      const { image: _dropped, ...rest } = card
      out.push(rest as T)
      failed++
    }
  }
  return { cards: out, saved, failed }
}
