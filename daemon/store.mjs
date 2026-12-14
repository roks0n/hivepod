// Persistent state store for hivepod-daemon:
//   - Nostr RBAC users (admins & users, merged with HIVEPOD_ADMINS / HIVEPOD_USERS env vars)
//   - Single-use pairing invites (stored hashed)
//   - Authenticated device sessions (stored hashed)
//   - Server-side tool secrets (mode 0600, never exposed to non-admin users)
//   - Agent ownership registry

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { decodePubkeyHex, encodeNpub, parsePubkeyList } from "./nostr.mjs";

const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const DEFAULT_INVITE_TTL_MS = 24 * 60 * 60 * 1000;
const BOOTSTRAP_INVITE_TTL_MS = 15 * 60 * 1000;

export const RESERVED_TOOL_ENV_KEYS = new Set([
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
]);

export const TOOL_DEFINITIONS = Object.freeze([
  {
    id: "github",
    title: "GitHub",
    subtitle: "Enables gh CLI & git HTTPS auth",
    requiredKeys: ["GH_TOKEN"],
    keys: ["GH_TOKEN", "GIT_USER_NAME", "GIT_USER_EMAIL"],
  },
  {
    id: "sentry",
    title: "Sentry",
    subtitle: "Enables sentry-cli & sentry-mcp",
    requiredKeys: ["SENTRY_AUTH_TOKEN"],
    keys: ["SENTRY_AUTH_TOKEN", "SENTRY_ORG", "SENTRY_HOST"],
  },
  {
    id: "grafana",
    title: "Grafana",
    subtitle: "Enables mcp-grafana",
    requiredKeys: ["GRAFANA_URL", "GRAFANA_SERVICE_ACCOUNT_TOKEN"],
    keys: ["GRAFANA_URL", "GRAFANA_SERVICE_ACCOUNT_TOKEN"],
  },
  {
    id: "aws",
    title: "AWS",
    subtitle: "Enables aws CLI",
    requiredKeys: ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"],
    keys: ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_DEFAULT_REGION", "AWS_SESSION_TOKEN"],
  },
  {
    id: "alchemy",
    title: "Alchemy Usage",
    subtitle: "Enables read-only alchemy-usage-mcp",
    requiredKeys: ["ALCHEMY_ACCESS_KEY"],
    keys: ["ALCHEMY_ACCESS_KEY"],
  },
  {
    id: "llm",
    title: "Model API Keys",
    subtitle: "For built-in buzz-agent, OpenCode, or Pi",
    requiredKeys: [],
    keys: ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "OPENROUTER_API_KEY", "GEMINI_API_KEY"],
  },
  {
    id: "custom",
    title: "Custom Variables",
    subtitle: "Extra KEY=VALUE pairs injected into tools.env",
    requiredKeys: [],
    keys: [],
  },
]);

const KEY_TO_TOOL_ID = (() => {
  const map = new Map();
  for (const def of TOOL_DEFINITIONS) {
    for (const k of def.keys) map.set(k, def.id);
  }
  return map;
})();

const ENV_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

function sha256Hex(value) {
  return crypto.createHash("sha256").update(String(value), "utf8").digest("hex");
}

function generatePairingCode() {
  // 80 bits of entropy formatted as HIVE-XXXX-XXXX-XXXX-XXXX
  const raw = crypto.randomBytes(10).toString("hex").toUpperCase();
  return `HIVE-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}`;
}

function normalizeCode(code) {
  return String(code || "").trim().toUpperCase();
}

export function parseEnvText(text) {
  const entries = {};
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (/^export\s+/.test(line)) line = line.replace(/^export\s+/, "").trim();
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (!ENV_KEY_RE.test(key) || RESERVED_TOOL_ENV_KEYS.has(key)) continue;
    if (
      val.length >= 2 &&
      ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))
    ) {
      val = val.slice(1, -1);
    }
    if (val) entries[key] = val;
  }
  return entries;
}

function sanitizeEntries(rawEntries) {
  const clean = {};
  for (const [k, v] of Object.entries(rawEntries || {})) {
    const key = String(k || "").trim();
    const val = String(v || "").replace(/[\r\n]+/g, " ").trim();
    if (key && val && ENV_KEY_RE.test(key) && !RESERVED_TOOL_ENV_KEYS.has(key)) {
      clean[key] = val;
    }
  }
  return clean;
}

function atomicWriteJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tmp = `${filePath}.tmp.${process.pid}.${crypto.randomBytes(4).toString("hex")}`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, filePath);
}

