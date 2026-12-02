// A stand-in for api.wire.mn, following https://docs.wire.mn: PaymentIntents, hosted checkout sessions,
// Idempotency-Key required on POST and replayed with the recorded response, list endpoint, error envelope.
// `faults` injects outages: { "POST /payment_intents": [{ mode: "500" | "hang" | "500-after-create" }, …] }.
import http from "node:http";
import { randomBytes } from "node:crypto";

export function startMockWire({ key = "sk_live_mock" } = {}) {
  const intents = new Map(), replays = new Map(), faults = {}, calls = [];
  const id = p => p + randomBytes(10).toString("hex");
  const send = (res, status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  const err = (res, status, code) => send(res, status, { error: { type: "invalid_request_error", code, message: code, request_id: id("req_") } });

  const server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const url = new URL(req.url, "http://x"), route = `${req.method} ${url.pathname.replace(/^\/v1/, "").replace(/\/pi_\w+(\/confirm)?$/, "/:id$1")}`;
    calls.push({ route, key: req.headers["idempotency-key"] });
    if (req.headers.authorization !== `Bearer ${key}`) return err(res, 401, "api_key_invalid");
    const fault = faults[route]?.shift();
    if (fault?.mode === "hang") return; // never answers: the client must time out
    if (fault?.mode === "500") return err(res, 500, "api_error");

    if (req.method === "POST") {
      const ik = req.headers["idempotency-key"];
      if (!ik) return err(res, 400, "parameter_missing");
      if (replays.has(ik)) { const r = replays.get(ik); return send(res, r.status, r.body); }
      const body = JSON.parse(raw || "{}");
      let status = 200, out;
      if (route === "POST /payment_intents") {
        if (!Number.isInteger(body.amount) || body.amount <= 0) return err(res, 400, "amount_too_small");
        out = { id: id("pi_"), object: "payment_intent", amount: body.amount, currency: body.currency ?? "MNT", status: "requires_payment_method",
          metadata: body.metadata ?? {}, livemode: true, created: Math.floor(Date.now() / 1000), expires_at: Math.floor(Date.now() / 1000) + 3600 };
        intents.set(out.id, out);
      } else if (route === "POST /payment_intents/:id/confirm") {
        // Wire opens the invoice at the operator and hands back its QR (shape as returned by api.wire.mn)
        const pi = intents.get(url.pathname.split("/").at(-2));
        if (!pi) return err(res, 404, "resource_missing");
        if (pi.status !== "requires_payment_method") return err(res, 400, "payment_intent_unexpected_state");
        const qr = `00020101021215312794049627940496${pi.id}`;
        Object.assign(pi, { status: "requires_action", selected_operator: body.operator ?? "qpay", next_action: { type: "qr", qr: {
          text: qr, image_url: "data:image/png;base64,",
          deeplinks: [
            { name: "Khan bank", description: "Хаан банк", logo: "https://qpay.mn/q/logo/khanbank.png", link: `khanbank://q?qPay_QRcode=${qr}` },
            { name: "Social Pay", description: "Голомт банк", logo: "https://qpay.mn/q/logo/socialpay.png", link: `socialpay-payment://q?qPay_QRcode=${qr}` },
            { name: "Evil", description: "Bad link", logo: "", link: "https://evil.example/q?qPay_QRcode=x" },
          ] } } });
        out = pi;
      } else if (route === "POST /checkout/sessions") {
        const pi = intents.get(body.payment_intent);
        if (!pi) return err(res, 404, "resource_missing");
        if (pi.status !== "requires_payment_method") return err(res, 400, "payment_intent_unexpected_state");
        const cs = id("cs_");
        out = { id: cs, object: "checkout_session", payment_intent: pi.id, status: "open", url: `https://pay.wire.mn/c/${cs}`, success_url: body.success_url };
      } else return err(res, 404, "resource_missing");
      replays.set(ik, { status, body: out });
      if (fault?.mode === "500-after-create") return err(res, 500, "api_error"); // created, but the answer is lost
      return send(res, status, out);
    }
    if (route === "GET /payment_intents/:id") {
      const pi = intents.get(url.pathname.split("/").pop());
      return pi ? send(res, 200, pi) : err(res, 404, "resource_missing");
    }
    if (route === "GET /payment_intents") {
      const all = [...intents.values()].sort((a, b) => b.created - a.created);
      const after = url.searchParams.get("starting_after"), limit = Number(url.searchParams.get("limit") ?? 10);
      const from = after ? all.findIndex(p => p.id === after) + 1 : 0;
      const data = all.slice(from, from + limit);
      return send(res, 200, { object: "list", data, has_more: from + limit < all.length });
    }
    return err(res, 404, "resource_missing");
  });

  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve({
    url: `http://127.0.0.1:${server.address().port}/v1`, key, intents, faults, calls,
    /** what the buyer does at the bank: the intent becomes paid (fields can be overridden to fake bad data) */
    pay(piId, patch = {}) { Object.assign(intents.get(piId), { status: "succeeded", latest_charge: id("ch_"), next_action: null }, patch); },
    cancel(piId) { intents.get(piId).status = "canceled"; },
    close: () => new Promise(r => { server.closeAllConnections?.(); server.close(r); }),
  })));
}
