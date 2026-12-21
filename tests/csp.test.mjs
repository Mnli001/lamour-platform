// CSP scope: WebAssembly (GLB decoders) is allowed only in the 3D template, never JS eval in production.
import test from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "production";
const { cspFor } = await import("../src/lib/csp.ts");
const scriptSrc = (csp) => csp.split("; ").find((d) => d.startsWith("script-src"));

test("wasm-unsafe-eval only on the 3D template; no unsafe-eval anywhere in production", () => {
  assert.match(scriptSrc(cspFor("/templates/3d.html")), /'wasm-unsafe-eval'/);
  for (const p of ["/templates/1d.html", "/templates/2d.html", "/", "/create", "/s/abc", "/admin", "/templates3d"]) {
    assert.doesNotMatch(scriptSrc(cspFor(p)), /wasm-unsafe-eval/, p);
  }
  for (const p of ["/templates/3d.html", "/templates/2d.html", "/"]) {
    assert.doesNotMatch(cspFor(p), /'unsafe-eval'/, p);
    assert.match(cspFor(p), /object-src 'none'/);
    assert.match(cspFor(p), /frame-ancestors 'self'/);
  }
});

test("only the 3D player may load YouTube's API and versioned widget scripts", () => {
  const sources = scriptSrc(cspFor("/templates/3d.html")).split(" ");
  assert.deepEqual(sources.filter(s => s.includes("youtube")), [
    "https://www.youtube.com/iframe_api", "https://www.youtube.com/s/player/"
  ]);
  for (const path of ["/templates/1d.html", "/templates/2d.html", "/create", "/s/abc", "/admin"]) {
    assert.doesNotMatch(scriptSrc(cspFor(path)), /youtube/);
  }
});
