import assert from "node:assert/strict";
import { test } from "node:test";
import { limitFor } from "../src/lib/chat-memory.ts";
import { describeDay, greet } from "../src/lib/day-line.ts";
import { chooseMemories, readChannel } from "../src/lib/memory-rules.ts";
import { fitToQuestion, lookupSchema, nameLookup, readLookup, TALK_TOOLS, toFunctions } from "../src/lib/planner-tools.ts";
import { briefNotes, describeFound, describePlace, describeTalk, findTalk, passage, previewOf, type Talk } from "../src/lib/talk-text.ts";

const TODAY = "2026-12-27";
const talk = (id: string, name: string, more: Partial<Talk> = {}): Talk => ({ id, kind: "channel", name, isPrivate: true, purpose: "", notes: "", day: TODAY, ...more });

test("kanal se nalazi po oznaci i imenu, i u drugom padežu, pre istoimenog chata", () => {
  const talks = [talk("1", "Kuća", { kind: "chat" }), talk("2", "Kuća"), talk("3", "Ispit iz statistike"), talk("4", "Sve", { kind: "main" })];
  const labels = new Map([["C7", "3"]]);
  const idOf = (wanted: string) => findTalk(talks, labels, wanted)?.id;
  assert.deepEqual([idOf("kuca"), idOf("Kuću"), idOf("c7"), idOf("statistike"), idOf("Sve"), idOf("Posao"), idOf("")], ["2", "2", "3", "3", "4", undefined, undefined]);
});

test("obrazac za ostale razgovore", () => {
  const read = (tool: string, input: unknown) => readLookup(tool, input, TALK_TOOLS, []);
  assert.ok("error" in read("search_chats", { chat: "Kuća" }), "bez reči nema pretrage");
  assert.ok("error" in read("read_chat", {}));
  assert.ok("error" in read("tasks", {}), "obaveze nisu dozvoljene");
  const found = read("search_chats", { text: "kuhinj", chat: "Kuća" });
  assert.ok("lookup" in found);
  assert.equal(nameLookup(found.lookup, TODAY), "Traženo u chatovima: u „Kuća“, „kuhinj“");
  assert.equal(fitToQuestion(found.lookup, "šta smo rekli za kuhinju").lookup.chat, "Kuća");
  const { tools } = toFunctions(TALK_TOOLS, []);
  assert.deepEqual(tools.map(({ name }) => name), ["chats", "search_chats", "read_chat"]);
  // Obrazac nema polja koja nijedan ponuđen alat ne koristi.
  assert.doesNotMatch(JSON.stringify(lookupSchema(TALK_TOOLS, [])), /"area"|"group"/);
  assert.match(JSON.stringify(lookupSchema(["tasks", ...TALK_TOOLS], [])), /"area".*"chat"|"chat".*"area"/);
});

test("deo poruke oko nađene reči", () => {
  const text = `${"a ".repeat(500)}kuhinja je tri metra ${"b ".repeat(500)}`;
  const part = passage(text, ["kuhinj"], 120);
  assert.match(part, /^….*kuhinja je tri metra.*…$/);
  assert.ok(part.length <= 122);
  assert.equal(passage("Кухиња", ["kuhinj"], 100), "Kuhinja");
  assert.equal(previewOf("**Važi**, evo [plana](/plan)\n- prvo"), "Važi , evo plana - prvo");
});

test("rezultat pretrage i čitanja", () => {
  const message = { id: "9", chatId: "2", author: null, day: TODAY, content: "Kuhinja je 3 m." };
  assert.match(describeFound([message], ["kuhinj"], () => '[C1] channel "Kuća"', true), /^Newest first:\n- \[C1\] channel "Kuća" \| 2026-12-27 \| Rajka: Kuhinja je 3 m\.$/);
  assert.match(describeFound([message], ["kuhinj", "cena"], () => "", false), /^No message has all the words/);
  const long = Array.from({ length: 30 }, (_, index) => ({ ...message, content: `${index} ${"x".repeat(1500)}` }));
  const text = describeTalk(talk("2", "Kuća", { purpose: "Renoviranje", notes: "## Činjenice i odluke\n- Budžet 8.000 €" }), long);
  assert.match(text, /For: Renoviranje/);
  assert.match(text, /earlier ones are left out/);
  assert.ok(text.includes("Rajka: 29 ") && !text.includes("Rajka: 0 "), "ostaju najnovije");
});

