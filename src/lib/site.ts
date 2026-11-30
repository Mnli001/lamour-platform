/** How long a published museum stays open, counted from the moment it is published. */
export const STORAGE_DAYS = 30;

/** Instagram handle shown as the support contact (without @). Empty hides the contact lines. */
export const CONTACT_INSTAGRAM = "";

export function expiresAt(publishedAt: string): Date {
  return new Date(Date.parse(publishedAt) + STORAGE_DAYS * 86_400_000);
}

export function isExpired(publishedAt: string, now: number = Date.now()): boolean {
  return now > expiresAt(publishedAt).getTime();
}
