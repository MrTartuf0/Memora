import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseImport } from '../app/utils/parse.ts'
import { renderMarkdown, plainText } from '../app/utils/markdown.ts'
import { schedule, cardState, formatInterval, boxOf, capToDeadline, previewIntervals, DAY, HOUR, MINUTE } from '../app/utils/srs.ts'
import { cleanImage, isSafeImageSrc } from '../app/utils/images.ts'
import { daysUntil, countdown, toLocalInput } from '../app/utils/dates.ts'
import { slugify, hashId, uniqueId, normalizeText, cleanTags } from '../app/utils/ids.ts'
import { cleanSources, cleanRef, matchSource, fileKey, refLabel } from '../app/utils/sources.ts'

test('formato con domande numerate in grassetto e risposte rientrate', () => {
  const text = `---

1. **Cos’è un’emergenza?**
    
    È un evento critico.
    
2. **In che modi può presentarsi?**
3. **Caratteristiche della prova?**
    - Pertinenza
    - Affidabilità
`
  const r = parseImport(text)
  assert.equal(r.format, 'bold')
  assert.equal(r.cards.length, 3)
  assert.equal(r.cards[0].front, 'Cos’è un’emergenza?')
  assert.equal(r.cards[0].back, 'È un evento critico.')
  assert.equal(r.cards[1].back, '')
  assert.equal(r.cards[2].back, '- Pertinenza\n- Affidabilità')
  assert.equal(r.emptyBacks, 1)
})

test('JSON mazzo e array con chiavi italiane', () => {
  const deck = parseImport(JSON.stringify({ title: 'X', cards: [{ front: 'a', back: 'b', tags: ['T1', 't1'], nota: ' trucco ' }, { front: '' }] }))
  assert.equal(deck.format, 'json')
  assert.equal(deck.title, 'X')
  assert.equal(deck.cards.length, 1)
  assert.deepEqual(deck.cards[0].tags, ['t1'])
  assert.equal(deck.cards[0].note, 'trucco')
  const arr = parseImport(JSON.stringify([{ domanda: 'd', risposta: 'r' }]))
  assert.equal(arr.cards[0].front, 'd')
  assert.equal(arr.cards[0].back, 'r')
})

test('TSV stile Anki con HTML', () => {
  const r = parseImport('#separator:tab\n#html:true\nDomanda 1\tRiga<br>altra <b>forte</b>\nDomanda 2\tRisposta 2\ttag1 tag2\n')
  assert.equal(r.format, 'tsv')
  assert.equal(r.cards.length, 2)
  assert.equal(r.cards[0].back, 'Riga\naltra **forte**')
  assert.deepEqual(r.cards[1].tags, ['tag1', 'tag2'])
})

