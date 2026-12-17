import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function setupRepo() {
  const base = mkdtempSync(path.join(tmpdir(), 'memora-mcp-'))
  const remote = path.join(base, 'remote.git')
  const work = path.join(base, 'work')
  const git = (args, cwd) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString()
  git(['init', '--bare', '-b', 'main', remote], base)
  git(['init', '-b', 'main', work], base)
  git(['config', 'user.email', 'test@example.com'], work)
  git(['config', 'user.name', 'Test'], work)
  git(['remote', 'add', 'origin', remote], work)
  return { base, remote, work, decks: path.join(work, 'decks'), git }
}

const textOf = r => r.content.map(c => c.text).join('\n')

test('server MCP: strumenti, mazzi e pubblicazione', async () => {
  const repo = setupRepo()
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(root, 'mcp', 'server.mjs')],
    env: { ...process.env, MEMORA_DECKS_DIR: repo.decks },
    stderr: 'pipe',
  })
  const client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(transport)
  try {
    const { tools } = await client.listTools()
    assert.deepEqual(tools.map(t => t.name).sort(), ['add_cards', 'create_deck', 'delete_cards', 'get_deck', 'list_decks', 'publish_decks', 'update_card', 'update_deck'])
    assert.match(client.getInstructions() ?? '', /Una carta, un concetto/)

    let r = await client.callTool({ name: 'list_decks', arguments: {} })
    assert.match(textOf(r), /Nessun mazzo/)

    r = await client.callTool({ name: 'create_deck', arguments: {
      title: 'Reti di Calcolatori',
      color: 'green',
      cards: [
        { front: 'Cos\'è TCP?', back: 'Protocollo **affidabile**', tags: ['Trasporto'], note: 'TCP = telefonata' },
        { front: 'cos è tcp', back: 'doppione' },
        { front: 'Cos\'è UDP?', back: '' },
      ],
    } })
    assert.ok(!r.isError, textOf(r))
    assert.match(textOf(r), /id: reti-di-calcolatori/)
    assert.match(textOf(r), /1 doppioni saltati/)

    r = await client.callTool({ name: 'create_deck', arguments: { title: 'Reti di calcolatori' } })
    assert.ok(r.isError)
    assert.match(textOf(r), /Esiste già/)

    r = await client.callTool({ name: 'add_cards', arguments: { deck_id: 'reti-di-calcolatori', cards: [
      { front: 'Cos\'è TCP?', back: 'x' },
      { front: 'Cos\'è IP?', back: 'Indirizzamento', source: 'Slide 3' },
    ] } })
    assert.match(textOf(r), /Aggiunte 1 carte/)
    assert.match(textOf(r), /Saltate/)

    r = await client.callTool({ name: 'get_deck', arguments: { deck_id: 'reti-di-calcolatori' } })
    const deck = JSON.parse(textOf(r))
    assert.equal(deck.cards.length, 3)
    assert.deepEqual(deck.cards[0].tags, ['trasporto'])
    assert.equal(deck.cards[0].note, 'TCP = telefonata')
    assert.equal(deck.color, 'green')
    const udp = deck.cards.find(c => c.front.includes('UDP'))

    r = await client.callTool({ name: 'update_card', arguments: { deck_id: 'reti-di-calcolatori', card_id: udp.id, back: 'Senza connessione', tags: ['trasporto'], note: 'UDP = cartolina' } })
    assert.ok(!r.isError, textOf(r))
    assert.equal(JSON.parse(textOf(r)).updated.note, 'UDP = cartolina')

    r = await client.callTool({ name: 'update_deck', arguments: { deck_id: 'reti-di-calcolatori', color: 'viola' } })
    assert.ok(r.isError)

    r = await client.callTool({ name: 'get_deck', arguments: { deck_id: 'reti-di-calcolatori', tag: 'trasporto' } })
    assert.equal(JSON.parse(textOf(r)).cards.length, 2)

    const tcp = deck.cards.find(c => c.front.includes('TCP'))
    r = await client.callTool({ name: 'delete_cards', arguments: { deck_id: 'reti-di-calcolatori', card_ids: [tcp.id, 'nope'] } })
    assert.match(textOf(r), /Eliminate 1 carte/)
    assert.match(textOf(r), /Non trovate: nope/)

    r = await client.callTool({ name: 'update_deck', arguments: { deck_id: 'reti-di-calcolatori', description: 'Esame di giugno', color: 'lilac' } })
    assert.ok(!r.isError, textOf(r))

    // id pericolosi rifiutati
    r = await client.callTool({ name: 'get_deck', arguments: { deck_id: '../package' } })
    assert.ok(r.isError)
    assert.match(textOf(r), /non valido/)

    const file = JSON.parse(readFileSync(path.join(repo.decks, 'reti-di-calcolatori.json'), 'utf8'))
    assert.equal(file.description, 'Esame di giugno')
    assert.equal(file.color, 'lilac')
    assert.equal(file.cards.length, 2)

    r = await client.callTool({ name: 'list_decks', arguments: {} })
    assert.match(textOf(r), /"cards": 2/)

    // pubblicazione: commit della sola cartella decks + push sul remoto
    r = await client.callTool({ name: 'publish_decks', arguments: { message: 'Mazzo di reti' } })
    assert.ok(!r.isError, textOf(r))
    const log = repo.git(['log', '--oneline', 'main'], repo.remote)
    assert.match(log, /Mazzo di reti/)
    r = await client.callTool({ name: 'publish_decks', arguments: {} })
    assert.match(textOf(r), /Niente da pubblicare/)

    const { prompts } = await client.listPrompts()
    assert.equal(prompts[0].name, 'crea_flashcard')
    const prompt = await client.getPrompt({ name: 'crea_flashcard', arguments: { materia: 'Reti' } })
    assert.match(prompt.messages[0].content.text, /list_decks/)
    assert.ok(existsSync(path.join(repo.decks, 'reti-di-calcolatori.json')))
  }
  finally {
    await client.close()
  }
})
