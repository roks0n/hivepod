#!/usr/bin/env python3
"""Container-side control helper for standalone Buzz sandbox agents.

Manages isolated agent keys, runtime config, system prompts, NIP-OA kind:0
profile publishing, and persisted ACP transcripts inside /home/agent.
Zero third-party dependencies (Python 3 stdlib only).
"""

import base64
import hashlib
import json
import os
import re
import secrets
import socket
import ssl
import struct
import sys
import time
import urllib.parse
from pathlib import Path

CONFIG_DIR = Path(os.environ.get("HOME", "/home/agent")) / ".config" / "buzz-sandbox"
SECRET_KEY_FILE = CONFIG_DIR / "secret.key"
AGENT_JSON_FILE = CONFIG_DIR / "agent.json"
AGENT_ENV_FILE = CONFIG_DIR / "agent.env"
TOOLS_ENV_FILE = CONFIG_DIR / "tools.env"
PROMPT_FILE = CONFIG_DIR / "system-prompt.md"

RESERVED_TOOL_ENV_KEYS = frozenset(
    {
        "PATH",
        "HOME",
        "PWD",
        "USER",
        "LOGNAME",
        "SHELL",
        "WORKSPACE_DIR",
        "BUZZ_PRIVATE_KEY",
        "NOSTR_PRIVATE_KEY",
        "BUZZ_RELAY_URL",
        "BUZZ_AUTH_TAG",
        "BUZZ_ACP_AGENT_OWNER",
        "BUZZ_ACP_AGENT_COMMAND",
        "BUZZ_ACP_AGENT_ARGS",
        "BUZZ_ACP_MCP_COMMAND",
        "AGENT_RUNTIME",
        "BUZZ_SANDBOX_PREPARE",
        "BUZZ_SANDBOX_REAL_ACP_COMMAND",
        "BUZZ_SANDBOX_REAL_ACP_ARGS",
        "BUZZ_ACP_TRANSCRIPT_DIR",
        "BUZZ_ACP_RECORD_TRANSCRIPTS",
        "BUZZ_TOOL_INDEX_ENABLED",
        "BUZZ_TOOL_INDEX_REFRESH_SECS",
        "BUZZ_TOOL_INDEX_FILE",
        "BUZZ_TOOL_INDEX_CACHE_FILE",
        "BUZZ_TOOL_INDEX_CACHE_SECS",
        "BUZZ_TOOL_INDEX_FORCE_REFRESH",
        "BUZZ_TOOL_SKILLS_DIR",
        "BUZZ_SANDBOX_RUNTIME",
        "BUZZ_SANDBOX_MODE",
        "BUZZ_GRAFANA_MCP_ARGS_JSON",
        "BUZZ_SENTRY_MCP_ARGS_JSON",
        "BUZZ_EFFECTIVE_PROMPT_FILE",
        "BUZZ_BASE_SYSTEM_PROMPT_FILE",
        "BUZZ_BASE_SYSTEM_PROMPT_INLINE",
    }
)
ENV_KEY_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
TRANSCRIPT_DIR = Path(
    os.environ.get("BUZZ_ACP_TRANSCRIPT_DIR")
    or (Path(os.environ.get("HOME", "/home/agent")) / ".local" / "share" / "buzz-sandbox" / "transcripts")
)

# ---------------------------------------------------------------------------
# Pure-Python secp256k1 + BIP-340 Schnorr + Bech32 (npub/nsec)
# ---------------------------------------------------------------------------
P = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEFFFFFC2F
N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141
Gx = 0x79BE667EF9DCBBAC55A06295CE870B07029BFCDB2DCE28D959F2815B16F81798
Gy = 0x483ADA7726A3C4655DA4FBFC0E1108A8FD17B448A68554199C47D08FFB10D4B8
BECH32_CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"
BECH32_MAP = {c: i for i, c in enumerate(BECH32_CHARSET)}


def bech32_polymod(values):
    gen = [0x3B6A57B2, 0x26508E6D, 0x1EA119FA, 0x3D4233DD, 0x2A1462B3]
    chk = 1
    for v in values:
        b = chk >> 25
        chk = ((chk & 0x1FFFFFF) << 5) ^ v
        for i in range(5):
            chk ^= gen[i] if ((b >> i) & 1) else 0
    return chk


