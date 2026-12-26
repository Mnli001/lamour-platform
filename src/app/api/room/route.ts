import { CLUB_ALONE, CLUB_IDS, CLUB_LIMIT_MS, CLUB_OPEN, CLUB_OUT, CLUB_READY_MS, clubBegin, clubHear, clubJoin, clubLeave, clubPlaces, clubSecret, clubStep, clubView, cupList, gains, isClub, newPlay, oneLine as words, places, type ClubId, type Play } from "@/lib/club-games";
import { refuseCrossSite } from "@/lib/csrf";
import { FREE_ROOM_MINUTES, ROOM_CODE_RE } from "@/lib/friend-room";
import { giftOfRoom, roomView } from "@/lib/gift-room";
import { bodyErrorResponse, readJson } from "@/lib/http";
import { logError } from "@/lib/ops";
import { clientIp, isRateLimited, TOO_MANY } from "@/lib/rate-limit";
import { WHO_QUESTIONS } from "@/lib/who-questions";

export const dynamic = "force-dynamic";

/*
 * A room for up to five friends in the 3D palace. Whoever has the link is in: the first visit makes the room, and
 * nothing of it is ever written to disk. Names, places and photographs live in memory and go when everybody left.
 *
 * The room of a 3D gift has the gift's own photographs and stays open as long as the gift does. Any other room is a free
 * trial: FREE_ROOM_MINUTES from the moment two are inside.
 *
 * Every page has a secret `cid` and a public seat number. Where people stand is gathered and sent to everyone
 * together a few times a second, so five friends cost each phone one small message at a time and not four.
 */
const CID_RE = /^[a-z0-9]{12,40}$/i;
const SEATS = 5;
const MAX_ROOMS = 60;
const TICK_MS = 110;
/** A seat waits this long for the same page: whoever invites goes to another app to send the link, and friends must not find the room empty. */
const SEAT_HOLD_MS = 4 * 60_000;
/** The others are told that somebody looked away, and a game goes on without them. */
const AWAY_MS = 8_000;
const GAME_HOLD_MS = 40_000;
/** In a full room the seat of somebody gone this long is given to whoever stands at the door. */
const SEAT_GIVE_MS = 10_000;
/** ...or this long, when the page is only behind another one and its line still holds */
const HIDDEN_GIVE_MS = 60_000;
/** The photographs of an empty room wait this long for somebody to come back. */
const EMPTY_ROOM_MS = 10 * 60_000;
/** A room where nobody walks, waves or writes for this long is closed. */
const QUIET_ROOM_MS = 60 * 60_000;
const FREE_ROOM_MS = FREE_ROOM_MINUTES * 60_000;
/** A trial that is over does not begin again under the same link for this long. */
const TRIAL_OVER_MS = 12 * 3_600_000;
const JOINS_PER_ADDRESS = 60;
const MAX_PHOTOS = 12;
const PHOTO_BYTES = 320 * 1024;
const ALL_PHOTO_BYTES = 48 * 1024 * 1024;
const MAX_POST_BYTES = 480 * 1024;
const PAGE_WAITING = 1024 * 1024;
const MESSAGES_PER_SECOND = 30;
const ACTS = ["wave", "cheer", "dance", "laugh", "throw", "hit", "stop"];
type PalaceGame = "snow" | "hide" | "year" | "sled" | "who";
/**
 * The games of the room. The room keeps the time, the seekers and the points, so every phone shows the same.
 * Getting ready is: snow, walking to the lake; hide, the seeker's eyes are closed. `year` is one ceremony without a second half.
 * `sled` ends soon after the first one is down; `who` plays once for every question, and shows the answer each time.
 * The games of the club keep their own time (lib/club-games); here is only the longest they may take.
 */
const GAMES: Record<PalaceGame | ClubId, { ready: number; play: number }> = { ...(Object.fromEntries(CLUB_IDS.map((id) => [id, { ready: CLUB_READY_MS, play: CLUB_LIMIT_MS }])) as Record<ClubId, { ready: number; play: number }>), snow: { ready: 6_000, play: 90_000 }, hide: { ready: 30_000, play: 150_000 }, year: { ready: 24_000, play: 0 }, sled: { ready: 7_000, play: 75_000 }, who: { ready: 5_000, play: 20_000 } };
/** These are fun for one, too. */
const ALONE = ["year", "sled", ...CLUB_ALONE];
/** The wheel of luck turns this long on every phone, and then its game begins. */
const WHEEL_MS = 5_200;
/** The evening's cup: five games one after another. Between them there is time to read who won, at the end to stand on the podium. */
const CUP_REST_MS = 9_000;
const CUP_PODIUM_MS = 13_000;
/** The finish of the sled run, and the fastest anybody can come down it (the page: SledRide.LEN, PartySled). */
const SLED_END = 377;
const SLED_SPEED = 24;
const SLED_LAST_MS = 25_000;
const SLED_CHEER_MS = 3_500;
const WHO_ROUNDS = 8;
const WHO_SHOW_MS = 7_000;
/** While a group photograph is taken nobody is carried away into a game. */
const SNAP_MS = 6_000;
const THROW_EVERY_MS = 380;
/** Somebody hit has this long to run. */
const STRUCK_MS = 900;
const THROW_REACH = 28;
const FIND_REACH = 4.5;

