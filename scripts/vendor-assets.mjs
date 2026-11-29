import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const assets = [
  { pkg: "three@0.128.0", file: "/build/three.min.js", output: "three.r128.min.js",
    original: "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js", tiers: ["3d"] },
  { pkg: "peerjs@1.5.4", file: "/dist/peerjs.min.js", output: "peerjs.1.5.4.min.js",
    original: "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js", tiers: ["2d", "3d"] }
];
async function fetchBytes(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(response.status + " " + url);
  return Buffer.from(await response.arrayBuffer());
}
await mkdir(new URL("public/assets/", root), { recursive: true });
for (const asset of assets) {
  const relative = "../assets/" + asset.output;
  const local = new URL("public/assets/" + asset.output, root);
  const licence = new URL("public/assets/" + asset.pkg + "-LICENSE.txt", root);
  try {
    await Promise.all([readFile(local), readFile(licence)]);
  } catch {
    try {
      const info = await fetchBytes("https://data.jsdelivr.com/v1/package/npm/" + asset.pkg + "/flat");
      const files = JSON.parse(info).files;
      const licenceName = files.find(item => /^\/licen[cs]e(?:\.(?:md|txt))?$/i.test(item.name))?.name;
      if (!licenceName) throw new Error("Missing license for " + asset.pkg);
      for (const [name, destination] of [[asset.file, local], [licenceName, licence]]) {
        const bytes = await fetchBytes("https://cdn.jsdelivr.net/npm/" + asset.pkg + name);
        const hash = createHash("sha256").update(bytes).digest("base64");
        if (hash !== files.find(item => item.name === name)?.hash) throw new Error("Asset checksum mismatch: " + name);
        await writeFile(destination, bytes);
      }
    } catch (error) {
      if (!process.argv.includes("--allow-cdn")) throw error;
      console.warn("CDN холбоос ашиглана:", asset.pkg, error.message);
      continue;
    }
  }
  for (const tier of asset.tiers) {
    const template = new URL("public/templates/" + tier + ".html", root);
    const html = await readFile(template, "utf8");
    const updated = html.replace('src="' + asset.original + '"', 'src="' + relative + '"')
      .replace("const THREE_URL = '" + asset.original + "'", "const THREE_URL = '" + relative + "'");
    if (updated !== html) await writeFile(template, updated);
  }
}
