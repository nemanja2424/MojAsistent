# Kako se Rajki šalju fajlovi

Izvor je NVIDIA dokumentacija za ovaj model. **Slike i video trenutno ne rade zbog kvara kod NVIDIA-e**, pa ostalo još nije potvrđeno pravim zahtevima.

Model prima samo tekst, slike i video. Drugi fajlovi se pre slanja pretvaraju:

| Fajl | Šta model dobija |
|---|---|
| Slika | JPEG, najviše 1600 tačaka po dužoj strani |
| PDF | Slika svake od prvih 10 strana; ostale strane kao tekst |
| Video | MP4 (H.264) bez zvuka, najviše 120 slika iz celog videa, do 10 minuta |
| Tekst, CSV, kod | Tekst, jer drugog oblika nema |
| Word, Excel | Ne može; prvo sačuvati kao PDF |

- Zvuk iz videa model ne prima.
- NVIDIA ne objavljuje koliko slika staje u jedan zahtev. U njihovom primeru za sopstveni server je jedna slika i jedan video. Ako servis odbije više, aplikacija sama šalje ponovo sa manje, a od PDF-a tada ostaje tekst ostalih strana.
- NVIDIA za dokumente preporučuje slike strana uz prateći tekst. Tekst se sada šalje samo za strane koje ne idu kao slika.

## Kvar kod NVIDIA-e

Stanje 25. decembra 2026: svaki zahtev sa slikom ili videom vraća `503 content safety screening is temporarily unavailable`, dok tekst radi. Prve prijave su od 11. decembra, za više modela. NVIDIA je 23. decembra na forumu potvrdila da je problem poznat, bez roka.

Aplikacija tada to jasno napiše. Pitanja bez nove slike i dalje rade, samo Rajka ne vidi ranije slike, a PDF dobija kao tekst.

Prijave: [forum 1](https://forums.developer.nvidia.com/t/392968), [forum 2](https://forums.developer.nvidia.com/t/393346)

Izvori: [API](https://build.nvidia.com/nvidia/nemotron-3.5-super-vl-120b-a12b/apireference.md), [opis modela](https://huggingface.co/nvidia/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-NVFP4)
