# MojAsistent: plan prve verzije

Lična aplikacija za jednog korisnika: navike i obaveze na jednom mestu, prvenstveno na telefonu.
Stanje: faze 1, 2 i 3 su napravljene lokalno. Faze 2 i 3 Nemanja još isprobava. 25. decembar 2026.

## Pravila koja važe svuda

1. **Ništa se ne menja bez potvrde.** Aplikacija ne premešta, ne briše i ne zatvara obaveze sama.
2. **Brzi unos prvo pokaže šta je razumeo**, pa tek onda čuva.
3. **Dan se završava u 05:00**, a ne u ponoć. Vreme se menja u podešavanjima.
4. **Telefon i računar imaju isti sadržaj.** Na telefonu nema skrivenih tabova ni pomeranja u stranu.
5. **Kratki ekrani.** Beleška se vidi tek kad se stavka otvori.
6. **Nema procena trajanja.**

## Ekrani

Tri stavke u navigaciji (Danas, Plan, Navike) i dugme **+** koje je uvek dostupno. Podešavanja su iza ikonice.

### Danas (početni)
- **Prošlo:** nezavršene obaveze iz prethodnih dana. Za svaku: Danas, Sutra, Drugi datum, Odustajem. Sekcija se ne vidi kad je prazna.
- **Obaveze:** prvo one sa vremenom, po redu, pa ostale.
- **Navike:** one koje su danas na redu. Jedan dodir štiklira, drugi poništava.

### Plan
- Jedna lista: Sutra, Ove nedelje, Sledeće nedelje, Kasnije (po mesecima), Bez datuma.
- **Odluke** su posebna sekcija, odvojena od zadataka. Primer: „datum izvlačenja za giveaway“.
- Filter po oblasti.
- Na dnu je zatvorena lista poslednjih završenih i otkazanih stavki, iz koje se svaka može vratiti.

### Navike
- Za svaku naviku: koliko je urađeno ove nedelje („2 od 3“) i pregled poslednjih 12 nedelja.
- Tri vrste rasporeda: svaki dan, određeni dani, X puta nedeljno.
- Dani tekuće nedelje mogu naknadno da se štikliraju ili ponište.
- Navika se arhivira, a istorija ostaje. Zauvek se briše samo iz arhive.
- Nema niza koji se resetuje na nulu zbog jednog propuštenog dana.
- Početne navike: trening, čitanje, sređivanje kuće. Učestalost se bira pri dodavanju.

### Brzi unos (+)
- Jedno polje. Primeri: `zubar 14.2. u 15h`, `sutra pozovi Marka`, `za 2 dana predaja projekta`, `odluka: pravila giveawaya`.
- Ispod polja se odmah vidi tumačenje: vrsta, tačan datum, vreme, oblast. Svako se menja dodirom.
- Oblast se prepoznaje po imenu u tekstu, `#fakultet` ili `Čuvar: popravi prijavu`.
- Kad se uklone datum ili vreme, reči iz kojih su pročitani vraćaju se u naziv.
- Plan nedelje: „7 dana“ (od danas) ili „Pon–ned“ (bilo koja nedelja). Dodirom se bira dan, pa se stavke dodaju jedna po jedna, sa istim poljima kao obična obaveza. „Mesečna obaveza“ je upisuje za isti dan u nedelji narednih mesec dana, a „Prilagođeni dani“ za bilo koje datume iz tog meseca. Svaki datum postaje zasebna stavka; trajno ponavljanje je faza 5.
- Ranije upisane obaveze nude se kao dugmad, najčešće prve.
- Bez prepoznatog datuma stavka ide u „Bez datuma“.
- Diktiranje radi preko mikrofona na tastaturi telefona i ne pravi se posebno.

### Podešavanja
Kraj dana, oblasti, odjava. Kasnije: obaveštenja po uređaju (faza 4) i svetla tema.

**Početne oblasti:** ASI Solutions, Čuvar, Fakultet, Kuća, Lično.

## Tehnologija

| Deo | Izbor |
|---|---|
| Aplikacija | Next.js (App Router), TypeScript, bez posebnog Flask servisa |
| Baza | PostgreSQL, paket `pg`, numerisane SQL migracije koje se puštaju kroz psql |
| Hosting | Postojeći VPS, Apache kao proxy, systemd servis |
| Telefon | PWA, Web Push obaveštenja |
| Podsetnici | systemd timer koji svakog minuta pokreće skriptu na serveru |
| Prijava | Jedna lozinka, duga sesija u httpOnly kolačiću, ograničen broj pokušaja |
| Backup | Dnevni `pg_dump`, uz jednu kopiju van VPS-a |

