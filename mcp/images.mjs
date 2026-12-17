// Immagini delle carte: file in public/images/<id-mazzo>/ (Netlify le pubblica insieme all'app).
import { promises as fs } from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024
const MAX_SVG_BYTES = 600 * 1024

const REPO_SRC = /^\/images\/[\w-]+(?:\/[\w.-]+)+$/
const WEB_SRC = /^https:\/\/[^\s"'<>\\]+$/
export const DATA_SRC = /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,([A-Za-z0-9+/]+={0,2})$/

const EXT_OF_DATA = { 'png': 'png', 'jpeg': 'jpg', 'webp': 'webp', 'gif': 'gif', 'svg+xml': 'svg' }

export function isRepoSrc(src) {
  return typeof src === 'string' && REPO_SRC.test(src) && !src.split('/').includes('..')
}

export function isWebSrc(src) {
  return typeof src === 'string' && WEB_SRC.test(src)
}

/** Riconosce il formato dai primi byte, non dal nome del file. */
export function sniffImage(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'png'
  if (buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'jpg'
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp'
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString('ascii'))) return 'gif'
  const head = buf.subarray(0, 2048).toString('utf8').replace(/^\uFEFF/, '').trimStart()
  if (/^(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'svg'
  return null
}

/**
 * Uno schema SVG viene accettato solo se è un disegno e basta:
 * niente script, gestori di eventi, contenuti HTML incorporati o riferimenti a risorse esterne.
 */
export function checkSvg(text) {
  if (Buffer.byteLength(text) > MAX_SVG_BYTES) throw new Error('SVG troppo grande (massimo 600 KB).')
  const rules = [
    [/<script\b/i, 'contiene uno script'],
    [/\son[a-z]+\s*=/i, 'contiene gestori di eventi (onclick, onload...)'],
    [/<foreignObject\b/i, 'contiene foreignObject'],
    [/<(?:iframe|embed|object|audio|video|image)\b/i, 'incorpora altri contenuti (usa solo forme e testo)'],
    [/javascript:/i, 'contiene javascript:'],
    [/(?:xlink:)?href\s*=\s*["']\s*(?!#)/i, 'contiene collegamenti a risorse esterne (sono ammessi solo riferimenti interni come href="#freccia")'],
    [/@import|url\(\s*(?!["']?#)/i, 'carica risorse esterne dal CSS'],
    [/<!ENTITY/i, 'contiene entità XML'],
  ]
  for (const [re, why] of rules) if (re.test(text)) throw new Error(`SVG rifiutato: ${why}.`)
  if (!/<svg[\s>]/i.test(text) || !/<\/svg>\s*$/i.test(text.trim())) throw new Error('SVG non valido: deve iniziare con <svg ...> e finire con </svg>.')
}

function checkBuffer(buf, label) {
  if (!buf.length) throw new Error(`${label}: file vuoto.`)
  if (buf.length > MAX_IMAGE_BYTES) throw new Error(`${label}: immagine troppo grande (${(buf.length / 1048576).toFixed(1)} MB, massimo 3 MB).`)
  const ext = sniffImage(buf)
  if (!ext) throw new Error(`${label}: non è un'immagine PNG, JPEG, WebP, GIF o SVG.`)
  if (ext === 'svg') checkSvg(buf.toString('utf8'))
  return ext
}

export function decodeDataUrl(src) {
  const m = DATA_SRC.exec(src)
  if (!m) throw new Error('Immagine data: non valida.')
  const buf = Buffer.from(m[2], 'base64')
  const ext = checkBuffer(buf, 'Immagine incorporata')
  if (EXT_OF_DATA[m[1]] !== ext) throw new Error('Immagine incorporata: il formato dichiarato non corrisponde al contenuto.')
  return { buf, ext }
}

export function createImageStore(dir) {
  const imagesDir = path.resolve(dir)

  function fileOfSrc(src) {
    if (!isRepoSrc(src)) return null
    const file = path.resolve(imagesDir, ...src.split('/').slice(2))
    return file.startsWith(imagesDir + path.sep) ? file : null
  }

  async function exists(src) {
    const file = fileOfSrc(src)
    if (!file) return false
    try {
      return (await fs.stat(file)).isFile()
    }
    catch {
      return false
    }
  }

  /** Salva i byte come public/images/<mazzo>/<carta>-<hash>.<ext> e restituisce /images/... */
  async function save(deckId, cardId, buf, ext) {
    const safeCard = String(cardId).replace(/[^\w-]/g, '').slice(0, 64) || 'carta'
    const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8)
    const name = `${safeCard}-${hash}.${ext}`
    const folder = path.join(imagesDir, deckId)
    await fs.mkdir(folder, { recursive: true })
    await fs.writeFile(path.join(folder, name), buf)
    return `/images/${deckId}/${name}`
  }

  async function remove(src) {
    const file = fileOfSrc(src)
    if (!file) return false
    try {
      await fs.unlink(file)
      return true
    }
    catch {
      return false
    }
  }

  /** Legge un'immagine da un file del computer, da un indirizzo https o da un SVG scritto dall'LLM. */
  async function load({ file_path, url, svg }) {
    const given = [file_path, url, svg].filter(v => typeof v === 'string' && v.trim()).length
    if (given !== 1) throw new Error('Indica una sola fonte: file_path, url oppure svg.')
    if (svg) {
      const text = svg.trim()
      checkSvg(text)
      return { buf: Buffer.from(text, 'utf8'), ext: 'svg' }
    }
    if (file_path) {
      if (!path.isAbsolute(file_path)) throw new Error('file_path deve essere un percorso assoluto.')
      const stat = await fs.stat(file_path).catch(() => null)
      if (!stat?.isFile()) throw new Error(`Non trovo il file ${file_path}.`)
      if (stat.size > MAX_IMAGE_BYTES) throw new Error(`Immagine troppo grande (${(stat.size / 1048576).toFixed(1)} MB, massimo 3 MB).`)
      const buf = await fs.readFile(file_path)
      return { buf, ext: checkBuffer(buf, path.basename(file_path)) }
    }
    if (!isWebSrc(url)) throw new Error('url deve iniziare con https://')
    let res
    try {
      res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20_000) })
    }
    catch (e) {
      throw new Error(`Download non riuscito: ${e.message}`)
    }
    if (!res.ok) throw new Error(`Download non riuscito: il server ha risposto ${res.status}.`)
    const declared = Number(res.headers.get('content-length') ?? 0)
    if (declared > MAX_IMAGE_BYTES) throw new Error('Immagine troppo grande (massimo 3 MB).')
    const buf = Buffer.from(await res.arrayBuffer())
    return { buf, ext: checkBuffer(buf, 'Immagine scaricata') }
  }

  return { imagesDir, exists, save, remove, load, fileOfSrc }
}
