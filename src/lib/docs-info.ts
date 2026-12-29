// Ono o ASI Docs-u što treba i pregledaču. Ostalo je u docs-text.ts.

export const DOCS_URL = "https://asi.nemanja.website";

/** Kako se poziv zove u Info-u, ispod odgovora i u koracima posla. Nov alat se prikazuje pod svojim imenom. */
const NAMES: Record<string, string> = {
  aplikacije: "aplikacije", dokumenti: "spisak dokumenata", trazi: "pretraga", procitaj_dokument: "čitanje dokumenta", procitaj_verziju: "čitanje verzije", moja_prava: "prava",
  proveri_kompatibilnost: "kompatibilnost", tabela_kompatibilnosti: "kompatibilnost", uporedi_baze: "poređenje baza", verzije_baza: "verzije baza", prethodna_stanja: "prethodna stanja",
  izmeni_dijagram: "izmena dijagrama", izmeni_dokument: "izmena dokumenta", izmeni_tekst: "izmena teksta", izmeni_verziju: "izmena verzije", napravi_backup: "backup",
  napravi_dijagram: "nov dijagram", napravi_dokument: "nov dokument", nova_verzija: "nova verzija", upisi_kompatibilnost: "upis kompatibilnosti", vrati_prethodno_stanje: "vraćanje prethodnog stanja",
};
const PREFIX = "ASI Docs: ";
export const nameDocsCall = (tool: string) => `${PREFIX}${NAMES[tool] ?? tool.replaceAll("_", " ")}`;
export const isDocsCall = (name: string) => name.startsWith(PREFIX);
