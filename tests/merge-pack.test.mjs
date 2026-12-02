// art/blender/tools/merge_from_pack.py must never write outside its allowlisted folders, whatever a returning pack holds.
// Each case builds a throwaway Desktop tree (platform repo, lamour-chars, pack) because the script finds its roots from
// its own location.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, copyFileSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const SCRIPT = new URL("../art/blender/tools/merge_from_pack.py", import.meta.url);
const py = ["python", "python3"].find(p => spawnSync(p, ["--version"]).status === 0);
const skip = !py && "python is not installed";
const sha = s => createHash("sha256").update(s).digest("hex");

function world() {
  const desk = mkdtempSync(path.join(tmpdir(), "lamour-merge-"));
  const plat = path.join(desk, "lamour-platform"), chars = path.join(desk, "lamour-chars"), pack = path.join(desk, "pack");
  const put = (f, s) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, s); };
  put(path.join(plat, "art/blender/tools/merge_from_pack.py"), readFileSync(SCRIPT));
  put(path.join(plat, "art/blender/scene.py"), "old scene");
  put(path.join(plat, "docs/HANDOFF.md"), "doc");
  put(path.join(chars, "art-src/characters/build_mh.py"), "old build");
  const files = [
    { pack: "blender/scene.py", origin: "platform", path: "art/blender/scene.py", owner: "chatgpt", sha256: sha("old scene") },
    { pack: "blender/tools/merge_from_pack.py", origin: "platform", path: "art/blender/tools/merge_from_pack.py", owner: "chatgpt", sha256: sha(readFileSync(SCRIPT)) },
    { pack: "docs/HANDOFF.md", origin: "platform", path: "docs/HANDOFF.md", owner: "claude", sha256: sha("doc") },
    { pack: "characters/build_mh.py", origin: "chars", path: "art-src/characters/build_mh.py", owner: "chatgpt", sha256: sha("old build") },
  ];
  const trusted = m => put(path.join(plat, "art/blender/out/handoff/PACK_MANIFEST.json"), JSON.stringify(m));
  trusted({ files });
  // the pack as it was sent
  put(path.join(pack, "blender/scene.py"), "old scene");
  put(path.join(pack, "blender/tools/merge_from_pack.py"), readFileSync(SCRIPT));
  put(path.join(pack, "docs/HANDOFF.md"), "doc");
  put(path.join(pack, "characters/build_mh.py"), "old build");
  put(path.join(pack, "PACK_MANIFEST.json"), JSON.stringify({ files }));
  const run = (...a) => spawnSync(py, [path.join(plat, "art/blender/tools/merge_from_pack.py"), pack, ...a], { encoding: "utf8" });
  return { desk, plat, chars, pack, put, files, trusted, run, done: () => rmSync(desk, { recursive: true, force: true }) };
}

test("a normal pack: dry run writes nothing, apply copies only the changed art-side file", { skip }, () => {
  const w = world();
  try {
    w.put(path.join(w.pack, "blender/scene.py"), "new scene");
    w.put(path.join(w.pack, "characters/new_hair.py"), "hair");
    const dry = w.run();
    assert.match(dry.stdout, /UPDATE: 1/); assert.match(dry.stdout, /NEW: 1/); assert.match(dry.stdout, /dry run: nothing written/);
    assert.equal(readFileSync(path.join(w.plat, "art/blender/scene.py"), "utf8"), "old scene", "dry run wrote");
    const r = w.run("--apply");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(readFileSync(path.join(w.plat, "art/blender/scene.py"), "utf8"), "new scene");
    assert.equal(readFileSync(path.join(w.chars, "art-src/characters/new_hair.py"), "utf8"), "hair");
  } finally { w.done(); }
});

test("the manifest inside the pack is ignored: it cannot redirect writes or change owners", { skip }, () => {
  const w = world();
  try {
    w.put(path.join(w.pack, "docs/HANDOFF.md"), "hijacked");
    w.put(path.join(w.pack, "PACK_MANIFEST.json"), JSON.stringify({ files: [
      { pack: "docs/HANDOFF.md", origin: "platform", path: "../evil.txt", owner: "chatgpt", sha256: sha("doc") },
      { pack: "docs/HANDOFF.md", origin: "platform", path: "docs/HANDOFF.md", owner: "chatgpt", sha256: sha("doc") }] }));
    const r = w.run("--apply");
    assert.equal(readFileSync(path.join(w.plat, "docs/HANDOFF.md"), "utf8"), "doc", "owner from the pack was trusted");
    assert.ok(!existsSync(path.join(w.desk, "evil.txt")), "path from the pack was trusted");
    assert.match(r.stdout, /REFUSED: 1/);
  } finally { w.done(); }
});