def bech32_hrp_expand(hrp):
    return [ord(x) >> 5 for x in hrp] + [0] + [ord(x) & 31 for x in hrp]


def bech32_decode(bech: str):
    bech = bech.strip().lower()
    pos = bech.rfind("1")
    if pos < 1 or pos + 7 > len(bech):
        raise ValueError("Invalid bech32 string")
    hrp = bech[:pos]
    data = [BECH32_MAP[c] for c in bech[pos + 1 :]]
    if bech32_polymod(bech32_hrp_expand(hrp) + data) != 1:
        raise ValueError("Invalid bech32 checksum")
    return hrp, data[:-6]


def convertbits(data, frombits, tobits, pad=True):
    acc = 0
    bits = 0
    ret = []
    maxv = (1 << tobits) - 1
    for value in data:
        acc = (acc << frombits) | value
        bits += frombits
        while bits >= tobits:
            bits -= tobits
            ret.append((acc >> bits) & maxv)
    if pad and bits:
        ret.append((acc << (tobits - bits)) & maxv)
    elif not pad and (bits >= frombits or ((acc << (tobits - bits)) & maxv)):
        raise ValueError("Invalid bech32 padding")
    return bytes(ret)


def decode_pubkey_hex(raw: str) -> str:
    s = raw.strip()
    if not s:
        return ""
    if s.lower().startswith("npub1"):
        hrp, data = bech32_decode(s)
        if hrp != "npub":
            raise ValueError(f"Expected npub, got {hrp}")
        b = convertbits(data, 5, 8, False)
        if len(b) != 32:
            raise ValueError("Invalid npub length")
        return b.hex()
    if re.fullmatch(r"[0-9a-fA-F]{64}", s):
        return s.lower()
    raise ValueError(f"Invalid pubkey (expected 64-char hex or npub1...): {s[:24]}")


def normalize_allowlist(raw_list) -> list[str]:
    if isinstance(raw_list, str):
        parts = re.split(r"[\s,;]+", raw_list.strip())
    elif isinstance(raw_list, list):
        parts = [str(x).strip() for x in raw_list]
    else:
        return []
    out = []
    seen = set()
    for item in parts:
        if not item:
            continue
        pk = decode_pubkey_hex(item)
        if pk and pk not in seen:
            seen.add(pk)
            out.append(pk)
    return out


def point_add(p1, p2):
    if p1 is None:
        return p2
    if p2 is None:
        return p1
    x1, y1 = p1
    x2, y2 = p2
    if x1 == x2 and y1 != y2:
        return None
    if x1 == x2:
        lam = (3 * x1 * x1 * pow(2 * y1, P - 2, P)) % P
    else:
        lam = ((y2 - y1) * pow((x2 - x1) % P, P - 2, P)) % P
    x3 = (lam * lam - x1 - x2) % P
    y3 = (lam * (x1 - x3) - y1) % P
    return (x3, y3)


def point_mul(k, pt):
    r = None
    addend = pt
    while k:
        if k & 1:
            r = point_add(r, addend)
        addend = point_add(addend, addend)
        k >>= 1
    return r


def pubkey_hex_from_seckey(seckey32: bytes) -> str:
    d0 = int.from_bytes(seckey32, "big")
    if not (1 <= d0 < N):
        raise ValueError("Secret key out of range")
    Px, _ = point_mul(d0, (Gx, Gy))
    return Px.to_bytes(32, "big").hex()


def generate_keypair() -> tuple[str, str]:
    while True:
        sk = secrets.token_bytes(32)
        d0 = int.from_bytes(sk, "big")
        if 1 <= d0 < N:
            return sk.hex(), pubkey_hex_from_seckey(sk)


def tagged_hash(tag: bytes, msg: bytes) -> bytes:
    th = hashlib.sha256(tag).digest()
    return hashlib.sha256(th + th + msg).digest()


