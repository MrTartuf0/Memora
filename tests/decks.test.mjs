// Controlla i mazzi veri della repo: se un LLM (o una persona) modifica decks/*.json a mano,
// npm test dice subito se qualcosa non va prima della pubblicazione.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isSafeImageSrc, isRepoImage } from '../app/utils/images.ts'
import { cleanSources, cleanRef } from '../app/utils/sources.ts'
import { cleanQuiz } from '../app/utils/exercises.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const decksDir = path.join(root, 'decks')
const COLORS = ['yellow', 'pink', 'blue', 'green', 'orange', 'lilac', 'white']

for (const file of readdirSync(decksDir).filter(f => f.endsWith('.json'))) {
  test(`mazzo ${file}`, () => {
    const id = file.slice(0, -5)
    assert.match(id, /^[a-z0-9][a-z0-9-]{0,79}$/, 'nome del file: minuscole, numeri e trattini')
    const deck = JSON.parse(readFileSync(path.join(decksDir, file), 'utf8'))
    assert.ok(typeof deck.title === 'string' && deck.title.trim(), 'serve un titolo')
    if (deck.color !== undefined) assert.ok(COLORS.includes(deck.color), `colore non valido: ${deck.color}`)
    if (deck.examDate !== undefined) assert.ok(!Number.isNaN(Date.parse(deck.examDate)), `examDate non valida: ${deck.examDate}`)
    assert.ok(Array.isArray(deck.cards), 'cards deve essere un elenco')
    const sourceIds = new Set()
    if (deck.sources !== undefined) {
      assert.ok(Array.isArray(deck.sources), 'sources deve essere un elenco')
      assert.deepEqual(cleanSources(deck.sources), deck.sources, 'sources: ogni fonte vuole id (minuscole, numeri, trattini), title e il nome del file, senza doppioni')
      for (const s of deck.sources) {
        sourceIds.add(s.id)
        if (s.file) assert.match(s.file, /\.pdf$/i, `fonte ${s.id}: file deve essere il nome di un PDF`)
      }
    }
    const ids = new Set()
    for (const [i, c] of deck.cards.entries()) {
      const where = `carta ${i + 1} (${c.id})`
      assert.ok(typeof c.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(c.id), `${where}: id non valido`)
      assert.ok(!ids.has(c.id), `${where}: id ripetuto`)
      ids.add(c.id)
      assert.ok(typeof c.front === 'string' && c.front.trim(), `${where}: domanda vuota`)
      assert.equal(typeof c.back, 'string', `${where}: risposta mancante`)
      assert.equal(((c.back.match(/\*\*/g) ?? []).length) % 2, 0, `${where}: un ** del grassetto non è chiuso`)
      if (c.tags !== undefined) assert.ok(Array.isArray(c.tags) && c.tags.every(t => typeof t === 'string'), `${where}: tags deve essere un elenco di parole`)
      if (c.image !== undefined) {
        assert.ok(c.image && isSafeImageSrc(c.image.src), `${where}: immagine non valida (${c.image?.src})`)
        if (isRepoImage(c.image.src)) {
          assert.ok(existsSync(path.join(root, 'public', ...c.image.src.split('/').slice(1))), `${where}: manca il file public${c.image.src}`)
        }
        if (c.image.side !== undefined) assert.ok(['front', 'back'].includes(c.image.side), `${where}: side deve essere front o back`)
      }
      if (c.ref !== undefined) {
        assert.deepEqual(cleanRef(c.ref), c.ref, `${where}: ref deve essere { source, page } con una pagina da 1 in su`)
        assert.ok(sourceIds.has(c.ref.source), `${where}: ref rimanda alla fonte "${c.ref.source}", che non è in sources`)
      }
      if (c.quiz !== undefined) {
        assert.deepEqual(cleanQuiz(c.quiz), c.quiz, `${where}: quiz deve essere { correct, wrong: [...] } con opzioni diverse tra loro`)
        assert.ok(c.quiz.wrong.length >= 3, `${where}: la scelta multipla vuole 3 opzioni sbagliate`)
      }
    }
  })
}
