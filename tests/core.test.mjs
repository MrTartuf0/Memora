import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseImport } from '../app/utils/parse.ts'
import { renderMarkdown, plainText } from '../app/utils/markdown.ts'
import { schedule, cardState, formatInterval, boxOf, capToDeadline, previewIntervals, DAY, HOUR, MINUTE } from '../app/utils/srs.ts'
import { cleanImage, isSafeImageSrc } from '../app/utils/images.ts'
import { daysUntil, countdown, toLocalInput } from '../app/utils/dates.ts'
import { slugify, hashId, uniqueId, normalizeText, cleanTags } from '../app/utils/ids.ts'
import { cleanSources, cleanRef, matchSource, fileKey, refLabel } from '../app/utils/sources.ts'
import { keywordsOf, choiceOptions, clozeOf, sequenceOf, lessonCards, cleanQuiz, sameWord } from '../app/utils/exercises.ts'
import { cleanLesson, lessonKey } from '../app/utils/lesson.ts'

// generatore casuale ripetibile, per esercizi sempre uguali nei test
function seeded(seed = 7) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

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

test('impara a livelli: scelta multipla, completa le parole, metti in ordine', () => {
  const cards = [
    { id: 'a', front: 'Fasi della gestione?', back: 'Si svolge in fasi:\n1. **Pianificazione**: si prepara\n2. **Risposta**: si interviene\n3. **Ripristino**: si torna alla normalità', tags: ['fasi'], quiz: { correct: 'Pianificazione, risposta, ripristino', wrong: ['Risposta, ripristino, pianificazione', 'Pianificazione e ripristino soltanto', 'Prevenzione, verifica, chiusura'] } },
    { id: 'b', front: 'Cos’è il **rischio**?', back: 'La combinazione di **probabilità** e **impatto** di una **minaccia**.', tags: ['fasi'] },
    { id: 'c', front: 'Cos’è una vulnerabilità?', back: 'Una **debolezza** sfruttabile da una **minaccia**. Va corretta.', tags: ['vuln'] },
    { id: 'd', front: 'Cos’è il triage?', back: 'Il **triage** decide le **priorità** degli interventi.', tags: ['vuln'] },
  ]
  assert.deepEqual(keywordsOf(cards[1].back), ['probabilità', 'impatto', 'minaccia'])
  assert.ok(sameWord('Probabilità ', 'probabilita'))

  // con quiz: la giusta e le 3 sbagliate scritte per la carta, in ordine casuale
  const opts = choiceOptions(cards[0], cards, seeded())
  assert.equal(opts.length, 4)
  assert.equal(opts.filter(o => o.correct).length, 1)
  assert.equal(opts.find(o => o.correct).text, 'Pianificazione, risposta, ripristino')
  // la giusta non sta sempre nello stesso posto
  const places = new Set(Array.from({ length: 12 }, (_, i) => choiceOptions(cards[0], cards, seeded(i + 1)).findIndex(o => o.correct)))
  assert.ok(places.size >= 3, `la giusta finisce in ${places.size} posizioni diverse`)
  // senza quiz: la prima frase della risposta contro quelle delle altre carte, senza doppioni
  const fallback = choiceOptions(cards[1], cards, seeded())
  assert.equal(fallback.find(o => o.correct).text, 'La combinazione di probabilità e impatto di una minaccia.')
  assert.equal(new Set(fallback.map(o => o.text)).size, fallback.length)
  assert.equal(fallback.length, 4)

  // completa le parole: nasconde parole chiave della carta e aggiunge intruse di altre carte
  const cloze = clozeOf(cards[1], cards, seeded())
  assert.ok(cloze.hidden.length >= 1 && cloze.hidden.length <= 4)
  const hiddenWords = cloze.hidden.map(i => keywordsOf(cards[1].back)[i])
  for (const w of hiddenWords) assert.ok(cloze.bank.includes(w))
  assert.ok(cloze.bank.length > hiddenWords.length, 'ci sono parole intruse')
  assert.ok(cloze.bank.every(w => hiddenWords.includes(w) || !keywordsOf(cards[1].back).includes(w)), 'le intruse non sono parole della carta')
  assert.equal(clozeOf({ id: 'x', front: 'Q', back: 'senza grassetto' }, cards), null)

  // metti in ordine: solo con un elenco numerato di almeno 3 voci, e bastano i nomi in grassetto
  assert.deepEqual(sequenceOf(cards[0].back), ['Pianificazione', 'Risposta', 'Ripristino'])
  assert.equal(sequenceOf(cards[1].back), null)
  assert.equal(sequenceOf('1. uno\n2. due'), null)

  // la lezione: prima le carte nuove, poi quelle andate male, mai quelle sapute
  const progress = { a: { lastGrade: 4, last: 5 }, b: { lastGrade: 1, last: 9 }, c: { lastGrade: 2, last: 3 } }
  assert.deepEqual(lessonCards(cards, id => progress[id], 8).map(c => c.id), ['d', 'c', 'b'])
  assert.deepEqual(lessonCards(cards, () => undefined, 2).map(c => c.id), ['a', 'b'])

  // quiz scritti a mano o da un LLM: puliti, senza doppioni né la giusta tra le sbagliate
  assert.deepEqual(cleanQuiz({ correct: ' Sì ', wrong: ['No', 'no', 'Sì', '', 'Forse'] }), { correct: 'Sì', wrong: ['No', 'Forse'] })
  assert.equal(cleanQuiz({ correct: 'Sì', wrong: [] }), undefined)
  assert.equal(cleanQuiz('Sì'), undefined)
  const r = parseImport(JSON.stringify({ title: 'X', cards: [{ front: 'A?', back: 'B', quiz: { correct: 'B', wrong: ['C', 'D', 'E'] } }] }))
  assert.deepEqual(r.cards[0].quiz, { correct: 'B', wrong: ['C', 'D', 'E'] })
})

test('lezione a livelli salvata: si riprende solo se è valida e recente', () => {
  const now = Date.parse('2026-12-20T18:00:00Z')
  const ok = cleanLesson({ ids: ['q01', 'q02', 'q02', 'q03'], level: 2, passed: ['q01', 'q99'], wrong: ['q03'], missed: ['q03'], firstTry: { 1: 3, 2: 9 }, reviewing: false, savedAt: now - 3600e3 }, now)
  assert.deepEqual(ok.ids, ['q01', 'q02', 'q03'])
  assert.equal(ok.level, 2)
  assert.deepEqual(ok.passed, ['q01'], 'solo carte della lezione')
  assert.deepEqual(ok.wrong, ['q03'])
  assert.deepEqual(ok.firstTry, { 1: 3, 2: 3 }, 'mai più delle carte della lezione')
  assert.equal(cleanLesson({ ids: ['q01'], level: 4, savedAt: now }, now), null, 'livello inesistente')
  assert.equal(cleanLesson({ ids: [], level: 1, savedAt: now }, now), null, 'lezione vuota')
  assert.equal(cleanLesson({ ids: ['q01'], level: 1, savedAt: now - 8 * 24 * 3600e3 }, now), null, 'più vecchia di una settimana')
  assert.equal(cleanLesson('q01', now), null)
  assert.equal(lessonKey('lab', null), 'lab|')
  assert.equal(lessonKey('lab', 'emergenza'), 'lab|emergenza')
})
