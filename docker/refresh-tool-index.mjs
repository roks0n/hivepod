#!/usr/bin/env node
// Generates a compact, up-to-date CLI & MCP command index for enabled tools
// in /tmp/agent-bin, writes it to ~/.config/buzz-sandbox/tool-index.md, and
// refreshes /tmp/buzz-effective-system-prompt.md (when base prompt path is set).
// Never writes secrets, tokens, or env var values.

import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const HOME = process.env.HOME || "/home/agent";
const AGENT_BIN_DIR = process.env.AGENT_BIN_DIR || "/tmp/agent-bin";
const INDEX_FILE =
  process.env.BUZZ_TOOL_INDEX_FILE ||
  path.join(HOME, ".config", "buzz-sandbox", "tool-index.md");
const EFFECTIVE_PROMPT_FILE =
  process.env.BUZZ_EFFECTIVE_PROMPT_FILE || "/tmp/buzz-effective-system-prompt.md";
const BASE_PROMPT_FILE = process.env.BUZZ_BASE_SYSTEM_PROMPT_FILE || "";
const BASE_PROMPT_INLINE = process.env.BUZZ_BASE_SYSTEM_PROMPT_INLINE || "";
const MCP_PROBE_TIMEOUT_MS = Number(process.env.BUZZ_MCP_PROBE_TIMEOUT_MS || "5000");

