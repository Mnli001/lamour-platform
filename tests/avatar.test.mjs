// Character config v1: the contract (client + server) and the SQL check agree; old `look` gifts adapt; paid appearance is locked.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { matchesMuseumContract, avatarWithLook, appearanceKey, AVATAR_MORPHS } from "../src/lib/museum-contract.mjs";

const sql = f => readFileSync(new URL("../supabase/" + f, import.meta.url), "utf8");
const FILES = ["schema.sql", "migrations/003_payment_attempts.sql", "migrations/004_confirm_attach_race.sql",
  "migrations/005_media.sql", "migrations/006_security.sql", "migrations/007_atomic_save.sql", "migrations/008_character_avatar.sql"];

const look = { skinHim: 2, skinHer: 1, hairHim: 0, hairHer: 1, dress: 3, suit: 4, eyeHer: 2, lipHer: 1 };
function museum(extra = {}) {
  return { v: 2, id: "mus_av", tier: "3d", slug: "bat-saraa", him: "Бат", her: "Сараа", start: "", letter: "",
    creatorRole: "him", giftMode: false, look,
    frames: Array.from({ length: 12 }, () => ({ title: "", date: "", desc: "", mediaType: null, mediaUrl: "" })),
    sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })), ...extra };
}
const withAv = edit => { const av = structuredClone(avatarWithLook(look)); edit(av); return museum({ avatar: av }); };

// each must be refused by both the contract and the database
const BAD = {
  "version": av => { av.v = 2; },
  "extra avatar key": av => { av.x = 1; },
  "extra character key": av => { av.him.tattoo = 1; },
  "missing morph": av => { delete av.her.morph.jaw; },
  "unknown morph": av => { av.her.morph.tail = 0; },
  "morph above 1": av => { av.him.morph.height = 1.01; },
  "morph below -1": av => { av.him.morph.jaw = -2; },
  "morph as text": av => { av.him.morph.jaw = "0"; },
  "wrong base": av => { av.him.base = "f1"; },
  "asset version": av => { av.her.asset = 2; },
  "preset out of range": av => { av.her.preset = 12; },
  "lid out of range": av => { av.him.lid = 3; },
  "fractional skin": av => { av.him.skin = 2.5; },
  "beard on her": av => { av.her.beard = 1; },
  "him outfit over suit range": av => { av.him.outfit = 6; },
  "skin not mirroring look": av => { av.him.skin = 3; },
  "dress not mirroring look": av => { av.her.outfit = 0; },
  "missing lip field defaults to 0": av => { av.him.eye = 1; },
};

test("adapter: an old look becomes a valid avatar with neutral morphs, and the same appearance", () => {
  const old = museum(), av = avatarWithLook(look);
  assert.equal(matchesMuseumContract(museum({ avatar: av })), true);
  assert.deepEqual([av.him.skin, av.him.outfit, av.her.outfit, av.her.eye, av.her.lip, av.him.lid], [2, 4, 3, 2, 1, 1]);
  assert.ok(AVATAR_MORPHS.every(k => av.him.morph[k] === 0 && av.her.morph[k] === 0));
  assert.equal(appearanceKey(old), appearanceKey(museum({ avatar: av })));
  // the adapter keeps avatar-only fields and takes shared ones from look
  const kept = avatarWithLook({ ...look, suit: 1 }, { ...av, him: { ...av.him, beard: 2, morph: { ...av.him.morph, jaw: 0.4 } } });
  assert.deepEqual([kept.him.beard, kept.him.morph.jaw, kept.him.outfit], [2, 0.4, 1]);
});

test("appearance key: any visible change differs; key order does not", () => {
  const base = appearanceKey(withAv(() => {}));
  assert.notEqual(appearanceKey(withAv(av => { av.her.morph.cheek = 0.1; })), base);
  assert.notEqual(appearanceKey(withAv(av => { av.him.beard = 1; })), base);
  const shuffled = withAv(av => { av.him = Object.fromEntries(Object.entries(av.him).reverse()); });
  assert.equal(appearanceKey(shuffled), base);
});

test("contract refuses malformed avatars", () => {
  for (const [name, edit] of Object.entries(BAD)) assert.equal(matchesMuseumContract(withAv(edit)), false, name);
});

async function db() {
  const d = new PGlite();
  await d.exec("create role anon; create role authenticated; create role service_role;");
  for (const f of FILES) await d.exec(sql(f));
  return d;
}
const valid = async (d, doc) => (await d.query("select public.valid_museum_config($1::jsonb) ok", [JSON.stringify(doc)])).rows[0].ok;

test("SQL check matches the contract for good and bad avatars", async () => {
  const d = await db();
  assert.equal(await valid(d, museum()), true, "old gifts without avatar");
  assert.equal(await valid(d, museum({ avatar: avatarWithLook(look) })), true);
  assert.equal(await valid(d, withAv(av => { av.him.morph.jaw = -1; av.her.morph.lipFull = 0.37; av.him.beard = 3; })), true);
  for (const [name, edit] of Object.entries(BAD)) assert.equal(await valid(d, withAv(edit)), false, name);
});

test("SQL: a published gift's appearance cannot change; text can; an operator override is explicit", async () => {
  const d = await db();
  const doc = museum();
  await d.query("insert into public.museums (id, slug, draft, edit_token_hash) values ('mus_av', 'bat-saraa', $1, $2)", [JSON.stringify(doc), "a".repeat(64)]);
  await d.query("insert into public.qpay_invoices (id, museum_id, provider_invoice_id, provider_payment_id, tier, amount_mnt, state, paid_at) values ('inv', 'mus_av', 'pi', 'ch', '3d', 14900, 'paid', now())");
  await d.query("insert into public.published_museums (slug, museum_id, invoice_id, tier, config) values ('bat-saraa', 'mus_av', 'inv', '3d', $1)", [JSON.stringify({ ...doc, giftMode: true })]);
  const update = c => d.query("update public.published_museums set config = $1 where slug = 'bat-saraa'", [JSON.stringify({ ...c, giftMode: true })]);
  await update({ ...doc, letter: "шинэ" });
  await update({ ...doc, avatar: avatarWithLook(look) }); // same appearance, now explicit
  await assert.rejects(update(withAv(av => { av.her.morph.jaw = 0.2; })), /appearance_locked/);
  await assert.rejects(update(museum({ look: { ...look, dress: 0 } })), /appearance_locked/);
  await d.exec("begin; set local lamour.appearance_override = 'on';");
  await update(museum({ look: { ...look, dress: 0 } }));
  await d.exec("commit;");
  assert.equal((await d.query("select config->'look'->>'dress' v from public.published_museums")).rows[0].v, "0");
});
