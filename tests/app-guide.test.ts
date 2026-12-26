import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { APP_LINKS, describeApp, toAppLink, type AppState } from "../src/lib/app-guide.ts";

const state: AppState = {
  isAdmin: false, dayEndsAt: "05:00", startPage: "danas", newItemsPrivate: true,
  settings: { seesPlanner: true, remembers: true, answerLength: "short", showPlan: true, taskCredits: 50 },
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
  assert.equal(toAppLink("/podesavanja/nalog#kraj-dana"), "/podesavanja/nalog#kraj-dana");
  assert.equal(toAppLink("/podesavanja/nalog#tema"), "/podesavanja/nalog");
  assert.equal(toAppLink("/plan/"), "/plan");
  assert.equal(toAppLink("/podsetnici"), null);
});

test("strane za vlasnika vidi samo vlasnik", () => {
  assert.ok(!describeApp(state).includes("/podesavanja/nalozi"));
  assert.ok(describeApp({ ...state, isAdmin: true }).includes("/podesavanja/nalozi"));
});