test("beleške za pregled su bez tema i seku se na kraju reda", () => {
  assert.equal(briefNotes("## Otvoreno\n- Vrata\n## Teme\n- boje", 500), "## Otvoreno\n- Vrata");
  const short = briefNotes(Array.from({ length: 50 }, (_, index) => `- red ${index}`).join("\n"), 100);
  assert.match(short, /- red \d+\n\[…\]$/);
});

test("uputstvo zavisi od mesta razgovora", () => {
  const place = { name: "Kuća", purpose: "Renoviranje do maja", notes: "- Budžet 8.000 €", isPrivate: true };
  const main = describePlace({ ...place, kind: "main", name: "Sve", purpose: "", notes: "" }, [talk("2", "Kuća", { notes: "- Budžet 8.000 €" })], "Ana");
  assert.match(main, /### Kuća, last message 2026-12-27\n- Budžet 8\.000 €/);
  const channel = describePlace({ ...place, kind: "channel" }, [], "Ana");
  assert.match(channel, /<about_channel>\nRenoviranje do maja\n<\/about_channel>/);
  assert.doesNotMatch(channel, /Several people/);
  assert.match(describePlace({ ...place, kind: "channel", isPrivate: false }, [], "Ana"), /latest one is from Ana/);
  assert.equal(describePlace({ ...place, kind: "chat" }, [], "Ana"), "");
});

test("kad je zapamćeno mnogo, ide ono što je blizu pitanju, pa najnovije", () => {
  const memories = ["Imaš psa Lunu.", "Voliš kafu.", "Treniraš utorkom.", "Živiš u Nišu."];
  assert.deepEqual(chooseMemories(memories, "bilo šta", 10), { chosen: memories, rest: [] });
  assert.deepEqual(chooseMemories(memories, "Kako da istreniram? Trening utorkom i lunu vodim.", 2).chosen, ["Imaš psa Lunu.", "Treniraš utorkom."]);
  assert.deepEqual(chooseMemories(memories, "nešto treće", 1), { chosen: ["Živiš u Nišu."], rest: memories.slice(0, 3) });
});

test("kanal na koji poruka liči", () => {
  assert.equal(readChannel({ channel: "Kuća", changes: [] }), "Kuća");
  assert.equal(readChannel({ changes: [] }), "");
  assert.equal(readChannel(null), "");
});

test("„Sve“ i kanali se sažimaju ranije", () => {
  assert.equal(limitFor("chat", 250_000), 250_000);
  assert.equal(limitFor("main", 250_000), 40_000);
});

test("pozdrav i rečenica o danu", () => {
  assert.deepEqual(["03:59", "04:00", "10:00", "18:00"].map(greet), ["Dobro veče", "Dobro jutro", "Dobar dan", "Dobro veče"]);
  const task = (title: string, dueTime: string | null = null) => ({ title, dueTime });
  assert.equal(describeDay({ open: [], done: 0, habits: 0 }, "09:00"), "");
  assert.equal(describeDay({ open: [], done: 2, habits: 0 }, "20:00"), "Sve za danas je završeno.");
  assert.equal(describeDay({ open: [task("Račun"), task("Zubar", "15:00"), task("Trčanje", "07:00")], done: 0, habits: 1 }, "09:00"), "Danas te čekaju 3 obaveze i 1 navika. U 15:00 je „Zubar“.");
  assert.equal(describeDay({ open: [task("Račun")], done: 1, habits: 0 }, "19:00"), "Za danas je ostala 1 obaveza.");
  assert.equal(describeDay({ open: [], done: 1, habits: 5 }, "19:00"), "Za danas je ostalo 5 navika.");
});