interface Look { skin: number; hair: number; style: number; wear: number }
interface Who { name: string; sex: "m" | "f"; look: Look }
interface Place { x: number; z: number; h: number; s: number; q?: number }
interface Seat {
  n: number;
  cid: string;
  who: Who | null;
  at: Place | null;
  moved: boolean;
  /** null while the page is away and its seat is being kept */
  line: { send: (chunk: string) => void; close: () => void } | null;
  /** the page said that it is behind another app; its line may still look open */
  hidden: boolean;
  /** since when the page is away */
  gone: number;
  /** the others know about it */
  away: boolean;
  second: number;
  sent: number;
  /** what they won this evening; it goes with them, like everything here */
  points: number;
}
interface Photo { id: string; seat: number; bytes: Uint8Array<ArrayBuffer> }
interface Game {
  /** tells a new game from news of the same one */
  no: number;
  id: keyof typeof GAMES;
  phase: "ready" | "play" | "show";
  ends: number;
  in: number[];
  seek: number[];
  score: Record<number, number>;
  threw: Record<number, number>;
  struck: Record<number, number>;
  /** sled: the same course for everybody, when it began, and where each one is on it */
  seed: number;
  began: number;
  sleds: Record<number, number[]>;
  /** who: the questions, the one being asked, who voted for whom, and what came out */
  asks: string[];
  ask: number;
  votes: Record<number, number>;
  told: { text: string; who: number[] }[];
  /** a game of the club, with its own rules */
  club: Play | null;
}
interface Cup { list: string[]; at: number; points: Record<number, number>; phase: "wheel" | "play" | "rest" | "podium"; next: number }
interface Room {
  code: string;
  /** a trial, not the room of a gift */
  free: boolean;
  /** a trial with two inside ends then; 0 until there are two, and for a gift */
  ends: number;
  game: Game | null;
  games: number;
  /** who was found first seeks in the next round */
  next: number;
  snapAt: number;
  /** a trial shows the club and one of its games */
  tasted: boolean;
  /** the wheel is turning, and has already chosen */
  wheel: { id: Game["id"]; at: number } | null;
  cup: Cup | null;
  seats: Seat[];
  photos: Photo[];
  touchedAt: number;
  activeAt: number;
  timer: ReturnType<typeof setInterval> | null;
}

const g = globalThis as unknown as { __lamourFriendRooms?: Map<string, Room>; __lamourTrialsOver?: Map<string, number> };
const rooms: Map<string, Room> = (g.__lamourFriendRooms ??= new Map<string, Room>());
const trialsOver: Map<string, number> = (g.__lamourTrialsOver ??= new Map<string, number>());

const event = (name: string, data: unknown) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
const tell = (room: Room, chunk: string, but?: Seat) => { for (const s of room.seats) if (s !== but) s.line?.send(chunk); };
const present = (s: Seat) => ({ n: s.n, who: s.who, at: s.at, points: s.points, ...(s.away && { away: true }) });

function closeRoom(room: Room) {
  rooms.delete(room.code);
  if (room.timer) clearInterval(room.timer);
  for (const s of room.seats) s.line?.close();
}

const trialLeft = (room: Room) => (room.ends ? { left: Math.max(0, room.ends - Date.now()) } : {});
/** true when the free time was up, and the room is closed for everybody in it */
function endTrial(room: Room, now: number): boolean {
  if (!room.ends || now < room.ends) return false;
  trialsOver.set(room.code, now);
  tell(room, event("err", { type: "trial-over" }));
  closeRoom(room);
  return true;
}

function leave(room: Room, seat: Seat) {
  room.seats = room.seats.filter((s) => s !== seat);
  room.touchedAt = Date.now();
  tell(room, event("left", { n: seat.n }));
  quitGame(room, seat);
  if (room.game) delete room.game.score[seat.n]; // the seat may be somebody else's in a moment
}

