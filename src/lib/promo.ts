import { PRICES_MNT } from "./museum-contract.mjs";

/*
 * The current sale, in one place. Every page reads it through usePromo() (components/Promo.tsx).
 * It only decides what the pages show: the server charges by the coupon itself (lib/db/coupons.ts).
 * That coupon is made from these lines the first time it is asked for; one already in /admin stays as it is.
 */
export const PROMO = {
  code: "WELCOME27",
  percent: 27,
  /** The first moment without the sale: midnight after 31 December, Ulaanbaatar time. */
  endsAt: Date.parse("2027-01-01T00:00:00+08:00"),
  label: "12-р сарыг дуустал",
};

export function promoActive(now: number = Date.now()): boolean {
  return now < PROMO.endsAt;
}

/** What a tier costs to a visitor. The same rounding as the server's coupon discount. */
export function shownPrice(tier: keyof typeof PRICES_MNT, onSale: boolean): number {
  const full = PRICES_MNT[tier];
  return onSale ? Math.max(1, Math.round((full * (100 - PROMO.percent)) / 100)) : full;
}

export const fmtMnt = (n: number) => `${n.toLocaleString("en-US")}₮`;
