# Memora

Flashcard personali, senza piattaforme esterne.

- **App web** (Nuxt 4, statica) da pubblicare su Netlify e installare sul telefono come app. Funziona anche offline.
- **Mazzi come file JSON** nella cartella `decks/`: versionati su GitHub, modificabili a mano o da un LLM.
- **Server MCP** con cui un LLM (Claude Desktop, Claude Code, ecc.) crea, corregge e pubblica i mazzi.

Nell'app: studio con ripetizione spaziata, ripasso di tutte le carte, solo le difficili, **simulazione orale** con domande estratte a caso (e la tua risposta registrata), **immagini e schemi** sulle carte, **foglio rosso** sulle parole chiave, **post-it** da attaccare alle carte, editor delle carte, import da testo o file (JSON, markdown, export di Anki/Quizlet), export in JSON e backup dei progressi.

## Le tecniche di memoria

- **Impara a livelli**, per le carte mai studiate: lezioni di 8 carte, ognuna vista tre volte e sempre più difficile. Livello 1, *riconosci*: scegli la risposta giusta tra quattro (le sbagliate sono verosimili, scritte nel mazzo in `quiz`). Livello 2, *completa*: inserisci le parole chiave che mancano nella risposta, o metti in ordine le fasi quando la risposta è un elenco numerato. Livello 3, *ricorda*: la flashcard, dove le carte entrano nello schedario. Chi sbaglia rifà l'esercizio alla fine del livello; finita una lezione, la prossima prende le 8 carte dopo. La lezione si salva sul dispositivo a ogni risposta: chiudendo l'app si riprende dallo stesso punto, anche a metà delle flashcard.
- **Richiamo attivo e ripetizione spaziata**: prima rispondi, poi giri la carta; le carte tornano quando stai per dimenticarle.
- **Ripasso verso l'esame**: se il mazzo ha la data dell'esame, nessuna carta viene rimandata a dopo l'esame. Il prossimo ripasso arriva al massimo a metà del tempo che manca, così ogni carta passa ancora qualche volta, anche la mattina stessa.
- **Parole e immagini insieme** (*dual coding*): a ogni carta si può attaccare un'immagine, sul retro con la risposta o sul fronte come indizio. Dal telefono si scatta o si sceglie una foto (anche lo screenshot di una slide): viene ridotta e salvata sul dispositivo, in IndexedDB, e funziona offline.
- **Foglio rosso**: con il foglio rosso attivo le parole chiave sono scritte con un rosso che sotto il foglio sparisce. Prima provi a ricordarle guardando il resto della risposta e la struttura dello schema; poi ogni tocco sul foglio fa un buco sopra la prossima parola (o sopra quella che tocchi). Sopra il foglio c'è il conto delle parole ancora nascoste; *Scopri tutto*, o un colpo di lato, toglie il foglio, che se ne va da solo quando le hai scoperte tutte. Da tastiera: Spazio o Invio. Si accende e si spegne dalla sessione di studio o dalle impostazioni.
- **Segno del maestro e coriandoli**: dopo ogni voto il foglio si toglie e sulla carta compare un segno a penna rossa, come sui quaderni giapponesi: fiore per *Facile*, cerchio per *Bene*, triangolo per *Difficile*, croce per *Di nuovo*. Le risposte giuste lanciano coriandoli di carta dal tasto premuto; ogni 5 giuste di fila e a fine pila ne piove una manciata, e una pila senza errori si chiude con il bollino col fiore. Il telefono vibra (Android) e, se li accendi, suonano due note. Un secondo tocco salta l'attesa. Tutto si spegne dalle impostazioni, e con "riduci movimento" del telefono o del computer restano solo i segni, senza animazioni: la prima volta l'app lo dice, e nelle impostazioni si possono riaccendere i coriandoli lo stesso.
- **Simulazione orale con il professore**: il professore ti legge la domanda ad alta voce ("Buongiorno. Prima domanda…") e il cronometro parte quando ha finito; il tasto con l'altoparlante gliela fa ripetere. Usa la sintesi vocale del dispositivo (nessun account, nessun costo): la voce si sceglie nelle impostazioni, e su Android se ne scaricano altre da Impostazioni › Sintesi vocale.
- **Simulazione orale registrata**: rispondi a voce, poi ti riascolti e confronti con la risposta. Le registrazioni restano in memoria e spariscono quando chiudi la simulazione.
- **Rileggi sulla dispensa**: ogni carta può rimandare alla pagina del PDF dove l'argomento è spiegato (il segnapagina *pag. 12* sul retro). Le dispense si collegano una volta per dispositivo, dalla pagina del mazzo o dalla carta stessa, e l'app le riconosce dal nome del file; restano solo sul dispositivo, non finiscono nella repo né nei backup. Il mazzo elenca le sue fonti in `sources` e ogni carta indica `ref: { source, page }`.
- **Scorciatoie da tastiera** (sul computer, scritte sui tasti): Spazio o Invio girano la carta e scoprono la prossima parola sotto il foglio rosso, 1–4 danno il voto (1–3 nella simulazione orale). In *Impara a livelli* i numeri scelgono la risposta o la parola, Backspace toglie l'ultima, Invio controlla e va avanti.
- **Post-it** per i trucchi da ricordare: acronimi, frasi, differenze da non confondere.

