import assert from "node:assert/strict";
import { test } from "node:test";
import { newLog } from "../src/lib/answer-info.ts";
import {
  countActive, countJobs, describeFinished, describeHandedOut, describeJob, JOB_SHAPE, jobRules, jobStepRules, jobWeb, MAX_JOBS, readJobs, sortJobs, trackSteps, usedSources, type Delegation, type JobRow,
} from "../src/lib/jobs-text.ts";
import { lookupSchema, readLookup, toFunction, toFunctions } from "../src/lib/planner-tools.ts";

const TODAY = "2026-12-28";
const TASK = "Uporedi cene tri kuhinje od 3 metra u Beogradu i vrati tabelu.";
const job = (id: number, state: JobRow["state"], day: string | null = null): JobRow => ({ id: String(id), title: `Posao ${id}`, state, stepCount: 4, day, time: day && "14:20" });

const delegation = (change: Partial<Delegation> = {}, web: Delegation["choice"]["web"] = "search"): Delegation => ({
  list: [], when: "always", open: [], choice: { model: "m", effort: null, think: false, visuals: false, web, creditCap: 10 }, ...change,
});

test("u kanalu posao uvek ide u pozadinu, a glasom i posle završenih samo kad treba", () => {
  for (const rules of [jobRules(delegation(), true), jobRules(delegation(), false), jobStepRules(delegation())]) assert.match(rules, /goes to (a )?background jobs?, always/);
  for (const when of ["big", "next"] as const) {
    assert.doesNotMatch(jobRules(delegation({ when }), true), /, always/);
    assert.match(jobStepRules(delegation({ when })), /almost always empty/);
  }
  assert.match(jobRules(delegation({ open: ["Cene kuhinja"] }), true), /Still in progress here: "Cene kuhinja"/);
  assert.doesNotMatch(jobRules(delegation(), true), /Still in progress|Pokreni/);
});

test("podela se proverava pre upisa", () => {
  const read = readJobs({ jobs: [{ title: ' "cene kuhinja". ', task: TASK, needs_web: true }] }, MAX_JOBS, true);
  assert.ok("jobs" in read);
  assert.deepEqual(read.jobs, [{ title: "Cene kuhinja", task: TASK }]);
  for (const wrong of [null, {}, { jobs: [] }, { jobs: [{ title: "", task: TASK }] }, { jobs: [{ title: "Cene", task: "nađi" }] }]) {
    assert.ok("error" in readJobs(wrong, MAX_JOBS, true), JSON.stringify(wrong));
  }
  assert.ok("error" in readJobs({ jobs: Array(3).fill({ title: "Cene", task: TASK }) }, 2, true));
  // Bez interneta se pokreće samo ono čemu ne treba.
  const offline = readJobs({ jobs: [{ title: "Cene", task: TASK, needs_web: true }, { title: "Molba", task: TASK, needs_web: false }] }, MAX_JOBS, false);
  assert.ok("jobs" in offline);
  assert.deepEqual([offline.jobs.map(({ title }) => title), offline.skipped], [["Molba"], ["Cene"]]);
  assert.match(describeHandedOut(offline.jobs, offline.skipped), /Done[\s\S]*Not started: "Cene"/);
});

test("stanje posla se piše kratko", () => {
  assert.equal(describeJob(job(1, "running"), TODAY), "radi · 4. korak");
  assert.equal(describeJob(job(1, "waiting"), TODAY), "čeka red");
  assert.equal(describeJob(job(1, "done", TODAY), TODAY), "danas u 14:20");
  assert.equal(describeJob(job(1, "done", "2026-12-27"), TODAY), "juče");
  assert.deepEqual([1, 2, 5, 11, 21, 22].map(countJobs), ["1 posao", "2 posla", "5 poslova", "11 poslova", "21 posao", "22 posla"]);
});

