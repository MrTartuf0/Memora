#!/usr/bin/env node
/*
 * Server MCP di Memora.
 * Permette a un LLM (Claude Desktop, Claude Code, ...) di creare e modificare i mazzi
 * nella cartella decks/ della repo e di pubblicarli con git (commit + push → Netlify).
 *
 * Avvio: node mcp/server.mjs   (comunica via stdio)
 * Variabili: MEMORA_DECKS_DIR = cartella dei mazzi (predefinita: ../decks rispetto a questo file)
 *            MEMORA_IMAGES_DIR = cartella delle immagini (predefinita: ../public/images)
 */
import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { createDeckStore, DECK_COLORS } from './decks.mjs'

const run = promisify(execFile)
const here = path.dirname(fileURLToPath(import.meta.url))
const decksDir = process.env.MEMORA_DECKS_DIR || path.join(here, '..', 'decks')
const store = createDeckStore(decksDir, { imagesDir: process.env.MEMORA_IMAGES_DIR || path.join(decksDir, '..', 'public', 'images') })

// la guida completa sta in mcp/GUIDA.md: la leggono il client (istruzioni del server), get_guide e chi lavora nella repo
const GUIDE = readFileSync(path.join(here, 'GUIDA.md'), 'utf8')

const server = new McpServer(
  { name: 'memora', version: '0.1.0' },
  { instructions: GUIDE },
)

const text = (value) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] })
const fail = (error) => ({ isError: true, content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }] })
const safely = fn => async (args) => {
  try {
    return await fn(args)
  }
  catch (e) {
    return fail(e)
  }
}

const deckId = z.string().describe('Id del mazzo: il nome del file in decks/ senza .json, es. "lab-gestione-emergenza"')
const imageInput = z.object({
  src: z.string().describe('Percorso di un\'immagine già nella repo (/images/...) o indirizzo https://'),
  caption: z.string().optional().describe('Didascalia breve, scritta a mano sotto la stampa'),
  side: z.enum(['front', 'back']).optional().describe('back (predefinito) = sul retro con la risposta; front = sul fronte come indizio'),
}).describe('Immagine della carta. Per un file, un URL da scaricare o uno schema SVG usa attach_image.')
const refInput = z.object({
  source: z.string().describe('Id di una fonte del mazzo (sources), es. "dispensa-3"'),
  page: z.number().int().min(1).optional().describe('Pagina del PDF dove rileggere l\'argomento: quella del lettore PDF (1 = prima pagina del file), non il numero stampato'),
}).describe('Dove rileggere l\'argomento: dalla carta l\'app apre il PDF a questa pagina')
const quizInput = z.object({
  correct: z.string().min(1).describe('La risposta giusta in breve: una frase, al massimo due'),
  wrong: z.array(z.string()).min(2).max(5).describe('3 risposte sbagliate verosimili: stesso argomento, stessa lunghezza e stesso stile della giusta, errori che uno studente farebbe davvero (fasi scambiate, definizione di un concetto vicino). Mai assurde.'),
}).describe('Scelta multipla del primo livello di "Impara a livelli": si riconosce la risposta prima di doverla ricordare tutta')
const sourcesInput = z.array(z.object({
  id: z.string().describe('Breve e stabile: minuscole, numeri, trattini, es. "dispensa-3"'),
  title: z.string().describe('Come appare all\'utente, es. "Dispensa 3 – Risk Management Plan"'),
  file: z.string().optional().describe('Nome del file PDF (solo il nome, es. "3_Dispensa_RMP.pdf"): l\'app lo riconosce quando l\'utente lo collega. Il PDF non va nella repo.'),
})).describe('Dispense e slide da cui vengono le risposte')
const cardInput = z.object({
  front: z.string().min(1).describe('Domanda (markdown)'),
  back: z.string().describe('Risposta (markdown): **parole chiave**, `comandi`, elenchi con "- "'),
  tags: z.array(z.string()).optional().describe('Argomenti, minuscoli con trattini'),
  source: z.string().optional().describe('Fonte della risposta, es. "Dispensa 6, p. 12"'),
  note: z.string().optional().describe('Post-it sulla carta: un trucco per ricordare (acronimo, differenza da non confondere). Breve.'),
  image: imageInput.optional(),
  ref: refInput.optional(),
  quiz: quizInput.optional(),
})
const deckColor = z.enum(DECK_COLORS).describe('Colore del cartoncino del mazzo nell\'app')
const examDate = z.string().describe('Data e ora dell\'esame, es. "2026-12-21T15:00" (ora locale). Sul telefono compare il conto alla rovescia e nessuna carta viene rimandata a dopo l\'esame.')

