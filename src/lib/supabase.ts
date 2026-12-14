/*
 * The data layer, one module per area (src/lib/db/*). Both stores live behind the same functions:
 * Supabase/Postgres when configured, the JSON file otherwise. Import from here; nothing else changed.
 */
export * from "./db/core";
export { localStoreFile } from "./db/json-store";
export * from "./db/museums";
export * from "./db/payments";
export * from "./db/media";
export * from "./db/admin";
export * from "./db/coupons";
export * from "./db/visits";
