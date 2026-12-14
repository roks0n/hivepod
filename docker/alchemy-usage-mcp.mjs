#!/usr/bin/env node
// Strictly read-only Alchemy Usage MCP server (stdio JSON-RPC 2.0) and CLI.
// Exposes ONLY Alchemy Admin API Usage endpoints:
//   - GET  /v1/usage/summary
//   - POST /v1/usage/time-series
//
// Zero third-party dependencies (Node.js built-ins only).
// Authenticates via ALCHEMY_ACCESS_KEY (or ALCHEMY_ADMIN_ACCESS_KEY) scoped to
// Usage read (ADMIN_USAGE_READ). Never prints or logs secret values.

import readline from "node:readline";

const SERVER_NAME = "alchemy-usage-mcp";
const SERVER_VERSION = "1.0.0";
const DEFAULT_BASE_URL = "https://admin-api.alchemy.com/v1";
const REQUEST_TIMEOUT_MS = Number(process.env.ALCHEMY_REQUEST_TIMEOUT_MS || "30000");
const VALID_PRODUCTS = Object.freeze([
  "SUPERNODE_CU",
  "SOLANA_ARCHIVAL_CU",
  "SPONSORED_GAS",
  "SOLANA_GRPC_TB",
]);

function getAccessKey() {
  const key = (
    process.env.ALCHEMY_ACCESS_KEY ||
    process.env.ALCHEMY_ADMIN_ACCESS_KEY ||
    ""
  ).trim();
  return key;
}

function getBaseUrl() {
  const raw = (process.env.ALCHEMY_ADMIN_BASE_URL || DEFAULT_BASE_URL).trim();
  return raw.replace(/\/+$/, "");
}

function normalizeIsoDate(value, isEnd = false) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return isEnd ? `${trimmed}T23:59:59Z` : `${trimmed}T00:00:00Z`;
  }
  return trimmed;
}

function normalizeStringArray(val) {
  if (Array.isArray(val)) {
    const out = val.map((v) => String(v || "").trim()).filter(Boolean);
    return out.length ? out : undefined;
  }
  if (typeof val === "string" && val.trim()) {
    const out = val
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    return out.length ? out : undefined;
  }
  return undefined;
}

function sanitizeErrorText(text) {
  const key = getAccessKey();
  let safe = String(text || "");
  if (key && key.length >= 6) {
    safe = safe.split(key).join("[REDACTED]");
  }
  return safe;
}

async function alchemyUsageRequest(method, endpointPath, body) {
  const key = getAccessKey();
  if (!key) {
    throw new Error(
      "ALCHEMY_ACCESS_KEY is not set. Configure an Alchemy Admin Access Key with Usage read (ADMIN_USAGE_READ) permission.",
    );
  }

  // Strictly allowlist the two read-only Usage API routes.
  if (
    !(method === "GET" && endpointPath === "/usage/summary") &&
    !(method === "POST" && endpointPath === "/usage/time-series")
  ) {
    throw new Error("Blocked: only read-only Alchemy Usage endpoints are allowed.");
  }

  const url = `${getBaseUrl()}${endpointPath}`;
  const headers = {
    Authorization: `Bearer ${key}`,
    Accept: "application/json",
    "User-Agent": `${SERVER_NAME}/${SERVER_VERSION}`,
  };
  const init = {
    method,
    headers,
    signal: AbortSignal.timeout(
      Number.isFinite(REQUEST_TIMEOUT_MS) && REQUEST_TIMEOUT_MS > 0
        ? REQUEST_TIMEOUT_MS
        : 30000,
    ),
  };

  if (method === "POST") {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body ?? {});
  }

  let res;
  try {
    res = await fetch(url, init);
  } catch (err) {
    throw new Error(
      `Alchemy Usage API network error: ${sanitizeErrorText(err?.message || err)}`,
    );
  }

  const rawText = await res.text();
  let parsed = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const detail = parsed
      ? JSON.stringify(parsed)
      : rawText.slice(0, 500) || res.statusText;
    throw new Error(
      `Alchemy Usage API HTTP ${res.status}: ${sanitizeErrorText(detail)}`,
    );
  }

  return parsed !== null ? parsed : { raw: rawText };
}

function buildTimeSeriesPayload(args = {}) {
  const input = args && typeof args === "object" && !Array.isArray(args) ? args : {};
  const payload = {};

  const startTime = normalizeIsoDate(input.startTime ?? input.startDate, false);
  const endTime = normalizeIsoDate(input.endTime ?? input.endDate, true);

  if (startTime) {
    payload.startTime = startTime;
  } else if (!input.cursor) {
    // Default to last 7 days UTC when neither startTime nor cursor is supplied
    const d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    payload.startTime = d.toISOString().replace(/\.\d{3}Z$/, "Z");
  }
  if (endTime) {
    payload.endTime = endTime;
  }

  if (typeof input.granularity === "string" && input.granularity.trim()) {
    payload.granularity = input.granularity.trim().toLowerCase();
  }

  const products = normalizeStringArray(input.products);
  if (products) payload.products = products;

  const metrics = normalizeStringArray(input.metrics);
  if (metrics) payload.metrics = metrics;

  const groupBy = normalizeStringArray(input.groupBy);
  if (groupBy) payload.groupBy = groupBy;

  const rawFilters =
    input.filters && typeof input.filters === "object" && !Array.isArray(input.filters)
      ? input.filters
      : {};
  const filters = {};
  for (const field of ["appIds", "networks", "methods", "requestTypes"]) {
    const vals = normalizeStringArray(rawFilters[field] ?? input[field]);
    if (vals) filters[field] = vals;
  }
  if (Object.keys(filters).length > 0) {
    payload.filters = filters;
  }

  if (typeof input.cursor === "string" && input.cursor.trim()) {
    payload.cursor = input.cursor.trim();
  }

  return payload;
}

