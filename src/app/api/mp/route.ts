import { refuseCrossSite } from "@/lib/csrf";
import { bodyErrorResponse, readJson } from "@/lib/http";
import { clientIp, isRateLimited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Role = "host" | "guest";

interface PeerSlot {
  cid: string;
  send: (chunk: string) => void;
  /** Bytes sent to this page that have not left the server yet. */
  waiting: () => number;
  close: () => void;
}

interface Room {
  id: string;
  /** The page that opened the room. The host's seat is its own for as long as the room exists. */
  hostCid: string;
  hostIp: string;
  host: PeerSlot | null;
  guest: PeerSlot | null;
  /** The guest who dropped out last: a returning one, kept a seat until `until`. */
  lastGuest: { cid: string; ip: string; until: number } | null;
  touchedAt: number;
}

const ROOM_RE = /^lamour-(2d|3d)-[a-z0-9-]{1,40}-[A-Za-z0-9]{4,8}$/;
const CID_RE = /^[a-z0-9]{6,32}$/i;
const MAX_ROOMS = 500;
const ROOM_IDLE_MS = 15 * 60_000;
/** A room both people dropped out of waits this long for them (a tunnel, a look at another app). */
const EMPTY_ROOM_MS = 2 * 60_000;
/** The guest's seat waits this long for the same page or address; then the code works for anyone again. */
const GUEST_HOLD_MS = 30_000;
/** Rooms opened, and codes tried, by one address in 10 minutes. Many phones can share one address. */
const TRIES_PER_ADDRESS = 40;
const MAX_POST_BYTES = 32 * 1024;
/*
 * Messages for a page that stopped reading are kept in memory. A song sent to a slow phone is up to 15 MB of
 * them, so one page may have that much waiting. Once all pages together have ALL_WAITING, each may only have
 * SMALL_WAITING. Past its limit a page's connection is dropped (it reconnects by itself), so nobody can fill
 * the server's memory.
 */
const PAGE_WAITING = 20 * 1024 * 1024;
const ALL_WAITING = 64 * 1024 * 1024;
const SMALL_WAITING = 64 * 1024;

const g = globalThis as unknown as { __lamourMpRooms?: Map<string, Room> };
const rooms: Map<string, Room> = (g.__lamourMpRooms ??= new Map<string, Room>());

function pruneRooms(now = Date.now()) {
  for (const [id, r] of rooms) {
    const quiet = now - r.touchedAt;
    if (quiet > ROOM_IDLE_MS || (!r.host && !r.guest && quiet > EMPTY_ROOM_MS)) {
      rooms.delete(id);
      try { r.host?.close(); } catch {}
      try { r.guest?.close(); } catch {}
    }
  }
}

function allWaiting(): number {
  let bytes = 0;
  for (const r of rooms.values()) bytes += (r.host?.waiting() ?? 0) + (r.guest?.waiting() ?? 0);
  return bytes;
}

/**
 * Same-origin SSE stream for 2-player museum rooms (host + guest).
 * Replaces fragile WebRTC P2P/TURN so Mac Safari <-> iPhone 4G/5G connects reliably in <300ms for 0₮.
 *
 * A room keeps its two people. A page that reconnects (same cid) always gets its seat back and is never
 * counted against a limit; anyone else is refused a seat that is taken or being kept. The refusals are
 * "host-taken", "room-full", "peer-unavailable" (no such room), "too-many" and "busy".
 */
export async function GET(req: Request) {
  pruneRooms();
  const url = new URL(req.url);
  const roomId = (url.searchParams.get("room") || "").trim();
  const role = url.searchParams.get("role") === "guest" ? "guest" : url.searchParams.get("role") === "host" ? "host" : null;
  const cid = (url.searchParams.get("cid") || "").trim();

  if (!ROOM_RE.test(roomId) || !role || !CID_RE.test(cid)) {
    return Response.json({ error: "invalid-params" }, { status: 400 });
  }

  const sseError = (type: string) =>
    new Response(`event: err\ndata: ${JSON.stringify({ type })}\n\n`, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });

  const ip = clientIp(req);
  const returning = (r: Room | undefined) => Boolean(r) && (role === "host" ? r!.hostCid : r!.guest?.cid ?? r!.lastGuest?.cid) === cid;
  // counted before looking, so past the limit nobody learns whether a code is right
  if (!returning(rooms.get(roomId)) && (await isRateLimited(req, `mp-${role}`, TRIES_PER_ADDRESS, 10 * 60_000))) return sseError("too-many");

  // from here to the seat being taken nothing waits, so two requests cannot both get it
  let room = rooms.get(roomId);
  if (role === "guest") {
    if (!room || (!room.host && !returning(room))) return sseError("peer-unavailable");
    const kept = room.lastGuest && room.lastGuest.until > Date.now() && room.lastGuest.ip !== ip;
    if ((room.guest || kept) && !returning(room)) return sseError("room-full");
  } else if (room) {
    if (!returning(room)) return sseError("host-taken");
  } else {
    // a full relay turns newcomers away; it never closes a room where someone waits or plays
    if (rooms.size >= MAX_ROOMS) return sseError("busy");
    if ([...rooms.values()].filter(r => r.hostIp === ip).length >= TRIES_PER_ADDRESS) return sseError("too-many");
    room = { id: roomId, hostCid: cid, hostIp: ip, host: null, guest: null, lastGuest: null, touchedAt: Date.now() };
    rooms.set(roomId, room);
  }
  const joined = room;

  const encoder = new TextEncoder();
  let closed = false;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let slot: PeerSlot | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const waiting = () => Math.max(0, -(controller.desiredSize ?? 0));
      const safeSend = (text: string) => {
        if (closed) return;
        const mine = waiting();
        if (mine > PAGE_WAITING || (mine > SMALL_WAITING && allWaiting() > ALL_WAITING)) return cleanup();
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          cleanup();
        }
      };

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
        try {
          // close() would keep what is still waiting until it is read; error() lets it go at once
          if (waiting()) controller.error(new DOMException("connection dropped", "AbortError"));
          else controller.close();
        } catch {}
        const cur = rooms.get(roomId);
        if (cur && cur[role] === slot) {
          cur[role] = null;
          cur.touchedAt = Date.now();
          if (role === "guest") cur.lastGuest = { cid, ip, until: cur.touchedAt + GUEST_HOLD_MS };
          const other: Role = role === "host" ? "guest" : "host";
          // Only notify partner if this client truly left (not replaced by same cid reconnect)
          cur[other]?.send(`event: left\ndata: {"role":"${role}"}\n\n`);
        }
      };

      slot = { cid, send: safeSend, waiting, close: cleanup };
      const prev = joined[role];
      joined[role] = slot;
      joined.touchedAt = Date.now();
      if (prev && prev !== slot) {
        try { prev.close(); } catch {}
      }

      safeSend(`event: ready\ndata: {"room":"${roomId}","role":"${role}"}\n\n`);

      // If both host and guest are present, immediately signal "joined" to both sides.
      if (joined.host && joined.guest) {
        joined.host.send(`event: joined\ndata: {"ok":true}\n\n`);
        joined.guest.send(`event: joined\ndata: {"ok":true}\n\n`);
      }

      pingTimer = setInterval(() => {
        safeSend(": ping\n\n");
      }, 15_000);

      req.signal.addEventListener("abort", cleanup, { once: true });
      if (req.signal.aborted) cleanup(); // gone while the limit was being checked
    },
    cancel() {
      if (slot) slot.close();
    },
  }, new ByteLengthQueuingStrategy({ highWaterMark: 0 }));

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

