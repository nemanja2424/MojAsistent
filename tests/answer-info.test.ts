import assert from "node:assert/strict";
import { test } from "node:test";
import { formatDuration, logCall, newLog, summarizeLog } from "../src/lib/answer-info.ts";

test("potrošnja je zbir svih poziva, a isti upit i ključ stoje jednom", () => {
  const log = newLog();
  Object.assign(logCall(log), { input: 100, output: 10 });
  Object.assign(logCall(log), { input: 1000, output: 200, reasoning: 50, cached: 400 });
  logCall(log); // prekinut
  log.credits += 2;
  log.keys.push("prvi", "prvi");
  log.lookups.push("kurs evra", " kurs evra", "");
  const call = { round: 1, asked: "habits()", name: "Navike", ignored: [], found: 2, problem: "", ms: 3 };
  log.planner = { isShared: false, isDirect: true, isBroken: false, calls: [call, call, { ...call, name: "", found: null }] };
  assert.deepEqual(summarizeLog(log), {
    input: 1100, output: 210, reasoning: 50, cached: 400, calls: 2, credits: 2, keys: ["prvi"], lookups: ["kurs evra"], looks: ["Navike"], planner: log.planner,
  });
});

test("trajanje je u sekundama, pa u minutima", () => {
  assert.equal(formatDuration(8400), "8,4 s");
  assert.equal(formatDuration(59_990), "1 min 0 s");
  assert.equal(formatDuration(125_000), "2 min 5 s");
});