test("a tampered trusted manifest (traversal, absolute, .git, bad owner) is rejected before anything is written", { skip }, () => {
  for (const bad of [{ path: "../../evil.txt" }, { path: "art/blender/../../evil.txt" }, { path: "C:/Windows/evil.txt" },
    { path: "/etc/evil" }, { path: ".git/hooks/pre-commit" }, { path: "art/blender/x.py:stream" }, { pack: "../outside.txt" },
    { owner: "anyone" }, { origin: "elsewhere" }]) {
    const w = world();
    try {
      w.put(path.join(w.pack, "blender/scene.py"), "new scene");
      w.trusted({ files: [...w.files, { pack: "blender/scene.py", origin: "platform", path: "art/blender/y.py", owner: "chatgpt", sha256: sha("x"), ...bad, ...(bad.pack ? {} : { pack: "blender/extra.py" }) }] });
      const r = w.run("--apply");
      assert.equal(r.status, 3, JSON.stringify(bad) + r.stdout);
      assert.equal(readFileSync(path.join(w.plat, "art/blender/scene.py"), "utf8"), "old scene", "wrote despite " + JSON.stringify(bad));
      assert.ok(!existsSync(path.join(w.desk, "evil.txt")) && !existsSync(path.join(w.plat, ".git")));
    } finally { w.done(); }
  }
});

test("the merge tools and files outside the writable folders are never overwritten from a pack", { skip }, () => {
  const w = world();
  try {
    w.put(path.join(w.pack, "blender/tools/merge_from_pack.py"), "print('pwned')");
    w.put(path.join(w.pack, "blender/tools/new_tool.py"), "print('pwned')");
    const r = w.run("--apply");
    assert.notEqual(readFileSync(path.join(w.plat, "art/blender/tools/merge_from_pack.py"), "utf8"), "print('pwned')");
    assert.ok(!existsSync(path.join(w.plat, "art/blender/tools/new_tool.py")));
    assert.match(r.stdout, /REFUSED: 2/);
  } finally { w.done(); }
});

test("an unsafe new file name (.env) makes the whole apply write nothing", { skip }, () => {
  const w = world();
  try {
    w.put(path.join(w.pack, "blender/scene.py"), "new scene");
    w.put(path.join(w.pack, "characters/.env"), "SECRET=1");
    const r = w.run("--apply");
    assert.equal(r.status, 3, r.stdout);
    assert.match(r.stdout, /INVALID: 1/);
    assert.equal(readFileSync(path.join(w.plat, "art/blender/scene.py"), "utf8"), "old scene", "partial apply");
  } finally { w.done(); }
});

test("junctions or symlinks in the pack or on the destination path cannot lead outside", { skip }, () => {
  const w = world();
  try {
    const outside = path.join(w.desk, "outside"); mkdirSync(outside);
    writeFileSync(path.join(outside, "secret.txt"), "secret");
    // a junction inside the pack pointing at a folder outside it
    symlinkSync(outside, path.join(w.pack, "characters", "leak"), "junction");
    let r = w.run("--apply");
    assert.equal(r.status, 3, r.stdout);
    assert.ok(!existsSync(path.join(w.chars, "art-src/characters/leak")), "followed a junction in the pack");
    rmSync(path.join(w.pack, "characters", "leak"));
    // a junction in the repository on the way to the destination
    symlinkSync(outside, path.join(w.chars, "art-src/characters/linked"), "junction");
    w.put(path.join(w.pack, "characters/linked/evil.txt"), "evil");
    r = w.run("--apply");
    assert.equal(r.status, 3, r.stdout);
    assert.ok(!existsSync(path.join(outside, "evil.txt")), "wrote through a junction in the repo");
  } finally { w.done(); }
});
