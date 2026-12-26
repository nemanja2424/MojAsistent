# Kontekst: Nemotron 3.5 Super VL 120B

**Model prima 262.000 tokena, a do oko 100.000 sledeće pitanje kreće za jednu do dve sekunde.**

Merni razgovori su bili izmišljeni, na srpskom, bez razmišljanja. U svakom su bila sakrivena tri podatka: na početku, u sredini i pri kraju.

## Brzina i pamćenje

| Dužina razgovora | Prva reč, ceo razgovor iznova | Prva reč, sledeće pitanje | Nađeni podaci | Merenja |
|---|---|---|---|---|
| 2.500 tokena | 0,8–0,9 s | 0,5–0,6 s | sva tri | 2 |
| 15.000 | 1,1 s | 0,7 s | sva tri | 2 |
| 45.000 | 1,9–2,4 s | 1,2–2,4 s | sva tri | 3 |
| 93.000 | 4,7–4,9 s | 1,1–1,9 s | sva tri | 2 |
| 186.000 | 9,5 s | 2,5 s | sva tri | 1 |

Sledeće pitanje je uglavnom brže jer servis pamti već obrađen početak razgovora. Ako se početak odseca posle svakog pitanja, ta prednost se gubi.

Pronalaženje tri jasna podatka je lakša proba. Ne pokazuje koliko dobro model povezuje stvari iz dugog razgovora.

## Merenje popunjenosti

- Uz odgovor stiže tačan broj tokena (`stream_options: { include_usage: true }`).
- Sa `continuous_usage_stats: true` broj stiže i dok odgovor nastaje, pa je poznat i ako se odgovor zaustavi.
- Na srpskom jedan token pokriva oko 2,7 znakova.

## U aplikaciji

| Modeli | Granica | Sažima se na | Ostaje od reči do reči | Sažima |
|---|---|---|---|---|
| Nemotron, Qwen | 80.000 | 64.000 | 20.000 | Nemotron |
| GPT-6 Luna, GPT-6.1 Terra | 250.000 | 200.000 | 50.000 | GPT-6.1 Terra |
| GPT-6 Sol (i 6.1, 6.2) | 200.000 | 160.000 | 40.000 | GPT-6.1 Terra |
| GPT-6 Astra (i 6.2, 6.3) | 120.000 | 96.000 | 24.000 | GPT-6.1 Terra |
| GPT-5 i modeli koje ne prepoznajemo | 120.000 | 96.000 | 24.000 | GPT-6.1 Terra |

Granice za GPT su određene po ceni, a ne merenjem. Kad Terra ne može, [sažima](sazimanje.md) Nemotron.
