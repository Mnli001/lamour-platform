import test from "node:test";
import assert from "node:assert/strict";
import { chargeMnt, testPriceMnt } from "../src/lib/test-price.ts";
import { productionConfigProblems } from "../src/lib/config-check.ts";

test("test price replaces the charge only when it is a whole 100–1000 MNT", () => {
  assert.equal(chargeMnt(14900, {}), 14900);
  assert.equal(chargeMnt(14900, { PAYMENT_TEST_PRICE_MNT: "100" }), 100);
  assert.equal(chargeMnt(4900, { PAYMENT_TEST_PRICE_MNT: "500" }), 500);
  for (const bad of ["0", "99", "1001", "150.5", "abc", "-100", " "]) {
    assert.equal(testPriceMnt({ PAYMENT_TEST_PRICE_MNT: bad }), null, bad);
    assert.equal(chargeMnt(9900, { PAYMENT_TEST_PRICE_MNT: bad }), 9900, bad);
  }
});

test("a deployed build with a test price reports it as critical", () => {
  const p = productionConfigProblems({ NODE_ENV: "production", PAYMENT_TEST_PRICE_MNT: "100" });
  assert.ok(p.some(x => x.key === "PAYMENT_TEST_PRICE_MNT" && x.level === "critical"));
  assert.ok(!productionConfigProblems({ NODE_ENV: "production" }).some(x => x.key === "PAYMENT_TEST_PRICE_MNT"));
});
