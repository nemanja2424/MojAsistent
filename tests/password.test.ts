import assert from "node:assert/strict";
import { test } from "node:test";
import { hashPassword, verifyPassword } from "../src/lib/password.ts";

test("prihvata samo tačnu lozinku", async () => {
  const stored = await hashPassword("čvrsta lozinka");
  assert.equal(await verifyPassword("čvrsta lozinka", stored), true);
  assert.equal(await verifyPassword("cvrsta lozinka", stored), false);
  assert.equal(await verifyPassword("čvrsta lozinka", "neispravno"), false);
  assert.ok(!stored.includes("lozinka"));
  assert.notEqual(stored, await hashPassword("čvrsta lozinka"));
});
