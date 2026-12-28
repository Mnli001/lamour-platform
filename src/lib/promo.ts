import { PRICES_MNT } from "./museum-contract.mjs";

/*
 * The current sale, in one place. Every page reads it through usePromo() (components/Promo.tsx).
 * For a new gift it only decides what the pages show: the server charges by the coupon itself (lib/db/coupons.ts).
 * The step from 1D or 2D to 3D takes no coupon, so there the server reads the sale from here.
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

/** What an owner still pays to turn a paid 1D or 2D gift into a palace: only the difference. */
export function upgradePrice(from: keyof typeof PRICES_MNT, onSale: boolean): number {
  const rest = PRICES_MNT["3d"] - PRICES_MNT[from];
  return onSale ? Math.round((rest * (100 - PROMO.percent)) / 100) : rest;
}

/*
 * 3D with a room for five friends, sold beside the plain 3D for two. It has its own two prices and takes no coupon:
 * the server charges what is written here. `full` is what it really costs from the day the sale ends.
 */
export const FIVE_MNT = { full: 19900, sale: 14900 };

export function fivePrice(onSale: boolean): number {
  return onSale ? FIVE_MNT.sale : FIVE_MNT.full;
}

/** What the owner of a paid gift still pays for the room of five: only the difference. */
export function fiveUpgradePrice(from: keyof typeof PRICES_MNT, onSale: boolean): number {
  return fivePrice(onSale) - shownPrice(from, onSale);
}

export const fmtMnt = (n: number) => `${n.toLocaleString("en-US")}₮`;
