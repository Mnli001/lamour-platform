/*
 * The names of what is counted on a visitor's way to a gift. Both sides use them: the page sends one, the server takes nothing else.
 * No names, letters, photos, links or addresses: only which step, which version, phone or computer, and where they came from.
 */

/** The way to a paid gift, in order. Whoever reached one of them has passed those before it, however they came. */
export const WAY = ["home", "make", "names", "photo", "made", "demo", "buy", "checkout", "qr", "paid"] as const;
export type WayStep = (typeof WAY)[number];

export const PAGES = ["home", "try", "create", "demo", "gift", "friends", "renew", "terms", "other"] as const;
export type PageName = (typeof PAGES)[number];

/** The parts of the home page, from its top to its end. */
export const HOME_PARTS = ["receiving", "exhibits", "gift", "unfading", "faq", "closing"] as const;
export type HomePart = (typeof HOME_PARTS)[number];

/** Where the page had to stop somebody, or could not do what they asked: the likeliest places to be confused or to give up. */
export const HITCHES = [
  "one_name", "no_giver", "file_empty", "file_big", "video_long", "heic", "photos_full", "upload_cut", "upload_failed", "save_failed", "demo_slow", "demo_closed",
  "unfinished", "check_name", "check_date", "check_future", "check_letter", "slug_taken", "slug_bad", "sale_refused", "coupon_bad", "invoice_failed", "pay_slow", "pay_expired",
] as const;
export type Hitch = (typeof HITCHES)[number];

/** Beside the way itself. `owner`: somebody who has bought already and came back; `left`: seconds the page was looked at. */
export const ASIDES = ["page", "saw", "example", "faq", "bank", "edit", "hitch", "owner", "left"] as const;
export type Aside = (typeof ASIDES)[number];
export type Step = Exclude<WayStep, "home" | "make"> | Aside;

export function pageName(pathname: string): PageName {
  if (pathname === "/") return "home";
  const first = pathname.split("/")[1];
  if (first === "try" || first === "create" || first === "demo" || first === "renew" || first === "terms") return first;
  if (first === "s") return "gift";
  if (first === "naiz") return "friends";
  return "other";
}
