#!/usr/bin/env node
// Hivepod Daemon — WebSocket + HTTP control plane for self-hosted Buzz agents.
// Zero third-party dependencies (Node.js built-ins only).

import http from "node:http";
import { attachWebSocketServer } from "./ws-server.mjs";
import { DaemonStore } from "./store.mjs";
import { DockerOps, namesFor } from "./docker-ops.mjs";

const VERSION = "0.1.0";
const PORT = Number(process.env.HIVEPOD_PORT || 8443);
const BIND = process.env.HIVEPOD_BIND || "0.0.0.0";
const SERVER_NAME = (process.env.HIVEPOD_NAME || "Hivepod Daemon").trim();
const PUBLIC_HOST = (process.env.HIVEPOD_PUBLIC_HOST || "").trim();
const DATA_DIR = process.env.HIVEPOD_DATA_DIR || "/data";
const DEFAULT_IMAGE = (process.env.HIVEPOD_SANDBOX_IMAGE || "ghcr.io/roks0n/hivepod:latest").trim();
const ALLOWED_IMAGES = (process.env.HIVEPOD_ALLOWED_IMAGES || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const MAX_MEMORY = process.env.HIVEPOD_MAX_MEMORY || "4g";
const MAX_CPUS = process.env.HIVEPOD_MAX_CPUS || "2";

const store = new DaemonStore({
  dataDir: DATA_DIR,
  bootstrapAdmins: process.env.HIVEPOD_ADMINS || "",
  bootstrapUsers: process.env.HIVEPOD_USERS || "",
});

const docker = new DockerOps({
  store,
  defaultImage: DEFAULT_IMAGE,
  allowedImagePrefixes: ALLOWED_IMAGES,
  maxMemory: MAX_MEMORY,
  maxCpus: MAX_CPUS,
});

function formatConnectUri(code) {
  const host = PUBLIC_HOST || `localhost:${PORT}`;
  const cleanHost = host.replace(/^(https?|wss?|hivepod):\/\//i, "").replace(/\/+$/, "");
  return `hivepod://${cleanHost}?code=${encodeURIComponent(code)}`;
}

class RpcError extends Error {
  constructor(code, message) {
    super(message);
    this.rpcCode = code;
  }
}

function requireAuth(state) {
  if (!state.user) throw new RpcError("UNAUTHENTICATED", "Sign in to this Hivepod daemon first.");
  // Re-check live user record in case admin revoked or changed role.
  const fresh = store.getUser(state.user.pubkey);
  if (!fresh) {
    state.user = null;
    state.token = null;
    throw new RpcError("UNAUTHORIZED", "Your Nostr account no longer has access to this daemon.");
  }
  state.user = fresh;
  return fresh;
}

function requireAdmin(state) {
  const user = requireAuth(state);
  if (user.role !== "admin") {
    throw new RpcError("FORBIDDEN", "This action requires Admin role on this Hivepod daemon.");
  }
  return user;
}

async function assertCanManageAgent(state, pubkey) {
  const user = requireAuth(state);
  if (user.role === "admin") return user;
  const owner = await docker.resolveAgentOwner(pubkey);
  if (!owner || owner !== user.pubkey) {
    throw new RpcError("FORBIDDEN", "You can only manage agents owned by your Nostr account.");
  }
  return user;
}

async function assertCanAccessVolume(state, volumeName) {
  const user = requireAuth(state);
  if (user.role === "admin") return user;
  const match = /^buzz-standalone-([a-z0-9]{12})_home$/.exec(String(volumeName || "").trim());
  if (!match) {
    throw new RpcError("FORBIDDEN", "Only Admins can manage shared auth volumes.");
  }
  const containers = await docker.listContainers();
  const mine = containers.find(
    (c) => c.ownerPubkey === user.pubkey && namesFor(c.pubkey).homeVol === volumeName,
  );
  if (!mine) {
    throw new RpcError("FORBIDDEN", "You can only manage auth for your own agents.");
  }
  return user;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method === "GET" && (url.pathname === "/health" || url.pathname === "/")) {
    res.writeHead(200);
    res.end(
      JSON.stringify({
        ok: true,
        name: SERVER_NAME,
        version: VERSION,
        wsPath: "/ws",
      }),
    );
    return;
  }
  res.writeHead(404);
  res.end(JSON.stringify({ error: "Not found" }));
});

