// Minimal zero-dependency RFC 6455 WebSocket server over Node.js http.Server.
// Handles text frames, fragmented frames, ping/pong heartbeats, and clean close.

import crypto from "node:crypto";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_MESSAGE_BYTES = 4 * 1024 * 1024;
const PING_INTERVAL_MS = 25_000;

function buildFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

class WsClient {
  constructor(socket, req) {
    this.socket = socket;
    this.req = req;
    this.closed = false;
    this.alive = true;
    this.buffer = Buffer.alloc(0);
    this.fragments = [];
    this.fragmentBytes = 0;
    this.fragmentOpcode = 0;
    this.messageHandlers = new Set();
    this.closeHandlers = new Set();

    socket.setNoDelay(true);

    socket.on("data", (chunk) => this._onData(chunk));
    socket.on("error", () => this._cleanup());
    socket.on("close", () => this._cleanup());

    this.pingTimer = setInterval(() => {
      if (this.closed) return;
      if (!this.alive) {
        this.close(1001, "Ping timeout");
        return;
      }
      this.alive = false;
      try {
        this.socket.write(buildFrame(0x9, Buffer.alloc(0)));
      } catch {
        this._cleanup();
      }
    }, PING_INTERVAL_MS);
    this.pingTimer.unref?.();
  }

  onMessage(fn) {
    this.messageHandlers.add(fn);
    return () => this.messageHandlers.delete(fn);
  }

  onClose(fn) {
    this.closeHandlers.add(fn);
    return () => this.closeHandlers.delete(fn);
  }

  sendText(text) {
    if (this.closed || this.socket.destroyed) return false;
    try {
      this.socket.write(buildFrame(0x1, Buffer.from(String(text), "utf8")));
      return true;
    } catch {
      this._cleanup();
      return false;
    }
  }

  sendJson(obj) {
    return this.sendText(JSON.stringify(obj));
  }

  close(code = 1000, reason = "") {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.pingTimer);
    try {
      const reasonBuf = Buffer.from(String(reason).slice(0, 100), "utf8");
      const payload = Buffer.allocUnsafe(2 + reasonBuf.length);
      payload.writeUInt16BE(code, 0);
      reasonBuf.copy(payload, 2);
      this.socket.end(buildFrame(0x8, payload));
    } catch {
      // Ignore write errors during close.
    }
    this._emitClose();
  }

  _cleanup() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.pingTimer);
    try {
      this.socket.destroy();
    } catch {
      // Ignore.
    }
    this._emitClose();
  }

  _emitClose() {
    for (const fn of [...this.closeHandlers]) {
      try {
        fn();
      } catch {
        // Ignore handler errors.
      }
    }
  }

  _onData(chunk) {
    if (this.closed) return;
    this.alive = true;
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;

    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (!masked) {
        this.close(1002, "Client frames must be masked");
        return;
      }

      if (payloadLen === 126) {
        if (this.buffer.length < 4) return;
        payloadLen = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buffer.length < 10) return;
        const bigLen = this.buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(MAX_MESSAGE_BYTES)) {
          this.close(1009, "Message too large");
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      if (payloadLen > MAX_MESSAGE_BYTES) {
        this.close(1009, "Message too large");
        return;
      }

      const frameTotal = offset + 4 + payloadLen;
      if (this.buffer.length < frameTotal) return;

      const mask = this.buffer.subarray(offset, offset + 4);
      const rawPayload = Buffer.from(this.buffer.subarray(offset + 4, frameTotal));
      this.buffer = this.buffer.subarray(frameTotal);

      for (let i = 0; i < rawPayload.length; i += 1) {
        rawPayload[i] ^= mask[i & 3];
      }

      if (opcode === 0x8) {
        this.close(1000, "Normal closure");
        return;
      }
      if (opcode === 0x9) {
        try {
          this.socket.write(buildFrame(0xa, rawPayload));
        } catch {
          this._cleanup();
        }
        continue;
      }
      if (opcode === 0xa) {
        this.alive = true;
        continue;
      }

      if (opcode === 0x1 || opcode === 0x2) {
        if (fin) {
          if (opcode === 0x1) this._deliverText(rawPayload.toString("utf8"));
        } else {
          this.fragmentOpcode = opcode;
          this.fragments = [rawPayload];
          this.fragmentBytes = rawPayload.length;
        }
      } else if (opcode === 0x0) {
        if (!this.fragmentOpcode) {
          this.close(1002, "Unexpected continuation frame");
          return;
        }
        this.fragmentBytes += rawPayload.length;
        if (this.fragmentBytes > MAX_MESSAGE_BYTES) {
          this.close(1009, "Fragmented message too large");
          return;
        }
        this.fragments.push(rawPayload);
        if (fin) {
          const full = Buffer.concat(this.fragments);
          const op = this.fragmentOpcode;
          this.fragments = [];
          this.fragmentBytes = 0;
          this.fragmentOpcode = 0;
          if (op === 0x1) this._deliverText(full.toString("utf8"));
        }
      } else {
        this.close(1003, "Unsupported opcode");
        return;
      }
    }
  }

  _deliverText(text) {
    for (const fn of [...this.messageHandlers]) {
      try {
        fn(text);
      } catch {
        // Ignore handler errors.
      }
    }
  }
}

export function attachWebSocketServer(httpServer, { path = "/ws", onConnection }) {
  httpServer.on("upgrade", (req, socket, head) => {
    const reqUrl = new URL(req.url || "/", "http://localhost");
    if (reqUrl.pathname !== path) {
      socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    const key = req.headers["sec-websocket-key"];
    const upgrade = String(req.headers.upgrade || "").toLowerCase();
    if (!key || upgrade !== "websocket") {
      socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    const accept = crypto
      .createHash("sha1")
      .update(`${key}${WS_GUID}`)
      .digest("base64");

    const responseHeaders = [
      "HTTP/1.1 101 Switching Protocols",
      "Upgrade: websocket",
      "Connection: Upgrade",
      `Sec-WebSocket-Accept: ${accept}`,
      "\r\n",
    ].join("\r\n");

    socket.write(responseHeaders);
    const client = new WsClient(socket, req);
    onConnection(client, req);
    if (head && head.length > 0) {
      client._onData(head);
    }
  });
}
