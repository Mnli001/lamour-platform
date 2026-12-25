// Trial museums each have an address of their own; the owner sees them as one page.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { appModule, cleanEnv } from "./helpers/app-modules.mjs";

const dir = mkdtempSync(path.join(tmpdir(), "lamour-pages-"));
cleanEnv({ LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "json" });
const { recordVisit, getVisitStats } = await appModule("src/lib/db/visits.ts");
test.after(() => rmSync(dir, { recursive: true, force: true }));

test("trial museums are counted together, gifts apart", async () => {
  for (const [p, visitorId] of [["/demo/mus_1", "a"], ["/demo/mus_1", "a"], ["/demo/mus_2", "b"], ["/s/bat-saraa", "a"], ["/s/bold-tuya", "b"]]) await recordVisit({ path: p, visitorId });
  const pages = (await getVisitStats()).topPages;
  assert.deepEqual(pages[0], { path: "/demo", views: 3, visitors: 2 });
  assert.deepEqual(pages.map(p => p.path).sort(), ["/demo", "/s/bat-saraa", "/s/bold-tuya"]);
});
