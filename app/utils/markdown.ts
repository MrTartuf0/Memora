/**
 * Markdown minimo e sicuro per le carte: tutto l'HTML viene prima escapato,
 * poi si applicano solo poche regole note. Nessun HTML del mazzo arriva mai alla pagina.
 *
 * Supporta: paragrafi, a capo, elenchi puntati e numerati, **grassetto** (reso come evidenziato),
 * *corsivo*, `codice`, blocchi ```codice```, # titoletti, [link](https://...).
 */

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, c => ESCAPES[c]!)
}

function formatEscaped(t: string): string {
  return t
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*(?!\s)([^*]+?)\*\*/g, '<mark>$1</mark>')
    .replace(/(^|[^\w])__(?!\s)([^_]+?)__(?!\w)/g, '$1<mark>$2</mark>')
    .replace(/(^|[^*\w])\*(?![\s*])([^*\n]+?)\*(?![*\w])/g, '$1<em>$2</em>')
    .replace(/(^|[^_\w])_(?![\s_])([^_\n]+?)_(?![_\w])/g, '$1<em>$2</em>')
}

export function renderInline(text: string): string {
  return text
    .split(/(`[^`\n]+`)/g)
    .map(part => (part.length > 2 && part.startsWith('`') && part.endsWith('`'))
      ? `<code>${escapeHtml(part.slice(1, -1))}</code>`
      : formatEscaped(escapeHtml(part)))
    .join('')
}

const LIST_ITEM = /^\s*([-*+•]|\d+[.)])\s+(.*)$/
const FENCE = /^\s*```/
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/

export function renderMarkdown(src: string | undefined | null): string {
  if (!src) return ''
  const lines = src.replace(/\r\n?/g, '\n').split('\n')
  const out: string[] = []
  let para: string[] = []

  const flush = () => {
    if (para.length) out.push(`<p>${para.map(renderInline).join('<br>')}</p>`)
    para = []
  }

  let i = 0
  while (i < lines.length) {
    const line = lines[i]!

    if (FENCE.test(line)) {
      flush()
      const buf: string[] = []
      i++
      while (i < lines.length && !FENCE.test(lines[i]!)) buf.push(lines[i++]!)
      i++
      out.push(`<pre><code>${escapeHtml(buf.join('\n'))}</code></pre>`)
      continue
    }

    const item = line.match(LIST_ITEM)
    if (item) {
      flush()
      const ordered = /\d/.test(item[1]!)
      const items: string[] = []
      while (i < lines.length) {
        const m = lines[i]!.match(LIST_ITEM)
        if (!m || /\d/.test(m[1]!) !== ordered) break
        const parts = [m[2]!]
        i++
        // righe di continuazione rientrate sotto la stessa voce
        while (i < lines.length && lines[i]!.trim() && /^\s{2,}/.test(lines[i]!) && !LIST_ITEM.test(lines[i]!)) {
          parts.push(lines[i]!.trim())
          i++
        }
        items.push(`<li>${parts.map(renderInline).join('<br>')}</li>`)
      }
      const tag = ordered ? 'ol' : 'ul'
      out.push(`<${tag}>${items.join('')}</${tag}>`)
      continue
    }

    const heading = line.match(HEADING)
    if (heading) {
      flush()
      out.push(`<p class="md-heading">${renderInline(heading[1]!)}</p>`)
      i++
      continue
    }

    if (!line.trim()) {
      flush()
      i++
      continue
    }

    para.push(line.trim())
    i++
  }
  flush()
  return out.join('')
}

/** Testo semplice (per anteprime e ricerca). */
export function plainText(src: string | undefined | null): string {
  if (!src) return ''
  return src
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*|__/g, '')
    .replace(/(^|[^*\w])\*([^*\n]+)\*/g, '$1$2')
    .replace(/^\s*(?:#{1,6}|>)\s+/gm, '')
    .replace(/^\s*(?:[-*+•]|\d+[.)])\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}
