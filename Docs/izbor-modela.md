# Izbor modela

**Izabran je `nvidia/nemotron-3.5-super-vl-120b-a12b`, sa isključenim razmišljanjem.**

Probano je 17 modela za razgovor. Svaki je dobio dva pitanja na srpskom: razlika između kredita i lizinga za auto, i kratka poruka majstoru o pomeranju termina. Čekalo se najviše 60 sekundi. Svako pitanje je postavljeno jednom.

## Odgovorili su

Vreme do kraja odgovora:

| Model | Bez razmišljanja | Sa razmišljanjem | Srpski |
|---|---|---|---|
| **Nemotron 3.5 Super VL 120B** | 1,1–3,2 s | 5,3–31,5 s | Najbolji od ova četiri, ali sa greškama |
| Nemotron 3 Nano Omni 30B | 1,2–2,9 s | 4,5–10,6 s | Meša ijekavicu, engleski i ćirilicu |
| Nemotron 3.5 Lightning 30B | 0,8–9,0 s | 16,5–22,5 s | Razumljiv, ali izmišlja reči |
| Laguna XS 2.1 | 1,9–9,7 s | nije probano | Slab, rečenice bez smisla |

Bez razmišljanja su prve reči kod sva tri Nemotrona stizale za 0,3–0,6 s.

## Nisu upotrebljivi

| Razlog | Modeli |
|---|---|
| Bez odgovora za 60 s | Kimi K3.1 Pro, GLM-5.3-Flash, MiniMax M3.1 Flash, Qwen4 35B, Step 5 Preview, Inkling 2 Small, Nemotron 3.5 Bolt |
| Greška na serveru (503) | Inkling 2 Mini |
| Nedostupni na našem nalogu ili adresi (404) | Gemma 3 4B, Gemma 3 12B, Nemotron 3 Ultra, Nemotron 3.5 Decision, pplx-decider |

## Ponovljeno 26. decembra

Modeli bez odgovora i Nemotron 3 Ultra dobili su još po jedno pitanje. Odgovorio je samo **Qwen4 35B**, za 40 s. Kimi, GLM, MiniMax, Step i Inkling 2 Small opet nisu odgovorili za 60 s, Inkling 2 Mini je vratio 503, Bolt 502, a Ultra 404.

Qwen4 35B je zatim dobio pet pitanja bez razmišljanja:

| Zadatak | Vreme | Rezultat |
|---|---|---|
| Rata: 118.000 + 9% na 12 rata | 26,3 s | ✅ |
| Koji je dan 14. 2. 2027. | 10,0 s | ✅ |
| Ispravka rečenice | 8,8 s | ❌ promenjen smisao |
| Radnja „Proklete avlije“ | 14,9 s | ❌ izmišljena |
| Poruka klijentu | - | ❌ bez odgovora za 60 s |

Dodat je kao drugi izbor, uz napomenu da možda neće raditi. Preko NVIDIA-e prima tekst i slike, ali ne i video.
