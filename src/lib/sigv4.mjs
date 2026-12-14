import { createHash, createHmac } from "node:crypto";

export const sha256Hex = (data) => createHash("sha256").update(data).digest("hex");
const hmac = (key, data) => createHmac("sha256", key).update(data).digest();

/**
 * AWS Signature V4 for a single S3-style request (Cloudflare R2 uses region "auto").
 * Returns the headers to send; `host` is signed but left out because fetch sets it itself.
 * shortcut: no query-string canonicalisation, fine for plain object PUT/GET paths.
 */
export function signV4({ method, url, headers = {}, payloadHash, accessKeyId, secretAccessKey, region, service = "s3", date = new Date() }) {
  const u = new URL(url);
  const amzDate = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const day = amzDate.slice(0, 8);

  const all = { host: u.host, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate };
  for (const [k, v] of Object.entries(headers)) all[k.toLowerCase()] = String(v).trim();
  const names = Object.keys(all).sort();

  const canonicalRequest = [
    method,
    u.pathname,
    "",
    names.map((n) => `${n}:${all[n]}\n`).join(""),
    names.join(";"),
    payloadHash,
  ].join("\n");

  const scope = `${day}/${region}/${service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, day), region), service), "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");

  const { host, ...out } = all;
  out.authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}`;
  return out;
}

/**
 * A pre-signed GET or PUT URL (SigV4 query authentication) valid for `expiresSeconds`, for private objects.
 * Only the host header is signed and the payload is unsigned, as S3/R2 expect for presigned requests.
 */
export function presignV4({ method = "GET", url, accessKeyId, secretAccessKey, region, expiresSeconds, service = "s3", date = new Date() }) {
  const u = new URL(url);
  const amzDate = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const day = amzDate.slice(0, 8);
  const scope = `${day}/${region}/${service}/aws4_request`;
  const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  const params = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${accessKeyId}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expiresSeconds),
    "X-Amz-SignedHeaders": "host",
  };
  const query = Object.keys(params).sort().map(k => `${enc(k)}=${enc(params[k])}`).join("&");
  const canonicalRequest = [method, u.pathname, query, `host:${u.host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, day), region), service), "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");
  return `${u.origin}${u.pathname}?${query}&X-Amz-Signature=${signature}`;
}
