// Pravi sve ikonice od public/rajkaIkona.png: `npm run ikonice`. Posle zamene slike treba i nov APK.
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const source = await loadImage("public/rajkaIkona.png");
const size = source.width;
if (size !== source.height) throw new Error("Slika mora da bude kvadratna.");

const save = (file, canvas) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, canvas.toBuffer("image/png"));
  console.log(file);
};

/** Isečak iz sredine, `part` od cele slike. */
function square(pixels, part, radius) {
  const canvas = createCanvas(pixels, pixels);
  const context = canvas.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.beginPath();
  context.roundRect(0, 0, pixels, pixels, radius * pixels);
  context.clip();
  const cut = size * part;
  context.drawImage(source, (size - cut) / 2, (size - cut) / 2, cut, cut, 0, 0, pixels, pixels);
  return canvas;
}
// U tabu je ikonica sitna, pa je oko lica manje praznog prostora.
save("src/app/icon.png", square(192, 0.84, 0.2));
save("src/app/apple-icon.png", square(180, 1, 0));
save("public/ikona-512.png", square(512, 1, 0));

/** Znak bez pozadine: što je tačka svetlija, to je manje prozirna. */
const cutout = createCanvas(size, size);
const context = cutout.getContext("2d");
context.drawImage(source, 0, 0);
const image = context.getImageData(0, 0, size, size);
const { data } = image;
const background = [...data.slice(0, 3)];
const [DARK, LIGHT] = [40, 190];
for (let at = 0; at < data.length; at += 4) {
  const alpha = Math.min(1, Math.max(0, (Math.max(data[at], data[at + 1], data[at + 2]) - DARK) / (LIGHT - DARK)));
  for (let color = 0; color < 3; color++) {
    if (alpha > 0) data[at + color] = Math.min(255, Math.max(0, (data[at + color] - background[color] * (1 - alpha)) / alpha));
  }
  data[at + 3] = alpha * 255;
}
context.putImageData(image, 0, 0);

/** Android od ikonice vidi samo krug na sredini, pa je znak umanjen da mu se uglovi marame ne odseku. */
const IN_CIRCLE = 0.69;
function onAndroid(pixels) {
  const canvas = createCanvas(pixels, pixels);
  const target = canvas.getContext("2d");
  target.imageSmoothingQuality = "high";
  const drawn = pixels * IN_CIRCLE;
  target.drawImage(cutout, (pixels - drawn) / 2, (pixels - drawn) / 2, drawn, drawn);
  return canvas;
}
const RES = "android/app/src/main/res/drawable-xxxhdpi";
save(`${RES}/ic_launcher_foreground.png`, onAndroid(432));
save(`${RES}/splash_icon.png`, onAndroid(1152));
console.log("Boja pozadine slike:", `#${background.map((color) => color.toString(16).padStart(2, "0")).join("")}`);
