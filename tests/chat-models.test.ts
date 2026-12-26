import assert from "node:assert/strict";
import { test } from "node:test";
import { MAIN_MODEL, splitModels } from "../src/lib/chat-models.ts";

const gpt = (name: string) => ({ ...MAIN_MODEL, id: name, name });

test("od svake vrste se izdvaja najnovija verzija, a model bez vrste ostaje vidljiv", () => {
  const { newest, older } = splitModels(["GPT-6.3 Astra", "GPT-6 Sol", "GPT-6.2 Sol", "GPT-6 Astra", "GPT-7"].map(gpt));
  assert.deepEqual(newest.map(({ name }) => name), ["GPT-6.3 Astra", "GPT-6.2 Sol", "GPT-7"]);
  assert.deepEqual(older.map(({ name }) => name), ["GPT-6 Sol", "GPT-6 Astra"]);
});
