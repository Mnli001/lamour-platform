/**
 * Real-money smoke test on a staging deploy: PAYMENT_TEST_PRICE_MNT (whole MNT, 100–1000) replaces
 * every charge, so one cheap QPay payment exercises the whole Wire flow. /api/health reports it as
 * critical, because on production it would sell every gift at that price.
 */
export function testPriceMnt(env: NodeJS.ProcessEnv = process.env): number | null {
  const raw = env.PAYMENT_TEST_PRICE_MNT;
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 100 && n <= 1000 ? n : null;
}

/** The amount to charge: the test price when one is set, otherwise the real price. */
export function chargeMnt(price: number, env: NodeJS.ProcessEnv = process.env): number {
  return testPriceMnt(env) ?? price;
}