function atomicWrite(dest, content, mode = 0o644) {
  const dir = path.dirname(dest);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(dest)}.tmp.${process.pid}.${crypto.randomBytes(4).toString("hex")}`);
  fs.writeFileSync(tmp, content, { mode });
  fs.renameSync(tmp, dest);
}

function isExec(binName) {
  const full = path.join(AGENT_BIN_DIR, binName);
  try {
    fs.accessSync(full, fs.constants.X_OK);
    return full;
  } catch {
    return null;
  }
}

function runQuick(binPath, args, timeoutMs = 3000) {
  try {
    const res = spawnSync(binPath, args, {
      encoding: "utf8",
      timeout: timeoutMs,
      maxBuffer: 256 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return {
      ok: res.status === 0,
      text: `${res.stdout || ""}${res.stderr || ""}`.trim(),
    };
  } catch {
    return { ok: false, text: "" };
  }
}

function compactHelpSection(rawText, maxLines = 28) {
  if (!rawText) return [];
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+$/g, ""))
    .filter((l) => l.trim().length > 0);
  return lines.slice(0, maxLines);
}

function probeMcpTools(serverName, binPath, args = []) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (tools) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.kill("SIGTERM");
      } catch {
        // Ignore.
      }
      resolve(tools);
    };

    let child;
    try {
      child = spawn(binPath, args, {
        stdio: ["pipe", "pipe", "ignore"],
        env: process.env,
      });
    } catch {
      resolve(null);
      return;
    }

    let buf = "";
    const timer = setTimeout(() => finish(null), MCP_PROBE_TIMEOUT_MS);

    child.on("error", () => finish(null));
    child.on("exit", () => finish(null));
    child.stdin.on("error", () => {});

    const send = (obj) => {
      try {
        if (!child.stdin.destroyed) {
          child.stdin.write(`${JSON.stringify(obj)}\n`);
        }
      } catch {
        // Ignore.
      }
    };

    child.stdout.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      let idx;
      while ((idx = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line || line[0] !== "{") continue;
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg.id === 1 && msg.result) {
          send({ jsonrpc: "2.0", method: "notifications/initialized", params: {} });
          send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
        } else if (msg.id === 2) {
          const tools = Array.isArray(msg.result?.tools) ? msg.result.tools : [];
          const compact = tools
            .map((t) => {
              const name = typeof t?.name === "string" ? t.name.trim() : "";
              if (!name) return null;
              const desc =
                typeof t?.description === "string"
                  ? t.description.replace(/\s+/g, " ").trim().slice(0, 110)
                  : "";
              return { name, desc };
            })
            .filter(Boolean);
          finish(compact);
          return;
        }
      }
    });

    send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "buzz-tool-index", version: "1.0.0" },
      },
    });
  });
}

async function buildIndexMarkdown() {
  const nowIso = new Date().toISOString();
  const enabledBins = [];
  for (const name of ["buzz", "gh", "aws", "sentry-cli", "sentry-mcp", "mcp-grafana", "alchemy-usage-mcp"]) {
    const p = isExec(name);
    if (p) enabledBins.push({ name, path: p });
  }

  const lines = [
    "## Sandbox Tool & Command Index (Auto-Refreshed)",
    `Generated: ${nowIso} (refreshes on container start and every 24h; full file at \`${INDEX_FILE}\`).`,
    "",
    "**Efficiency rules:**",
    "- Use the exact commands and MCP tool names listed below directly—do **not** run `--help` to rediscover them.",
    "- For casual greetings or simple questions that need no external data, reply directly without probing CLIs or MCP servers.",
    "",
    `Enabled credential-gated tools: ${enabledBins.length ? enabledBins.map((b) => `\`${b.name}\``).join(", ") : "none"}.`,
  ];

  // 1. Buzz CLI (exact send syntax + subcommands)
  const buzzBin = isExec("buzz");
  if (buzzBin) {
    const sendHelp = runQuick(buzzBin, ["messages", "send", "--help"]);
    const topHelp = runQuick(buzzBin, ["--help"]);
    lines.push("", "### `buzz` CLI (Buzz relay messaging)");
    lines.push(
      "Reply syntax (use directly, no `--help` needed):",
      "```bash",
      'buzz messages send --channel <channel_id> --reply-to <event_id> --mention <sender_hex> --content "your reply"',
      "# For multi-line or markdown replies, pipe via stdin with `--content -`:",
      "printf '%s' 'reply text' | buzz messages send --channel <channel_id> --reply-to <event_id> --content -",
      "```",
    );
    if (sendHelp.ok && sendHelp.text) {
      const flagLines = sendHelp.text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.startsWith("-"));
      if (flagLines.length) {
        lines.push("`buzz messages send` flags: " + flagLines.slice(0, 14).join(" | "));
      }
    }
    if (topHelp.ok && topHelp.text) {
      const subCmds = [];
      let inCmds = false;
      for (const raw of topHelp.text.split(/\r?\n/)) {
        const trimmed = raw.trim();
        if (/^commands:/i.test(trimmed)) {
          inCmds = true;
          continue;
        }
        if (inCmds) {
          if (!trimmed || /^[a-z]+:$/i.test(trimmed)) {
            if (subCmds.length) break;
            continue;
          }
          const m = /^([a-z0-9_-]+)\s+(.*)$/i.exec(trimmed);
          if (m) subCmds.push(`\`${m[1]}\` (${m[2].slice(0, 50)})`);
        }
      }
      if (subCmds.length) {
        lines.push("`buzz` subcommands: " + subCmds.slice(0, 14).join(", "));
      }
    }
  }

  // 2. Other enabled CLIs
  const cliSummaries = [];
  const ghBin = isExec("gh");
  if (ghBin) cliSummaries.push("`gh` (GitHub CLI: `gh repo list`, `gh pr view/diff/list`, `gh issue list`, `gh api`)");
  const awsBin = isExec("aws");
  if (awsBin) cliSummaries.push("`aws` (AWS CLI v2: read-only `describe-*`, `list-*`, `get-*`, `sts get-caller-identity`)");
  const sentryCli = isExec("sentry-cli");
  if (sentryCli) cliSummaries.push("`sentry-cli` (Sentry CLI: `issues`, `events`, `releases`, `projects`)");
  const alchemyBin = isExec("alchemy-usage-mcp");
  if (alchemyBin) cliSummaries.push("`alchemy-usage-mcp` (read-only Alchemy Usage CLI/MCP: `alchemy-usage-mcp summary`, `alchemy-usage-mcp time-series --start YYYY-MM-DD --granularity day --group-by app,network,method`)");
  if (cliSummaries.length) {
    lines.push("", "### Enabled CLIs", ...cliSummaries.map((s) => `- ${s}`));
  }

  // 3. Probe enabled MCP servers in parallel for exact tool names
  const mcpProbes = [];
  const sentryMcp = isExec("sentry-mcp");
  if (sentryMcp) {
    mcpProbes.push(
      probeMcpTools("sentry", sentryMcp, []).then((tools) => ({
        name: "sentry",
        tools,
      })),
    );
  }
  const grafanaMcp = isExec("mcp-grafana");
  if (grafanaMcp) {
    mcpProbes.push(
      probeMcpTools("grafana", grafanaMcp, ["-t", "stdio"]).then((tools) => ({
        name: "grafana",
        tools,
      })),
    );
  }
  const alchemyMcp = isExec("alchemy-usage-mcp");
  if (alchemyMcp) {
    mcpProbes.push(
      probeMcpTools("alchemy", alchemyMcp, []).then((tools) => ({
        name: "alchemy",
        tools,
      })),
    );
  }

  if (mcpProbes.length) {
    const results = await Promise.all(mcpProbes);
    lines.push("", "### Enabled MCP Servers & Tools");
    for (const { name, tools } of results) {
      if (Array.isArray(tools) && tools.length) {
        lines.push(`- **\`${name}\`** (${tools.length} tools):`);
        // Keep compact: list tool names with concise descriptions up to 30 tools
        if (tools.length <= 20) {
          for (const t of tools) {
            lines.push(`  - \`${t.name}\`${t.desc ? ` — ${t.desc}` : ""}`);
          }
        } else {
          lines.push(`  - Tools: ${tools.map((t) => `\`${t.name}\``).join(", ")}`);
        }
      } else {
        lines.push(`- **\`${name}\`**: configured (tool discovery timed out or unavailable at index time).`);
      }
    }
  }

  return `${lines.join("\n").trim()}\n`;
}

function writeEffectivePrompt(indexMd) {
  let base = "";
  if (BASE_PROMPT_INLINE.trim()) {
    base = BASE_PROMPT_INLINE.trim();
  } else if (BASE_PROMPT_FILE && fs.existsSync(BASE_PROMPT_FILE)) {
    try {
      base = fs.readFileSync(BASE_PROMPT_FILE, "utf8").trim();
    } catch {
      base = "";
    }
  }
  const combined = base ? `${base}\n\n${indexMd}` : indexMd;
  atomicWrite(EFFECTIVE_PROMPT_FILE, combined, 0o644);
}

async function main() {
  const indexMd = await buildIndexMarkdown();
  atomicWrite(INDEX_FILE, indexMd, 0o644);
  if (process.env.BUZZ_UPDATE_EFFECTIVE_PROMPT === "1") {
    writeEffectivePrompt(indexMd);
  }
}

main().catch((err) => {
  process.stderr.write(`[buzz-tool-index] WARN: ${err?.message || err}\n`);
  process.exit(0);
});