function quitGame(room: Room, seat: Seat) {
  const game = room.game;
  if (!game?.in.includes(seat.n)) return;
  game.in = game.in.filter((n) => n !== seat.n);
  game.seek = game.seek.filter((n) => n !== seat.n);
  if (game.id === "year") return;
  if (game.club) clubLeave(game.club, seat.n, Date.now());
  if (game.in.length < (ALONE.includes(game.id) && (!game.club || game.club.alone) ? 1 : 2)) return endGame(room, "left");
  if (game.id === "hide" && !game.seek.length) game.seek = [oneOf(game.in)];
  if (game.id === "hide" && !hidden(game).length) return endGame(room, "done");
  if (game.phase === "play") {
    for (const [by, to] of Object.entries(game.votes)) if (+by === seat.n || to === seat.n) delete game.votes[+by];
    delete game.sleds[seat.n];
    if (game.id === "sled") allDown(game, Date.now());
    if (game.id === "who" && allVoted(game)) return showVotes(room, game, Date.now());
  }
  tell(room, event("game", gameState(game)));
}

/* ---------- games ---------- */
const oneOf = (list: number[]) => list[Math.floor(Math.random() * list.length)];
const hidden = (game: Game) => game.in.filter((n) => !game.seek.includes(n));
/** Time is sent as what is left of it: the clocks of five phones do not agree. */
const gameState = ({ no, id, phase, ends, in: people, seek, score, seed, sleds, asks, ask, votes, club }: Game) => ({
  no, id, phase, left: Math.max(0, ends - Date.now()), in: people, seek, score,
  ...(id === "sled" && { seed, sleds }),
  // before the answer is shown only who voted, not for whom
  ...(id === "who" && { round: ask + 1, of: asks.length, ask: phase === "ready" ? "" : asks[ask], voted: Object.keys(votes).map(Number), votes: phase === "show" ? votes : {} }),
  ...(club && { club: clubView(club, Date.now()) }),
});
const some = (list: readonly string[], k: number) => list.map((v) => ({ v, at: Math.random() })).sort((a, b) => a.at - b.at).slice(0, k).map(({ v }) => v);

function startGame(room: Room, id: Game["id"], now: number): string | null {
  if (room.game) return "game-on";
  if (now - room.snapAt < SNAP_MS || room.wheel) return "wait";
  if (isClub(id) && room.free && room.tasted) return "gift-only";
  const people = room.seats.filter((s) => s.who && s.line).map((s) => s.n).sort((a, b) => a - b);
  if (people.length < (ALONE.includes(id) ? 1 : 2)) return "alone";
  const seek = id === "hide" ? [people.includes(room.next) ? room.next : oneOf(people)] : [];
  room.next = 0;
  if (isClub(id)) room.tasted = true;
  room.game = { no: ++room.games, id, phase: "ready", ends: now + GAMES[id].ready, in: people, seek, score: Object.fromEntries(people.map((n) => [n, 0])), threw: {}, struck: {},
    seed: 1 + Math.floor(Math.random() * 1e6), began: 0, sleds: {}, asks: id === "who" ? some(WHO_QUESTIONS, WHO_ROUNDS) : [], ask: 0, votes: {}, told: [], club: isClub(id) ? newPlay(id, people) : null };
  tell(room, event("game", gameState(room.game)));
  return null;
}

/** done: the time is up or everybody is found; stop: a friend ended it; left: too few stayed */
function endGame(room: Room, why: "done" | "stop" | "left") {
  const game = room.game;
  if (!game) return;
  room.game = null;
  const order = why === "done" && game.in.length > 1 ? placesOf(game) : [], score = game.club?.score ?? game.score;
  const got = gains(order, (n) => game.id === "hide" || CLUB_OUT.includes(game.id) || score[n] > 0);
  const cup = room.cup, last = cup ? cup.at === cup.list.length - 1 : false;
  if (last) for (const n of Object.keys(got)) got[+n] *= 2; // the cup's last game counts double, on the evening's board too
  for (const s of room.seats) s.points += got[s.n] ?? 0;
  if (cup && why === "done") {
    for (const s of room.seats) if (got[s.n]) cup.points[s.n] = (cup.points[s.n] ?? 0) + got[s.n];
    cup.at++;
    cup.phase = last ? "podium" : "rest";
    cup.next = Date.now() + (last ? CUP_PODIUM_MS : CUP_REST_MS);
  }
  tell(room, event("over", { no: game.no, id: game.id, why, in: game.in, seek: game.seek, score, places: order, got, board: board(room), ...(game.id === "who" && { told: game.told }) }));
  if (cup) { if (why !== "done") room.cup = null; tell(room, event("cup", cupState(room))); }
}

