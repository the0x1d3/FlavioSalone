# Salone PRO — mappa per chi mette le mani nel codice

Gestionale per saloni (PWA, JavaScript senza build). Produzione: Vercel + Postgres Neon.
Fork `Bocelli/SalonePRO` di `the0x1d3/FlavioSalone`; `main` = v1.15.0. UI, commenti e messaggi in italiano.
`README.md` spiega l'app a chi la usa: qui c'è solo dove sta cosa e come si tocca.

## Comandi

| Cosa | Comando |
|---|---|
| Dipendenze | `npm ci` |
| Test | `npm test` → `node --test test/*.test.mjs` (41 test; `browser.test.mjs` vuole Chrome installato, senza Chrome fallisce solo quello) |
| Server locale | `HOST=127.0.0.1 PORT=5173 node test/server.mjs` → PGlite in memoria, password `password-locale-123` |
| Dati demo | `node seed-demo.mjs` (sta nella cartella sopra il repo, non nel repo) |

`test/server.mjs` in locale è modificato per leggere `HOST`: quella riga non va committata.
I dati di PGlite sono in memoria: a ogni riavvio del server vanno ricaricati col seed.

## Backend — `api/` (funzioni Node/serverless, nessun framework)

| File | Cosa c'è |
|---|---|
| `_lib.js` | `handle`, `fail`, `db`, `requireAdmin`, sessione e cookie (`sessionEpoch`, `linkQuery`), `COLS`, `DEFAULT_CONFIG`, `checkConfig`, migrazioni dello schema |
| `data.js` | GET completo, PUT (uno o `items`), DELETE (uno o `ids`), POST = ripristino backup |
| `public.js` | dati del salone e prenotazione pubblica; `calendar.js` = feed `.ics`; `cron.js` = promemoria giornalieri |
| `stamp.js` | timbratura dal QR: PIN del salone (hash scrypt nella riga `secret`, mai nel carico dei dati), cookie `sp_stamp` di 30 giorni, la seduta diventa una visita a prezzo zero. GET pubblico senza PIN = `{salon, pin, trusted}`; PUT/DELETE = il titolare imposta o toglie il PIN |
| `login.js` `signup.js` `team.js` | accesso (password del salone o email+password del collaboratore), creazione salone (pubblica), collaboratori |
| `notify.js` `_notify.js` | SMS (Comandi Rapidi iPhone/Android), push web, registro invii — **non toccare senza richiesta esplicita** |
| `admin.js` | pannello dei saloni per chi gestisce la piattaforma |

## Frontend — `public/` (script classici, globali condivisi, nessun bundler)

