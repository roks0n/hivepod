#!/usr/bin/env node
// Generates a compact, runtime-aware CLI & MCP tool index, credential-gated
// progressive-disclosure SKILL.md files, and native global rules blocks across
// Antigravity, Claude Code, Codex, OpenCode, and Pi.
// Never writes secrets, tokens, or raw credential env var values.

import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const INDEX_SCHEMA_VERSION = 2;
const HOME = process.env.HOME || "/home/agent";
const AGENT_BIN_DIR = process.env.AGENT_BIN_DIR || "/tmp/agent-bin";
const SANDBOX_CONFIG_DIR = path.join(HOME, ".config", "buzz-sandbox");
const INDEX_FILE =
  process.env.BUZZ_TOOL_INDEX_FILE || path.join(SANDBOX_CONFIG_DIR, "tool-index.md");
const SKILLS_ROOT =
  process.env.BUZZ_TOOL_SKILLS_DIR || path.join(SANDBOX_CONFIG_DIR, "skills");
const CACHE_FILE =
  process.env.BUZZ_TOOL_INDEX_CACHE_FILE ||
  path.join(SANDBOX_CONFIG_DIR, "tool-index-cache.json");
const EFFECTIVE_PROMPT_FILE =
  process.env.BUZZ_EFFECTIVE_PROMPT_FILE || "/tmp/buzz-effective-system-prompt.md";
const BASE_PROMPT_FILE = process.env.BUZZ_BASE_SYSTEM_PROMPT_FILE || "";
const BASE_PROMPT_INLINE = process.env.BUZZ_BASE_SYSTEM_PROMPT_INLINE || "";
const MCP_PROBE_TIMEOUT_MS = Number(process.env.BUZZ_MCP_PROBE_TIMEOUT_MS || "5000");
const CACHE_TTL_SECS = (() => {
  const raw = Number(process.env.BUZZ_TOOL_INDEX_CACHE_SECS ?? "21600");
  return Number.isFinite(raw) && raw >= 0 ? raw : 21600;
})();

const RULES_START_MARKER = "<!-- BEGIN buzz-sandbox-managed-tools -->";
const RULES_END_MARKER = "<!-- END buzz-sandbox-managed-tools -->";

const HARNESS_TARGETS = Object.freeze({
  antigravity: {
    rulesFile: path.join(HOME, ".gemini", "config", "GEMINI.md"),
    skillsDir: path.join(HOME, ".gemini", "config", "skills"),
    supportsMcp: true,
  },
  claude: {
    rulesFile: path.join(HOME, ".claude", "CLAUDE.md"),
    skillsDir: path.join(HOME, ".claude", "skills"),
    supportsMcp: true,
  },
  codex: {
    rulesFile: path.join(HOME, ".codex", "AGENTS.md"),
    skillsDir: path.join(HOME, ".codex", "skills"),
    supportsMcp: true,
  },
  opencode: {
    rulesFile: path.join(HOME, ".config", "opencode", "AGENTS.md"),
    skillsDir: path.join(HOME, ".config", "opencode", "skills"),
    supportsMcp: true,
  },
  pi: {
    rulesFile: path.join(HOME, ".pi", "agent", "AGENTS.md"),
    skillsDir: path.join(HOME, ".pi", "agent", "skills"),
    supportsMcp: false,
  },
});

function normalizeRuntime(raw) {
  const val = String(raw || "").trim().toLowerCase();
  if (val === "agy" || val === "antigravity") return "antigravity";
  if (val === "claude" || val === "claude-code") return "claude";
  if (val === "codex") return "codex";
  if (val === "opencode") return "opencode";
  if (val === "pi") return "pi";
  if (val === "buzz-agent") return "buzz-agent";
  if (val === "custom") return "custom";
  return "";
}

function parseJsonStringArray(raw, fallback) {
  if (!raw || typeof raw !== "string") return fallback;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) {
      return parsed;
    }
  } catch {
    // Fall back to default args.
  }
  return fallback;
}

function sanitizeSafeString(raw, maxLen = 120) {
  const val = String(raw || "").trim();
  if (!val || /[\r\n\0]/.test(val)) return "";
  return val.slice(0, maxLen);
}

function sanitizeUrlOrigin(raw) {
  const val = sanitizeSafeString(raw, 256);
  if (!val) return "";
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    // Allow bare hostnames (no credentials, paths, or whitespace).
    if (/^[A-Za-z0-9.-]+(?::\d{1,5})?$/.test(val)) {
      return val;
    }
    return "";
  }
}

