// A stand-in for the Supabase REST API over in-memory tables: select, order, limit, exact counts, the
// filters eq / gt / in / not.is.null, update and delete. Like the hosted API it returns at most `maxRows`
// rows and says nothing about the rest, and without an order it returns them in no useful order.
import http from "node:http";

const TESTS = {
  eq: (v, x) => String(v) === x,
  gt: (v, x) => String(v) > x,
  in: (v, x) => x.slice(1, -1).split(",").map(s => s.replace(/^"|"$/g, "")).includes(String(v)),
  "not.is": v => v !== null && v !== undefined,
};

export async function startMockPostgrest(tables, { maxRows = 1000 } = {}) {
  const requests = [];
  const self = { maxRows, tables, requests, /** (table, row) => true for a row the database fails to return */ hide: () => false };
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://x"), table = u.pathname.split("/").pop();
    let body = "";
    for await (const c of req) body += c;
    requests.push({ method: req.method, table, url: req.url, ordered: u.searchParams.has("order") });
    const send = (status, data, headers = {}) => { res.writeHead(status, { "content-type": "application/json", ...headers }); res.end(req.method === "HEAD" ? undefined : JSON.stringify(data)); };
    if (u.pathname.includes("/rpc/")) return send(200, false); // rate_hit: never over the limit
    if (!tables[table]) return send(404, { message: `no table ${table}`, code: "PGRST205" });
    const filters = [...u.searchParams].filter(([k]) => !["select", "order", "limit", "offset"].includes(k)).map(([col, v]) => {
      const op = Object.keys(TESTS).find(o => v.startsWith(`${o}.`));
      if (!op) throw new Error(`mock-postgrest: unsupported filter ${col}=${v}`);
      return row => TESTS[op](row[col], v.slice(op.length + 1));
    });
    const match = tables[table].filter(r => filters.every(f => f(r)));
    if (req.method === "PATCH") { for (const r of match) Object.assign(r, JSON.parse(body)); return send(200, []); }
    if (req.method === "DELETE") { tables[table] = tables[table].filter(r => !match.includes(r)); return send(200, []); }
    let rows = match.filter(r => !self.hide(table, r));
    const key = u.searchParams.get("order")?.split(".")[0];
    rows = key ? rows.sort((a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0)) : rows.reverse();
    rows = rows.slice(0, Math.min(self.maxRows, Number(u.searchParams.get("limit")) || Infinity));
    const counted = /count=exact/.test(req.headers.prefer || "");
    send(200, rows, { "content-range": `${rows.length ? `0-${rows.length - 1}` : "*"}/${counted ? match.length : "*"}` });
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  self.url = `http://127.0.0.1:${server.address().port}`;
  return Object.assign(self, { close: () => new Promise(r => { server.close(r); server.closeAllConnections(); }) });
}
