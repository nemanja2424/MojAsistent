# Agent

**Agent je opcija „Rajka istražuje“ u meniju globusa, samo za Nemotron i Qwen.** U aplikaciji se reč „agent“ ne prikazuje: svuda piše Rajka. Dobije cilj, sam bira korake, pamti nađeno i piše rezultat. Obično pitanje i dalje dobija običan odgovor, i kad je agent izabran.

## Tok

1. **Plan** (`plan`): cilj, koraci, kolone i broj stavki. Korisnik ga potvrdi ili promeni rečenicom, osim ako je u podešavanjima ukinuo taj korak.
2. **Skupljanje**: pretrage i čitanje strana, dok nema dovoljno kandidata. Na to ide najviše 40% granice.
3. **Odabir**: model izbaci ono što se ne uklapa i poređa ostale od najbolje. Ne čeka se korisnik.
4. **Ulazak u svaku stavku**: otvara njen sajt i kontakt stranu, pa pretragom traži šta fali.
5. **Provera i rezultat**: tabelu piše kod, a model samo uvod. Kod izveštaja model piše iz beležaka, sa izvorima.

**Broj stavki je cilj, a ne granica**, kad korisniku koristi svaka sledeća (kupci, firme za poziv, dobavljači). Tada ulazi u kandidate od najboljeg, pa traži i nove, dok ima kredita ili dok pretrage donose nešto novo, najviše 40 ukupno, a uz granicu preko 130 kredita srazmerno više, do 150 (`rowLimit` u `src/lib/agent-state.ts`). „Najviše 15“, „tačno 15“, poređenja i izbor najboljih ostaju na traženom broju. Ispod tabele piše u koje kandidate nije ušla i koje je izbacila, sa razlogom.

Kad stigne do granice kredita, napiše šta ima, a „Nastavi“ dodaje još toliko kredita. Posao se čuva posle svakog koraka, u tabeli `chat_tasks`.

## Šta radi kod, a šta model

| Kod | Nemotron |
|---|---|
| Granica kredita pre svakog slanja | Plan |
| Tabela, beleške, izvori i duplikati | Šta se sledeće traži i čita |
| Ulazak u svaku stavku | Podaci iz teksta strane |
| Telefon i mejl moraju da pišu na strani, inače se brišu | Šta se ne uklapa u cilj |

Obične sajtove čita sama aplikacija, besplatno (`src/lib/read-site.ts`), i to samo javne adrese. Tavily čita ono što ona ne može.

## Gde se menja

- Kartica plana i najviše kredita po zadatku: Podešavanja > Rajka, za svaki nalog posebno (`src/lib/rajka-settings.ts`).
- `CONFIRM_LIST` u `src/lib/agent.ts`: `true` vraća pregled spiska (`review`) posle odabira, pa korisnik sam skida i dodaje stavke.
- Uputstva su u `src/lib/agent-prompts.ts`, a stanje i tabela u `src/lib/agent-state.ts`.

## Proba 26. decembra

Nemotron je bio pravi, a pretraga i sajtovi izmišljeni.

Izbor alata, 10 zadataka:

| Način | Tačno | Srednje vreme |
|---|---|---|
| Ugrađeno pozivanje alata | 6 | 2,5 s |
| JSON | 7 | 2,1 s |
| JSON sa šemom | 8 | 2,2 s |
| JSON uz razmišljanje | 9 | 7,6 s |

- Bez razmišljanja Nemotron stalno pretražuje i ne ume da stane, pa odluke donosi uz razmišljanje.
- Čitanje strana je bilo prazno 8 od 8 puta kad je zadatak stajao samo u uputstvu, a jednom od 8 kad je ponovljen i posle strana.
- Umeo je da izbaci stavke samo zato što im još fali telefon, a jednom i ceo spisak. Sada takve razloge kod ne prihvata.
- Završna proba, dva spiska od 6 i 8 firmi: 32 kontakta tačna, nijedan pogrešan, a 4 prazna jer ih nije ni bilo na izmišljenim stranama. Potrošeno je 6 i 6 kredita.
- Umeo je da završi bez ulaska u stavke, pa taj korak pokreće kod.
