# MojAsistent: plan prve verzije

Aplikacija za Nemanju i Marka, koji zajedno vode firmu: navike i obaveze na jednom mestu, prvenstveno na telefonu.
Stanje: faze 1, 2, 3 i 5 su napravljene lokalno. Podsetnici (faza 4) se upisuju i šalju, u pregledače i u Android aplikaciju. 27. decembar 2026.

## Pravila koja važe svuda

1. **Ništa se ne menja bez potvrde.** Aplikacija ne premešta, ne briše i ne zatvara obaveze sama.
2. **Brzi unos prvo pokaže šta je razumeo**, pa tek onda čuva.
3. **Dan se završava u 05:00**, a ne u ponoć. Vreme se menja u podešavanjima.
4. **Telefon i računar imaju isti sadržaj.** Na telefonu nema skrivenih tabova ni pomeranja u stranu.
5. **Kratki ekrani.** Beleška se otvara dodirom na svoju ikonicu u redu, a menja se kad se otvori stavka.
6. **Nema procena trajanja.**

7. **Privatno ostaje privatno.** Svaki upit i svaka izmena proveravaju nalog na serveru, a ne samo na ekranu.

## Nalozi i privatnost

- Nova obaveza ili odluka je privatna, dok se ne izabere drugačije, a svako u podešavanjima može da postavi da nove odmah budu zajedničke. Bez oznake „Privatno“ obavezu ili odluku vide svi nalozi i svi mogu da je menjaju i završe. Zauvek je briše i privatnom je čini samo onaj ko ju je dodao.
- Navike i kraj dana su lični.
- Oblast je zajednička ili privatna. Tuđa privatna oblast se ne vidi ni na zajedničkoj stavci.
- Danas i Plan imaju filter Sve / Zajedničko / Privatno.
- Nalog dodaje vlasnik (Nemanja), a lozinku bira onaj ko dobije jednokratni kod.

## Ekrani

Donja traka: Danas, Plan, Rajka i Još (tri tačkice), ista na telefonu i na računaru; bočnog menija nema. Između strana Danas, Plan i Rajka prelazi se i povlačenjem prsta levo-desno. Van te tri glavne strane povlačenje nadesno vraća unazad, na stranu sa koje je ova otvorena, a nalevo vodi napred, na onu sa koje se vratilo. Kad napred nema ničega, nalevo ne radi ništa. Kod Rajke povlačenje zdesna nalevo otvara listu chatova. Tako se vraća isti chat i isti prikaz Plana, a započeta poruka čeka. Pokret ne radi dok je otvoren prozor ili traje grupni izbor. Ove tri strane se učitavaju unapred (`src/components/preload.ts`), pa prelaz ne čeka server, a strana se po prelasku osveži u pozadini. Dugme **+** dodaje obavezu na stranama Danas, Plan i Pregled nedelje (samo tekuća), a na strani Navike naviku; drugde ga nema. U mesečnom prikazu se dodaje za izabrani dan. „Još“ otvara mali meni preko dugmeta **+**: Navike, Jučerašnji izveštaj, Vremeplov, Pregled nedelje, Podešavanja. Pretraga je iza ikonice gore desno, osim kod Rajke, gde su na tom mestu njeni chatovi.
Puno zlatno je samo glavna radnja, a izabrano ima zlatan okvir i tekst. U prozorima se „Zatvori“ i „Sačuvaj“ uvek vide.

### Danas (početni, dok se u podešavanjima ne izabere Plan ili Rajka)
- **Obaveze:** prvo one sa vremenom, po redu, pa ostale.
- **Navike:** one koje su danas na redu. Jedan dodir štiklira, drugi poništava.

### Plan
- Dva prikaza: Lista i Mesec.
- **Mesec:** broj otvorenih obaveza po danu; dodir na dan prikazuje sve za njega i nudi dodavanje sa tim datumom.
- **Lista:** Sutra, Ove nedelje, Sledeće nedelje, Kasnije (po mesecima), Bez datuma. Svaka grupa i Odluke se skupljaju dodirom na naslov, a uređaj to pamti. Dok traje grupni izbor, sve je rašireno.
- Zadatak ima ikonicu mete, a odluka vage, da se odmah vidi šta je šta.
- **Odluke** su posebna sekcija, odvojena od zadataka. Primer: „datum izvlačenja za giveaway“.
- Filter po oblasti.
- Ista obaveza za više datuma u kasnijim mesecima i među odlukama je jedan red, uz „Još N termina“.
- Grupne akcije postoje samo u Listi i u Pregledu nedelje: „Izaberi više“, pa Završi, Pomeri, Oblast, Odustajem, privatnost ili Obriši. Sve osim brisanja može da se vrati odjednom.
- Na dnu je zatvorena lista poslednjih završenih i otkazanih stavki, iz koje se svaka može vratiti.

### Jučerašnji izveštaj
- Šta je juče ostalo, šta je završeno i koje su navike urađene. Za svaku nezavršenu: Danas, Sutra, Datum, Odustajem. Naknadno štikliranje se upisuje na juče.
- **Od ranije:** nezavršeno iz dana pre jučerašnjeg. Na ekranu Danas se ništa prošlo ne prikazuje.
- Kad počne novi dan (kraj dana iz podešavanja, podrazumevano 05:00), na vrhu ekrana Danas stoji malo obaveštenje sa dugmetom „Pogledaj“. Nestaje kad se izveštaj otvori ili se obaveštenje skloni, na svim uređajima tog naloga. Ako juče nije bilo ničega, ne prikazuje se.

