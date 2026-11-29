import { chromium } from "playwright";

const LIVE_URL = "https://lamour-platform-production.up.railway.app";
const artifactDir = "C:/Users/lenovo/.gemini/antigravity/brain/b2766d87-1d20-4ff5-bf5e-0474fe1141d1";

async function verifyLive() {
  console.log("Checking live production:", LIVE_URL);
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1",
  });

  const page = await context.newPage();
  const errors = [];
  const network404s = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("response", (resp) => {
    if (resp.status() >= 400) {
      network404s.push(`${resp.status()} ${resp.url()}`);
    }
  });

  console.log("1. Loading Live Landing page...");
  await page.goto(LIVE_URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${artifactDir}/live_production_hero.jpg` });

  console.log("Testing Occasion Selector on live...");
  const occasionBtn = page.locator('button:has-text("Төрсөн өдөр")');
  if ((await occasionBtn.count()) > 0) {
    await occasionBtn.click();
    await page.waitForTimeout(600);
  }

  // Type names in quick personalize box
  console.log("Testing Quick Personalize box...");
  const himInput = page.locator('input[placeholder*="Залуу"]');
  const herInput = page.locator('input[placeholder*="Бүсгүй"]');
  if ((await himInput.count()) > 0 && (await herInput.count()) > 0) {
    await himInput.fill("Тэмүүлэн");
    await herInput.fill("Номин");
    await page.waitForTimeout(400);
  }

  await page.screenshot({ path: `${artifactDir}/live_production_personalized.jpg` });

  console.log("Landing page console errors:", errors.length, errors);
  console.log("Landing page HTTP >=400 errors:", network404s.length, network404s);

  // Click CTA to go to Studio
  console.log("2. Navigating to Studio...");
  errors.length = 0;
  network404s.length = 0;
  const startBtn = page.locator('a:has-text("Музейгээ үнэгүй урлах")').first();
  if ((await startBtn.count()) > 0) {
    await startBtn.click();
  } else {
    await page.goto(`${LIVE_URL}/create?tier=3d&him=Тэмүүлэн&her=Номин`, { waitUntil: "networkidle" });
  }

  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${artifactDir}/live_production_studio_step1.jpg` });

  console.log("Studio console errors:", errors.length, errors);
  console.log("Studio HTTP >=400 errors:", network404s.length, network404s);

  await browser.close();
  console.log("LIVE PRODUCTION VERIFICATION COMPLETED!");
}

verifyLive().catch((e) => {
  console.error("Live verification failed:", e);
  process.exit(1);
});