server.registerTool('get_guide', {
  title: 'Guida per creare i mazzi',
  description: 'Restituisce la guida completa di Memora: flusso di lavoro, formato delle carte, regole di scrittura, stile degli schemi, pubblicazione. Leggila prima di creare o correggere carte, se non l\'hai già ricevuta nelle istruzioni del server.',
  annotations: { readOnlyHint: true },
}, safely(async () => text(GUIDE)))

server.registerTool('list_decks', {
  title: 'Elenca i mazzi',
  description: 'Elenca i mazzi presenti in decks/ con numero di carte, carte senza risposta, con post-it, con immagine e tag.',
  annotations: { readOnlyHint: true },
}, safely(async () => {
  const decks = await store.list()
  if (!decks.length) return text(`Nessun mazzo in ${store.decksDir}. Creane uno con create_deck.`)
  return text(decks)
}))

server.registerTool('get_deck', {
  title: 'Leggi un mazzo',
  description: 'Restituisce un mazzo con tutte le carte e i loro id (servono per update_card e delete_cards).',
  inputSchema: {
    deck_id: deckId,
    tag: z.string().optional().describe('Solo le carte con questo tag'),
  },
  annotations: { readOnlyHint: true },
}, safely(async ({ deck_id, tag }) => {
  const deck = await store.read(deck_id)
  if (tag) deck.cards = deck.cards.filter(c => c.tags?.includes(tag))
  return text(deck)
}))

server.registerTool('create_deck', {
  title: 'Crea un mazzo',
  description: 'Crea un nuovo mazzo in decks/<id>.json, con o senza carte. L\'id si ricava dal titolo se non lo indichi.',
  inputSchema: {
    title: z.string().min(1).describe('Nome del mazzo, es. "Reti di calcolatori"'),
    description: z.string().optional(),
    deck_id: z.string().optional().describe('Id voluto (minuscole, numeri, trattini)'),
    color: deckColor.optional(),
    exam_date: examDate.optional(),
    sources: sourcesInput.optional(),
    cards: z.array(cardInput).optional().describe('Carte iniziali'),
  },
}, safely(async ({ title, description, deck_id, color, exam_date, sources, cards }) => {
  const { deck, skipped } = await store.create({ title, description, id: deck_id, color, examDate: exam_date, sources, cards: cards ?? [] })
  return text(`Creato il mazzo "${deck.title}" (id: ${deck.id}) con ${deck.cards.length} carte${skipped ? `; ${skipped} doppioni saltati` : ''}.\nFile: ${path.join(store.decksDir, `${deck.id}.json`)}`)
}))

server.registerTool('add_cards', {
  title: 'Aggiungi carte',
  description: 'Aggiunge carte a un mazzo esistente, ognuna con ref (pagina della dispensa) e quiz (scelta multipla) quando puoi. Le domande già presenti vengono saltate (puoi disattivarlo).',
  inputSchema: {
    deck_id: deckId,
    cards: z.array(cardInput).min(1),
    skip_duplicates: z.boolean().optional().describe('Salta le domande già presenti (predefinito: sì)'),
  },
}, safely(async ({ deck_id, cards, skip_duplicates }) => {
  const r = await store.addCards(deck_id, cards, { skipDuplicates: skip_duplicates ?? true })
  const lines = [`Aggiunte ${r.added.length} carte a "${deck_id}" (totale ${r.total}).`]
  if (r.skipped.length) lines.push(`Saltate perché già presenti: ${r.skipped.map(f => `"${f}"`).join(', ')}`)
  if (r.added.length) lines.push(`Id nuovi: ${r.added.map(c => c.id).join(', ')}`)
  return text(lines.join('\n'))
}))