const board = (room: Room) => Object.fromEntries(room.seats.map((s) => [s.n, s.points]));
/** Who won, equals together. The ceremony and «who is it?» have no winner. */
function placesOf(game: Game): number[][] {
  if (game.club) return clubPlaces(game.club);
  if (game.id === "snow") return places(game.in, (n) => game.score[n] ?? 0);
  if (game.id === "sled") return places(game.in, (n) => -(game.score[n] || Infinity));
  if (game.id === "hide") return places(game.in, (n) => (game.seek.includes(n) ? game.score[n] ?? 0 : 1_000));
  return [];
}

/* ---------- the wheel of luck and the evening's cup ---------- */
const cupState = (room: Room) => (room.cup ? { list: room.cup.list, at: room.cup.at, points: room.cup.points, phase: room.cup.phase, left: Math.max(0, room.cup.next - Date.now()) } : null);
const here = (room: Room) => room.seats.filter((s) => s.who && s.line).length;
function turnWheel(room: Room, now: number, id?: Game["id"]): string | null {
  if (room.game) return "game-on";
  if (room.wheel || now - room.snapAt < SNAP_MS) return "wait";
  if (room.free && room.tasted) return "gift-only";
  const all: Game["id"][] = [...(room.free ? [] : ["snow", "sled"] as const), ...CLUB_IDS], list = here(room) < 2 ? all.filter((k) => ALONE.includes(k)) : all;
  const chosen = id ?? list[Math.floor(Math.random() * list.length)];
  room.wheel = { id: chosen, at: now + WHEEL_MS };
  tell(room, event("wheel", { id: chosen, ms: WHEEL_MS }));
  return null;
}
function startCup(room: Room, now: number): string | null {
  if (room.cup) return "cup-on";
  if (room.game) return "game-on";
  if (room.free) return "gift-only";
  if (here(room) < 2) return "alone";
  if (room.wheel || now - room.snapAt < SNAP_MS) return "wait";
  room.cup = { list: cupList(["snow", "sled"]), at: 0, points: {}, phase: "rest", next: now + 4_000 };
  tell(room, event("cup", cupState(room)));
  return null;
}
function endCup(room: Room) { room.cup = null; tell(room, event("cup", null)); }
function eveningTime(room: Room, now: number) {
  const wheel = room.wheel, cup = room.cup;
  if (wheel && now >= wheel.at) {
    room.wheel = null;
    if (cup) cup.phase = "play";
    if (startGame(room, wheel.id, now) && cup) return endCup(room); // the others left meanwhile
    return;
  }
  if (!cup || wheel || room.game || now < cup.next) return;
  if (cup.phase === "podium") {
    endCup(room);
    if (here(room)) takeSnap(room, room.seats.find((s) => s.who && s.line)!.n, now); // everybody together, to keep
  } else if (cup.phase === "rest" && now - room.snapAt >= SNAP_MS) {
    if (here(room) < 2) return endCup(room);
    cup.phase = "wheel";
    turnWheel(room, now, cup.list[cup.at] as Game["id"]);
    tell(room, event("cup", cupState(room)));
  }
}
function takeSnap(room: Room, by: number, now: number) {
  room.snapAt = now;
  // everybody, the one who asked too, so all count down together
  tell(room, event("snap", { n: by, order: room.seats.filter((s) => s.who && s.line).map((s) => s.n).sort((a, b) => a - b) }));
}

/** what the rules of the club decided since the last time, to those who may know it */
function clubNews(room: Room, game: Game, play: Play) {
  if (play.done) return endGame(room, "done");
  if (play.news.length) { const list = play.news; play.news = []; tell(room, event("club", { no: game.no, list })); }
  if (!play.changed) return;
  play.changed = false;
  tell(room, event("game", gameState(game)));
  for (const s of room.seats) secretTo(room, s);
}
function secretTo(room: Room, seat: Seat) {
  const game = room.game, secret = game?.club && game.in.includes(seat.n) ? clubSecret(game.club, seat.n) : null;
  if (secret) seat.line?.send(event("secret", { no: game!.no, ...secret }));
}

/** The first one down gives the others a little time, the last one a moment to cheer. */
function allDown(game: Game, now: number) {
  const down = game.in.filter((n) => game.score[n]).length;
  if (down) game.ends = Math.min(game.ends, now + (down === game.in.length ? SLED_CHEER_MS : SLED_LAST_MS));
}
const allVoted = (game: Game) => game.in.every((n) => game.votes[n]);
function showVotes(room: Room, game: Game, now: number) {
  const got = new Map<number, number>();
  for (const to of Object.values(game.votes)) got.set(to, (got.get(to) ?? 0) + 1);
  const most = Math.max(0, ...got.values());
  for (const [n, k] of got) game.score[n] = (game.score[n] ?? 0) + k;
  if (most) game.told.push({ text: game.asks[game.ask], who: [...got].filter(([, k]) => k === most).map(([n]) => n).sort((a, b) => a - b) });
  game.phase = "show";
  game.ends = now + WHO_SHOW_MS;
  tell(room, event("game", gameState(game)));
}

