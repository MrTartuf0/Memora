# Memora

Flashcard personali, senza piattaforme esterne.

- **App web** (Nuxt 4, statica) da pubblicare su Netlify e installare sul telefono come app. Funziona anche offline.
- **Mazzi come file JSON** nella cartella `decks/`: versionati su GitHub, modificabili a mano o da un LLM.
- **Server MCP** con cui un LLM (Claude Desktop, Claude Code, ecc.) crea, corregge e pubblica i mazzi.

Nell'app: studio con ripetizione spaziata, ripasso di tutte le carte, solo le difficili, **simulazione orale** con domande estratte a caso, editor delle carte, import da testo o file (JSON, markdown, export di Anki/Quizlet), export in JSON e backup dei progressi.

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
  "cards": [
    {
      "id": "q01",
      "front": "Cos'è TCP?",
      "back": "Protocollo di trasporto **affidabile** e orientato alla connessione.\n\n- handshake a tre vie\n- controllo di flusso",
      "tags": ["trasporto"],
      "source": "Slide 4"
    }
  ]
}
```

Le risposte sono in markdown: `**parola**` diventa evidenziata, `` `comando` `` è codice, le righe con `- ` o `1. ` sono elenchi. Gli `id` delle carte servono a tenere i progressi: se correggi una carta lascia lo stesso id.

### Modifiche fatte dall'app

I mazzi della repo nell'app sono di sola lettura: se modifichi, aggiungi o elimini carte dal telefono, le modifiche restano su quel dispositivo (il mazzo mostra un avviso). Per renderle definitive usa **Esporta JSON** e sostituisci il file in `decks/`. I mazzi creati o importati nell'app restano anch'essi sul dispositivo finché non li esporti in `decks/`.

### Progressi

Progressi, mazzi locali e impostazioni stanno nel browser (localStorage). Da **Impostazioni → Backup** puoi scaricarli e ripristinarli, ad esempio per passarli dal telefono al computer.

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

Variabile facoltativa: `MEMORA_DECKS_DIR` per usare un'altra cartella di mazzi.

### Strumenti

| Strumento | Cosa fa |
| --- | --- |
| `list_decks` | elenca i mazzi con numero di carte, carte senza risposta e tag |
| `get_deck` | legge un mazzo con gli id delle carte (anche filtrato per tag) |
| `create_deck` | crea un mazzo, con o senza carte |
| `add_cards` | aggiunge carte saltando le domande già presenti |
| `update_card` | corregge domanda, risposta, tag o fonte di una carta |
| `delete_cards` | elimina carte |
| `update_deck` | cambia titolo o descrizione |
| `publish_decks` | commit della sola cartella `decks/` e push su GitHub (Netlify ripubblica) |

C'è anche il prompt **`crea_flashcard`**: dai all'LLM il materiale (dispense, appunti, domande d'esame) e lui crea il mazzo seguendo le regole del server, ti fa un riepilogo e ti chiede se pubblicare.

Esempio di richiesta:

> Ti allego le dispense di Reti. Crea in Memora un mazzo con le domande che potrebbero chiedermi all'orale, risposte brevi con le parole chiave in grassetto e la pagina della dispensa come fonte. Poi pubblicalo.

## Struttura

```
app/                 app Nuxt
  pages/             mazzi, mazzo, studio, simulazione, import, impostazioni
  components/        scheda, editor, finestre
  composables/       archivio (mazzi della repo + dati locali) e notifiche
  utils/             ripetizione spaziata, parser di import, markdown sicuro
decks/               i mazzi (JSON)
mcp/                 server MCP
public/              icone, manifest e service worker (offline)
tests/               test con node:test
```

La ripetizione spaziata è una versione semplificata di SM-2: *Di nuovo* fa tornare la carta dopo un minuto, *Difficile* dopo 10 minuti (o allunga poco l'intervallo), *Bene* dopo 1 giorno e poi intervalli crescenti, *Facile* dopo 3 giorni.