function readJsonOr(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export class DaemonStore {
  constructor({ dataDir, bootstrapAdmins = "", bootstrapUsers = "" }) {
    this.dataDir = dataDir;
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.usersFile = path.join(dataDir, "users.json");
    this.invitesFile = path.join(dataDir, "invites.json");
    this.sessionsFile = path.join(dataDir, "sessions.json");
    this.toolsFile = path.join(dataDir, "tools.json");
    this.agentsFile = path.join(dataDir, "agents.json");

    this.bootstrapAdminSet = new Set(parsePubkeyList(bootstrapAdmins));
    this.bootstrapUserSet = new Set(
      parsePubkeyList(bootstrapUsers).filter((pk) => !this.bootstrapAdminSet.has(pk)),
    );

    this.users = readJsonOr(this.usersFile, {});
    this.invites = readJsonOr(this.invitesFile, []);
    if (!Array.isArray(this.invites)) this.invites = [];
    this.sessions = readJsonOr(this.sessionsFile, {});
    this.tools = readJsonOr(this.toolsFile, {});
    this.agents = readJsonOr(this.agentsFile, {});

    this._syncBootstrapUsers();
    this._pruneExpired();
  }

  _syncBootstrapUsers() {
    let changed = false;
    const now = Date.now();
    for (const pk of this.bootstrapAdminSet) {
      const existing = this.users[pk];
      if (!existing || existing.role !== "admin") {
        this.users[pk] = {
          pubkey: pk,
          npub: encodeNpub(pk),
          role: "admin",
          label: existing?.label || "Bootstrap Admin",
          createdAt: existing?.createdAt || now,
          createdBy: existing?.createdBy || "env",
        };
        changed = true;
      }
    }
    for (const pk of this.bootstrapUserSet) {
      if (!this.users[pk]) {
        this.users[pk] = {
          pubkey: pk,
          npub: encodeNpub(pk),
          role: "user",
          label: "",
          createdAt: now,
          createdBy: "env",
        };
        changed = true;
      }
    }
    if (changed) atomicWriteJson(this.usersFile, this.users);
  }

  _pruneExpired() {
    const now = Date.now();
    const origInvites = this.invites.length;
    this.invites = this.invites.filter((inv) => inv && inv.expiresAt > now);
    if (this.invites.length !== origInvites) {
      atomicWriteJson(this.invitesFile, this.invites);
    }

    let sessionsChanged = false;
    for (const [hash, sess] of Object.entries(this.sessions)) {
      if (!sess || sess.expiresAt <= now || !this.users[sess.pubkey]) {
        delete this.sessions[hash];
        sessionsChanged = true;
      }
    }
    if (sessionsChanged) atomicWriteJson(this.sessionsFile, this.sessions);
  }

  reloadFromDisk() {
    this.users = readJsonOr(this.usersFile, {});
    this.invites = readJsonOr(this.invitesFile, []);
    if (!Array.isArray(this.invites)) this.invites = [];
    this.sessions = readJsonOr(this.sessionsFile, {});
    this._syncBootstrapUsers();
    this._pruneExpired();
  }

  // -------------------------------------------------------------------------
  // Users & Roles
  // -------------------------------------------------------------------------
  getUser(pubkeyOrNpub) {
    this.reloadFromDisk();
    let pk;
    try {
      pk = decodePubkeyHex(pubkeyOrNpub);
    } catch {
      return null;
    }
    const u = this.users[pk];
    if (!u) return null;
    return {
      ...u,
      npub: u.npub || encodeNpub(pk),
      bootstrap: this.bootstrapAdminSet.has(pk),
    };
  }

  listUsers() {
    this.reloadFromDisk();
    return Object.values(this.users)
      .map((u) => ({
        pubkey: u.pubkey,
        npub: u.npub || encodeNpub(u.pubkey),
        role: this.bootstrapAdminSet.has(u.pubkey) ? "admin" : u.role === "admin" ? "admin" : "user",
        label: u.label || "",
        createdAt: u.createdAt || 0,
        bootstrap: this.bootstrapAdminSet.has(u.pubkey),
      }))
      .sort((a, b) => {
        if (a.role !== b.role) return a.role === "admin" ? -1 : 1;
        return (a.label || a.npub).localeCompare(b.label || b.npub);
      });
  }

  upsertUser({ pubkey: rawPubkey, role = "user", label = "", createdBy = "" }) {
    this.reloadFromDisk();
    const pk = decodePubkeyHex(rawPubkey);
    const cleanRole = role === "admin" ? "admin" : "user";
    if (this.bootstrapAdminSet.has(pk) && cleanRole !== "admin") {
      throw new Error("Cannot demote a bootstrap admin configured via HIVEPOD_ADMINS.");
    }
    const existing = this.users[pk];
    this.users[pk] = {
      pubkey: pk,
      npub: encodeNpub(pk),
      role: cleanRole,
      label: String(label || existing?.label || "").trim().slice(0, 64),
      createdAt: existing?.createdAt || Date.now(),
      createdBy: existing?.createdBy || createdBy || "admin",
    };
    atomicWriteJson(this.usersFile, this.users);
    return this.getUser(pk);
  }

  removeUser(pubkeyOrNpub) {
    this.reloadFromDisk();
    const pk = decodePubkeyHex(pubkeyOrNpub);
    if (this.bootstrapAdminSet.has(pk)) {
      throw new Error("Cannot remove a bootstrap admin configured via HIVEPOD_ADMINS.");
    }
    if (this.users[pk]) {
      delete this.users[pk];
      atomicWriteJson(this.usersFile, this.users);
    }
    this.revokeSessionsForPubkey(pk);
    const before = this.invites.length;
    this.invites = this.invites.filter((i) => i.pubkey !== pk);
    if (this.invites.length !== before) atomicWriteJson(this.invitesFile, this.invites);
  }

  // -------------------------------------------------------------------------
  // Pairing Invites & Sessions
  // -------------------------------------------------------------------------
  hasActiveSessions() {
    this.reloadFromDisk();
    return Object.keys(this.sessions).length > 0;
  }

  createInvite({ pubkey: rawPubkey, role, label, ttlMs = DEFAULT_INVITE_TTL_MS, createdBy = "" }) {
    this.reloadFromDisk();
    const pk = decodePubkeyHex(rawPubkey);
    let user = this.users[pk];
    if (!user) {
      user = this.upsertUser({ pubkey: pk, role: role || "user", label: label || "", createdBy });
    } else if (role && !this.bootstrapAdminSet.has(pk) && user.role !== role) {
      user = this.upsertUser({ pubkey: pk, role, label: label || user.label, createdBy });
    }
    const code = generatePairingCode();
    const now = Date.now();
    const clampedTtl = Math.max(60_000, Math.min(Number(ttlMs) || DEFAULT_INVITE_TTL_MS, 7 * 24 * 60 * 60 * 1000));
    const rec = {
      id: crypto.randomBytes(6).toString("hex"),
      codeHash: sha256Hex(normalizeCode(code)),
      pubkey: pk,
      npub: encodeNpub(pk),
      role: user.role,
      label: user.label || "",
      createdAt: now,
      expiresAt: now + clampedTtl,
      createdBy: createdBy || "admin",
    };
    this.invites.push(rec);
    atomicWriteJson(this.invitesFile, this.invites);
    return {
      id: rec.id,
      code,
      pubkey: rec.pubkey,
      npub: rec.npub,
      role: rec.role,
      label: rec.label,
      expiresAt: rec.expiresAt,
    };
  }

  createBootstrapInviteIfNeeded() {
    this.reloadFromDisk();
    if (Object.keys(this.sessions).length > 0) return null;
    const firstAdmin = [...this.bootstrapAdminSet][0] || this.listUsers().find((u) => u.role === "admin")?.pubkey;
    if (!firstAdmin) return null;
    return this.createInvite({
      pubkey: firstAdmin,
      role: "admin",
      ttlMs: BOOTSTRAP_INVITE_TTL_MS,
      createdBy: "bootstrap",
    });
  }

  listInvites() {
    this.reloadFromDisk();
    return this.invites.map(({ id, pubkey, npub, role, label, createdAt, expiresAt }) => ({
      id,
      pubkey,
      npub,
      role,
      label,
      createdAt,
      expiresAt,
    }));
  }

  revokeInvite(id) {
    this.reloadFromDisk();
    const before = this.invites.length;
    this.invites = this.invites.filter((i) => i.id !== id);
    if (this.invites.length !== before) {
      atomicWriteJson(this.invitesFile, this.invites);
    }
  }

  redeemInvite(code, deviceName = "Buzz Desktop") {
    this.reloadFromDisk();
    const clean = normalizeCode(code);
    if (!clean) throw new Error("Pairing code is required.");
    const hash = sha256Hex(clean);
    const idx = this.invites.findIndex((i) => i.codeHash === hash);
    if (idx < 0) {
      throw new Error("Invalid or expired pairing code.");
    }
    const inv = this.invites[idx];
    this.invites.splice(idx, 1);
    atomicWriteJson(this.invitesFile, this.invites);

    const user = this.getUser(inv.pubkey);
    if (!user) {
      throw new Error("User is no longer authorized on this daemon.");
    }

    const token = `hp_${crypto.randomBytes(32).toString("hex")}`;
    const tokenHash = sha256Hex(token);
    const now = Date.now();
    this.sessions[tokenHash] = {
      pubkey: user.pubkey,
      deviceName: String(deviceName || "Buzz Desktop").slice(0, 80),
      createdAt: now,
      lastSeenAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };
    atomicWriteJson(this.sessionsFile, this.sessions);
    return { token, user };
  }

  authenticateToken(token) {
    this.reloadFromDisk();
    const raw = String(token || "").trim();
    if (!raw.startsWith("hp_")) return null;
    const hash = sha256Hex(raw);
    const sess = this.sessions[hash];
    if (!sess || sess.expiresAt <= Date.now()) return null;
    const user = this.getUser(sess.pubkey);
    if (!user) return null;
    const now = Date.now();
    if (now - (sess.lastSeenAt || 0) > 60_000) {
      sess.lastSeenAt = now;
      sess.expiresAt = now + SESSION_TTL_MS;
      atomicWriteJson(this.sessionsFile, this.sessions);
    }
    return { tokenHash: hash, user, deviceName: sess.deviceName };
  }

  revokeToken(token) {
    this.reloadFromDisk();
    const hash = sha256Hex(String(token || "").trim());
    if (this.sessions[hash]) {
      delete this.sessions[hash];
      atomicWriteJson(this.sessionsFile, this.sessions);
    }
  }

  revokeSessionsForPubkey(pubkey) {
    let changed = false;
    for (const [hash, sess] of Object.entries(this.sessions)) {
      if (sess.pubkey === pubkey) {
        delete this.sessions[hash];
        changed = true;
      }
    }
    if (changed) atomicWriteJson(this.sessionsFile, this.sessions);
  }

  // -------------------------------------------------------------------------
  // Server-side Tool Secrets
  // -------------------------------------------------------------------------
  isToolConfigured(toolId) {
    const entries = this.tools[toolId];
    if (!entries || !Object.keys(entries).length) return false;
    const def = TOOL_DEFINITIONS.find((d) => d.id === toolId);
    if (!def || !def.requiredKeys.length) return Object.keys(entries).length > 0;
    return def.requiredKeys.every((k) => Boolean(String(entries[k] || "").trim()));
  }

  getToolsSummary() {
    return TOOL_DEFINITIONS.map((def) => {
      const entries = this.tools[def.id] || {};
      const keys = Object.keys(entries).sort();
      return {
        id: def.id,
        title: def.title,
        subtitle: def.subtitle,
        configured: this.isToolConfigured(def.id),
        keyCount: keys.length,
        keys,
      };
    });
  }

  getToolsFull() {
    const out = {};
    for (const def of TOOL_DEFINITIONS) {
      if (this.tools[def.id] && Object.keys(this.tools[def.id]).length) {
        out[def.id] = { ...this.tools[def.id] };
      }
    }
    return out;
  }

  setToolEntries(toolId, rawEntries) {
    if (!TOOL_DEFINITIONS.some((d) => d.id === toolId)) {
      throw new Error(`Unknown tool ID: ${toolId}`);
    }
    const clean = sanitizeEntries(rawEntries);
    if (Object.keys(clean).length) {
      this.tools[toolId] = clean;
    } else {
      delete this.tools[toolId];
    }
    atomicWriteJson(this.toolsFile, this.tools);
    return this.getToolsSummary();
  }

  clearTool(toolId) {
    if (toolId in this.tools) {
      delete this.tools[toolId];
      atomicWriteJson(this.toolsFile, this.tools);
    }
    return this.getToolsSummary();
  }

  importEnvSnippet(text) {
    const parsed = parseEnvText(text);
    const touched = new Set();
    let importedCount = 0;
    for (const [key, val] of Object.entries(parsed)) {
      const toolId = KEY_TO_TOOL_ID.get(key) || "custom";
      const cur = { ...(this.tools[toolId] || {}) };
      cur[key] = val;
      this.tools[toolId] = cur;
      touched.add(toolId);
      importedCount += 1;
    }
    if (importedCount > 0) {
      atomicWriteJson(this.toolsFile, this.tools);
    }
    return { importedCount, toolIds: [...touched], summary: this.getToolsSummary() };
  }

  compileToolsEntries(enabledTools) {
    const merged = {};
    for (const toolId of enabledTools || []) {
      const entries = this.tools[toolId];
      if (!entries) continue;
      for (const [k, v] of Object.entries(entries)) {
        if (v) merged[k] = v;
      }
    }
    return merged;
  }

  // -------------------------------------------------------------------------
  // Agent Ownership Registry
  // -------------------------------------------------------------------------
  recordAgent(pubkey, patch) {
    const pk = String(pubkey || "").toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(pk)) return;
    const prev = this.agents[pk] || {};
    this.agents[pk] = {
      ...prev,
      ...patch,
      pubkey: pk,
      updatedAt: Date.now(),
      createdAt: prev.createdAt || Date.now(),
    };
    atomicWriteJson(this.agentsFile, this.agents);
  }

  getAgentRecord(pubkey) {
    return this.agents[String(pubkey || "").toLowerCase()] || null;
  }

  deleteAgentRecord(pubkey) {
    const pk = String(pubkey || "").toLowerCase();
    if (pk in this.agents) {
      delete this.agents[pk];
      atomicWriteJson(this.agentsFile, this.agents);
    }
  }
}