function gameTime(room: Room, now: number) {
  const game = room.game, play = game?.club;
  if (game && play && game.phase === "play") {
    clubStep(play, now, Object.fromEntries(room.seats.map((s) => [s.n, s.at])));
    if (now >= game.ends) play.done = true;
    return clubNews(room, game, play);
  }
  if (!game || now < game.ends) return;
  if (play) { game.phase = "play"; game.began = now; game.ends = now + GAMES[game.id].play; clubBegin(play, now); play.changed = true; return clubNews(room, game, play); }
  if (game.id === "who" && game.phase === "play") return showVotes(room, game, now);
  if (game.id === "who" && game.phase === "show" && game.ask + 1 < game.asks.length) { game.ask++; game.votes = {}; }
  else if (game.phase !== "ready" || !GAMES[game.id].play) return endGame(room, "done");
  game.phase = "play";
  game.began = now;
  game.ends = now + GAMES[game.id].play;
  tell(room, event("game", gameState(game)));
}

const looking = (s: Seat) => Boolean(s.line && !s.hidden);

/** the free minutes run from the moment two friends are really there */
function startTrial(room: Room, now: number) {
  if (!room.free || room.ends || room.seats.filter((s) => s.who && looking(s)).length < 2) return;
  room.ends = now + FREE_ROOM_MS;
  tell(room, event("trial", trialLeft(room)));
}

/** a seat is taken from a page whose line may still be open: it hears why */
function sendOff(room: Room, seat: Seat, why: string) {
  const line = seat.line;
  leave(room, seat);
  line?.send(event("err", { type: why }));
  line?.close();
}

const apart = (a: Seat, b: Seat) => (a.at && b.at ? Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z) : Infinity);

/** Those whose page is away: first the others hear of it, then the game goes on, at last the seat is free. */
function lookAway(room: Room, now: number) {
  for (const s of [...room.seats]) {
    if (looking(s)) continue;
    const gone = now - s.gone;
    if (gone > SEAT_HOLD_MS) { sendOff(room, s, "asleep"); continue; }
    if (gone > AWAY_MS && s.who && !s.away) { s.away = true; tell(room, event("away", { n: s.n, away: true })); }
    if (gone > GAME_HOLD_MS) quitGame(room, s);
  }
}

/** the seat a full room can give to whoever stands at the door */
const spare = (room: Room, now: number) =>
  room.seats.filter((s) => (s.line ? s.hidden && now - s.gone > HIDDEN_GIVE_MS : !s.who || now - s.gone > SEAT_GIVE_MS)).sort((a, b) => Number(!!a.who) - Number(!!b.who) || a.gone - b.gone).at(0);

function prune(now = Date.now()) {
  for (const [code, at] of trialsOver) if (now - at > TRIAL_OVER_MS) trialsOver.delete(code);
  for (const room of [...rooms.values()]) {
    lookAway(room, now);
    const empty = room.seats.length === 0;
    if ((empty && now - room.touchedAt > EMPTY_ROOM_MS) || now - room.activeAt > QUIET_ROOM_MS) closeRoom(room);
  }
}

/** Runs only while somebody is connected. */
function beat(room: Room) {
  const moved = room.seats.filter((s) => s.moved && s.at);
  if (moved.length) {
    tell(room, `data: ${JSON.stringify(moved.map((s) => [s.n, s.at!.x, s.at!.z, s.at!.h, s.at!.s]))}\n\n`);
    for (const s of moved) s.moved = false;
  }
  const now = Date.now();
  if (endTrial(room, now)) return;
  lookAway(room, now);
  gameTime(room, now);
  eveningTime(room, now);
  if (!room.seats.some((s) => s.line) && room.timer) { clearInterval(room.timer); room.timer = null; }
}

const refusal = (type: string) =>
  new Response(event("err", { type }), { status: 200, headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });

