// The room of up to five friends (/api/room): everybody with the link gets a seat, sees the others, keeps the
// seat over a dropped line, and nothing of the room outlives it.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { appModule, cleanEnv } from "./helpers/app-modules.mjs";

const dir = mkdtempSync(path.join(tmpdir(), "lamour-room-"));
cleanEnv({ LAMOUR_DATA_DIR: dir, LAMOUR_STORAGE: "json" });
const api = await appModule("src/app/api/room/route.ts");
const rooms = globalThis.__lamourFriendRooms;
const over = globalThis.__lamourTrialsOver;
const clear = () => { over.clear(); for (const r of rooms.values()) { if (r.timer) clearInterval(r.timer); for (const s of r.seats) s.line?.close(); } rooms.clear(); };
test.afterEach(clear);
test.after(() => rmSync(dir, { recursive: true, force: true }));

const wait = (ms = 5) => new Promise(r => setTimeout(r, ms));
let n = 0;
const freshIp = () => `10.6.${n >> 8}.${n++ & 255}`;
const about = async room => (await api.GET(new Request(`http://localhost/api/room?room=${room}&about=1`, { headers: { "x-real-ip": freshIp() } }))).json();
const LOOK = { skin: 1, hair: 2, style: 3, wear: 4 };
async function connect(room, cid, ip = freshIp()) {
  const ac = new AbortController();
  const res = await api.GET(new Request(`http://localhost/api/room?room=${room}&cid=${cid}`, { signal: ac.signal, headers: { "x-real-ip": ip } }));
  const c = {
    room, cid, res, text: "", ended: false, drop: () => ac.abort(),
    all(name) { return [...this.text.matchAll(new RegExp(`event: ${name}\\ndata: (.*)\\n`, "g"))].map(m => JSON.parse(m[1])); },
    moves() { return [...this.text.matchAll(/(?:^|\n\n)data: (.*)\n/g)].map(m => JSON.parse(m[1])); },
    get err() { return this.all("err")[0]?.type ?? null; }, get ready() { return this.all("ready")[0]; },
  };
  void (async () => { try { const rd = res.body.getReader(), dec = new TextDecoder(); for (;;) { const { done, value } = await rd.read(); if (done) break; c.text += dec.decode(value); } } catch {} c.ended = true; })();
  await wait();
  return c;
}
const say = async (c, msg, headers = {}) => {
  const r = await api.POST(new Request("http://localhost/api/room", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ room: c.room, cid: c.cid, msg }) }));
  await wait();
  return r.status;
};
const friend = async (room, i, name = `Найз ${i}`) => {
  const c = await connect(room, `friendnumber${i}`);
  assert.equal(await say(c, { t: "who", name, sex: i % 2 ? "m" : "f", look: LOOK }), 200);
  return c;
};

/** every game but one belongs to a gift's room */
const gifted = () => Object.assign(rooms.get("AAAABBBB"), { free: false, ends: 0 });

test("five friends meet with one link and the sixth is told the room is full", async () => {
  const all = []; for (let i = 1; i <= 5; i++) all.push(await friend("AAAABBBB", i));
  assert.deepEqual(all.map(c => c.ready.n), [1, 2, 3, 4, 5]);
  assert.deepEqual(all[4].ready.people.map(p => p.who.name), ["Найз 1", "Найз 2", "Найз 3", "Найз 4"]);
  assert.deepEqual(all[0].all("who").map(p => p.n), [2, 3, 4, 5]);
  assert.equal((await connect("AAAABBBB", "friendnumber6")).err, "room-full");
  assert.equal((await friend("CCCCDDDD", 7)).ready.people.length, 0, "another room is empty");
});

test("where people stand reaches everybody together, and only what is a place", async () => {
  const a = await friend("AAAABBBB", 1), b = await friend("AAAABBBB", 2);
  await say(a, { t: "st", x: 1.23456, z: -4, h: 3, s: 1.5 }); await say(b, { t: "st", x: 2, z: 2, h: 0, s: 0 });
  await wait(260);
  assert.deepEqual(a.moves(), [[[1, 1.235, -4, 3, 1.5], [2, 2, 2, 0, 0]]]);
  assert.deepEqual(b.moves(), a.moves());
  for (const bad of [{ x: "1" }, { x: 1e9 }, { x: null }, {}]) assert.equal(await say(a, { t: "st", z: 0, h: 0, s: 0, ...bad }), 400);
});