attachWebSocketServer(server, {
  path: "/ws",
  onConnection(client) {
    const state = {
      user: null,
      token: null,
      activeLogins: new Map(),
    };

    client.onClose(() => {
      for (const sess of state.activeLogins.values()) {
        try {
          sess.cancel();
        } catch {
          // Ignore.
        }
      }
      state.activeLogins.clear();
    });

    async function dispatch(method, params = {}) {
      switch (method) {
        case "server.info":
          return {
            name: SERVER_NAME,
            version: VERSION,
            defaultImage: DEFAULT_IMAGE,
            publicHost: PUBLIC_HOST,
          };

        case "auth.redeem": {
          const { token, user } = store.redeemInvite(params.code, params.deviceName);
          state.user = user;
          state.token = token;
          return {
            token,
            user,
            server: {
              name: SERVER_NAME,
              version: VERSION,
              defaultImage: DEFAULT_IMAGE,
              publicHost: PUBLIC_HOST,
            },
          };
        }

        case "auth.resume": {
          const auth = store.authenticateToken(params.token);
          if (!auth) throw new RpcError("UNAUTHENTICATED", "Session expired or revoked.");
          state.user = auth.user;
          state.token = params.token;
          return {
            user: auth.user,
            server: {
              name: SERVER_NAME,
              version: VERSION,
              defaultImage: DEFAULT_IMAGE,
              publicHost: PUBLIC_HOST,
            },
          };
        }

        case "auth.whoami":
          return { user: requireAuth(state) };

        case "auth.logout": {
          if (state.token) store.revokeToken(state.token);
          state.user = null;
          state.token = null;
          return { ok: true };
        }

        // --- System ---
        case "system.status": {
          requireAuth(state);
          return docker.checkStatus();
        }

        case "system.pullImage": {
          requireAdmin(state);
          return docker.pullImage(params.image || DEFAULT_IMAGE, {
            onProgress: (chunk) => {
              client.sendJson({ event: "pull.progress", data: { chunk } });
            },
          });
        }

        // --- Tools (RBAC-separated!) ---
        case "tools.summary": {
          requireAuth(state);
          return { tools: store.getToolsSummary() };
        }

        case "tools.get": {
          requireAdmin(state);
          return { tools: store.getToolsFull(), summary: store.getToolsSummary() };
        }

        case "tools.set": {
          requireAdmin(state);
          return { summary: store.setToolEntries(params.toolId, params.entries) };
        }

        case "tools.clear": {
          requireAdmin(state);
          return { summary: store.clearTool(params.toolId) };
        }

        case "tools.importEnv": {
          requireAdmin(state);
          return store.importEnvSnippet(params.text);
        }

        // --- Users & Invites (Admin only) ---
        case "users.list": {
          requireAdmin(state);
          return {
            users: store.listUsers(),
            invites: store.listInvites(),
          };
        }

        case "users.upsert": {
          const admin = requireAdmin(state);
          const user = store.upsertUser({
            pubkey: params.pubkey,
            role: params.role,
            label: params.label,
            createdBy: admin.pubkey,
          });
          return { user };
        }

        case "users.remove": {
          requireAdmin(state);
          store.removeUser(params.pubkey);
          return { ok: true };
        }

        case "users.createInvite": {
          const admin = requireAdmin(state);
          const invite = store.createInvite({
            pubkey: params.pubkey,
            role: params.role,
            label: params.label,
            ttlMs: params.ttlMs,
            createdBy: admin.pubkey,
          });
          return {
            ...invite,
            connectUri: formatConnectUri(invite.code),
          };
        }

        case "users.revokeInvite": {
          requireAdmin(state);
          store.revokeInvite(params.id);
          return { ok: true };
        }

        // --- Agents (Admins see all; Users see & manage their own) ---
        case "agents.list": {
          const user = requireAuth(state);
          const all = await docker.listContainers();
          const filtered =
            user.role === "admin" ? all : all.filter((c) => c.ownerPubkey === user.pubkey);
          return { agents: filtered };
        }

        case "agents.provision": {
          const user = requireAuth(state);
          return docker.provision(params, user);
        }

        case "agents.activate": {
          const user = requireAuth(state);
          return docker.activate(params, user);
        }

        case "agents.profile": {
          await assertCanManageAgent(state, params.pubkey);
          await docker.runCtl(params.pubkey, "publish-profile", {
            network: true,
            payload: {
              name: params.name,
              picture: params.picture || "",
              community: params.community,
            },
            timeoutMs: 25_000,
          });
          return { ok: true };
        }

        case "agents.getConfig": {
          await assertCanManageAgent(state, params.pubkey);
          return docker.runCtl(params.pubkey, "get-config", { readOnly: true });
        }

        case "agents.updateConfig": {
          const user = await assertCanManageAgent(state, params.pubkey);
          return docker.updateConfig(params, user);
        }

        case "agents.getInstructions": {
          await assertCanManageAgent(state, params.pubkey);
          return docker.runCtl(params.pubkey, "get-instructions", { readOnly: true });
        }

        case "agents.setInstructions": {
          await assertCanManageAgent(state, params.pubkey);
          await docker.runCtl(params.pubkey, "set-instructions", {
            payload: { instructions: String(params.instructions || "") },
          });
          const status = await docker.getContainerStatus(params.pubkey);
          if (status.running) {
            await docker.execDocker(["restart", namesFor(params.pubkey).containerName], {
              timeoutMs: 20_000,
            });
          }
          return { ok: true };
        }

        case "agents.status": {
          await assertCanManageAgent(state, params.pubkey);
          return docker.getContainerStatus(params.pubkey);
        }

        case "agents.start": {
          await assertCanManageAgent(state, params.pubkey);
          return docker.containerAction(params.pubkey, "start");
        }

        case "agents.stop": {
          await assertCanManageAgent(state, params.pubkey);
          return docker.containerAction(params.pubkey, "stop");
        }

        case "agents.restart": {
          await assertCanManageAgent(state, params.pubkey);
          return docker.containerAction(params.pubkey, "restart");
        }

        case "agents.remove": {
          await assertCanManageAgent(state, params.pubkey);
          return docker.removeAgent(params.pubkey);
        }

        case "agents.logs": {
          await assertCanManageAgent(state, params.pubkey);
          return docker.getLogs(params.pubkey, params.tail);
        }

        case "agents.transcripts.list": {
          await assertCanManageAgent(state, params.pubkey);
          return docker.runCtl(params.pubkey, "transcripts-list", { readOnly: true });
        }

        case "agents.transcripts.read": {
          await assertCanManageAgent(state, params.pubkey);
          return docker.runCtl(params.pubkey, "transcripts-read", {
            readOnly: true,
            payload: { key: params.key },
          });
        }

        case "agents.transcripts.clear": {
          await assertCanManageAgent(state, params.pubkey);
          return docker.runCtl(params.pubkey, "transcripts-clear", {
            payload: params.key ? { key: params.key } : { all: true },
          });
        }

        // --- Runtime OAuth logins ---
        case "login.check": {
          requireAuth(state);
          return docker.checkVolumeAuth(params.runtimeKey, params.volumeName, params.image);
        }

        case "login.logout": {
          await assertCanAccessVolume(state, params.volumeName);
          return docker.logoutVolume(params.runtimeKey, params.volumeName, params.image);
        }

        case "login.start": {
          await assertCanAccessVolume(state, params.volumeName);
          const session = await docker.startInteractiveLogin({
            runtimeKey: params.runtimeKey,
            volumeName: params.volumeName,
            image: params.image,
            onDone: (done) => {
              state.activeLogins.delete(done.sessionId);
              client.sendJson({ event: "login.done", data: done });
            },
          });
          state.activeLogins.set(session.sessionId, session);
          return session.info;
        }

        case "login.submit": {
          requireAuth(state);
          const session = state.activeLogins.get(params.sessionId);
          if (!session) throw new RpcError("NOT_FOUND", "Login session is no longer active.");
          session.submitCode(params.code);
          return { ok: true };
        }

        case "login.cancel": {
          requireAuth(state);
          const session = state.activeLogins.get(params.sessionId);
          if (session) {
            state.activeLogins.delete(params.sessionId);
            session.cancel();
          }
          return { ok: true };
        }

        case "pi.syncConfig": {
          await assertCanAccessVolume(state, params.volumeName);
          return docker.syncPiConfig({
            volumeName: params.volumeName,
            image: params.image,
            modelsJson: params.modelsJson,
            authJson: params.authJson,
            settingsJson: params.settingsJson,
            defaultProvider: params.defaultProvider,
            defaultModel: params.defaultModel,
          });
        }

        default:
          throw new RpcError("UNKNOWN_METHOD", `Unknown RPC method: ${method}`);
      }
    }

    client.onMessage(async (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        client.sendJson({ id: null, error: { code: "BAD_JSON", message: "Invalid JSON payload." } });
        return;
      }
      const id = msg?.id ?? null;
      const method = String(msg?.method || "");
      const params = msg?.params && typeof msg.params === "object" ? msg.params : {};
      try {
        const result = await dispatch(method, params);
        client.sendJson({ id, result });
      } catch (err) {
        client.sendJson({
          id,
          error: {
            code: err instanceof RpcError ? err.rpcCode : "ERROR",
            message: err instanceof Error ? err.message : String(err),
          },
        });
      }
    });
  },
});