| File | Cosa c'è |
|---|---|
| `index.html` | tutte le sezioni in un file; i modali sono in fondo |
| `common.js` | `$`, `esc`, `fmtDate`, `dayLabel`, `euro`, `waNumber`, `toast`, `openModal`/`closeModal` (pila `modalStack`: vince l'ultimo aperto), Esc, registro `actions` per `data-click`/`data-change`/`data-input`/`data-submit`/`data-toggle`/`data-focus` |
| `js/app.js` | stato `db`, `renderAll()`, `showTab` e rotte URL, `todayStr`, `newId` |
| `js/api-sync.js` | `api()`, `persist()` (coda offline), `reload`, `login`/`signup`/`logout`, notifiche di prenotazione nuova |
| `js/agenda.js` | viste giorno/settimana/mese, `renderAgenda`, `openApptModal`, `openContact`, `contactPreset`, promemoria, `nowHHMM` |
| `js/clienti.js` | schede clienti, foto (`shrink`, `addPhotos`), `renderBirthdays`, abbonamenti (`renderPasses`, `createPass`, `openPass`, `openStamp`, `stampPass`, `closePass`), `openClientCard` |
| `timbra.html` `timbra.css` `timbra.js` | pagina pubblica `/timbra/<codice>` (rewrite in `vercel.json`), quella che apre il QR degli abbonamenti: 4 caselle per il PIN, poi il timbro. Prima del PIN il server non manda nessun dato della cliente |
| `js/listino.js` | servizi e cartelle (`renderServices`, `saveServiceEdit`) |
| `js/magazzino.js` | `renderInventory`, `addProduct`, `changeQty` |
| `js/impostazioni.js` | `loadConfigUI`/`saveConfig`, `saveBirthday`, SMS e push (`saveNotifPrefs`, `enablePush`), backup, account, collaboratori, saloni |
| `js/novita.js` | `NEWS`: una voce per ogni aggiornamento visibile |
| `prenota.html` `js/prenota.js` `prenota.css` | pagina pubblica di prenotazione |
| `sw.js` | service worker: `CACHE = 'salone-pro-vN'` + `SHELL` (file da tenere per l'offline) |
| `vendor/` | solo librerie vendorizzate con la loro licenza (Geist, Phosphor, qrcode) |

## Dati

Tabella unica `docs (salon, col, id, data jsonb)`. `COLS` = `config`, `services`, `clients`, `inventory`, `appointments`, `passes`.
`photos` sta a parte (GET `/api/data?photos=<id cliente>`). Altre tabelle: `salons`, `users`, `members`, `hits`. SMS, segreti e dispositivi push restano lato server.
Una collezione nuova si aggiunge in `COLS` + `passes: []` in `data.js` (GET) e nel `db` iniziale di `app.js`.

```
cliente      { id, name, phone, birthday:'YYYY-MM-DD', allergy, formula, notes, gdprConsent, healthConsent, gdprDate, since, source }
appuntamento { id, clientId?, clientName, phone, date, time, end, duration, services[], price, notes, source:'web'|'abbonamento', createdAt }
abbonamento  { id, clientId, name, service, total, price, code, used:[{date,time,apptId}], status:'active'|'closed', created, closedAt? }
config       { salonName, openTime, closeTime, slotMinutes, closedDays[], breaks[], closures[], recallWeeks, sms{...}, birthday{enabled,days,discount}, ... }
```

Una timbratura di abbonamento crea **anche** un appuntamento a prezzo 0 (`source: 'abbonamento'`): agenda e storico mostrano la stessa visita.

## Convenzioni (non negoziabili)

- Italiano in interfaccia e commenti; testi brevi e concreti, niente inglese a schermo.
- Niente `onclick` o script inline (la CSP in `vercel.json` li blocca): `data-click` + funzione in `actions`.
- Ogni modifica visibile: bump di `CACHE` in `sw.js` e voce in `js/novita.js`.
- Riusare classi e token esistenti (`base.css`, `admin.css`): un solo accento (`--accent` rosa), radius da variabili.
- Icone solo da `vendor/phosphor.css`: verificare prima con `grep -c "\.ph-nome:before" public/vendor/phosphor.css` (il set è ridotto).
- Mobile prima: controllare 320 / 360 / 390 px e desktop, tema chiaro e scuro, niente scorrimento laterale.
- Validare ai confini (`checkConfig`, `checkPhoto`), dati sempre per salone, niente segreti né dati sensibili nel client.
- Non toccare per iniziativa propria: notifiche (SMS/push/cron), login, schema del database, variabili d'ambiente, deploy.

## Storico dei cambiamenti (audit)

Branch `locale/compleanno-e-contatti`, tagliato da `main` (`be099a9`, v1.15). Tutti i commit del 28/11/2026.

| Commit | Cosa cambia | Perché |
|---|---|---|
| `e860fd1` | Compleanno in scheda cliente, testi pronti, sconto in Impostazioni | ricordare le clienti senza scrivere i messaggi a mano |
| `bb23bc4` | Abbonamenti con QR e timbrature; modali nell'ordine di apertura | vendere pacchetti di sedute |
| `70946b4` | Riga abbonamento leggibile sul telefono | si leggeva male a 360px |
| `b272e2b` | Agenda senza scorrimento laterale a 320px | telefoni piccoli |
| `34793a2` | Un codice sbagliato non timbra più; CSS ridondante tolto | si poteva timbrare l'abbonamento aperto per errore |
| `d26f9ae` | `AGENTS.md` (questa mappa) | riprendere il lavoro senza rileggere tutto |
| `27a0735` | Logo del salone al centro del QR (livello H, PNG ridotto) | QR riconoscibile dal salone |
| `2885322` | Il QR diventa il link `/timbra/<codice>`: la cliente mette il PIN del salone, la seduta entra in agenda a prezzo zero, il telefono la ricorda 30 giorni. Tolta la fotocamera interna all'app | timbrare senza passare dal gestionale |
| `1731b89` | Cambiare il PIN dimentica i telefoni già riconosciuti | senza questo, il ricordo durava 30 giorni anche dopo il cambio PIN |

Decisioni prese col titolare, da non rimettere in discussione senza chiedergli:

- **PIN unico per salone**, 4 cifre, scelto in Impostazioni; hash nella riga `secret`, mai nel carico dei dati. Il telefono lo ricorda 30 giorni; cambiando il PIN il ricordo cade.
- **Nessun limite giornaliero di timbrature**: la stessa cliente può timbrare due o tre volte nello stesso giorno (viene con un'amica). L'unico freno è il conteggio delle sedute dell'abbonamento.
- **La fotocamera dentro l'app è stata tolta**: il QR ora è un link, lo apre la fotocamera di sistema (iPhone e Android), che legge meglio.
- **Il pulsante Timbra dal gestionale resta**, con il codice scritto sotto il QR, per quando il telefono non legge.

Verifica attuale: `npm test` 44 test verdi; `test/browser.test.mjs` non parte qui (manca Chrome).

Aperto: decidere se chiudere l'iscrizione pubblica (`signup.js` + pulsante "Crea il tuo salone" in `index.html`).

## Come prendere una richiesta

1. Cerca il nome della funzione o il testo a schermo (`grep`/code search) per arrivare al file giusto da questa mappa.
2. Leggi solo la sezione interessata; il resto è segnalato qui.
3. Modifica riusando le classi e gli helper esistenti; niente dipendenze nuove per poche righe.
4. Bump `sw.js` + voce `novita.js` se si vede qualcosa in più a schermo.
5. `npm test` + prova nel server locale con i dati demo.
6. Push, deploy e modifiche a Vercel/Neon solo su richiesta esplicita.
