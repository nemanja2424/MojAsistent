import assert from "node:assert/strict";
import { test } from "node:test";
import { groupModels, MAIN_MODEL } from "../src/lib/chat-models.ts";

const gpt = (name: string) => ({ ...MAIN_MODEL, id: name, name });

test("GPT modeli se grupišu po porodici, od najnovije verzije", () => {
  const { families, others } = groupModels(["GPT-6.3 Astra", "GPT-6 Sol", "GPT-6.2 Sol", "GPT-6 Astra", "GPT-5.5"].map(gpt));
  assert.deepEqual(
    families.map(({ name, versions }) => [name, versions.map(({ version }) => version)]),
    [["Astra", ["6.3", "6"]], ["Sol", ["6.2", "6"]]],
  );
  assert.deepEqual(others.map(({ name }) => name), ["GPT-5.5"]);
});