test("a dropped line keeps the seat; saying goodbye frees it at once", async () => {
  const a = await friend("AAAABBBB", 1), b = await friend("AAAABBBB", 2);
  b.drop(); await wait();
  assert.equal(a.all("left").length, 0);
  const again = await connect("AAAABBBB", b.cid);
  assert.equal(again.ready.n, 2); assert.equal(again.ready.people.length, 1);
  assert.equal(await say(again, { t: "bye" }), 200);
  assert.deepEqual(a.all("left"), [{ n: 2 }]);
  assert.equal((await friend("AAAABBBB", 3)).ready.n, 2, "the free seat is given on");
});

test("whoever sends the link from another app is still there: the others hear of it, a game goes on, and the trial waits", async t => {
  const now = Date.now(); t.mock.timers.enable({ apis: ["Date"], now });
  const a = await friend("AAAABBBB", 1); a.drop(); await wait();
  t.mock.timers.setTime(now + 100_000);
  const b = await friend("AAAABBBB", 2);
  assert.deepEqual(b.ready.people.map(p => [p.who.name, p.away]), [["Найз 1", true]], "the palace is not empty for the friend who was invited");
  assert.deepEqual(b.all("trial"), [], "nobody plays yet, so no free minute is lost");
  const back = await connect("AAAABBBB", a.cid); assert.equal(back.ready.n, 1);
  assert.deepEqual(b.all("away"), [{ n: 1, away: false }]);
  await say(back, { t: "who", name: "Найз 1", sex: "m", look: LOOK }); assert.equal(b.all("trial").length, 1);
  const c = await friend("AAAABBBB", 3);
  gifted();
  assert.equal(await say(b, { t: "game", id: "snow" }), 200);
  c.drop(); await wait();
  t.mock.timers.setTime(now + 109_000); await wait(260);
  assert.deepEqual(b.all("away").at(-1), { n: 3, away: true }); assert.deepEqual(b.all("game").at(-1).in, [1, 2, 3]);
  t.mock.timers.setTime(now + 141_000); await wait(260);
  assert.deepEqual(b.all("game").at(-1).in, [1, 2]); assert.deepEqual(b.all("left"), [], "out of the game, not out of the room");
});

test("a full room gives the seat of a closed phone to whoever comes; the same friend does not stand there twice", async t => {
  const now = Date.now(); t.mock.timers.enable({ apis: ["Date"], now });
  const all = []; for (let i = 1; i <= 5; i++) all.push(await friend("AAAABBBB", i));
  all[1].drop(); all[3].drop(); await wait();
  t.mock.timers.setTime(now + 5_000);
  assert.equal((await connect("AAAABBBB", "friendnumber6")).err, "room-full", "a tunnel costs nobody the seat");
  assert.equal((await about("AAAABBBB")).full, true, "the page at the door waits");
  t.mock.timers.setTime(now + 11_000);
  assert.equal((await about("AAAABBBB")).full, undefined, "and hears that there is a seat");
  const again = await connect("AAAABBBB", "friendnumber7");
  assert.equal(again.ready.n, 2); assert.deepEqual(all[0].all("left"), [{ n: 2 }]);
  await say(again, { t: "who", name: "Найз 4", sex: "f", look: LOOK });
  assert.deepEqual(all[0].all("left"), [{ n: 2 }, { n: 4 }]);
  assert.equal(rooms.get("AAAABBBB").seats.length, 4);
});

test("a page behind another app is away although its line looks open, and it comes back with a word", async t => {
  const now = Date.now(); t.mock.timers.enable({ apis: ["Date"], now });
  const a = await friend("AAAABBBB", 1); assert.equal(await say(a, { t: "hide" }), 200);
  const b = await friend("AAAABBBB", 2);
  assert.deepEqual(b.all("trial"), [], "nobody to play with yet"); assert.deepEqual(b.all("away"), []);
  t.mock.timers.setTime(now + 9_000); await wait(260);
  assert.deepEqual(b.all("away"), [{ n: 1, away: true }]);
  await say(a, { t: "show" });
  assert.deepEqual(b.all("away").at(-1), { n: 1, away: false }); assert.equal(b.all("trial").length, 1);
  rooms.get("AAAABBBB").ends = 0; rooms.get("AAAABBBB").free = false;
  await say(a, { t: "hide" });
  t.mock.timers.setTime(now + 9_000 + 4 * 60_000 + 1_000); await wait(260);
  assert.equal(a.err, "asleep"); assert.deepEqual(b.all("left"), [{ n: 1 }]);
  assert.equal((await connect("AAAABBBB", a.cid)).err, null, "and may come back");
});

