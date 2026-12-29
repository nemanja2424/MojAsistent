import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { APP_LINKS, describeApp, findLinkToOpen, readAppLink, type AppState } from "../src/lib/app-guide.ts";

const state: AppState = {
  isAdmin: false, dayEndsAt: "05:00", startPage: "danas", newItemsPrivate: true, hasChannels: true, hasDocs: false,
  settings: { seesPlanner: true, changesPlanner: true, seesChats: true, remembers: true, answerLength: "short", showPlan: true, taskCredits: 50 },
};

test("svaki link iz uputstva ima svoju stranu i svoj red", () => {
  const code = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".tsx"))
    .map((name) => readFileSync(`src/${name}`, "utf8"))
    .join("\n");
  for (const { href } of APP_LINKS) {
    const [path, id] = href.split("#");
    assert.ok(existsSync(`src/app/(app)${path}/page.tsx`), path);
    if (id) assert.ok(code.includes(`id="${id}"`), href);
  }
  assert.equal(new Set(APP_LINKS.map(({ href }) => href)).size, APP_LINKS.length);
});

test("izmišljena adresa nije link", () => {
  assert.deepEqual(readAppLink("/podesavanja/nalog#kraj-dana"), { path: "/podesavanja/nalog", query: {}, option: "kraj-dana" });
  assert.deepEqual(readAppLink("/podesavanja/nalog#tema"), { path: "/podesavanja/nalog", query: {}, option: "" });
  assert.deepEqual(readAppLink("/plan/?oblast=5"), { path: "/plan", query: {}, option: "" });
  assert.deepEqual(readAppLink("/pretraga?q=zubar"), { path: "/pretraga", query: { q: "zubar" }, option: "" });
  assert.equal(readAppLink("/podsetnici"), null);
});

test("prozor preko chata, sa unapred upisanim tekstom", () => {
  assert.deepEqual(readAppLink("/agent#nova-obaveza=zubar+sutra+u+15:30"), { place: "nova-obaveza", text: "zubar sutra u 15:30" });
  assert.deepEqual(readAppLink("/agent#nova-navika=%C4%8Ditanje"), { place: "nova-navika", text: "čitanje" });
  assert.deepEqual(readAppLink("/agent#nova-obaveza=popust 50%"), { place: "nova-obaveza", text: "popust 50%" });
  assert.deepEqual(readAppLink("/agent"), { place: "sve", text: "" });
  assert.deepEqual(readAppLink("/agent#nov-kanal=Kuća"), { place: "nov-kanal", text: "Kuća" });
});

test("samo se otvara prvi link, i to kad je traženo otvaranje", () => {
  const answer = "Otvaram [novu obavezu](/agent#nova-obaveza=zubar). Tu je i [Plan](/plan).";
  assert.deepEqual(findLinkToOpen("Otvori mi novu obavezu: zubar", answer), { place: "nova-obaveza", text: "zubar" });
  assert.deepEqual(findLinkToOpen("Можеш ли да ми отвориш обавезу?", answer), { place: "nova-obaveza", text: "zubar" });
  assert.equal(findLinkToOpen("Kako se otvori nova obaveza?", answer), null);
  assert.equal(findLinkToOpen("Gde dodajem obavezu?", answer), null);
  assert.equal(findLinkToOpen("Otvori mi Google", "Ne mogu, ali evo [linka](https://google.com)."), null);
});

test("strane za vlasnika vidi samo vlasnik", () => {
  assert.ok(!describeApp(state).includes("/podesavanja/nalozi"));
  assert.ok(describeApp({ ...state, isAdmin: true }).includes("/podesavanja/nalozi"));
});

test("kad su kanali isključeni, uputstvo ih ne objašnjava", () => {
  const [on, off] = [describeApp(state), describeApp({ ...state, hasChannels: false })];
  for (const part of ["Channels and Sve\n", "Background jobs (Poslovi)\n", "/agent#nov-kanal"]) assert.deepEqual([on.includes(part), off.includes(part)], [true, false], part);
  assert.ok(off.includes("Chat with Rajka\n"));
});
