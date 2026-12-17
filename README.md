# Memora

Flashcard personali, senza piattaforme esterne.

- **App web** (Nuxt 4, statica) da pubblicare su Netlify e installare sul telefono come app. Funziona anche offline.
- **Mazzi come file JSON** nella cartella `decks/`: versionati su GitHub, modificabili a mano o da un LLM.
- **Server MCP** con cui un LLM (Claude Desktop, Claude Code, ecc.) crea, corregge e pubblica i mazzi.

Nell'app: studio con ripetizione spaziata, ripasso di tutte le carte, solo le difficili, **simulazione orale** con domande estratte a caso (e la tua risposta registrata), **immagini e schemi** sulle carte, **foglio rosso** sulle parole chiave, **post-it** da attaccare alle carte, editor delle carte, import da testo o file (JSON, markdown, export di Anki/Quizlet), export in JSON e backup dei progressi.

## Le tecniche di memoria

- **Richiamo attivo e ripetizione spaziata**: prima rispondi, poi giri la carta; le carte tornano quando stai per dimenticarle.
- **Ripasso verso l'esame**: se il mazzo ha la data dell'esame, nessuna carta viene rimandata a dopo l'esame. Il prossimo ripasso arriva al massimo a metà del tempo che manca, così ogni carta passa ancora qualche volta, anche la mattina stessa.
- **Parole e immagini insieme** (*dual coding*): a ogni carta si può attaccare un'immagine, sul retro con la risposta o sul fronte come indizio. Dal telefono si scatta o si sceglie una foto (anche lo screenshot di una slide): viene ridotta e salvata sul dispositivo, in IndexedDB, e funziona offline.
- **Foglio rosso**: con il foglio rosso attivo le parole chiave sono scritte con un rosso che sotto il foglio sparisce. Prima provi a ricordarle guardando il resto della risposta e la struttura dello schema; poi tocchi il foglio per toglierlo o tiri la linguetta per scoprire una riga alla volta. Si accende e si spegne dalla sessione di studio o dalle impostazioni.
- **Simulazione orale registrata**: rispondi a voce, poi ti riascolti e confronti con la risposta. Le registrazioni restano in memoria e spariscono quando chiudi la simulazione.
- **Post-it** per i trucchi da ricordare: acronimi, frasi, differenze da non confondere.

## Il design

L'interfaccia è una scrivania, perché sulla carta si ricorda anche *dove* stava un'informazione. Il tavolo è fatto di listelli di tavole da skateboard riciclate; di giorno lo illumina il sole da una finestra, di sera una lampada (Impostazioni, Aspetto). Sul tavolo ci sono una matita da disegno tecnico, i post-it e le schede:

- **La home è la scrivania**: ogni mazzo è una pila di cartoncini colorati tenuta da una molletta, sempre nello stesso posto; lo spessore dice quante carte ha. Un post-it riassume cosa c'è da fare oggi e quanto manca all'esame.
- **Ogni mazzo è uno schedario** con il metodo Leitner: le carte nuove in una pila sul tavolo, le altre in cinque scomparti. Quando sai una carta passa allo scomparto dopo, quando la sbagli torna nel primo; quelle da ripassare sporgono col bordo rosso.
- **Ogni carta ha punti di riferimento fissi**: il numero nel mazzo e la linguetta dell'argomento, sempre nella stessa posizione e dello stesso colore.
- **Le risposte sono scritte sulle righe** della scheda, le parole chiave sono evidenziate, i trucchi per ricordare stanno sui post-it scritti a mano.
- **Le immagini sono stampe fissate con lo scotch** sulla carta; si toccano per vederle a tutto schermo. Il foglio rosso è un foglio di plastica rossa trasparente con la sua linguetta.

Caratteri: una sola famiglia, Source, con ruoli fissi. Source Serif per ciò che è stampato sulle schede, Source Sans per l'interfaccia, Source Code per i comandi; la calligrafia (Caveat) solo sui post-it.

## Avvio in locale

Serve Node.js 22.18 o più recente.

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # test di parser, ripetizione spaziata e server MCP
npm run generate   # sito statico in .output/public
```

## Pubblicare su Netlify

1. Fai push della repo su GitHub.
2. Su Netlify: **Add new project → Import an existing project → GitHub** e scegli la repo `Memora`.
3. Le impostazioni di build sono già in `netlify.toml` (`npm run generate`, cartella `.output/public`): premi **Deploy**.

Da lì ogni push su `main` ripubblica l'app, compresi i mazzi nuovi o modificati.

### Sul telefono

Apri l'indirizzo Netlify e installa l'app:
- **iPhone (Safari)**: Condividi → Aggiungi alla schermata Home
- **Android (Chrome)**: menu ⋮ → Installa app

## I mazzi

Ogni file `decks/<id>.json` è un mazzo; l'id è il nome del file.

```json
{
  "id": "reti-di-calcolatori",
  "title": "Reti di calcolatori",
  "description": "Facoltativa",
  "color": "green",
  "cards": [
    {
      "id": "q01",
      "front": "Cos'è TCP?",
      "back": "Protocollo di trasporto **affidabile** e orientato alla connessione.\n\n- handshake a tre vie\n- controllo di flusso",
      "tags": ["trasporto"],
      "source": "Slide 4",
      "note": "TCP = telefonata, UDP = cartolina"
    }
  ]
}
```

`color` (facoltativo) è il colore del cartoncino: `yellow`, `pink`, `blue`, `green`, `orange`, `lilac` o `white`. `note` (facoltativo) è il post-it attaccato alla carta.

`image` (facoltativo) è l'immagine della carta:

```json
"image": { "src": "/images/reti-di-calcolatori/q01.webp", "caption": "Slide 4", "side": "back" }
```

`src` è un file in `public/images/<id-mazzo>/` (pubblicato da Netlify insieme all'app) oppure un indirizzo `https://`. `side` è `back` (predefinito, sul retro con la risposta) o `front` (sul fronte, come indizio). Gli schemi del mazzo d'esame sono in `public/images/lab-gestione-emergenza/`: riprendono le informazioni della risposta, con le parole chiave in rosso `#ff0a32` perché il foglio rosso le copra.

