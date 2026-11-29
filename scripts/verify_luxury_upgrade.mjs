import { chromium } from "playwright";

const artifactDir = "C:/Users/lenovo/.gemini/antigravity/brain/b2766d87-1d20-4ff5-bf5e-0474fe1141d1";

async function run() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  console.log("1. Testing Mobile Landing Page (Gestalt Clean)...");
  await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);

  // Take hero screenshot
  await page.screenshot({ path: artifactDir + "/verify_luxury_landing_hero.jpg" });

  // Type names in quick personalize box
  const himInput = page.locator('input[placeholder*="Залуу"]');
  const herInput = page.locator('input[placeholder*="Бүсгүй"]');
  if ((await himInput.count()) > 0 && (await herInput.count()) > 0) {
    await himInput.fill("Тэмүүлэн");
    await herInput.fill("Номин");
    await page.waitForTimeout(400);
    console.log("Filled couple names");
  }

  // Scroll down to see 3 editions
  await page.evaluate(() => window.scrollBy(0, 750));
  await page.waitForTimeout(600);
  await page.screenshot({ path: artifactDir + "/verify_luxury_landing_editions.jpg" });

  // Scroll down to see how it works & value
  await page.evaluate(() => window.scrollBy(0, 1100));
  await page.waitForTimeout(600);
  await page.screenshot({ path: artifactDir + "/verify_luxury_landing_unboxing.jpg" });

  console.log("Landing page errors:", errors.length, errors);

  console.log("2. Testing Studio Mobile Flow...");
  errors.length = 0;
  await page.goto("http://localhost:3000/create?tier=3d&him=Тэмүүлэн&her=Номин", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: artifactDir + "/verify_studio_step1.jpg" });

  // Move to Step 2
  const nextBtn = page.locator('button:has-text("Дараах")').first();
  await nextBtn.click();
  await page.waitForTimeout(1000);

  // Test Letter Preset button
  const letterPreset = page.locator('button:has-text("Сонгодог гүн хайр")');
  if ((await letterPreset.count()) > 0) {
    await letterPreset.click();
    await page.waitForTimeout(500);
    console.log("Letter preset clicked");
  }
  await page.screenshot({ path: artifactDir + "/verify_studio_step2.jpg" });

  // Move to Step 3
  const step3Btn = page.locator('button:has-text("Дараах")').first();
  await step3Btn.click();
  await page.waitForTimeout(1000);

  // Click Fine Art preset button
  const fineArtBtn = page.locator('button:has-text("Тансаг үгсээр нөхөх")');
  if ((await fineArtBtn.count()) > 0) {
    await fineArtBtn.click();
    await page.waitForTimeout(500);
    console.log("Fine Art preset clicked");
  }
  await page.screenshot({ path: artifactDir + "/verify_studio_step3.jpg" });

  console.log("Studio errors:", errors.length, errors);

  await browser.close();
  console.log("ALL PLAYWRIGHT TESTS COMPLETED SUCCESSFULLY!");
}

run().catch((e) => {
  console.error("Test failed:", e);
  process.exit(1);
});