### Vremeplov
Prethodnih 7 dana, dan po dan: šta nije obeleženo, navike i šta je završeno. Štikliranje se upisuje na dan koji se gleda. Broj ispod dana kaže koliko obaveza nije obeleženo.

### Pregled nedelje
Nezavršeno, navike i završeno, za tekuću i ranije nedelje. Nezavršeno se jednim dodirom prebacuje na isti dan u nedelji, a stalne obaveze se preskaču. Nedeljom i ponedeljkom do njega vodi i dugme na ekranu Danas.

### Podsetnici
- Strana `/podsetnici`, prva u meniju „Još“: svi budući podsetnici po danima, i oni uz obaveze i samostalni, a prošli su sklopljeni na dnu. Dodir otvara podsetnik, ili obavezu kojoj pripada.
- **Uz obavezu:** prekidač „Podsetnik“ kad se dodaje ili menja. Vreme je obavezno; dok se ne izabere drugo, prati datum i vreme obaveze. Pomera se zajedno s njom, a za zatvorenu ne podseća. Kod stalne obaveze svaki termin ima svoj podsetnik, a na strani se vidi sledeći.
- **Samostalan:** naslov, tekst, datum, vreme i isto ponavljanje kao kod obaveza. Čuva se pravilo i samo sledeći put; „Preskoči sledeći“ izostavlja jedan.
- Zajednički je za sve naloge, a privatan samo za vlasnika. Navike nemaju podsetnike.
- Rajka ih gleda i menja (`reminders`, `add_reminder`, `edit_reminder`, `delete_reminder`, i polje `reminder` kod obaveza). Obrisan podsetnik može da se vrati sa „Poništi“.
- **Slanje** (`src/lib/notifier.ts`): sama aplikacija svakog minuta proverava tabelu `reminders`, a pokreće se iz `src/instrumentation.ts`. Podsetnik se prvo upiše kao poslat, pa ne može da ode dvaput; samostalnom koji se ponavlja upiše se sledeći put. Ako server kasni do sat vremena, ipak se šalje, a posle toga ostaje samo među prošlima. Kad servis pregledača ne radi, pokušava se svakog minuta do isteka tog sata.
- **Web Push** (`src/lib/push.ts`, `public/sw.js`): za pregledače i iPhone sa sajtom na početnom ekranu. Tekst je šifrovan, a ide preko servisa pregledača (Google, Apple, Mozilla, Microsoft). Ključevi su `VAPID_PUBLIC_KEY` i `VAPID_PRIVATE_KEY` u `.env.local`, prave se jednom sa `npm run push-kljucevi`; bez njih se ništa ne šalje, pa je na laptopu isključeno.
- Uključuje se posebno na svakom uređaju, u Podešavanja > Obaveštenja. Pripada prijavi, pa odjava uređaja gasi i obaveštenja. Dodir otvara tu obavezu ili podsetnik.
- **Android aplikacija** (`src/lib/firebase.ts`, `src/components/nativePush.ts`): preko Firebase-a, dodatkom `@capacitor/push-notifications`. Tekst tu nije šifrovan, pa ga Google vidi. Ključ servisnog naloga je na serveru, u `.mojasistent/firebase.json`, a `google-services.json` samo na računaru na kome se pravi APK. Nijedan ne ide u git.

### Pretraga
- Ikonica na vrhu svakog ekrana osim kod Rajke, a na računaru i Ctrl+K. Jedno polje traži svuda, bez obzira na kvačice i pismo: obaveze i odluke (naziv, beleška i oblast, i zatvorene), podsetnike (naslov i tekst, i prošle), navike i arhivirane, imena i poruke chatova (bez inkognito), ono što Rajka pamti, oblasti, i strane, podešavanja i pomoć.
- Ispod polja se bira deo: Sve, Obaveze, Podsetnici, Navike, Rajka, Strane. „Sve“ pokazuje po nekoliko rezultata iz svakog dela, a „Prikaži sve“ ostale. Izabran deo bez reči pokazuje sve iz njega.
- Nađene reči su zlatne, i u delu beleške ili poruke gde stoje. Dodir otvara baš to: prozor obaveze, karticu navike, poruku u chatu, opciju u podešavanjima ili deo pomoći.
- Kad u nekom delu nema tačnog pogotka, vide se slični nazivi, za slovnu grešku i drugi padež (`src/lib/search-match.ts`).
- Pre kucanja stoje poslednje pretrage sa tog uređaja i gotovi filteri. Kad nema ničega, upisano može da se doda kao obaveza.
- Filteri su samo za obaveze, u prozoru: status, datum (i proizvoljan period), oblast, vrsta, privatnost, ko je dodao, ponavljanje, beleška i redosled. Rade zajedno, i bez teksta; uključeni stoje ispod polja i skidaju se dodirom.
- Strane i opcije koje se nalaze pišu u `src/lib/places.ts`. Kad se u aplikaciji nešto doda, dopunjava se i taj spisak.