Le risposte sono in markdown: `**parola**` diventa evidenziata, `` `comando` `` è codice, le righe con `- ` o `1. ` sono elenchi. Gli `id` delle carte servono a tenere i progressi: se correggi una carta lascia lo stesso id.

### Modifiche fatte dall'app

I mazzi della repo nell'app sono di sola lettura: se modifichi, aggiungi o elimini carte dal telefono, le modifiche restano su quel dispositivo (il mazzo mostra un avviso). Per renderle definitive usa **Esporta JSON** e sostituisci il file in `decks/`, oppure chiedi all'LLM di usare `import_deck_file` del server MCP: le foto fatte dal telefono sono dentro il file esportato e finiscono in `public/images/`. I mazzi creati o importati nell'app restano anch'essi sul dispositivo finché non li esporti in `decks/`. **Copia JSON** lascia fuori le foto del telefono, che renderebbero il testo enorme.

### Progressi

Progressi, mazzi locali, date degli esami e impostazioni stanno nel browser (localStorage), le foto in IndexedDB. Da **Impostazioni → Backup** puoi scaricarli e ripristinarli, foto comprese, ad esempio per passarli dal telefono al computer.

## Server MCP

Il server sta in `mcp/server.mjs` e comunica via stdio. Dopo `npm install` va solo registrato nel client.

**Claude Code**

```bash
claude mcp add memora -- node /Users/vitaliy/Memora/mcp/server.mjs
```

**Claude Desktop** (`~/Library/Application Support/Claude/claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "memora": {
      "command": "node",
      "args": ["/Users/vitaliy/Memora/mcp/server.mjs"]
    }
  }
}
```

Se usi nvm e Claude Desktop non trova `node`, metti in `command` il percorso completo che ti dà `which node`.

Altri client MCP (Cursor, Gemini CLI, opencode…) usano la stessa configurazione: comando `node`, argomento il percorso di `mcp/server.mjs`.

Variabili facoltative: `MEMORA_DECKS_DIR` per usare un'altra cartella di mazzi, `MEMORA_IMAGES_DIR` per le immagini (predefinita: `public/images` accanto a `decks/`).

### Strumenti

| Strumento | Cosa fa |
| --- | --- |
| `list_decks` | elenca i mazzi con numero di carte, carte senza risposta, con post-it, con immagine e tag |
| `get_deck` | legge un mazzo con gli id delle carte (anche filtrato per tag) |
| `create_deck` | crea un mazzo, con o senza carte, e ne sceglie il colore |
| `add_cards` | aggiunge carte (anche con post-it) saltando le domande già presenti |
| `update_card` | corregge domanda, risposta, tag, fonte, post-it o immagine di una carta |
| `attach_image` | attacca a una carta un file del computer, un'immagine da un indirizzo https o uno schema SVG scritto dall'LLM; il file va in `public/images/<mazzo>/` |
| `import_deck_file` | porta nella repo un mazzo esportato dall'app, con le foto incluse nel file |
| `delete_cards` | elimina carte |
| `update_deck` | cambia titolo, descrizione o colore |
| `publish_decks` | commit delle sole cartelle `decks/` e `public/images/` e push su GitHub (Netlify ripubblica) |

Gli SVG passano un controllo: niente script, gestori di eventi, contenuti incorporati o risorse esterne. Le immagini accettate sono PNG, JPEG, WebP, GIF e SVG fino a 3 MB, riconosciute dal contenuto e non dal nome. `netlify.toml` serve `/images/*` con una Content-Security-Policy che impedisce di eseguire qualsiasi cosa anche aprendo un SVG da solo.

C'è anche il prompt **`crea_flashcard`**: dai all'LLM il materiale (dispense, appunti, domande d'esame) e lui crea il mazzo seguendo le regole del server, aggiunge un post-it dove c'è una trappola, ti fa un riepilogo e ti chiede se pubblicare.

Esempio di richiesta:

> Ti allego le dispense di Reti. Crea in Memora un mazzo con le domande che potrebbero chiedermi all'orale, risposte brevi con le parole chiave in grassetto e la pagina della dispensa come fonte. Poi pubblicalo.

## Struttura

```
app/                 app Nuxt
  pages/             mazzi, mazzo, studio, simulazione, import, impostazioni
  components/        scheda, foglio rosso, stampe, pila con molletta, schedario, post-it, editor
  composables/       archivio (mazzi della repo + dati locali), registratore, notifiche
  utils/             ripetizione spaziata e scomparti, parser di import, markdown sicuro, immagini (IndexedDB)
decks/               i mazzi (JSON)
mcp/                 server MCP
public/              icone, manifest, service worker (offline), legno del tavolo
  images/            immagini e schemi delle carte, una cartella per mazzo
tests/               test con node:test
```

La ripetizione spaziata è una versione semplificata di SM-2: *Di nuovo* fa tornare la carta dopo un minuto, *Difficile* dopo 10 minuti (o allunga poco l'intervallo), *Bene* dopo 1 giorno e poi intervalli crescenti, *Facile* dopo 3 giorni. Con la data dell'esame nessun intervallo supera metà del tempo che manca all'esame.
