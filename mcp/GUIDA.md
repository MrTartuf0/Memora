# Guida per creare i mazzi di Memora

Memora è un'app di flashcard per preparare un esame. I mazzi sono file JSON nella cartella `decks/` della repo: l'app li legge da lì, Netlify la pubblica e le carte arrivano sul telefono. Questa guida vale per qualunque LLM che crea o corregge carte, con il server MCP o modificando i file a mano.

## Il flusso di lavoro

1. **Contesto dell'esame.** Prima di scrivere carte leggi `materiale/<corso>/esame.md` se esiste: tipo d'esame, data, domande note, cosa chiede il docente. Se non c'è, chiedi all'utente almeno il tipo d'esame (orale, scritto, quiz), la data e se esistono domande d'esame o di esercitazione.
2. **Materiale.** Leggi le dispense una alla volta (`materiale/<corso>/` oppure i file allegati alla chat). Se il materiale è lungo lavora per capitoli: crea le carte di un capitolo, poi passa al successivo.
3. **Piano.** Elenca gli argomenti e quante carte per argomento. Se esistono domande d'esame, ogni domanda diventa una carta e viene prima di tutto il resto.
4. **Mazzo.** Con `list_decks` controlla se il mazzo esiste già. Poi `create_deck` (titolo, colore, `exam_date`, `sources` con una fonte per ogni dispensa) oppure `add_cards` a blocchi di 20-30 carte. Ogni carta indica in `ref` la dispensa e la pagina dove rileggere l'argomento, e in `quiz` la risposta giusta in breve con 3 risposte sbagliate verosimili (servono al primo livello di «Impara a livelli»).
5. **Schemi.** Per le carte che descrivono un processo, un ciclo, una sequenza, una gerarchia, un confronto o una linea del tempo disegna uno schema e attaccalo con `attach_image`.
6. **Controllo.** `check_deck` segnala risposte troppo lunghe, parole chiave mancanti, doppioni, immagini mancanti, rimandi a fonti che il mazzo non ha e scelte multiple dove la giusta si riconosce dalla lunghezza. Correggi con `update_card`.
7. **Riepilogo.** Di' all'utente quante carte hai creato, su quali argomenti, quali schemi hai disegnato e quali domande non hanno trovato risposta nel materiale. Chiedi se pubblicare con `publish_decks`.

## Il formato

```json
{
  "id": "reti-di-calcolatori",
  "title": "Reti di calcolatori",
  "description": "Le domande dell'orale di giugno",
  "color": "green",
  "examDate": "2027-06-14T09:30:00.000Z",
  "sources": [
    { "id": "slide-4", "title": "Slide 4 – Livello di trasporto", "file": "04_trasporto.pdf" }
  ],
  "cards": [
    {
      "id": "q01",
      "front": "Che differenza c'è tra TCP e UDP?",
      "back": "- **TCP**: orientato alla **connessione**, affidabile, riordina e ritrasmette\n- **UDP**: **senza connessione**, veloce, nessuna garanzia di consegna",
      "tags": ["trasporto"],
      "source": "Slide 4",
      "ref": { "source": "slide-4", "page": 12 },
      "quiz": {
        "correct": "TCP stabilisce una connessione ed è affidabile; UDP non ha connessione ed è più veloce",
        "wrong": [
          "TCP non ha connessione ed è più veloce; UDP stabilisce una connessione ed è affidabile",
          "Entrambi stabiliscono una connessione, ma solo UDP ritrasmette i pacchetti persi",
          "TCP lavora a livello di rete, UDP a livello di applicazione: per questo è più lento"
        ]
      },
      "note": "TCP = telefonata, UDP = cartolina",
      "image": { "src": "/images/reti-di-calcolatori/q01.svg", "side": "back" }
    }
  ]
}
```

- `id` del mazzo: il nome del file, minuscole, numeri e trattini.
- `color`: `yellow`, `pink`, `blue`, `green`, `orange`, `lilac` o `white`.
- `examDate`: data e ora dell'esame. Sul telefono compare il conto alla rovescia e nessuna carta viene rimandata a dopo l'esame.
- `sources`: le dispense e le slide del corso. `id` breve (minuscole, numeri, trattini), `title` come lo legge lo studente, `file` il nome del PDF. Il PDF **non va nella repo** (è materiale del docente): nell'app lo studente lo collega dal suo dispositivo e l'app lo riconosce dal nome del file.
- `id` delle carte: servono a tenere i progressi. Correggendo una carta non cambiarle l'id.
- `image.src`: un file in `public/images/<id-mazzo>/` oppure un indirizzo `https://`. `side` è `back` (predefinito, sul retro con la risposta) o `front` (sul fronte, come indizio).

## Come scrivere le carte