def schnorr_sign(msg32: bytes, seckey32: bytes) -> tuple[bytes, bytes]:
    d0 = int.from_bytes(seckey32, "big")
    if not (1 <= d0 < N):
        raise ValueError("Secret key out of range")
    Px, Py = point_mul(d0, (Gx, Gy))
    d = d0 if (Py % 2 == 0) else (N - d0)
    pub = Px.to_bytes(32, "big")
    while True:
        aux = secrets.token_bytes(32)
        t = d ^ int.from_bytes(tagged_hash(b"BIP0340/aux", aux), "big")
        rand = tagged_hash(b"BIP0340/nonce", t.to_bytes(32, "big") + pub + msg32)
        k0 = int.from_bytes(rand, "big") % N
        if k0 == 0:
            continue
        Rx, Ry = point_mul(k0, (Gx, Gy))
        k = k0 if (Ry % 2 == 0) else (N - k0)
        r_bytes = Rx.to_bytes(32, "big")
        e = int.from_bytes(tagged_hash(b"BIP0340/challenge", r_bytes + pub + msg32), "big") % N
        s = (k + e * d) % N
        return pub, r_bytes + s.to_bytes(32, "big")


def sign_event(seckey32: bytes, kind: int, tags: list, content: str) -> dict:
    pubkey_hex = pubkey_hex_from_seckey(seckey32)
    created_at = int(time.time())
    serialized = json.dumps(
        [0, pubkey_hex, created_at, kind, tags, content],
        separators=(",", ":"),
        ensure_ascii=False,
    ).encode("utf-8")
    ev_id = hashlib.sha256(serialized).digest()
    _, sig = schnorr_sign(ev_id, seckey32)
    return {
        "id": ev_id.hex(),
        "pubkey": pubkey_hex,
        "created_at": created_at,
        "kind": kind,
        "tags": tags,
        "content": content,
        "sig": sig.hex(),
    }


# ---------------------------------------------------------------------------
# Minimal RFC 6455 WebSocket client for publishing kind:0 with NIP-42 AUTH
# ---------------------------------------------------------------------------
class SimpleWS:
    def __init__(self, ws_url: str, timeout: float = 15.0):
        u = urllib.parse.urlparse(ws_url)
        use_tls = u.scheme == "wss"
        host = u.hostname
        if not host:
            raise ValueError(f"Invalid relay URL: {ws_url}")
        port = u.port or (443 if use_tls else 80)
        path = (u.path or "/") + (f"?{u.query}" if u.query else "")
        raw = socket.create_connection((host, port), timeout=timeout)
        if use_tls:
            ctx = ssl.create_default_context()
            self.sock = ctx.wrap_socket(raw, server_hostname=host)
        else:
            self.sock = raw
        self.sock.settimeout(timeout)
        key = base64.b64encode(secrets.token_bytes(16)).decode("ascii")
        host_hdr = host if ((use_tls and port == 443) or (not use_tls and port == 80)) else f"{host}:{port}"
        req = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {host_hdr}\r\n"
            f"Upgrade: websocket\r\n"
            f"Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            f"Sec-WebSocket-Version: 13\r\n"
            f"User-Agent: buzz-standalone-ctl/1.0\r\n\r\n"
        )
        self.sock.sendall(req.encode("ascii"))
        self.buf = b""
        while b"\r\n\r\n" not in self.buf:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise RuntimeError("WebSocket handshake closed")
            self.buf += chunk
        hdr, self.buf = self.buf.split(b"\r\n\r\n", 1)
        status_line = hdr.split(b"\r\n", 1)[0].decode("latin1")
        if " 101 " not in status_line:
            raise RuntimeError(f"WebSocket upgrade failed: {status_line}")

    def _recv_exact(self, n: int) -> bytes:
        while len(self.buf) < n:
            chunk = self.sock.recv(max(4096, n - len(self.buf)))
            if not chunk:
                raise EOFError("WebSocket closed")
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def send_text(self, text: str):
        data = text.encode("utf-8")
        mask = secrets.token_bytes(4)
        header = bytearray([0x81])
        ln = len(data)
        if ln < 126:
            header.append(0x80 | ln)
        elif ln < 65536:
            header.append(0x80 | 126)
            header.extend(struct.pack("!H", ln))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack("!Q", ln))
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
        self.sock.sendall(bytes(header) + mask + masked)

    def recv_text(self):
        while True:
            b1, b2 = self._recv_exact(2)
            opcode = b1 & 0x0F
            masked = bool(b2 & 0x80)
            ln = b2 & 0x7F
            if ln == 126:
                ln = struct.unpack("!H", self._recv_exact(2))[0]
            elif ln == 127:
                ln = struct.unpack("!Q", self._recv_exact(8))[0]
            mask = self._recv_exact(4) if masked else None
            payload = self._recv_exact(ln)
            if mask:
                payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
            if opcode == 0x8:
                return None
            if opcode == 0x9:
                m = secrets.token_bytes(4)
                hdr = (
                    bytearray([0x8A, 0x80 | len(payload)])
                    if len(payload) < 126
                    else bytearray([0x8A, 0x80 | 126]) + struct.pack("!H", len(payload))
                )
                self.sock.sendall(bytes(hdr) + m + bytes(b ^ m[i % 4] for i, b in enumerate(payload)))
                continue
            if opcode == 0x1:
                return payload.decode("utf-8", errors="replace")

    def close(self):
        try:
            self.sock.close()
        except Exception:
            pass


