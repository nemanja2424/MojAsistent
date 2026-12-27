import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPushTarget, earliestToSend, toPushMessage, type DueReminder } from "../src/lib/notification.ts";

const NOW = "2026-12-27T09:00";
const REMINDER: DueReminder = { id: "5", title: "Pozovi banku", note: "", remindAt: NOW, itemId: null, kind: null, dueDate: null, dueTime: null };
const TASK: DueReminder = { ...REMINDER, title: "Zubar", itemId: "12", kind: "task", dueDate: "2026-12-28", dueTime: "15:00" };

test("samostalan podsetnik nosi svoj tekst i otvara sebe", () => {
  assert.deepEqual(toPushMessage({ ...REMINDER, note: "Pitaj za karticu" }, NOW), {
    title: "Pozovi banku", body: "Pitaj za karticu", url: "/podsetnici?podsetnik=5", tag: "5-2026-12-27T09:00",
  });
});

test("podsetnik uz obavezu kaže kad je ona i nju otvara", () => {
  const message = toPushMessage(TASK, NOW);
  assert.equal(message.body, "Obaveza: sutra u 15:00");
  assert.equal(message.url, "/podsetnici?obaveza=12");
  assert.equal(toPushMessage({ ...TASK, kind: "decision", dueDate: "2026-12-27", dueTime: null }, NOW).body, "Odluka: danas");
  assert.equal(toPushMessage({ ...TASK, dueDate: null, dueTime: null }, NOW).body, "Obaveza bez datuma");
});

test("kašnjenje se pominje tek posle pet minuta, a šalje se najviše sat vremena", () => {
  assert.equal(toPushMessage({ ...REMINDER, remindAt: "2026-12-27T08:55" }, NOW).body, "");
  assert.equal(toPushMessage({ ...REMINDER, remindAt: "2026-12-27T08:20" }, NOW).body, "Kasni, bilo je za 08:20.");
  assert.equal(earliestToSend(NOW), "2026-12-27T08:00");
  assert.equal(earliestToSend("2027-01-01T00:30"), "2026-12-31T23:30");
});

test("predugačak tekst se skraćuje", () => {
  const { body } = toPushMessage({ ...REMINDER, note: "č".repeat(5000) }, NOW);
  assert.equal(body.length, 300);
  assert.ok(body.endsWith("…"));
});

test("prihvata samo prijave poznatih servisa", () => {
  const keys = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
  for (const host of ["fcm.googleapis.com", "web.push.apple.com", "updates.push.services.mozilla.com", "wns2-am3p.notify.windows.com"]) {
    assert.ok(checkPushTarget({ endpoint: `https://${host}/abc`, keys }), host);
  }
  for (const endpoint of ["http://fcm.googleapis.com/a", "https://localhost/a", "https://127.0.0.1/a", "https://evilgoogleapis.com/a", "https://fcm.googleapis.com:8443/a", "https://a@fcm.googleapis.com/a", "nije adresa", 5]) {
    assert.equal(checkPushTarget({ endpoint, keys }), null, String(endpoint));
  }
  assert.equal(checkPushTarget({ endpoint: "https://fcm.googleapis.com/a", keys: { ...keys, auth: "kratko" } }), null);
  assert.equal(checkPushTarget(null), null);
  const token = `abc:${"A1_-".repeat(35)}`;
  assert.deepEqual(checkPushTarget({ token }), { endpoint: token, p256dh: null, auth: null });
  for (const wrong of ["kratko", `${token}/../x`, 5, null]) assert.equal(checkPushTarget({ token: wrong }), null);
});
