# MojAsistent

Lična aplikacija za navike i obaveze. Plan je u [PLAN.md](PLAN.md).

## Pokretanje

```
npm install
npm run dev
```

Na računaru otvori http://localhost:3000.

Na telefonu, preko iste Wi-Fi mreže, otvori `http://ADRESA:3000`. ADRESA je „IPv4 Address“ Wi-Fi kartice iz komande `ipconfig`. Adresa koju Next.js ispiše pod „Network“ može da pripada VMware-u, pa preko nje telefon ne radi.

## Provere

`npm run lint`, `npm run typecheck`, `npm test`

## Backup

`npm run backup` čuva kopiju baze `mojasistent` u folder `backups/`. Stare kopije se ne brišu same. Folder ne ide u git, pa povremeno prebaci kopiju i van ovog računara.

Vraćanje **briše trenutni sadržaj baze `mojasistent`** i zamenjuje ga kopijom:

```
pg_restore -U postgres -d mojasistent --clean --if-exists --no-owner --single-transaction backups/IME_FAJLA.dump
```

## Zaboravljena lozinka

Pokreni nad bazom `mojasistent`, pa pri sledećem otvaranju izaberi novu:

```sql
UPDATE settings SET password_hash = NULL;
DELETE FROM sessions;
```
