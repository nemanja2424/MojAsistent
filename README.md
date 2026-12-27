# MojAsistent

Lična aplikacija za navike i obaveze. Plan je u [PLAN.md](PLAN.md).

## Pokretanje

```
npm install
npm run dev
```

Na računaru otvori http://localhost:3000.

Na telefonu, preko iste Wi-Fi mreže, otvori `http://ADRESA:3000`. ADRESA je „IPv4 Address“ Wi-Fi kartice iz komande `ipconfig`. Adresa koju Next.js ispiše pod „Network“ može da pripada VMware-u, pa preko nje telefon ne radi.

## Android aplikacija

Otvara https://nemanja.website, pa izmene na sajtu stižu same. Nov APK treba samo kad se promeni nešto u folderima `android` i `mobile`, ili u `capacitor.config.json`:

```
npm run apk
```

Pravi `android/MojAsistent.apk`. Traži Android Studio na računaru.

Ikonice za tab u pregledaču i za aplikaciju prave se od `public/rajkaIkona.png`, sa `npm run ikonice`, a posle toga treba nov APK. Rajkina ikona na sajtu je `public/rajka.svg`.

Ključ za potpis i njegova lozinka su van projekta, u folderu `.mojasistent/android` korisnika na računaru. **Sačuvaj kopiju tog foldera i van računara.** Bez njega nov APK ne može da se instalira preko starog, nego stari prvo mora da se obriše.

## Glas za čitanje naglas

Sa ključem `GOOGLE_TTS_KEY` u `.env.local` čita Google glas (Chirp3-HD), i ekran Danas i Rajkine odgovore, pa tekst koji se čita ide Google-u. Besplatno je milion znakova mesečno. Aplikacija broji znakove u tabeli `voice_usage` i staje na granici iz tabele `voice_settings`. Taj brojač resetuje i granicu menja samo nalog sa ID-em `RESET_USER_ID` (`src/lib/google-voice.ts`), u Podešavanjima > Rajka. Bez obzira na to, u jednom mesecu se nikad ne šalje više od `STOP_MONTHLY`, ispod besplatnih milion. Ne prelazi na druge vrste Google glasova: neke se plaćaju od prvog znaka.

Bez ključa čitanje naglas ne radi.

## Obaveštenja

Podsetnike šalje sama aplikacija, svakog minuta, preko servisa pregledača (Web Push). Ključevi `VAPID_PUBLIC_KEY` i `VAPID_PRIVATE_KEY` su u `.env.local`, a prave se jednom, na serveru, sa `npm run push-kljucevi`. Ne menjaj ih, jer bi svi morali ponovo da uključe obaveštenja.

U Android aplikaciju idu preko Firebase-a. Ključ servisnog naloga je tajna i stoji van projekta, u `.mojasistent/firebase.json` korisnika pod kojim radi server. `android/app/google-services.json` potreban je samo na računaru na kome se pravi APK i ne ide u git; ponovo se preuzima iz Firebase konzole (Project settings > General). Bez oba ključa se ništa ne šalje, pa je tako na laptopu.

## Rajka

Rajka radi preko NVIDIA servisa, sa ključem `NVIDIA_API_KEY` u `.env.local`. Tekst razgovora i priloženi fajlovi idu NVIDIA-i, koja na besplatnom pristupu sme da ga koristi za svoje modele, pa u chat ne stavljaj poverljive podatke.

Modeli koji mogu da se izaberu u chatu su u `src/lib/chat-models.ts`, zajedno sa napomenama i rokom za prvu reč. Adresa servisa se menja u `.env.local`, kao `AI_URL` (podrazumevano `https://integrate.api.nvidia.com/v1`); servis mora da prima isti oblik zahteva kao OpenAI.

Internet za NVIDIA modele daje Tavily, sa ključevima `TAVILY_API_KEY_ime` u `.env.local` (može ih biti više). Tekst pretrage i linkovi idu njima. Usluge i ograničenja po pitanju su u `src/lib/web-modes.ts`. Svaki ključ ima 1.000 besplatnih kredita mesečno, bez kartice. Aplikacija ih broji po ključu u tabeli `search_usage` i za svaki staje na `STOP_MONTHLY` (`src/lib/tavily.ts`). Agent, koji radi u više koraka, opisan je u [Docs/agent.md](Docs/agent.md). Pitanje koristi ključ koji je najmanje potrošio, a kad ga potroši, nastavlja sledećim. Brojač se vodi po imenu ključa, pa preimenovan ključ kreće od nule. ChatGPT modeli pretražuju preko OpenAI-ja i tu se ne broje.

ChatGPT modeli rade preko pretplate vlasnika aplikacije, bez API ključa. Povezuje se u chatu, ispod spiska modela, ili u Podešavanjima > Rajka. Propusnica se čuva na serveru, u `.mojasistent/chatgpt.json` u folderu naloga koji ga pokreće, a druga putanja se zadaje kao `CHATGPT_FILE`. Taj fajl čuvaj kao lozinku. Pri selidbi na drugi server ChatGPT poveži ponovo.

Granicu konteksta ima svaki model svoju, u kodu: NVIDIA modeli u `src/lib/chat-models.ts`, a ChatGPT modeli u `src/lib/chatgpt.ts`. Testovi modela su u folderu [Docs](Docs/README.md).

## Provere

`npm run lint`, `npm run typecheck`, `npm test`

## Backup

`npm run backup` čuva kopiju baze `mojasistent` u folder `backups/`. Stare kopije se ne brišu same. Folder ne ide u git, pa povremeno prebaci kopiju i van ovog računara.

Vraćanje **briše trenutni sadržaj baze `mojasistent`** i zamenjuje ga kopijom:

```
pg_restore -U postgres -d mojasistent --clean --if-exists --no-owner --single-transaction backups/IME_FAJLA.dump
```

## Nalozi

Drugi nalog se dodaje u Podešavanjima > Upravljaj nalozima, na nalogu vlasnika. Dobija se jednokratni kod, kojim ta osoba bira svoju lozinku. Isto važi i kad je zaboravi: „Novi kod“.

## Zaboravljena lozinka vlasnika

Pokreni nad bazom `mojasistent`, pa pri sledećem otvaranju izaberi novu:

```sql
UPDATE users SET password_hash = NULL WHERE is_admin;
DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE is_admin);
```