export async function GET(req: Request) {
  prune();
  const url = new URL(req.url);
  const code = url.searchParams.get("room") || "";
  if (!ROOM_CODE_RE.test(code)) return Response.json({ error: "invalid-params" }, { status: 400 });

  const photoId = url.searchParams.get("photo");
  if (photoId !== null) {
    const photo = rooms.get(code)?.photos.find((p) => p.id === photoId);
    if (!photo) return Response.json({ error: "not-found" }, { status: 404 });
    return new Response(photo.bytes, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
  }

  const giftHere = () => giftOfRoom(code).catch(async (err) => { await logError("Friends' room, looking for its gift:", err); return undefined; });
  // asked before the walls are hung: whose palace is it
  if (url.searchParams.get("about") !== null) {
    if (await isRateLimited(req, "friend-room-about", 120, 10 * 60_000, clientIp(req))) return Response.json(TOO_MANY, { status: 429 });
    const gift = await giftHere(), room = rooms.get(code), full = room && room.seats.length >= SEATS && !spare(room, Date.now()); // the page at the door asks this until a seat is free
    return Response.json({ gift: gift ? roomView(gift) : null, minutes: gift === null ? FREE_ROOM_MINUTES : 0, ...(full && { full }) }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const cid = url.searchParams.get("cid") || "";
  if (!CID_RE.test(cid)) return Response.json({ error: "invalid-params" }, { status: 400 });
  const known = () => rooms.get(code)?.seats.find((s) => s.cid === cid);
  if (!known() && (await isRateLimited(req, "friend-room", JOINS_PER_ADDRESS, 10 * 60_000, clientIp(req)))) return refusal("too-many");

  // when the store does not answer nobody is hurried out
  const free = rooms.get(code)?.free ?? (await giftHere()) === null;
  if (free && trialsOver.has(code)) return refusal("trial-over");

  // from here to the seat being taken nothing waits, so two requests cannot both get the last one
  const now = Date.now();
  let room = rooms.get(code);
  if (room && endTrial(room, now)) return refusal("trial-over"); // nobody was there to end it
  if (!room) {
    if (rooms.size >= MAX_ROOMS) return refusal("busy");
    room = { code, free, ends: 0, game: null, games: 0, next: 0, snapAt: 0, tasted: false, wheel: null, cup: null, seats: [], photos: [], touchedAt: now, activeAt: now, timer: null };
    rooms.set(code, room);
  }
  let seat = known();
  if (!seat) {
    // a seat kept for somebody who dropped out is given on only when no other is free
    if (room.seats.length >= SEATS) {
      const away = spare(room, now);
      if (!away) return refusal("room-full");
      sendOff(room, away, "room-full");
    }
    const n = [1, 2, 3, 4, 5].find((k) => !room.seats.some((s) => s.n === k))!;
    seat = { n, cid, who: null, at: null, moved: false, line: null, hidden: false, gone: now, away: false, second: 0, sent: 0, points: 0 };
    room.seats.push(seat);
  }
  const here = room, mine = seat;
  here.touchedAt = here.activeAt = now;
  gameTime(here, now); // nobody was there to end it

  const encoder = new TextEncoder();
  let line: Seat["line"] = null;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const ping = setInterval(() => send("data: []\n\n"), 15_000); // the page can hear this one, so it notices a dead line
      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(ping);
        try { controller.close(); } catch {}
        if (mine.line === line) { mine.line = null; if (!mine.hidden) mine.gone = Date.now(); here.touchedAt = Date.now(); }
      };
      const send = (text: string) => {
        if (closed) return;
        if (-(controller.desiredSize ?? 0) > PAGE_WAITING) return close(); // a page that stopped reading; it comes back by itself
        try { controller.enqueue(encoder.encode(text)); } catch { close(); }
      };
      line = { send, close };
      const before = mine.line;
      mine.line = line;
      mine.hidden = false;
      before?.send(event("moved", {})); // the same page opened twice: the older one stops instead of taking the seat back
      before?.close();
      if (mine.away) { mine.away = false; tell(here, event("away", { n: mine.n, away: false }), mine); }
      send(event("ready", { n: mine.n, seats: SEATS, people: here.seats.filter((s) => s !== mine && s.who).map(present), photos: here.photos.map(({ id, seat: by }) => ({ id, n: by })), game: here.game && gameState(here.game), points: mine.points, cup: cupState(here), ...trialLeft(here) }));
      secretTo(here, mine);
      here.timer ??= setInterval(() => beat(here), TICK_MS);
      req.signal.addEventListener("abort", close, { once: true });
      if (req.signal.aborted) close();
    },
    cancel() { line?.close(); },
  }, new ByteLengthQueuingStrategy({ highWaterMark: 0 }));

  return new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
}

const index = (v: unknown, limit: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < limit ? (v as number) : null);
const within = (v: unknown, limit: number) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= limit ? Math.round(v * 1000) / 1000 : null);

function whoOf(m: Record<string, unknown>): Who | null {
  const name = words(m.name, 16), sex = m.sex === "m" || m.sex === "f" ? m.sex : null;
  const l = (m.look && typeof m.look === "object" ? m.look : {}) as Record<string, unknown>;
  const skin = index(l.skin, 5), hair = index(l.hair, 5), style = index(l.style, 4), wear = index(l.wear, sex === "f" ? 8 : 6);
  if (!name || !sex || skin === null || hair === null || style === null || wear === null) return null;
  return { name, sex, look: { skin, hair, style, wear } };
}