test("u listi je prvo ono što traje, pa najnovije završeno", () => {
  const jobs = [job(1, "done", TODAY), job(2, "waiting"), job(3, "stopped", TODAY), job(4, "running"), job(5, "running")];
  const { active, past } = sortJobs(jobs);
  assert.deepEqual([active.map(({ id }) => id), past.map(({ id }) => id)], [["4", "5", "2"], ["3", "1"]]);
  assert.equal(countActive(jobs), "3 posla u toku");
  assert.equal(countActive([job(1, "done")]), "");
});

test("koraci se beleže redom kojim nastaju", () => {
  const { steps, update } = trackSteps();
  const log = newLog();
  assert.ok(!update(log, false));
  log.lookups.push("cene kuhinja Beograd", "https://primer.rs/kuhinje");
  assert.ok(update(log, false));
  assert.ok(update(log, true));
  assert.ok(!update(log, true));
  assert.deepEqual(steps.map(({ kind }) => kind), ["start", "search", "read", "write"]);
});

test("nastavak dobija rezultate, a posle trećeg kruga pita korisnika", () => {
  const results = [
    { title: "Cene", task: TASK, state: "done" as const, result: "Najjeftinija je A [ponuda](https://a.rs/1).", problem: "", sources: [{ url: "https://a.rs/1", title: "A" }, { url: "https://b.rs", title: "B" }] },
    { title: "Mere", task: TASK, state: "failed" as const, result: "", problem: "Servis ne radi.", sources: [] },
  ];
  const next = describeFinished("Sredi mi kuhinju", results, true);
  assert.match(next, /Sredi mi kuhinju[\s\S]*Najjeftinija je A[\s\S]*did not succeed: Servis ne radi/);
  assert.match(next, /hand out the next jobs/);
  assert.match(describeFinished("Sredi mi kuhinju", results, false), /ask whether to continue/);
  // Uz jedan posao korisnik dobija ceo rezultat, a ne prepričan.
  assert.match(describeFinished("Napiši mi molbu", results.slice(0, 1), true), /give it whole/);
  assert.doesNotMatch(next, /give it whole/);
  // Dug tekst se ne prepisuje, nego se otvara iz posla.
  const long = describeFinished("Napiši mi plan", [{ ...results[0], result: "a".repeat(6000) }], true);
  assert.match(long, /opens with a tap/);
  assert.doesNotMatch(long, /give it whole/);
  assert.deepEqual(usedSources("Vidi https://a.rs/1", results).map(({ url }) => url), ["https://a.rs/1"]);
});

test("internet u poslovima prati kanal, a skup izveštaj se ne umnožava", () => {
  const modes = ["off", "search", "advanced", "agent", "crawl", "deep"] as const;
  assert.deepEqual(modes.map((web) => jobWeb(web, true)), ["off", "search", "advanced", "agent", "crawl", "deep"]);
  assert.deepEqual(modes.map((web) => jobWeb(web, false)), ["off", "search", "advanced", "search", "search", "search"]);
  assert.match(jobRules(delegation({}, "off"), true), /globe/);
  assert.doesNotMatch(jobRules(delegation(), true), /globe/);
  for (const rules of [jobRules(delegation({}, "off"), true), jobStepRules(delegation({}, "off"))]) assert.doesNotMatch(rules, /anything from the web/);
});

test("alati za poslove postoje samo kad su ponuđeni", () => {
  const delegate = toFunction("delegate", "Hands out work.", JOB_SHAPE);
  const { description, tools } = toFunctions(["jobs"], [], [], delegate);
  assert.deepEqual(tools.map(({ name }) => name), ["jobs", "delegate"]);
  assert.match(description, /background jobs/);
  assert.doesNotMatch(JSON.stringify(lookupSchema(["tasks"], [])), /"jobs"/);
  const schema = JSON.stringify(lookupSchema([], [], null, JOB_SHAPE));
  assert.match(schema, /"jobs"/);
  assert.doesNotMatch(schema, /"lookups"/);
  assert.ok("lookup" in readLookup("jobs", { text: "cene" }, ["jobs"], []));
});