def publish_event_ws(relay_url: str, seckey32: bytes, event: dict, auth_tag=None):
    ws = SimpleWS(relay_url, timeout=15.0)
    try:
        sent = False
        deadline = time.time() + 15.0
        ws.send_text(json.dumps(["EVENT", event], separators=(",", ":")))
        sent = True
        while time.time() < deadline:
            msg_raw = ws.recv_text()
            if msg_raw is None:
                break
            msg = json.loads(msg_raw)
            if not isinstance(msg, list) or not msg:
                continue
            if msg[0] == "AUTH" and len(msg) >= 2:
                auth_tags = [["relay", relay_url], ["challenge", str(msg[1])]]
                if isinstance(auth_tag, list) and len(auth_tag) >= 4:
                    auth_tags.append(auth_tag)
                auth_ev = sign_event(seckey32, 22242, auth_tags, "")
                ws.send_text(json.dumps(["AUTH", auth_ev], separators=(",", ":")))
                sent = False
            elif msg[0] == "OK" and len(msg) >= 3:
                ev_id, accepted = msg[1], bool(msg[2])
                reason = msg[3] if len(msg) >= 4 else ""
                if ev_id == event["id"]:
                    if accepted:
                        return
                    if "auth-required" in reason.lower():
                        continue
                    raise RuntimeError(f"Relay rejected event: {reason}")
                else:
                    if accepted and not sent:
                        ws.send_text(json.dumps(["EVENT", event], separators=(",", ":")))
                        sent = True
        raise RuntimeError(f"Timed out waiting for relay OK on {relay_url}")
    finally:
        ws.close()


# ---------------------------------------------------------------------------
# Config & env file persistence
# ---------------------------------------------------------------------------
def atomic_write(path: Path, content: str, mode: int = 0o600):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.parent / f".{path.name}.tmp.{os.getpid()}.{secrets.token_hex(4)}"
    fd = os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, mode)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(content)
    except Exception:
        try:
            tmp.unlink()
        except OSError:
            pass
        raise
    os.chmod(str(tmp), mode)
    os.replace(str(tmp), str(path))


def sanitize_single_line(val: str) -> str:
    return str(val or "").replace("\r", " ").replace("\n", " ").strip()


def read_stdin_json() -> dict:
    if sys.stdin.isatty():
        return {}
    first = sys.stdin.readline()
    if not first:
        return {}
    stripped = first.strip()
    if stripped:
        try:
            data = json.loads(stripped)
            if isinstance(data, dict):
                return data
        except json.JSONDecodeError:
            pass
    rest = sys.stdin.read()
    raw = (first + rest).strip()
    if not raw:
        return {}
    data = json.loads(raw)
    return data if isinstance(data, dict) else {}