function extractSafeDefaults() {
  // Strictly non-secret operational hints; never read tokens, keys, or passwords.
  const defaults = {};
  const sentryOrg = sanitizeSafeString(process.env.SENTRY_ORG);
  const sentryProject = sanitizeSafeString(process.env.SENTRY_PROJECT);
  const sentryHost = sanitizeUrlOrigin(process.env.SENTRY_HOST);
  const grafanaOrigin = sanitizeUrlOrigin(process.env.GRAFANA_URL);
  const awsRegion = sanitizeSafeString(process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION);
  const awsProfile = sanitizeSafeString(process.env.AWS_PROFILE);
  const ghHost = sanitizeUrlOrigin(process.env.GH_HOST);
  const githubOrg = sanitizeSafeString(process.env.GITHUB_ORG);
  const ghRepo = sanitizeSafeString(process.env.GH_REPO);
  const alchemyOrigin = sanitizeUrlOrigin(process.env.ALCHEMY_ADMIN_BASE_URL);

  if (sentryOrg) defaults.sentryOrg = sentryOrg;
  if (sentryProject) defaults.sentryProject = sentryProject;
  if (sentryHost) defaults.sentryHost = sentryHost;
  if (grafanaOrigin) defaults.grafanaOrigin = grafanaOrigin;
  if (awsRegion) defaults.awsRegion = awsRegion;
  if (awsProfile) defaults.awsProfile = awsProfile;
  if (ghHost) defaults.ghHost = ghHost;
  if (githubOrg) defaults.githubOrg = githubOrg;
  if (ghRepo) defaults.ghRepo = ghRepo;
  if (alchemyOrigin) defaults.alchemyOrigin = alchemyOrigin;
  return defaults;
}

function atomicWrite(dest, content, mode = 0o644) {
  const dir = path.dirname(dest);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(
    dir,
    `.${path.basename(dest)}.tmp.${process.pid}.${crypto.randomBytes(4).toString("hex")}`,
  );
  fs.writeFileSync(tmp, content, { mode });
  fs.renameSync(tmp, dest);
}

function safeAtomicWrite(dest, content, mode = 0o644) {
  try {
    atomicWrite(dest, content, mode);
    return true;
  } catch {
    return false;
  }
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

function extractToolParams(inputSchema) {
  if (!inputSchema || typeof inputSchema !== "object") {
    return { required: [], optional: [] };
  }
  const props =
    inputSchema.properties && typeof inputSchema.properties === "object"
      ? Object.keys(inputSchema.properties)
      : [];
  const reqSet = new Set(
    Array.isArray(inputSchema.required)
      ? inputSchema.required.filter((k) => typeof k === "string")
      : [],
  );
  const required = props.filter((k) => reqSet.has(k));
  // Preserve required keys even if omitted from properties.
  for (const k of reqSet) {
    if (!required.includes(k)) required.push(k);
  }
  const optional = props.filter((k) => !reqSet.has(k));
  return { required, optional };
}

function formatToolSignature(tool) {
  const req = Array.isArray(tool.required) ? tool.required : [];
  const opt = Array.isArray(tool.optional) ? tool.optional : [];
  const shown = [
    ...req.slice(0, 5).map((p) => `${p}*`),
    ...opt.slice(0, Math.max(0, 5 - Math.min(req.length, 5))),
  ];
  const hiddenCount = Math.max(0, req.length + opt.length - shown.length);
  if (!shown.length) return `${tool.name}()`;
  const suffix = hiddenCount > 0 ? `, +${hiddenCount}` : "";
  return `${tool.name}(${shown.join(", ")}${suffix})`;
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
              const { required, optional } = extractToolParams(t?.inputSchema);
              return { name, desc, required, optional };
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
        clientInfo: { name: "buzz-tool-index", version: String(INDEX_SCHEMA_VERSION) },
      },
    });
  });
}

function categorizeMcpTool(serverName, toolName) {
  const n = toolName.toLowerCase();
  if (serverName === "grafana") {
    if (n.includes("datasource")) return "Datasources";
    if (n.includes("dashboard") || n.includes("panel") || n.includes("folder")) return "Dashboards";
    if (n.includes("prometheus") || n.includes("metric")) return "Prometheus / Metrics";
    if (n.includes("loki") || n.includes("log")) return "Loki / Logs";
    if (n.includes("alert")) return "Alerting";
    if (n.includes("tempo") || n.includes("trace")) return "Traces";
    if (n.includes("pyroscope") || n.includes("profile")) return "Profiling";
    if (n.includes("incident") || n.includes("oncall") || n.includes("sift")) return "Incident / OnCall / Sift";
    return "Other";
  }
  if (serverName === "sentry") {
    if (n.includes("org") || n.includes("project") || n.includes("team") || n.includes("dsn") || n.includes("whoami")) {
      return "Discovery & Projects";
    }
    if (n.includes("issue") || n.includes("event") || n.includes("release") || n.includes("tag")) {
      return "Issues, Events & Releases";
    }
    if (n.includes("trace") || n.includes("span") || n.includes("log") || n.includes("search")) {
      return "Traces, Logs & Search";
    }
    if (n.includes("seer") || n.includes("analyze") || n.includes("autofix")) {
      return "Analysis";
    }
    return "Other";
  }
  return "Tools";
}

