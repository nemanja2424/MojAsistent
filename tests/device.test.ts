import assert from "node:assert/strict";
import { test } from "node:test";
import { describeDevice } from "../src/lib/device.ts";

test("uređaj se opisuje iz zaglavlja pregledača", () => {
  assert.equal(describeDevice("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36"), "Android telefon, Chrome");
  assert.equal(describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0"), "Windows računar, Edge");
  assert.equal(describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0"), "Windows računar, Firefox");
  assert.equal(describeDevice("Mozilla/5.0 (Linux; Android 15; SM-S921B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 MojAsistentApp"), "Android telefon, aplikacija");
  assert.equal(describeDevice(null), "Nepoznat uređaj");
});