### Navike
- Za svaku naviku: koliko je urađeno ove nedelje („2 od 3“) i kvadratići za poslednjih pola godine: kolona je nedelja, sa mesecima iznad.
- Tri vrste rasporeda: svaki dan, određeni dani, X puta nedeljno.
- Dani tekuće nedelje mogu naknadno da se štikliraju ili ponište.
- Navika se arhivira, a istorija ostaje. Zauvek se briše samo iz arhive.
- Nema niza koji se resetuje na nulu zbog jednog propuštenog dana.
- Početne navike: trening, čitanje, sređivanje kuće. Učestalost se bira pri dodavanju.

### Rajka
- AI chat. Obaveze i navike vidi samo kad se to uključi u podešavanjima, a menja ih samo kad se uključi i „Sme da menja obaveze i navike“ (osnovno isključeno).
- Izmene obaveza i navika (`src/lib/change-tools.ts`, `src/lib/changes.ts`): Rajka ima punu kontrolu, preko deset alata: dodavanje, izmena, završavanje, otkazivanje i vraćanje obaveze, više obaveza odjednom, prekid ponavljanja, trajno brisanje, i štikliranje, dodavanje, izmena, arhiviranje i brisanje navike. Kod stalnih menja jedan termin, ili ovaj i naredne. Model popuni obrazac, a aplikacija ga proveri i upiše; menja se samo ono što je u istom odgovoru nađeno, po oznaci (T3, H1). Rezultat se vraća modelu, pa „dodato“ kaže tek kad je upisano. Radi u privatnom i inkognito chatu, najviše 10 izmena po odgovoru. Prava su ista kao kad se menja rukom. Oblasti, naloge i podešavanja ne menja.
- Svaka izmena je u tabeli `rajka_changes`, vezana za pitanje, sa onim što je pisalo pre nje. Ispod odgovora stoji red sa „Poništi“; ne poništava se ono što je u međuvremenu menjano, ni trajno obrisano. Potvrdu dodirom čekaju samo trajno brisanje, više obaveza odjednom (i četvrta postojeća obaveza u istom odgovoru) i izmena koju poslednja poruka sama ne traži. Sve ostalo ide odmah, uz sve modele. „Napiši nov odgovor“ ne ponavlja izmenu, a zaustavljen odgovor je ne briše.
- Obaveze i navike gleda preko tri alata (`src/lib/planner-tools.ts`): spisak obaveza sa filterima i rečima, brojevi po periodu, i navike. Model popuni obrazac, a aplikacija ga proveri i pročita bazu; najviše 50 obaveza odjednom, a brojanje radi baza. Može da traži više puta za jedan odgovor. GPT modeli alate pozivaju sami, a za Nemotron i Qwen Nemotron pre odgovora bira šta treba, što je jedan kratak poziv više uz svako pitanje. Ispod odgovora piše šta je gledano, a u Info je svaki poziv alata: polja kako ih je model popunio, šta je aplikacija izostavila, koliko je nađeno i koliko je trajalo. Kad bira Nemotron, oblast koju korisnik nije pomenuo se ne uzima kao filter, jer je tako umeo da sakrije obaveze. Nazivi pronađenih obaveza i navika u odgovoru, tabeli, Kanban tabli, gantogramu, vremenskoj liniji, ciljevima i matricama se dodiruju i otvaraju isti prozor kao u Planu, preko chata. Prepoznaje ih aplikacija po nazivu (`src/lib/planner-refs.ts`), među svime što je Rajka našla u tom chatu, a model o tome ne zna ništa; skraćen ili prepričan naziv se otvara iz spiska ispod odgovora. Ko pita određuje prijava: tuđe privatno se ne vidi nikad, u zajedničkom chatu ni sopstveno privatno ni navike. U inkognito chatu važi isto kao u privatnom.
- Odgovara na jeziku poslednje poruke, srpskom ili engleskom. Na srpskom latinicom, na „ti“, kratko; kaže kad nešto ne zna.
- **„Sve“ i kanali** (kolona `chats.kind`: `main`, `channel`, `chat`; po ugledu na Claude Duet): kod Rajke se prvo otvara „Sve“ (`/agent`), jedan beskrajan razgovor naloga, uvek privatan. Ne briše se, ali može da se isprazni. Kanal je stalan razgovor o jednoj temi: naziv, ikonica, opis šta Rajka tu treba da zna i izbor da bude zajednički. Pravi se zadržavanjem dugmeta za nov chat, iz liste ili od postojećeg chata. Obični chatovi i dalje postoje.
- „Omogući kanale“ (Podešavanja > Rajka, samo vlasnik, `settings.has_channels`) važi za sve naloge. Kad je isključeno, „Sve“, kanali i poslovi se ne vide i ne otvaraju ni starom adresom, `/agent` otvara nov chat, a u bazi sve ostaje. Uslov je u samim upitima (`CHANNELS_ON` u `src/lib/settings.ts`). Poslovi koji čekaju nastavljaju kad se opet uključi.
- Beleške kanala (`updateNotes` u `src/lib/chats.ts`, kolona `summary`): Rajka ih u pozadini dopunjava posle odgovora, istim modelima kao sažetak. Otvaraju se iz kruga, a vlasnik može da ih ispravi. U kanalu idu uz svako pitanje, a u „Sve“ ide pregled beležaka svih kanala (`describePlace` u `src/lib/talk-text.ts`). „Sve“ i kanali se sažimaju već na 40.000 tokena, da pitanje ne nosi mesece razgovora.
- Ostale razgovore Rajka gleda preko tri alata (`src/lib/talks.ts`): spisak, pretraga poruka po rečima i čitanje jednog razgovora, za sve modele isto kao obaveze. Radi dok je uključeno „Gleda ostale razgovore“ (osnovno jeste). U zajedničkom razgovoru vidi samo zajedničke, u inkognito ništa, a inkognito chatovi se nikad ne gledaju. Ispod odgovora piše gde je tražila, i dodir vodi na tu poruku.
- Kad pitanje iz „Sve“ po temi liči na neki kanal, ispod odgovora se nudi „Premesti“; to bira isti poziv modela koji bira šta se pamti. Ručno se premešta preko tri tačke. Pitanje i odgovor idu na kraj kanala, sa prilozima i svime ispod odgovora.
- Zlatna tačka označava kanal sa nečim nepročitanim (tabela `chat_reads`), a „Sve“ na dnu ima „Novo u kanalima“.
- **Poslovi u pozadini** (tabele `job_groups` i `jobs`; samo u kanalima i u „Sve“): Rajka tu samo razgovara i zadaje, po ugledu na Claude Duet. Sve što traži rad uvek ide u pozadinu alatom `delegate`, u najviše 6 poslova, a ona odmah odgovori da radi na tome. Poslovi kreću čim je taj odgovor sačuvan, bez potvrde. Sama odgovara samo na ono što traje trenutak: razgovor, kratka pitanja, obaveze, navike i podsetnike. Zato u kanalu odgovara bez interneta i sa malo razmišljanja (`isChat` u `src/lib/answer.ts`), a sve izabrano koriste poslovi. Isto je i u razgovoru glasom. Njene poruke su tu uvek kratke, kao u dopisivanju (`CHAT_RULES` u `src/lib/rajka.ts`), bez obzira na izabranu dužinu odgovora, a rezultati poslova su detaljni. „Rajka istražuje“ tu radi kao jedan posao, bez kartice i pitanja (`runAgent` sa `questionId: null`). Rade do tri istovremeno, ostali čekaju red. Uz posao idu fajlovi iz pitanja, i raniji čije ime piše u zadatku. Jedan posao koristi internet kako je izabrano, a kad ih je više, samo pretražuju. Poruka poslata dok Rajka piše čeka u polju i odlazi čim ona završi. Samo traži, čita i piše, a ne menja ništa.
- Poslove izvodi `src/lib/job-runner.ts`, koji se pokreće sa serverom (`src/instrumentation.ts`), nezavisno od pregledača. Stanje je u bazi: posle gašenja servera prekinut posao ide ponovo u red. Neuspeo se pokušava do tri puta.
- Kad su svi iz jedne podele gotovi, a razgovor je slobodan, Rajka nastavlja sama: dobije sve rezultate, pa na kraju razgovora napiše kratak sažetak lak za izgovor (`describeFinished`), ili zada sledeće poslove, najviše tri kruga zaredom. Ispod sažetka aplikacija prikazuje ceo rezultat svakog posla (`ChatMessage.results`), a naglas se čita samo sažetak. U kontekst razgovora ulazi samo sažetak, a rezultat Rajka po potrebi nađe alatom za poslove. Posle toga stiže obaveštenje. Isti tok odgovora (`src/lib/answer.ts`) koriste i pitanje iz chata i nastavak.
- Ispod odgovora stoji kartica sa poslovima, a u listi strelica pored kanala širi njegove: prvo oni u toku, pa završeni. Posao (`/agent/posao/ID`) pokazuje zadatak, korake, izvore i rezultat, bez polja za pisanje, sa „Zaustavi“ i „Pokušaj ponovo“. Kasnije, na istoj osnovi: zakazani poslovi i „Pauziraj sve“.
- **ASI Docs** (`src/lib/asi-docs.ts`, `src/lib/docs-text.ts`, `src/lib/mcp.ts`): svaki nalog ga povezuje svojim API ključem u Podešavanja > Rajka, i tada je i u meniju „Još“ (`https://asi.nemanja.website`). Ključ je na serveru, u `.mojasistent/asi-docs.json`, van gita i baze. Rajka alate i uputstvo čita sa njegovog MCP servera (`/mcp`), pa nov alat tamo radi i bez izmene ovde. GPT modeli ih pozivaju sami, a za Nemotron i Qwen se biraju pre odgovora, najviše osam krugova. Menja samo kad poslednja poruka to traži; inače prvo pita. U zajedničkom razgovoru ne radi, a poslovi u pozadini ga samo čitaju. Ispod odgovora i u Info-u piše šta je tamo rađeno.
- U zajedničkim razgovorima Rajka uz svaku poruku dobija ime onoga ko ju je napisao.
- Ekran za nov chat (`/agent?nov`, `Welcome.tsx`): Rajka (dodir počinje razgovor glasom), pozdrav i rečenica o danu, koju sastavlja aplikacija bez modela i samo kad Rajka vidi obaveze, dugme „Složimo dan“, alati (Slikaj, Napiši, Istraži, Nacrtaj, Smisli), poslednji chat i Inkognito. Alat ništa ne šalje: započne rečenicu i uključi internet ili grafikone. Sve se skloni kad počne pisanje.
- Gore levo je ime chata, a gore desno „Novi chat“ i lista: „Sve“, kanali, pa chatovi, sa pretragom po imenu (i linkom ka pretrazi poruka), zakačeni na vrhu, grupe po datumu.
- Ime daje AI kad prepozna temu. Upisano ime AI više ne menja.
- Odgovor se ispisuje dok nastaje i može da se zaustavi. Čuva se i kad se telefon zaključa ili se otvori druga strana.
- Zvučnik ispod odgovora čita ga naglas, istim glasom i iz istog brojača kao ekran Danas; engleski odgovor čita engleski glas. Kod se preskače.
- Kopiranje svoje poruke, odgovora i koda, nov odgovor na poslednje pitanje, izmena poslednjeg pitanja.
- Uz polje za pisanje stoje: plus za fajlove, razmišljanje (osnovno isključeno, zbog brzine), ikonica grafikona, globus, prozor (upravljanje aplikacijom), izbor modela i mikrofon. Krug popunjenosti konteksta je gore, pored „Novi chat“.
- Diktiranje (mikrofon): govor na srpskom se ispisuje u polje dok traje, latinicom, i ne šalje se sam. Kroz pauze se sluša dalje, a ne gasi se samo, koliko god tišina trajala: gasi se dodirom, slanjem poruke ili odlaskom iz chata ili aplikacije. Ekran za to vreme ostaje upaljen. U aplikaciji je za to vreme zvuk medija ugašen, da se ne čuje signal posle svake pauze. U Android aplikaciji prepoznaje telefon (`DictationPlugin.java`), a na računaru Chrome ili Edge; gde toga nema (npr. Opera), dodir na mikrofon kaže zašto.
- Razgovor glasom (talas umesto strelice kad je polje prazno, `src/components/talk`): Rajka se pojavi iznad polja za pisanje, uz providan zlatni sjaj, a razgovor u chatu se podigne da ga ne prekrije. Dodir ili povlačenje nagore je otvara preko celog ekrana, a povlačenje nadole spušta. Sluša do pauze, pošalje pitanje u isti chat, čita odgovor rečenicu po rečenicu dok stiže, pa sluša ponovo. Zaključak posle posla u pozadini kaže sama, čim sagovornik ućuti, pa sluša dalje. Dok posao traje, tišina ne gasi mikrofon, a pitanje postavljeno dok piše zaključak sačeka ga (`waitForConclusion`). Ekran za to vreme ostaje upaljen. Dok Rajka priča mikrofon je ugašen, a na celom ekranu se prekida dodirom na nju. Dok je spuštena, chat može da se koristi: upisano pitanje, diktiranje i čitanje naglas pauziraju razgovor, a otvaranje drugog chata ga završava. Uz takvo pitanje ide uputstvo za kratak odgovor bez formatiranja; prikazi su isključeni, a „Rajka istražuje“ postaje obična pretraga. Lice je iz `public/rajka.svg`, sa očima i ustima nacrtanim preko (`RajkaFace.tsx`).
- Ispod odgovora su kopiranje, čitanje naglas, nov odgovor i tri tačke. U meniju tri tačke je Info: model, podešavanja, tokeni, krediti, upiti i brzina, onako kako ih je aplikacija zabeležila.
- Pretraga interneta (globus, osnovno isključen, pamti ga svaki chat): Rajka sama odlučuje da li pitanje traži pretragu, a izvori se otvaraju dugmetom ispod odgovora. Pročitane strane ne ostaju u kontekstu. ChatGPT modeli pretražuju preko OpenAI-ja, iz pretplate. Uz ChatGPT modele globus samo uključuje i isključuje. Uz Nemotron i Qwen otvara meni sa Tavily uslugama: isključeno, pretraga, napredna pretraga, čitanje linka, mapa sajta, čitanje sajta, izveštaj i veliki izveštaj. Na vrhu su „Isključeno“ i „Rajka istražuje“, a ostale su skupljene u „Druge opcije“. Izbor ne zatvara meni. Ispod je klizač za najviše kredita po pitanju, do 250, a kad Rajka istražuje do 1.000. Šta se traži određuje Nemotron, a ograničenja po pitanju su u `src/lib/web-modes.ts`. Svaki Tavily ključ ima 1.000 besplatnih kredita mesečno, a aplikacija za svaki staje na 980. Pitanje koristi ključ koji je najmanje potrošio, a kad ga potroši, nastavlja sledećim. Ukupna potrošnja i potrošnja po ključu su u Podešavanjima > Rajka.
- Prikazi u odgovoru: kad je ikonica grafikona uključena, uz pitanje ide i uputstvo za crtanje, pa svaki model može da crta. Osnovno je isključena, zbog uštede tokena, i pamti je svaki chat. Grafikoni: stubičasti (i grupisani), horizontalni, linijski (i višelinijski), kružni, radarski, toplotna mapa, levak. Paneli: KPI, ciljevi, Kanban/CRM tabla, vremenska linija, Gantt, SWOT, Eisenhower, Business Model Canvas. Dijagrami: tok i šema sa grupama, mapa uma, sequence, ER.
- Neispravan prikaz model jednom ispravlja; ako ne uspe, vide se podaci iz njega. Dijagram se otvara preko celog ekrana, a grafikon može da se vidi i kao tabela.
- Modeli: Nemotron (Nemotron 3.5 Super VL, osnovni) i Qwen (Qwen4 35B, uz napomenu da možda neće raditi). Kad vlasnik poveže ChatGPT, ispod njih su i modeli iz njegove pretplate, za oba naloga. NVIDIA modelima se razmišljanje uključuje ili isključuje, a svaki ChatGPT model ima svoje nivoe. Model i razmišljanje pamti svaki chat za sebe, na svim uređajima i za oba naloga; nov chat kreće od podešavanja naloga. Model ima 30 sekundi da počne da odgovara, a uz priloženu sliku, PDF ili video 120. Imena chatova uvek daje Nemotron.
- Fajlovi: slike, video, PDF i tekstualni, najviše 4 uz pitanje. PDF ide kao slike strana, a video kao umanjen MP4 bez zvuka. Čuva se samo ono što ide modelu.
- Granicu konteksta ima svaki model svoju: Nemotron i Qwen 80.000 tokena, a ChatGPT modeli 120.000–250.000. Na 80% se u pozadini sažme stariji deo; posle ChatGPT modela to radi GPT-6.1 Terra, inače Nemotron. Sve poruke ostaju vidljive, a sažetak se otvara iz kruga i može da se ispravi.
- Nov chat je privatan, osim ako je u podešavanjima izabrano drugačije. Kad vlasnik isključi privatnost, drugi nalog vidi ceo razgovor i piše u njemu, a uz pitanja stoji ko ih je poslao. Ime, kačenje, privatnost i brisanje su samo za vlasnika.
- Inkognito chat se bira na ekranu za nov chat. Uvek je privatan, nije u listi i ne koristi „Šta zna o meni“. Briše se kad se otvori drugi chat ili započne nov, a najkasnije posle 3 sata bez poruka; odlazak na drugu stranu ga ne briše. „Sačuvaj chat“ ga pretvara u običan. Do brisanja je u bazi, kao i ostali.
- Podešavanja Rajke ima svaki nalog svoja (tabela `rajka_settings`): šta zna o korisniku, njegova pravila i dužina odgovora idu uz svako pitanje u svim chatovima; model, razmišljanje, internet, grafikoni i privatnost su samo početak za nov chat.
- Navigacija se skriva samo dok je otvorena tastatura.
- Agent (`Docs/agent.md`): opcija „Rajka istražuje“ u meniju globusa, samo za Nemotron i Qwen. Sam pravi plan, traži, ulazi u svaku stavku i piše rezultat, u granici kredita sa klizača. Karticu plana svako može da ukine u podešavanjima. Oba Tavily izveštaja ostaju dok se agent ne pokaže boljim.
- Upravljanje aplikacijom (ikonica prozora, osnovno isključeno, pamti ga svaki chat): uz pitanje ide uputstvo o svim ekranima i opcijama (`src/lib/app-guide.ts`), sa trenutnim izborima naloga, pa Rajka odgovara linkom koji otvara baš tu opciju i kratko je označi. Dozvoljene su samo adrese iz tog spiska; izmišljena ostaje običan tekst. Link može i da otvori prozor: na strani (npr. Lozinka) ili preko samog chata (nova obaveza, navika, plan nedelje, model, lista chatova), a nova obaveza može unapred da bude popunjena; čuva se tek dodirom na „Sačuvaj“. Kad u poruci piše „otvori…“, prvi link iz odgovora se otvara sam čim se odgovor završi, osim ako je u međuvremenu otvoreno nešto drugo. Sama ne menja podešavanja. Kad se doda ili promeni opcija, dopuni i taj fajl.
- Pomoć (`/agent/pomoc`) otvara se iz liste chatova, sa tri tačke iznad dugmeta „Chat“. Kad Rajka dobije novu mogućnost, dopuni i nju.
- Pamćenje (`src/lib/memory-rules.ts`, tabele `rajka_memories` i `rajka_memory_changes`): uporedo sa odgovorom se u pozadini čita poslednja korisnikova poruka i pamte trajne stvari o njemu, najviše 300. Uz pitanje ide do 80, one koje su mu blizu i najnovije (`chooseMemories`), a ostale Rajka nalazi pretragom. Posle GPT modela to radi GPT-6.1 Terra, posle Nemotrona i Qwena Nemotron; kad Terra ne može, ne prelazi se na Nemotron. Model predlaže, a kod proverava: podatak mora da piše u poruci, pravilo ulazi samo kad je jasno traženo (inače se nudi dugme), osetljivo samo uz „zapamti“, a lozinke i brojevi kartica nikad. Ispod odgovora piše šta je zapamćeno i može da se poništi; poništeno se ne upisuje ponovo. U inkognito i zajedničkom chatu se ne pamti i zapamćeno se ne koristi.