server.listen(PORT, BIND, () => {
  console.log(`[hivepod-daemon] v${VERSION} listening on http://${BIND}:${PORT} (WebSocket: /ws)`);
  console.log(`[hivepod-daemon] Default sandbox image: ${DEFAULT_IMAGE}`);
  const users = store.listUsers();
  console.log(
    `[hivepod-daemon] Authorized Nostr users: ${users.filter((u) => u.role === "admin").length} admin(s), ${users.filter((u) => u.role === "user").length} user(s)`,
  );
  const bootstrap = store.createBootstrapInviteIfNeeded();
  if (bootstrap) {
    console.log("");
    console.log("========================================================================");
    console.log("[hivepod-daemon] First-time Admin pairing link (valid 15 minutes):");
    console.log(`  ${formatConnectUri(bootstrap.code)}`);
    console.log(`  Admin: ${bootstrap.npub}`);
    console.log("Paste this link into Buzz Desktop → Settings → Plugins → Hivepod → Hosts");
    console.log("========================================================================");
    console.log("");
  } else if (users.length === 0) {
    console.warn(
      "[hivepod-daemon] WARNING: No admins configured! Set HIVEPOD_ADMINS=npub1... or run `hivepod-ctl pair <npub> --role admin`.",
    );
  }
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref?.();
  });
}
