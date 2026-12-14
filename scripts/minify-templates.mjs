/**
 * Minifies inline <style> and <script> blocks in public/templates/{1d,2d,3d}.html
 * during Railway production builds (when RAILWAY_ENVIRONMENT or MINIFY_TEMPLATES=1 is set).
 *
 * Local source files are NEVER modified unless --apply or MINIFY_TEMPLATES=1 is passed.
 * Uses Next.js's bundled Terser with `mangle: { toplevel: false }` so all top-level symbols,
 * inline HTML handlers, and postMessage contracts remain 100% intact.
 */
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { minify } = require("next/dist/compiled/terser");

const dryRun = process.argv.includes("--dry-run");
const forceApply = process.argv.includes("--apply") || process.env.MINIFY_TEMPLATES === "1";
const onRailway = Boolean(process.env.RAILWAY_ENVIRONMENT);

if (!dryRun && !forceApply && !onRailway) {
  process.exit(0);
}

const ROOT = new URL("../", import.meta.url);
const TIERS = ["1d", "2d", "3d"];

function minifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s*\n\s*/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s*([{};,])\s*/g, "$1")
    .replace(/;}/g, "}")
    .trim();
}

async function minifyHtmlTemplate(html, label) {
  // 1. Minify inline <style> blocks
  let out = html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (full, attrs, css) => {
    try {
      return `<style${attrs}>${minifyCss(css)}</style>`;
    } catch {
      return full;
    }
  });

  // 2. Minify inline JS <script> blocks (skip external src= and non-JS types)
  const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  const parts = [];
  let last = 0;
  let idx = 0;
  for (const m of out.matchAll(scriptRe)) {
    const [full, attrs, code] = m;
    parts.push(out.slice(last, m.index));
    last = m.index + full.length;
    const isExternal = /\bsrc\s*=/i.test(attrs);
    const typeMatch = attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i);
    const isModule = typeMatch && typeMatch[1].toLowerCase() === "module";
    const isNonJs = typeMatch && !["text/javascript", "application/javascript", "module"].includes(typeMatch[1].toLowerCase());
    if (isExternal || isNonJs || !code.trim()) {
      parts.push(full);
      continue;
    }
    try {
      const res = await minify(code, {
        module: Boolean(isModule),
        compress: {
          passes: 1,
          drop_console: false,
          keep_fargs: true,
        },
        mangle: {
          toplevel: false,
        },
        format: {
          comments: false,
        },
      });
      if (res && typeof res.code === "string" && res.code.length > 0) {
        if (!isModule) new Function(res.code); // verify syntax before accepting
        parts.push(`<script${attrs}>${res.code}</script>`);
      } else {
        parts.push(full);
      }
    } catch (err) {
      console.warn(`[minify-templates] ${label} script #${idx} skipped:`, err?.message || err);
      parts.push(full);
    }
    idx++;
  }
  parts.push(out.slice(last));
  return parts.join("");
}

let totalBefore = 0;
let totalAfter = 0;

for (const tier of TIERS) {
  const fileUrl = new URL(`public/templates/${tier}.html`, ROOT);
  const src = await readFile(fileUrl, "utf8");
  const min = await minifyHtmlTemplate(src, `${tier}.html`);
  totalBefore += Buffer.byteLength(src, "utf8");
  totalAfter += Buffer.byteLength(min, "utf8");
  const pct = ((1 - min.length / src.length) * 100).toFixed(1);
  console.log(`[minify-templates] ${tier}.html: ${(src.length / 1024).toFixed(1)}KB -> ${(min.length / 1024).toFixed(1)}KB (-${pct}%)${dryRun ? " (dry-run)" : ""}`);
  if (!dryRun) {
    await writeFile(fileUrl, min, "utf8");
  }
}

const totalPct = ((1 - totalAfter / totalBefore) * 100).toFixed(1);
console.log(`[minify-templates] total: ${(totalBefore / 1024).toFixed(1)}KB -> ${(totalAfter / 1024).toFixed(1)}KB (-${totalPct}%)`);