test("a full room: a page only behind another one keeps its seat a minute, then hears that it was given on", async t => {
  const now = Date.now(); t.mock.timers.enable({ apis: ["Date"], now });
  const all = []; for (let i = 1; i <= 5; i++) all.push(await friend("AAAABBBB", i));
  await say(all[2], { t: "hide" });
  t.mock.timers.setTime(now + 30_000);
  assert.equal((await connect("AAAABBBB", "friendnumber6")).err, "room-full");
  t.mock.timers.setTime(now + 61_000);
  assert.equal((await connect("AAAABBBB", "friendnumber7")).ready.n, 3); assert.equal(all[2].err, "room-full");
});

test("names and words are one clean line; looks and gestures come from the lists", async () => {
  const a = await friend("AAAABBBB", 1), b = await connect("AAAABBBB", "friendnumber2");
  assert.equal(await say(b, { t: "chat", text: "эхлээд нэр" }), 400);
  assert.equal(await say(b, { t: "who", name: "  Болд\n\u202e Бат   эрдэнэ урт нэртэй хүн", sex: "m", look: LOOK }), 200);
  assert.equal(a.all("who")[0].who.name, "Болд Бат эрдэнэ ".trim().slice(0, 16));
  for (const bad of [{ name: " " }, { sex: "x" }, { look: { ...LOOK, wear: 6 } }, { look: null }]) assert.equal(await say(b, { t: "who", name: "Болд", sex: "m", look: LOOK, ...bad }), 400);
  assert.equal(await say(b, { t: "act", id: "wave" }), 200); assert.equal(await say(b, { t: "act", id: "kiss" }), 400);
  assert.deepEqual(a.all("act"), [{ n: 2, id: "wave" }]);
  await say(b, { t: "chat", text: "сайн\nуу" });
  assert.deepEqual(a.all("chat"), [{ n: 2, text: "сайн уу" }]);
  assert.equal(b.all("chat").length, 0);
});

test("the photo call goes to everyone with the same order", async () => {
  const a = await friend("AAAABBBB", 1), b = await friend("AAAABBBB", 2);
  await say(b, { t: "snap" });
  assert.deepEqual(a.all("snap"), [{ n: 2, order: [1, 2] }]); assert.deepEqual(b.all("snap"), a.all("snap"));
});

/** The clock of the room, moved by hand; its beat keeps running. */
const clock = t => { t.mock.timers.enable({ apis: ["Date"], now: Date.now() }); return async ms => { t.mock.timers.setTime(Date.now() + ms); await wait(260); }; };
const stand = (c, x, z = 0) => say(c, { t: "st", x, z, h: 0, s: 0 });
const BALL = { t: "throw", x: 0, y: 1.5, z: 0, vx: 3, vy: 3, vz: 3 };

test("snowballs: the room keeps the time and the points, and the one hit can run", async t => {
  const pass = clock(t), a = await friend("AAAABBBB", 1);
  assert.equal(await say(a, { t: "game", id: "snow" }), 409, "nobody to play with");
  const b = await friend("AAAABBBB", 2); await stand(a, 0); await stand(b, 8); gifted();
  assert.equal(await say(a, { t: "game", id: "chess" }), 400); assert.equal(await say(a, { t: "game", id: "toString" }), 400);
  assert.equal(await say(a, { t: "game", id: "snow" }), 200); assert.equal(await say(b, { t: "game", id: "hide" }), 409);
  assert.deepEqual([b.all("game")[0].phase, b.all("game")[0].in, b.all("game")[0].left], ["ready", [1, 2], 6000]);
  assert.equal(await say(a, BALL), 409, "not before the start"); assert.equal(await say(a, { t: "snap" }), 409);
  await pass(6100); assert.equal(b.all("game").at(-1).phase, "play");
  assert.equal(await say(a, { t: "hit", to: 2 }), 409, "without a ball");
  assert.equal(await say(a, { ...BALL, vx: 400 }), 400); assert.equal(await say(a, BALL), 200); assert.equal(await say(a, BALL), 409, "too soon");
  assert.deepEqual(b.all("throw"), [{ n: 1, at: [0, 1.5, 0, 3, 3, 3] }]); assert.equal(a.all("throw").length, 0);
  assert.equal(await say(a, { t: "hit", to: 1 }), 400); assert.equal(await say(a, { t: "hit", to: 4 }), 400);
  assert.equal(await say(a, { t: "hit", to: 2 }), 200); assert.equal(await say(a, { t: "hit", to: 2 }), 409);
  await stand(b, 90); await pass(1000); assert.equal(await say(a, BALL), 200); assert.equal(await say(a, { t: "hit", to: 2 }), 409, "too far away");
  assert.deepEqual(b.all("hit"), [{ n: 1, to: 2, score: 1 }]);
  const c = await friend("AAAABBBB", 3); assert.deepEqual(c.ready.game.score, { 1: 1, 2: 0 }); assert.deepEqual(a.all("game").at(-1).in, [1, 2, 3], "a newcomer plays along");
  await pass(90_000); const over = a.all("over"); assert.equal(over.length, 1); assert.deepEqual([over[0].why, over[0].score], ["done", { 1: 1, 2: 0, 3: 0 }]);
  assert.equal(await say(a, BALL), 409);
});