server.registerTool('update_card', {
  title: 'Modifica una carta',
  description: 'Modifica domanda, risposta, tag, fonte, rimando alla pagina, scelta multipla, post-it o immagine di una carta. Passa solo i campi da cambiare.',
  inputSchema: {
    deck_id: deckId,
    card_id: z.string().describe('Id della carta (da get_deck)'),
    front: z.string().optional(),
    back: z.string().optional(),
    tags: z.array(z.string()).optional().describe('Sostituisce i tag; lista vuota per toglierli'),
    source: z.string().optional().describe('Sostituisce la fonte; stringa vuota per toglierla'),
    note: z.string().optional().describe('Sostituisce il post-it; stringa vuota per staccarlo'),
    image: imageInput.nullable().optional().describe('Sostituisce l\'immagine; null per toglierla (il file viene cancellato se non serve più)'),
    ref: refInput.nullable().optional().describe('Sostituisce il rimando alla pagina della dispensa; null per toglierlo'),
    quiz: quizInput.nullable().optional().describe('Sostituisce la scelta multipla; null per toglierla (l\'app ne ricava una dalle altre carte)'),
  },
}, safely(async ({ deck_id, card_id, ...patch }) => {
  const card = await store.updateCard(deck_id, card_id, patch)
  return text({ updated: card })
}))

server.registerTool('delete_cards', {
  title: 'Elimina carte',
  description: 'Elimina una o più carte da un mazzo. Il file resta nella cronologia di git finché non pubblichi.',
  inputSchema: {
    deck_id: deckId,
    card_ids: z.array(z.string()).min(1),
  },
  annotations: { destructiveHint: true },
}, safely(async ({ deck_id, card_ids }) => {
  const r = await store.deleteCards(deck_id, card_ids)
  return text(`Eliminate ${r.deleted.length} carte da "${deck_id}" (restano ${r.total}).${r.missing.length ? ` Non trovate: ${r.missing.join(', ')}` : ''}`)
}))

server.registerTool('check_deck', {
  title: 'Controlla un mazzo',
  description: 'Rilegge un mazzo come un revisore: risposte troppo lunghe per l\'orale, parole chiave mancanti, doppioni, carte senza argomento o fonte, immagini mancanti o non usate, rimandi a fonti che il mazzo non ha, scelte multiple dove la giusta si riconosce dalla lunghezza. Usalo dopo aver creato o modificato le carte, poi correggi con update_card.',
  inputSchema: { deck_id: deckId },
  annotations: { readOnlyHint: true },
}, safely(async ({ deck_id }) => {
  const r = await store.check(deck_id)
  const when = r.examDate ? new Date(r.examDate).toLocaleString('it-IT', { dateStyle: 'full', timeStyle: 'short' }) : 'non indicata (exam_date con update_deck)'
  const lines = [
    `"${r.title}": ${r.cards} carte, ${r.withImage} con immagine, ${r.withNote} con post-it, ${r.withRef} con la pagina da rileggere, ${r.withQuiz} con la scelta multipla.`,
    `Fonti: ${r.sources.length ? r.sources.join(', ') : 'nessuna (sources con update_deck: così le carte possono rimandare alla pagina della dispensa)'}.`,
    `Esame: ${when}.`,
    `Argomenti: ${Object.entries(r.tags).map(([t, n]) => `${t} (${n})`).join(', ') || 'nessuno'}.`,
  ]
  if (!r.issues.length) lines.push('Nessun problema nelle carte.')
  else {
    lines.push(`Da sistemare in ${r.issues.length} carte:`)
    for (const it of r.issues.slice(0, 80)) lines.push(`- ${it.id} (n. ${it.number}) «${it.front.slice(0, 70)}»: ${it.problems.join('; ')}`)
    if (r.issues.length > 80) lines.push(`… e altre ${r.issues.length - 80}.`)
  }
  if (r.unusedImages.length) lines.push(`Immagini non usate da nessuna carta: ${r.unusedImages.join(', ')}`)
  return text(lines.join('\n'))
}))