const TOOLS = [
  {
    name: "get_usage_summary",
    description:
      "Read-only: get Alchemy account compute unit (CU) usage totals (month-to-date, last 7 days, last 30 days), estimated USD spend, billing period boundaries, usage limits, and data freshness.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "get_usage_time_series",
    description:
      "Read-only: query Alchemy compute unit usage time series in hourly or daily buckets, optionally filtered and grouped by app, network, method, or requestType (up to 3 groupBy dimensions; max 30-day span per request; plan lookback limits apply).",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      properties: {
        startTime: {
          type: "string",
          description:
            "Start of the time range in ISO 8601 format (e.g. '2026-06-01T00:00:00Z' or '2026-06-01'). Defaults to 7 days ago UTC if omitted.",
        },
        endTime: {
          type: "string",
          description:
            "Optional end of the time range in ISO 8601 format (e.g. '2026-06-07T23:59:59Z' or '2026-06-07'). Max span from startTime is 30 days.",
        },
        granularity: {
          type: "string",
          enum: ["hour", "day"],
          description: "Time bucket size: 'hour' or 'day'.",
        },
        products: {
          type: "array",
          items: {
            type: "string",
            enum: VALID_PRODUCTS,
          },
          description:
            "Optional product meters to query (defaults to ['SUPERNODE_CU']). Valid values: 'SUPERNODE_CU', 'SOLANA_ARCHIVAL_CU', 'SPONSORED_GAS', 'SOLANA_GRPC_TB'. Do not mix CU products with SOLANA_GRPC_TB or SPONSORED_GAS.",
        },
        metrics: {
          type: "array",
          items: { type: "string" },
          description: "Optional metrics to return (e.g. ['amount']).",
        },
        groupBy: {
          type: "array",
          items: {
            type: "string",
            enum: ["app", "network", "method", "requestType"],
          },
          maxItems: 3,
          description:
            "Optional dimensions to group results by (up to 3: 'app', 'network', 'method', 'requestType').",
        },
        filters: {
          type: "object",
          description:
            "Optional AND-combined filters to narrow results before grouping.",
          properties: {
            appIds: {
              type: "array",
              items: { type: "string" },
              description: "Filter by Alchemy App IDs.",
            },
            networks: {
              type: "array",
              items: { type: "string" },
              description: "Filter by network slugs (e.g. 'eth-mainnet', 'arb-mainnet').",
            },
            methods: {
              type: "array",
              items: { type: "string" },
              description: "Filter by RPC/API method names (e.g. 'eth_call', 'eth_getLogs').",
            },
            requestTypes: {
              type: "array",
              items: { type: "string" },
              description: "Filter by request types (e.g. 'http', 'websocket', 'webhook').",
            },
          },
          additionalProperties: false,
        },
        appIds: {
          type: "array",
          items: { type: "string" },
          description: "Shorthand for filters.appIds.",
        },
        networks: {
          type: "array",
          items: { type: "string" },
          description: "Shorthand for filters.networks.",
        },
        methods: {
          type: "array",
          items: { type: "string" },
          description: "Shorthand for filters.methods.",
        },
        requestTypes: {
          type: "array",
          items: { type: "string" },
          description: "Shorthand for filters.requestTypes.",
        },
        cursor: {
          type: "string",
          description:
            "Optional pagination cursor returned by a previous response (valid for 15 minutes).",
        },
      },
      additionalProperties: false,
    },
  },
];

async function executeTool(name, args) {
  if (name === "get_usage_summary") {
    return alchemyUsageRequest("GET", "/usage/summary");
  }
  if (name === "get_usage_time_series") {
    const payload = buildTimeSeriesPayload(args);
    return alchemyUsageRequest("POST", "/usage/time-series", payload);
  }
  throw new Error(`Unknown tool: ${name}`);
}