test("hide and seek: whoever is found helps to seek, the first of them seeks next", async t => {
  const pass = clock(t), all = []; for (let i = 1; i <= 3; i++) all.push(await friend("AAAABBBB", i)); for (const [i, c] of all.entries()) await stand(c, i * 20);
  gifted(); await say(all[0], { t: "game", id: "hide" }); const g = all[0].all("game")[0]; assert.equal(g.seek.length, 1);
  const s = all[g.seek[0] - 1], [x, y] = all.filter(c => c !== s), n = c => all.indexOf(c) + 1;
  await stand(s, 0); await stand(x, 1); await stand(y, 40);
  assert.equal(await say(s, { t: "found", to: n(x) }), 409, "the eyes are still closed"); await pass(30_100);
  assert.equal(await say(s, { t: "found", to: n(y) }), 409, "too far away"); assert.equal(await say(y, { t: "found", to: n(x) }), 409, "only seekers find");
  assert.equal(await say(s, { t: "found", to: n(x) }), 200); assert.equal(await say(s, { t: "found", to: n(x) }), 409);
  await stand(y, 2); assert.equal(await say(x, { t: "found", to: n(y) }), 200);
  assert.deepEqual(y.all("over").map(o => [o.why, [...o.seek].sort()]), [["done", [1, 2, 3]]]);
  await say(y, { t: "game", id: "hide" }); assert.deepEqual(y.all("game").at(-1).seek, [n(x)]);
  assert.equal(await say(s, { t: "game-x" }), 200); assert.equal(y.all("over").at(-1).why, "stop");
});

test("a game goes on without the one who left, and ends when one is alone", async () => {
  const all = []; for (let i = 1; i <= 3; i++) all.push(await friend("AAAABBBB", i));
  gifted(); await say(all[0], { t: "game", id: "hide" }); const seeker = all[all[0].all("game")[0].seek[0] - 1], rest = all.filter(c => c !== seeker);
  await say(seeker, { t: "bye" }); const now = rest[0].all("game").at(-1); assert.equal(now.in.length, 2); assert.equal(now.seek.length, 1); assert.ok(now.in.includes(now.seek[0]));
  await say(rest[1], { t: "bye" }); assert.deepEqual(rest[0].all("over").map(o => o.why), ["left"]); assert.equal(rooms.get("AAAABBBB").game, null);
});

test("the New Year count: everybody at once, also alone, not into a photograph, and it ends by itself", async t => {
  const pass = clock(t), a = await friend("AAAABBBB", 1); gifted(); await say(a, { t: "snap" }); assert.equal(await say(a, { t: "game", id: "year" }), 409); await pass(6100);
  assert.equal(await say(a, { t: "game", id: "year" }), 200); assert.equal(await say(a, { t: "game-x" }), 400);
  const b = await friend("AAAABBBB", 2); assert.deepEqual(rooms.get("AAAABBBB").game.in, [1]); assert.equal(b.ready.game.id, "year");
  await pass(24_100); assert.deepEqual(b.all("over").map(o => o.why), ["done"]);
});

