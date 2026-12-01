// Studio regressions from QA: field limits, keyboard vs bottom bar, save errors, upload size, tap targets.
// Runs the production build (`npm run build` first) in Playwright Chromium at phone size.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TEXT_LIMITS } from "../src/lib/museum-contract.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// shortcut: playwright is not a project dependency, so a global install is used when present; add it as a devDependency to run this in CI
async function loadPlaywright() {
  try { return await import("playwright"); } catch { /* not local */ }
  try {
    const globalRoot = execSync("npm root -g", { encoding: "utf8" }).trim();
    return createRequire(path.join(globalRoot, "noop.js"))("playwright");
  } catch { return null; }
}

const pw = await loadPlaywright();
const skip = !pw ? "playwright not installed" : !existsSync(path.join(ROOT, ".next/BUILD_ID")) ? "no production build" : false;

const freePort = () => new Promise(r => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
let app, browser;

before(async () => {
  if (skip) return;
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", String(port)], {
    cwd: ROOT, stdio: "ignore",
    env: { ...process.env, NODE_ENV: "production", NEXT_PUBLIC_APP_URL: `http://localhost:${port}`, MEDIA_STORAGE: "local",
      LAMOUR_DATA_DIR: mkdtempSync(path.join(tmpdir(), "lamour-studio-")), MEDIA_SIGNING_SECRET: "studio-tests", ADMIN_KEY: "studio-tests" },
  });
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${base}/robots.txt`)).ok) { app = { base, stop: () => child.kill() }; break; } } catch { /* starting */ }
    await new Promise(r => setTimeout(r, 250));
  }
  if (!app) { child.kill(); throw new Error("app did not start"); }
  browser = await pw.chromium.launch();
});

after(async () => {
  await browser?.close();
  app?.stop();
});

async function studio(step) {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true });
  const uploads = [];
  page.on("request", r => { if (r.url().includes("/api/upload")) uploads.push(r.url()); });
  await page.goto(app.base + "/create?new=1");
  if (step > 1) await page.locator("nav button").nth(step - 1).click();
  return { page, uploads };
}

const toast = page => page.locator("[aria-live=polite] [role=alert]");

test("1. studio text fields carry the contract limits and show a counter near them", { skip }, async () => {
  const { page } = await studio(2);
  const him = page.getByPlaceholder("Бат");
  assert.equal(Number(await him.getAttribute("maxlength")), TEXT_LIMITS.him);
  assert.equal(Number(await page.getByPlaceholder("Сараа").getAttribute("maxlength")), TEXT_LIMITS.her);
  assert.equal(Number(await page.locator("textarea").first().getAttribute("maxlength")), TEXT_LIMITS.letter);
  await him.fill("а".repeat(10));
  assert.equal(await page.getByText(`10 / ${TEXT_LIMITS.him}`).count(), 0, "no counter far from the limit");
  await him.fill("а".repeat(TEXT_LIMITS.him + 5));
  assert.equal((await him.inputValue()).length, TEXT_LIMITS.him);
  await page.getByText(`${TEXT_LIMITS.him} / ${TEXT_LIMITS.him}`).waitFor();

  await page.locator("nav button").nth(2).click();
  assert.equal(Number(await page.getByLabel("1-р жаазны гарчиг", { exact: true }).getAttribute("maxlength")), TEXT_LIMITS.title);
  assert.equal(Number(await page.getByLabel("1-р жаазны тайлбар", { exact: true }).getAttribute("maxlength")), TEXT_LIMITS.desc);
  assert.equal(Number(await page.getByPlaceholder("Нэр").first().getAttribute("maxlength")), TEXT_LIMITS.title);
  await page.close();
});

test("2. the mobile bottom bar hides while a text field is focused (keyboard open)", { skip }, async () => {
  const { page } = await studio(2);
  const next = page.getByRole("button", { name: "Дараах", exact: true });
  await next.waitFor();
  await page.getByPlaceholder("Сараа").focus();
  await page.setViewportSize({ width: 375, height: 420 }); // the keyboard takes half the screen
  await next.waitFor({ state: "detached" });
  await page.waitForTimeout(800);
  const box = await page.getByPlaceholder("Сараа").boundingBox();
  assert.ok(box.y >= 0 && box.y + box.height <= 420, "focused field is on screen above the keyboard");
  await page.getByPlaceholder("Сараа").blur();
  await page.setViewportSize({ width: 375, height: 812 });
  await next.waitFor();
  await page.close();
});

test("3. a failed save on the way to checkout reaches the user", { skip }, async () => {
  const { page } = await studio(2);
  await page.route("**/api/upload", r => r.fulfill({ json: { url: "/media/test.webp", mediaType: "image" } }));
  await page.route("**/api/museum", r => r.request().method() === "POST"
    ? r.fulfill({ status: 409, json: { error: "Энэ холбоос аль хэдийн авагдсан байна." } })
    : r.continue());
  await page.getByPlaceholder("Бат").fill("Бат");
  await page.getByPlaceholder("Сараа").fill("Сараа");
  await page.locator("input[type=date]").first().fill("2024-01-01");
  await page.locator("textarea").first().fill("Хайрт минь, чамдаа зориулсан бяцхан музей.");
  await page.locator("nav button").nth(2).click();
  // 1x1 PNG
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.locator("input[type=file]:not([multiple])").first().setInputFiles({ name: "a.png", mimeType: "image/png", buffer: png });
  await page.locator("nav button").nth(3).click();
  await page.getByRole("button", { name: "Холбоос сонгож нийтлэх" }).click();
  await toast(page).filter({ hasText: "аль хэдийн авагдсан" }).waitFor();
  await page.close();
});

test("4. an oversized video is refused before any upload request", { skip }, async () => {
  const { page, uploads } = await studio(3);
  await page.locator("input[type=file]:not([multiple])").first().setInputFiles({ name: "big.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(36 * 1024 * 1024) });
  await toast(page).filter({ hasText: "хэт том" }).waitFor();
  await page.waitForTimeout(300);
  assert.deepEqual(uploads, []);
  await page.close();
});

/** Height of the area that actually takes a tap at the element's horizontal centre. */
const tapHeight = async loc => { await loc.scrollIntoViewIfNeeded(); return loc.evaluate(el => {
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2;
  let top = r.top, bottom = r.bottom;
  while (el.contains(document.elementFromPoint(x, top - 1))) top--;
  while (el.contains(document.elementFromPoint(x, bottom))) bottom++;
  return bottom - top;
}); };

test("5. step tabs and the review fix buttons are at least 40px tall to tap", { skip }, async () => {
  const { page } = await studio(4);
  for (const tab of await page.locator("nav button").all()) { const h = await tapHeight(tab); assert.ok(h >= 40, "step tab tap height " + h); }
  const fixes = page.getByRole("button", { name: /^(Засах|Нөхөх)$/ });
  assert.ok(await fixes.count() > 0);
  for (const b of await fixes.all()) { const h = await tapHeight(b); assert.ok(h >= 40, "fix button tap height " + h); }
  await page.close();
});