server.registerTool('attach_image', {
  title: 'Attacca un\'immagine a una carta',
  description: 'Attacca a una carta un\'immagine presa da un file del computer, da un indirizzo https o da uno schema SVG scritto da te. Il file viene copiato in public/images/<mazzo>/ (PNG, JPEG, WebP, GIF o SVG, massimo 3 MB) e sostituisce l\'immagine precedente della carta. Diventa pubblico con publish_decks se la repo è pubblica.',
  inputSchema: {
    deck_id: deckId,
    card_id: z.string().describe('Id della carta (da get_deck)'),
    file_path: z.string().optional().describe('Percorso assoluto di un file immagine su questo computer'),
    url: z.string().optional().describe('Indirizzo https dell\'immagine da scaricare'),
    svg: z.string().optional().describe('Codice di uno schema SVG (solo forme e testo, niente script né link esterni)'),
    caption: z.string().optional().describe('Didascalia breve'),
    side: z.enum(['front', 'back']).optional().describe('back (predefinito) = sul retro con la risposta; front = sul fronte come indizio'),
  },
}, safely(async ({ deck_id, card_id, file_path, url, svg, caption, side }) => {
  const r = await store.attachImage(deck_id, card_id, { file_path, url, svg }, { caption, side })
  return text(`Immagine attaccata alla carta ${card_id} (${r.format}, ${Math.round(r.bytes / 1024)} KB): ${r.card.image.src}`)
}))

server.registerTool('import_deck_file', {
  title: 'Importa un mazzo esportato dall\'app',
  description: 'Porta nella repo un mazzo esportato dall\'app con "Esporta JSON" (anche con le foto fatte dal telefono, che sono incluse nel file): scrive decks/<id>.json e le immagini in public/images/<id>/.',
  inputSchema: {
    file_path: z.string().describe('Percorso assoluto del file .json esportato'),
    deck_id: z.string().optional().describe('Id del mazzo nella repo (predefinito: quello nel file)'),
    replace: z.boolean().optional().describe('Sostituisce un mazzo con lo stesso id (predefinito: no)'),
  },
}, safely(async ({ file_path, deck_id, replace }) => {
  const r = await store.importFile(file_path, { id: deck_id, replace: replace ?? false })
  const lines = [`${r.replaced ? 'Sostituito' : 'Creato'} il mazzo "${r.deck.title}" (id: ${r.deck.id}) con ${r.deck.cards.length} carte e ${r.images} immagini.`]
  if (r.skippedImages) lines.push(`${r.skippedImages} immagini non importate: nel file mancavano o non erano valide (esporta di nuovo dall'app con "Esporta JSON").`)
  if (r.skippedCards) lines.push(`${r.skippedCards} carte senza domanda saltate.`)
  return text(lines.join('\n'))
}))

server.registerTool('update_deck', {
  title: 'Rinomina un mazzo',
  description: 'Cambia titolo, descrizione, colore, data dell\'esame o fonti (dispense) di un mazzo. L\'id e il nome del file restano uguali.',
  inputSchema: {
    deck_id: deckId,
    title: z.string().optional(),
    description: z.string().optional(),
    color: deckColor.optional(),
    exam_date: examDate.optional().describe('Data e ora dell\'esame, es. "2026-12-21T15:00"; stringa vuota per toglierla'),
    sources: sourcesInput.nullable().optional().describe('Sostituisce l\'elenco delle fonti; null o [] per toglierle'),
  },
}, safely(async ({ deck_id, title, description, color, exam_date, sources }) => {
  const deck = await store.updateDeck(deck_id, { title, description, color, examDate: exam_date, sources })
  return text(`Mazzo "${deck.id}" aggiornato: ${deck.title}`)
}))

async function git(args, cwd) {
  try {
    const { stdout, stderr } = await run('git', args, { cwd, maxBuffer: 1024 * 1024 })
    return { ok: true, out: `${stdout}${stderr}`.trim() }
  }
  catch (e) {
    return { ok: false, code: e.code, out: `${e.stdout ?? ''}${e.stderr ?? ''}`.trim() || e.message }
  }
}