test("the sled race: one course, nobody flies down it, and the first one down ends the waiting", async t => {
  const pass = clock(t), a = await friend("AAAABBBB", 1), b = await friend("AAAABBBB", 2); const sled = (c, s, lat = 0) => say(c, { t: "sled", s, lat, up: 0 });
  gifted();
  assert.equal(await say(a, { t: "game", id: "sled" }), 200); const g = b.all("game")[0]; assert.ok(g.seed > 0); assert.equal(g.seed, a.all("game")[0].seed);
  assert.equal(await sled(a, 1), 409, "before the start"); await pass(7100);
  assert.equal(await sled(a, 380), 409, "too fast"); assert.equal(await sled(a, 5, 40), 400); assert.equal(await sled(a, 5, 1), 200);
  assert.deepEqual([b.all("sled"), a.all("sled").length], [[{ n: 1, at: [5, 1, 0] }], 0]);
  await pass(28_000); assert.equal(await sled(a, 378), 200); let now = b.all("game").at(-1); assert.ok(now.score[1] >= 28_000 && now.score[2] === 0); assert.ok(now.left <= 25_000);
  const time = now.score[1]; await pass(1000); await sled(a, 379); assert.equal(rooms.get("AAAABBBB").game.score[1], time, "only the first time counts");
  await sled(b, 377); now = b.all("game").at(-1); assert.ok(now.score[2] > time); assert.ok(now.left <= 3500);
  await pass(3600); assert.deepEqual(a.all("over").map(o => [o.why, o.score[1] < o.score[2]]), [["done", true]]);
  await say(b, { t: "bye" }); assert.equal(await say(a, { t: "game", id: "sled" }), 200, "also alone"); await say(a, { t: "game-x" });
});

test("who is it: votes stay secret until everybody voted, and the end tells who it was", async t => {
  const pass = clock(t), all = []; for (let i = 1; i <= 3; i++) all.push(await friend("AAAABBBB", i)); gifted(); /* eight questions nobody answers outlast a free trial: this is a gift's room */ const [a, b, c] = all, now = () => c.all("game").at(-1), vote = (x, to, round = now().round) => say(x, { t: "vote", to, round });
  await say(a, { t: "game", id: "who" }); assert.deepEqual([now().phase, now().ask, now().of], ["ready", "", 8]); assert.equal(await vote(a, 1), 409);
  await pass(5100); assert.match(now().ask, /^Хэн .* вэ\?$/); assert.equal(await vote(a, 5), 400); assert.equal(await vote(a, 2, 2), 409, "the question before or after");
  await vote(a, 1); await vote(a, 2); assert.deepEqual([now().phase, now().voted, now().votes], ["play", [1], {}]);
  await vote(b, 2); await vote(c, 3); assert.deepEqual([now().phase, now().votes, now().score], ["show", { 1: 2, 2: 2, 3: 3 }, { 1: 0, 2: 2, 3: 1 }]); assert.equal(await vote(c, 1), 409);
  await pass(7100); assert.deepEqual([now().phase, now().round, now().voted], ["play", 2, []]);
  await vote(a, 3); await vote(b, 1); await say(c, { t: "bye" }); let last = a.all("game").at(-1); assert.deepEqual([last.phase, last.voted], ["play", [2]], "a vote for the one who left is given back");
  await vote(a, 1); last = a.all("game").at(-1); assert.equal(last.phase, "show");
  for (let i = 0; i < 6; i++) { await pass(7100); await pass(20_100); } // nobody votes: it goes on by itself
  assert.equal(a.all("over").length, 0); await pass(7100); const [over] = a.all("over"); assert.equal(over.why, "done"); assert.deepEqual(over.told.map(x => x.who), [[2], [1]]);
  assert.equal(new Set(a.all("game").map(x => x.ask).filter(Boolean)).size, 8, "no question twice");
});

test("a trial has one game, as often as they like; every other game, the wheel and the cup belong to a gift", async t => {
  const pass = clock(t), a = await friend("AAAABBBB", 1), b = await friend("AAAABBBB", 2);
  assert.equal(await say(a, { t: "cup" }), 409); assert.equal(await say(a, { t: "wheel" }), 409);
  for (const id of ["paint", "bar", "snow", "hide", "sled", "who", "year"]) assert.equal(await say(a, { t: "game", id }), 409, id);
  for (let k = 0; k < 2; k++) { assert.equal(await say(b, { t: "game", id: "fall" }), 200); await pass(100); assert.equal(b.all("game").at(-1).id, "fall"); await say(a, { t: "game-x" }); }
  gifted(); assert.equal(await say(a, { t: "wheel" }), 200); assert.equal(await say(b, { t: "game", id: "snow" }), 409, "the wheel is turning");
  const [w] = b.all("wheel"); assert.ok(w.id && w.ms > 3000); await pass(5300); assert.equal(b.all("game").at(-1).id, w.id);
});

