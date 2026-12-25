# MojAsistent

Lična aplikacija za navike i obaveze. Plan je u [PLAN.md](PLAN.md).

## Pokretanje

```
npm install
npm run dev
```

Na računaru otvori http://localhost:3000.

Na telefonu, preko iste Wi-Fi mreže, otvori `http://ADRESA:3000`. ADRESA je „IPv4 Address“ Wi-Fi kartice iz komande `ipconfig`. Adresa koju Next.js ispiše pod „Network“ može da pripada VMware-u, pa preko nje telefon ne radi.

## Glas za čitanje naglas

Sa ključem `GOOGLE_TTS_KEY` u `.env.local` čita Google glas (Chirp3-HD), pa tekst koji se čita ide Google-u. Besplatno je milion znakova mesečno. Aplikacija broji znakove u tabeli `voice_usage` i staje na granici iz tabele `voice_settings`. Taj brojač resetuje i granicu menja samo nalog sa ID-em `RESET_USER_ID` (`src/lib/google-voice.ts`), u Podešavanjima. Bez obzira na to, u jednom mesecu se nikad ne šalje više od `STOP_MONTHLY`, ispod besplatnih milion. Ne prelazi na druge vrste Google glasova: neke se plaćaju od prvog znaka.

Bez ključa čita Dragana:

`npm run glas` jednom preuzima srpski glas (oko 64 MB) u folder `glas/`, koji ne ide u git. Radi na ovom računaru, pa tekst ne ide nikome.

Glas: [„Dragana“](https://huggingface.co/wozymandias/vidim-voice-sr-dragana), VIdim, licenca CC BY 4.0. Na Linux serveru instaliraj pakete sa `ONNXRUNTIME_NODE_INSTALL=skip npm install`, da ne preuzima dodatke za grafičku karticu.

## Provere

`npm run lint`, `npm run typecheck`, `npm test`

## Backup

`npm run backup` čuva kopiju baze `mojasistent` u folder `backups/`. Stare kopije se ne brišu same. Folder ne ide u git, pa povremeno prebaci kopiju i van ovog računara.

Vraćanje **briše trenutni sadržaj baze `mojasistent`** i zamenjuje ga kopijom:

```
pg_restore -U postgres -d mojasistent --clean --if-exists --no-owner --single-transaction backups/IME_FAJLA.dump
```

## Nalozi

Drugi nalog se dodaje u Podešavanjima, na nalogu vlasnika. Dobija se jednokratni kod, kojim ta osoba bira svoju lozinku. Isto važi i kad je zaboravi: „Novi kod“.

## Zaboravljena lozinka vlasnika

Pokreni nad bazom `mojasistent`, pa pri sledećem otvaranju izaberi novu:

```sql
UPDATE users SET password_hash = NULL WHERE is_admin;
DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE is_admin);
```
