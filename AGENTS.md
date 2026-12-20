# Memora: istruzioni per gli agenti

Questa repo è Memora, un'app di flashcard (Nuxt 4, statica, pubblicata su Netlify) con il suo server MCP. Di solito ti chiederanno una di due cose: creare o correggere mazzi di carte dal materiale di studio, oppure modificare l'app.

## Creare mazzi dal materiale di studio

Leggi prima `mcp/GUIDA.md`: flusso di lavoro, formato, regole di scrittura e stile degli schemi.

- Il materiale sta in `materiale/<corso>/`: PDF delle dispense, slide, appunti e un file `esame.md` che descrive l'esame (tipo, data, domande note). La cartella resta sul computer e non va su GitHub; vedi `materiale/LEGGIMI.md`.
- Se ci sono gli strumenti MCP di `memora` (get_guide, list_decks, create_deck, add_cards, attach_image, check_deck, publish_decks…) usali: controllano il formato e salvano le immagini nel posto giusto.
- Senza MCP modifica `decks/<id>.json` seguendo la guida e salva gli schemi in `public/images/<id>/`. Poi `npm test` controlla tutti i mazzi: id, grassetti chiusi, immagini esistenti, rimandi alle fonti (`ref`) e scelte multiple (`quiz`).
- Ogni carta ha anche `quiz` (la risposta giusta in breve e 3 sbagliate verosimili, lunghe quanto la giusta): serve a «Impara a livelli», dove lo studente prima riconosce la risposta, poi completa le parole chiave, poi la ricorda tutta.
- Le carte esistenti tengono i progressi dell'utente con il loro `id`: correggendole non cambiare l'id.
- Non fare commit né push senza che l'utente lo chieda.

## Modificare l'app

- Comandi: `npm run dev`, `npm test`, `npm run generate`. L'utente usa bun (`bun install`, `bun dev`).
- Struttura, design e tecniche di memoria sono descritti nel `README.md`.
- Il testo dell'interfaccia è in italiano.