### Brzi unos (+)
- Jedno polje. Primeri: `zubar 14.2. u 15h`, `sutra pozovi Marka`, `za 2 dana predaja projekta`, `odluka: pravila giveawaya`.
- Ispod polja se odmah vidi tumačenje: vrsta, tačan datum, vreme, oblast. Svako se menja dodirom.
- Oblast se prepoznaje po imenu u tekstu, `#fakultet` ili `Čuvar: popravi prijavu`.
- Kad se uklone datum ili vreme, reči iz kojih su pročitani vraćaju se u naziv.
- Plan nedelje: „Pon–ned“, za bilo koju nedelju. Dodirom se bira dan, pa se stavke dodaju jedna po jedna, sa istim poljima kao obična obaveza. „Mesečna obaveza“ je upisuje za isti dan u nedelji narednih mesec dana, a „Prilagođeni dani“ za bilo koje datume iz tog meseca. Svaki datum postaje zasebna stavka; trajno ponavljanje se bira kod jedne obaveze.
- Ranije upisane obaveze nude se kao dugmad, najčešće prve.
- Bez prepoznatog datuma stavka ide u „Bez datuma“.
- Diktiranje ovde radi preko mikrofona na tastaturi telefona. Posebno dugme postoji samo kod Rajke.

### Ponavljanje
- Bira se kod jedne obaveze ili tekstom: `predavanje svakog utorka u 10h do 31.5.`, `kirija svakog 15. u mesecu`.
- I postojeća otvorena obaveza može da postane stalna, kad se otvori. Ostaje na svom datumu kao prvi termin.
- Termini se prave tri meseca unapred i sami se dopunjavaju. Svaki termin je zasebna stavka.
- Izmena, odustajanje i brisanje važe samo za jedan termin. „Sačuvaj za ovaj i naredne“ menja i pravilo.
- Ponavljanje prekida onaj ko ga je dodao; završeni termini ostaju.
- Sve stalne obaveze su u listi na dnu.

