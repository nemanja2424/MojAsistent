import assert from "node:assert/strict";
import { test } from "node:test";
import { formatCount, parseCount } from "../src/lib/format.ts";

test("broj znakova", () => {
  assert.equal(formatCount(150), "150");
  assert.equal(formatCount(700000), "700.000");
  assert.equal(parseCount("150"), 150);
  assert.equal(parseCount(" 12.500 "), 12500);
  assert.equal(parseCount("1 000 000"), 1000000);
  // "1.5" ne sme tiho da postane 15.
  for (const wrong of ["", "1.5", "-5", "abc", "10,5", "1e5"]) assert.equal(parseCount(wrong), null);
});