test('righe D/R e titoli markdown', () => {
  const qa = parseImport('D: Che cos\'è X?\nR: È Y.\nsu due righe\n\nD: Altra?\nR: Sì')
  assert.equal(qa.format, 'qa')
  assert.equal(qa.cards.length, 2)
  assert.equal(qa.cards[0].back, 'È Y.\nsu due righe')
  const md = parseImport('# Mazzo\n\n## Prima?\nRisposta 1\n\n### dettaglio\ntesto\n\n## Seconda?\nRisposta 2')
  assert.equal(md.format, 'headings')
  assert.equal(md.title, 'Mazzo')
  assert.equal(md.cards.length, 2)
  assert.match(md.cards[0].back, /### dettaglio/)
})

test('una carta per riga con ::', () => {
  const r = parseImport('uno :: one\ndue :: two')
  assert.equal(r.format, 'separator')
  assert.equal(r.cards[1].back, 'two')
})

test('markdown sicuro', () => {
  const html = renderMarkdown('Usa `certutil -hashfile x SHA256` e **non** <script>alert(1)</script>\n\n- uno\n- due\n\n1. a\n2. b')
  assert.match(html, /<code>certutil -hashfile x SHA256<\/code>/)
  assert.match(html, /<mark>non<\/mark>/)
  assert.doesNotMatch(html, /<script>/)
  assert.match(html, /<ul><li>uno<\/li><li>due<\/li><\/ul>/)
  assert.match(html, /<ol><li>a<\/li><li>b<\/li><\/ol>/)
  assert.equal(renderMarkdown('HKEY_LOCAL_MACHINE\\SYSTEM'), '<p>HKEY_LOCAL_MACHINE\\SYSTEM</p>')
  assert.equal(renderMarkdown('[x](javascript:alert(1))'), '<p>[x](javascript:alert(1))</p>')
  assert.equal(plainText('**Bold** e `code` HKEY_LOCAL_MACHINE\n- voce'), 'Bold e code HKEY_LOCAL_MACHINE voce')
})

test('ripetizione spaziata', () => {
  const now = 1_000_000_000
  let p = schedule(undefined, 3, now)
  assert.equal(p.interval, 1)
  assert.equal(p.due, now + DAY)
  p = schedule(p, 3, now + DAY)
  assert.equal(p.interval, 2.5)
  const lapse = schedule(p, 1, now + 3 * DAY)
  assert.equal(lapse.interval, 0)
  assert.equal(lapse.lapses, 1)
  assert.equal(lapse.due, now + 3 * DAY + MINUTE)
  const hardNew = schedule(undefined, 2, now)
  assert.equal(hardNew.due, now + 10 * MINUTE)
  assert.equal(schedule(undefined, 4, now).interval, 3)
  assert.equal(cardState(undefined, now), 'new')
  assert.equal(cardState(lapse, now + 3 * DAY), 'learning')
  assert.equal(cardState(lapse, now + 4 * DAY), 'due')
  assert.equal(formatInterval(MINUTE), '1 min')
  assert.equal(formatInterval(10 * MINUTE), '10 min')
  assert.equal(formatInterval(DAY), '1 g')
})

test('id e tag', () => {
  assert.equal(slugify('Lab. Gestione dell’Emergenza'), 'lab-gestione-dell-emergenza')
  assert.equal(uniqueId('a', new Set(['a', 'a-2'])), 'a-3')
  assert.equal(hashId('x'), hashId('x'))
  assert.equal(normalizeText('Cos’è la **ShimCache**?'), normalizeText('cos è la shimcache'))
  assert.deepEqual(cleanTags('Forensic, windows ,#Forensic, risk management'), ['forensic', 'windows', 'risk-management'])
})

test('scomparti dello schedario e date', () => {
  const now = 1_000_000_000
  assert.equal(boxOf(undefined), 0)
  let p = schedule(undefined, 1, now)
  assert.equal(boxOf(p), 1)
  p = schedule(p, 3, now)
  assert.equal(boxOf(p), 2)
  p = schedule(p, 3, now)
  assert.equal(boxOf(p), 2)
  p = schedule(p, 3, now)
  assert.equal(boxOf(p), 3)
  p = schedule(p, 3, now)
  assert.equal(boxOf(p), 4)
  p = schedule(p, 3, now)
  assert.equal(boxOf(p), 5)
  const today = new Date(2026, 11, 17, 14, 0)
  assert.equal(daysUntil(new Date(2026, 11, 21, 15, 0), today), 4)
  assert.equal(countdown(new Date(2026, 11, 18, 9, 0), today), 'domani')
  assert.equal(countdown(new Date(2026, 11, 17, 23, 0), today), 'oggi')
  assert.equal(toLocalInput(new Date(2026, 11, 21, 15, 0).toISOString()), '2026-12-21T15:00')
})

test('immagini: solo indirizzi sicuri', () => {
  assert.ok(isSafeImageSrc('/images/lab/q03.webp'))
  assert.ok(isSafeImageSrc('https://upload.example.org/a_b.png'))
  assert.ok(isSafeImageSrc('local:img-0a1b2c3d4e5f'))
  assert.ok(!isSafeImageSrc('/images/../../etc/passwd'))
  assert.ok(!isSafeImageSrc('/images/lab/../x.png'))
  assert.ok(!isSafeImageSrc('javascript:alert(1)'))
  assert.ok(!isSafeImageSrc('http://example.org/a.png'))
  assert.ok(!isSafeImageSrc('https://x.org/a.png" onerror="alert(1)'))
  assert.ok(!isSafeImageSrc('data:image/png;base64,iVBORw0KGgo='))
  assert.ok(isSafeImageSrc('data:image/png;base64,iVBORw0KGgo=', { allowData: true }))
  assert.ok(!isSafeImageSrc('data:text/html;base64,PHA+', { allowData: true }))
  assert.deepEqual(cleanImage({ src: '/images/a/b.png', caption: ' slide 12 ', side: 'front' }), { src: '/images/a/b.png', caption: 'slide 12', side: 'front' })
  assert.deepEqual(cleanImage('https://x.org/y.jpg'), { src: 'https://x.org/y.jpg' })
  assert.equal(cleanImage({ src: 'ftp://x' }), undefined)

  const r = parseImport(JSON.stringify({ title: 'T', cards: [
    { front: 'a', back: 'b', image: { src: 'data:image/png;base64,iVBORw0KGgo=', caption: 'c' } },
    { front: 'd', back: 'e', image: 'javascript:alert(1)' },
  ] }))
  assert.equal(r.cards[0].image.src.slice(0, 15), 'data:image/png;')
  assert.equal(r.cards[1].image, undefined)
})

test('immagini nel markdown', () => {
  assert.equal(renderMarkdown('![schema](/images/lab/q03.webp)'), '<p><img class="md-img" src="/images/lab/q03.webp" alt="schema" loading="lazy"></p>')
  assert.match(renderMarkdown('![x](https://ex.org/a_b_c.png) e **forte**'), /src="https:\/\/ex\.org\/a_b_c\.png".*<mark>forte<\/mark>/)
  assert.doesNotMatch(renderMarkdown('![x](http://ex.org/a.png)'), /<img/)
  assert.equal(renderMarkdown('![x](/images/../secret.png)'), '<p>![x](/images/../secret.png)</p>')
  assert.doesNotMatch(renderMarkdown('![x" onerror="alert(1)](https://ex.org/a.png)'), /onerror="/)
  // i link restano intatti anche con i trattini bassi
  assert.match(renderMarkdown('[guida](https://ex.org/_a_/b)'), /href="https:\/\/ex\.org\/_a_\/b"/)
  assert.equal(plainText('Vedi ![lo schema](/images/a/b.png) qui'), 'Vedi lo schema qui')
})

test('ripasso verso l\'esame: nessuna carta rimandata oltre la data', () => {
  const now = 1_000_000_000
  const exam = now + 95 * HOUR
  // senza esame: Facile la prima volta = 3 giorni
  assert.equal(schedule(undefined, 4, now).due, now + 3 * DAY)
  // con l'esame fra 95 ore: al massimo a metà del tempo che manca
  const easy = schedule(undefined, 4, now, exam)
  assert.equal(easy.due, now + 47.5 * HOUR)
  assert.equal(easy.interval, 3)
  // i passi brevi non cambiano
  assert.equal(schedule(undefined, 1, now, exam).due, now + MINUTE)
  assert.equal(schedule(undefined, 2, now, exam).due, now + 10 * MINUTE)
  assert.equal(schedule(undefined, 3, now, exam).due, now + DAY)
  // il giorno dell'esame le carte tornano più volte
  assert.equal(capToDeadline(now + 5 * DAY, now, now + 6 * HOUR), now + 3 * HOUR)
  assert.equal(capToDeadline(now + 5 * DAY, now, now + 30 * MINUTE), now + 5 * DAY)
  assert.equal(capToDeadline(now + 5 * DAY, now, now + 50 * MINUTE), now + 25 * MINUTE)
  assert.equal(capToDeadline(now + DAY, now, null), now + DAY)
  // le anteprime sotto i pulsanti seguono la stessa regola
  assert.equal(previewIntervals(undefined, now, exam)[4], 47.5 * HOUR)
})


test('fonti del mazzo e pagine da rileggere', () => {
  const sources = cleanSources([
    { id: 'dispensa-1', title: 'Dispensa 1 – Basi di RM', file: '/Users/x/materiale/1_Dispensa_-_Basi_di_RM.pdf' },
    { id: 'dispensa-6', title: 'Dispensa 6 – Digital Forensic', file: 'Dispensa_6.pdf' },
    { id: 'Dispensa-6', title: 'doppione' },
    { id: 'con spazi', title: 'id non valido' },
    { id: 'slide', title: '' },
  ])
  assert.deepEqual(sources, [
    { id: 'dispensa-1', title: 'Dispensa 1 – Basi di RM', file: '1_Dispensa_-_Basi_di_RM.pdf' },
    { id: 'dispensa-6', title: 'Dispensa 6 – Digital Forensic', file: 'Dispensa_6.pdf' },
  ])
  assert.equal(cleanSources([]), undefined)
  assert.deepEqual(cleanRef({ source: 'dispensa-6', page: 15 }), { source: 'dispensa-6', page: 15 })
  assert.deepEqual(cleanRef({ source: 'dispensa-6', page: '7' }), { source: 'dispensa-6', page: 7 })
  assert.deepEqual(cleanRef({ source: 'dispensa-6', page: 0 }), { source: 'dispensa-6' })
  assert.equal(cleanRef({ page: 3 }), undefined)
  assert.equal(cleanRef('dispensa-6'), undefined)
  // il PDF si riconosce dal nome anche con prefissi, copie "(1)" o maiuscole diverse
  assert.equal(fileKey('1_Dispensa_-_Basi_di_RM.pdf'), '1dispensabasidirm')
  assert.equal(matchSource('86ac0976-1_Dispensa_-_Basi_di_RM.pdf', sources)?.id, 'dispensa-1')
  assert.equal(matchSource('dispensa_6 (1).PDF', sources)?.id, 'dispensa-6')
  assert.equal(matchSource('appunti.pdf', sources), undefined)
  assert.equal(refLabel({ source: 'dispensa-6', page: 15 }, sources), 'Dispensa 6 – Digital Forensic, pag. 15')
  // l'import JSON tiene fonti e rimandi
  const r = parseImport(JSON.stringify({ title: 'X', sources: [{ id: 'd1', title: 'Dispensa 1', file: 'd1.pdf' }], cards: [{ front: 'A?', back: 'B', ref: { source: 'd1', page: 4 } }] }))
  assert.deepEqual(r.sources, [{ id: 'd1', title: 'Dispensa 1', file: 'd1.pdf' }])
  assert.deepEqual(r.cards[0].ref, { source: 'd1', page: 4 })
})
