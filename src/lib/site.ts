import type { Tier } from "./schema";

/** How long a published museum stays open, counted from the moment it is published. */
export const STORAGE_DAYS = 90;

/** Price of one more STORAGE_DAYS period: half the first payment. */
export const RENEW_PRICES_MNT: Record<Tier, number> = { "1d": 2500, "2d": 4900, "3d": 7500 };

/** Instagram handle shown as the support contact (without @). Empty hides the contact lines. */
export const CONTACT_INSTAGRAM = "lamour.mn";

const DAY = 86_400_000;

export function expiresAt(publishedAt: string): Date {
  return new Date(Date.parse(publishedAt) + STORAGE_DAYS * DAY);
}

export function isExpired(publishedAt: string, now: number = Date.now()): boolean {
  return now > expiresAt(publishedAt).getTime();
}

/** A published row closes at its paid-until date if it was renewed, else STORAGE_DAYS after publishing. */
export interface OpenPeriod {
  published_at: string;
  paid_until?: string;
}

export function closesAt(p: OpenPeriod): Date {
  return p.paid_until ? new Date(p.paid_until) : expiresAt(p.published_at);
}

export function isClosed(p: OpenPeriod, now: number = Date.now()): boolean {
  return now > closesAt(p).getTime();
}

/** Days a closed museum waits for a renewal; after that its photos and videos are deleted for good. */
export const DELETE_AFTER_CLOSED_DAYS = 7;

export function deletesAt(p: OpenPeriod): Date {
  return new Date(closesAt(p).getTime() + DELETE_AFTER_CLOSED_DAYS * DAY);
}

/** Past the renewal window: renewal is refused and cleanup removes the files. */
export function isDeleted(p: OpenPeriod, now: number = Date.now()): boolean {
  return now > deletesAt(p).getTime();
}

/** One renewal adds STORAGE_DAYS to whatever is left, or starts today if the museum already closed. */
export function extendedUntil(p: OpenPeriod, now: number = Date.now()): string {
  return new Date(Math.max(now, closesAt(p).getTime()) + STORAGE_DAYS * DAY).toISOString();
}

export function daysLeft(p: OpenPeriod, now: number = Date.now()): number {
  return Math.max(0, Math.ceil((closesAt(p).getTime() - now) / DAY));
}