## Il design

L'interfaccia è una scrivania, perché sulla carta si ricorda anche *dove* stava un'informazione. Il tavolo è fatto di listelli di tavole da skateboard riciclate; di giorno lo illumina il sole da una finestra, di sera una lampada (Impostazioni, Aspetto). Sopra c'è cancelleria giapponese moderna: carta avorio a puntini, bandierine adesive, nastro washi, evidenziatori dai toni tenui, una graffetta, una matita da disegno tecnico.

- **La home è la scrivania**: ogni mazzo è una pila di schede tenuta da una graffetta, con un pezzo di nastro washi del colore del mazzo, sempre nello stesso posto; lo spessore dice quante carte ha. Un post-it con il timbro della data riassume cosa c'è da fare oggi e quanto manca all'esame.
- **Ogni mazzo è uno schedario** di plastica satinata con il metodo Leitner: le carte nuove in una pila sul tavolo, le altre in cinque scomparti con l'etichetta. Quando sai una carta passa allo scomparto dopo, quando la sbagli torna nel primo; quelle da ripassare sporgono col bordo vermiglio.
- **Ogni carta ha punti di riferimento fissi**: in alto i campi stampati *No.* (il numero nel mazzo) e *Data* (l'ultimo ripasso), scritti a mano, e il bollino del colore del mazzo; la bandierina dell'argomento sta sempre nella stessa posizione e ha sempre lo stesso colore.
- **Le risposte sono scritte sulla griglia a puntini**: un puntino ogni 28 px e ogni riga di testo tra due file di puntini, che non toccano mai le lettere, sulle flashcard come in *Impara a livelli*. Quello che è appoggiato sulla carta (stampe, risposte da scegliere, caselle da ordinare) occupa righe intere, così il testo dopo resta sulla griglia; l'intestazione con *No.* e *Data* è una striscia senza puntini, come nei quaderni. Le parole chiave sono passate con l'evidenziatore, i trucchi per ricordare stanno sui post-it scritti a mano.
- **Le immagini sono stampe fissate con il nastro washi** sulla carta; si toccano per vederle a tutto schermo. Il foglio rosso è un foglio di plastica rossa trasparente: ogni parola scoperta è un buco nel foglio.
- **La simulazione orale finisce con i timbri**: tondi, a doppio anello, come i sigilli giapponesi.

Caratteri: una sola famiglia, Source, con ruoli fissi. Source Serif per ciò che è stampato sulle schede, Source Sans per l'interfaccia, Source Code per i comandi; la calligrafia (Caveat) solo dove si scrive a mano: post-it, campi No. e Data, didascalie delle stampe.

## Avvio in locale

Serve Node.js 22.18 o più recente.

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # test di parser, ripetizione spaziata e server MCP
npm run generate   # sito statico in dist
```

## Pubblicare su Netlify

1. Fai push della repo su GitHub.
2. Su Netlify: **Add new project → Import an existing project → GitHub** e scegli la repo `Memora`.
3. Le impostazioni di build sono già in `netlify.toml` (comando `npm run generate`, cartella `dist`) e valgono più di quelle scritte nella pagina di Netlify: premi **Deploy**. Su Netlify Nuxt scrive il sito in `dist` (in locale in `.output/public`, con `dist` come collegamento); `public/_redirects` fa caricare l'app da ogni indirizzo.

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

`color` (facoltativo) è il colore del cartoncino: `yellow`, `pink`, `blue`, `green`, `orange`, `lilac` o `white`. `note` (facoltativo) è il post-it attaccato alla carta. `examDate` (facoltativo) è la data dell'esame: vale su ogni dispositivo, che mostra il conto alla rovescia e non rimanda le carte oltre l'esame, finché non la cambi nell'app.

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

## Creare un mazzo con un LLM

Un LLM che non ha mai visto Memora trova tutto quello che gli serve in tre posti:

- **Il server MCP** gli manda la guida (`mcp/GUIDA.md`) come istruzioni, e la ridà con `get_guide` ai client che non le mostrano. Gli strumenti controllano il formato, salvano gli schemi e con `check_deck` rileggono il mazzo come un revisore.
- **`AGENTS.md` e `CLAUDE.md`** spiegano la repo agli agenti che lavorano nella cartella (Claude Code, Codex, Cursor…).
- **`materiale/<corso>/esame.md`** dice che esame è: tipo, data, domande note, priorità. Senza questo l'LLM non può sapere cosa chiede il tuo docente.

Il flusso:

1. Metti le dispense in `materiale/<corso>/` con il file `esame.md` (modello in `materiale/LEGGIMI.md`). La cartella non va su GitHub.
2. Apri una chat con il server MCP collegato e scrivi: *«Crea le flashcard di <corso> dalla cartella materiale/<corso>»*. In alternativa usa il prompt `crea_flashcard`.
3. L'LLM legge esame e dispense, crea il mazzo con la data dell'esame, disegna gli schemi, controlla con `check_deck` e ti fa un riepilogo.
4. Gli dici di pubblicare: dopo un paio di minuti il mazzo è sul telefono, con il conto alla rovescia dell'esame.

Il client più comodo è Claude Code aperto nella cartella `Memora`: legge `CLAUDE.md`, apre i PDF e lancia i test. Va bene anche l'app di Claude sul computer, con il server MCP registrato e i PDF allegati alla chat.

`npm test` controlla anche i mazzi veri in `decks/`, così un errore fatto a mano o da un LLM si vede prima della pubblicazione.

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
| `get_guide` | la guida completa per creare i mazzi (`mcp/GUIDA.md`) |
| `list_decks` | elenca i mazzi con numero di carte, carte senza risposta, con post-it, con immagine e tag |
| `get_deck` | legge un mazzo con gli id delle carte (anche filtrato per tag) |
| `create_deck` | crea un mazzo, con o senza carte, con colore e data dell'esame |
| `add_cards` | aggiunge carte (anche con post-it) saltando le domande già presenti |
| `update_card` | corregge domanda, risposta, tag, fonte, post-it o immagine di una carta |
| `attach_image` | attacca a una carta un file del computer, un'immagine da un indirizzo https o uno schema SVG scritto dall'LLM; il file va in `public/images/<mazzo>/` |
| `import_deck_file` | porta nella repo un mazzo esportato dall'app, con le foto incluse nel file |
| `delete_cards` | elimina carte |
| `update_deck` | cambia titolo, descrizione, colore o data dell'esame |
| `check_deck` | rilegge un mazzo: risposte troppo lunghe, parole chiave mancanti, doppioni, carte senza fonte o argomento, immagini mancanti |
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
