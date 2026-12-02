// The real staging R2 bucket, from R2_* in .env.staging.local. Refuses a bucket whose name does not say
// staging or test, so a production bucket is never written to. Objects the tests create are removed again.
import { signV4 } from "../../src/lib/sigv4.mjs";

export function realR2() {
  const E = process.env;
  if (!E.R2_ACCOUNT_ID || !E.R2_ACCESS_KEY_ID || !E.R2_SECRET_ACCESS_KEY || !E.R2_BUCKET_NAME) return { skip: "staging R2 credentials not set" };
  if (!/staging|test/i.test(E.R2_BUCKET_NAME)) return { skip: "R2_BUCKET_NAME does not look like a staging bucket; refusing to write to it" };
  const endpoint = `https://${E.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const cfg = { endpoint, bucket: E.R2_BUCKET_NAME, accessKeyId: E.R2_ACCESS_KEY_ID, secretAccessKey: E.R2_SECRET_ACCESS_KEY, region: "auto" };
  const url = name => `${endpoint}/${cfg.bucket}/uploads/${name}`;
  const call = (method, name) => fetch(url(name), { method, headers: signV4({ method, url: url(name), payloadHash: "UNSIGNED-PAYLOAD", ...cfg }) });
  const made = new Set();
  return {
    real: true,
    cfg,
    env: { R2_ACCOUNT_ID: E.R2_ACCOUNT_ID, R2_ACCESS_KEY_ID: E.R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY: E.R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME: E.R2_BUCKET_NAME, R2_ENDPOINT: "", MEDIA_STORAGE: "" },
    track: name => made.add(name),
    async get(name) {
      const r = await call("GET", name);
      if (r.status === 404) return undefined;
      if (!r.ok) throw new Error(`R2 GET ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    },
    async head(name) {
      const r = await call("HEAD", name);
      return r.ok ? { bytes: Number(r.headers.get("content-length")), sha256: r.headers.get("x-amz-meta-sha256"), type: r.headers.get("content-type") } : null;
    },
    async close() {
      for (const n of made) await call("DELETE", n).catch(() => {});
    },
  };
}