### Čitanje naglas (proba)
- Zvučnik na ekranu Danas čita datum, današnje obaveze i neurađene navike. Beleške se ne čitaju.
- Čita se samo ono što je prikazano, pa „Zajedničko“ preskače privatno.
- Traka ima pauzu, sledeće, brzinu i zaustavljanje; red koji se čita je istaknut.
- Čita Google glas (Chirp3-HD Achernar), pa taj tekst ide Google-u. Znakovi se broje pre slanja, i na granici čitanje staje uz obaveštenje. Bez ključa čitanje ne radi.
- Brojevi, vremena i datumi se pre toga pretvaraju u reči, bez AI-ja.

### Podešavanja
Kratka lista redova, a svaki vodi na svoju stranu sa vezom za povratak:

- **Nalog**: ime, lozinka i prijavljeni uređaji; početna strana, kraj dana, privatnost i oblast za nove obaveze, oblasti (na svojoj strani, a oblast se menja u prozoru); odjava, odvojena na dnu. Promena lozinke traži sadašnju i odjavljuje ostale uređaje. Adresa „/“ vodi na početnu stranu, a Danas je na `/danas`.
- **Obaveštenja**: prekidač za uređaj sa kog se gleda, probno obaveštenje i spisak ostalih uređaja na kojima su uključena. Na iPhone-u prvo stoji uputstvo za dodavanje na početni ekran.
- **Rajka** (`/podesavanja/rajka`, otvara se i iz liste chatova): kako odgovara, sa čim počinje nov chat, kad istražuje, glas za čitanje, internet, ChatGPT i ASI Docs. Sve se čuva odmah, osim teksta. Naš brojač glasa resetuje i njegovu granicu menja samo Nemanjin nalog, po ID-u; mesečni zbir za Google ne može da se resetuje.
- **Upravljaj nalozima**: vidi samo Nemanjin nalog.