/** Relays a single multiplayer JSON message from host -> guest or guest -> host in RAM. */
export async function POST(req: Request) {
  const csrf = await refuseCrossSite(req);
  if (csrf) return csrf;

  let body: { room?: string; from?: Role; cid?: string; msg?: unknown } | null;
  try {
    body = (await readJson(req, MAX_POST_BYTES)) as typeof body;
  } catch (err) {
    return bodyErrorResponse(err) ?? Response.json({ error: "invalid-body" }, { status: 400 });
  }
  if (!body) return Response.json({ error: "invalid-body" }, { status: 400 });

  const roomId = String(body.room || "");
  const from: Role | null = body.from === "host" ? "host" : body.from === "guest" ? "guest" : null;
  const cid = String(body.cid || "");
  if (!ROOM_RE.test(roomId) || !from || !CID_RE.test(cid) || !body.msg || typeof body.msg !== "object") {
    return Response.json({ error: "invalid-params" }, { status: 400 });
  }

  const room = rooms.get(roomId);
  if (!room || room[from]?.cid !== cid) {
    return Response.json({ error: "not-connected" }, { status: 404 });
  }
  const target: Role = from === "host" ? "guest" : "host";
  const peer = room[target];
  if (peer) {
    room.touchedAt = Date.now(); // only a message someone receives keeps a room open
    peer.send(`data: ${JSON.stringify(body.msg)}\n\n`);
  }
  return Response.json({ ok: true });
}