function renderCategorizedMcpTools(serverName, tools, { includeSignatures = true } = {}) {
  if (!Array.isArray(tools) || !tools.length) {
    return ["- Configured (tool discovery timed out or unavailable at index time)."];
  }
  const groups = new Map();
  for (const t of tools) {
    const cat = categorizeMcpTool(serverName, t.name);
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(t);
  }
  const out = [];
  for (const [cat, items] of groups.entries()) {
    if (groups.size > 1) {
      out.push(`### ${cat}`);
    }
    if (includeSignatures) {
      for (const t of items) {
        out.push(`- \`${formatToolSignature(t)}\`${t.desc ? ` — ${t.desc}` : ""}`);
      }
    } else {
      out.push(`- ${items.map((t) => `\`${t.name}\``).join(", ")}`);
    }
  }
  return out;
}

function probeBuzzCli(buzzBin) {
  if (!buzzBin) return null;
  const sendHelp = runQuick(buzzBin, ["messages", "send", "--help"]);
  const topHelp = runQuick(buzzBin, ["--help"]);
  const flags = [];
  const subcommands = [];

  if (sendHelp.ok && sendHelp.text) {
    for (const raw of sendHelp.text.split(/\r?\n/)) {
      const trimmed = raw.trim();
      if (trimmed.startsWith("-")) flags.push(trimmed);
    }
  }
  if (topHelp.ok && topHelp.text) {
    let inCmds = false;
    for (const raw of topHelp.text.split(/\r?\n/)) {
      const trimmed = raw.trim();
      if (/^commands:/i.test(trimmed)) {
        inCmds = true;
        continue;
      }
      if (inCmds) {
        if (!trimmed || /^[a-z]+:$/i.test(trimmed)) {
          if (subcommands.length) break;
          continue;
        }
        const m = /^([a-z0-9_-]+)\s+(.*)$/i.exec(trimmed);
        if (m) subcommands.push(`\`${m[1]}\` (${m[2].slice(0, 50)})`);
      }
    }
  }
  return {
    flags: flags.slice(0, 14),
    subcommands: subcommands.slice(0, 14),
  };
}

function computeFingerprint(state) {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify({ version: INDEX_SCHEMA_VERSION, ...state }))
    .digest("hex");
}

