// Gift-link collisions: two couples with the same names save at the same moment.
// The real src/lib/db/museums.ts runs twice: on the JSON store, and on Supabase's RPC path backed by embedded
// Postgres (schema + migrations through 007) through a tiny client stub. Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");

// Source files import without extensions (bundler style), and "?pg" gives the Postgres run its own module copies.
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "@supabase/supabase-js") return { url: "lamour-stub:supabase", shortCircuit: true };
    const tag = ctx.parentURL?.match(/\?pg$/) ? "?pg" : "";
    if (/^\.\.?\//.test(spec) && ctx.parentURL?.includes("/src/lib/") && !/\.\w+$/.test(spec)) {
      const r = next(spec + ".ts", ctx);
      return { ...r, url: r.url + tag };
    }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (url === "lamour-stub:supabase") return { format: "module", source: "export const createClient = () => globalThis.__sb;", shortCircuit: true };
    return next(url, ctx);
  },
});

const dir = mkdtempSync(path.join(tmpdir(), "lamour-slug-"));
process.env.LAMOUR_DATA_DIR = dir;
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
const modUrl = new URL("../src/lib/db/museums.ts", import.meta.url).href;
const jsonDb = await import(modUrl);
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://stub.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "stub";
const pgDb = await import(modUrl + "?pg");
test.after(() => rmSync(dir, { recursive: true, force: true }));

/** Just enough of the Supabase client for museums.ts, on PGlite. */
async function pgClient() {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role;");
  for (const f of ["schema.sql", "migrations/003_payment_attempts.sql", "migrations/004_confirm_attach_race.sql", "migrations/005_media.sql",
    "migrations/006_security.sql", "migrations/007_atomic_save.sql"]) {
    await db.exec(readFileSync(path.join(ROOT, "supabase", f), "utf8"));
  }
  const run = (q, args) => db.query(q, args).then(r => ({ data: r.rows, error: null }), e => ({ data: null, error: { message: e.message, code: e.code } }));
  return {
    db,
    rpc(name, p) {
      assert.equal(name, "save_museum");
      return run("select * from public.save_museum($1, $2::jsonb, $3, $4, $5, $6, $7)", [p.p_id, JSON.stringify(p.p_draft), p.p_token_hash, p.p_phone, p.p_email, p.p_hold_days, p.p_live]);
    },
    from(table) {
      return { select: cols => ({ eq(col, val) {
        const q = run(`select ${cols} from public.${table} where ${col} = $1`, [val]);
        return { then: (a, b) => q.then(a, b), maybeSingle: () => q.then(r => ({ ...r, data: r.data?.[0] ?? null })) };
      } }) };
    },
  };
}

function draft(id, extra = {}) {
  return {
    v: 2, id, tier: "2d", slug: "bat-saraa", him: "Бат", her: "Сараа", start: "", letter: "", creatorRole: "him", giftMode: false,
    look: { skinHim: 0, skinHer: 0, hairHim: 0, hairHer: 0, dress: 0, suit: 0 },
    frames: Array.from({ length: 12 }, () => ({ title: "", date: "", desc: "", mediaType: null, mediaUrl: "" })),
    sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })),
    ...extra,
  };
}

for (const [name, m, setup] of [["json", jsonDb, async () => {}], ["postgres", pgDb, async () => { globalThis.__sb = await pgClient(); }]]) {
  test(`${name}: two couples named Бат & Сараа save at once; both drafts save, one gets a free suggestion`, async () => {
    await setup();
    const [a, b] = await Promise.all([
      m.saveMuseumDraft({ draft: draft("mus_slug_a", { letter: "from A" }), editToken: "token-aaaaaa" }),
      m.saveMuseumDraft({ draft: draft("mus_slug_b", { letter: "from B" }), editToken: "token-bbbbbb" }),
    ]);
    const [winner, loser] = a.slugTaken ? [b, a] : [a, b];
    assert.equal(winner.slug, "bat-saraa");
    assert.equal(winner.slugTaken, undefined);
    assert.equal(loser.slug, "", "the loser's draft is saved without a link");
    assert.equal(loser.slugTaken.suggestion, "bat-saraa-2");
    assert.equal(await m.checkSlugAvailable(loser.slugTaken.suggestion, loser.id), true, "the suggestion is free");

    // both drafts are stored, each with its own content and owner
    for (const [id, tok, letter] of [["mus_slug_a", "token-aaaaaa", "from A"], ["mus_slug_b", "token-bbbbbb", "from B"]]) {
      const rec = await m.getMuseumRecord(id);
      assert.equal(rec.draft.letter, letter);
      assert.equal(m.tokenMatches(rec.tokenHash, tok), true);
    }

    // neither can read or overwrite the other's draft
    assert.equal(await m.verifyEditToken("mus_slug_a", "token-bbbbbb"), false);
    assert.equal(await m.verifyEditToken("mus_slug_b", "token-aaaaaa"), false);
    await assert.rejects(m.saveMuseumDraft({ draft: draft("mus_slug_b", { letter: "hijack" }), editToken: "token-aaaaaa" }), m.NotOwnerError);
    await assert.rejects(m.saveMuseumDraft({ draft: draft("mus_slug_a", { slug: "", letter: "hijack" }), editToken: "token-bbbbbb" }), m.NotOwnerError);
    assert.equal((await m.getMuseumRecord("mus_slug_a")).draft.letter, "from A");
    assert.equal((await m.getMuseumRecord("mus_slug_b")).draft.letter, "from B");

    // taking the suggestion works; a third couple is offered the next free one
    const took = await m.saveMuseumDraft({ draft: draft(loser.id, { slug: "bat-saraa-2" }), editToken: loser.id === "mus_slug_a" ? "token-aaaaaa" : "token-bbbbbb" });
    assert.deepEqual([took.slug, took.slugTaken], ["bat-saraa-2", undefined]);
    const c = await m.saveMuseumDraft({ draft: draft("mus_slug_c"), editToken: "token-cccccc" });
    assert.equal(c.slugTaken.suggestion, "bat-saraa-3");
    const d = await m.saveMuseumDraft({ draft: draft("mus_slug_d", { slug: "bat-saraa-2" }), editToken: "token-dddddd" });
    assert.equal(d.slugTaken.suggestion, "bat-saraa-3", "a numbered link suggests from its base");
  });
}

test("suggestions: -2..-9, then a short random suffix; always within the 64-character limit", async () => {
  const taken = new Set(["x-2", "x-3", "x-4", "x-5", "x-6", "x-7", "x-8", "x-9"]);
  assert.match(await jsonDb.suggestFreeSlug("x", s => !taken.has(s)), /^x-[0-9a-f]{6}$/);
  const long = await jsonDb.suggestFreeSlug("a".repeat(64), () => true);
  assert.ok(long.length <= 64 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(long), long);
});
