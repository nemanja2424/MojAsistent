# MojAsistent: pravila za agente

Plan aplikacije je u [PLAN.md](PLAN.md). Pročitaj ga pre rada.

## Baza podataka (najvažnije pravilo)

- **Dozvoljena je samo baza `mojasistent`.** Nijednu drugu bazu na ovom serveru ne smeš da čitaš, menjaš, praviš ni brišeš.
- Na sistemsku bazu `postgres` povezuješ se samo ako je to neophodno za samu bazu `mojasistent` ili nalog `mojasistent_app`.
- Ne menjaj druge naloge, njihova prava ni podešavanja PostgreSQL servera.
- Uz svaku komandu navedi bazu: `psql -d mojasistent`.
- Ako zadatak traži bilo šta van ove baze, stani i pitaj Nemanju.

## Nalozi i lozinke

- Aplikacija koristi nalog `mojasistent_app`, preko `DATABASE_URL` u `.env.local`.
- Nalog `postgres` služi samo za migracije baze `mojasistent`. Njegovu lozinku ne upisuj ni u jedan fajl.
- `.env.local` ne ide u git.

## Testovi

- **Agent nikad ne pokreće testove sam.** Pokreće ih samo kad Nemanja to izričito kaže.
- Ako je urađeno nešto kompleksnije, agent na kraju, kad sve završi, pita Nemanju da li sme da pokrene test. Pokreće ga samo ako Nemanja dozvoli.
- To važi za `npm test`, probe u pregledaču, privremene naloge i skripte za proveru.
- Dozvola važi samo za taj put.

## Google glas

- **Agent nikad ne troši znakove Google glasa.** Ne pozivaj Google Text-to-Speech, ne šalji zahteve na `/api/glas` i ne pokreći čitanje naglas u aplikaciji, ni radi testa.
- Kad Nemanja dozvoli testove, kod oko glasa proveravaj bez slanja: tipovi, lint, testovi teksta i lažan odgovor umesto Google-a. Zvuk isprobava Nemanja.
- Ne menjaj brojač u tabeli `voice_usage`.

## Promene strukture baze

- Svaka promena je nov numerisan fajl u `db/migrations/`, npr. `002_naziv.sql`, i na kraju upisuje svoju verziju u `schema_migrations`.
- Već puštenu migraciju ne menjaj.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
