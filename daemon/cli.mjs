#!/usr/bin/env node
// CLI helper installed as /usr/local/bin/hivepod-ctl inside hivepod-daemon.
// Usage:
//   hivepod-ctl pair <npub-or-hex> [--role admin|user] [--label name] [--ttl 15m]
//   hivepod-ctl add-user <npub-or-hex> [--role admin|user] [--label name]
//   hivepod-ctl remove-user <npub-or-hex>
//   hivepod-ctl users

import { DaemonStore } from "./store.mjs";

const DATA_DIR = process.env.HIVEPOD_DATA_DIR || "/data";
const PUBLIC_HOST = (process.env.HIVEPOD_PUBLIC_HOST || "").trim();
const PORT = Number(process.env.HIVEPOD_PORT || 8443);

const store = new DaemonStore({
  dataDir: DATA_DIR,
  bootstrapAdmins: process.env.HIVEPOD_ADMINS || "",
  bootstrapUsers: process.env.HIVEPOD_USERS || "",
});

function parseDurationMs(raw, fallbackMs) {
  const m = /^(\d+)\s*([smhd])?$/i.exec(String(raw || "").trim());
  if (!m) return fallbackMs;
  const n = Number(m[1]);
  const u = (m[2] || "m").toLowerCase();
  const mult = u === "d" ? 86400_000 : u === "h" ? 3600_000 : u === "m" ? 60_000 : 1000;
  return n * mult;
}

function parseFlags(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
      flags[key] = val;
    } else {
      pos.push(a);
    }
  }
  return { pos, flags };
}

function formatConnectUri(code) {
  const host = PUBLIC_HOST || `localhost:${PORT}`;
  const cleanHost = host.replace(/^(https?|wss?|hivepod):\/\//i, "").replace(/\/+$/, "");
  return `hivepod://${cleanHost}?code=${encodeURIComponent(code)}`;
}

const [, , cmd, ...rest] = process.argv;
const { pos, flags } = parseFlags(rest);

try {
  if (cmd === "pair" || cmd === "invite") {
    const target = pos[0];
    if (!target) throw new Error("Usage: hivepod-ctl pair <npub-or-hex> [--role admin|user] [--label name] [--ttl 15m]");
    const ttlMs = parseDurationMs(flags.ttl, 15 * 60_000);
    const inv = store.createInvite({
      pubkey: target,
      role: flags.role,
      label: flags.label,
      ttlMs,
      createdBy: "cli",
    });
    console.log(`Pairing link for ${inv.npub} (${inv.role}):`);
    console.log(`  ${formatConnectUri(inv.code)}`);
    console.log(`Expires at: ${new Date(inv.expiresAt).toISOString()}`);
  } else if (cmd === "add-user") {
    const target = pos[0];
    if (!target) throw new Error("Usage: hivepod-ctl add-user <npub-or-hex> [--role admin|user] [--label name]");
    const u = store.upsertUser({
      pubkey: target,
      role: flags.role || "user",
      label: flags.label || "",
      createdBy: "cli",
    });
    console.log(`Saved ${u.role}: ${u.npub}${u.label ? ` (${u.label})` : ""}`);
  } else if (cmd === "remove-user") {
    const target = pos[0];
    if (!target) throw new Error("Usage: hivepod-ctl remove-user <npub-or-hex>");
    store.removeUser(target);
    console.log("Removed user and revoked sessions.");
  } else if (cmd === "users") {
    const users = store.listUsers();
    if (!users.length) {
      console.log("No users configured.");
    } else {
      for (const u of users) {
        console.log(`${u.role.padEnd(6)} ${u.npub}${u.label ? `  (${u.label})` : ""}${u.bootstrap ? "  [env]" : ""}`);
      }
    }
  } else {
    console.error("Usage: hivepod-ctl <pair|add-user|remove-user|users>");
    process.exit(2);
  }
} catch (err) {
  console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
