import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync, writeFileSync, readdirSync } from 'node:fs'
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
    assert.deepEqual(tools.map(t => t.name).sort(), ['add_cards', 'attach_image', 'check_deck', 'create_deck', 'delete_cards', 'get_deck', 'get_guide', 'import_deck_file', 'list_decks', 'publish_decks', 'update_card', 'update_deck'])
    assert.match(client.getInstructions() ?? '', /Una carta, un concetto/)
    // la guida arriva anche come strumento, per i client che non mostrano le istruzioni del server
    let g = await client.callTool({ name: 'get_guide', arguments: {} })
    assert.match(textOf(g), /## Il flusso di lavoro/)
    assert.match(textOf(g), /#ff0a32/)

    let r = await client.callTool({ name: 'list_decks', arguments: {} })
    assert.match(textOf(r), /Nessun mazzo/)

    r = await client.callTool({ name: 'create_deck', arguments: {
      title: 'Reti di Calcolatori',
      color: 'green',
      exam_date: '2027-06-14T09:30',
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
    assert.equal(file.examDate, new Date(2027, 5, 14, 9, 30).toISOString())

    // il controllo del mazzo trova i problemi tipici
    r = await client.callTool({ name: 'add_cards', arguments: { deck_id: 'reti-di-calcolatori', cards: [
      { front: 'Spiega il modello ISO/OSI', back: 'Una risposta lunghissima senza parole chiave. '.repeat(20), tags: ['modelli'] },
    ] } })
    r = await client.callTool({ name: 'check_deck', arguments: { deck_id: 'reti-di-calcolatori' } })
    assert.ok(!r.isError, textOf(r))
    assert.match(textOf(r), /Esame: /)
    assert.match(textOf(r), /risposta lunga/)
    assert.match(textOf(r), /nessuna parola chiave/)
    assert.match(textOf(r), /senza fonte/)
    const osi = JSON.parse(readFileSync(path.join(repo.decks, 'reti-di-calcolatori.json'), 'utf8')).cards.find(c => c.front.includes('OSI'))
    r = await client.callTool({ name: 'delete_cards', arguments: { deck_id: 'reti-di-calcolatori', card_ids: [osi.id] } })

    // data dell'esame: si cambia e si toglie
    r = await client.callTool({ name: 'update_deck', arguments: { deck_id: 'reti-di-calcolatori', exam_date: 'domani' } })
    assert.ok(r.isError)
    r = await client.callTool({ name: 'update_deck', arguments: { deck_id: 'reti-di-calcolatori', exam_date: '' } })
    assert.ok(!r.isError, textOf(r))
    assert.equal(JSON.parse(readFileSync(path.join(repo.decks, 'reti-di-calcolatori.json'), 'utf8')).examDate, undefined)

    // fonti e pagine da rileggere: la carta rimanda a una dispensa del mazzo
    const deckFile = () => JSON.parse(readFileSync(path.join(repo.decks, 'reti-di-calcolatori.json'), 'utf8'))
    r = await client.callTool({ name: 'add_cards', arguments: { deck_id: 'reti-di-calcolatori', cards: [{ front: 'Cos\'è il three-way handshake?', back: '**SYN**, **SYN-ACK**, **ACK**', ref: { source: 'slide-4', page: 12 } }] } })
    assert.ok(r.isError, 'una carta non può rimandare a una fonte che il mazzo non ha')
    assert.match(textOf(r), /update_deck \(sources\)/)
    r = await client.callTool({ name: 'update_deck', arguments: { deck_id: 'reti-di-calcolatori', sources: [{ id: 'Slide 4', title: 'Slide 4' }] } })
    assert.ok(r.isError, 'id di fonte non valido')
    r = await client.callTool({ name: 'update_deck', arguments: { deck_id: 'reti-di-calcolatori', sources: [{ id: 'slide-4', title: 'Slide 4 – Trasporto', file: '/home/me/materiale/04_trasporto.pdf' }] } })
    assert.ok(!r.isError, textOf(r))
    assert.deepEqual(deckFile().sources, [{ id: 'slide-4', title: 'Slide 4 – Trasporto', file: '04_trasporto.pdf' }])
    r = await client.callTool({ name: 'add_cards', arguments: { deck_id: 'reti-di-calcolatori', cards: [{ front: 'Cos\'è il three-way handshake?', back: '**SYN**, **SYN-ACK**, **ACK**', source: 'Slide 4', ref: { source: 'slide-4', page: 12 } }] } })
    assert.ok(!r.isError, textOf(r))
    const hs = deckFile().cards.find(c => c.front.includes('handshake'))
    assert.deepEqual(hs.ref, { source: 'slide-4', page: 12 })
    r = await client.callTool({ name: 'update_card', arguments: { deck_id: 'reti-di-calcolatori', card_id: hs.id, ref: { source: 'slide-4', page: 0 } } })
    assert.ok(r.isError, 'pagina non valida')
    r = await client.callTool({ name: 'check_deck', arguments: { deck_id: 'reti-di-calcolatori' } })
    assert.match(textOf(r), /1 con la pagina da rileggere/)
    assert.match(textOf(r), /Fonti: slide-4/)
    // scelta multipla del primo livello
    r = await client.callTool({ name: 'update_card', arguments: { deck_id: 'reti-di-calcolatori', card_id: hs.id, quiz: { correct: 'SYN, SYN-ACK, ACK', wrong: ['SYN, ACK, SYN-ACK', 'ACK, SYN, FIN', 'SYN-ACK, SYN, ACK'] } } })
    assert.ok(!r.isError, textOf(r))
    assert.deepEqual(deckFile().cards.find(c => c.id === hs.id).quiz, { correct: 'SYN, SYN-ACK, ACK', wrong: ['SYN, ACK, SYN-ACK', 'ACK, SYN, FIN', 'SYN-ACK, SYN, ACK'] })
    r = await client.callTool({ name: 'update_card', arguments: { deck_id: 'reti-di-calcolatori', card_id: hs.id, quiz: { correct: 'SYN', wrong: ['syn', 'SYN'] } } })
    assert.ok(r.isError, 'servono almeno 2 sbagliate diverse dalla giusta')
    r = await client.callTool({ name: 'check_deck', arguments: { deck_id: 'reti-di-calcolatori' } })
    assert.match(textOf(r), /1 con la scelta multipla/)
    r = await client.callTool({ name: 'update_card', arguments: { deck_id: 'reti-di-calcolatori', card_id: hs.id, quiz: null } })
    assert.ok(!r.isError, textOf(r))
    assert.equal(deckFile().cards.find(c => c.id === hs.id).quiz, undefined)
    r = await client.callTool({ name: 'update_card', arguments: { deck_id: 'reti-di-calcolatori', card_id: hs.id, ref: null } })
    assert.ok(!r.isError, textOf(r))
    assert.equal(deckFile().cards.find(c => c.id === hs.id).ref, undefined)
    r = await client.callTool({ name: 'delete_cards', arguments: { deck_id: 'reti-di-calcolatori', card_ids: [hs.id] } })

    // immagini: schema SVG scritto dall'LLM, file del computer, controlli di sicurezza
    const images = path.join(repo.work, 'public', 'images')
    const ip = file.cards.find(c => c.front.includes('IP'))
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300"><defs><marker id="a"><path d="M0 0L6 3L0 6z"/></marker></defs><rect width="600" height="300" fill="#fff"/><text x="20" y="40" fill="#fa0a32">IP</text><path d="M10 10H90" marker-end="url(#a)"/><use href="#a"/></svg>'
    r = await client.callTool({ name: 'attach_image', arguments: { deck_id: 'reti-di-calcolatori', card_id: ip.id, svg, caption: 'Pila TCP/IP' } })
    assert.ok(!r.isError, textOf(r))
    let saved = JSON.parse(readFileSync(path.join(repo.decks, 'reti-di-calcolatori.json'), 'utf8')).cards.find(c => c.id === ip.id).image
    assert.match(saved.src, new RegExp(`^/images/reti-di-calcolatori/${ip.id}-[0-9a-f]{8}\\.svg$`))
    assert.equal(saved.caption, 'Pila TCP/IP')
    assert.ok(existsSync(path.join(images, 'reti-di-calcolatori', path.basename(saved.src))))

    for (const bad of [
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><a href="https://evil.example">x</a></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><style>@import url(https://evil.example/x.css)</style></svg>',
      '<html><body>no</body></html>',
    ]) {
      r = await client.callTool({ name: 'attach_image', arguments: { deck_id: 'reti-di-calcolatori', card_id: ip.id, svg: bad } })
      assert.ok(r.isError, bad)
    }

    // un PNG dal computer sostituisce lo schema, che viene cancellato
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
    const pngPath = path.join(repo.base, 'slide.png')
    writeFileSync(pngPath, png)
    const oldSvg = saved.src
    r = await client.callTool({ name: 'attach_image', arguments: { deck_id: 'reti-di-calcolatori', card_id: ip.id, file_path: pngPath, side: 'front' } })
    assert.ok(!r.isError, textOf(r))
    saved = JSON.parse(readFileSync(path.join(repo.decks, 'reti-di-calcolatori.json'), 'utf8')).cards.find(c => c.id === ip.id).image
    assert.match(saved.src, /\.png$/)
    assert.equal(saved.side, 'front')
    assert.ok(!existsSync(path.join(images, 'reti-di-calcolatori', path.basename(oldSvg))))

    // un file che non è un'immagine viene rifiutato
    const txtPath = path.join(repo.base, 'segreto.txt')
    writeFileSync(txtPath, 'password')
    r = await client.callTool({ name: 'attach_image', arguments: { deck_id: 'reti-di-calcolatori', card_id: ip.id, file_path: txtPath } })
    assert.ok(r.isError)

    // percorsi della repo inesistenti e indirizzi non sicuri rifiutati
    r = await client.callTool({ name: 'update_card', arguments: { deck_id: 'reti-di-calcolatori', card_id: ip.id, image: { src: '/images/reti-di-calcolatori/manca.png' } } })
    assert.ok(r.isError)
    r = await client.callTool({ name: 'update_card', arguments: { deck_id: 'reti-di-calcolatori', card_id: ip.id, image: { src: 'javascript:alert(1)' } } })
    assert.ok(r.isError)

    // un mazzo esportato dall'app con una foto incorporata
    const exported = path.join(repo.base, 'mazzo-telefono.json')
    writeFileSync(exported, JSON.stringify({ id: 'dal-telefono', title: 'Dal telefono', color: 'pink', cards: [
      { id: 'c1', front: 'Con foto', back: 'x', image: { src: `data:image/png;base64,${png.toString('base64')}`, caption: 'slide' } },
      { id: 'c2', front: 'Foto rimasta sul telefono', back: 'y', image: { src: 'local:img-0a1b2c3d4e5f' } },
      { id: 'c3', front: 'Senza foto', back: 'z' },
    ] }))
    r = await client.callTool({ name: 'import_deck_file', arguments: { file_path: exported } })
    assert.ok(!r.isError, textOf(r))
    assert.match(textOf(r), /3 carte e 1 immagini/)
    assert.match(textOf(r), /1 immagini non importate/)
    const imported = JSON.parse(readFileSync(path.join(repo.decks, 'dal-telefono.json'), 'utf8'))
    assert.equal(imported.color, 'pink')
    assert.equal(imported.cards[0].id, 'c1')
    assert.match(imported.cards[0].image.src, /^\/images\/dal-telefono\/c1-[0-9a-f]{8}\.png$/)
    assert.equal(imported.cards[1].image, undefined)
    r = await client.callTool({ name: 'import_deck_file', arguments: { file_path: exported } })
    assert.ok(r.isError)
    assert.match(textOf(r), /replace/)

    // eliminare la carta cancella anche la sua immagine
    r = await client.callTool({ name: 'delete_cards', arguments: { deck_id: 'dal-telefono', card_ids: ['c1'] } })
    assert.ok(!r.isError)
    assert.deepEqual(readdirSync(path.join(images, 'dal-telefono')), [])

    // pubblicazione: commit delle sole cartelle decks e public/images + push sul remoto
    writeFileSync(path.join(repo.work, 'altro.txt'), 'non va pubblicato')
    r = await client.callTool({ name: 'publish_decks', arguments: { message: 'Mazzo di reti' } })
    assert.ok(!r.isError, textOf(r))
    const log = repo.git(['log', '--oneline', 'main'], repo.remote)
    assert.match(log, /Mazzo di reti/)
    const tracked = repo.git(['ls-tree', '-r', '--name-only', 'main'], repo.remote)
    assert.match(tracked, /public\/images\/reti-di-calcolatori\/.+\.png/)
    assert.match(tracked, /decks\/dal-telefono\.json/)
    assert.doesNotMatch(tracked, /altro\.txt/)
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