Prva verzija traži internet. Rad bez mreže nije deo plana.

## Baza

**areas:** `id`, `name`, `color`, `sort_order`, `archived_at`

**items** (obaveze i odluke)
- `id`, `kind` (`task` | `decision`), `title`, `note`, `area_id`
- `due_date`, `due_time`, `end_time`: sve može biti prazno; vreme ne može bez datuma
- `status` (`open` | `done` | `dropped`), `done_at`
- `remind_at`, `reminded_at`
- `series_id`, `occurrence_date`: popunjeno samo kod obaveza koje se ponavljaju; `occurrence_date` je prvobitni termin, pa se pomeren termin ne napravi ponovo
- `created_at`, `updated_at`

**series** (ponavljanje, npr. predavanja)
- `id`, `title`, `area_id`, `freq` (`weekly` | `monthly`), `weekdays`, `month_day`, `time`, `starts_on`, `ends_on`

**habits**
- `id`, `name`, `area_id`, `schedule` (`daily` | `weekdays` | `weekly_count`), `weekdays`, `weekly_target`
- `remind_time`, `last_reminded_day`, `sort_order`, `started_on`, `archived_at`

**habit_logs:** `habit_id`, `day`, `done_at`; primarni ključ je (`habit_id`, `day`), pa ista navika ne može dva puta u danu

**push_subscriptions:** `id`, `endpoint` (jedinstven), `p256dh`, `auth`, `device_name`, `created_at`

**sessions:** `token_hash`, `created_at`, `expires_at`

**settings** (jedan red): `day_ends_at` (05:00), `timezone` (Europe/Belgrade), `theme`
- `password_hash`: prazno dok se lozinka ne izabere pri prvom otvaranju

**login_attempts:** `id`, `attempted_at`; najviše 5 pogrešnih pokušaja za 5 minuta

### Računanje dana
- Trenutni dan = lokalno vreme minus 5 sati, pa datum.
- `due_date` je uvek stvarni kalendarski datum. Obaveza u 01:00 26. decembra prikazuje se pod 25. decembrom.
- „Sutra“ ukucano u 00:45 računa se od dana koji još traje. Zato pregled pre čuvanja uvek prikazuje tačan datum.
- Nedelja počinje ponedeljkom.

## Faze

Svaka faza se završava nečim što radi na telefonu.

1. **Temelj.** Projekat, baza, prijava, prazni ekrani, PWA, VPS i backup.
   Gotovo kad: aplikacija se otvara sa ikonice na telefonu i pamti prijavu.
2. **Obaveze.** Brzi unos, Danas, Plan, odluke, oblasti.
   Gotovo kad: svi planovi mogu da se drže samo ovde.
3. **Navike.** Rasporedi, štikliranje na ekranu Danas, pregled istorije.
   Gotovo kad: navika štiklirana u 01:30 ulazi u prethodni dan.
4. **Podsetnici.** Obaveštenja za obaveze i navike; dodir otvara baš tu stavku.
   Gotovo kad: podsetnik stiže na zaključan telefon, i to samo jednom.
5. **Ponavljanje obaveza.** Predavanja i slično; izmena jednog termina ne dira ostale.

## Namerno izostavljeno iz prve verzije

Čitanje naglas, AI, sinhronizacija sa Google kalendarom, veza sa WorkPulse-om, detaljna statistika, više korisnika.
Čitanje naglas je prvi kandidat posle faze 5.

## Odlučeno 25. decembra 2026.

- Telefon je Android.
- Boje su crno-zlatne, kao na asi-solution.com (`#050505`, `#d4af37`, `#f5efe2`).
- Dan se završava u 05:00.
- Do prelaska na VPS backup se pravi ručno: `npm run backup`.
- Za sada aplikacija radi samo lokalno. VPS, poddomen i backup van računara dolaze kasnije.
- Instalacija na telefon i obaveštenja traže HTTPS, pa čekaju VPS. Do tada se telefon povezuje preko iste Wi-Fi mreže.