def load_agent_meta() -> dict:
    if not AGENT_JSON_FILE.is_file():
        return {}
    try:
        data = json.loads(AGENT_JSON_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def load_secret_key() -> bytes:
    if not SECRET_KEY_FILE.is_file():
        raise RuntimeError("Agent secret key is not initialized in this volume")
    raw = SECRET_KEY_FILE.read_text(encoding="utf-8").strip()
    if not re.fullmatch(r"[0-9a-fA-F]{64}", raw):
        raise RuntimeError("Invalid secret.key format")
    return bytes.fromhex(raw)


def write_runtime_env(meta: dict):
    seckey_hex = load_secret_key().hex()
    runtime = sanitize_single_line(meta.get("runtime") or "antigravity").lower()
    if runtime not in ("antigravity", "agy", "claude", "codex", "opencode", "pi", "buzz-agent"):
        runtime = "antigravity"
    respond_to = sanitize_single_line(meta.get("respondTo") or "anyone").lower()
    if respond_to not in ("owner-only", "allowlist", "anyone", "nobody"):
        respond_to = "anyone"
    scope = sanitize_single_line(meta.get("scope") or "thread").lower()
    if scope not in ("thread", "channel"):
        scope = "thread"

    allowlist = normalize_allowlist(meta.get("allowlist") or [])
    auth_tag = meta.get("authTag")
    owner = sanitize_single_line(meta.get("owner") or "")
    if not owner and isinstance(auth_tag, list) and len(auth_tag) >= 2:
        owner = sanitize_single_line(auth_tag[1])

    lines = [
        "# Auto-generated by buzz-standalone-ctl. Do not commit.",
        f"BUZZ_PRIVATE_KEY={seckey_hex}",
        f"BUZZ_RELAY_URL={sanitize_single_line(meta.get('community') or '')}",
        f"AGENT_RUNTIME={runtime}",
        f"BUZZ_ACP_DISPLAY_NAME={sanitize_single_line(meta.get('name') or 'agent')}",
        f"BUZZ_ACP_RESPOND_TO={respond_to}",
        f"BUZZ_ACP_SESSION_POLICY={scope}",
        "BUZZ_ACP_RELAY_OBSERVER=true",
        "BUZZ_ACP_RECORD_TRANSCRIPTS=true",
        f"BUZZ_ACP_TRANSCRIPT_DIR={TRANSCRIPT_DIR}",
        f"BUZZ_ACP_SYSTEM_PROMPT_FILE={PROMPT_FILE}",
    ]
    if owner:
        lines.append(f"BUZZ_ACP_AGENT_OWNER={owner}")
    if isinstance(auth_tag, list) and len(auth_tag) >= 4:
        lines.append(f"BUZZ_AUTH_TAG={json.dumps(auth_tag, separators=(',', ':'))}")
    if respond_to == "allowlist" and allowlist:
        lines.append(f"BUZZ_ACP_RESPOND_TO_ALLOWLIST={','.join(allowlist)}")
    model = sanitize_single_line(meta.get("model") or "")
    if model:
        lines.append(f"BUZZ_ACP_MODEL={model}")
    effort = sanitize_single_line(meta.get("effort") or "")
    if effort:
        lines.append(f"BUZZ_ACP_EFFORT_LEVEL={effort}")
    agents_count = meta.get("parallelism")
    if isinstance(agents_count, int) and 1 <= agents_count <= 32:
        lines.append(f"BUZZ_ACP_AGENTS={agents_count}")
    else:
        lines.append("BUZZ_ACP_AGENTS=1")

    atomic_write(AGENT_ENV_FILE, "\n".join(lines) + "\n", mode=0o600)


def parse_tools_env_text(text: str) -> dict[str, str]:
    entries: dict[str, str] = {}
    for raw_line in str(text or "").splitlines():
        line = raw_line.rstrip("\r").strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export ") or line.startswith("export\t"):
            line = line[6:].lstrip()
        if "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip()
        if not ENV_KEY_RE.fullmatch(key) or key in RESERVED_TOOL_ENV_KEYS:
            continue
        if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
            val = val[1:-1]
        if val:
            entries[key] = val
    return entries


def read_tools_env_entries() -> dict[str, str]:
    if not TOOLS_ENV_FILE.is_file():
        return {}
    try:
        return parse_tools_env_text(TOOLS_ENV_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def write_tools_env_entries(entries: dict[str, str]) -> list[str]:
    clean: dict[str, str] = {}
    for raw_key, raw_val in (entries or {}).items():
        key = sanitize_single_line(str(raw_key or ""))
        val = sanitize_single_line(str(raw_val or ""))
        if not key or not val:
            continue
        if not ENV_KEY_RE.fullmatch(key) or key in RESERVED_TOOL_ENV_KEYS:
            continue
        clean[key] = val
    if not clean:
        try:
            if TOOLS_ENV_FILE.exists():
                TOOLS_ENV_FILE.unlink()
        except OSError:
            pass
        return []
    lines = ["# Auto-generated by buzz-standalone-ctl. Do not commit."]
    for key in sorted(clean.keys()):
        lines.append(f"{key}={clean[key]}")
    atomic_write(TOOLS_ENV_FILE, "\n".join(lines) + "\n", mode=0o600)
    return sorted(clean.keys())


def public_meta(meta: dict) -> dict:
    instructions = ""
    if PROMPT_FILE.is_file():
        try:
            instructions = PROMPT_FILE.read_text(encoding="utf-8")
        except Exception:
            instructions = ""
    enabled_tools = meta.get("enabledTools")
    if not isinstance(enabled_tools, list):
        enabled_tools = []
    return {
        "pubkey": meta.get("pubkey", ""),
        "name": meta.get("name", ""),
        "picture": meta.get("picture", ""),
        "community": meta.get("community", ""),
        "owner": meta.get("owner", ""),
        "hostId": meta.get("hostId", "local"),
        "runtime": meta.get("runtime", "antigravity"),
        "model": meta.get("model", ""),
        "effort": meta.get("effort", ""),
        "scope": meta.get("scope", "thread"),
        "respondTo": meta.get("respondTo", "anyone"),
        "allowlist": meta.get("allowlist", []),
        "instructions": instructions,
        "enabledTools": [sanitize_single_line(str(x)) for x in enabled_tools if str(x).strip()],
        "toolKeys": sorted(read_tools_env_entries().keys()),
        "envFile": meta.get("envFile", ""),
        "authVolume": meta.get("authVolume", ""),
        "image": meta.get("image", "buzz-agent-sandbox:latest"),
        "memoryLimit": meta.get("memoryLimit", "4g"),
        "cpuLimit": meta.get("cpuLimit", "2"),
        "updatedAt": meta.get("updatedAt", 0),
    }


def apply_config_patch(meta: dict, patch: dict) -> dict:
    updated = dict(meta)
    for field in (
        "name",
        "picture",
        "community",
        "owner",
        "hostId",
        "runtime",
        "model",
        "effort",
        "scope",
        "respondTo",
        "envFile",
        "authVolume",
        "image",
        "memoryLimit",
        "cpuLimit",
    ):
        if field in patch and patch[field] is not None:
            updated[field] = sanitize_single_line(str(patch[field]))
    if "enabledTools" in patch and isinstance(patch["enabledTools"], list):
        seen_tools: set[str] = set()
        clean_tools: list[str] = []
        for item in patch["enabledTools"]:
            tid = sanitize_single_line(str(item or ""))
            if tid and tid not in seen_tools:
                seen_tools.add(tid)
                clean_tools.append(tid)
        updated["enabledTools"] = clean_tools
    if "allowlist" in patch and patch["allowlist"] is not None:
        updated["allowlist"] = normalize_allowlist(patch["allowlist"])
    if "auth" in patch and isinstance(patch["auth"], list) and len(patch["auth"]) >= 4:
        updated["authTag"] = patch["auth"]
        if not updated.get("owner") and isinstance(patch["auth"][1], str):
            updated["owner"] = sanitize_single_line(patch["auth"][1])
    if "authTag" in patch and isinstance(patch["authTag"], list) and len(patch["authTag"]) >= 4:
        updated["authTag"] = patch["authTag"]
        if not updated.get("owner") and isinstance(patch["authTag"][1], str):
            updated["owner"] = sanitize_single_line(patch["authTag"][1])
    updated["updatedAt"] = int(time.time() * 1000)

    if "instructions" in patch and patch["instructions"] is not None:
        atomic_write(PROMPT_FILE, str(patch["instructions"]), mode=0o644)
    elif not PROMPT_FILE.exists():
        atomic_write(PROMPT_FILE, "", mode=0o644)

    atomic_write(AGENT_JSON_FILE, json.dumps(updated, indent=2) + "\n", mode=0o600)
    if SECRET_KEY_FILE.is_file():
        write_runtime_env(updated)
    return updated


# ---------------------------------------------------------------------------
# Commands
# ---------------------------------------------------------------------------
def cmd_keygen():
    sk_hex, pk_hex = generate_keypair()
    print(json.dumps({"privkey_hex": sk_hex, "pubkey": pk_hex}))


def cmd_init_agent():
    payload = read_stdin_json()
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)

    sk_hex = sanitize_single_line(payload.get("privkey_hex") or "")
    if sk_hex:
        if not re.fullmatch(r"[0-9a-fA-F]{64}", sk_hex):
            raise ValueError("Invalid privkey_hex")
        seckey32 = bytes.fromhex(sk_hex)
        pk_hex = pubkey_hex_from_seckey(seckey32)
        if not SECRET_KEY_FILE.is_file():
            atomic_write(SECRET_KEY_FILE, sk_hex.lower() + "\n", mode=0o600)
        else:
            existing_pk = pubkey_hex_from_seckey(load_secret_key())
            if existing_pk != pk_hex:
                raise RuntimeError("Volume already holds a different agent keypair")
    else:
        seckey32 = load_secret_key()
        pk_hex = pubkey_hex_from_seckey(seckey32)

    meta = load_agent_meta()
    meta["pubkey"] = pk_hex
    cfg = payload.get("config") if isinstance(payload.get("config"), dict) else {}
    merged_patch = {
        **cfg,
        **{
            k: payload[k]
            for k in ("name", "picture", "community", "auth", "authTag", "owner")
            if k in payload and payload[k] is not None
        },
    }
    updated = apply_config_patch(meta, merged_patch)
    print(json.dumps(public_meta(updated)))


def cmd_publish_profile():
    payload = read_stdin_json()
    meta = load_agent_meta()
    if payload:
        meta = apply_config_patch(meta, payload)
    seckey32 = load_secret_key()
    pk_hex = pubkey_hex_from_seckey(seckey32)
    relay_url = sanitize_single_line(meta.get("community") or "")
    if not relay_url:
        raise RuntimeError("Missing community relay URL")

    name = sanitize_single_line(meta.get("name") or "agent")
    picture = sanitize_single_line(meta.get("picture") or "")
    runtime = sanitize_single_line(meta.get("runtime") or "antigravity")
    auth_tag = meta.get("authTag")
    tags = [auth_tag] if (isinstance(auth_tag, list) and len(auth_tag) >= 4) else []

    profile = {
        "name": name,
        "display_name": name,
        "about": f"Buzz Always-On Sandbox Agent ({runtime})",
    }
    if picture:
        profile["picture"] = picture

    ev = sign_event(seckey32, 0, tags, json.dumps(profile, separators=(",", ":")))
    publish_event_ws(relay_url, seckey32, ev, auth_tag=auth_tag)
    print(json.dumps({"ok": True, "pubkey": pk_hex, "event_id": ev["id"]}))


def cmd_get_config():
    meta = load_agent_meta()
    print(json.dumps(public_meta(meta)))


def cmd_set_config():
    payload = read_stdin_json()
    meta = load_agent_meta()
    updated = apply_config_patch(meta, payload)
    print(json.dumps(public_meta(updated)))


def cmd_get_instructions():
    text = PROMPT_FILE.read_text(encoding="utf-8") if PROMPT_FILE.is_file() else ""
    print(json.dumps({"instructions": text}))


def cmd_set_instructions():
    payload = read_stdin_json()
    text = str(payload.get("instructions") or "")
    atomic_write(PROMPT_FILE, text, mode=0o644)
    meta = load_agent_meta()
    if SECRET_KEY_FILE.is_file():
        write_runtime_env(meta)
    print(json.dumps({"ok": True}))


def cmd_get_tools():
    payload = read_stdin_json()
    entries = read_tools_env_entries()
    keys = sorted(entries.keys())
    out: dict = {"keys": keys, "count": len(keys)}
    if payload.get("includeValues") is True:
        out["entries"] = entries
    print(json.dumps(out))


def cmd_set_tools():
    payload = read_stdin_json()
    if payload.get("clear") is True:
        keys = write_tools_env_entries({})
        print(json.dumps({"ok": True, "keys": keys}))
        return
    entries: dict[str, str] = {}
    if isinstance(payload.get("text"), str):
        entries.update(parse_tools_env_text(payload["text"]))
    if isinstance(payload.get("entries"), dict):
        for k, v in payload["entries"].items():
            entries[str(k)] = str(v or "")
    keys = write_tools_env_entries(entries)
    print(json.dumps({"ok": True, "keys": keys}))


def conv_file_for(conv_key: str) -> Path:
    h = hashlib.sha256(conv_key.encode("utf-8")).hexdigest()[:24]
    return TRANSCRIPT_DIR / f"conv-{h}.json"


def cmd_transcripts_list():
    items = []
    if TRANSCRIPT_DIR.is_dir():
        for path in TRANSCRIPT_DIR.glob("conv-*.json"):
            try:
                rec = json.loads(path.read_text(encoding="utf-8"))
                if not isinstance(rec, dict) or not isinstance(rec.get("turns"), list):
                    continue
                turns = rec["turns"]
                last_turn = turns[-1] if turns else None
                last_prompt = ""
                if isinstance(last_turn, dict):
                    for item in last_turn.get("items") or []:
                        if isinstance(item, dict) and item.get("type") == "prompt":
                            last_prompt = str(item.get("text") or "")[:120]
                            break
                items.append(
                    {
                        "key": str(rec.get("key") or path.stem),
                        "channelId": str(rec.get("channelId") or ""),
                        **({"root": str(rec["root"])} if rec.get("root") else {}),
                        "where": str(rec.get("where") or rec.get("key") or path.stem),
                        "standalone": bool(rec.get("standalone", False)),
                        "at": int(rec.get("at") or 0),
                        "working": bool(rec.get("working", False)),
                        "turnCount": len(turns),
                        "lastPrompt": last_prompt,
                    }
                )
            except Exception:
                continue
    items.sort(key=lambda x: x.get("at", 0), reverse=True)
    print(json.dumps({"conversations": items}))


def cmd_transcripts_read():
    payload = read_stdin_json()
    key = str(payload.get("key") or "")
    if not key and len(sys.argv) >= 3:
        key = sys.argv[2]
    if not key:
        print(json.dumps({"transcript": None}))
        return
    path = conv_file_for(key)
    if not path.is_file():
        # Fallback: scan by matching key field
        if TRANSCRIPT_DIR.is_dir():
            for cand in TRANSCRIPT_DIR.glob("conv-*.json"):
                try:
                    rec = json.loads(cand.read_text(encoding="utf-8"))
                    if isinstance(rec, dict) and rec.get("key") == key:
                        path = cand
                        break
                except Exception:
                    continue
    if not path.is_file():
        print(json.dumps({"transcript": None}))
        return
    rec = json.loads(path.read_text(encoding="utf-8"))
    print(
        json.dumps(
            {
                "transcript": {
                    "turns": rec.get("turns") or [],
                },
                "working": bool(rec.get("working", False)),
                "at": int(rec.get("at") or 0),
                "where": str(rec.get("where") or key),
            }
        )
    )


def cmd_transcripts_clear():
    payload = read_stdin_json()
    key = str(payload.get("key") or "")
    if not key and len(sys.argv) >= 3:
        key = sys.argv[2]
    if payload.get("all") or key == "--all":
        if TRANSCRIPT_DIR.is_dir():
            for p in TRANSCRIPT_DIR.glob("conv-*.json"):
                try:
                    p.unlink()
                except OSError:
                    pass
    elif key:
        p = conv_file_for(key)
        if p.is_file():
            p.unlink()
    print(json.dumps({"ok": True}))


def main():
    if len(sys.argv) < 2:
        sys.stderr.write(
            "Usage: buzz-standalone-ctl <keygen|init-agent|publish-profile|get-config|set-config|get-instructions|set-instructions|get-tools|set-tools|transcripts-list|transcripts-read|transcripts-clear>\n"
        )
        sys.exit(2)
    action = sys.argv[1]
    handlers = {
        "keygen": cmd_keygen,
        "init-agent": cmd_init_agent,
        "publish-profile": cmd_publish_profile,
        "get-config": cmd_get_config,
        "set-config": cmd_set_config,
        "get-instructions": cmd_get_instructions,
        "set-instructions": cmd_set_instructions,
        "get-tools": cmd_get_tools,
        "set-tools": cmd_set_tools,
        "transcripts-list": cmd_transcripts_list,
        "transcripts-read": cmd_transcripts_read,
        "transcripts-clear": cmd_transcripts_clear,
    }
    fn = handlers.get(action)
    if not fn:
        sys.stderr.write(f"Unknown action: {action}\n")
        sys.exit(2)
    try:
        fn()
    except Exception as exc:
        sys.stderr.write(f"ERROR: {exc}\n")
        sys.exit(1)


if __name__ == "__main__":
    main()
