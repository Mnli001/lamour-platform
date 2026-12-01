// Shared helpers for the pure contract validators. No three.js, no DOM: runs in Node and the browser.

/** @typedef {[number, number, number]} Vec3 */
/** @typedef {{ code: string, path: string, message: string }} Issue */
/** @typedef {{ ok: boolean, errors: Issue[], warnings: Issue[] }} ValidationResult */

export const isRecord = v => v !== null && typeof v === "object" && !Array.isArray(v);
export const isVec3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
export const isNonEmptyString = v => typeof v === "string" && v.length > 0;

/** Major version of `1`, `"1"`, `"1.2.0"`; NaN when unreadable. */
export function majorOf(version) {
  if (Number.isInteger(version)) return version;
  const m = typeof version === "string" && /^(\d+)(\.\d+){0,2}$/.exec(version);
  return m ? Number(m[1]) : NaN;
}

/** Collects issues; `done()` gives the public `{ok, errors, warnings}` shape. */
export function issues() {
  const errors = [], warnings = [];
  return {
    error: (code, path, message) => errors.push({ code, path, message }),
    warn: (code, path, message) => warnings.push({ code, path, message }),
    done: () => ({ ok: errors.length === 0, errors, warnings })
  };
}

/** Records every declared file so the caller can check existence once. */
export function fileChecker(out, exists) {
  return (path, file) => {
    if (!isNonEmptyString(file)) return out.error("INVALID", path, "file path must be a non-empty string");
    if (/^([a-z]+:|\/\/)/i.test(file) || file.split("/").includes("..")) out.error("INVALID", path, `file must be a relative path inside the asset root: ${file}`);
    else if (exists && !exists(file)) out.error("MISSING_FILE", path, `file not found: ${file}`);
  };
}

/** Flags repeated ids within one id space. */
export function idChecker(out, space) {
  const seen = new Map();
  return (path, id) => {
    if (!isNonEmptyString(id)) return out.error("INVALID", path, `${space} id must be a non-empty string`);
    if (seen.has(id)) out.error("DUPLICATE_ID", path, `duplicate ${space} id "${id}" (first at ${seen.get(id)})`);
    else seen.set(id, path);
  };
}
