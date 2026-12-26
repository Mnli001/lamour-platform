import { readFile, writeFile } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");
const paste = async path => (await read(path)).replace(/^import .*\n/gm, "").replace(/^export /gm, "").trimEnd(); // one scope: nothing to import or export
const contract = await paste("src/lib/museum-contract.mjs");
const stars = await paste("src/lib/star-names.mjs");
const feel = await paste("src/lib/feel.mjs");
const bridge = (await read("scripts/template-host.js")).trimEnd();
const dance = await paste("src/lib/fun-dance.mjs"); // only where people dance: a page that wants it has the two marks
const danceMarks = ["/* BEGIN LAMOUR DANCE */", "/* END LAMOUR DANCE */"];
const begin = "/* BEGIN LAMOUR HOST */", end = "/* END LAMOUR HOST */";
// `node scripts/sync-templates.mjs 1d` touches only that template; without arguments all three are written
const all = ["1d", "2d", "3d"], asked = process.argv.slice(2), wrong = asked.find(tier => !all.includes(tier));
if (wrong) throw new Error("Unknown template: " + wrong + ". Use " + all.join(", ") + ".");
for (const tier of asked.length ? asked : all) {
  const path = "public/templates/" + tier + ".html";
  const source = await read(path);
  const a = source.indexOf(begin), b = source.indexOf(end);
  if (a < 0 || b <= a) throw new Error("Missing template bridge markers in " + path);
  const body = [begin, contract, stars, feel, bridge, end].join("\n");
  let synced = source.slice(0, a) + body + source.slice(b + end.length);
  const from = synced.indexOf(danceMarks[0]), to = synced.indexOf(danceMarks[1]);
  if (from >= 0 && to > from) synced = synced.slice(0, from) + [danceMarks[0], dance, danceMarks[1]].join("\n") + synced.slice(to + danceMarks[1].length);
  if (synced !== source) await writeFile(new URL(path, root), synced);
}
