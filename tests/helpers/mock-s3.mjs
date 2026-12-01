// A stand-in for the R2 bucket: PUT/HEAD/GET/DELETE of /<bucket>/<key>, with Range, in memory.
// It insists on what R2 insists on: a SigV4 Authorization header (or a pre-signed query) and a
// Content-Length on uploads. Records every request so tests can check what the app sent.
import http from "node:http";

export async function startMockS3(bucket = "lamour-test", { corsOrigin = null, port = 0 } = {}) {
  const objects = new Map(); // key -> { body, type, sha256 }
  const requests = [];
  const self = { failPuts: false };
  const server = http.createServer((req, res) => {
    // like an R2 bucket CORS rule allowing GET/HEAD from one origin
    if (corsOrigin && req.headers.origin === corsOrigin) {
      res.setHeader("access-control-allow-origin", corsOrigin);
      res.setHeader("access-control-expose-headers", "content-length, content-range, accept-ranges");
      if (req.method === "OPTIONS") { res.writeHead(204, { "access-control-allow-methods": "GET, HEAD", "access-control-allow-headers": "range" }).end(); return; }
    }
    const u = new URL(req.url, "http://x");
    const presigned = u.searchParams.has("X-Amz-Signature");
    requests.push({ method: req.method, path: u.pathname, presigned, expires: Number(u.searchParams.get("X-Amz-Expires")) || null,
      contentLength: req.headers["content-length"], chunked: req.headers["transfer-encoding"] === "chunked" });
    if (!presigned && !/^AWS4-HMAC-SHA256 Credential=/.test(req.headers.authorization || "")) { res.writeHead(403).end(); return; }
    if (!u.pathname.startsWith(`/${bucket}/`)) { res.writeHead(404).end(); return; }
    const key = decodeURIComponent(u.pathname.slice(bucket.length + 2));
    // a storage outage, switched on by a test: uploads fail as R2 would when it is down
    if (req.method === "PUT" && self.failPuts) { req.resume(); res.writeHead(503).end(); return; }
    if (req.method === "PUT") {
      if (!req.headers["content-length"]) { res.writeHead(411).end(); return; }
      const parts = [];
      req.on("data", c => parts.push(c));
      req.on("end", () => {
        objects.set(key, { body: Buffer.concat(parts), type: req.headers["content-type"], sha256: req.headers["x-amz-meta-sha256"] });
        res.writeHead(200).end();
      });
      return;
    }
    const obj = objects.get(key);
    if (req.method === "DELETE") { objects.delete(key); res.writeHead(204).end(); return; }
    if (!obj) { res.writeHead(404).end(); return; }
    const head = { "content-type": obj.type || "application/octet-stream", "accept-ranges": "bytes", ...(obj.sha256 ? { "x-amz-meta-sha256": obj.sha256 } : {}) };
    if (req.method === "HEAD") { res.writeHead(200, { ...head, "content-length": obj.body.length }).end(); return; }
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
    if (m) {
      const start = Number(m[1]), end = m[2] ? Math.min(Number(m[2]), obj.body.length - 1) : obj.body.length - 1;
      res.writeHead(206, { ...head, "content-range": `bytes ${start}-${end}/${obj.body.length}`, "content-length": end - start + 1 }).end(obj.body.subarray(start, end + 1));
      return;
    }
    res.writeHead(200, { ...head, "content-length": obj.body.length }).end(obj.body);
  });
  await new Promise(r => server.listen(port, "127.0.0.1", r));
  self.url = `http://127.0.0.1:${server.address().port}`;
  return Object.assign(self, { bucket, objects, requests, close: () => new Promise(r => server.close(r)) });
}
