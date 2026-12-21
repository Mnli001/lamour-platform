import { refuseCrossSite } from "@/lib/csrf";

export const dynamic = "force-dynamic";

type Role = "host" | "guest";

interface PeerSlot {
  cid: string;
  send: (chunk: string) => void;
  close: () => void;
}

interface Room {
  id: string;
  host: PeerSlot | null;
  guest: PeerSlot | null;
  touchedAt: number;
}

const ROOM_RE = /^lamour-(2d|3d)-[a-z0-9-]{1,40}-[A-Za-z0-9]{4,8}$/;
const CID_RE = /^[a-z0-9]{6,32}$/i;
const MAX_ROOMS = 500;
const ROOM_IDLE_MS = 15 * 60_000;
const MAX_POST_BYTES = 32 * 1024;

const g = globalThis as unknown as { __lamourMpRooms?: Map<string, Room> };
const rooms: Map<string, Room> = (g.__lamourMpRooms ??= new Map<string, Room>());

function pruneRooms(now = Date.now()) {
  for (const [id, r] of rooms) {
    if ((!r.host && !r.guest) || now - r.touchedAt > ROOM_IDLE_MS) {
      try { r.host?.close(); } catch {}
      try { r.guest?.close(); } catch {}
      rooms.delete(id);
    }
  }
  if (rooms.size > MAX_ROOMS) {
    const oldest = [...rooms.values()].sort((a, b) => a.touchedAt - b.touchedAt);
    for (let i = 0; i < oldest.length - MAX_ROOMS; i++) {
      const r = oldest[i];
      try { r.host?.close(); } catch {}
      try { r.guest?.close(); } catch {}
      rooms.delete(r.id);
    }
  }
}

/**
 * Same-origin SSE stream for 2-player museum rooms (host + guest).
 * Replaces fragile WebRTC P2P/TURN so Mac Safari <-> iPhone 4G/5G connects reliably in <300ms for 0₮.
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

  let room = rooms.get(roomId);
  const sseError = (type: string) =>
    new Response(`event: err\ndata: ${JSON.stringify({ type })}\n\n`, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  if (role === "guest") {
    if (!room || !room.host) {
      return sseError("peer-unavailable");
    }
    if (room.guest && room.guest.cid !== cid) {
      return sseError("room-full");
    }
  } else {
    if (!room) {
      room = { id: roomId, host: null, guest: null, touchedAt: Date.now() };
      rooms.set(roomId, room);
    }
  }

  const encoder = new TextEncoder();
  let closed = false;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let slot: PeerSlot | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const safeSend = (text: string) => {
        if (closed) return;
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
        try { controller.close(); } catch {}
        const cur = rooms.get(roomId);
        if (cur && cur[role] === slot) {
          cur[role] = null;
          cur.touchedAt = Date.now();
          const other: Role = role === "host" ? "guest" : "host";
          // Only notify partner if this client truly left (not replaced by same cid reconnect)
          cur[other]?.send(`event: left\ndata: {"role":"${role}"}\n\n`);
          if (!cur.host && !cur.guest) rooms.delete(roomId);
        }
      };

      slot = { cid, send: safeSend, close: cleanup };
      const prev = room![role];
      room![role] = slot;
      room!.touchedAt = Date.now();
      if (prev && prev !== slot) {
        try { prev.close(); } catch {}
      }

      safeSend(`event: ready\ndata: {"room":"${roomId}","role":"${role}"}\n\n`);

      // If both host and guest are present, immediately signal "joined" to both sides.
      if (room!.host && room!.guest) {
        room!.host.send(`event: joined\ndata: {"ok":true}\n\n`);
        room!.guest.send(`event: joined\ndata: {"ok":true}\n\n`);
      }

      pingTimer = setInterval(() => {
        safeSend(": ping\n\n");
      }, 15_000);

      req.signal.addEventListener("abort", cleanup, { once: true });
    },
    cancel() {
      if (slot) slot.close();
    },
  });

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

  const cl = Number(req.headers.get("content-length") || "0");
  if (cl > MAX_POST_BYTES) {
    return Response.json({ error: "payload-too-large" }, { status: 413 });
  }

  const raw = await req.text().catch(() => "");
  if (!raw || raw.length > MAX_POST_BYTES) {
    return Response.json({ error: "invalid-body" }, { status: 400 });
  }

  let body: { room?: string; from?: Role; cid?: string; msg?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "invalid-json" }, { status: 400 });
  }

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
  room.touchedAt = Date.now();
  const target: Role = from === "host" ? "guest" : "host";
  const peer = room[target];
  if (peer) {
    peer.send(`data: ${JSON.stringify(body.msg)}\n\n`);
  }
  return Response.json({ ok: true });
}