- **Tema** (na samoj strani Podešavanja): tamna, svetla ili kao uređaj. Važi za taj uređaj i čuva se u kolačiću (`src/lib/theme.ts`), a boje su u `globals.css`. Android aplikacija prati izbor i na sistemskim trakama; njen početni ekran je uvek taman.

**Početne oblasti:** ASI Solutions, Čuvar, Fakultet, Kuća, Lično.

## Tehnologija

| Deo | Izbor |
|---|---|
| Aplikacija | Next.js (App Router), TypeScript, bez posebnog Flask servisa |
| Baza | PostgreSQL, paket `pg`, numerisane SQL migracije koje se puštaju kroz psql |
| Hosting | Postojeći VPS, Apache kao proxy, systemd servis |
| Telefon | Android aplikacija (Capacitor 8) koja otvara sajt sa VPS-a, kao APK van prodavnice; ceo prikaz je umanjen na 80% (`PHONE_ZOOM` u `src/app/layout.tsx`) |
| Podsetnici | Provera svakog minuta u samoj aplikaciji, bez systemd tajmera; Web Push (paket `web-push`) za pregledače, Firebase za Android aplikaciju |
| Prijava | Izbor naloga i lozinka, duga sesija u httpOnly kolačiću, ograničen broj pokušaja po nalogu |
| Backup | Dnevni `pg_dump`, uz jednu kopiju van VPS-a |

