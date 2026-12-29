import {
  AppWindow, AudioLines, Brain, CalendarPlus, ChartColumn, CircleDashed, Copy, CornerUpRight, Ellipsis, FileStack, FileText, Film, Globe, Hand, Hash, HatGlasses, Image as ImageIcon, Layers, List, ListChecks, MessageCircle, Mic,
  NotebookPen, Paperclip, Pencil, Plus, RefreshCw, Settings, ShieldCheck, SlidersHorizontal, Square, SquarePen, Users, Volume2,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import help from "@/components/chat/help.module.css";
import { PageHeader } from "@/components/PageHeader";
import settings from "@/components/settings.module.css";
import { RajkaIcon, type AppIcon } from "@/components/RajkaIcon";
import { SettingsSection } from "@/components/SettingsSection";
import { MAX_FILE_BYTES, MAX_FILES, MAX_PAGE_IMAGES, MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS } from "@/lib/chat-files";
import { FIRST_WORD_SECONDS, MODELS, splitModels } from "@/lib/chat-models";
import { getChatGptModels } from "@/lib/chatgpt";
import { formatCount } from "@/lib/format";
import { describeModel } from "@/lib/model-notes";
import { requireSession } from "@/lib/session";
import { getHasChannels } from "@/lib/settings";
import { getSearchUsage } from "@/lib/tavily";
import { isId } from "@/lib/validation";
import { WEB_CHOICES } from "@/lib/web-modes";

export const metadata: Metadata = { title: "Pomoć" };

type Row = [name: string, text: string, Icon?: AppIcon];

function Rows({ rows }: { rows: Row[] }) {
  return (
    <dl className={help.rows}>
      {rows.map(([name, text, Icon]) => (
        <div key={name}>
          {Icon && <Icon size={20} aria-hidden="true" />}
          <dt>{name}</dt>
          {text && <dd>{text}</dd>}
        </div>
      ))}
    </dl>
  );
}

const megabytes = (bytes: number) => `${bytes / 1024 / 1024} MB`;

const CHANNELS: Row[] = [
  ["Sve", "Otvara se prvo kod Rajke. Jedan razgovor za sve što ti padne na pamet. Rajka tu zna šta ima u svim tvojim kanalima i povezuje ih. Vidiš ga samo ti.", RajkaIcon],
  ["Kanal", "Stalan razgovor o jednoj temi kojoj se vraćaš, npr. Kuća ili Ispit. Zadrži dugme za nov chat, ili dodirni plus u listi. U opis upiši ono što Rajka tu treba da zna.", Hash],
  ["Od chata kanal", "Dodirni ime chata, pa „Pretvori u kanal“. Sve poruke ostaju.", MessageCircle],
  ["Beleške", "Rajka posle odgovora zapisuje šta je u kanalu odlučeno i šta je otvoreno. Krug na vrhu ih otvara, a u svom kanalu možeš i da ih ispraviš.", NotebookPen],
  ["Premeštanje", "Kad pitanje iz „Sve“ liči na neki kanal, ispod odgovora se ponudi „Premesti“. Bilo koji odgovor možeš da premestiš i preko tri tačke ispod njega.", CornerUpRight],
  ["Zajednički kanal", "Drugi nalog vidi ceo razgovor i piše u njemu, a Rajka zna ko je šta napisao. U njemu vidi samo ostale zajedničke razgovore.", Users],
  ["Zlatna tačka", "U kanalu ima nečega što još nije otvoreno. Isto piše i na dnu „Sve“, pod „Novo u kanalima“.", CircleDashed],
  ["Stariji deo", "Sažima se ranije nego u chatu, jer se „Sve“ i kanali nikad ne završavaju. Ako nešto fali, Rajka to nađe pretragom.", Layers],
];

const JOBS: Row[] = [
  ["Čemu služe", "U kanalima i u „Sve“ Rajka odmah kaže da radi na tome, a posao ide u pozadinu. Istraživanje, plan ili duži tekst tako ne zaustavljaju razgovor.", ListChecks],
  ["Rade u pozadini", "Do tri istovremeno, ostali čekaju red. Rade i kad zatvoriš aplikaciju, a ti u kanalu normalno pišeš dalje.", Layers],
  ["Šta odgovara odmah", "Kratka pitanja, dogovor, obaveze, navike i podsetnike. U kanalima piše kratko, kao u dopisivanju. U običnom chatu i dalje sve radi odmah.", MessageCircle],
  ["Nastavak", "Kad je gotovo, Rajka napiše kratak sažetak, a ispod njega stoji ceo rezultat. Stiže ti i obaveštenje. U razgovoru glasom kaže samo sažetak, pa opet sluša. Ako treba još, zadaje sledeće, najviše tri puta zaredom, a onda te pita.", RefreshCw],
  ["Gde se vide", "U listi, strelica pored kanala širi njegove poslove: prvo oni u toku, pa završeni. Dodir otvara zadatak, korake, izvore i rezultat. Tu se ne piše, samo zaustavlja ili pokreće ponovo.", List],
  ["Šta smeju", "Samo traže, čitaju i pišu. Obaveze i navike ne menjaju. Koriste model i internet izabran u kanalu, pa za sve sa interneta uključi globus. I „Rajka istražuje“ tu radi u pozadini. U zajedničkom kanalu ih vidi i drugi nalog.", ShieldCheck],
];

const CHAT: Row[] = [
  ["Nov chat", "Dugme na vrhu, ili zlatno dugme „Chat“ u listi.", SquarePen],
  ["Ekran za nov chat", "Dodir na Rajku počinje razgovor glasom. „Slikaj“ otvara kameru, a „Napiši“, „Istraži“, „Nacrtaj“ i „Smisli“ započnu rečenicu i uključe šta treba, a ti je završiš i pošalješ. „Složimo dan“ odmah šalje pitanje. Vidi se kad Rajka sme da vidi obaveze i kad za danas nešto ima.", RajkaIcon],
  ["Lista", "Tri crte na vrhu otvaraju sve razgovore. Lupa traži po imenu, a ispod nudi i pretragu poruka. Zakačeno stoji prvo.", List],
  ["Ime", "Rajka ga sama upiše. Dodirni ga na vrhu da ga promeniš, zakačiš chat ili ga obrišeš.", Pencil],
  ["Privatnost", "Nov chat vidiš samo ti, osim ako u podešavanjima izabereš drugačije. Kad isključiš „Privatan chat“, drugi nalog vidi ceo razgovor i može da piše u njemu.", Users],
  ["Inkognito chat", "Dugme na ekranu za nov chat. Takav chat nije u listi i briše se kad otvoriš drugi chat, ili posle 3 sata bez poruka. Ako se predomisliš, dodirni „Sačuvaj chat“.", HatGlasses],
  ["Zaustavi", "Dok Rajka piše, umesto strelice stoji kvadrat. Odgovor se piše i kad zaključaš telefon ili odeš na drugu stranu.", Square],
];

const TOOLS: Row[] = [
  ["Plus", "Dodaje sliku, video, PDF ili tekstualni fajl.", Plus],
  ["Mozak", "Rajka duže razmišlja: sporije, ali tačnije za račun, kod i teža pitanja. Uz GPT modele biraš nivo klizačem.", Brain],
  ["Grafikon", "Dozvoljava crtanje grafikona i dijagrama. Uključi ga samo kad ti treba, jer troši tokene uz svako pitanje.", ChartColumn],
  ["Globus", "Internet. Zadrži ga pola sekunde da ga ugasiš.", Globe],
  ["Prozor", "Upravljanje aplikacijom: Rajka zna gde je šta i otvara ono što tražiš. Troši tokene uz svako pitanje, pa ga uključi kad ti treba.", AppWindow],
  ["Ime modela", "Otvara izbor modela. Svaki chat pamti svoj model, razmišljanje, internet, grafikone i upravljanje aplikacijom.", RajkaIcon],
  ["Mikrofon", "Diktiranje na srpskom. Tekst se ispisuje dok govoriš, na mestu kursora, i možeš da ga ispraviš pre slanja. Ne gasi se sam, koliko god ćutiš: gasiš ga dodirom, a gase ga i slanje poruke i izlazak iz chata ili aplikacije. Na računaru radi u Chrome-u i Edge-u, a u Operi i Firefox-u ne.", Mic],
  ["Razgovor glasom", "Talas stoji umesto strelice kad je polje prazno. Rajka se pojavi iznad polja, a chat i dalje vidiš. Pričaš, napraviš pauzu i ona odgovara naglas, pa sluša ponovo. Dodir na nju je otvara preko celog ekrana, a tamo je novi dodir prekida. Sve ostaje u chatu, a čitanje troši istu mesečnu granicu glasa. Istraživanje tada ne radi, samo obična pretraga.", AudioLines],
];

const CHOOSING: Row[] = [
  ["Obično pitanje", "Nemotron. Brz je i besplatan."],
  ["Video", "Samo Nemotron."],
  ["Tekst, mejl ili slika", "GPT Terra."],
  ["Plan, izveštaj ili kod", "GPT Sol."],
  ["Najteži problem", "GPT Astra, ali najviše troši."],
  ["Kratak sažetak dugog teksta", "GPT Luna, najmanje troši."],
];

const UNDER_ANSWER: Row[] = [
  ["Kopiraj", "Ceo odgovor, zajedno sa izvorima.", Copy],
  ["Zvučnik", "Čita odgovor naglas. Troši istu mesečnu granicu kao čitanje na ekranu Danas.", Volume2],
  ["Nov odgovor", "Rajka ponovo odgovara na poslednje pitanje.", RefreshCw],
  ["Tri tačke > Info", "Model, tokeni, krediti, šta je traženo na internetu, u obavezama i u chatovima, i koliko je trajalo.", Ellipsis],
  ["Obaveze", "Naziv obaveze ili navike u odgovoru, tabeli ili na kartici je podvučen: dodirni ga i otvara se preko chata. Red ispod odgovora, npr. „Obaveze: danas“ ili „Traženo u chatovima“, otvara sve što je Rajka našla.", ListChecks],
  ["Izvori", "Strane iz kojih je odgovor. Vidi se samo kad ih ima.", Globe],
  ["Olovka", "Stoji ispod tvog poslednjeg pitanja: ispraviš ga i Rajka odgovara ponovo.", Pencil],
];

const AGENT: Row[] = [
  ["Kada", "Za veći posao: spisak firmi sa kontaktima, poređenje proizvoda, pregled propisa. Izaberi „Rajka istražuje“ u meniju globusa."],
  ["Plan", "Prvo ti pokaže šta je razumela i šta će tražiti. Dodirni „Kreni“, ili „Izmeni“ pa napiši šta da promeni. U podešavanjima možeš da ukineš ovaj korak."],
  ["Ulazak u stavke", "Sama izbaci ono što se ne uklapa, pa redom ulazi u sve ostalo. Ispod tabele piše šta je izbacila i zašto."],
  ["Prekid", "Dodirni „Zaustavi“, pa „Napiši šta je nađeno“ za tabelu od onoga što je do tada skupila, ili „Nastavi“."],
  ["Broj stavki", "Broj je cilj: ako ima još dobrih i ostane kredita, nastavlja i preko njega. Za tačnu granicu napiši „najviše 15“ ili „tačno 15“."],
  ["Granica kredita", "Ne prelazi ono što je na klizaču. Kad stigne dotle, napiše šta ima, a dugme „Nastavi“ radi dalje."],
  ["Trajanje", "Više minuta. Radi i kad zaključaš telefon, a računar na kome je aplikacija mora da bude upaljen."],
  ["Obaveze", "Napiši „ubaci mi u obaveze“ i na kraju dobijaš predlog. U plan ulazi samo ono što potvrdiš."],
];

const PREFERENCES: Row[] = [
  ["Gde su", "Tri tačke u listi chatova, pa „Podešavanja“. Ti i drugi nalog imate svako svoja."],
  ["Vidi obaveze i navike", "Kad uključiš, pitaj na primer „Šta mi kasni?“ ili „Koju naviku zapostavljam?“. Ispod odgovora piše šta je pogledala. U zajedničkom chatu vidi samo zajedničke obaveze, bez navika. U inkognito chatu radi isto kao u privatnom."],
  ["Sme da menja obaveze i navike", "Kad uključiš, Rajka radi sa obavezama, navikama i podsetnicima sve što možeš i ti, kad joj to kažeš. Radi u privatnom i inkognito chatu."],
  ["Gleda ostale razgovore", "Pitaj na primer „Šta smo rekli za kuhinju?“. Rajka potraži i kaže gde i kada je to bilo. U inkognito chatu ne gleda ništa, a inkognito chatovi se nikad ne pretražuju."],
  ["Šta zna o meni", "Nekoliko rečenica koje Rajka ima u svakom chatu, da ih ne ponavljaš. Idu uz svako pitanje, pa ne upisuj ništa poverljivo."],
  ["Rajka pamti", "Kad u privatnom chatu pomeneš nešto trajno, npr. čime se baviš, sama to zapamti i napiše ispod odgovora, sa dugmetom „Poništi“. Pamti do 300 stvari, a uz pitanje idu one koje su mu blizu. Ceo spisak je u podešavanjima. Kaži „zapamti da…“ ili „zaboravi da…“ kad želiš da budeš siguran."],
  ["Šta ne pamti", "Lozinke i brojeve kartica nikad, a zdravlje i novac samo kad kažeš „zapamti“. U inkognito i zajedničkom chatu ne pamti ništa."],
  ["Moja pravila", "Kako da odgovara, na primer „Uvek mi daj i cenu“. Rajka ih upisuje samo kad kažeš „ubuduće“ ili „zapamti kao pravilo“; inače ti ponudi dugme „Neka bude“."],
  ["Dužina odgovora", "Kratko, srednje ili detaljno. U pitanju uvek možeš da tražiš i drugačije."],
  ["Novi chat počinje sa", "Model, razmišljanje, internet, grafikoni, upravljanje aplikacijom i privatnost. Važi za nove chatove, a stari zadržavaju svoje."],
  ["Rajka istražuje", "Najviše kredita po istraživanju i da li prvo pokazuje plan."],
];

const CHANGES: Row[] = [
  ["Dodaj", "„Dodaj zubara sutra u 15h“, „Upiši odluku: naziv firme“ ili „Dodaj trening svakog utorka u 18h“. Može i više obaveza u jednoj poruci, do 10."],
  ["Završi", "„Ponuda za Marka je gotova“, ili „Vrati ponudu u plan“ ako je to bila greška. Radi i za prethodnih 7 dana: „Ponuda je završena juče“."],
  ["Otkaži", "„Otkaži zubara“ ga sklanja iz plana, a ostaje među zatvorenima i može da se vrati."],
  ["Navike", "„Štikliraj čitanje“, „Štikliraj trening za juče“, „Dodaj naviku šetnja tri puta nedeljno“, „Trening neka bude pon, sre i pet“ ili „Arhiviraj čitanje“."],
  ["Podsetnici", "„Podseti me sutra u 9 da zovem banku“, „Podseti me svakog petka u 18h na račun“, „Za zubara me podseti veče ranije u 20h“ ili „Preskoči podsetnik za ovaj petak“. Vreme mora da se zna, pa pita ako ga nema. Stižu na uređaje na kojima uključiš Obaveštenja u Podešavanjima."],
  ["Stalne obaveze", "Izmena važi samo za taj termin, osim ako kažeš „i sve naredne“. Radi i „Neka se ovo ponavlja svakog ponedeljka“ i „Prekini ponavljanje treninga“."],
  ["Pomeri i izmeni", "„Pomeri zubara na petak u 10h“, „Stavi ponudu u oblast Posao“, „Neka bude privatna“ ili „Dopiši u belešku: poneti ugovor“."],
  ["Poništi", "Ispod odgovora piše šta je promenjeno. Dodirni „Poništi“ i sve je kao pre, osim ako je u međuvremenu menjano. Trajno obrisano ne može da se vrati."],
  ["Potvrdi", "Dodir se traži samo za trajno brisanje, za više obaveza odjednom („Pomeri sve što kasni na sutra“) i kad iz poruke nije jasno da tražiš izmenu. Sve ostalo radi odmah."],
  ["Kad nije sigurna", "Ako dve obaveze liče, pita koju. Na „Trebalo bi da…“ ništa ne menja, samo ti ponudi."],
  ["Šta ne može", "Ne menja oblasti, naloge i podešavanja. Stalnu obavezu ne prebacuje na druge dane, nego je prekine i doda novu. U zajedničkom chatu ništa ne menja."],
];

const DOCS: Row[] = [
  ["Povezivanje", "Napravi API ključ u ASI Docs-u i nalepi ga u podešavanjima Rajke, pod „Poveži ASI Docs“. Svaki nalog povezuje svoj. Posle toga je ASI Docs i u meniju „Još“."],
  ["Pitaj", "„Šta je novo u backendu 1.2.0?“, „Koje verzije rade zajedno?“, „Uporedi poslednje dve baze“ ili „Nađi plan za prijavu“."],
  ["Promeni", "„Upiši novu verziju frontenda, 1.3.0“, „Dopuni dokumentaciju“ ili „Dodaj tabelu računi u dijagram“. Menja samo kad to tražiš. Ako nije sigurna, prvo pita."],
  ["Vrati", "Prethodno stanje se čuva, pa kaži „Vrati kako je bilo“. Trajno brisanje, nalozi i ključevi su samo na sajtu."],
  ["Gde radi", "U privatnom i inkognito chatu, uz sve modele. U zajedničkom ne radi, da drugi nalog ne vidi tvoje dokumente."],
];

const CONTROL: Row[] = [
  ["Uključivanje", "Dodirni ikonicu prozora uz polje za pisanje. Svaki chat to pamti za sebe."],
  ["Otvori mi…", "Na primer „Otvori mi promenu lozinke“ ili „Otvori mi kalendar za januar“. Otvara se samo, čim Rajka završi odgovor. Ako tražiš više stvari, otvori se prva, a ostale dodirneš."],
  ["Nova obaveza", "„Otvori mi novu obavezu: zubar sutra u 15h“ otvara već popunjen prozor preko chata. Čuva se tek kad dodirneš „Sačuvaj“."],
  ["Gde i kako", "Na „Gde menjam kraj dana?“ dobijaš objašnjenje i link. Kad ga dodirneš, opcija se otvori ili kratko označi zlatnim okvirom."],
  ["Preko chata", "Nova obaveza, nova navika, nov podsetnik, plan nedelje, lista i podešavanja chata, model, razmišljanje i internet otvaraju se bez odlaska iz razgovora."],
  ["Kad se ne otvori samo", "Ako si zaustavio odgovor, već nešto otvorio ili počeo novu poruku, ostaje link koji možeš da dodirneš."],
  ["Šta ne može", "Podešavanja ne menja, samo ti ih otvori. Za izmenu obaveza nije potrebna ova ikonica, nego „Sme da menja obaveze i navike“ u podešavanjima."],
];

const VISUALS: Row[] = [
  ["Grafikoni", "Stubičasti, horizontalni, linijski, kružni, radarski, levak i toplotna mapa. Svaki može da se vidi i kao tabela."],
  ["Planovi", "Ciljevi, ključni brojevi, tabla sa kolonama, vremenska linija i gantogram."],
  ["Analize", "SWOT, Ajzenhauerova matrica i poslovni model (Business Model Canvas)."],
  ["Dijagrami", "Tok, mapa uma, redosled poruka i baza podataka. Dodirni dijagram da ga vidiš preko celog ekrana."],
];

const FILES: Row[] = [
  ["Slike", `Smanje se pre slanja. Fajl može da ima do ${megabytes(MAX_FILE_BYTES)}.`, ImageIcon],
  ["Video", `Do ${megabytes(MAX_VIDEO_BYTES)} i ${MAX_VIDEO_SECONDS / 60} minuta. Rajka ga gleda, ali ne čuje zvuk. Radi samo sa Nemotronom.`, Film],
  ["PDF", `Prvih ${MAX_PAGE_IMAGES} strana vidi kao slike, a ostale čita kao tekst.`, FileText],
  ["Word i Excel", "Ne mogu direktno. Prvo ih sačuvaj kao PDF.", Paperclip],
];

const GESTURES: Row[] = [
  ["Povuci levo ili desno", "Prelazi između strana Danas, Plan i Rajka. Kreni malo dalje od same ivice ekrana. Kod Rajke se tako vraćaš u isti chat, a započeta poruka te čeka. Dodir na „Rajka“ u donjoj traci otvara „Sve“."],
  ["Na ostalim stranama", "Povuci nadesno za nazad, na primer iz Naloga u Podešavanja, a nalevo za napred, opet u Nalog. Ako nije bilo vraćanja, nalevo ne radi ništa."],
  ["Kod Rajke zdesna nalevo", "Otvara listu razgovora, a sleva nadesno je zatvara."],
  ["Povuci nadole", "Zatvara meni. Radi i kad prst krene iznad menija."],
  ["Rajka u razgovoru glasom", "Nagore ili dodirom je otvaraš preko celog ekrana, a nadole je vraćaš iznad polja za pisanje. Razgovor se ne prekida."],
  ["Zadrži globus", "Gasi internet."],
];

const PRIVACY: Row[] = [
  ["Tvoje obaveze", "Vidi ih samo ako to uključiš u podešavanjima. Tada ono što pogleda ide NVIDIA-i, a uz GPT modele i OpenAI-ju. Menja ih samo ako uključiš i to, i samo kad tražiš."],
  ["Ume da pogreši", "Važne brojeve, zdravlje, pravo i novac uvek proveri."],
  ["Nemotron i Qwen", "Razgovor i fajlovi idu NVIDIA-i, koja sme da ih koristi za svoje modele. Ne šalji lozinke ni poverljive podatke."],
  ["GPT modeli", "Razgovor i fajlovi idu OpenAI-ju, preko povezane ChatGPT pretplate."],
  ["ASI Docs", "Ono što Rajka tamo pročita ide istom servisu kao i razgovor. Ključ je na serveru aplikacije i ne šalje se modelu."],
  ["Internet i glas", "Upiti i linkovi uz Nemotron i Qwen idu Tavily-ju, a tekst koji se čita naglas Google-u."],
  ["Diktiranje i razgovor", "Govor u tekst pretvara servis telefona ili pregledača, najčešće Google. Aplikacija ne čuva snimak."],
];

export default async function HelpPage({ searchParams }: { searchParams: Promise<{ chat?: string | string[] }> }) {
  await requireSession();
  const [{ chat }, { list }, searchUsage, hasChannels] = await Promise.all([searchParams, getChatGptModels(), getSearchUsage(), getHasChannels()]);
  const { newest, older } = splitModels(list);
  const web: Row[] = WEB_CHOICES.filter(({ id }) => id !== "off").map(({ name, about, warning }) => [name, warning ? `${about} ${warning}` : about]);

  return (
    <>
      <PageHeader title="Pomoć" subtitle="Šta sve Rajka ume i kako se koristi" />
      <div className={help.intro}>
        <p>
          Rajka je AI asistent za pitanja, pisanje, planove, račun, slike i dokumente. Piši joj kao čoveku, na srpskom ili engleskom, a
          ona odgovara na istom jeziku.
        </p>
        <p>Što joj više kažeš šta ti treba i zašto, odgovor je bolji.</p>
      </div>

      <div className={settings.group}>
        {hasChannels && (
          <>
            <SettingsSection Icon={Hash} id="pomoc-kanali" title="Kanali i „Sve“" value="Glavni razgovor, teme i beleške">
              <Rows rows={CHANNELS} />
            </SettingsSection>
            <SettingsSection Icon={ListChecks} id="pomoc-poslovi" title="Poslovi" value="Šta Rajka radi u pozadini">
              <Rows rows={JOBS} />
            </SettingsSection>
          </>
        )}
        <SettingsSection Icon={MessageCircle} id="pomoc-razgovor" title="Razgovor" value="Nov chat, lista, ime i privatnost">
          <Rows rows={CHAT} />
        </SettingsSection>
        <SettingsSection Icon={SlidersHorizontal} id="pomoc-dugmad" title="Dugmad uz polje za pisanje" value="Šta znači koja ikonica">
          <Rows rows={TOOLS} />
        </SettingsSection>
        <SettingsSection Icon={RajkaIcon} id="pomoc-modeli" title="Modeli" value="Šta vide, koliko troše i koji kada izabrati">
          <Rows rows={CHOOSING} />
          <div className={help.models}>
            {[...MODELS, ...newest].map((model) => (
              <section key={model.id}>
                <h3>{model.name}</h3>
                <dl>
                  {describeModel(model).map(([name, text]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>{text}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
          <p className={help.note}>
            Pretplata se troši brže i kad je razgovor dug, kad ima mnogo slika i kad je nivo razmišljanja visok. Hiljadu tokena je otprilike
            strana i po teksta. Model koji ne počne da odgovara za {FIRST_WORD_SECONDS} sekundi (uz fajl 2 minuta) javlja grešku, pa izaberi drugi.
          </p>
          {older.length > 0 && (
            <p className={help.note}>Starije GPT verzije troše isto ili više od novih, pa ih biraj samo ako ti neka baš više odgovara.</p>
          )}
          {list.length === 0 && <p className={help.note}>GPT modeli se ovde vide kad je ChatGPT povezan u Podešavanjima.</p>}
        </SettingsSection>
        <SettingsSection Icon={Globe} id="pomoc-internet" title="Internet" value="Pretraga, čitanje linka i izveštaji">
          <Rows rows={web} />
          <p className={help.note}>
            Uz Nemotron i Qwen globus otvara ovaj meni, a klizač ispod opcija određuje najviše kredita po pitanju. Izbor se čuva kad ga spustiš.
            {searchUsage &&
              ` Besplatno je ${formatCount(searchUsage.monthLimit)} kredita mesečno za sve naloge, a Rajka staje na ${formatCount(searchUsage.monthStop)}. Potrošnja je u Podešavanjima, pod Rajka.`}{" "}
            Uz GPT modele globus samo uključuje i isključuje pretragu, i ne troši kredite.
          </p>
        </SettingsSection>
        <SettingsSection Icon={ListChecks} id="pomoc-istrazuje" title="Rajka istražuje" value="Veći posao u više koraka">
          <Rows rows={AGENT} />
          <p className={help.note}>Radi samo uz Nemotron i Qwen. Na obično pitanje odgovara odmah, bez plana.</p>
        </SettingsSection>
        <SettingsSection Icon={CalendarPlus} id="pomoc-izmene" title="Izmena obaveza, navika i podsetnika" value="Dodaje, menja, otkazuje i briše">
          <Rows rows={CHANGES} />
          <p className={help.note}>Prvo uključi „Sme da menja obaveze i navike“ u podešavanjima Rajke.</p>
        </SettingsSection>
        <SettingsSection Icon={FileStack} id="pomoc-asi-docs" title="ASI Docs" value="Verzije aplikacija, planovi i dijagrami">
          <Rows rows={DOCS} />
        </SettingsSection>
        <SettingsSection Icon={AppWindow} id="pomoc-upravljanje" title="Upravljanje aplikacijom" value="Otvara prozore i opcije umesto tebe">
          <Rows rows={CONTROL} />
        </SettingsSection>
        <SettingsSection Icon={ChartColumn} id="pomoc-grafikoni" title="Grafikoni i dijagrami" value="Šta sve može da nacrta">
          <Rows rows={VISUALS} />
          <p className={help.note}>Primer: uključi ikonicu grafikona i napiši „Nacrtaj SWOT analizu za otvaranje kafića“.</p>
        </SettingsSection>
        <SettingsSection Icon={Paperclip} id="pomoc-fajlovi" title="Fajlovi" value={`Do ${MAX_FILES} uz jedno pitanje`}>
          <Rows rows={FILES} />
        </SettingsSection>
        <SettingsSection Icon={Copy} id="pomoc-odgovor" title="Ispod odgovora" value="Kopiranje, čitanje naglas, Info i izvori">
          <Rows rows={UNDER_ANSWER} />
        </SettingsSection>
        <SettingsSection Icon={CircleDashed} id="pomoc-krug" title="Pamćenje" value="Krug na vrhu chata">
          <Rows
            rows={[
              ["Šta pokazuje krug", "Koliko razgovora Rajka trenutno drži pred sobom."],
              ["Kad se napuni 80%", "Stariji deo sama sažme i nastavlja dalje. Ti i dalje vidiš sve poruke."],
              ["Ispravka", "Dodirni krug da vidiš šta je zapamtila. U svom chatu to možeš i da ispraviš."],
              ["Drugi chatovi", "Rajka ih pogleda kad joj zatrebaju, dok je u podešavanjima uključeno „Gleda ostale razgovore“."],
            ]}
          />
        </SettingsSection>
        <SettingsSection Icon={Settings} id="pomoc-podesavanja" title="Podešavanja" value="Šta zna o tebi, kako odgovara i novi chat">
          <Rows rows={PREFERENCES} />
        </SettingsSection>
        <SettingsSection Icon={Hand} id="pomoc-pokreti" title="Pokreti prstom" value="Brže otvaranje i zatvaranje">
          <Rows rows={GESTURES} />
        </SettingsSection>
        <SettingsSection Icon={ShieldCheck} id="pomoc-privatnost" title="Privatnost i granice" value="Kome idu podaci i šta Rajka ne može">
          <Rows rows={PRIVACY} />
        </SettingsSection>
      </div>

      <Link href={isId(chat) ? `/agent?chat=${chat}` : "/agent"} className={`button ${help.back}`}>
        Nazad na chat
      </Link>
    </>
  );
}