function jpegOf(v: unknown): Uint8Array<ArrayBuffer> | null {
  if (typeof v !== "string" || !v.startsWith("data:image/jpeg;base64,") || v.length > PHOTO_BYTES * 1.4) return null;
  const bytes = new Uint8Array(Buffer.from(v.slice(23), "base64"));
  return bytes.length > 100 && bytes.length <= PHOTO_BYTES && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? bytes : null;
}

export async function POST(req: Request) {
  const csrf = await refuseCrossSite(req);
  if (csrf) return csrf;
  let body: { room?: unknown; cid?: unknown; msg?: unknown } | null;
  try {
    body = (await readJson(req, MAX_POST_BYTES)) as typeof body;
  } catch (err) {
    return bodyErrorResponse(err) ?? Response.json({ error: "invalid-body" }, { status: 400 });
  }
  const bad = () => Response.json({ error: "invalid-params" }, { status: 400 });
  if (!body || typeof body.msg !== "object" || !body.msg || typeof body.room !== "string" || typeof body.cid !== "string") return bad();
  const room = rooms.get(body.room), seat = room?.seats.find((s) => s.cid === body.cid);
  if (!room || !seat) return Response.json({ error: "not-connected" }, { status: 404 });

  const now = Date.now(), second = Math.floor(now / 1000);
  if (seat.second !== second) { seat.second = second; seat.sent = 0; }
  if (++seat.sent > MESSAGES_PER_SECOND) return Response.json({ error: "too-many" }, { status: 429 });

  const m = body.msg as Record<string, unknown>;
  if (m.t === "bye") { seat.line?.close(); leave(room, seat); return Response.json({ ok: true }); }
  if (m.t === "who") {
    const who = whoOf(m);
    if (!who) return bad();
    // the same friend in another browser: the one who was left behind does not stand beside them
    for (const s of [...room.seats]) if (s !== seat && !s.line && s.who?.name === who.name) { seat.points += s.points; leave(room, s); }
    seat.who = who;
    room.activeAt = now;
    tell(room, event("who", present(seat)), seat);
    startTrial(room, now);
    const game = room.game;
    if (game && game.id !== "year" && !game.in.includes(seat.n) && (!game.club || CLUB_OPEN.includes(game.id))) { // whoever comes in the middle plays along: with snow, on a sled, with a vote, or helping to seek
      game.in.push(seat.n);
      game.score[seat.n] ??= 0;
      if (game.club) clubJoin(game.club, seat.n);
      if (game.id === "hide") game.seek.push(seat.n);
      tell(room, event("game", gameState(game)));
    }
    return Response.json({ ok: true });
  }
  if (m.t === "hide" || m.t === "show") {
    if (m.t === "hide" && looking(seat)) { seat.hidden = true; seat.gone = now; }
    if (m.t === "show") {
      seat.hidden = false;
      if (seat.away && seat.line) { seat.away = false; tell(room, event("away", { n: seat.n, away: false }), seat); }
      startTrial(room, now);
    }
    return Response.json({ ok: true });
  }
  if (!seat.who) return bad(); // first a name, then everything else

  if (m.t === "st") {
    const x = within(m.x, 200), z = within(m.z, 200), h = within(m.h, 100), s = within(m.s, 20), q = within(m.q, 999);
    if (x === null || z === null || h === null || s === null) return bad();
    seat.at = { x, z, h, s, ...(q !== null && { q }) };
    seat.moved = true;
  } else if (m.t === "act") {
    if (!ACTS.includes(m.id as string)) return bad();
    tell(room, event("act", { n: seat.n, id: m.id }), seat);
  } else if (m.t === "chat") {
    const text = words(m.text, 80);
    if (!text) return bad();
    tell(room, event("chat", { n: seat.n, text }), seat);
  } else if (m.t === "game") {
    if (typeof m.id !== "string" || !Object.hasOwn(GAMES, m.id)) return bad();
    const why = room.cup ? "cup-on" : startGame(room, m.id as Game["id"], now);
    if (why) return Response.json({ error: why }, { status: 409 });
  } else if (m.t === "wheel" || m.t === "cup") {
    const why = m.t === "cup" ? startCup(room, now) : room.cup ? "cup-on" : turnWheel(room, now);
    if (why) return Response.json({ error: why }, { status: 409 });
  } else if (m.t === "cup-x") {
    room.wheel = null;
    if (room.game) endGame(room, "stop"); else if (room.cup) endCup(room);
  } else if (m.t === "c") { // a move in a game of the club
    const game = room.game;
    const moves = Array.isArray(m.list) ? (m.list.slice(0, 12) as unknown[]).filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === "object") : [m]; // a slow line brings several at once
    if (!game?.club || game.phase !== "play" || !moves.map((v) => clubHear(game.club!, seat.n, v, now)).some(Boolean)) return Response.json({ error: "not-now" }, { status: 409 });
    clubNews(room, game, game.club);
  } else if (m.t === "game-x") {
    if (room.game?.id === "year") return bad(); // half a minute, and everybody stands in it
    endGame(room, "stop");
  } else if (m.t === "sled") {
    const s = within(m.s, 420), lat = within(m.lat, 6), up = within(m.up, 9);
    if (s === null || lat === null || up === null) return bad();
    const game = room.game;
    if (game?.id !== "sled" || game.phase !== "play" || !game.in.includes(seat.n) || s > 10 + (SLED_SPEED * (now - game.began)) / 1000) return Response.json({ error: "not-now" }, { status: 409 });
    game.sleds[seat.n] = [s, lat, up];
    tell(room, event("sled", { n: seat.n, at: [s, lat, up] }), seat);
    if (s >= SLED_END && !game.score[seat.n]) { // the time it took; nobody can be down twice
      game.score[seat.n] = Math.max(1, now - game.began);
      allDown(game, now);
      tell(room, event("game", gameState(game)));
    }
  } else if (m.t === "vote") {
    const game = room.game;
    if (game?.id !== "who" || game.phase !== "play" || !game.in.includes(seat.n) || m.round !== game.ask + 1) return Response.json({ error: "not-now" }, { status: 409 });
    if (!game.in.includes(m.to as number)) return bad();
    game.votes[seat.n] = m.to as number; // may be changed until everybody voted
    if (allVoted(game)) showVotes(room, game, now); else tell(room, event("game", gameState(game)));
  } else if (m.t === "throw") {
    const at = [within(m.x, 200), within(m.y, 60), within(m.z, 200), within(m.vx, 25), within(m.vy, 25), within(m.vz, 25)];
    if (at.includes(null)) return bad();
    const game = room.game;
    if (game?.id !== "snow" || game.phase !== "play" || now - (game.threw[seat.n] ?? 0) < THROW_EVERY_MS) return Response.json({ error: "not-now" }, { status: 409 });
    game.threw[seat.n] = now;
    tell(room, event("throw", { n: seat.n, at }), seat);
  } else if (m.t === "hit" || m.t === "found") {
    const game = room.game, other = room.seats.find((s) => s.n === m.to);
    if (!other || other === seat) return bad();
    const no = () => Response.json({ error: "not-now" }, { status: 409 });
    if (!game || game.phase !== "play" || !game.in.includes(seat.n) || !game.in.includes(other.n)) return no();
    if (m.t === "hit") {
      if (game.id !== "snow" || now - (game.threw[seat.n] ?? 0) > 4_000 || now - (game.struck[other.n] ?? 0) < STRUCK_MS || apart(seat, other) > THROW_REACH) return no();
      game.struck[other.n] = now;
      tell(room, event("hit", { n: seat.n, to: other.n, score: ++game.score[seat.n] }));
    } else {
      if (game.id !== "hide" || !game.seek.includes(seat.n) || game.seek.includes(other.n) || apart(seat, other) > FIND_REACH) return no();
      if (game.seek.length === 1) room.next = other.n;
      game.seek.push(other.n);
      game.score[seat.n] = (game.score[seat.n] ?? 0) + 1;
      tell(room, event("found", { n: seat.n, to: other.n }));
      if (!hidden(game).length) endGame(room, "done");
    }
  } else if (m.t === "snap") {
    if (room.game) return Response.json({ error: "game-on" }, { status: 409 });
    if (room.wheel || room.cup) return Response.json({ error: "cup-on" }, { status: 409 });
    takeSnap(room, seat.n, now);
  } else if (m.t === "photo") {
    const bytes = jpegOf(m.d);
    if (!bytes) return bad();
    let all = bytes.length;
    for (const r of rooms.values()) for (const p of r.photos) all += p.bytes.length;
    if (room.photos.length >= MAX_PHOTOS || all > ALL_PHOTO_BYTES) return Response.json({ error: "wall-full" }, { status: 409 });
    const photo = { id: crypto.randomUUID().slice(0, 13), seat: seat.n, bytes };
    room.photos.push(photo);
    tell(room, event("photo", { id: photo.id, n: seat.n }));
  } else if (m.t === "photo-x") {
    // friends: anybody may take a picture down
    if (!room.photos.some((p) => p.id === m.id)) return bad();
    room.photos = room.photos.filter((p) => p.id !== m.id);
    tell(room, event("photo-x", { id: m.id }));
  } else return bad();
  room.activeAt = now;
  return Response.json({ ok: true });
}