Prva verzija traži internet. Rad bez mreže nije deo plana.

## Baza

**users:** `id`, `name`, `is_admin`, `password_hash`, `invite_hash`, `invite_expires_at`, `day_ends_at`, `report_seen_on`

**areas:** `owner_id` (prazno = zajednička), `id`, `name`, `color`, `sort_order`, `archived_at`

**items** (obaveze i odluke)
- `id`, `kind` (`task` | `decision`), `title`, `note`, `area_id`
- `due_date`, `due_time`, `end_time`: sve može biti prazno; vreme ne može bez datuma
- `status` (`open` | `done` | `dropped`), `done_at`
- `owner_id`, `is_private`, `closed_by`
- `remind_at`: datum i vreme podsetnika na satu, bez zone
- `series_id`, `occurrence_date`: popunjeno samo kod obaveza koje se ponavljaju; `occurrence_date` je prvobitni termin, pa se pomeren termin ne napravi ponovo
- `created_at`, `updated_at`

**series** (ponavljanje, npr. predavanja)
- `id`, `owner_id`, `is_private`, `kind`, `title`, `note`, `area_id`, `freq` (`weekly` | `monthly`), `weekdays`, `month_day`, `time`, `end_time`, `starts_on`, `ends_on`
- `generated_until`: dokle su termini već napravljeni, pa se obrisan termin ne vraća
- `remind_days`, `remind_time`: podsetnik za svaki termin, koliko dana posle njegovog datuma (-1 je dan ranije) i u koliko sati

