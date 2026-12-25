# Testovi modela za Rajku

Sve je mereno 25. decembra 2026. preko NVIDIA API-ja (`https://integrate.api.nvidia.com/v1`), na izmišljenim tekstovima.

| Test | Zaključak |
|---|---|
| [Izbor modela](izbor-modela.md) | Nemotron 3.5 Super VL 120B: odgovara za 1–3 s i ima najbolji srpski od modela koji su odgovorili |
| [Kvalitet Super VL](kvalitet-super-vl.md) | Dobar za brza pitanja; račun, činjenice i srpski tekst treba proveriti |
| [Kontekst](kontekst.md) | Prima 262.000 tokena, a do oko 100.000 ostaje brz |
| [Sažimanje](sazimanje.md) | Sačuva 18–19 od 20 podataka, traje oko minut u pozadini |
| [Fajlovi](fajlovi.md) | Slike i video idu direktno, a PDF kao slike strana; nije isprobano |

Brzina zavisi od gužve na besplatnom servisu, pa drugog dana može da bude drugačija.