- **Una carta, un concetto.** La domanda è formulata come la farebbe il docente all'esame.
- **Risposta da dire a voce in 30-60 secondi**: da 1 a 6 righe, con elenchi brevi.
- **Parole chiave in grassetto**: nell'app sono evidenziate e il foglio rosso le copre finché lo studente non prova a ricordarle. Metti in grassetto termini, nomi e numeri da dire all'esame, non frasi intere: di solito da 2 a 6 per carta.
- `comandi`, percorsi e nomi di file tra backtick; elenchi con `- ` e passaggi in ordine con `1. `.
- **Fasi e sequenze** come elenco numerato, con il nome della fase in grassetto all'inizio di ogni voce: `1. **Preparazione**: …`. Con almeno tre voci, il secondo livello di «Impara a livelli» chiede di metterle in ordine usando proprio quei nomi.
- Il secondo livello, per le altre carte, nasconde alcune parole in grassetto e le fa scegliere tra altre parole del mazzo: per questo le parole chiave devono essere brevi (un termine, un nome, un numero, al massimo poche parole) e riconoscibili anche fuori dalla frase.
- `source`: da dove viene la risposta, in parole (dispensa, slide, laboratorio).
- `ref`: dove rileggere l'argomento, `{ "source": "<id della fonte>", "page": <n> }`. La pagina è quella del **file PDF** come la mostra il lettore (1 = prima pagina del file), non il numero stampato in fondo alla pagina: dalla carta l'app apre il PDF proprio lì. Scegli la pagina dove l'argomento comincia. Se la risposta non viene da un PDF (per esempio da un laboratorio), lascia `ref` fuori.
- `quiz`: la scelta multipla del primo livello di «Impara a livelli», dove lo studente **riconosce** la risposta prima di doverla ricordare tutta. `correct` è la risposta in breve (una frase, al massimo due); `wrong` sono 3 risposte sbagliate **verosimili**: stesso argomento, stessa lunghezza e stesso stile della giusta, errori che uno studente farebbe davvero (fasi scambiate, la definizione di un concetto vicino, un numero sbagliato). Mai assurde, e mai più corte della giusta: si indovinerebbe dalla lunghezza. Senza `quiz` l'app ricava le opzioni dalle risposte delle altre carte, ma vengono peggio.
- `note` è un post-it scritto a mano sulla carta: usalo solo per un trucco che aiuta a ricordare (un acronimo, una frase, la differenza con un concetto che si confonde). Al massimo due righe.
- `tags`: argomenti brevi, minuscoli, con i trattini. Da 4 a 10 argomenti per mazzo: nell'app diventano le linguette colorate delle carte.
- **Fedeltà al materiale.** Non inventare fatti. Se una risposta non c'è nel materiale, dillo all'utente invece di completarla a memoria.
- Scrivi nella lingua del materiale e dell'esame.

## Schemi e immagini

Parole e immagine insieme si ricordano meglio della sola parola. Uno schema serve quando la risposta ha una struttura: fasi, cicli, confronti, gerarchie, linee del tempo, "che cosa prova ogni artefatto". Per le definizioni brevi non serve.

- `attach_image` accetta un file del computer (per esempio lo screenshot di una slide), un indirizzo `https://` oppure uno schema SVG scritto da te.
- **Lo schema dice le stesse cose della risposta**, organizzate nello spazio. Non aggiungere fatti.
- **Stile degli SVG**: `viewBox` largo 600; un rettangolo bianco come sfondo; linee e testo `#23201b`; testo secondario `#5d574d`; numeri e frecce di accento `#2443a6`; testo di almeno 22 px con `font-family="'Source Sans 3', 'Helvetica Neue', Arial, sans-serif"`; riquadri con angoli arrotondati e bordo di 2,5 px.
- **Parole chiave in rosso `#ff0a32`**, le stesse in grassetto nella risposta. Il foglio rosso dell'app le nasconde: lo studente vede la struttura dello schema e prova a ricordarle.
- Nell'SVG solo forme e testo: niente script, link, immagini esterne o font scaricati (vengono rifiutati).
- Carte simili (per esempio le fasi dello stesso processo) possono usare lo stesso schema, con evidenziata la parte della carta: diventano una mappa unica.
- `side: "front"` solo se l'immagine non rivela la risposta.

## Pubblicare

`publish_decks` fa commit delle sole cartelle `decks/` e `public/images/` e push su GitHub. Netlify ripubblica l'app in un paio di minuti; sul telefono basta riaprire Memora.

Un mazzo modificato sul telefono (post-it, foto delle slide) si porta nella repo così: nell'app "Esporta JSON", poi `import_deck_file` con il percorso del file scaricato.

## Senza server MCP

Se gli strumenti di Memora non sono disponibili, scrivi il mazzo in JSON nel formato qui sopra. L'utente lo incolla in Memora (Importa carte) oppure lo salva come `decks/<id>.json`. In questo caso le immagini possono essere solo indirizzi `https://` o file già presenti in `public/images/`.
