// Loads the app's own TypeScript modules (route handlers, src/lib) straight from source, so a test can
// call a route without a production build. Set the environment first: the modules read it when they load.
//   import { appModule } from "./helpers/app-modules.mjs";  const route = await appModule("src/app/api/mp/route.ts");
import { registerHooks } from "node:module";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
if (!registerHooks) throw new Error("these tests need Node.js 22.15 or newer (module.registerHooks)");
const SRC = path.join(ROOT, "src") + path.sep;
const isFile = f => existsSync(f) && statSync(f).isFile();

registerHooks({
  resolve(spec, context, next) {
    if (/^next\/(server|headers|navigation)$/.test(spec)) return next(pathToFileURL(path.join(ROOT, "node_modules", `${spec}.js`)).href, context);
    let base = null;
    if (spec.startsWith("@/")) base = path.join(SRC, spec.slice(2));
    else if (spec.startsWith(".") && context.parentURL?.startsWith("file:") && fileURLToPath(context.parentURL).startsWith(SRC)) base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), spec);
    const file = base && [base, `${base}.ts`, `${base}.tsx`, `${base}.mjs`, path.join(base, "index.ts")].find(isFile);
    return next(file ? pathToFileURL(file).href : spec, context);
  },
  load(url, context, next) {
    if (!url.startsWith("file:") || !fileURLToPath(url).startsWith(SRC) || !/\.tsx?$/.test(url)) return next(url, context);
    // transpiled, not only stripped: some modules use constructor parameter properties
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});

export const appModule = file => import(pathToFileURL(path.join(ROOT, file)).href);

/** Nothing from the developer's own environment reaches a test: no real database, bucket, payment, mail or bot. */
export function cleanEnv(extra = {}) {
  for (const k of Object.keys(process.env)) if (/SUPABASE|WIRE|TELEGRAM|GMAIL|SMTP|EMAIL|RESEND|^R2_|MEDIA_|ADMIN_KEY|LAMOUR_|PAYMENT_|NEXT_PUBLIC_|TRUSTED_IP/.test(k)) delete process.env[k];
  Object.assign(process.env, extra);
}