test("a game of the club: the room moves it on, a secret reaches only its friend, and points stay for the evening", async t => {
  const pass = clock(t), a = await friend("AAAABBBB", 1), b = await friend("AAAABBBB", 2), room = rooms.get("AAAABBBB"); room.free = false; room.ends = 0;
  assert.equal(await say(a, { t: "c", pour: 1 }), 409, "no game"); assert.equal(await say(a, { t: "game", id: "bar" }), 200);
  assert.equal(b.all("game").at(-1).club.orders, undefined, "the orders are not read before the start"); await pass(6600);
  const [order] = b.all("game").at(-1).club.orders; for (const pour of order.seq) assert.equal(await say(b, { t: "c", pour }), 200);
  assert.equal(await say(b, { t: "c", pour: 77 }), 409); assert.equal(a.all("club").at(-1).list[0][1].full, true);
  assert.equal(await say(b, { t: "c", list: "no" }), 409); assert.equal(await say(b, { t: "c", list: [null, 7] }), 409, "a list of nothing is nothing");
  await pass(55_200); const [over] = a.all("over"); assert.deepEqual([over.places, over.got, over.board], [[[2], [1]], { 2: 5 }, { 1: 0, 2: 5 }]);
  const c = await friend("AAAABBBB", 3); assert.equal(c.ready.people.find(p => p.n === 2).points, 5);
  await say(a, { t: "game", id: "draw" }); await pass(6600); const by = a.all("game").at(-1).club.by, all = [a, b, c];
  assert.equal(all[by - 1].all("secret").at(-1).word.length > 0, true); for (const [i, x] of all.entries()) if (i !== by - 1) assert.ok(!x.text.includes('"word":"' + all[by - 1].all("secret").at(-1).word), "nobody else hears the word");
});

test("a slow line sends several moves of the club together, in their order", async t => {
  const pass = clock(t), a = await friend("AAAACCCC", 1), b = await friend("AAAACCCC", 2), room = rooms.get("AAAACCCC"); room.free = false; room.ends = 0;
  await say(a, { t: "game", id: "bar" }); await pass(6600); const [order] = b.all("game").at(-1).club.orders;
  assert.equal(await say(b, { t: "c", list: [...order.seq.map(pour => ({ pour })), null] }), 200); assert.equal(a.all("club").at(-1).list.at(-1)[1].full, true, "one message fills the glass");
});

test("the evening's cup: five games by themselves, the last counts double, then the podium and the photograph", async t => {
  const pass = clock(t), a = await friend("AAAABBBB", 1), b = await friend("AAAABBBB", 2), room = rooms.get("AAAABBBB"); room.free = false; room.ends = 0;
  assert.equal(await say(a, { t: "cup" }), 200); assert.equal(await say(b, { t: "cup" }), 409); assert.equal(await say(b, { t: "game", id: "paint" }), 409, "the cup has its own games");
  const played = [];
  for (let i = 0; i < 5; i++) { for (let k = 0; k < 12 && !room.wheel; k++) await pass(1000); await pass(5300); played.push(room.game.id); room.game.score[1] = 1; if (room.game.club) { room.game.club.score = { 1: 9, 2: 1 }; } else room.game.score = room.game.id === "sled" ? { 1: 100, 2: 900 } : { 1: 9, 2: 1 }; const g = room.game; g.phase = "play"; if (g.club) g.club.done = true; else g.ends = 0; await pass(150); }
  assert.deepEqual(played, a.all("cup")[0].list); const podium = a.all("cup").at(-1); assert.equal(podium.phase, "podium"); assert.deepEqual(podium.points, { 1: 30, 2: 18 }); assert.deepEqual(a.all("over").at(-1).board, podium.points, "the board and the podium say the same");
  await pass(13_100); assert.equal(a.all("cup").at(-1), null); assert.equal(a.all("snap").length, 1);
  await pass(6100); await say(a, { t: "cup" }); await say(b, { t: "cup-x" }); assert.equal(a.all("cup").at(-1), null, "anybody may end it");
});

test("the questions fit the sentence they end up in", async () => {
  const { WHO_QUESTIONS: Q } = await appModule("src/lib/who-questions.ts"); assert.ok(Q.length >= 24); assert.equal(new Set(Q).size, Q.length);
  for (const q of Q) { assert.match(q, /^Хэн .+ вэ\?$/); assert.ok(q.length <= 70, q); }
});