**reminders** (jedina tabela koju gleda slanje)
- `id`, `owner_id`, `is_private`, `title`, `note`, `remind_at` (na satu, bez zone), `sent_at`
- `item_id`: popunjeno kad je uz obavezu. Taj red pravi, menja i briše okidač `sync_item_reminder`, pa se u kodu menja samo `items.remind_at`.
- `freq`, `weekdays`, `month_day`, `ends_on`: samo samostalan koji se ponavlja; `remind_at` je tada sledeći put

**habits**
- `owner_id`, `id`, `name`, `area_id`, `schedule` (`daily` | `weekdays` | `weekly_count`), `weekdays`, `weekly_target`
- `remind_time`, `last_reminded_day`, `sort_order`, `started_on`, `archived_at`

**habit_logs:** `habit_id`, `day`, `done_at`; primarni ključ je (`habit_id`, `day`), pa ista navika ne može dva puta u danu

**push_subscriptions:** `id`, `session_id` (jedna po prijavi, briše se sa njom), `endpoint` (jedinstven), `p256dh`, `auth`, `created_at`; kod Android aplikacije je u `endpoint` Firebase token, a ključevi su prazni

**sessions:** `token_hash`, `user_id`, `created_at`, `expires_at`

**settings** (jedan red): `timezone` (Europe/Belgrade), `theme`, `has_channels`

**voice_usage:** `month`, `characters`, `reset_at`; znakovi poslati Google glasu, zajedno za sve naloge

**voice_settings:** `character_limit`; granica našeg brojača, uvek jedan red

**chats:** `id`, `owner_id`, `kind` (`chat` | `channel` | `main`), `icon`, `purpose`, `notes_until`, `title` (prazno dok tema nije jasna), `is_private`, `pinned_at`, `busy_until`, `summary`, `summary_until`, `context_tokens`, `created_at`, `updated_at`

**chat_messages:** `id`, `chat_id`, `role` (`user` | `assistant`), `author_id`, `content`, `is_partial`, `fits_chat_id` (kanal na koji liči), `job_group_id` (nastavak posle tih poslova), `created_at`

**job_groups:** `id`, `chat_id`, `question_id`, `message_id` (odgovor sa karticom), `owner_id`, `state` (`running` | `closing` | `done`), `round`, `choice` (model i ostalo iz kanala), `attempts`, `not_before`, `alive_at`, `created_at`

**jobs:** `id`, `group_id`, `title`, `task`, `state` (`waiting` | `running` | `done` | `failed` | `stopped`), `steps`, `result`, `sources`, `info`, `problem`, `attempts`, `not_before`, `alive_at`, `started_at`, `finished_at`

**chat_reads:** `user_id`, `chat_id`, `message_id`; dokle je kanal pročitan

**chat_files:** `id`, `message_id`, `name`, `kind` (`image` | `text` | `pdf` | `video`), `image`, `video`, `text`, `created_at`

**chat_pages:** `file_id`, `number`, `image`, `text`; strane PDF-a

**login_attempts:** `id`, `user_id`, `attempted_at`; najviše 5 pogrešnih pokušaja za 5 minuta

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
4. **Podsetnici.** Obaveštenja za obaveze i samostalni podsetnici, bez navika; dodir otvara baš tu stavku.
   Gotovo kad: podsetnik stiže na zaključan telefon, i to samo jednom.
5. **Ponavljanje obaveza.** Predavanja i slično; izmena jednog termina ne dira ostale.

## Namerno izostavljeno iz prve verzije

Sinhronizacija sa Google kalendarom, veza sa WorkPulse-om, detaljna statistika.

## Odlučeno 25. decembra 2026.

- Telefon je Android.
- Boje su crno-zlatne, kao na asi-solution.com (`#050505`, `#d4af37`, `#f5efe2`), a od 27. decembra postoji i svetla tema.
- Dan se završava u 05:00.
- Do prelaska na VPS backup se pravi ručno: `npm run backup`.
- Za sada aplikacija radi samo lokalno. VPS, poddomen i backup van računara dolaze kasnije.
- Instalacija na telefon i obaveštenja traže HTTPS, pa čekaju VPS. Do tada se telefon povezuje preko iste Wi-Fi mreže.