function readCache(fingerprint, force) {
  if (force || CACHE_TTL_SECS === 0) return null;
  try {
    const raw = fs.readFileSync(CACHE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.fingerprint !== fingerprint) return null;
    const ageSecs = (Date.now() - Number(parsed.generatedAtMs || 0)) / 1000;
    if (!Number.isFinite(ageSecs) || ageSecs < 0 || ageSecs > CACHE_TTL_SECS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(fingerprint, data) {
  safeAtomicWrite(
    CACHE_FILE,
    JSON.stringify({
      version: INDEX_SCHEMA_VERSION,
      fingerprint,
      generatedAtMs: Date.now(),
      ...data,
    }),
    0o644,
  );
}

function buildSkillsMap({
  enabledSet,
  runtime,
  supportsMcp,
  mode,
  defaults,
  mcpByName,
  buzzHelp,
}) {
  const skills = new Map();
  // Antigravity natively stores per-tool MCP JSON schemas under ~/.gemini/antigravity-cli/mcp/,
  // so keep its MCP skill catalogs ultra-compact to avoid redundant schema duplication.
  const includeMcpSignatures = runtime !== "antigravity";

  // 1. Grafana MCP skill (only on MCP-capable harnesses)
  if (supportsMcp && enabledSet.has("mcp-grafana")) {
    const tools = mcpByName.get("grafana");
    const lines = [
      "---",
      "name: buzz-grafana",
      "description: Workflow tips and categorized tool map for Grafana datasources, dashboards, Prometheus, Loki, and alerts. Only open when unsure which grafana MCP tool to pick.",
      "---",
      "",
      "# Grafana MCP Workflow",
      "",
      ...(defaults.grafanaOrigin ? [`- Configured Grafana host: \`${defaults.grafanaOrigin}\``] : []),
      "- Use the **`grafana` MCP tools** directly (do not shell out to `curl` for Grafana unless MCP lacks an operation).",
      "- If you do not know a datasource UID, call datasource listing/lookup first, then query metrics/logs with that exact UID.",
      "- Keep time windows narrow and aggregate in PromQL/LogQL so responses stay compact.",
      ...(includeMcpSignatures ? ["- Parameter suffix `*` means required."] : []),
      "",
      "## Available `grafana` MCP Tools",
      ...renderCategorizedMcpTools("grafana", tools, { includeSignatures: includeMcpSignatures }),
      "",
    ];
    skills.set("buzz-grafana", {
      summary: "Workflow tips & categorized tool map for Grafana MCP",
      content: lines.join("\n"),
    });
  }

  // 2. Sentry skill (MCP-first on MCP harnesses, CLI-only on Pi/buzz-agent)
  const hasSentryMcp = supportsMcp && enabledSet.has("sentry-mcp");
  const hasSentryCli = enabledSet.has("sentry-cli");
  if (hasSentryMcp || hasSentryCli) {
    const tools = hasSentryMcp ? mcpByName.get("sentry") : null;
    const defaultHints = [];
    if (defaults.sentryOrg) defaultHints.push(`org: \`${defaults.sentryOrg}\``);
    if (defaults.sentryProject) defaultHints.push(`project: \`${defaults.sentryProject}\``);
    if (defaults.sentryHost) defaultHints.push(`host: \`${defaults.sentryHost}\``);

    const lines = [
      "---",
      "name: buzz-sentry",
      `description: Workflow tips and tool map for Sentry issues, events, releases, and projects${hasSentryMcp ? " (prefer sentry MCP; only open if unsure which tool or CLI flag to use)" : " via sentry-cli"}.`,
      "---",
      "",
      "# Sentry Workflow",
      "",
      ...(defaultHints.length ? [`- Configured defaults: ${defaultHints.join(", ")}. Pass these directly instead of rediscovering them.`] : []),
    ];

    if (hasSentryMcp) {
      lines.push(
        "- **Primary interface:** use the **`sentry` MCP tools** below.",
        ...(hasSentryCli
          ? ["- Only fall back to `sentry-cli` for CLI-specific commands not covered by the MCP server."]
          : []),
        ...(includeMcpSignatures ? ["- Parameter suffix `*` means required."] : []),
        "",
        "## Available `sentry` MCP Tools",
        ...renderCategorizedMcpTools("sentry", tools, { includeSignatures: includeMcpSignatures }),
      );
    }

    if (hasSentryCli) {
      lines.push(
        "",
        "## `sentry-cli` Commands (v3)",
        "- `sentry-cli projects list` — list accessible projects",
        "- `sentry-cli issues list --status unresolved` — list issues (add `-o <org> -p <project>` if not defaulted)",
        "- `sentry-cli releases list` — inspect recent releases",
        "- `sentry-cli info` — verify authenticated org/server",
      );
    }

    lines.push("");
    skills.set("buzz-sentry", {
      summary: hasSentryMcp
        ? "Inspect Sentry issues, events, and releases (prefer `sentry` MCP)"
        : "Inspect Sentry issues, events, and releases via `sentry-cli`",
      content: lines.join("\n"),
    });
  }

  // 3. Alchemy Usage skill (strictly read-only; MCP-first or CLI on Pi/buzz-agent)
  if (enabledSet.has("alchemy-usage-mcp")) {
    const useMcp = supportsMcp;
    const tools = useMcp ? mcpByName.get("alchemy") : null;
    const lines = [
      "---",
      "name: buzz-alchemy-usage",
      `description: Read-only Alchemy compute unit (CU) usage summary and time-series breakdowns${useMcp ? " via the alchemy MCP server" : " via alchemy-usage-mcp CLI"}.`,
      "---",
      "",
      "# Alchemy Usage Workflow (Read-Only)",
      "",
      ...(defaults.alchemyOrigin ? [`- Configured Alchemy Admin API host: \`${defaults.alchemyOrigin}\``] : []),
      useMcp
        ? "- **Primary interface:** use the **`alchemy` MCP tools** (`get_usage_summary`, `get_usage_time_series`)."
        : "- **Primary interface:** run the `alchemy-usage-mcp` CLI subcommands (`summary`, `time-series`).",
      "- Constraints: max 30-day span per `time-series` request; up to 3 `groupBy` dimensions (`app`, `network`, `method`, `requestType`); do not mix CU meters with `SOLANA_GRPC_TB` or `SPONSORED_GAS` (check `get_usage_time_series` `products` enum for valid meters).",
    ];
    if (useMcp) {
      lines.push("", "## Available `alchemy` MCP Tools", ...renderCategorizedMcpTools("alchemy", tools));
    } else {
      lines.push(
        "",
        "## `alchemy-usage-mcp` CLI Commands",
        "```bash",
        "alchemy-usage-mcp summary",
        "alchemy-usage-mcp time-series --start YYYY-MM-DD --end YYYY-MM-DD --granularity day --group-by app,network,method",
        "```",
        "- Optional filters: `--app-ids`, `--networks`, `--methods`, `--request-types`, `--products`, `--metrics`, `--cursor`.",
      );
    }
    lines.push("");
    skills.set("buzz-alchemy-usage", {
      summary: "Query read-only Alchemy CU usage summaries and time-series breakdowns",
      content: lines.join("\n"),
    });
  }

  // 4. GitHub CLI skill
  if (enabledSet.has("gh")) {
    const ghHints = [];
    if (defaults.ghHost) ghHints.push(`host: \`${defaults.ghHost}\``);
    if (defaults.githubOrg) ghHints.push(`org: \`${defaults.githubOrg}\``);
    if (defaults.ghRepo) ghHints.push(`repo: \`${defaults.ghRepo}\``);
    const lines = [
      "---",
      "name: buzz-github",
      "description: Inspect GitHub repositories, pull requests, issues, CI runs, and API endpoints via the gh CLI.",
      "---",
      "",
      "# GitHub (`gh`) Workflow",
      "",
      ...(ghHints.length ? [`- Configured defaults: ${ghHints.join(", ")}.`] : []),
      "- Use `--json <fields>` and `--jq` / `--limit` to keep output compact instead of dumping full payloads.",
      "- Common commands:",
      "  - `gh repo list [org] --limit 30 --json nameWithOwner,updatedAt`",
      "  - `gh pr list -R owner/repo --state open --json number,title,author,headRefName`",
      "  - `gh pr view <num> -R owner/repo --json title,body,state,reviews,statusCheckRollup`",
      "  - `gh pr diff <num> -R owner/repo`",
      "  - `gh issue list -R owner/repo --state open --limit 25`",
      "  - `gh run list -R owner/repo --limit 10`",
      "  - `gh api repos/owner/repo/...`",
      "",
    ];
    skills.set("buzz-github", {
      summary: "Inspect GitHub repos, PRs, issues, CI runs, and API via `gh`",
      content: lines.join("\n"),
    });
  }

  // 5. AWS CLI skill
  if (enabledSet.has("aws")) {
    const awsHints = [];
    if (defaults.awsRegion) awsHints.push(`region: \`${defaults.awsRegion}\``);
    if (defaults.awsProfile) awsHints.push(`profile: \`${defaults.awsProfile}\``);
    const lines = [
      "---",
      "name: buzz-aws",
      "description: Query AWS resources with aws CLI v2 using compact JSON queries and read-only discovery commands.",
      "---",
      "",
      "# AWS CLI v2 Workflow",
      "",
      ...(awsHints.length ? [`- Configured defaults: ${awsHints.join(", ")}.`] : []),
      "- Prefer read-only `describe-*`, `list-*`, `get-*`, and `sts get-caller-identity` calls unless explicitly asked to mutate resources.",
      "- Always pass `--no-cli-pager` and use `--query` (JMESPath) + `--output json` (or `table`) to avoid huge unfiltered responses.",
      "- Examples:",
      "  - `aws sts get-caller-identity --no-cli-pager`",
      "  - `aws ec2 describe-instances --no-cli-pager --query 'Reservations[].Instances[].{id:InstanceId,state:State.Name,type:InstanceType}'`",
      "  - `aws logs filter-log-events --no-cli-pager --log-group-name <group> --limit 50`",
      "",
    ];
    skills.set("buzz-aws", {
      summary: "Query AWS resources via `aws` CLI v2 with `--query` and `--no-cli-pager`",
      content: lines.join("\n"),
    });
  }

  // 6. Buzz CLI messaging skill (standalone mode only to avoid conflicting with Buzz Desktop HTTP MCP)
  if (mode === "standalone" && enabledSet.has("buzz")) {
    const lines = [
      "---",
      "name: buzz-messaging",
      "description: Send and inspect Buzz relay messages using the buzz CLI in standalone containers.",
      "---",
      "",
      "# Buzz Relay Messaging (`buzz` CLI)",
      "",
      "- If your session already exposes a `buzz` MCP reply tool (such as `buzz.send` or `buzz.reply`), prefer that tool; otherwise use `buzz messages send` directly:",
      "```bash",
      'buzz messages send --channel <channel_id> --reply-to <event_id> --mention <sender_hex> --content "your reply"',
      "# For multi-line or markdown replies, pipe via stdin with `--content -`:",
      "printf '%s' 'reply text' | buzz messages send --channel <channel_id> --reply-to <event_id> --content -",
      "```",
    ];
    if (buzzHelp?.flags?.length) {
      lines.push("", `- \`buzz messages send\` flags: ${buzzHelp.flags.join(" | ")}`);
    }
    if (buzzHelp?.subcommands?.length) {
      lines.push(`- \`buzz\` subcommands: ${buzzHelp.subcommands.join(", ")}`);
    }
    lines.push("");
    skills.set("buzz-messaging", {
      summary: "Send and inspect Buzz relay messages via `buzz` CLI",
      content: lines.join("\n"),
    });
  }

  return skills;
}

function syncManagedSkills(skills, targets) {
  try {
    fs.mkdirSync(SKILLS_ROOT, { recursive: true });
  } catch {
    return;
  }

  // Write enabled skills and prune stale managed buzz-* directories in SKILLS_ROOT.
  for (const [name, skill] of skills.entries()) {
    safeAtomicWrite(path.join(SKILLS_ROOT, name, "SKILL.md"), skill.content, 0o644);
  }
  try {
    for (const entry of fs.readdirSync(SKILLS_ROOT, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.startsWith("buzz-") && !skills.has(entry.name)) {
        fs.rmSync(path.join(SKILLS_ROOT, entry.name), { recursive: true, force: true });
      }
    }
  } catch {
    // Ignore cleanup failures.
  }

  const resolvedRoot = path.resolve(SKILLS_ROOT);

  for (const target of targets) {
    const dir = target.skillsDir;
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {
      continue;
    }

    // Remove stale symlinks pointing into SKILLS_ROOT without touching user skills.
    try {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isSymbolicLink()) continue;
        const linkPath = path.join(dir, entry.name);
        let linkTarget = "";
        try {
          linkTarget = path.resolve(dir, fs.readlinkSync(linkPath));
        } catch {
          continue;
        }
        const isManaged =
          linkTarget === resolvedRoot || linkTarget.startsWith(`${resolvedRoot}${path.sep}`);
        if (isManaged && !skills.has(entry.name)) {
          fs.unlinkSync(linkPath);
        }
      }
    } catch {
      // Ignore read errors.
    }

    // Link enabled managed skills (skip if user created a non-symlink skill of the same name).
    for (const name of skills.keys()) {
      const dest = path.join(dir, name);
      const src = path.join(resolvedRoot, name);
      try {
        const st = fs.lstatSync(dest);
        if (st.isSymbolicLink()) {
          const cur = path.resolve(dir, fs.readlinkSync(dest));
          if (cur === src) continue;
          fs.unlinkSync(dest);
        } else {
          // Do not clobber a user-authored directory/file.
          continue;
        }
      } catch {
        // Does not exist yet.
      }
      try {
        fs.symlinkSync(src, dest);
      } catch {
        // Ignore symlink errors on restricted filesystems.
      }
    }
  }
}

function upsertManagedRulesFile(filePath, managedBlock) {
  let existing = "";
  try {
    existing = fs.readFileSync(filePath, "utf8");
  } catch {
    existing = "";
  }

  const startIdx = existing.indexOf(RULES_START_MARKER);
  const endIdx = existing.indexOf(RULES_END_MARKER);
  const wrapped = `${RULES_START_MARKER}\n${managedBlock.trim()}\n${RULES_END_MARKER}`;

  let next;
  if (startIdx >= 0 && endIdx > startIdx) {
    const before = existing.slice(0, startIdx).trimEnd();
    const after = existing.slice(endIdx + RULES_END_MARKER.length).trimStart();
    const parts = [before, wrapped, after].filter(Boolean);
    next = `${parts.join("\n\n")}\n`;
  } else if (existing.trim()) {
    next = `${existing.trimEnd()}\n\n${wrapped}\n`;
  } else {
    next = `${wrapped}\n`;
  }

  if (next === existing) return;
  safeAtomicWrite(filePath, next, 0o644);
}

function buildCompactIndexMarkdown({
  nowIso,
  runtime,
  mode,
  supportsMcp,
  enabledBins,
  defaults,
  mcpByName,
  buzzHelp,
  skills,
}) {
  const lines = [
    "## Sandbox Tool & Command Index (Auto-Refreshed)",
    `Generated: ${nowIso}${runtime ? ` | Runtime: \`${runtime}\`` : ""} (full file: \`${INDEX_FILE}\`).`,
    "",
    "**Tool-use rules:**",
    "- Call the exact CLI commands and MCP tool names below directly—do **not** run `--help` to rediscover documented tools.",
    "- For casual greetings or simple questions needing no external data, reply directly without calling tools.",
  ];

  // Clear single-interface rules to prevent CLI vs MCP flip-flopping.
  if (supportsMcp && enabledBins.some((b) => b.name === "sentry-mcp") && enabledBins.some((b) => b.name === "sentry-cli")) {
    lines.push("- For Sentry, prefer the **`sentry` MCP tools** over `sentry-cli` unless a CLI-only command is needed.");
  }
  if (supportsMcp && enabledBins.some((b) => b.name === "alchemy-usage-mcp")) {
    lines.push("- For Alchemy usage, prefer the **`alchemy` MCP tools** (`get_usage_summary`, `get_usage_time_series`).");
  }

  // Visible enabled tools list (hide MCP-only binaries on runtimes without MCP).
  const visibleBins = enabledBins.filter((b) => {
    if (!supportsMcp && (b.name === "mcp-grafana" || b.name === "sentry-mcp")) return false;
    return true;
  });
  lines.push(
    "",
    `Enabled credential-gated tools: ${visibleBins.length ? visibleBins.map((b) => `\`${b.name}\``).join(", ") : "none"}.`,
  );

  // Non-secret operational defaults so the model never wastes turns guessing them.
  const defaultEntries = [];
  if (defaults.sentryOrg) defaultEntries.push(`SENTRY_ORG=\`${defaults.sentryOrg}\``);
  if (defaults.sentryProject) defaultEntries.push(`SENTRY_PROJECT=\`${defaults.sentryProject}\``);
  if (defaults.sentryHost) defaultEntries.push(`SENTRY_HOST=\`${defaults.sentryHost}\``);
  if (supportsMcp && defaults.grafanaOrigin) defaultEntries.push(`GRAFANA_URL=\`${defaults.grafanaOrigin}\``);
  if (defaults.awsRegion) defaultEntries.push(`AWS_REGION=\`${defaults.awsRegion}\``);
  if (defaults.awsProfile) defaultEntries.push(`AWS_PROFILE=\`${defaults.awsProfile}\``);
  if (defaults.ghHost) defaultEntries.push(`GH_HOST=\`${defaults.ghHost}\``);
  if (defaults.githubOrg) defaultEntries.push(`GITHUB_ORG=\`${defaults.githubOrg}\``);
  if (defaults.ghRepo) defaultEntries.push(`GH_REPO=\`${defaults.ghRepo}\``);
  if (defaultEntries.length) {
    lines.push(`Configured defaults: ${defaultEntries.join(" | ")}.`);
  }

  // Progressive-disclosure skill pointers.
  if (skills.size) {
    lines.push(
      "",
      "### Tool Skills (Optional Runbooks)",
      ...(runtime === "antigravity"
        ? ["- Do **not** read a `buzz-*` `SKILL.md` before routine MCP calls if you already know the tool name—go straight to the MCP tool schema/call and only open the skill if you need workflow recipes or hit an error."]
        : []),
    );
    for (const [name, skill] of skills.entries()) {
      lines.push(`- \`${name}\`: ${skill.summary} (\`${path.join(SKILLS_ROOT, name, "SKILL.md")}\`)`);
    }
  }

  // Inline compact buzz send snippet in standalone mode so replies never require reading a skill.
  if (mode === "standalone" && enabledBins.some((b) => b.name === "buzz")) {
    lines.push(
      "",
      "### `buzz` CLI (Standalone Relay Reply)",
      "Use a `buzz` MCP reply tool if present; otherwise call `buzz messages send` directly:",
      "```bash",
      'buzz messages send --channel <channel_id> --reply-to <event_id> --mention <sender_hex> --content "your reply"',
      "printf '%s' 'reply text' | buzz messages send --channel <channel_id> --reply-to <event_id> --content -",
      "```",
      "- After `buzz messages send` succeeds, end your turn immediately with a minimal 1-word acknowledgement (e.g. `Done.`) — do not re-summarize the message you already sent.",
    );
    if (buzzHelp?.flags?.length) {
      lines.push("`buzz messages send` flags: " + buzzHelp.flags.join(" | "));
    }
  }

  // Compact CLI one-liners.
  const cliSummaries = [];
  if (enabledBins.some((b) => b.name === "gh")) {
    cliSummaries.push("`gh` (GitHub: `gh repo list`, `gh pr view/diff/list`, `gh issue list`, `gh api` — use `--json`/`--jq`)");
  }
  if (enabledBins.some((b) => b.name === "aws")) {
    cliSummaries.push("`aws` (AWS v2: read-only `describe-*`/`list-*`/`get-*`/`sts get-caller-identity` — use `--no-cli-pager --query`)");
  }
  if (enabledBins.some((b) => b.name === "sentry-cli") && (!supportsMcp || !enabledBins.some((b) => b.name === "sentry-mcp"))) {
    cliSummaries.push("`sentry-cli` (Sentry v3: `issues list`, `releases list`, `projects list`, `info`)");
  }
  if (enabledBins.some((b) => b.name === "alchemy-usage-mcp") && !supportsMcp) {
    cliSummaries.push("`alchemy-usage-mcp` (read-only CLI: `alchemy-usage-mcp summary`, `alchemy-usage-mcp time-series --start YYYY-MM-DD --granularity day --group-by app,network,method`)");
  }
  if (cliSummaries.length) {
    lines.push("", "### Enabled CLIs", ...cliSummaries.map((s) => `- ${s}`));
  }

  // Compact MCP overview (small servers inline with signatures; large servers point to SKILL.md).
  if (supportsMcp && mcpByName.size) {
    lines.push("", "### Enabled MCP Servers");
    for (const [name, tools] of mcpByName.entries()) {
      const skillName =
        name === "alchemy" ? "buzz-alchemy-usage" : `buzz-${name}`;
      if (Array.isArray(tools) && tools.length) {
        if (tools.length <= 8) {
          lines.push(`- **\`${name}\`** (${tools.length} tools; \`*\` = required):`);
          for (const t of tools) {
            lines.push(`  - \`${formatToolSignature(t)}\`${t.desc ? ` — ${t.desc}` : ""}`);
          }
        } else {
          const preview = tools.slice(0, 12).map((t) => `\`${t.name}\``).join(", ");
          const more = tools.length > 12 ? `, … (+${tools.length - 12} more)` : "";
          lines.push(
            `- **\`${name}\`** (${tools.length} tools — full categorized signatures in \`${skillName}\` skill): ${preview}${more}`,
          );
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
  const argv = process.argv.slice(2);
  const force =
    argv.includes("--force") ||
    process.env.BUZZ_TOOL_INDEX_FORCE_REFRESH === "1" ||
    process.env.BUZZ_TOOL_INDEX_FORCE_REFRESH === "true";

  const runtime = normalizeRuntime(
    process.env.BUZZ_SANDBOX_RUNTIME || process.env.AGENT_RUNTIME || "",
  );
  const mode =
    (process.env.BUZZ_SANDBOX_MODE || "").trim().toLowerCase() ||
    (process.env.BUZZ_UPDATE_EFFECTIVE_PROMPT === "1" ? "standalone" : "on-demand");

  const targetList =
    runtime && HARNESS_TARGETS[runtime]
      ? [HARNESS_TARGETS[runtime]]
      : runtime === "buzz-agent"
        ? []
        : Object.values(HARNESS_TARGETS);

  const supportsMcp =
    runtime === "pi" || runtime === "buzz-agent"
      ? false
      : runtime && HARNESS_TARGETS[runtime]
        ? HARNESS_TARGETS[runtime].supportsMcp
        : true;

  const enabledBins = [];
  for (const name of ["buzz", "gh", "aws", "sentry-cli", "sentry-mcp", "mcp-grafana", "alchemy-usage-mcp"]) {
    const p = isExec(name);
    if (p) enabledBins.push({ name, path: p });
  }
  const enabledSet = new Set(enabledBins.map((b) => b.name));

  const grafanaArgs = parseJsonStringArray(process.env.BUZZ_GRAFANA_MCP_ARGS_JSON, ["-t", "stdio"]);
  const sentryArgs = parseJsonStringArray(process.env.BUZZ_SENTRY_MCP_ARGS_JSON, []);
  const defaults = extractSafeDefaults();

  const fingerprint = computeFingerprint({
    runtime,
    mode,
    supportsMcp,
    enabledBins: enabledBins.map((b) => b.name),
    grafanaArgs,
    sentryArgs,
    defaults,
  });

  const cached = readCache(fingerprint, force);
  let buzzHelp = null;
  const mcpByName = new Map();

  if (cached) {
    buzzHelp = cached.buzzHelp || null;
    if (Array.isArray(cached.mcpResults)) {
      for (const entry of cached.mcpResults) {
        if (entry && typeof entry.name === "string") {
          mcpByName.set(entry.name, entry.tools ?? null);
        }
      }
    }
  } else {
    const buzzBin = mode === "standalone" ? isExec("buzz") : null;
    if (buzzBin) {
      buzzHelp = probeBuzzCli(buzzBin);
    }

    const mcpProbes = [];
    if (supportsMcp) {
      const sentryMcp = isExec("sentry-mcp");
      if (sentryMcp) {
        mcpProbes.push(
          probeMcpTools("sentry", sentryMcp, sentryArgs).then((tools) => ({
            name: "sentry",
            tools,
          })),
        );
      }
      const grafanaMcp = isExec("mcp-grafana");
      if (grafanaMcp) {
        mcpProbes.push(
          probeMcpTools("grafana", grafanaMcp, grafanaArgs).then((tools) => ({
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
    }

    const mcpResults = mcpProbes.length ? await Promise.all(mcpProbes) : [];
    for (const { name, tools } of mcpResults) {
      mcpByName.set(name, tools);
    }

    const allProbesOk = mcpResults.every((r) => Array.isArray(r.tools));
    if (allProbesOk) {
      writeCache(fingerprint, { buzzHelp, mcpResults });
    }
  }

  const nowIso = new Date().toISOString();
  const skills = buildSkillsMap({
    enabledSet,
    runtime,
    supportsMcp,
    mode,
    defaults,
    mcpByName,
    buzzHelp,
  });

  const indexMd = buildCompactIndexMarkdown({
    nowIso,
    runtime,
    mode,
    supportsMcp,
    enabledBins,
    defaults,
    mcpByName,
    buzzHelp,
    skills,
  });

  safeAtomicWrite(INDEX_FILE, indexMd, 0o644);
  syncManagedSkills(skills, targetList);
  for (const target of targetList) {
    upsertManagedRulesFile(target.rulesFile, indexMd);
  }

  if (process.env.BUZZ_UPDATE_EFFECTIVE_PROMPT === "1") {
    writeEffectivePrompt(indexMd);
  }
}

main().catch((err) => {
  process.stderr.write(`[buzz-tool-index] WARN: ${err?.message || err}\n`);
  process.exit(0);
});
