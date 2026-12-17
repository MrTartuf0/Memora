import type { CardImage } from './types'

/*
 * Regole sulle immagini delle carte, uguali per app, import e test.
 * Sono ammessi solo indirizzi noti: niente javascript:, niente http in chiaro, niente percorsi con "..".
 */

const LOCAL = /^local:[a-z0-9][a-z0-9-]{5,63}$/
const REPO = /^\/images\/[\w-]+(?:\/[\w.-]+)+$/
const WEB = /^https:\/\/[^\s"'<>\\]+$/
const DATA = /^data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/

/** Un'immagine nella repo (public/images/...) */
export function isRepoImage(src: string): boolean {
  return REPO.test(src) && !src.split('/').includes('..')
}

/** data: è accettato solo all'import, poi l'immagine viene salvata sul dispositivo */
export function isSafeImageSrc(src: string, opts: { allowData?: boolean } = {}): boolean {
  if (LOCAL.test(src) || WEB.test(src) || isRepoImage(src)) return true
  return !!opts.allowData && DATA.test(src)
}

export function isLocalImage(src: string | undefined): src is string {
  return !!src && LOCAL.test(src)
}

export function localImageId(src: string): string {
  return src.slice('local:'.length)
}

/** Ripulisce un'immagine arrivata da un file o da un LLM: accetta anche una stringa con il solo indirizzo. */
export function cleanImage(raw: unknown, opts: { allowData?: boolean } = {}): CardImage | undefined {
  const obj = typeof raw === 'string' ? { src: raw } : raw
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return undefined
  const o = obj as Record<string, unknown>
  const src = typeof o.src === 'string' ? o.src.trim() : ''
  if (!isSafeImageSrc(src, opts)) return undefined
  const image: CardImage = { src }
  const caption = typeof o.caption === 'string' ? o.caption.trim() : typeof o.didascalia === 'string' ? o.didascalia.trim() : ''
  if (caption) image.caption = caption.slice(0, 200)
  if (o.side === 'front' || o.side === 'fronte') image.side = 'front'
  return image
}

/** Lato in cui sta l'immagine (il retro se non è indicato). */
export function imageSide(image: CardImage | undefined): 'front' | 'back' | null {
  if (!image) return null
  return image.side === 'front' ? 'front' : 'back'
}