server.registerTool('publish_decks', {
  title: 'Pubblica i mazzi',
  description: 'Fa commit delle sole cartelle decks/ e public/images/ e push sul remoto (GitHub). Se Netlify è collegato alla repo, l\'app si aggiorna in un paio di minuti.',
  inputSchema: {
    message: z.string().optional().describe('Messaggio del commit'),
  },
  annotations: { openWorldHint: true },
}, safely(async ({ message }) => {
  const top = await git(['rev-parse', '--show-toplevel'], store.decksDir)
  if (!top.ok) throw new Error(`La cartella ${store.decksDir} non è in una repo git.`)
  const repo = top.out.split('\n')[0]
  const paths = [path.relative(repo, store.decksDir) || '.']
  const imagesRel = path.relative(repo, store.imagesDir)
  if (!imagesRel.startsWith('..') && existsSync(store.imagesDir)) paths.push(imagesRel)

  const add = await git(['add', '--all', '--', ...paths], repo)
  if (!add.ok) throw new Error(`git add non riuscito: ${add.out}`)
  const diff = await git(['diff', '--cached', '--quiet', '--', ...paths], repo)
  if (diff.ok) return text('Niente da pubblicare: mazzi e immagini sono già tutti nell\'ultimo commit.')

  const commit = await git(['commit', '-m', message?.trim() || 'Aggiorna i mazzi', '--', ...paths], repo)
  if (!commit.ok) throw new Error(`git commit non riuscito: ${commit.out}`)

  const upstream = await git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], repo)
  const push = upstream.ok ? await git(['push'], repo) : await git(['push', '-u', 'origin', 'HEAD'], repo)
  if (!push.ok) {
    return fail(`Commit fatto, ma il push non è riuscito:\n${push.out}\nControlla l'accesso a GitHub dal terminale (git push) e riprova.`)
  }
  return text(`Pubblicato.\n${commit.out}\n${push.out}`)
}))

server.registerPrompt('crea_flashcard', {
  title: 'Crea flashcard dal materiale',
  description: 'Trasforma il materiale di studio (dispense, appunti, domande d\'esame) in carte per Memora, con schemi e controllo finale.',
  argsSchema: {
    materia: z.string().describe('Materia o esame, es. "Reti di calcolatori"'),
    materiale: z.string().optional().describe('Cartella con le dispense, es. "materiale/reti" (altrimenti usa i file allegati alla chat)'),
    data_esame: z.string().optional().describe('Data e ora dell\'esame, es. "2027-06-14 09:30"'),
    istruzioni: z.string().optional().describe('Richieste particolari, es. "solo i capitoli 3 e 4"'),
  },
}, ({ materia, materiale, data_esame, istruzioni }) => ({
  messages: [{
    role: 'user',
    content: {
      type: 'text',
      text: `Crea le flashcard di "${materia}" in Memora.
${materiale ? `Il materiale è nella cartella ${materiale}: leggi prima esame.md, se c'è, poi le dispense una alla volta.` : 'Il materiale è quello che ti ho dato in questa conversazione.'}
${data_esame ? `L'esame è il ${data_esame}.` : ''}${istruzioni ? `\nRichieste: ${istruzioni}` : ''}

Segui la guida di Memora (get_guide, se non l'hai già nelle istruzioni del server):
1. Contesto dell'esame: tipo d'esame, data, domande note. Se manca qualcosa di importante chiedimelo prima di iniziare.
2. Controlla con list_decks se c'è già un mazzo per questa materia.
3. Fai un piano degli argomenti; le domande d'esame note diventano carte per prime.
4. Crea il mazzo (create_deck, con exam_date se la conosci e con sources: una fonte per ogni dispensa) o aggiungi le carte (add_cards) a blocchi di 20-30. Ogni carta ha ref con la fonte e la pagina del PDF dove rileggere l'argomento, e quiz con la risposta giusta in breve e 3 sbagliate verosimili, lunghe quanto la giusta.
5. Disegna gli schemi per le carte con processi, cicli, sequenze o confronti e attaccali con attach_image.
6. Controlla il mazzo con check_deck e correggi quello che segnala.
7. Fammi un riepilogo: quante carte, quali argomenti, quali schemi, quali domande non hanno trovato risposta nel materiale. Poi chiedimi se pubblicare con publish_decks.`,
    },
  }],
}))

await server.connect(new StdioServerTransport())