function sendJsonRpc(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

async function handleRpcMessage(msg) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") return;

  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;

  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return;
  }

  if (method === "initialize") {
    const requestedVersion =
      typeof params?.protocolVersion === "string" && params.protocolVersion
        ? params.protocolVersion
        : "2024-11-05";
    sendJsonRpc({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: requestedVersion,
        capabilities: { tools: {} },
        serverInfo: {
          name: SERVER_NAME,
          version: SERVER_VERSION,
        },
      },
    });
    return;
  }

  if (method === "ping") {
    if (!isNotification) {
      sendJsonRpc({ jsonrpc: "2.0", id, result: {} });
    }
    return;
  }

  if (method === "tools/list") {
    if (!isNotification) {
      sendJsonRpc({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    }
    return;
  }

  if (method === "resources/list") {
    if (!isNotification) {
      sendJsonRpc({ jsonrpc: "2.0", id, result: { resources: [] } });
    }
    return;
  }

  if (method === "prompts/list") {
    if (!isNotification) {
      sendJsonRpc({ jsonrpc: "2.0", id, result: { prompts: [] } });
    }
    return;
  }

  if (method === "tools/call") {
    const toolName = typeof params?.name === "string" ? params.name : "";
    const toolArgs = params?.arguments;
    if (!TOOLS.some((t) => t.name === toolName)) {
      if (!isNotification) {
        sendJsonRpc({
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: `Unknown tool: ${toolName}` },
        });
      }
      return;
    }

    try {
      const data = await executeTool(toolName, toolArgs);
      if (!isNotification) {
        sendJsonRpc({
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify(data, null, 2),
              },
            ],
            isError: false,
          },
        });
      }
    } catch (err) {
      if (!isNotification) {
        sendJsonRpc({
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: sanitizeErrorText(err?.message || err),
              },
            ],
            isError: true,
          },
        });
      }
    }
    return;
  }

  if (!isNotification) {
    sendJsonRpc({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  }
}

function runMcpStdio() {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      sendJsonRpc({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      });
      return;
    }
    handleRpcMessage(msg).catch((err) => {
      if (msg && msg.id !== undefined && msg.id !== null) {
        sendJsonRpc({
          jsonrpc: "2.0",
          id: msg.id,
          error: {
            code: -32603,
            message: sanitizeErrorText(err?.message || err),
          },
        });
      }
    });
  });

  rl.on("close", () => {
    process.exit(0);
  });
}

function printHelp() {
  process.stdout.write(
    [
      `${SERVER_NAME} ${SERVER_VERSION} — strictly read-only Alchemy Usage MCP server & CLI`,
      "",
      "MCP mode (default when invoked with no arguments):",
      "  alchemy-usage-mcp",
      "    Exposes MCP tools: get_usage_summary, get_usage_time_series",
      "",
      "CLI mode (read-only JSON output):",
      "  alchemy-usage-mcp summary",
      "  alchemy-usage-mcp time-series [--start ISO|YYYY-MM-DD] [--end ISO|YYYY-MM-DD]",
      "                                [--granularity hour|day] [--products P1,P2]",
      "                                [--metrics amount] [--group-by app,network,method,requestType]",
      "                                [--app-ids ID1,ID2] [--networks N1,N2]",
      "                                [--methods M1,M2] [--request-types T1,T2]",
      "                                [--cursor CURSOR] [--json '{...}']",
      "",
      "Auth: ALCHEMY_ACCESS_KEY (Alchemy Admin Access Key with Usage read permission).",
    ].join("\n") + "\n",
  );
}

async function runCli(argv) {
  const cmd = argv[0];
  if (cmd === "-h" || cmd === "--help" || cmd === "help") {
    printHelp();
    return;
  }
  if (cmd === "-v" || cmd === "--version" || cmd === "version") {
    process.stdout.write(`${SERVER_NAME} ${SERVER_VERSION}\n`);
    return;
  }

  if (cmd === "summary") {
    const data = await executeTool("get_usage_summary", {});
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return;
  }

  if (cmd === "time-series" || cmd === "timeseries") {
    const args = {};
    for (let i = 1; i < argv.length; i += 1) {
      const flag = argv[i];
      if (flag === "-h" || flag === "--help") {
        printHelp();
        return;
      }
      const next = argv[i + 1];
      if (next === undefined) {
        throw new Error(`Missing value for flag: ${flag}`);
      }
      i += 1;
      switch (flag) {
        case "--start":
        case "--start-time":
          args.startTime = next;
          break;
        case "--end":
        case "--end-time":
          args.endTime = next;
          break;
        case "--granularity":
          args.granularity = next;
          break;
        case "--products":
          args.products = next;
          break;
        case "--metrics":
          args.metrics = next;
          break;
        case "--group-by":
          args.groupBy = next;
          break;
        case "--app-ids":
          args.appIds = next;
          break;
        case "--networks":
          args.networks = next;
          break;
        case "--methods":
          args.methods = next;
          break;
        case "--request-types":
          args.requestTypes = next;
          break;
        case "--cursor":
          args.cursor = next;
          break;
        case "--json": {
          const parsed = JSON.parse(next);
          Object.assign(args, parsed);
          break;
        }
        default:
          throw new Error(`Unknown option: ${flag}`);
      }
    }
    const data = await executeTool("get_usage_time_series", args);
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return;
  }

  throw new Error(`Unknown command: ${cmd}. Run 'alchemy-usage-mcp --help' for usage.`);
}

const cliArgs = process.argv.slice(2);
if (cliArgs.length === 0) {
  runMcpStdio();
} else {
  runCli(cliArgs).catch((err) => {
    process.stderr.write(`ERROR: ${sanitizeErrorText(err?.message || err)}\n`);
    process.exit(1);
  });
}