test("photographs: only a JPEG, a few of them, only in the room, never on the disk", async () => {
  const a = await friend("AAAABBBB", 1), b = await friend("AAAABBBB", 2);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 7)]), d = "data:image/jpeg;base64," + jpeg.toString("base64");
  assert.equal(await say(a, { t: "photo", d }), 200);
  const { id } = b.all("photo")[0], get = (room, photo) => api.GET(new Request(`http://localhost/api/room?room=${room}&photo=${photo}`));
  const res = await get("AAAABBBB", id);
  assert.equal(res.headers.get("content-type"), "image/jpeg"); assert.deepEqual(Buffer.from(await res.arrayBuffer()), jpeg);
  assert.equal((await get("CCCCDDDD", id)).status, 404);
  assert.equal(await say(a, { t: "photo", d: "data:image/jpeg;base64," + Buffer.from("<script>".repeat(40)).toString("base64") }), 400);
  assert.equal(await say(a, { t: "photo", d: "data:image/svg+xml;base64,AAAA" }), 400);
  for (let i = 1; i < 12; i++) assert.equal(await say(a, { t: "photo", d }), 200);
  assert.equal(await say(a, { t: "photo", d }), 409);
  assert.equal(await say(b, { t: "photo-x", id }), 200); assert.equal((await get("AAAABBBB", id)).status, 404);
  assert.deepEqual(readdirSync(dir), []);
});

test("an empty room goes with its photographs; a kept seat is freed in time", async t => {
  const a = await friend("AAAABBBB", 1), b = await friend("AAAABBBB", 2);
  rooms.get("AAAABBBB").ends = 0; // as in the room of a gift: no trial that ends first
  b.drop(); await wait();
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 4 * 60_000 + 1_000 });
  await wait(260);
  assert.deepEqual(a.all("left"), [{ n: 2 }]);
  await say(a, { t: "bye" });
  t.mock.timers.setTime(Date.now() + 11 * 60_000);
  await connect("CCCCDDDD", "someoneelse12");
  assert.deepEqual([...rooms.keys()], ["CCCCDDDD"]);
});

test("strangers and floods are turned away", async () => {
  const a = await friend("AAAABBBB", 1);
  assert.equal((await api.GET(new Request("http://localhost/api/room?room=short&cid=friendnumber1"))).status, 400);
  assert.equal(await say({ room: "AAAABBBB", cid: "notamember123" }, { t: "chat", text: "x" }), 404);
  assert.notEqual(await say(a, { t: "chat", text: "x" }, { origin: "https://evil.example", "sec-fetch-site": "cross-site" }), 200);
  const got = []; for (let i = 0; i < 80; i++) got.push(await say(a, { t: "act", id: "wave" }));
  assert.ok(got.includes(429));
  const ip = freshIp(); let last; for (let i = 0; i < 61; i++) { last = await connect(`EEEE${"ABCDEFGH"[i >> 3]}${"ABCDEFGH"[i & 7]}FF`, `visitor${1000000 + i}`, ip); last.drop(); if (last.err) break; }
  assert.ok(["too-many", "busy"].includes(last.err));
});

test("the palace asks only for gestures the room knows, and a gesture without an end keeps a whole body", async () => {
  const { readFileSync } = await import("node:fs");
  const page = readFileSync(new URL("../public/templates/3d.html", import.meta.url), "utf8"), route = readFileSync(new URL("../src/app/api/room/route.ts", import.meta.url), "utf8");
  const acts = Function(`return ${/const PARTY_ACTS = (\{.*?\});/.exec(page)[1]}`)(), known = JSON.parse(/const ACTS = (\[.*?\]);/.exec(route)[1]);
  assert.deepEqual([...Object.keys(acts), "stop"].sort(), known.sort());
  const weight = Function("smooth", `return { ${/^ {4}(weight\(A\) \{.*\})/m.exec(page)[1]} }.weight`)((a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); });
  assert.equal(weight({ pact: { t: 5, end: Infinity } }), 1);
  assert.equal(weight({ pact: { t: 3, end: 3 } }), 0);
  // nothing is read from this device: a room returns before the page looks for a draft
  const load = page.slice(page.indexOf("async function loadData()"), page.indexOf("const incoming = await host.initial();"));
  assert.match(load, /if \(ROOM_CODE\) \{[\s\S]*\n {8}return;\n {4}\}\s*$/);
  assert.doesNotMatch(load, /localStorage|indexedDB|IDB/);
});

test("friends walk the whole palace, read only the room's own messages, and hear a line that is alive", async () => {
  const { readFileSync } = await import("node:fs");
  const page = readFileSync(new URL("../public/templates/3d.html", import.meta.url), "utf8"), route = readFileSync(new URL("../src/app/api/room/route.ts", import.meta.url), "utf8");
  assert.match(page, /Promise\.race\(\[renderer\.compileAsync\(scene, camera\), sleep\(\d+\)\]\)/, "the opening never waits for ever");
  assert.match(page, /const TRIAL_LOCKED = [^\n]*return !ROOM_CODE && /);
  assert.match(page, /ROOM_CODE && !roomSpeaks\)\) return;/);
  const party = page.slice(page.indexOf("\nconst Party = {"), page.indexOf("\nasync function boot()"));
  assert.equal(party.split("showToast(").length - 1, 1, "every message of the room goes through tell()");
  // a comment never reaches the page, so the sign of life has to be a message, and an often enough one
  const every = Number(/send\("data: \[\]\\n\\n"\), ([\d_]+)\)/.exec(route)[1].replaceAll("_", "")), patience = Number(/this\.heard > (\d+)/.exec(party)[1]);
  assert.ok(patience > every * 2);
});

