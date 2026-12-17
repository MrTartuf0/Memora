#!/usr/bin/env node
/*
 * Server MCP di Memora.
 * Permette a un LLM (Claude Desktop, Claude Code, ...) di creare e modificare i mazzi
 * nella cartella decks/ della repo e di pubblicarli con git (commit + push → Netlify).
 *
 * Avvio: node mcp/server.mjs   (comunica via stdio)
 * Variabili: MEMORA_DECKS_DIR = cartella dei mazzi (predefinita: ../decks rispetto a questo file)
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { createDeckStore, DECK_COLORS } from './decks.mjs'

const run = promisify(execFile)
const here = path.dirname(fileURLToPath(import.meta.url))
const store = createDeckStore(process.env.MEMORA_DECKS_DIR || path.join(here, '..', 'decks'))

const GUIDE = `Memora è un'app di flashcard. I mazzi sono file JSON nella cartella decks/ della repo: ogni carta ha una domanda (front) e una risposta (back) in markdown.

Come scrivere carte che funzionano:
- Una carta, un concetto. La domanda è formulata come la farebbe il docente all'esame.
- Risposta breve e completa, da dire a voce in 30-60 secondi: 1-6 righe.
- Parole chiave in **grassetto** (nell'app diventano evidenziate), comandi e percorsi tra \`backtick\`, elenchi con "- " e passaggi con "1. ".
- Indica in source da dove viene la risposta (es. "Dispensa 6, p. 12").
- Usa note (un post-it scritto a mano sulla carta) solo per un trucco che aiuta a ricordare: un acronimo, una frase, la differenza con un concetto che si confonde. Massimo una riga o due.
- Tag brevi, minuscoli, con i trattini (es. "risk-management").
- Resta fedele al materiale che ti viene dato. Se una risposta non c'è nel materiale, dillo all'utente invece di inventarla.
- Scrivi nella lingua del materiale.

Prima di creare un mazzo controlla con list_decks se esiste già; per aggiungere carte a un mazzo esistente usa add_cards (i doppioni vengono saltati).
Dopo le modifiche, publish_decks fa commit e push della cartella decks/: Netlify ripubblica l'app e le carte arrivano sul telefono.`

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
const cardInput = z.object({
  front: z.string().min(1).describe('Domanda (markdown)'),
  back: z.string().describe('Risposta (markdown): **parole chiave**, `comandi`, elenchi con "- "'),
  tags: z.array(z.string()).optional().describe('Argomenti, minuscoli con trattini'),
  source: z.string().optional().describe('Fonte della risposta, es. "Dispensa 6, p. 12"'),
  note: z.string().optional().describe('Post-it sulla carta: un trucco per ricordare (acronimo, differenza da non confondere). Breve.'),
})
const deckColor = z.enum(DECK_COLORS).describe('Colore del cartoncino del mazzo nell\'app')

server.registerTool('list_decks', {
  title: 'Elenca i mazzi',
  description: 'Elenca i mazzi presenti in decks/ con numero di carte, carte senza risposta e tag.',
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
    cards: z.array(cardInput).optional().describe('Carte iniziali'),
  },
}, safely(async ({ title, description, deck_id, color, cards }) => {
  const { deck, skipped } = await store.create({ title, description, id: deck_id, color, cards: cards ?? [] })
  return text(`Creato il mazzo "${deck.title}" (id: ${deck.id}) con ${deck.cards.length} carte${skipped ? `; ${skipped} doppioni saltati` : ''}.\nFile: ${path.join(store.decksDir, `${deck.id}.json`)}`)
}))

server.registerTool('add_cards', {
  title: 'Aggiungi carte',
  description: 'Aggiunge carte a un mazzo esistente. Le domande già presenti vengono saltate (puoi disattivarlo).',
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
  description: 'Modifica domanda, risposta, tag, fonte o post-it di una carta. Passa solo i campi da cambiare.',
  inputSchema: {
    deck_id: deckId,
    card_id: z.string().describe('Id della carta (da get_deck)'),
    front: z.string().optional(),
    back: z.string().optional(),
    tags: z.array(z.string()).optional().describe('Sostituisce i tag; lista vuota per toglierli'),
    source: z.string().optional().describe('Sostituisce la fonte; stringa vuota per toglierla'),
    note: z.string().optional().describe('Sostituisce il post-it; stringa vuota per staccarlo'),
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

server.registerTool('update_deck', {
  title: 'Rinomina un mazzo',
  description: 'Cambia titolo, descrizione o colore di un mazzo (l\'id e il nome del file restano uguali).',
  inputSchema: {
    deck_id: deckId,
    title: z.string().optional(),
    description: z.string().optional(),
    color: deckColor.optional(),
  },
}, safely(async ({ deck_id, title, description, color }) => {
  const deck = await store.updateDeck(deck_id, { title, description, color })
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
  description: 'Fa commit della sola cartella decks/ e push sul remoto (GitHub). Se Netlify è collegato alla repo, l\'app si aggiorna in un paio di minuti.',
  inputSchema: {
    message: z.string().optional().describe('Messaggio del commit'),
  },
  annotations: { openWorldHint: true },
}, safely(async ({ message }) => {
  const top = await git(['rev-parse', '--show-toplevel'], store.decksDir)
  if (!top.ok) throw new Error(`La cartella ${store.decksDir} non è in una repo git.`)
  const repo = top.out.split('\n')[0]
  const rel = path.relative(repo, store.decksDir) || '.'

  const add = await git(['add', '--', rel], repo)
  if (!add.ok) throw new Error(`git add non riuscito: ${add.out}`)
  const diff = await git(['diff', '--cached', '--quiet', '--', rel], repo)
  if (diff.ok) return text('Niente da pubblicare: i mazzi sono già tutti nell\'ultimo commit.')

  const commit = await git(['commit', '-m', message?.trim() || 'Aggiorna i mazzi', '--', rel], repo)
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
  description: 'Trasforma il materiale di studio (dispense, appunti, domande d\'esame) in carte per Memora.',
  argsSchema: {
    materia: z.string().describe('Materia o esame, es. "Reti di calcolatori"'),
    istruzioni: z.string().optional().describe('Richieste particolari, es. "solo i capitoli 3 e 4"'),
  },
}, ({ materia, istruzioni }) => ({
  messages: [{
    role: 'user',
    content: {
      type: 'text',
      text: `Crea le flashcard di "${materia}" in Memora a partire dal materiale che ti ho dato in questa conversazione.
${istruzioni ? `\nRichieste: ${istruzioni}\n` : ''}
1. Controlla con list_decks se c'è già un mazzo per questa materia.
2. Individua i concetti da sapere per l'esame: se il materiale contiene domande d'esame, usale come domande delle carte.
3. Scrivi le carte seguendo le regole del server (una carta un concetto, risposte brevi, parole chiave in grassetto, fonte indicata). Dove c'è una trappola o un elenco da memorizzare, aggiungi un post-it (note) con un trucco per ricordare.
4. Crea il mazzo (create_deck) o aggiungi le carte (add_cards), a blocchi di 20-30 carte.
5. Fammi un riepilogo: quante carte, quali argomenti, e quali domande non hanno trovato risposta nel materiale.
6. Chiedimi se pubblicare con publish_decks.`,
    },
  }],
}))

await server.connect(new StdioServerTransport())
