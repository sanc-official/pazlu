import { DurableObject } from "cloudflare:workers";

const VALID_CHARS = new Set(["nagi", "easy", "goro", "normal", "lulu", "hard"]);
const VALID_SPEEDS = new Set(["slow", "normal", "fast"]);

function sanitizeChar(v) {
  return VALID_CHARS.has(v) ? v : "nagi";
}

function sanitizeSpeed(v) {
  return VALID_SPEEDS.has(v) ? v : "normal";
}

function safeSend(ws, obj) {
  try {
    ws.send(JSON.stringify(obj));
  } catch (_) {}
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    if (url.pathname === "/health" || url.pathname === "/") {
      return new Response(
        JSON.stringify({ ok: true, service: "pazlu-match", protocol: "ws-v1" }),
        {
          status: 200,
          headers: { "Content-Type": "application/json", ...corsHeaders() }
        }
      );
    }

    if (url.pathname === "/ws") {
      if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket Upgrade", { status: 426, headers: corsHeaders() });
      }
      const id = env.MATCHMAKER.idFromName("global-lobby");
      const stub = env.MATCHMAKER.get(id);
      return stub.fetch(request);
    }

    return new Response("Not Found", { status: 404, headers: corsHeaders() });
  }
};

export class MatchmakerDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
  }

  getAtt(ws) {
    try {
      return ws.deserializeAttachment() || null;
    } catch (_) {
      return null;
    }
  }

  setAtt(ws, att) {
    try {
      ws.serializeAttachment(att);
    } catch (_) {}
  }

  getAllPeers() {
    const sockets = this.ctx.getWebSockets();
    const list = [];
    for (const ws of sockets) {
      const att = this.getAtt(ws);
      if (att) list.push({ ws, att });
    }
    return list;
  }

  getRoomPeers(roomId) {
    if (!roomId) return [];
    const peers = this.getAllPeers().filter((p) => p.att.roomId === roomId);
    peers.sort((a, b) => a.att.seat - b.att.seat);
    return peers;
  }

  buildPlayersPayload(roomPeers) {
    const p0 = roomPeers.find((p) => p.att.seat === 0);
    const p1 = roomPeers.find((p) => p.att.seat === 1);
    const fmt = (p) =>
      p
        ? { charId: p.att.charId, speed: p.att.speed, ready: Boolean(p.att.ready) }
        : { charId: "nagi", speed: "normal", ready: false };
    return [fmt(p0), fmt(p1)];
  }

  async fetch(request) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);
    this.setAtt(server, {
      id: crypto.randomUUID(),
      status: "connected",
      roomId: null,
      seat: -1,
      charId: "nagi",
      speed: "normal",
      ready: false,
      wins: [0, 0],
      round: 1,
      roundResolved: 0,
      joinedAt: Date.now()
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, rawMessage) {
    if (typeof rawMessage !== "string" || rawMessage.length > 16384) return;
    let msg;
    try {
      msg = JSON.parse(rawMessage);
    } catch (_) {
      return;
    }
    if (!msg || typeof msg.type !== "string") return;

    const att = this.getAtt(ws);
    if (!att) return;

    if (msg.type === "ping") {
      safeSend(ws, { type: "pong", t: msg.t || Date.now() });
      return;
    }

    if (msg.type === "join") {
      att.charId = sanitizeChar(msg.charId);
      att.speed = sanitizeSpeed(msg.speed);
      att.ready = false;
      att.roomId = null;
      att.seat = -1;
      att.wins = [0, 0];
      att.round = 1;
      att.roundResolved = 0;

      // Look for another waiting player
      const waitingPeers = this.getAllPeers()
        .filter((p) => p.ws !== ws && p.att.status === "waiting")
        .sort((a, b) => (a.att.joinedAt || 0) - (b.att.joinedAt || 0));

      if (waitingPeers.length > 0) {
        const opp = waitingPeers[0];
        const roomId = crypto.randomUUID().slice(0, 8);

        opp.att.status = "setup";
        opp.att.roomId = roomId;
        opp.att.seat = 0;
        opp.att.ready = false;
        opp.att.wins = [0, 0];
        opp.att.round = 1;
        opp.att.roundResolved = 0;
        this.setAtt(opp.ws, opp.att);

        att.status = "setup";
        att.roomId = roomId;
        att.seat = 1;
        att.ready = false;
        att.wins = [0, 0];
        att.round = 1;
        att.roundResolved = 0;
        this.setAtt(ws, att);

        const players = [
          { charId: opp.att.charId, speed: opp.att.speed, ready: false },
          { charId: att.charId, speed: att.speed, ready: false }
        ];

        safeSend(opp.ws, { type: "matched", roomId, seat: 0, players });
        safeSend(ws, { type: "matched", roomId, seat: 1, players });
      } else {
        att.status = "waiting";
        att.joinedAt = Date.now();
        this.setAtt(ws, att);
        const count = this.getAllPeers().filter((p) => p.att.status === "waiting").length;
        safeSend(ws, { type: "waiting", waitingCount: count });
      }
      return;
    }

    if (!att.roomId) return;
    const roomPeers = this.getRoomPeers(att.roomId);
    const opponent = roomPeers.find((p) => p.ws !== ws);

    if (msg.type === "select") {
      if (att.status !== "setup") return;
      att.charId = sanitizeChar(msg.charId);
      att.speed = sanitizeSpeed(msg.speed);
      this.setAtt(ws, att);

      const updated = this.getRoomPeers(att.roomId);
      const players = this.buildPlayersPayload(updated);
      for (const p of updated) {
        safeSend(p.ws, { type: "setupUpdate", roomId: att.roomId, seat: p.att.seat, players });
      }
      return;
    }

    if (msg.type === "ready") {
      if (att.status !== "setup") return;
      att.ready = Boolean(msg.ready);
      this.setAtt(ws, att);

      const updated = this.getRoomPeers(att.roomId);
      const players = this.buildPlayersPayload(updated);
      for (const p of updated) {
        safeSend(p.ws, { type: "setupUpdate", roomId: att.roomId, seat: p.att.seat, players });
      }

      if (updated.length === 2 && updated[0].att.ready && updated[1].att.ready) {
        const seed = (Math.floor(Math.random() * 0x7fffffff) + 1) >>> 0;
        for (const p of updated) {
          p.att.status = "playing";
          p.att.ready = false;
          p.att.wins = [0, 0];
          p.att.round = 1;
          p.att.roundResolved = 0;
          this.setAtt(p.ws, p.att);
        }
        for (const p of updated) {
          safeSend(p.ws, {
            type: "matchStart",
            roomId: att.roomId,
            seed,
            numTypes: 5,
            players: [
              { charId: updated[0].att.charId, speed: updated[0].att.speed },
              { charId: updated[1].att.charId, speed: updated[1].att.speed }
            ]
          });
        }
      }
      return;
    }

    if (msg.type === "state") {
      if (att.status !== "playing" || !opponent || !msg.s) return;
      safeSend(opponent.ws, { type: "state", s: msg.s });
      return;
    }

    if (msg.type === "fx") {
      if (att.status !== "playing" || !opponent || !Array.isArray(msg.events)) return;
      safeSend(opponent.ws, { type: "fx", events: msg.events.slice(0, 24) });
      return;
    }

    if (msg.type === "attack") {
      if (att.status !== "playing" || !opponent) return;
      const value = Math.min(30, Math.max(0, Math.floor(Number(msg.value) || 0)));
      if (value > 0) {
        safeSend(opponent.ws, { type: "attack", value });
      }
      return;
    }

    if (msg.type === "roundLost") {
      if (att.status !== "playing" || roomPeers.length < 2) return;
      const reportedRound = Math.floor(Number(msg.round) || att.round);
      if (reportedRound <= att.roundResolved) return;

      const winnerSeat = att.seat === 0 ? 1 : 0;
      const nextWins = [att.wins[0] || 0, att.wins[1] || 0];
      nextWins[winnerSeat] += 1;

      if (nextWins[winnerSeat] >= 2) {
        for (const p of roomPeers) {
          p.att.status = "setup";
          p.att.ready = false;
          p.att.wins = nextWins.slice();
          p.att.roundResolved = reportedRound;
          this.setAtt(p.ws, p.att);
          safeSend(p.ws, {
            type: "matchOver",
            winnerSeat,
            wins: nextWins
          });
        }
      } else {
        const nextSeed = (Math.floor(Math.random() * 0x7fffffff) + 1) >>> 0;
        for (const p of roomPeers) {
          p.att.wins = nextWins.slice();
          p.att.round = reportedRound + 1;
          p.att.roundResolved = reportedRound;
          this.setAtt(p.ws, p.att);
          safeSend(p.ws, {
            type: "roundResult",
            round: reportedRound,
            winnerSeat,
            wins: nextWins,
            nextSeed
          });
        }
      }
      return;
    }

    if (msg.type === "rematch") {
      if (roomPeers.length < 2) return;
      for (const p of roomPeers) {
        p.att.status = "setup";
        p.att.ready = false;
        p.att.wins = [0, 0];
        p.att.round = 1;
        p.att.roundResolved = 0;
        this.setAtt(p.ws, p.att);
      }
      const players = this.buildPlayersPayload(roomPeers);
      for (const p of roomPeers) {
        safeSend(p.ws, { type: "returnSetup", roomId: att.roomId, seat: p.att.seat, players });
      }
    }
  }

  handleLeave(ws) {
    const att = this.getAtt(ws);
    if (!att) return;
    const roomId = att.roomId;
    att.status = "closed";
    att.roomId = null;
    this.setAtt(ws, att);

    if (roomId) {
      const remaining = this.getRoomPeers(roomId).filter((p) => p.ws !== ws);
      for (const p of remaining) {
        p.att.status = "connected";
        p.att.roomId = null;
        p.att.seat = -1;
        p.att.ready = false;
        this.setAtt(p.ws, p.att);
        safeSend(p.ws, { type: "opponentLeft" });
      }
    }
  }

  async webSocketClose(ws) {
    this.handleLeave(ws);
  }

  async webSocketError(ws) {
    this.handleLeave(ws);
  }
}