test("a free room is a trial: the time runs from the second friend, everybody is told, and the same link does not begin again", async t => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  const a = await friend("AAAABBBB", 1);
  assert.deepEqual(await about("AAAABBBB"), { gift: null, minutes: 3 });
  t.mock.timers.setTime(now + 30 * 60_000); // waiting for the others costs nothing
  await wait(220);
  assert.equal(a.err, null);
  const b = await friend("AAAABBBB", 2);
  assert.deepEqual(a.all("trial"), [{ left: 3 * 60_000 }]);
  t.mock.timers.setTime(now + 32 * 60_000);
  assert.equal((await connect("AAAABBBB", "friendnumber3")).ready.left, 60_000, "whoever comes later sees what is left");
  t.mock.timers.setTime(now + 33 * 60_000);
  await wait(260);
  assert.equal(a.err, "trial-over"); assert.equal(b.err, "trial-over"); assert.equal(rooms.size, 0);
  assert.equal((await connect("AAAABBBB", "friendnumber1")).err, "trial-over");
  assert.equal((await connect("AAAACCCC", "friendnumber1")).err, null, "another room is another trial");
});

test("the room of a 3D gift: its photographs and names, no end, and nothing that leads to the letter", async t => {
  const { roomOfGift } = await appModule("src/lib/gift-room.ts"), { giftRoomCode } = await appModule("src/lib/media-guard.ts");
  const at = new Date().toISOString(), gift = (slug, tier, more = {}) => [slug, { slug, museum_id: `m_${slug}`, invoice_id: `i_${slug}`, tier, payment_state: "paid", published_at: at, ...more, config: { v: 2, id: `m_${slug}`, tier, slug, him: "Бат", her: "Сараа", start: "", letter: "НУУЦ ЗАХИДАЛ", speechAudio: "/api/media/voice.webm", bgMusic: "/api/media/song.mp3", creatorRole: "him", giftMode: true, look: { skinHim: 0, skinHer: 0, hairHim: 0, hairHer: 0, dress: 0, suit: 0 },
    frames: Array.from({ length: 12 }, (_, i) => i ? { title: "", date: "", desc: "", mediaType: null, mediaUrl: "" } : { title: "Анхны өдөр", date: "", desc: "тайлбар", mediaType: "image", mediaUrl: "/api/media/one.jpg" }), sculpt: Array.from({ length: 3 }, () => ({ title: "", sub: "", desc: "" })) } }];
  mkdirSync(path.join(dir, ".lamour-data"), { recursive: true });
  writeFileSync(path.join(dir, ".lamour-data", "db.json"), JSON.stringify({ museums: {}, invoices: {}, published: Object.fromEntries([gift("bat-saraa", "3d"), gift("two-d", "2d"), gift("gone", "3d", { published_at: "2020-01-01T00:00:00.000Z" })]) }));
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: now + 6_000 }); // the list of gifts is read again after five seconds
  const code = giftRoomCode("bat-saraa");
  assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/); assert.notEqual(code, giftRoomCode("bat-sara")); assert.equal(roomOfGift("bat-saraa"), code);
  const seen = await about(code);
  assert.equal(seen.minutes, 0); assert.equal(seen.gift.names, "Бат & Сараа");
  assert.match(seen.gift.frames[0].url, /^\/api\/media\/one\.jpg\?/); assert.equal(seen.gift.frames[0].title, "Анхны өдөр"); assert.equal(seen.gift.frames[1], null);
  for (const hidden of ["НУУЦ", "voice.webm", "song.mp3", "bat-saraa", "m_bat"]) assert.ok(!JSON.stringify(seen).includes(hidden), hidden);
  for (const slug of ["two-d", "gone"]) assert.equal((await about(giftRoomCode(slug))).gift, null, slug);
  const a = await friend(code, 1); await friend(code, 2);
  t.mock.timers.setTime(now + 50 * 60_000);
  await say(a, { t: "chat", text: "энд байна" }); await wait(260);
  assert.equal(a.err, null); assert.deepEqual(a.all("trial"), []); assert.equal(a.ready.left, undefined);
});
