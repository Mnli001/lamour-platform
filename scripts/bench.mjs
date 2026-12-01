#!/usr/bin/env node
/*
 * API latency benchmark against a running build (never production):
 *   node scripts/bench.mjs http://localhost:PORT [requests=200] [concurrency=8]
 * Creates synthetic museums (ids "mus_bench_*"), so point it only at a local or staging app.
 * Prints p50/p95/p99 per call in milliseconds and the server-side failures, as JSON.
 */
import { randomUUID } from "node:crypto";

const base = process.argv[2];
const N = Number(process.argv[3] || 200), C = Number(process.argv[4] || 8);
if (!base || /railway\.app|lamour\.mn/.test(base)) { console.error("usage: bench.mjs <local or staging url> — never production"); process.exit(2); }

let ipN = 1;
const ip = () => `10.77.${(ipN >> 8) & 255}.${ipN++ & 255}`;
const draft = (id, slug = "") => ({
  v: 2, id, tier: "2d", slug, him: "A", her: "B", start: "", letter: "bench", creatorRole: "him", giftMode: false,
  look: { skinHim: 0, skinHer: 0, hairHim: 0, hairHer: 0, dress: 0, suit: 0 },
  frames: Array.from({ length: 12 }, () => ({ title: "", date: "", desc: "", mediaType: null, mediaUrl: "" })),
  sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })),
});
const png = Buffer.concat([Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"), Buffer.from([0, 0, 0, 64, 0, 0, 0, 48]), Buffer.alloc(20_000)]);
const json = (path, body, headers = {}) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", origin: base, "x-real-ip": ip(), ...headers }, body: JSON.stringify(body) });

async function measure(name, fn, count = N) {
  const times = [], errors = {};
  let next = 0;
  await Promise.all(Array.from({ length: C }, async () => {
    while (next < count) {
      const i = next++, t = performance.now();
      const r = await fn(i).catch(e => ({ status: "net:" + e.cause?.code }));
      times.push(performance.now() - t);
      if (!(r.status >= 200 && r.status < 400)) errors[r.status] = (errors[r.status] || 0) + 1;
      await r.arrayBuffer?.().catch(() => {});
    }
  }));
  times.sort((a, b) => a - b);
  const q = p => +times[Math.min(times.length - 1, Math.floor(p * times.length))].toFixed(1);
  return { name, n: times.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), errors };
}

const id = `mus_bench_${randomUUID().slice(0, 8)}`, token = randomUUID().replace(/-/g, "").toUpperCase().slice(0, 26);
const r0 = await json("/api/museum", { draft: draft(id), editToken: token });
if (!r0.ok) { console.error("setup failed", r0.status, await r0.text()); process.exit(1); }
const results = [];
results.push(await measure("POST /api/museum (create)", () => json("/api/museum", { draft: draft(`mus_bench_${randomUUID().slice(0, 12)}`), editToken: randomUUID() })));
results.push(await measure("POST /api/museum (edit own)", () => json("/api/museum", { draft: draft(id), editToken: token })));
results.push(await measure("GET /api/museum?id (owner)", () => fetch(`${base}/api/museum?id=${id}`, { headers: { "x-edit-token": token, "x-real-ip": ip() } })));
results.push(await measure("GET /api/museum?slug (missing)", i => fetch(`${base}/api/museum?slug=bench-none-${i}`, { headers: { "x-real-ip": ip() } })));
results.push(await measure("POST /api/upload 20KB (quota 60/museum)", () => fetch(base + "/api/upload", { method: "POST", body: png, headers: { "content-type": "image/png", origin: base, "x-museum-id": id, "x-edit-token": token, "x-real-ip": ip() } }), Math.min(N, 55)));
const mem = await fetch(base + "/api/health").then(r => r.status);
console.log(JSON.stringify({ base: base.replace(/\/\/.*@/, "//"), requests: N, concurrency: C, health: mem, results }, null, 2));
