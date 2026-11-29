import { readFile, writeFile } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");
const contract = (await read("src/lib/museum-contract.mjs")).replace(/^export /gm, "").trimEnd();
const bridge = (await read("scripts/template-host.js")).trimEnd();
const begin = "/* BEGIN LAMOUR HOST */", end = "/* END LAMOUR HOST */";
for (const tier of ["1d", "2d", "3d"]) {
  const path = "public/templates/" + tier + ".html";
  const source = await read(path);
  const a = source.indexOf(begin), b = source.indexOf(end);
  if (a < 0 || b <= a) throw new Error("Missing template bridge markers in " + path);
  const body = [begin, contract, bridge, end].join("\n");
  const synced = source.slice(0, a) + body + source.slice(b + end.length);
  if (synced !== source) await writeFile(new URL(path, root), synced);
}
