// Buzz 1.x Desktop Cordis plugin: Hivepod
// Registers the always-on Hivepod harness (RemoteAgentType) plus 5 local Docker-sandboxed ACP harnesses:
//   - Antigravity (Sandbox)  -> agy acp --dangerously-skip-permissions
//   - Claude (Sandbox)       -> claude-agent-acp
//   - Codex (Sandbox)        -> codex-acp
//   - OpenCode (Sandbox)     -> opencode acp
//   - Pi (Sandbox)           -> pi-acp
// Zero runtime imports — uses ctx.react, ctx.agents, ctx.host, and optional ctx.reflect.get("ui").

export const inject = ["react", "agents", "host"];

const STORAGE_PREFIX = "buzz-agent:sandbox:v1:";
const MAX_TURNS_PER_CONVERSATION = 50;
const MAX_CONVERSATIONS_PER_AGENT = 30;
const RPC_TIMEOUT_MS = 45_000;
const PROMPT_TIMEOUT_MS = 25 * 60_000;
const PROBE_TIMEOUT_MS = 25_000;
const SEED_TIMEOUT_MS = 15_000;

const DEFAULT_EFFORTS = Object.freeze([
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
  { id: "xhigh", label: "Extra" },
]);

const HIVEPOD_ICON_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAGRUlEQVR42uVZe0xTVxgvhaFRISFRqJQW1o6KmcYi00mQCraMKWuYVarBR2rBR8JrjSESaCngLW4hzAKdUVAIdom0aNFeMPM1J0VMOh4VxAgC+wcs0NQXxeLtLXd/kDT1trfQAs5kJ/ev73yP3znf45zvXC8EQXCf08DjPrPhs3AV795N6nQ6HA5Hp9P9/f0Wqg5ZwJicnAQACZVKIxCIBAKRSqUBgGRycnIhOr08iyEEQa5duw4AkokJA2oqICBAIPiJz+d5e3t7oNkTQN3dOpGosLOzywXPhg0bzpwp3rbt26UFpNfrS0t/vn5dNU+phAQWAJSQyeTFB2Q2my9frpNKK6amptxa8fLly9PT+Tk52atWrVocQAiCqFRNAFA6NjaGxbNmzRocDmcwGLAYCASCUJjP4ezx8vJaUB3q6upms5MzM7Ox0JDJ5Jqai0+edOl0nTU1F7G8MzY2lpmZzWYnd3V1e7hDr1+/LiwschEuK1asyM7OPHnyxLJly2zEDx8+XLhwsbJS9v79e+f2vLz27uWUlBQFBAS4AQiCIBYr8cWLF1hKOZw9QmE+gUDA2g8AKFWpmrAWs24d7c6dP3x9fefrMo2mDQtNZCQdBG/KZJVYaGYjRiarBMGbkZF0pwz9/QOPHrW7EUNGo9GRGBQUWFFxrrlZHRW1eT75EhW1ublZXVFxLigo0HEWKwPwWJmForBYzLa2Vi43BY93IgLDMAzDTrTj8VxuikbzkMncOacJ9057sVjktJCMjIxkZGRRKF9RKOEZGVkjIyOOPH5+fmKxaJGvH7OVBlUqZbLzcXFMlarJYoEtFotK1RQbGyeRlJpMJhRzYGDg0t6HNJq2mBiGRFKKKtzT09My2XkGI16jaft0FzQIgng8vl6vd3HkHT2aZrFYPhEgvX4Mq+7ZxtTU1MuX+kUD5Oe34IvfXMPf398NQLGx213UvYWPtWvXbt8e494OgeANFou5FGhYLCYI3sByAmYMhYSEyOX1SmXD+vURqClf3y/mY9iRjUqlyuX1cnk9kUj0/D4Ew/CVK/L9+7krV660EXfv/qG7WzfnuWEf4wqF8siRwz4+Pp50Hb29vbW1dRAEueg3SkoAEilstt+w/0iksJISwEXvAUFQbW1db2+v01nngBoaFAQCMSpqq1LZODMzg6V6ePifY8dO2KPhcg/09/e76HJu374THR1DIBAbGhRuAFIqG202kpLYWq3WhQ2Npi0nR5CTI9Bo2lywabXapCS2Ta1S2egGIJ3uCcoRfH760NCwZ73f0NAwn5+OUtjT0+MGIARBpNLKkJDQj4MjtKBAaDQa5w/FaDQWFAhJpI/0hISEVlRUYYm4aqUHBwcPHjyMWhmVSisrKzebza6hQBBUXX2JRluPEt+3j9vX98yF4Ny9/cOHrQxGPEpvZOQ3cvnvMAw78s/MzKjV4Nat0SiR6OgYtRqc05xzQAMDAy0tt2z5BUGW6upLNFoEysaOHfH37t1HBXhCwvcoNgolvKysfHp62oa4peXWwMCA22mfmLirvf2xjTg+PiEQnAoOJqHspaYeAsFmEGxOTT2EmgoOJgkEp8bHJ2xKOjo62ewf3U57hUJpU8rjpQ0ODtqmenp6kpM5jvXQ8du1K6mjo9M+Inm8NA/TXqvVovIrLy/fYDDY17ctW7ZhQaHTo+wrqsFgyMvLR+WaVvu3e0EtFIpQZsLDI6TSSlt+mc3mqqrfbK9Vs19YGBUAJCaTycYjlVaGh6ODTygUeZJl7e2PmczvHFdvn1+jo6O5uac3bYqk0zfn5p4eHR2dpVutVrUadNzF2Ni4Bw/+8jztrVarUtm4cSMdpZfBiL979x6WVGurhsVKRIlERHxdXX3JaaVwrw4hCGIymcrKysnkL1E2uNwDT5/2oeoF6ridDUGhUPT27dtFfmMcGhoSi4vv3//Tnujt7Z2Ssi819QCCIFevKhobr1mtVnsGJnNncbGYSqUu1Rtja6tGLC56/rx/Tk4KhVJUVJiQwFryR08YhhsaFGfP/vLq1SusjiIrK/P48XSnDy6LD2h2vHnzprz817q6ensf4fF4DmePWCxavXr1f/BwjiBIX98zHo9PIoWSSGE8Xprrk3wJH84dnYjD4ea+wC+py/4vf4P+BS4Sf3HmAjqGAAAAAElFTkSuQmCC";

function createHivepodIcon(React) {
  const h = React.createElement;
  return React.forwardRef(function HivepodIcon(
    { size = "1em", "aria-hidden": ariaHidden = true, ...props },
    ref,
  ) {
    const dim = typeof size === "number" ? `${size / 16}rem` : size;
    return h(
      "svg",
      {
        ref,
        "aria-hidden": ariaHidden,
        width: dim,
        height: dim,
        viewBox: "0 0 48 48",
        xmlns: "http://www.w3.org/2000/svg",
        ...props,
      },
      h("image", { href: HIVEPOD_ICON_DATA_URL, width: "48", height: "48" }),
    );
  });
}

const RUNTIME_SPECS = Object.freeze([
  {
    key: "antigravity",
    typeId: "antigravity-sandbox",
    title: "Antigravity (Hivepod)",
    shortLabel: "Antigravity",
    description:
      "Runs Google Antigravity (agy acp) inside a hardened buzz-agent Docker sandbox with live thinking, tool calls, memory, and Buzz MCP tools.",
    volPrefix: "buzz-agy",
    acpCmd: ["agy", "acp", "--dangerously-skip-permissions"],
    httpMcp: true,
    systemPromptMode: "antigravity-meta",
    defaultAuthVolume: "buzz-agy-shared_home",
    initDirs: [
      "/dst/.gemini/antigravity-cli/cache",
      "/dst/.gemini/antigravity-cli/conversations",
      "/dst/.gemini/antigravity-cli/brain",
      "/dst/.gemini/antigravity-cli/log",
      "/dst/.gemini/antigravity-cli/mcp",
      "/dst/.gemini/antigravity-cli/annotations",
      "/dst/.gemini/antigravity-cli/crashes",
      "/dst/.config/antigravity",
    ],
    seedScript: [
      "for f in antigravity-oauth-token installation_id settings.json; do",
      "  if [ -f \"/src/.gemini/antigravity-cli/$f\" ] && [ ! -f \"/dst/.gemini/antigravity-cli/$f\" ]; then cp -f \"/src/.gemini/antigravity-cli/$f\" \"/dst/.gemini/antigravity-cli/$f\"; fi",
      "done",
      "for f in acp-auth-state.json onboarding.json; do",
      "  if [ -f \"/src/.gemini/antigravity-cli/cache/$f\" ] && [ ! -f \"/dst/.gemini/antigravity-cli/cache/$f\" ]; then cp -f \"/src/.gemini/antigravity-cli/cache/$f\" \"/dst/.gemini/antigravity-cli/cache/$f\"; fi",
      "done",
      "if [ -d /src/.config/antigravity ] && [ ! -f /dst/.config/antigravity/credential-user-scope ]; then cp -a /src/.config/antigravity/. /dst/.config/antigravity/ 2>/dev/null || true; fi",
    ].join("\n"),
    chownPaths: "/dst/.gemini /dst/.config",
    authCheckCmd: "test -s /home/agent/.gemini/antigravity-cli/antigravity-oauth-token",
    logoutCmd:
      "rm -f /home/agent/.gemini/antigravity-cli/antigravity-oauth-token /home/agent/.gemini/antigravity-cli/cache/acp-auth-state.json",
    login: {
      mode: "url-code",
      cmd: ["agy", "acp", "--login"],
      urlRegex: /https:\/\/accounts\.google\.com\/[^\s"'<>]+/,
      buttonLabel: "Sign in with Google",
      reauthLabel: "Re-authenticate with Google",
      linkLabel: "Open Google Sign-In",
      hint: "Open the Google sign-in page, finish signing in, then paste the authorization code (or full landing URL) below.",
      placeholder: "Paste authorization code or redirect URL…",
    },
    fallbackModels: {
      current: "gemini-4-neon",
      models: [
        { id: "gemini-4-neon", label: "Gemini 4 Neon", efforts: DEFAULT_EFFORTS, effort: "high" },
        { id: "gemini-4-carbon", label: "Gemini 4 Carbon", efforts: DEFAULT_EFFORTS.slice(0, 3), effort: "medium" },
        { id: "gemini-4-argon", label: "Gemini 4 Argon", efforts: DEFAULT_EFFORTS.slice(0, 3), effort: "medium" },
        { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", efforts: DEFAULT_EFFORTS, effort: "high" },
        { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", efforts: DEFAULT_EFFORTS.slice(0, 3), effort: "high" },
        { id: "claude-opus-5-5", label: "Claude Opus 5.5", efforts: DEFAULT_EFFORTS.slice(0, 3), effort: "medium" },
        { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", efforts: DEFAULT_EFFORTS.slice(0, 3), effort: "medium" },
        { id: "gpt-oss-120b-medium", label: "GPT-OSS 120B (Medium)", efforts: [] },
      ],
    },
  },
  {
    key: "claude",
    typeId: "claude-sandbox",
    title: "Claude (Hivepod)",
    shortLabel: "Claude",
    description:
      "Runs Claude Code (claude-agent-acp) inside a hardened buzz-agent Docker sandbox with live thinking, tool calls, memory, and Buzz MCP tools.",
    volPrefix: "buzz-claude",
    acpCmd: ["claude-agent-acp"],
    defaultMode: "bypassPermissions",
    httpMcp: true,
    systemPromptMode: "prepend-first-turn",
    defaultAuthVolume: "",
    initDirs: ["/dst/.claude", "/dst/.config/claude"],
    seedScript: [
      "if [ -f /src/.claude/.credentials.json ] && [ ! -f /dst/.claude/.credentials.json ]; then cp -f /src/.claude/.credentials.json /dst/.claude/.credentials.json; fi",
      "if [ -f /src/.claude.json ] && [ ! -f /dst/.claude.json ]; then cp -f /src/.claude.json /dst/.claude.json; fi",
    ].join("\n"),
    chownPaths: "/dst/.claude /dst/.config",
    authCheckCmd: "test -s /home/agent/.claude/.credentials.json",
    logoutCmd: "rm -f /home/agent/.claude/.credentials.json",
    login: {
      mode: "url-code",
      cmd: ["claude", "auth", "login"],
      urlRegex: /https:\/\/claude\.ai\/[^\s"'<>]+/,
      buttonLabel: "Sign in with Claude",
      reauthLabel: "Re-authenticate with Claude",
      linkLabel: "Open Claude Sign-In",
      hint: "Open the Claude sign-in page, approve access, then paste the authorization code below.",
      placeholder: "Paste Claude authorization code…",
    },
    fallbackModels: {
      current: "default",
      models: [
        { id: "default", label: "Default (recommended)", efforts: DEFAULT_EFFORTS.slice(0, 3) },
        { id: "opus", label: "Opus 5.5", efforts: DEFAULT_EFFORTS.slice(0, 3) },
        { id: "sonnet", label: "Sonnet 5.5", efforts: DEFAULT_EFFORTS.slice(0, 3) },
        { id: "haiku", label: "Haiku 5.5", efforts: [] },
      ],
    },
  },
  {
    key: "codex",
    typeId: "codex-sandbox",
    title: "Codex (Hivepod)",
    shortLabel: "Codex",
    description:
      "Runs OpenAI Codex (codex-acp) inside a hardened buzz-agent Docker sandbox with live thinking, tool calls, memory, and Buzz MCP tools.",
    volPrefix: "buzz-codex",
    acpCmd: ["codex-acp"],
    httpMcp: true,
    systemPromptMode: "prepend-first-turn",
    defaultAuthVolume: "",
    initDirs: ["/dst/.codex"],
    seedScript: [
      "if [ -f /src/.codex/auth.json ] && [ ! -f /dst/.codex/auth.json ]; then cp -f /src/.codex/auth.json /dst/.codex/auth.json; fi",
      "if [ -f /src/.codex/config.toml ] && [ ! -f /dst/.codex/config.toml ]; then cp -f /src/.codex/config.toml /dst/.codex/config.toml; fi",
    ].join("\n"),
    chownPaths: "/dst/.codex",
    authCheckCmd: "test -s /home/agent/.codex/auth.json",
    logoutCmd: "rm -f /home/agent/.codex/auth.json",
    login: {
      mode: "device-code",
      cmd: ["codex", "login", "--device-auth"],
      urlRegex: /https:\/\/auth\.openai\.com\/[^\s"'<>]+/,
      codeRegex: /\b[A-Z0-9]{4}-[A-Z0-9]{5}\b/,
      buttonLabel: "Sign in with ChatGPT",
      reauthLabel: "Re-authenticate with ChatGPT",
      linkLabel: "Open OpenAI Device Login",
      hint: "Open the OpenAI device login link and enter the one-time code below. Sign-in finishes automatically once approved.",
    },
    fallbackModels: {
      current: "",
      models: [
        { id: "gpt-5.4", label: "GPT-5.4", efforts: DEFAULT_EFFORTS },
        { id: "gpt-5.3-codex", label: "GPT-5.3 Codex", efforts: DEFAULT_EFFORTS },
        { id: "gpt-5.4-mini", label: "GPT-5.4 Mini", efforts: DEFAULT_EFFORTS.slice(0, 3) },
      ],
    },
  },
  {
    key: "opencode",
    typeId: "opencode-sandbox",
    title: "OpenCode (Hivepod)",
    shortLabel: "OpenCode",
    description:
      "Runs OpenCode (opencode acp) inside a hardened buzz-agent Docker sandbox with live thinking, tool calls, memory, and Buzz MCP tools.",
    volPrefix: "buzz-opencode",
    acpCmd: ["opencode", "acp"],
    httpMcp: true,
    systemPromptMode: "prepend-first-turn",
    authOptional: true,
    defaultAuthVolume: "",
    initDirs: ["/dst/.local/share/opencode", "/dst/.config/opencode", "/dst/.cache/opencode"],
    seedScript: [
      "if [ -f /src/.local/share/opencode/auth.json ] && [ ! -f /dst/.local/share/opencode/auth.json ]; then cp -f /src/.local/share/opencode/auth.json /dst/.local/share/opencode/auth.json; fi",
      "if [ -f /src/.config/opencode/opencode.json ] && [ ! -f /dst/.config/opencode/opencode.json ]; then cp -f /src/.config/opencode/opencode.json /dst/.config/opencode/opencode.json; fi",
    ].join("\n"),
    chownPaths: "/dst/.local /dst/.config /dst/.cache",
    authCheckCmd: "test -s /home/agent/.local/share/opencode/auth.json",
    logoutCmd: "rm -f /home/agent/.local/share/opencode/auth.json",
    login: {
      mode: "terminal",
      hint: "OpenCode works immediately with free OpenCode Zen models. To connect additional subscriptions/providers, run in your terminal:",
    },
    fallbackModels: {
      current: "opencode/big-pickle",
      models: [
        { id: "opencode/big-pickle", label: "opencode/Big Pickle", efforts: [] },
        { id: "opencode/beam-free", label: "opencode/Beam Free", efforts: [] },
        { id: "opencode/deepseek-v4.1-flash-free", label: "opencode/DeepSeek V4.1 Flash Free", efforts: [] },
        { id: "opencode/mimo-v2.6-flash-free", label: "opencode/MiMo-V2.6-Flash Free", efforts: [] },
      ],
    },
  },
  {
    key: "pi",
    typeId: "pi-sandbox",
    title: "Pi (Hivepod)",
    shortLabel: "Pi",
    description:
      "Runs Pi (pi-acp) inside a hardened buzz-agent Docker sandbox with live thinking, tool calls, and isolated workspace volumes.",
    volPrefix: "buzz-pi",
    acpCmd: ["pi-acp"],
    httpMcp: false,
    systemPromptMode: "prepend-first-turn",
    defaultAuthVolume: "buzz-pi-shared_home",
    initDirs: ["/dst/.pi/agent"],
    seedScript: [
      "if [ -f /src/.pi/agent/auth.json ] && ! jq -e '(type == \"object\") and (length > 0)' /dst/.pi/agent/auth.json >/dev/null 2>&1; then",
      "  cp -f /src/.pi/agent/auth.json /dst/.pi/agent/auth.json",
      "fi",
      "if [ -f /src/.pi/agent/models.json ] && ! jq -e '((.providers | type) == \"object\") and ((.providers | length) > 0)' /dst/.pi/agent/models.json >/dev/null 2>&1; then",
      "  cp -f /src/.pi/agent/models.json /dst/.pi/agent/models.json",
      "fi",
      "if [ -f /src/.pi/agent/settings.json ] && ! jq -e '(.defaultProvider // \"\") != \"\" or (.defaultModel // \"\") != \"\" or ((.packages // []) | length) > 0' /dst/.pi/agent/settings.json >/dev/null 2>&1; then",
      "  cp -f /src/.pi/agent/settings.json /dst/.pi/agent/settings.json",
      "fi",
      "chmod 0600 /dst/.pi/agent/auth.json /dst/.pi/agent/models.json 2>/dev/null || true",
      "if [ -d /src/.pi/packages ]; then",
      "  mkdir -p /dst/.pi/packages",
      "  for pkg in /src/.pi/packages/*; do",
      "    [ -e \"$pkg\" ] || continue",
      "    name=\"$(basename \"$pkg\")\"",
      "    if [ ! -e \"/dst/.pi/packages/$name\" ]; then cp -a \"$pkg\" \"/dst/.pi/packages/$name\"; fi",
      "  done",
      "fi",
    ].join("\n"),
    probeCopyScript: [
      "mkdir -p /home/agent/.pi/agent",
      "for f in auth.json models.json settings.json models-store.json; do",
      "  if [ -f \"/mnt/probe-home/.pi/agent/$f\" ]; then cp -f \"/mnt/probe-home/.pi/agent/$f\" \"/home/agent/.pi/agent/$f\"; fi",
      "done",
      "if [ -d /mnt/probe-home/.pi/packages ]; then cp -a /mnt/probe-home/.pi/packages /home/agent/.pi/packages; fi",
    ].join("\n"),
    chownPaths: "/dst/.pi",
    authCheckCmd:
      "jq -e '(type == \"object\") and (length > 0)' /home/agent/.pi/agent/auth.json >/dev/null 2>&1 || jq -e '((.providers | type) == \"object\") and ((.providers | length) > 0)' /home/agent/.pi/agent/models.json >/dev/null 2>&1",
    logoutCmd: "rm -f /home/agent/.pi/agent/auth.json",
    login: {
      mode: "terminal",
      hint: "Run './buzzctl sync-pi' to copy your host ~/.pi providers & models, or run the command below and type /login inside Pi:",
    },
    fallbackModels: {
      current: "",
      models: [],
    },
  },
]);

const BUZZ_MESSAGE_TOOLS = new Set([
  "send",
  "reply",
  "post",
  "send_message",
  "post_message",
]);

function defaultConfigFor(spec) {
  return Object.freeze({
    model: "",
    effort: "",
    instructions: "",
    scope: "thread",
    image: "buzz-agent-sandbox:latest",
    authVolume: spec.defaultAuthVolume || "",
    envFile: "",
    memoryLimit: "4g",
    cpuLimit: "2",
  });
}

function normalizeConfig(spec, raw) {
  const defaults = defaultConfigFor(spec);
  const input = raw && typeof raw === "object" ? raw : {};
  const scope = input.scope === "channel" ? "channel" : "thread";
  return {
    model: typeof input.model === "string" ? input.model.trim() : defaults.model,
    effort: typeof input.effort === "string" ? input.effort.trim() : defaults.effort,
    instructions:
      typeof input.instructions === "string" ? input.instructions : defaults.instructions,
    scope,
    image:
      typeof input.image === "string" && input.image.trim()
        ? input.image.trim()
        : defaults.image,
    authVolume:
      typeof input.authVolume === "string"
        ? input.authVolume.trim()
        : defaults.authVolume,
    envFile:
      typeof input.envFile === "string"
        ? input.envFile.trim()
        : defaults.envFile,
    memoryLimit:
      typeof input.memoryLimit === "string" && input.memoryLimit.trim()
        ? input.memoryLimit.trim()
        : defaults.memoryLimit,
    cpuLimit:
      typeof input.cpuLimit === "string" && input.cpuLimit.trim()
        ? input.cpuLimit.trim()
        : defaults.cpuLimit,
  };
}

function stripAnsi(text) {
  return asString(text).replace(/\u001b\[[0-9;]*[A-Za-z]/g, "");
}

function asObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value
    : undefined;
}

function asString(value) {
  return typeof value === "string" ? value : "";
}

function asNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function errorMessage(error) {
  if (error instanceof Error) return error.message || String(error);
  return String(error);
}

function makeId(prefix) {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function safeSlug(text, maxLen = 12) {
  const clean = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, maxLen);
  return clean || "agent";
}

function shortHash(text) {
  let hash = 2166136261;
  const s = String(text || "");
  for (let i = 0; i < s.length; i += 1) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function displayValue(value) {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function unfence(text) {
  const match = /^```[^\n]*\n([\s\S]*?)\n?```\s*$/.exec(text);
  return match ? match[1] : text;
}

function extractBuzzToolName(rawNameOrTitle) {
  const text = asString(rawNameOrTitle).trim();
  if (!text) return undefined;
  const cleaned = text.replace(/^Run\s+/i, "").trim();
  const match =
    /^(?:mcp__)?buzz__([a-z0-9_]+)$/i.exec(cleaned) ||
    /^mcp_buzz_([a-z0-9_]+)$/i.exec(cleaned) ||
    /^buzz_([a-z0-9_]+)$/i.exec(cleaned) ||
    /^buzz\.([a-z0-9_]+)$/i.exec(cleaned);
  return match ? match[1].toLowerCase() : undefined;
}

function parseSentEventId(output) {
  const match = /\bsent ([0-9a-f]{64})\b/.exec(asString(output));
  return match ? match[1] : undefined;
}

function splitPromptSections(text) {
  const sections = [];
  const loose = [];
  const inlineTags = new Set(["owner-section", "plugin-section"]);
  let open = null;
  for (const line of asString(text).split("\n")) {
    if (open) {
      if (line === `</${open.tag}>`) {
        sections.push({ tag: open.tag, body: open.lines.join("\n") });
        open = null;
      } else {
        open.lines.push(line);
      }
      continue;
    }
    const start = /^<([a-z][a-z0-9-]*)(?:\s[^<>]*)?>$/.exec(line);
    if (start && start[1] && !inlineTags.has(start[1])) {
      open = { tag: start[1], lines: [] };
    } else {
      loose.push(line);
    }
  }
  if (open) loose.push(`<${open.tag}>`, ...open.lines);
  const rest = loose.join("\n").trim();
  if (rest) sections.push({ tag: "text", body: rest });
  return sections;
}

function extractPromptSummary(sections, fallbackText) {
  const eventSection = sections.find(
    (s) => s.tag === "buzz-event" || s.tag === "buzz-events",
  );
  if (eventSection) {
    const firstLine = eventSection.body.split("\n", 1)[0] || "";
    for (const candidate of [firstLine, eventSection.body]) {
      try {
        const parsed = asObject(JSON.parse(candidate));
        if (parsed && typeof parsed.content === "string" && parsed.content.trim()) {
          return {
            text: parsed.content,
            author: asString(parsed.author) || undefined,
            authorPubkey:
              typeof parsed.pubkey === "string" && /^[0-9a-f]{64}$/.test(parsed.pubkey)
                ? parsed.pubkey
                : undefined,
          };
        }
      } catch {
        // Fall through.
      }
    }
    const lines = eventSection.body.split("\n");
    if (lines.length > 1) {
      try {
        const header = asObject(JSON.parse(lines[0]));
        const rest = lines.slice(1).join("\n").trim();
        if (header && rest) {
          return {
            text: rest,
            author: asString(header.author) || undefined,
            authorPubkey:
              typeof header.pubkey === "string" && /^[0-9a-f]{64}$/.test(header.pubkey)
                ? header.pubkey
                : undefined,
          };
        }
      } catch {
        // Ignore.
      }
    }
  }
  const textSection = sections.find((s) => s.tag === "text");
  return {
    text: (textSection && textSection.body) || fallbackText,
  };
}

function extractConfigLabels(configOptions) {
  if (!Array.isArray(configOptions)) return [];
  const labels = [];
  for (const raw of configOptions) {
    const opt = asObject(raw);
    const current = asString(opt?.currentValue);
    if (!current) continue;
    const options = Array.isArray(opt?.options) ? opt.options : [];
    const matched = options.map(asObject).find((entry) => entry?.value === current);
    const valueLabel = asString(matched?.name) || current;
    const optName = asString(opt?.name);
    labels.push(
      optName && !valueLabel.startsWith(optName)
        ? `${optName}: ${valueLabel}`
        : valueLabel,
    );
  }
  return labels;
}

function findEffortOption(configOptions) {
  if (!Array.isArray(configOptions)) return undefined;
  return configOptions
    .map(asObject)
    .filter(Boolean)
    .find(
      (opt) =>
        opt.id === "thought_level" ||
        opt.category === "thought_level" ||
        opt.id === "effort" ||
        opt.id === "reasoning_effort" ||
        opt.id === "thinking",
    );
}

function parseModelsFromSession(sessionResult, fallbackModels) {
  const configOptions = Array.isArray(sessionResult?.configOptions)
    ? sessionResult.configOptions.map(asObject).filter(Boolean)
    : [];
  const modelOpt = configOptions.find(
    (opt) => opt.id === "model" || opt.category === "model",
  );
  const thoughtOpt = findEffortOption(configOptions);
  const availableModels = Array.isArray(sessionResult?.models?.availableModels)
    ? sessionResult.models.availableModels.map(asObject).filter(Boolean)
    : [];

  const effortSuffixRe = /^(.*)-(low|medium|high|xhigh)$/;
  const effortsByModel = new Map();
  for (const entry of availableModels) {
    const modelId = asString(entry.modelId);
    const match = effortSuffixRe.exec(modelId);
    if (match) {
      const base = match[1];
      const level = match[2];
      if (!effortsByModel.has(base)) effortsByModel.set(base, new Set());
      effortsByModel.get(base).add(level);
    }
  }

  const globalEfforts = Array.isArray(thoughtOpt?.options)
    ? thoughtOpt.options
        .map(asObject)
        .filter((o) => o && asString(o.value))
        .map((o) => ({ id: asString(o.value), label: asString(o.name) || asString(o.value) }))
    : [];

  const effortLabelMap = new Map(DEFAULT_EFFORTS.map((e) => [e.id, e.label]));
  for (const e of globalEfforts) effortLabelMap.set(e.id, e.label);

  const order = ["low", "medium", "high", "xhigh"];
  const models = [];
  const seen = new Set();

  if (Array.isArray(modelOpt?.options) && modelOpt.options.length > 0) {
    for (const raw of modelOpt.options) {
      const opt = asObject(raw);
      const id = asString(opt?.value);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const levels = effortsByModel.get(id);
      const efforts = levels
        ? order
            .filter((lvl) => levels.has(lvl))
            .map((lvl) => ({ id: lvl, label: effortLabelMap.get(lvl) || lvl }))
        : globalEfforts;
      models.push({
        id,
        label: asString(opt?.name) || id,
        efforts,
        ...(id === asString(modelOpt.currentValue) && asString(thoughtOpt?.currentValue)
          ? { effort: asString(thoughtOpt.currentValue) }
          : {}),
      });
    }
  } else if (availableModels.length > 0) {
    for (const entry of availableModels) {
      const id = asString(entry.modelId);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      models.push({
        id,
        label: asString(entry.name) || id,
        efforts: globalEfforts,
      });
    }
  }

  if (!models.length) return fallbackModels;
  const current =
    asString(modelOpt?.currentValue) ||
    asString(sessionResult?.models?.currentModelId) ||
    models[0].id;
  return { current, models };
}

function extractToolContent(update) {
  const content = Array.isArray(update?.content) ? update.content : [];
  const diffs = [];
  const texts = [];
  for (const raw of content) {
    const entry = asObject(raw);
    if (!entry) continue;
    if (entry.type === "diff" && typeof entry.newText === "string") {
      diffs.push({
        path: asString(entry.path),
        newText: entry.newText,
        ...(typeof entry.oldText === "string" ? { oldText: entry.oldText } : {}),
      });
      continue;
    }
    const block = asObject(entry.content) || entry;
    if (block.type === "text" && asString(block.text)) {
      texts.push(unfence(asString(block.text)));
    }
  }
  const output = texts.length ? texts.join("\n") : displayValue(update?.rawOutput);
  return { diffs, output };
}

function cloneItem(item) {
  if (item.type === "tool") {
    return {
      ...item,
      diffs: item.diffs.map((d) => ({ ...d })),
      paths: [...item.paths],
      ...(item.permission
        ? {
            permission: {
              ...item.permission,
              options: [...item.permission.options],
            },
          }
        : {}),
    };
  }
  if (item.type === "prompt" || item.type === "system") {
    return {
      ...item,
      sections: item.sections.map((s) => ({ ...s })),
    };
  }
  if (item.type === "plan") {
    return {
      ...item,
      entries: item.entries.map((e) => ({ ...e })),
    };
  }
  return { ...item };
}

function snapshotTurn(draft) {
  return {
    turnId: draft.turnId,
    channelId: draft.channelId,
    threadRootId: draft.threadRootId,
    ...(draft.source ? { source: draft.source } : {}),
    triggeringEventIds: [...draft.triggeringEventIds],
    ...(draft.sessionId ? { sessionId: draft.sessionId } : {}),
    newSession: Boolean(draft.newSession),
    config: [...draft.config],
    startedAt: draft.startedAt,
    ...(draft.endedAt !== undefined ? { endedAt: draft.endedAt } : {}),
    ...(draft.outcome !== undefined ? { outcome: draft.outcome } : {}),
    ...(draft.error !== undefined ? { error: draft.error } : {}),
    ...(draft.stopReason !== undefined ? { stopReason: draft.stopReason } : {}),
    ...(draft.context ? { context: { ...draft.context } } : {}),
    partial: Boolean(draft.partial),
    items: draft.items.map(cloneItem),
  };
}

function readStorage(key, fallback) {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors.
  }
}

function formatTime(ms) {
  if (!ms || !Number.isFinite(ms)) return "";
  try {
    return new Date(ms).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

class TranscriptStore {
  constructor(runtimeKey) {
    this.runtimeKey = runtimeKey;
    this.byAgent = new Map();
    this.listeners = new Set();
    this.revision = 0;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify() {
    this.revision += 1;
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        // Ignore.
      }
    }
  }

  storageKey(agentKey) {
    return `${STORAGE_PREFIX}transcripts:${this.runtimeKey}:${agentKey}`;
  }

  loadAgent(agentKey) {
    let map = this.byAgent.get(agentKey);
    if (map) return map;
    map = new Map();
    const saved = readStorage(this.storageKey(agentKey), null);
    if (saved && typeof saved === "object") {
      for (const [convKey, record] of Object.entries(saved)) {
        if (!record || !Array.isArray(record.turns)) continue;
        map.set(convKey, {
          key: convKey,
          channelId: asString(record.channelId),
          ...(asString(record.root) ? { root: asString(record.root) } : {}),
          where: asString(record.where) || convKey,
          standalone: Boolean(record.standalone),
          at: asNumber(record.at) || 0,
          turns: record.turns.slice(-MAX_TURNS_PER_CONVERSATION),
        });
      }
    }
    this.byAgent.set(agentKey, map);
    return map;
  }

  persistAgent(agentKey) {
    const map = this.byAgent.get(agentKey);
    if (!map) return;
    const entries = [...map.entries()]
      .sort(([, a], [, b]) => (b.at || 0) - (a.at || 0))
      .slice(0, MAX_CONVERSATIONS_PER_AGENT);
    const out = {};
    for (const [convKey, record] of entries) {
      out[convKey] = {
        channelId: record.channelId,
        ...(record.root ? { root: record.root } : {}),
        where: record.where,
        standalone: record.standalone,
        at: record.at,
        turns: record.turns.slice(-MAX_TURNS_PER_CONVERSATION),
      };
    }
    writeStorage(this.storageKey(agentKey), out);
  }

  upsertTurn(agentKey, convMeta, draft) {
    const map = this.loadAgent(agentKey);
    const snap = snapshotTurn(draft);
    let record = map.get(convMeta.key);
    if (!record) {
      record = {
        key: convMeta.key,
        channelId: convMeta.channelId || "",
        ...(convMeta.root ? { root: convMeta.root } : {}),
        where: convMeta.where || convMeta.key,
        standalone: Boolean(convMeta.standalone),
        at: snap.startedAt || Date.now(),
        turns: [],
      };
      map.set(convMeta.key, record);
    } else {
      if (convMeta.where) record.where = convMeta.where;
      record.at = Math.max(record.at || 0, snap.endedAt || snap.startedAt || Date.now());
    }
    const idx = record.turns.findIndex((t) => t.turnId === snap.turnId);
    if (idx >= 0) {
      record.turns = [
        ...record.turns.slice(0, idx),
        snap,
        ...record.turns.slice(idx + 1),
      ];
    } else {
      record.turns = [...record.turns, snap].slice(-MAX_TURNS_PER_CONVERSATION);
    }
    if (snap.endedAt !== undefined) {
      this.persistAgent(agentKey);
    }
    this.notify();
  }

  listConversations(agentKey) {
    const map = this.loadAgent(agentKey);
    return [...map.values()].sort((a, b) => (b.at || 0) - (a.at || 0));
  }

  getTranscript(agentKey, convKey) {
    const map = this.loadAgent(agentKey);
    const record = map.get(convKey);
    if (!record || !record.turns.length) return undefined;
    return { turns: record.turns };
  }

  clearConversation(agentKey, convKey) {
    const map = this.loadAgent(agentKey);
    if (!map.delete(convKey)) return;
    this.persistAgent(agentKey);
    this.notify();
  }
}

class AcpDockerProcess {
  constructor(host, dockerArgs, containerName, onNotification) {
    this.host = host;
    this.dockerArgs = dockerArgs;
    this.containerName = containerName;
    this.onNotification = onNotification;
    this.proc = null;
    this.stdoutBuf = "";
    this.stderrLines = [];
    this.nextId = 1;
    this.pending = new Map();
    this.closed = false;
  }

  async start() {
    if (!this.host.spawn) {
      throw new Error("Hivepod requires Buzz Desktop host process support.");
    }
    this.proc = await this.host.spawn("docker", {
      args: this.dockerArgs,
      onStdout: (chunk) => this.handleStdout(chunk),
      onStderr: (chunk) => this.handleStderr(chunk),
    });
    this.proc.exited.then((code) => {
      this.closed = true;
      const tail = this.stderrLines.slice(-8).join("\n");
      const err = new Error(
        `Sandbox container exited (code ${code ?? "signal"})${tail ? `:\n${tail}` : ""}`,
      );
      for (const { reject, timer } of this.pending.values()) {
        clearTimeout(timer);
        reject(err);
      }
      this.pending.clear();
    });
  }

  handleStderr(chunk) {
    const lines = asString(chunk)
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (const line of lines) {
      this.stderrLines.push(line);
      if (this.stderrLines.length > 80) this.stderrLines.shift();
    }
  }

  handleStdout(chunk) {
    this.stdoutBuf += asString(chunk);
    let idx;
    while ((idx = this.stdoutBuf.indexOf("\n")) >= 0) {
      const line = this.stdoutBuf.slice(0, idx).trim();
      this.stdoutBuf = this.stdoutBuf.slice(idx + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (!msg || typeof msg !== "object") continue;
      if (msg.id !== undefined && !msg.method) {
        const entry = this.pending.get(msg.id);
        if (!entry) continue;
        this.pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) {
          const message = asString(msg.error.message) || displayValue(msg.error);
          entry.reject(new Error(message));
        } else {
          entry.resolve(msg.result);
        }
        continue;
      }
      if (msg.method && msg.id !== undefined) {
        this.handleServerRequest(msg);
        continue;
      }
      if (msg.method) {
        try {
          this.onNotification?.(msg);
        } catch {
          // Ignore notification errors.
        }
      }
    }
  }

  handleServerRequest(msg) {
    if (msg.method === "session/request_permission") {
      const options = Array.isArray(msg.params?.options)
        ? msg.params.options.map(asObject).filter(Boolean)
        : [];
      const chosen =
        options.find((o) => o.kind === "allow_always") ||
        options.find((o) => o.kind === "allow_once") ||
        options[0];
      const result = chosen
        ? { outcome: { outcome: "selected", optionId: chosen.optionId } }
        : { outcome: { outcome: "cancelled" } };
      this.sendRaw({ jsonrpc: "2.0", id: msg.id, result });
      try {
        this.onNotification?.({
          method: "session/request_permission",
          params: { ...msg.params, _chosenOption: chosen },
        });
      } catch {
        // Ignore.
      }
      return;
    }
    this.sendRaw({
      jsonrpc: "2.0",
      id: msg.id,
      error: { code: -32601, message: `Unsupported client method: ${msg.method}` },
    });
  }

  sendRaw(payload) {
    if (!this.proc || this.closed) return;
    void this.proc.write(`${JSON.stringify(payload)}\n`).catch(() => undefined);
  }

  notify(method, params) {
    this.sendRaw({ jsonrpc: "2.0", method, params });
  }

  request(method, params, timeoutMs = RPC_TIMEOUT_MS, signal) {
    if (!this.proc || this.closed) {
      return Promise.reject(new Error("Sandbox container is not running."));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      let aborted = false;
      const onAbort = () => {
        if (aborted) return;
        aborted = true;
        const entry = this.pending.get(id);
        if (entry) {
          this.pending.delete(id);
          clearTimeout(entry.timer);
        }
        reject(new Error("Aborted"));
      };
      if (signal?.aborted) return onAbort();
      signal?.addEventListener("abort", onAbort, { once: true });

      const timer = setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        signal?.removeEventListener("abort", onAbort);
        reject(
          new Error(
            `ACP request '${method}' timed out after ${Math.round(timeoutMs / 1000)}s`,
          ),
        );
      }, timeoutMs);

      this.pending.set(id, {
        timer,
        resolve: (value) => {
          signal?.removeEventListener("abort", onAbort);
          resolve(value);
        },
        reject: (err) => {
          signal?.removeEventListener("abort", onAbort);
          reject(err);
        },
      });

      this.proc
        .write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`)
        .catch((err) => {
          const entry = this.pending.get(id);
          if (!entry) return;
          this.pending.delete(id);
          clearTimeout(entry.timer);
          signal?.removeEventListener("abort", onAbort);
          reject(err);
        });
    });
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    const proc = this.proc;
    this.proc = null;
    if (proc) {
      try {
        await proc.end("");
      } catch {
        // Ignore.
      }
      try {
        await proc.kill();
      } catch {
        // Ignore.
      }
    }
  }
}

class SandboxRuntime {
  constructor(ctx, spec) {
    this.ctx = ctx;
    this.spec = spec;
    this.host = ctx.host;
    this.kit = ctx.agents.harness;
    this.transcripts = new TranscriptStore(spec.key);
    this.sessions = new Map();
    this.queues = new Map();
    this.seededHomes = new Set();
    this.activeLogins = new Set();
    this.listeners = new Set();
    this.modelCacheKey = `${STORAGE_PREFIX}models:${spec.key}`;
    this.modelCache = readStorage(this.modelCacheKey, null);
    this.modelProbe = null;
    this.disposed = false;
    this.containerSeq = 0;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    const unsubTranscript = this.transcripts.subscribe(listener);
    return () => {
      this.listeners.delete(listener);
      unsubTranscript();
    };
  }

  notify() {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        // Ignore.
      }
    }
  }

  sessionMapKey(agentKey, convKey) {
    return `${agentKey}\n${convKey}`;
  }

  volumesFor(agent) {
    const slug = safeSlug(agent.pubkey || agent.key, 12);
    const prefix = this.spec.volPrefix;
    return {
      slug,
      baseName: `${prefix}-${slug}`,
      workspaceVol: `${prefix}-${slug}_workspace`,
      homeVol: `${prefix}-${slug}_home`,
    };
  }

  buildDockerArgs(config, volumes, containerName, extra = {}) {
    const args = [
      "run",
      "-i",
      "--rm",
      "--name",
      containerName,
      "--network=host",
      "--user",
      "1000:1000",
      "--workdir",
      "/workspace",
      "--read-only",
      "--cap-drop",
      "ALL",
      "--security-opt",
      "no-new-privileges:true",
      "--pids-limit",
      "512",
      "--memory",
      config.memoryLimit || "4g",
      "--cpus",
      config.cpuLimit || "2",
      "--tmpfs",
      "/tmp:rw,nosuid,nodev,size=1g",
    ];
    if (extra.ephemeralWorkspace) {
      args.push("--tmpfs", "/workspace:rw,nosuid,nodev,size=128m,uid=1000,gid=1000");
    } else {
      args.push("-v", `${volumes.workspaceVol}:/workspace`);
    }
    if (extra.ephemeralHome) {
      args.push("--tmpfs", "/home/agent:rw,nosuid,nodev,size=128m,uid=1000,gid=1000");
    } else if (extra.probeSeedHomeVolume) {
      args.push(
        "--tmpfs",
        "/home/agent:rw,nosuid,nodev,size=128m,uid=1000,gid=1000",
        "-v",
        `${extra.probeSeedHomeVolume}:/mnt/probe-home:ro`,
      );
    } else if (extra.readOnlyHomeVolume) {
      args.push("-v", `${extra.readOnlyHomeVolume}:/home/agent:ro`);
    } else {
      args.push("-v", `${volumes.homeVol}:/home/agent`);
    }
    if (
      !extra.ephemeralWorkspace &&
      !extra.ephemeralHome &&
      !extra.probeSeedHomeVolume &&
      !extra.readOnlyHomeVolume
    ) {
      args.push("-e", "BUZZ_SANDBOX_PREPARE=1");
      if (config.envFile && config.envFile.startsWith("/") && !config.envFile.includes(":")) {
        args.push("-v", `${config.envFile}:/etc/buzz/tools.env:ro`);
      }
    }
    args.push(
      "-e",
      "HOME=/home/agent",
      "-e",
      "TERM=dumb",
      config.image || "buzz-agent-sandbox:latest",
    );
    if (extra.probeSeedHomeVolume && this.spec.probeCopyScript) {
      args.push(
        "sh",
        "-c",
        `${this.spec.probeCopyScript}\nexec "$@"`,
        "--",
        ...this.spec.acpCmd,
      );
    } else {
      args.push(...this.spec.acpCmd);
    }
    return args;
  }

  async ensureHomeSeeded(config, volumes) {
    const authVol = config.authVolume;
    const cacheKey = `${volumes.homeVol}<-${authVol || ""}`;
    if (this.seededHomes.has(cacheKey)) return;
    if (!this.host.spawn) return;

    const mkdirs = this.spec.initDirs.join(" ");
    const script = [
      "set -e",
      "chown 1000:1000 /workspace /dst",
      `mkdir -p ${mkdirs}`,
      "if [ -d /src ]; then",
      this.spec.seedScript,
      "fi",
      `chown -R 1000:1000 ${this.spec.chownPaths}`,
    ].join("\n");

    const args = [
      "run",
      "--rm",
      "--user",
      "0:0",
      "--network=none",
      "--cap-drop",
      "ALL",
      "--cap-add",
      "CHOWN",
      "--cap-add",
      "DAC_OVERRIDE",
      "--cap-add",
      "FOWNER",
      "--security-opt",
      "no-new-privileges:true",
      "-v",
      `${volumes.workspaceVol}:/workspace`,
      "-v",
      `${volumes.homeVol}:/dst`,
    ];
    if (authVol) {
      const existing = await this.listDockerVolumes();
      if (existing.includes(authVol)) {
        args.push("-v", `${authVol}:/src:ro`);
      }
    }
    args.push(
      "--entrypoint",
      "sh",
      config.image || "buzz-agent-sandbox:latest",
      "-c",
      script,
    );

    const stderr = [];
    const proc = await this.host.spawn("docker", {
      args,
      onStderr: (chunk) => stderr.push(asString(chunk)),
    });
    const timer = setTimeout(() => void proc.kill(), SEED_TIMEOUT_MS);
    try {
      const code = await proc.exited;
      if (code !== 0) {
        throw new Error(
          `Failed to initialize sandbox volumes (exit ${code})${stderr.length ? `: ${stderr.join("").trim()}` : ""}`,
        );
      }
      this.seededHomes.add(cacheKey);
    } finally {
      clearTimeout(timer);
    }
  }

  async checkDockerStatus() {
    if (!this.host.runCommand) {
      return { ok: false, version: null, images: [], volumes: [] };
    }
    const [versionRaw, imagesRaw, volumesRaw] = await Promise.all([
      this.host.runCommand("docker-version"),
      this.host.runCommand("docker-images"),
      this.host.runCommand("docker-volumes"),
    ]);
    const version = versionRaw ? versionRaw.trim() : null;
    const images = imagesRaw
      ? imagesRaw
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter((s) => s && s !== "<none>:<none>")
      : [];
    const volumes = volumesRaw
      ? volumesRaw
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    return { ok: Boolean(version), version, images, volumes };
  }

  async listDockerVolumes() {
    if (!this.host.runCommand) return [];
    const raw = await this.host.runCommand("docker-volumes");
    if (!raw) return [];
    return raw
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async checkVolumeAuth(image, homeVol) {
    if (!this.host.spawn || !homeVol) return false;
    const volumes = await this.listDockerVolumes();
    if (!volumes.includes(homeVol)) return false;
    const proc = await this.host.spawn("docker", {
      args: [
        "run",
        "--rm",
        "--network=none",
        "--user",
        "1000:1000",
        "--cap-drop",
        "ALL",
        "--security-opt",
        "no-new-privileges:true",
        "-v",
        `${homeVol}:/home/agent:ro`,
        "--entrypoint",
        "sh",
        image || "buzz-agent-sandbox:latest",
        "-c",
        this.spec.authCheckCmd,
      ],
    });
    const timer = setTimeout(() => void proc.kill(), 5_000);
    try {
      return (await proc.exited) === 0;
    } finally {
      clearTimeout(timer);
    }
  }

  async prepareVolumeForLogin(image, homeVol, workspaceVol) {
    if (!this.host.spawn) {
      throw new Error("Sign-in requires Buzz Desktop host process support.");
    }
    const mkdirs = this.spec.initDirs.join(" ");
    const script = [
      "set -e",
      workspaceVol ? "chown 1000:1000 /workspace /dst" : "chown 1000:1000 /dst",
      `mkdir -p ${mkdirs}`,
      `chown -R 1000:1000 ${this.spec.chownPaths}`,
    ].join("\n");
    const args = [
      "run",
      "--rm",
      "--user",
      "0:0",
      "--network=none",
      "--cap-drop",
      "ALL",
      "--cap-add",
      "CHOWN",
      "--cap-add",
      "DAC_OVERRIDE",
      "--cap-add",
      "FOWNER",
      "--security-opt",
      "no-new-privileges:true",
      ...(workspaceVol ? ["-v", `${workspaceVol}:/workspace`] : []),
      "-v",
      `${homeVol}:/dst`,
      "--entrypoint",
      "sh",
      image || "buzz-agent-sandbox:latest",
      "-c",
      script,
    ];
    const stderr = [];
    const proc = await this.host.spawn("docker", {
      args,
      onStderr: (chunk) => stderr.push(asString(chunk)),
    });
    const timer = setTimeout(() => void proc.kill(), SEED_TIMEOUT_MS);
    try {
      const code = await proc.exited;
      if (code !== 0) {
        throw new Error(
          `Could not initialize volume ${homeVol} (exit ${code})${stderr.length ? `: ${stderr.join("").trim()}` : ""}`,
        );
      }
    } finally {
      clearTimeout(timer);
    }
  }

  async startInteractiveLogin(configInput, homeVol, workspaceVol) {
    const loginSpec = this.spec.login;
    if (!loginSpec || loginSpec.mode === "terminal") {
      throw new Error(`Use './buzzctl login ${homeVol.replace(/_home$/, "")}' in your terminal.`);
    }
    if (!this.host.spawn) {
      throw new Error("Sign-in requires Buzz Desktop host process support.");
    }
    const config = normalizeConfig(this.spec, configInput);
    const image = config.image || "buzz-agent-sandbox:latest";
    await this.prepareVolumeForLogin(image, homeVol, workspaceVol);

    let output = "";
    let cancelled = false;
    let infoResolved = false;
    let resolveInfo;
    let rejectInfo;
    const infoPromise = new Promise((resolve, reject) => {
      resolveInfo = resolve;
      rejectInfo = reject;
    });

    const handleChunk = (chunk) => {
      output += asString(chunk);
      if (infoResolved) return;
      const clean = stripAnsi(output);
      const urlMatch = loginSpec.urlRegex?.exec(clean);
      if (!urlMatch) return;
      if (loginSpec.mode === "device-code") {
        const codeMatch = loginSpec.codeRegex?.exec(clean);
        if (!codeMatch) return;
        infoResolved = true;
        resolveInfo({ url: urlMatch[0], deviceCode: codeMatch[0] });
      } else {
        infoResolved = true;
        resolveInfo({ url: urlMatch[0], deviceCode: "" });
      }
    };

    const containerName = `${this.spec.volPrefix}-login-${Date.now().toString(36)}-${this.containerSeq++}`;
    const proc = await this.host.spawn("docker", {
      args: [
        "run",
        "-i",
        "--rm",
        "--name",
        containerName,
        "--network=host",
        "--user",
        "1000:1000",
        "--read-only",
        "--cap-drop",
        "ALL",
        "--security-opt",
        "no-new-privileges:true",
        "--tmpfs",
        "/tmp:rw,nosuid,nodev,size=128m",
        "-v",
        `${homeVol}:/home/agent`,
        "-e",
        "HOME=/home/agent",
        "-e",
        "TERM=dumb",
        image,
        ...loginSpec.cmd,
      ],
      onStdout: handleChunk,
      onStderr: handleChunk,
    });

    this.activeLogins.add(proc);

    const urlTimer = setTimeout(() => {
      if (!infoResolved) {
        infoResolved = true;
        rejectInfo(
          new Error(
            `Timed out waiting for sign-in link from ${loginSpec.cmd.join(" ")}.`,
          ),
        );
      }
    }, 20_000);

    const done = proc.exited.then((code) => {
      clearTimeout(urlTimer);
      this.activeLogins.delete(proc);
      if (!infoResolved) {
        infoResolved = true;
        rejectInfo(
          new Error(
            stripAnsi(output).trim() ||
              `Sign-in exited before producing a link (code ${code ?? "signal"}).`,
          ),
        );
      }
      if (cancelled) {
        return { ok: false, cancelled: true };
      }
      if (code === 0) {
        for (const key of [...this.seededHomes]) {
          if (key.startsWith(`${homeVol}<-`)) this.seededHomes.delete(key);
        }
        return { ok: true, output: stripAnsi(output).trim() };
      }
      return {
        ok: false,
        error:
          stripAnsi(output).trim() ||
          `${this.spec.shortLabel} sign-in failed (exit ${code ?? "signal"}).`,
      };
    });

    return {
      infoPromise,
      submitCode: async (codeOrUrl) => {
        const clean = asString(codeOrUrl).trim();
        if (!clean) throw new Error("Paste the authorization code first.");
        await proc.write(`${clean}\n`);
      },
      cancel: async () => {
        cancelled = true;
        clearTimeout(urlTimer);
        this.activeLogins.delete(proc);
        await proc.kill().catch(() => undefined);
      },
      done,
    };
  }

  async logoutVolume(image, homeVol) {
    if (!this.host.spawn || !homeVol) return;
    const volumes = await this.listDockerVolumes();
    if (!volumes.includes(homeVol)) return;
    const proc = await this.host.spawn("docker", {
      args: [
        "run",
        "--rm",
        "--network=none",
        "--user",
        "1000:1000",
        "--cap-drop",
        "ALL",
        "--security-opt",
        "no-new-privileges:true",
        "-v",
        `${homeVol}:/home/agent`,
        "--entrypoint",
        "sh",
        image || "buzz-agent-sandbox:latest",
        "-c",
        this.spec.logoutCmd,
      ],
    });
    const timer = setTimeout(() => void proc.kill(), 5_000);
    try {
      await proc.exited;
      for (const key of [...this.seededHomes]) {
        if (key.startsWith(`${homeVol}<-`)) this.seededHomes.delete(key);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  getCachedModels() {
    return this.modelCache &&
      Array.isArray(this.modelCache.models) &&
      this.modelCache.models.length
      ? this.modelCache
      : this.spec.fallbackModels;
  }

  async discoverModels(configInput, force = false) {
    if (
      !force &&
      this.modelCache &&
      Array.isArray(this.modelCache.models) &&
      this.modelCache.models.length
    ) {
      return this.modelCache;
    }
    if (this.modelProbe) return this.modelProbe;
    const config = normalizeConfig(this.spec, configInput);
    const probe = (async () => {
      if (!this.host.spawn) return this.getCachedModels();
      const volumes = await this.listDockerVolumes();
      const homeVol =
        (config.authVolume && volumes.includes(config.authVolume) && config.authVolume) ||
        (this.spec.defaultAuthVolume &&
          volumes.includes(this.spec.defaultAuthVolume) &&
          this.spec.defaultAuthVolume) ||
        volumes.find((v) => v.startsWith(`${this.spec.volPrefix}-`) && v.endsWith("_home")) ||
        (this.spec.key === "antigravity"
          ? volumes.find((v) => v.startsWith("buzz-agent-") && v.endsWith("_home"))
          : undefined);

      // OpenCode & Claude can advertise models even without a pre-existing home volume.
      const useEphemeralHome =
        !homeVol && (this.spec.key === "opencode" || this.spec.key === "claude");
      if (!homeVol && !useEphemeralHome) return this.getCachedModels();

      const containerName = `${this.spec.volPrefix}-probe-${Date.now().toString(36)}-${this.containerSeq++}`;
      const args = this.buildDockerArgs(
        config,
        { workspaceVol: "", homeVol: homeVol || "" },
        containerName,
        {
          ephemeralWorkspace: true,
          ...(useEphemeralHome
            ? { ephemeralHome: true }
            : this.spec.probeCopyScript
              ? { probeSeedHomeVolume: homeVol }
              : { readOnlyHomeVolume: homeVol }),
        },
      );
      const proc = new AcpDockerProcess(this.host, args, containerName);
      try {
        await proc.start();
        await proc.request(
          "initialize",
          { protocolVersion: 1, clientCapabilities: {} },
          PROBE_TIMEOUT_MS,
        );
        const sess = await proc.request(
          "session/new",
          { cwd: "/workspace", mcpServers: [] },
          PROBE_TIMEOUT_MS,
        );
        const parsed = parseModelsFromSession(sess, this.spec.fallbackModels);
        if (parsed.models.length) {
          this.modelCache = parsed;
          writeStorage(this.modelCacheKey, parsed);
          this.notify();
        }
        return parsed;
      } catch {
        return this.getCachedModels();
      } finally {
        await proc.close();
      }
    })();
    this.modelProbe = probe.finally(() => {
      if (this.modelProbe === probe) this.modelProbe = null;
    });
    return this.modelProbe;
  }

  listAgentSessions(agentKey) {
    const byKey = new Map();
    for (const conv of this.transcripts.listConversations(agentKey)) {
      if (conv.standalone || !conv.channelId) continue;
      byKey.set(conv.key, {
        channelId: conv.channelId,
        ...(conv.root ? { root: conv.root } : {}),
        at: conv.at,
      });
    }
    for (const session of this.sessions.values()) {
      if (session.agentKey !== agentKey || session.standalone || !session.channelId) continue;
      byKey.set(session.convKey, {
        channelId: session.channelId,
        ...(session.root ? { root: session.root } : {}),
        at: session.lastAt,
        status: session.busy ? "Working" : "Idle",
      });
    }
    return [...byKey.values()].sort((a, b) => (b.at || 0) - (a.at || 0));
  }

  getLiveSession(agentKey, convKey) {
    return this.sessions.get(this.sessionMapKey(agentKey, convKey));
  }

  isWorking(agentKey, convKey) {
    return Boolean(this.getLiveSession(agentKey, convKey)?.busy);
  }

  async closeSession(agentKey, convKey) {
    const mapKey = this.sessionMapKey(agentKey, convKey);
    const session = this.sessions.get(mapKey);
    if (!session) return;
    this.sessions.delete(mapKey);
    if (session.activeCancel) {
      try {
        await session.activeCancel();
      } catch {
        // Ignore.
      }
    }
    await session.proc?.close().catch(() => undefined);
    await session.mcp?.close().catch(() => undefined);
    this.notify();
  }

  async retireAgent(agentKey) {
    const keys = [];
    for (const session of this.sessions.values()) {
      if (session.agentKey === agentKey) keys.push(session.convKey);
    }
    await Promise.all(keys.map((convKey) => this.closeSession(agentKey, convKey)));
  }

  async dispose() {
    this.disposed = true;
    const all = [...this.sessions.values()];
    this.sessions.clear();
    const logins = [...this.activeLogins];
    this.activeLogins.clear();
    await Promise.all([
      ...all.map(async (session) => {
        await session.proc?.close().catch(() => undefined);
        await session.mcp?.close().catch(() => undefined);
      }),
      ...logins.map((proc) => proc.kill().catch(() => undefined)),
    ]);
  }

  enqueue(agentKey, convKey, task) {
    const mapKey = this.sessionMapKey(agentKey, convKey);
    const prior = this.queues.get(mapKey) || Promise.resolve();
    const next = prior.catch(() => undefined).then(task);
    this.queues.set(mapKey, next);
    next.finally(() => {
      if (this.queues.get(mapKey) === next) this.queues.delete(mapKey);
    });
    return next;
  }

  async startSession({
    agent,
    config,
    conversation,
    convKey,
    sysPrompt,
    standalone = false,
  }) {
    if (this.spec.httpMcp && !this.host.serveMcp) {
      throw new Error(`${this.spec.title} requires Buzz Desktop MCP host support.`);
    }
    const volumes = this.volumesFor(agent);
    await this.ensureHomeSeeded(config, volumes);

    const session = {
      agentKey: agent.key,
      convKey,
      channelId: conversation?.channel || "",
      root: conversation?.root,
      where: conversation?.where || "Standalone",
      standalone,
      configSignature: JSON.stringify({
        image: config.image,
        authVolume: config.authVolume,
        envFile: config.envFile,
        memoryLimit: config.memoryLimit,
        cpuLimit: config.cpuLimit,
        scope: config.scope,
      }),
      systemPrompt: sysPrompt,
      cursor: undefined,
      contextTokens: undefined,
      acpSessionId: "",
      effortOptionId: "thought_level",
      currentModel: "",
      currentEffort: "",
      configLabels: [],
      piStartup: "",
      busy: false,
      lastAt: Date.now(),
      mcp: null,
      proc: null,
      activeTurnHandler: null,
      activeCancel: null,
    };

    const mcpServers = [];
    if (this.spec.httpMcp) {
      const handler = this.kit.tools(agent, conversation, {
        contextTokens: () => session.contextTokens,
      });
      session.mcp = await this.host.serveMcp(handler, { sharedSession: true });
      const mcpHeaders = Array.isArray(session.mcp.headers)
        ? session.mcp.headers.map((h) => ({ name: h.name, value: h.value }))
        : session.mcp.token
          ? [{ name: "Authorization", value: `Bearer ${session.mcp.token}` }]
          : [];
      mcpServers.push({
        type: "http",
        name: "buzz",
        url: session.mcp.url,
        headers: mcpHeaders,
      });
    }

    const containerName = `${this.spec.volPrefix}-${volumes.slug}-${shortHash(convKey)}-${this.containerSeq++}`;
    const dockerArgs = this.buildDockerArgs(config, volumes, containerName);
    session.proc = new AcpDockerProcess(
      this.host,
      dockerArgs,
      containerName,
      (msg) => {
        session.activeTurnHandler?.(msg);
      },
    );

    try {
      await session.proc.start();
      await session.proc.request("initialize", {
        protocolVersion: 1,
        clientCapabilities: {},
      });

      const sessionParams = {
        cwd: "/workspace",
        mcpServers,
        ...(this.spec.systemPromptMode === "antigravity-meta"
          ? { _meta: { antigravity: { systemPrompt: { append: sysPrompt } } } }
          : {}),
      };

      const sessRes = await session.proc.request("session/new", sessionParams);
      session.acpSessionId = asString(sessRes?.sessionId);
      if (!session.acpSessionId) {
        throw new Error(`${this.spec.title} did not return a sessionId.`);
      }
      session.piStartup = asString(asObject(asObject(sessRes?._meta)?.piAcp)?.startupInfo);
      session.configLabels = extractConfigLabels(sessRes?.configOptions);

      const parsedModels = parseModelsFromSession(sessRes, this.spec.fallbackModels);
      if (parsedModels.models.length) {
        this.modelCache = parsedModels;
        writeStorage(this.modelCacheKey, parsedModels);
      }

      const configOpts = Array.isArray(sessRes?.configOptions)
        ? sessRes.configOptions.map(asObject).filter(Boolean)
        : [];
      const modelOpt = configOpts.find((o) => o.id === "model" || o.category === "model");
      const thoughtOpt = findEffortOption(configOpts);
      session.currentModel = asString(modelOpt?.currentValue);
      session.currentEffort = asString(thoughtOpt?.currentValue);
      if (thoughtOpt?.id) session.effortOptionId = asString(thoughtOpt.id);

      if (this.spec.defaultMode) {
        await session.proc
          .request("session/set_mode", {
            sessionId: session.acpSessionId,
            modeId: this.spec.defaultMode,
          })
          .catch(() => null);
      }

      return session;
    } catch (error) {
      await session.proc.close().catch(() => undefined);
      await session.mcp?.close().catch(() => undefined);
      throw error;
    }
  }

  async applyTurnOptions(session, desiredModel, desiredEffort) {
    if (desiredModel && desiredModel !== session.currentModel) {
      const res = await session.proc
        .request("session/set_config_option", {
          sessionId: session.acpSessionId,
          configId: "model",
          value: desiredModel,
        })
        .catch(() => null);
      if (res?.configOptions) {
        session.configLabels = extractConfigLabels(res.configOptions);
        const modelOpt = res.configOptions.map(asObject).find((o) => o?.id === "model");
        const thoughtOpt = findEffortOption(res.configOptions);
        session.currentModel = asString(modelOpt?.currentValue) || desiredModel;
        session.currentEffort = asString(thoughtOpt?.currentValue) || session.currentEffort;
        if (thoughtOpt?.id) session.effortOptionId = asString(thoughtOpt.id);
      }
    }
    if (desiredEffort && desiredEffort !== session.currentEffort) {
      const res = await session.proc
        .request("session/set_config_option", {
          sessionId: session.acpSessionId,
          configId: session.effortOptionId || "thought_level",
          value: desiredEffort,
        })
        .catch(() => null);
      if (res?.configOptions) {
        session.configLabels = extractConfigLabels(res.configOptions);
        const thoughtOpt = findEffortOption(res.configOptions);
        session.currentEffort = asString(thoughtOpt?.currentValue) || desiredEffort;
      }
    }
  }

  async executePrompt({
    session,
    agent,
    convMeta,
    promptText,
    systemPrompt,
    isNewSession,
    triggeringEventIds,
    source,
    step,
    signal,
    onInterruptReady,
  }) {
    const turnId = makeId("turn");
    const startedAt = Date.now();
    const promptSections = splitPromptSections(promptText);
    const promptInfo = extractPromptSummary(promptSections, promptText);

    const draft = {
      turnId,
      channelId: convMeta.channelId || null,
      threadRootId: convMeta.standalone ? null : (convMeta.root ?? null),
      source,
      triggeringEventIds: [...triggeringEventIds],
      sessionId: session.acpSessionId,
      newSession: isNewSession,
      config: [...session.configLabels],
      startedAt,
      endedAt: undefined,
      outcome: undefined,
      error: undefined,
      stopReason: undefined,
      context:
        session.contextTokens !== undefined
          ? { used: session.contextTokens, size: 1048576 }
          : undefined,
      partial: false,
      items: [],
    };

    if (isNewSession && systemPrompt) {
      draft.items.push({
        id: `${turnId}:system`,
        at: startedAt,
        type: "system",
        sections: splitPromptSections(systemPrompt),
      });
    }

    draft.items.push({
      id: `${turnId}:prompt`,
      at: startedAt,
      type: "prompt",
      text: promptInfo.text,
      ...(promptInfo.author ? { author: promptInfo.author } : {}),
      ...(promptInfo.authorPubkey ? { authorPubkey: promptInfo.authorPubkey } : {}),
      sections: promptSections,
      steer: false,
    });

    const wirePrompt =
      isNewSession &&
      this.spec.systemPromptMode === "prepend-first-turn" &&
      systemPrompt
        ? `<system-instructions>\n${systemPrompt}\n</system-instructions>\n\n${promptText}`
        : promptText;

    const toolMap = new Map();
    const buzzSendMap = new Map();
    let planItem = null;
    let itemSeq = 0;
    let assistantText = "";
    let postedViaMcp = false;
    let cancelled = false;
    let flushTimer = null;

    const flush = (immediate = false) => {
      if (immediate) {
        if (flushTimer) {
          clearTimeout(flushTimer);
          flushTimer = null;
        }
        this.transcripts.upsertTurn(agent.key, convMeta, draft);
        return;
      }
      if (!flushTimer) {
        flushTimer = setTimeout(() => {
          flushTimer = null;
          this.transcripts.upsertTurn(agent.key, convMeta, draft);
        }, 120);
      }
    };

    const appendChunk = (type, text, messageId) => {
      if (!text) return;
      const now = Date.now();
      const last = draft.items[draft.items.length - 1];
      let target = null;
      if (messageId) {
        target = draft.items.find(
          (item) => item.type === type && item.messageId === messageId,
        );
      } else if (last && last.type === type && !last.messageId && !last.posted) {
        target = last;
      }
      if (target) {
        target.text += text;
      } else {
        draft.items.push({
          id: `${turnId}:${type}:${itemSeq++}`,
          at: now,
          type,
          text,
          ...(messageId ? { messageId } : {}),
        });
      }
    };

    const upsertTool = (callId, update) => {
      const now = Date.now();
      const rawName = asString(update.name) || asString(update.title);
      const buzzTool = extractBuzzToolName(rawName);
      const rawInputObj = asObject(update.rawInput) || asObject(update.args);
      const msgText = asString(rawInputObj?.text);

      if (buzzTool && BUZZ_MESSAGE_TOOLS.has(buzzTool)) {
        let sent = buzzSendMap.get(callId);
        if (!sent && msgText.trim()) {
          const messageItem = {
            id: `${turnId}:send:${itemSeq++}`,
            at: now,
            type: "message",
            text: msgText,
            posted: false,
          };
          draft.items.push(messageItem);
          sent = { messageItem, text: msgText };
          buzzSendMap.set(callId, sent);
        }
        const status = asString(update.status);
        const { output } = extractToolContent(update);
        const isErr = asObject(update.rawOutput)?.isError === true || status === "failed";
        if (status === "completed" && !isErr) {
          postedViaMcp = true;
          if (sent) {
            sent.messageItem.posted = true;
            const messageId = parseSentEventId(output);
            if (messageId) sent.messageItem.messageId = messageId;
          }
        } else if (isErr && sent && !sent.errored) {
          sent.errored = true;
          draft.items.push({
            id: `${turnId}:senderr:${itemSeq++}`,
            at: now,
            type: "status",
            text: `Message was not posted: ${output || "tool failed"}`,
          });
        }
        step?.(`buzz.${buzzTool}`, undefined, "buzz");
        return;
      }

      let item = toolMap.get(callId);
      if (!item) {
        item = {
          id: `${turnId}:tool:${itemSeq++}`,
          at: now,
          type: "tool",
          toolCallId: callId,
          title: buzzTool ? `buzz.${buzzTool}` : asString(update.title) || rawName || "Tool",
          kind: asString(update.kind) || "other",
          status: asString(update.status) || "in_progress",
          input: rawInputObj ? displayValue(rawInputObj) : displayValue(update.rawInput),
          output: "",
          diffs: [],
          paths: [],
          truncated: false,
        };
        toolMap.set(callId, item);
        draft.items.push(item);
      } else {
        if (asString(update.title) && !buzzTool) item.title = asString(update.title);
        if (asString(update.kind)) item.kind = asString(update.kind);
        if (asString(update.status)) item.status = asString(update.status);
        if (update.rawInput !== undefined) item.input = displayValue(update.rawInput);
        else if (update.args !== undefined && !item.input) item.input = displayValue(update.args);
      }

      const { diffs, output } = extractToolContent(update);
      if (output) item.output = output;
      if (diffs.length) item.diffs = diffs;

      if (Array.isArray(update.locations)) {
        const paths = update.locations
          .map((loc) => asString(asObject(loc)?.path))
          .filter(Boolean);
        if (paths.length) item.paths = paths;
      } else if (asString(rawInputObj?.path)) {
        item.paths = [asString(rawInputObj.path)];
      }

      if (
        (item.status === "completed" || item.status === "failed") &&
        item.completedAt === undefined
      ) {
        item.completedAt = now;
      }

      step?.(item.title, item.paths[0], buzzTool ? "buzz" : undefined);
    };

    flush(true);

    session.busy = true;
    session.lastAt = startedAt;
    session.activeCancel = async () => {
      cancelled = true;
      session.proc?.notify("session/cancel", { sessionId: session.acpSessionId });
    };
    onInterruptReady?.(session.activeCancel);

    session.activeTurnHandler = (msg) => {
      if (msg.method === "session/request_permission") {
        const call = asObject(msg.params?.toolCall);
        const callId = asString(call?.toolCallId);
        if (callId) {
          upsertTool(callId, { ...call, status: "in_progress" });
          const item = toolMap.get(callId);
          if (item) {
            const options = Array.isArray(msg.params?.options)
              ? msg.params.options.map(asObject).filter(Boolean)
              : [];
            const chosen = asObject(msg.params?._chosenOption);
            item.permission = {
              options: options.map((o) => asString(o.name) || asString(o.kind)),
              ...(chosen
                ? {
                    outcome:
                      asString(chosen.name) ||
                      asString(chosen.kind) ||
                      asString(chosen.optionId),
                  }
                : {}),
            };
          }
          flush();
        }
        return;
      }
      if (msg.method !== "session/update") return;
      const update = asObject(msg.params?.update);
      if (!update) return;
      const type = asString(update.sessionUpdate);

      if (type === "agent_thought_chunk") {
        const content = asObject(update.content);
        const text = asString(content?.text);
        if (text) {
          appendChunk("thought", text, asString(update.messageId));
          step?.("thinking");
          flush();
        }
      } else if (type === "agent_message_chunk") {
        const content = asObject(update.content);
        const text = asString(content?.text);
        if (text && session.piStartup && text === session.piStartup) {
          session.piStartup = "";
          return;
        }
        if (text) {
          assistantText += text;
          appendChunk("message", text, asString(update.messageId));
          flush();
        }
      } else if (type === "tool_call" || type === "tool_call_update") {
        const callId = asString(update.toolCallId);
        if (callId) {
          upsertTool(callId, update);
          flush();
        }
      } else if (type === "plan" && Array.isArray(update.entries)) {
        const entries = update.entries
          .map(asObject)
          .filter((e) => e && asString(e.content))
          .map((e) => ({ content: asString(e.content), status: asString(e.status) }));
        if (planItem) {
          planItem.entries = entries;
        } else {
          planItem = {
            id: `${turnId}:plan:${itemSeq++}`,
            at: Date.now(),
            type: "plan",
            entries,
          };
          draft.items.push(planItem);
        }
        flush();
      } else if (type === "config_option_update") {
        const labels = extractConfigLabels(update.configOptions);
        if (labels.length) {
          session.configLabels = labels;
          draft.config = labels;
          flush();
        }
      } else if (type === "usage_update") {
        const used = asNumber(update.used);
        const size = asNumber(update.size);
        if (used !== undefined) session.contextTokens = used;
        if (used !== undefined && size !== undefined) {
          draft.context = { used, size };
          flush();
        }
      } else if (type === "current_mode_update" && asString(update.currentModeId)) {
        draft.items.push({
          id: `${turnId}:mode:${itemSeq++}`,
          at: Date.now(),
          type: "status",
          text: `Mode: ${asString(update.currentModeId)}`,
        });
        flush();
      }
    };

    this.notify();

    const onSignalAbort = () => {
      cancelled = true;
      session.proc?.notify("session/cancel", { sessionId: session.acpSessionId });
    };
    signal?.addEventListener("abort", onSignalAbort, { once: true });

    try {
      const result = await session.proc.request(
        "session/prompt",
        {
          sessionId: session.acpSessionId,
          prompt: [{ type: "text", text: wirePrompt }],
        },
        PROMPT_TIMEOUT_MS,
        signal,
      );
      const stopReason = asString(result?.stopReason) || "end_turn";
      draft.stopReason = stopReason;
      draft.endedAt = Date.now();
      draft.outcome = cancelled || stopReason === "cancelled" ? "stopped" : "completed";
      const totalTokens = asNumber(result?.usage?.totalTokens);
      if (totalTokens !== undefined) session.contextTokens = totalTokens;
      flush(true);
      return {
        ok: true,
        stopped: draft.outcome === "stopped",
        assistantText,
        postedViaMcp,
        markFinalPosted: () => {
          for (let i = draft.items.length - 1; i >= 0; i -= 1) {
            if (draft.items[i].type === "message" && !draft.items[i].posted) {
              draft.items[i].posted = true;
              break;
            }
          }
          flush(true);
        },
      };
    } catch (error) {
      const msg = errorMessage(error);
      draft.endedAt = Date.now();
      draft.outcome = cancelled || signal?.aborted ? "stopped" : "error";
      if (draft.outcome === "error") {
        draft.error = msg.slice(0, 2000);
        draft.items.push({
          id: `${turnId}:err:${itemSeq++}`,
          at: draft.endedAt,
          type: "status",
          text: msg,
        });
      }
      flush(true);
      if (draft.outcome === "stopped") {
        return { ok: true, stopped: true, assistantText, postedViaMcp };
      }
      throw error;
    } finally {
      signal?.removeEventListener("abort", onSignalAbort);
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      session.activeTurnHandler = null;
      session.activeCancel = null;
      session.busy = false;
      session.lastAt = Date.now();
      this.notify();
    }
  }

  async run(delivery) {
    if (this.disposed) return;
    const config = normalizeConfig(this.spec, delivery.config);
    const conversation = await this.kit.conversation(delivery, config.scope);
    if (!conversation) {
      delivery.ignored?.();
      return;
    }

    const { agent, signal } = delivery;
    const convMeta = {
      key: conversation.key,
      channelId: conversation.channel,
      root: conversation.root,
      where: conversation.where,
      standalone: false,
    };

    delivery.acknowledged?.();

    const turnPromise = this.enqueue(agent.key, conversation.key, async () => {
      if (this.disposed || signal.aborted || !delivery.current()) {
        return { ok: true, stopped: true };
      }

      let session = null;
      try {
        const routePick = delivery.route ? await delivery.route() : undefined;
        if (delivery.route && !routePick) {
          return { ok: true, stopped: true };
        }

        const desiredModel = routePick?.model || delivery.model || config.model;
        const desiredEffort = routePick?.effort || delivery.effort || config.effort;

        const sysPrompt = await this.kit.systemPrompt(delivery, {
          scope: config.scope,
          cwd: "/workspace",
          instructions: config.instructions,
          tools: this.spec.httpMcp,
          conversation,
        });

        const mapKey = this.sessionMapKey(agent.key, conversation.key);
        session = this.sessions.get(mapKey);
        const desiredSig = JSON.stringify({
          image: config.image,
          authVolume: config.authVolume,
          envFile: config.envFile,
          memoryLimit: config.memoryLimit,
          cpuLimit: config.cpuLimit,
          scope: config.scope,
        });

        let isNewSession = false;
        if (
          !session ||
          session.proc?.closed ||
          session.configSignature !== desiredSig ||
          session.systemPrompt !== sysPrompt
        ) {
          if (session) {
            await this.closeSession(agent.key, conversation.key);
          }
          session = await this.startSession({
            agent,
            config,
            conversation,
            convKey: conversation.key,
            sysPrompt,
            standalone: false,
          });
          this.sessions.set(mapKey, session);
          isNewSession = true;
        }

        await this.applyTurnOptions(session, desiredModel, desiredEffort);

        const prompt = await this.kit.turnPrompt(delivery, conversation, {
          cursor: session.cursor,
        });

        if (this.disposed || signal.aborted || !delivery.current()) {
          prompt.restore();
          return { ok: true, stopped: true };
        }

        delivery.accepted?.();

        const triggeringEventIds =
          delivery.trigger?.type === "mention" && delivery.trigger.event?.id
            ? [delivery.trigger.event.id]
            : [];

        const res = await this.executePrompt({
          session,
          agent,
          convMeta,
          promptText: prompt.text,
          systemPrompt: sysPrompt,
          isNewSession,
          triggeringEventIds,
          source: delivery.trigger?.type || "mention",
          step: delivery.step,
          signal,
          onInterruptReady: (stopFn) => delivery.interruptible?.(stopFn),
        });
        session.cursor = prompt.cursor;
        if (!res.stopped && !res.postedViaMcp && res.assistantText.trim()) {
          await this.kit.reply(agent, conversation, res.assistantText.trim());
          res.markFinalPosted?.();
        }
        return { ok: true, ...(res.stopped ? { stopped: true } : {}) };
      } catch (error) {
        const msg = errorMessage(error);
        if (session?.proc?.closed) {
          await this.closeSession(agent.key, conversation.key);
        }
        if (!signal.aborted && !this.disposed) {
          await this.kit
            .reply(agent, conversation, `${this.spec.title} error: ${msg}`, {
              notifyOwner: true,
            })
            .catch(() => undefined);
        }
        return { ok: false, error: msg };
      }
    });

    delivery.workingUntil(turnPromise);
  }

  async runOnce(turn) {
    if (this.disposed || turn.signal.aborted) {
      return { ok: true };
    }
    const text = await turn.prompt();
    if (!text) return { ok: true };

    const { delivery, key, signal } = turn;
    const { agent } = delivery;
    const config = normalizeConfig(this.spec, delivery.config);
    const convKey = `standalone/${key}`;
    const convMeta = {
      key: convKey,
      channelId: "",
      where: key,
      standalone: true,
    };

    let session = null;
    try {
      const sysPrompt = await this.kit.systemPrompt(delivery, {
        scope: config.scope,
        cwd: "/workspace",
        instructions: config.instructions,
        tools: this.spec.httpMcp,
      });
      session = await this.startSession({
        agent,
        config,
        conversation: undefined,
        convKey,
        sysPrompt,
        standalone: true,
      });
      this.sessions.set(this.sessionMapKey(agent.key, convKey), session);
      await this.applyTurnOptions(session, config.model, config.effort);
      const promptText = this.kit.standalonePrompt(agent, text);
      await this.executePrompt({
        session,
        agent,
        convMeta,
        promptText,
        systemPrompt: sysPrompt,
        isNewSession: true,
        triggeringEventIds: [],
        source: key,
        step: delivery.step,
        signal,
      });
      return { ok: true };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    } finally {
      if (session) {
        await this.closeSession(agent.key, convKey);
      }
    }
  }
}

function registerSandboxHarness(ctx, spec, HivepodIcon) {
  const React = ctx.react;
  const h = React.createElement;
  const runtime = new SandboxRuntime(ctx, spec);

  ctx.effect(() => () => {
    void runtime.dispose();
  }, `${spec.typeId} runtime`);

  function useRuntimeState() {
    const [, setTick] = React.useState(0);
    React.useEffect(() => runtime.subscribe(() => setTick((n) => n + 1)), []);
  }

  function useModelCatalog(configInput) {
    const [models, setModels] = React.useState(() => runtime.getCachedModels());
    const [loading, setLoading] = React.useState(false);

    const refresh = React.useCallback(
      async (force = false) => {
        setLoading(true);
        try {
          const next = await runtime.discoverModels(configInput, force);
          setModels(next);
        } finally {
          setLoading(false);
        }
      },
      [configInput?.image, configInput?.authVolume],
    );

    React.useEffect(() => {
      let alive = true;
      runtime.discoverModels(configInput, false).then((next) => {
        if (alive) setModels(next);
      });
      return () => {
        alive = false;
      };
    }, [configInput?.image, configInput?.authVolume]);

    return { models, loading, refresh };
  }

  const selectStyle = {
    width: "100%",
    padding: "6px 10px",
    borderRadius: "8px",
    border: "1px solid var(--color-border, rgba(128,128,128,0.3))",
    background: "var(--color-surface, transparent)",
    color: "inherit",
    fontSize: "0.875rem",
  };

  const textareaStyle = {
    ...selectStyle,
    minHeight: "96px",
    resize: "vertical",
    fontFamily: "inherit",
    lineHeight: 1.45,
  };

  async function copyText(text) {
    if (ctx.host.writeClipboardText) {
      await ctx.host.writeClipboardText(text);
    } else if (globalThis.navigator?.clipboard?.writeText) {
      await globalThis.navigator.clipboard.writeText(text);
    }
  }

  function AccountLoginCard({
    config,
    targetHomeVol,
    targetWorkspaceVol,
    seedVolume,
    disabled,
    onSignedIn,
  }) {
    const ui = ctx.reflect.get("ui");
    const loginSpec = spec.login;
    const [status, setStatus] = React.useState("checking");
    const [phase, setPhase] = React.useState("idle");
    const [authUrl, setAuthUrl] = React.useState("");
    const [deviceCode, setDeviceCode] = React.useState("");
    const [codeInput, setCodeInput] = React.useState("");
    const [copiedKey, setCopiedKey] = React.useState("");
    const [error, setError] = React.useState("");
    const [notice, setNotice] = React.useState("");
    const loginRef = React.useRef(null);

    const checkStatus = React.useCallback(async () => {
      setStatus("checking");
      try {
        const direct = await runtime.checkVolumeAuth(config.image, targetHomeVol);
        if (direct) {
          setStatus("signed-in");
          return;
        }
        if (seedVolume && seedVolume !== targetHomeVol) {
          const seeded = await runtime.checkVolumeAuth(config.image, seedVolume);
          if (seeded) {
            setStatus("seeded");
            return;
          }
        }
        setStatus("signed-out");
      } catch {
        setStatus("signed-out");
      }
    }, [config.image, targetHomeVol, seedVolume]);

    React.useEffect(() => {
      void checkStatus();
      return () => {
        if (loginRef.current) {
          void loginRef.current.cancel();
          loginRef.current = null;
        }
      };
    }, [checkStatus]);

    const btn = (label, onClick, opts = {}) =>
      ui?.Button
        ? h(ui.Button, { type: "button", size: "sm", onClick, ...opts }, label)
        : h("button", { type: "button", onClick, ...opts }, label);

    const handleCopy = async (key, text) => {
      try {
        await copyText(text);
        setCopiedKey(key);
        setTimeout(() => setCopiedKey((cur) => (cur === key ? "" : cur)), 2000);
      } catch {
        setError("Could not copy to clipboard.");
      }
    };

    const beginLogin = async () => {
      setError("");
      setNotice("");
      setAuthUrl("");
      setDeviceCode("");
      setCodeInput("");
      setPhase("starting");
      try {
        const session = await runtime.startInteractiveLogin(
          config,
          targetHomeVol,
          targetWorkspaceVol,
        );
        loginRef.current = session;
        session.done.then(async (res) => {
          if (loginRef.current === session) loginRef.current = null;
          if (res.ok) {
            setPhase("done");
            setAuthUrl("");
            setDeviceCode("");
            setCodeInput("");
            setStatus("signed-in");
            setNotice(`Signed in to ${spec.shortLabel}.`);
            await onSignedIn?.(targetHomeVol);
          } else if (!res.cancelled) {
            setPhase("idle");
            setAuthUrl("");
            setDeviceCode("");
            setError(res.error || "Sign-in did not complete.");
          }
        });
        const info = await session.infoPromise;
        setAuthUrl(info.url);
        setDeviceCode(info.deviceCode || "");
        setPhase("awaiting");
      } catch (err) {
        setPhase("idle");
        setError(errorMessage(err));
      }
    };

    const submitCode = async () => {
      if (!loginRef.current) return;
      const value = codeInput.trim();
      if (!value) {
        setError("Paste the authorization code first.");
        return;
      }
      setError("");
      setPhase("submitting");
      try {
        await loginRef.current.submitCode(value);
      } catch (err) {
        setPhase("awaiting");
        setError(errorMessage(err));
      }
    };

    const cancelLogin = async () => {
      const current = loginRef.current;
      loginRef.current = null;
      setPhase("idle");
      setAuthUrl("");
      setDeviceCode("");
      setCodeInput("");
      setError("");
      if (current) await current.cancel();
    };

    const signOut = async () => {
      setError("");
      setNotice("");
      await runtime.logoutVolume(config.image, targetHomeVol);
      await checkStatus();
      await onSignedIn?.(targetHomeVol);
    };

    const statusText =
      status === "checking"
        ? "Checking sign-in…"
        : status === "signed-in"
          ? `Signed in (${targetHomeVol})`
          : status === "seeded"
            ? `Ready via ${seedVolume}`
            : spec.authOptional
              ? "Ready (free models) · Optional login"
              : "Not signed in";

    const cliCmd = `./buzzctl login ${targetHomeVol.replace(/_home$/, "")}`;

    return h(
      "div",
      {
        className: "ui-card",
        style: {
          padding: "var(--space-3, 12px)",
          display: "grid",
          gap: "var(--space-2, 8px)",
        },
      },
      h(
        "div",
        {
          style: {
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "8px",
            flexWrap: "wrap",
          },
        },
        h("strong", { style: { fontSize: "0.875rem" } }, `${spec.shortLabel} Account`),
        h("span", { style: { fontSize: "0.75rem", opacity: 0.8 } }, statusText),
      ),
      error &&
        h(
          "p",
          {
            role: "alert",
            style: {
              color: "var(--color-danger, #e5534b)",
              fontSize: "0.8rem",
              margin: 0,
              whiteSpace: "pre-wrap",
            },
          },
          error,
        ),
      notice &&
        h(
          "p",
          { role: "status", style: { fontSize: "0.8rem", opacity: 0.9, margin: 0 } },
          notice,
        ),
      loginSpec.mode === "terminal"
        ? h(
            "div",
            { style: { display: "grid", gap: "6px" } },
            h("p", { style: { fontSize: "0.8rem", margin: 0, opacity: 0.85 } }, loginSpec.hint),
            h(
              "div",
              { style: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } },
              h(
                "code",
                {
                  style: {
                    fontSize: "0.78rem",
                    padding: "4px 8px",
                    borderRadius: "6px",
                    background: "rgba(128,128,128,0.15)",
                  },
                },
                cliCmd,
              ),
              btn(copiedKey === "cli" ? "Copied!" : "Copy command", () =>
                void handleCopy("cli", cliCmd),
              ),
              btn("Recheck", () => void checkStatus()),
              status === "signed-in" && btn("Sign out", () => void signOut(), { disabled }),
            ),
          )
        : phase === "idle" || phase === "done"
          ? h(
              "div",
              { style: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" } },
              btn(
                status === "signed-in" ? loginSpec.reauthLabel : loginSpec.buttonLabel,
                () => void beginLogin(),
                { variant: status === "signed-out" ? "prominent" : undefined, disabled },
              ),
              status === "signed-in" && btn("Sign out", () => void signOut(), { disabled }),
            )
          : phase === "starting"
            ? h(
                "div",
                { style: { display: "flex", gap: "8px", alignItems: "center" } },
                h(
                  "span",
                  { style: { fontSize: "0.8rem", opacity: 0.8 } },
                  `Starting ${spec.shortLabel} sign-in…`,
                ),
                btn("Cancel", () => void cancelLogin()),
              )
            : h(
                "div",
                { style: { display: "grid", gap: "8px" } },
                h(
                  "p",
                  { style: { fontSize: "0.8rem", margin: 0, opacity: 0.85 } },
                  loginSpec.hint,
                ),
                h(
                  "div",
                  { style: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" } },
                  h(
                    "a",
                    {
                      href: authUrl,
                      target: "_blank",
                      rel: "noreferrer",
                      style: {
                        fontSize: "0.85rem",
                        fontWeight: 500,
                        textDecoration: "underline",
                      },
                    },
                    loginSpec.linkLabel,
                  ),
                  btn(copiedKey === "url" ? "Copied!" : "Copy link", () =>
                    void handleCopy("url", authUrl),
                  ),
                ),
                loginSpec.mode === "device-code"
                  ? h(
                      "div",
                      { style: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } },
                      h(
                        "code",
                        {
                          style: {
                            fontSize: "1rem",
                            fontWeight: 700,
                            letterSpacing: "0.08em",
                            padding: "6px 10px",
                            borderRadius: "6px",
                            background: "rgba(128,128,128,0.18)",
                          },
                        },
                        deviceCode,
                      ),
                      btn(copiedKey === "code" ? "Copied!" : "Copy code", () =>
                        void handleCopy("code", deviceCode),
                      ),
                      h(
                        "span",
                        { style: { fontSize: "0.78rem", opacity: 0.75 } },
                        "Waiting for browser approval…",
                      ),
                      btn("Cancel", () => void cancelLogin()),
                    )
                  : h(
                      React.Fragment,
                      null,
                      h("input", {
                        type: "text",
                        value: codeInput,
                        disabled: phase === "submitting",
                        placeholder: loginSpec.placeholder,
                        style: selectStyle,
                        onChange: (e) => setCodeInput(e.target.value),
                        onKeyDown: (e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void submitCode();
                          }
                        },
                      }),
                      h(
                        "div",
                        { style: { display: "flex", gap: "8px", alignItems: "center" } },
                        btn(
                          phase === "submitting" ? "Completing sign-in…" : "Complete sign-in",
                          () => void submitCode(),
                          {
                            variant: "prominent",
                            disabled: phase === "submitting" || !codeInput.trim(),
                          },
                        ),
                        btn("Cancel", () => void cancelLogin(), {
                          disabled: phase === "submitting",
                        }),
                      ),
                    ),
              ),
    );
  }

  function CreateModel({ config, onChange, onReadyChange, disabled }) {
    const current = normalizeConfig(spec, config);
    const { models, loading, refresh } = useModelCatalog(current);
    const ui = ctx.reflect.get("ui");

    React.useEffect(() => {
      onReadyChange?.(true);
    }, [onReadyChange]);

    return h(
      "div",
      { style: { display: "flex", alignItems: "center", gap: "8px", width: "100%" } },
      h(
        "select",
        {
          "aria-label": `${spec.shortLabel} model`,
          value: current.model,
          disabled,
          style: { ...selectStyle, flex: 1 },
          onChange: (e) => onChange({ ...current, model: e.target.value, effort: "" }),
        },
        h("option", { value: "" }, `Default (${models.current || spec.shortLabel})`),
        ...models.models.map((m) => h("option", { key: m.id, value: m.id }, m.label)),
      ),
      ui?.Button
        ? h(
            ui.Button,
            {
              type: "button",
              size: "sm",
              disabled: disabled || loading,
              onClick: () => void refresh(true),
            },
            loading ? "…" : "Refresh",
          )
        : h(
            "button",
            {
              type: "button",
              disabled: disabled || loading,
              onClick: () => void refresh(true),
            },
            loading ? "…" : "Refresh",
          ),
    );
  }

  function CreateThinking({ config, onChange, disabled }) {
    const current = normalizeConfig(spec, config);
    const { models } = useModelCatalog(current);
    const selectedId = current.model || models.current;
    const modelObj = models.models.find((m) => m.id === selectedId);
    const efforts = modelObj?.efforts?.length ? modelObj.efforts : DEFAULT_EFFORTS;

    return h(
      "select",
      {
        "aria-label": "Thinking level",
        value: current.effort,
        disabled,
        style: selectStyle,
        onChange: (e) => onChange({ ...current, effort: e.target.value }),
      },
      h("option", { value: "" }, "Default"),
      ...efforts.map((e) => h("option", { key: e.id, value: e.id }, e.label)),
    );
  }

  function Create({ config, onChange, disabled }) {
    const current = normalizeConfig(spec, config);
    const ui = ctx.reflect.get("ui");
    const [volumes, setVolumes] = React.useState([]);

    const reloadVolumes = React.useCallback(async () => {
      const list = await runtime.listDockerVolumes();
      setVolumes(list);
    }, []);

    React.useEffect(() => {
      void reloadVolumes();
    }, [reloadVolumes]);

    const wrapField = (label, description, child) =>
      ui?.Field
        ? h(ui.Field, { label, description }, child)
        : h(
            "label",
            { style: { display: "grid", gap: "4px", fontSize: "0.875rem" } },
            h("span", { style: { fontWeight: 500 } }, label),
            child,
            description &&
              h("span", { style: { opacity: 0.7, fontSize: "0.75rem" } }, description),
          );

    const authVolumes = [
      ...new Set([
        ...(current.authVolume ? [current.authVolume] : []),
        ...volumes.filter((v) => v.endsWith("_home")),
      ]),
    ];
    const loginVolume = current.authVolume || `${spec.volPrefix}-shared_home`;

    return h(
      "div",
      { style: { display: "grid", gap: "var(--space-3, 12px)" } },
      wrapField(
        "Instructions",
        "Optional persona or working rules appended to the agent's system prompt.",
        h("textarea", {
          value: current.instructions,
          disabled,
          placeholder: "Help me plan my week and prioritize tasks.",
          style: textareaStyle,
          onChange: (e) => onChange({ ...current, instructions: e.target.value }),
        }),
      ),
      h(AccountLoginCard, {
        config: current,
        targetHomeVol: loginVolume,
        disabled,
        onSignedIn: async (vol) => {
          await reloadVolumes();
          if (current.authVolume !== vol) {
            onChange({ ...current, authVolume: vol });
          }
          await runtime.discoverModels({ ...current, authVolume: vol }, true);
        },
      }),
      wrapField(
        "Sandbox Auth Volume",
        `Docker volume to copy existing ${spec.shortLabel} credentials from on first launch.`,
        h(
          "select",
          {
            value: current.authVolume,
            disabled,
            style: selectStyle,
            onChange: (e) => onChange({ ...current, authVolume: e.target.value }),
          },
          h("option", { value: "" }, "None (sign in per agent later)"),
          ...authVolumes.map((v) => h("option", { key: v, value: v }, v)),
        ),
      ),
    );
  }

  function FallbackTranscript({ transcript, working }) {
    if (!transcript || !transcript.turns.length) {
      return h(
        "p",
        { style: { opacity: 0.7, fontSize: "0.875rem" } },
        "No turns recorded for this conversation yet.",
      );
    }
    return h(
      "div",
      { style: { display: "grid", gap: "12px" } },
      ...transcript.turns.map((turn) =>
        h(
          "div",
          {
            key: turn.turnId,
            className: "ui-card",
            style: { padding: "12px", display: "grid", gap: "8px" },
          },
          h(
            "div",
            { style: { fontSize: "0.75rem", opacity: 0.7 } },
            `${formatTime(turn.startedAt)}${turn.config?.length ? ` · ${turn.config.join(" · ")}` : ""}${working && !turn.endedAt ? " · Working…" : ""}`,
          ),
          ...turn.items.map((item) => {
            if (item.type === "thought") {
              return h(
                "details",
                { key: item.id, open: !turn.endedAt },
                h("summary", { style: { cursor: "pointer", opacity: 0.8 } }, "Thinking"),
                h(
                  "pre",
                  { style: { whiteSpace: "pre-wrap", fontSize: "0.8rem", margin: "6px 0 0" } },
                  item.text,
                ),
              );
            }
            if (item.type === "tool") {
              return h(
                "details",
                { key: item.id },
                h("summary", { style: { cursor: "pointer" } }, `${item.title} (${item.status})`),
                item.input &&
                  h("pre", { style: { whiteSpace: "pre-wrap", fontSize: "0.75rem" } }, item.input),
                item.output &&
                  h("pre", { style: { whiteSpace: "pre-wrap", fontSize: "0.75rem" } }, item.output),
              );
            }
            if (item.type === "prompt" || item.type === "message" || item.type === "status") {
              return h(
                "div",
                { key: item.id, style: { whiteSpace: "pre-wrap", fontSize: "0.875rem" } },
                h(
                  "strong",
                  null,
                  item.type === "prompt"
                    ? "Prompt: "
                    : item.type === "status"
                      ? "Status: "
                      : "Reply: ",
                ),
                item.text,
              );
            }
            return null;
          }),
        ),
      ),
    );
  }

  function ActivityTab({ agent, conversation, initialTranscript }) {
    useRuntimeState();
    const ui = ctx.reflect.get("ui");
    const TranscriptPanel = ctx.agents.ui?.Transcript;
    const savedConfig = normalizeConfig(spec, agent.config);

    const hereKey = conversation
      ? savedConfig.scope === "channel" || !conversation.rootId
        ? conversation.channelId
        : `${conversation.channelId}/${conversation.rootId}`
      : null;

    const [selectedKey, setSelectedKey] = React.useState(hereKey);
    const handledOpening = React.useRef(null);

    React.useEffect(() => {
      if (hereKey) setSelectedKey(hereKey);
    }, [hereKey]);

    React.useEffect(() => {
      if (initialTranscript && handledOpening.current !== initialTranscript.opening) {
        handledOpening.current = initialTranscript.opening;
        if (hereKey) setSelectedKey(hereKey);
        initialTranscript.done();
      }
    }, [initialTranscript, hereKey]);

    const conversations = runtime.transcripts.listConversations(agent.key);
    const activeKey = selectedKey || hereKey || conversations[0]?.key || null;
    const activeConv = conversations.find((c) => c.key === activeKey);
    const working = activeKey ? runtime.isWorking(agent.key, activeKey) : false;

    const readTranscript = React.useCallback(async () => {
      if (!activeKey) return undefined;
      return runtime.transcripts.getTranscript(agent.key, activeKey);
    }, [agent.key, activeKey, runtime.transcripts.revision]);

    const readLatest = React.useCallback(async () => {
      if (!activeKey) return undefined;
      return runtime.transcripts.getTranscript(agent.key, activeKey)?.turns;
    }, [agent.key, activeKey, runtime.transcripts.revision]);

    const btn = (label, onClick, opts = {}) =>
      ui?.Button
        ? h(ui.Button, { type: "button", size: "sm", onClick, ...opts }, label)
        : h("button", { type: "button", onClick, ...opts }, label);

    return h(
      "div",
      { style: { display: "grid", gap: "var(--space-3, 12px)" } },
      conversations.length > 0 &&
        h(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" } },
          h(
            "select",
            {
              "aria-label": "Conversation",
              value: activeKey || "",
              style: { ...selectStyle, flex: 1, minWidth: "180px" },
              onChange: (e) => setSelectedKey(e.target.value),
            },
            ...(hereKey && !conversations.some((c) => c.key === hereKey)
              ? [h("option", { key: hereKey, value: hereKey }, "Current conversation")]
              : []),
            ...conversations.map((c) => {
              const live = runtime.isWorking(agent.key, c.key);
              const label = `${c.where || c.key}${c.root ? ` · ${c.root.slice(0, 8)}` : ""}${live ? " (Working)" : ""}${c.at ? ` · ${formatTime(c.at)}` : ""}`;
              return h("option", { key: c.key, value: c.key }, label);
            }),
          ),
          activeKey &&
            btn("Reset session", () => {
              void runtime.closeSession(agent.key, activeKey);
            }),
          activeKey &&
            activeConv &&
            btn("Clear log", () => {
              runtime.transcripts.clearConversation(agent.key, activeKey);
            }),
        ),
      !activeKey
        ? h(
            "p",
            { style: { opacity: 0.7, fontSize: "0.875rem", margin: 0 } },
            `No activity yet. Mention this agent in a channel or Solo chat to start a ${spec.shortLabel} sandbox session.`,
          )
        : TranscriptPanel
          ? h(TranscriptPanel, {
              agent,
              read: readTranscript,
              readLatest,
              readKey: `${agent.key}\u0000${activeKey}`,
              readAgain: String(runtime.transcripts.revision),
              working,
              reading: `Loading ${spec.shortLabel} sandbox transcript…`,
              failed: `Could not read ${spec.shortLabel} transcript`,
              missing: h(
                "p",
                { style: { opacity: 0.7, fontSize: "0.875rem", margin: 0 } },
                "No turns recorded for this conversation yet. Mention this agent to see live thinking, tool calls, and replies here.",
              ),
            })
          : h(FallbackTranscript, {
              transcript: runtime.transcripts.getTranscript(agent.key, activeKey),
              working,
            }),
    );
  }

  function SettingsTab({ agent, save, settingsHost, settingsContent }) {
    const ui = ctx.reflect.get("ui");
    const saved = normalizeConfig(spec, agent.config);
    const [draft, setDraft] = React.useState(saved);
    const [saving, setSaving] = React.useState(false);
    const [error, setError] = React.useState("");
    const [dockerInfo, setDockerInfo] = React.useState({
      checked: false,
      ok: false,
      version: null,
      images: [],
      volumes: [],
    });
    const { models, loading: loadingModels, refresh: refreshModels } = useModelCatalog(draft);
    const formId = React.useId();

    React.useEffect(() => {
      setDraft(normalizeConfig(spec, agent.config));
    }, [agent.key, JSON.stringify(agent.config)]);

    const refreshDocker = React.useCallback(async () => {
      const info = await runtime.checkDockerStatus();
      setDockerInfo({ checked: true, ...info });
    }, []);

    React.useEffect(() => {
      void refreshDocker();
    }, [refreshDocker]);

    const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
    const canSave = dirty || Boolean(settingsHost?.pendingSave);
    const selectedModelId = draft.model || models.current;
    const modelObj = models.models.find((m) => m.id === selectedModelId);
    const efforts = modelObj?.efforts?.length ? modelObj.efforts : DEFAULT_EFFORTS;
    const volumes = [
      ...new Set([
        ...(draft.authVolume ? [draft.authVolume] : []),
        ...dockerInfo.volumes.filter((v) => v.endsWith("_home")),
      ]),
    ];
    const imageReady = dockerInfo.images.includes(draft.image);
    const agentVols = runtime.volumesFor(agent);

    const wrapField = (label, description, child) =>
      ui?.Field
        ? h(ui.Field, { label, description }, child)
        : h(
            "label",
            { style: { display: "grid", gap: "4px", fontSize: "0.875rem" } },
            h("span", { style: { fontWeight: 500 } }, label),
            child,
            description &&
              h("span", { style: { opacity: 0.7, fontSize: "0.75rem" } }, description),
          );

    const onSubmit = async (e) => {
      e.preventDefault();
      setSaving(true);
      setError("");
      try {
        await save(normalizeConfig(spec, draft));
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setSaving(false);
      }
    };

    return h(
      "form",
      {
        id: formId,
        onSubmit,
        style: { display: "grid", gap: "var(--space-3, 14px)" },
      },
      error &&
        h(
          "p",
          { role: "alert", style: { color: "var(--color-danger, #e5534b)", margin: 0 } },
          error,
        ),
      settingsHost?.typeControl?.(dirty),
      wrapField(
        "Model",
        `Discovered from ${spec.shortLabel} ACP inside the Docker sandbox.`,
        h(
          "div",
          { style: { display: "flex", gap: "8px", alignItems: "center" } },
          h(
            "select",
            {
              value: draft.model,
              disabled: saving,
              style: { ...selectStyle, flex: 1 },
              onChange: (e) => setDraft({ ...draft, model: e.target.value, effort: "" }),
            },
            h("option", { value: "" }, `Default (${models.current || spec.shortLabel})`),
            ...models.models.map((m) => h("option", { key: m.id, value: m.id }, m.label)),
          ),
          ui?.Button
            ? h(
                ui.Button,
                {
                  type: "button",
                  size: "sm",
                  disabled: saving || loadingModels,
                  onClick: () => void refreshModels(true),
                },
                loadingModels ? "…" : "Refresh",
              )
            : h(
                "button",
                {
                  type: "button",
                  disabled: saving || loadingModels,
                  onClick: () => void refreshModels(true),
                },
                loadingModels ? "…" : "Refresh",
              ),
        ),
      ),
      wrapField(
        "Thinking level",
        `Controls ${spec.shortLabel} reasoning/thinking effort when supported by the model.`,
        h(
          "select",
          {
            value: draft.effort,
            disabled: saving,
            style: selectStyle,
            onChange: (e) => setDraft({ ...draft, effort: e.target.value }),
          },
          h("option", { value: "" }, "Default"),
          ...efforts.map((e) => h("option", { key: e.id, value: e.id }, e.label)),
        ),
      ),
      wrapField(
        "Instructions",
        "System instructions appended to Buzz's base prompt and core memory.",
        h("textarea", {
          value: draft.instructions,
          disabled: saving,
          style: textareaStyle,
          onChange: (e) => setDraft({ ...draft, instructions: e.target.value }),
        }),
      ),
      wrapField(
        "Session scope",
        `Choose whether each thread gets its own ${spec.shortLabel} session or shares one per channel.`,
        h(
          "select",
          {
            value: draft.scope,
            disabled: saving,
            style: selectStyle,
            onChange: (e) =>
              setDraft({
                ...draft,
                scope: e.target.value === "channel" ? "channel" : "thread",
              }),
          },
          h("option", { value: "thread" }, "One session per thread"),
          h("option", { value: "channel" }, "One session per channel"),
        ),
      ),
      h(AccountLoginCard, {
        config: draft,
        targetHomeVol: agentVols.homeVol,
        targetWorkspaceVol: agentVols.workspaceVol,
        seedVolume: draft.authVolume,
        disabled: saving,
        onSignedIn: async () => {
          await runtime.retireAgent(agent.key);
          await refreshDocker();
          await refreshModels(true);
        },
      }),
      h(
        "div",
        {
          className: "ui-card",
          style: {
            padding: "var(--space-3, 12px)",
            display: "grid",
            gap: "var(--space-2, 10px)",
          },
        },
        h(
          "div",
          { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
          h("strong", { style: { fontSize: "0.875rem" } }, "Docker Sandbox"),
          h(
            "span",
            { style: { fontSize: "0.75rem", opacity: 0.8 } },
            !dockerInfo.checked
              ? "Checking Docker…"
              : dockerInfo.ok
                ? `Docker ${dockerInfo.version} · ${imageReady ? "Image ready" : "Image not found"}`
                : "Docker daemon unreachable",
          ),
        ),
        wrapField(
          "Sandbox image",
          "Built from the buzz-agent Dockerfile (default: buzz-agent-sandbox:latest).",
          ui?.Input
            ? h(ui.Input, {
                value: draft.image,
                disabled: saving,
                onValueChange: (image) => setDraft({ ...draft, image }),
              })
            : h("input", {
                type: "text",
                value: draft.image,
                disabled: saving,
                style: selectStyle,
                onChange: (e) => setDraft({ ...draft, image: e.target.value }),
              }),
        ),
        wrapField(
          "Auth seed volume",
          `Existing Docker volume whose ${spec.shortLabel} credentials are copied into this agent's isolated home volume.`,
          h(
            "select",
            {
              value: draft.authVolume,
              disabled: saving,
              style: selectStyle,
              onChange: (e) => setDraft({ ...draft, authVolume: e.target.value }),
            },
            h("option", { value: "" }, "None"),
            ...volumes.map((v) => h("option", { key: v, value: v }, v)),
          ),
        ),
        wrapField(
          "Tools env file (optional)",
          "Absolute host path to a KEY=VALUE env file (mounted read-only at /etc/buzz/tools.env) for GH_TOKEN, AWS_*, SENTRY_AUTH_TOKEN, GRAFANA_URL/GRAFANA_SERVICE_ACCOUNT_TOKEN, ALCHEMY_ACCESS_KEY, etc. Unconfigured tools stay hidden from the agent.",
          ui?.Input
            ? h(ui.Input, {
                value: draft.envFile,
                disabled: saving,
                placeholder: "/path/to/agents/tools.env",
                onValueChange: (envFile) => setDraft({ ...draft, envFile }),
              })
            : h("input", {
                type: "text",
                value: draft.envFile,
                disabled: saving,
                placeholder: "/path/to/agents/tools.env",
                style: selectStyle,
                onChange: (e) => setDraft({ ...draft, envFile: e.target.value }),
              }),
        ),
        h(
          "div",
          { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" } },
          wrapField(
            "Memory limit",
            undefined,
            ui?.Input
              ? h(ui.Input, {
                  value: draft.memoryLimit,
                  disabled: saving,
                  onValueChange: (memoryLimit) => setDraft({ ...draft, memoryLimit }),
                })
              : h("input", {
                  type: "text",
                  value: draft.memoryLimit,
                  disabled: saving,
                  style: selectStyle,
                  onChange: (e) => setDraft({ ...draft, memoryLimit: e.target.value }),
                }),
          ),
          wrapField(
            "CPU limit",
            undefined,
            ui?.Input
              ? h(ui.Input, {
                  value: draft.cpuLimit,
                  disabled: saving,
                  onValueChange: (cpuLimit) => setDraft({ ...draft, cpuLimit }),
                })
              : h("input", {
                  type: "text",
                  value: draft.cpuLimit,
                  disabled: saving,
                  style: selectStyle,
                  onChange: (e) => setDraft({ ...draft, cpuLimit: e.target.value }),
                }),
          ),
        ),
        h(
          "p",
          { style: { fontSize: "0.75rem", opacity: 0.7, margin: 0 } },
          `Isolated volumes: ${agentVols.workspaceVol} (/workspace), ${agentVols.homeVol} (/home/agent).`,
        ),
      ),
      h(
        "div",
        { style: { display: "flex", gap: "8px", alignItems: "center" } },
        ui?.Button
          ? h(
              ui.Button,
              {
                type: "submit",
                variant: "prominent",
                disabled: !canSave || saving,
                loading: saving,
              },
              saving ? "Saving…" : "Save",
            )
          : h(
              "button",
              { type: "submit", disabled: !canSave || saving },
              saving ? "Saving…" : "Save",
            ),
        ui?.Button
          ? h(
              ui.Button,
              {
                type: "button",
                disabled: saving,
                onClick: () => void runtime.retireAgent(agent.key),
              },
              "Restart containers",
            )
          : h(
              "button",
              {
                type: "button",
                disabled: saving,
                onClick: () => void runtime.retireAgent(agent.key),
              },
              "Restart containers",
            ),
      ),
      settingsContent,
    );
  }

  ctx.agents.register({
    id: spec.typeId,
    title: spec.title,
    description: spec.description,
    icon: HivepodIcon,
    defaults: () => ({ config: { ...defaultConfigFor(spec) } }),
    carry: (raw) => {
      const cfg = normalizeConfig(spec, raw);
      return { instructions: cfg.instructions, scope: cfg.scope };
    },
    adopt: (carry, raw) => {
      const cfg = normalizeConfig(spec, raw);
      return {
        ...cfg,
        ...(typeof carry?.instructions === "string"
          ? { instructions: carry.instructions }
          : {}),
        ...(carry?.scope === "channel" || carry?.scope === "thread"
          ? { scope: carry.scope }
          : {}),
      };
    },
    summary: (agent) => {
      const cfg = normalizeConfig(spec, agent.config);
      const modelLabel =
        runtime.getCachedModels().models.find((m) => m.id === cfg.model)?.label ||
        cfg.model ||
        spec.shortLabel;
      const effortLabel = cfg.effort
        ? ` · ${cfg.effort.charAt(0).toUpperCase() + cfg.effort.slice(1)}`
        : "";
      return `${modelLabel}${effortLabel} · Docker`;
    },
    Create,
    CreateModel,
    createModelReportsReadiness: true,
    CreateThinking,
    tabs: [
      {
        id: "settings",
        title: "Settings",
        role: "settings",
        component: SettingsTab,
      },
      {
        id: "activity",
        title: "Activity",
        role: "activity",
        component: ActivityTab,
      },
    ],
    sessions: {
      list: (agentKey) => runtime.listAgentSessions(agentKey),
      subscribe: (listener) => runtime.subscribe(listener),
    },
    models: (agent) => runtime.discoverModels(agent.config, false),
    sessionControls: {
      scope: (agent) => normalizeConfig(spec, agent.config).scope,
      state: (agent, place) => {
        const cfg = normalizeConfig(spec, agent.config);
        const key =
          cfg.scope === "channel" || !place.root
            ? place.channelId
            : `${place.channelId}/${place.root}`;
        const live = runtime.getLiveSession(agent.key, key);
        if (!live) return "idle";
        return live.busy ? "active" : "idle";
      },
      run: async (agent, place, action) => {
        const cfg = normalizeConfig(spec, agent.config);
        const key =
          cfg.scope === "channel" || !place.root
            ? place.channelId
            : `${place.channelId}/${place.root}`;
        if (action === "interrupt") {
          const live = runtime.getLiveSession(agent.key, key);
          if (live?.activeCancel) await live.activeCancel();
          return;
        }
        if (action === "new" || action === "compact") {
          await runtime.closeSession(agent.key, key);
        }
      },
      subscribe: (listener) => runtime.subscribe(listener),
    },
    retire: (agentKey) => runtime.retireAgent(agentKey),
    run: (delivery) => runtime.run(delivery),
    runOnce: (turn) => runtime.runOnce(turn),
    timeoutMs: PROMPT_TIMEOUT_MS,
    resumes: true,
  });

  return runtime;
}

const STANDALONE_RUNTIMES = Object.freeze([
  ...RUNTIME_SPECS.map((s) => ({
    key: s.key,
    label: s.shortLabel,
    description: s.description,
    spec: s,
  })),
  {
    key: "buzz-agent",
    label: "Buzz Agent (built-in)",
    description: "Built-in buzz-agent + buzz-dev-mcp (configured via API key in Tools env file).",
    spec: null,
  },
]);

const RESPOND_TO_OPTIONS = Object.freeze([
  { id: "anyone", label: "Anyone in shared channels" },
  { id: "allowlist", label: "Allowlist (owner + listed pubkeys / npubs)" },
  { id: "owner-only", label: "Owner only" },
  { id: "nobody", label: "Nobody (paused)" },
]);

function standaloneSpecFor(runtimeKey) {
  return RUNTIME_SPECS.find((s) => s.key === runtimeKey) || null;
}

function defaultStandaloneConfig(runtimeKey = "antigravity") {
  const spec = standaloneSpecFor(runtimeKey);
  return Object.freeze({
    runtime: STANDALONE_RUNTIMES.some((r) => r.key === runtimeKey) ? runtimeKey : "antigravity",
    model: "",
    effort: "",
    instructions: "",
    scope: "thread",
    respondTo: "anyone",
    allowlist: "",
    image: "buzz-agent-sandbox:latest",
    authVolume: spec?.defaultAuthVolume || "",
    envFile: "",
    memoryLimit: "4g",
    cpuLimit: "2",
  });
}

function normalizeStandaloneConfig(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const runtimeKey =
    typeof input.runtime === "string" &&
    STANDALONE_RUNTIMES.some((r) => r.key === input.runtime.trim().toLowerCase())
      ? input.runtime.trim().toLowerCase()
      : "antigravity";
  const defaults = defaultStandaloneConfig(runtimeKey);
  const scope = input.scope === "channel" ? "channel" : "thread";
  const respondToRaw = typeof input.respondTo === "string" ? input.respondTo.trim().toLowerCase() : "";
  const respondTo = RESPOND_TO_OPTIONS.some((o) => o.id === respondToRaw)
    ? respondToRaw
    : defaults.respondTo;
  const allowlist = Array.isArray(input.allowlist)
    ? input.allowlist.map((s) => String(s || "").trim()).filter(Boolean).join("\n")
    : typeof input.allowlist === "string"
      ? input.allowlist
      : defaults.allowlist;
  return {
    runtime: runtimeKey,
    model: typeof input.model === "string" ? input.model.trim() : defaults.model,
    effort: typeof input.effort === "string" ? input.effort.trim() : defaults.effort,
    instructions:
      typeof input.instructions === "string" ? input.instructions : defaults.instructions,
    scope,
    respondTo,
    allowlist,
    image:
      typeof input.image === "string" && input.image.trim()
        ? input.image.trim()
        : defaults.image,
    authVolume:
      typeof input.authVolume === "string"
        ? input.authVolume.trim()
        : defaults.authVolume,
    envFile:
      typeof input.envFile === "string"
        ? input.envFile.trim()
        : defaults.envFile,
    memoryLimit:
      typeof input.memoryLimit === "string" && input.memoryLimit.trim()
        ? input.memoryLimit.trim()
        : defaults.memoryLimit,
    cpuLimit:
      typeof input.cpuLimit === "string" && input.cpuLimit.trim()
        ? input.cpuLimit.trim()
        : defaults.cpuLimit,
  };
}

class StandaloneManager {
  constructor(ctx, runtimesByKey) {
    this.ctx = ctx;
    this.host = ctx.host;
    this.runtimesByKey = runtimesByKey;
    this.listeners = new Set();
    this.summaryCache = readStorage(`${STORAGE_PREFIX}standalone:summaries`, {}) || {};
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify() {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        // Ignore.
      }
    }
  }

  namesFor(pubkey) {
    const slug = safeSlug(pubkey, 12);
    return {
      slug,
      containerName: `buzz-standalone-${slug}`,
      homeVol: `buzz-standalone-${slug}_home`,
      workspaceVol: `buzz-standalone-${slug}_workspace`,
    };
  }

  cacheSummary(pubkey, meta) {
    if (!pubkey || !meta) return;
    this.summaryCache[pubkey] = {
      runtime: meta.runtime || "antigravity",
      model: meta.model || "",
      effort: meta.effort || "",
      respondTo: meta.respondTo || "anyone",
      image: meta.image || "buzz-agent-sandbox:latest",
      envFile: meta.envFile || "",
      memoryLimit: meta.memoryLimit || "4g",
      cpuLimit: meta.cpuLimit || "2",
    };
    writeStorage(`${STORAGE_PREFIX}standalone:summaries`, this.summaryCache);
    this.notify();
  }

  deleteSummary(pubkey) {
    if (!pubkey || !(pubkey in this.summaryCache)) return;
    delete this.summaryCache[pubkey];
    writeStorage(`${STORAGE_PREFIX}standalone:summaries`, this.summaryCache);
    this.notify();
  }

  getSummary(pubkey) {
    return this.summaryCache[pubkey] || null;
  }

  defaultImageFor(pubkey) {
    return this.summaryCache[pubkey]?.image || "buzz-agent-sandbox:latest";
  }

  async execDocker(args, { stdin, timeoutMs = 30_000, signal } = {}) {
    if (!this.host.spawn) {
      throw new Error("Hivepod requires Buzz Desktop host process support.");
    }
    if (signal?.aborted) {
      throw new Error("Operation cancelled.");
    }
    let stdout = "";
    let stderr = "";
    const proc = await this.host.spawn("docker", {
      args,
      onStdout: (chunk) => {
        stdout += asString(chunk);
      },
      onStderr: (chunk) => {
        stderr += asString(chunk);
      },
    });
    const onAbort = () => {
      void proc.kill().catch(() => undefined);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => {
      void proc.kill().catch(() => undefined);
    }, timeoutMs);
    try {
      if (stdin !== undefined) {
        await proc.write(stdin);
      }
      const code = await proc.exited;
      return { code, stdout, stderr };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  async listDockerVolumes() {
    if (!this.host.runCommand) return [];
    const raw = await this.host.runCommand("docker-volumes");
    if (!raw) return [];
    return raw
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async checkDockerStatus() {
    const anyRt = this.runtimesByKey.values().next().value;
    if (anyRt) return anyRt.checkDockerStatus();
    return { ok: false, version: null, images: [], volumes: [] };
  }

  async ensureVolumesSeeded(pubkey, cfg, signal) {
    const { homeVol, workspaceVol } = this.namesFor(pubkey);
    const spec = standaloneSpecFor(cfg.runtime);
    const extraDirs = [
      "/dst/.config/buzz-sandbox",
      "/dst/.local/share/buzz-sandbox/transcripts",
      ...(spec?.initDirs || []),
    ];
    const chownPaths = [
      "/dst/.config",
      "/dst/.local",
      ...(spec?.chownPaths ? spec.chownPaths.split(/\s+/).filter(Boolean) : []),
    ];
    const uniqueChown = [...new Set(chownPaths)].join(" ");
    const scriptLines = [
      "set -e",
      "chown 1000:1000 /workspace /dst",
      `mkdir -p ${extraDirs.join(" ")}`,
    ];
    if (spec?.seedScript) {
      scriptLines.push("if [ -d /src ]; then", spec.seedScript, "fi");
    }
    scriptLines.push(`chown -R 1000:1000 ${uniqueChown}`);

    const args = [
      "run",
      "--rm",
      "--user",
      "0:0",
      "--network=none",
      "--cap-drop",
      "ALL",
      "--cap-add",
      "CHOWN",
      "--cap-add",
      "DAC_OVERRIDE",
      "--cap-add",
      "FOWNER",
      "--security-opt",
      "no-new-privileges:true",
      "-v",
      `${workspaceVol}:/workspace`,
      "-v",
      `${homeVol}:/dst`,
    ];
    if (cfg.authVolume) {
      const existing = await this.listDockerVolumes();
      if (existing.includes(cfg.authVolume)) {
        args.push("-v", `${cfg.authVolume}:/src:ro`);
      }
    }
    args.push("--entrypoint", "sh", cfg.image || "buzz-agent-sandbox:latest", "-c", scriptLines.join("\n"));

    const res = await this.execDocker(args, { timeoutMs: 20_000, signal });
    if (res.code !== 0) {
      throw new Error(
        `Failed to initialize sandbox volumes (exit ${res.code})${res.stderr.trim() ? `: ${res.stderr.trim()}` : ""}`,
      );
    }
  }

  async runCtl(pubkey, action, { payload, image, network = false, readOnly = false, timeoutMs = 25_000, signal } = {}) {
    const { containerName, homeVol } = this.namesFor(pubkey);
    const img = image || this.defaultImageFor(pubkey);
    const stdinStr = payload !== undefined ? `${JSON.stringify(payload)}\n` : undefined;

    // Fast path: docker exec into the already-running container (~15ms)
    const execArgs = ["exec"];
    if (stdinStr !== undefined) execArgs.push("-i");
    execArgs.push(containerName, "/usr/local/bin/buzz-standalone-ctl", action);
    const execRes = await this.execDocker(execArgs, { stdin: stdinStr, timeoutMs, signal });
    if (execRes.code === 0 && execRes.stdout.trim()) {
      return JSON.parse(execRes.stdout.trim());
    }

    // Fallback: one-shot helper container mounting the agent's home volume
    const runArgs = [
      "run",
      "--rm",
      ...(stdinStr !== undefined ? ["-i"] : []),
      ...(network ? [] : ["--network=none"]),
      "--user",
      "1000:1000",
      "--cap-drop",
      "ALL",
      "--security-opt",
      "no-new-privileges:true",
      "-v",
      `${homeVol}:/home/agent${readOnly ? ":ro" : ""}`,
      "--entrypoint",
      "/usr/local/bin/buzz-standalone-ctl",
      img,
      action,
    ];
    const runRes = await this.execDocker(runArgs, { stdin: stdinStr, timeoutMs, signal });
    if (runRes.code !== 0) {
      const msg = runRes.stderr.trim() || execRes.stderr.trim() || `exit ${runRes.code}`;
      throw new Error(`buzz-standalone-ctl ${action} failed: ${msg}`);
    }
    return runRes.stdout.trim() ? JSON.parse(runRes.stdout.trim()) : {};
  }

  async recreateAndStartContainer(pubkey, meta, signal) {
    const { slug, containerName, homeVol, workspaceVol } = this.namesFor(pubkey);
    const image = meta.image || this.defaultImageFor(pubkey);

    // Stop & remove any existing container with the same name
    await this.execDocker(["rm", "-f", containerName], { timeoutMs: 15_000, signal }).catch(
      () => undefined,
    );

    const isLoopback = /^wss?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test(
      asString(meta.community).trim(),
    );

    const args = [
      "run",
      "-d",
      "--restart",
      "unless-stopped",
      "--name",
      containerName,
      "--hostname",
      `buzz-${slug}`,
      "--init",
      ...(isLoopback ? ["--network=host"] : []),
      "--user",
      "1000:1000",
      "--workdir",
      "/workspace",
      "--read-only",
      "--cap-drop",
      "ALL",
      "--security-opt",
      "no-new-privileges:true",
      "--pids-limit",
      "512",
      "--memory",
      meta.memoryLimit || "4g",
      "--cpus",
      meta.cpuLimit || "2",
      "--tmpfs",
      "/tmp:rw,nosuid,nodev,size=1g",
      "-v",
      `${workspaceVol}:/workspace`,
      "-v",
      `${homeVol}:/home/agent`,
    ];

    if (meta.envFile && meta.envFile.startsWith("/") && !meta.envFile.includes(":")) {
      args.push("-v", `${meta.envFile}:/etc/buzz/tools.env:ro`);
    }

    args.push(
      "--label",
      "buzz.agent.managed=true",
      "--label",
      "buzz.agent.standalone=true",
      "--label",
      `buzz.agent.pubkey=${pubkey}`,
      "--label",
      `buzz.agent.name=${asString(meta.name || slug).replace(/[\r\n]/g, " ")}`,
      "--label",
      `buzz.agent.runtime=${meta.runtime || "antigravity"}`,
      image,
    );

    const res = await this.execDocker(args, { timeoutMs: 30_000, signal });
    if (res.code !== 0) {
      throw new Error(
        `Failed to start standalone container ${containerName} (exit ${res.code})${res.stderr.trim() ? `: ${res.stderr.trim()}` : ""}`,
      );
    }
    this.cacheSummary(pubkey, meta);
  }

  async provision({ name, picture, community, config, signal }) {
    const cfg = normalizeStandaloneConfig(config);
    const keyRes = await this.execDocker(
      [
        "run",
        "--rm",
        "--network=none",
        "--user",
        "1000:1000",
        "--cap-drop",
        "ALL",
        "--security-opt",
        "no-new-privileges:true",
        "--entrypoint",
        "/usr/local/bin/buzz-standalone-ctl",
        cfg.image,
        "keygen",
      ],
      { timeoutMs: 20_000, signal },
    );
    if (keyRes.code !== 0 || !keyRes.stdout.trim()) {
      throw new Error(
        `Failed to generate agent keypair in ${cfg.image} (have you rebuilt the image with './buzzctl build'?): ${keyRes.stderr.trim() || `exit ${keyRes.code}`}`,
      );
    }
    const { privkey_hex: privkeyHex, pubkey } = JSON.parse(keyRes.stdout.trim());
    if (!pubkey || !/^[0-9a-f]{64}$/.test(pubkey)) {
      throw new Error("buzz-standalone-ctl keygen returned an invalid pubkey");
    }

    await this.ensureVolumesSeeded(pubkey, cfg, signal);
    const meta = await this.runCtl(pubkey, "init-agent", {
      image: cfg.image,
      payload: {
        privkey_hex: privkeyHex,
        pubkey,
        name,
        ...(picture ? { picture } : {}),
        community,
        config: cfg,
      },
      signal,
    });
    this.cacheSummary(pubkey, meta);
    return { pubkey, ...(picture ? { picture } : {}) };
  }

  async activate({ pubkey, name, community, auth, config, signal }) {
    let existing = {};
    try {
      existing = await this.getConfig(pubkey, signal);
    } catch {
      // Fresh volume or retry before init.
    }
    const cfg = normalizeStandaloneConfig(config !== undefined ? { ...existing, ...config } : existing);
    await this.ensureVolumesSeeded(pubkey, cfg, signal);

    const updated = await this.runCtl(pubkey, "set-config", {
      image: cfg.image,
      payload: {
        ...cfg,
        name,
        community,
        auth,
      },
      signal,
    });

    await this.runCtl(pubkey, "publish-profile", {
      image: cfg.image,
      network: true,
      payload: { name, community },
      timeoutMs: 25_000,
      signal,
    });

    await this.recreateAndStartContainer(pubkey, updated, signal);
  }

  async profile({ pubkey, community, name, picture, signal }) {
    await this.runCtl(pubkey, "publish-profile", {
      network: true,
      payload: {
        name,
        picture: picture || "",
        community,
      },
      timeoutMs: 25_000,
      signal,
    });
  }

  async getInstructions({ pubkey, signal }) {
    const res = await this.runCtl(pubkey, "get-instructions", { readOnly: true, signal });
    return asString(res?.instructions);
  }

  async setInstructions({ pubkey, instructions, signal }) {
    await this.runCtl(pubkey, "set-instructions", {
      payload: { instructions: asString(instructions) },
      signal,
    });
    const { containerName } = this.namesFor(pubkey);
    const status = await this.getContainerStatus(pubkey, signal);
    if (status.running) {
      await this.execDocker(["restart", containerName], { timeoutMs: 20_000, signal });
    }
  }

  async remove({ pubkey, signal }) {
    const { containerName, workspaceVol, homeVol } = this.namesFor(pubkey);
    await this.execDocker(["rm", "-f", containerName], { timeoutMs: 20_000, signal }).catch(
      () => undefined,
    );
    await this.execDocker(["volume", "rm", "-f", workspaceVol, homeVol], {
      timeoutMs: 20_000,
      signal,
    }).catch(() => undefined);
    this.deleteSummary(pubkey);
  }

  async getConfig(pubkey, signal) {
    const meta = await this.runCtl(pubkey, "get-config", { readOnly: true, signal });
    this.cacheSummary(pubkey, meta);
    return meta;
  }

  async saveAndRestart(agent, draft, signal) {
    const cfg = normalizeStandaloneConfig(draft);
    await this.ensureVolumesSeeded(agent.pubkey, cfg, signal);
    const updated = await this.runCtl(agent.pubkey, "set-config", {
      image: cfg.image,
      payload: {
        ...cfg,
        name: agent.name,
        community: agent.relay,
      },
      signal,
    });
    await this.recreateAndStartContainer(agent.pubkey, updated, signal);
    return updated;
  }

  async getContainerStatus(pubkey, signal) {
    const { containerName } = this.namesFor(pubkey);
    const res = await this.execDocker(
      [
        "inspect",
        "--format",
        "{{.State.Status}}|{{.State.Running}}|{{.State.StartedAt}}|{{.RestartCount}}",
        containerName,
      ],
      { timeoutMs: 8_000, signal },
    );
    if (res.code !== 0 || !res.stdout.trim()) {
      return { exists: false, status: "missing", running: false, startedAt: "", restartCount: 0 };
    }
    const [status, runningRaw, startedAt, restartsRaw] = res.stdout.trim().split("|");
    return {
      exists: true,
      status: status || "unknown",
      running: runningRaw === "true",
      startedAt: startedAt || "",
      restartCount: Number(restartsRaw) || 0,
    };
  }

  async stopContainer(pubkey, signal) {
    const { containerName } = this.namesFor(pubkey);
    await this.execDocker(["stop", containerName], { timeoutMs: 20_000, signal });
  }

  async restartContainer(pubkey, signal) {
    const meta = await this.getConfig(pubkey, signal);
    await this.recreateAndStartContainer(pubkey, meta, signal);
  }

  async getContainerLogs(pubkey, tail = 80, signal) {
    const { containerName } = this.namesFor(pubkey);
    const res = await this.execDocker(["logs", "--tail", String(tail), containerName], {
      timeoutMs: 10_000,
      signal,
    });
    return `${res.stdout}${res.stderr}`.trim();
  }

  async listTranscripts(pubkey, signal) {
    const res = await this.runCtl(pubkey, "transcripts-list", {
      readOnly: true,
      timeoutMs: 12_000,
      signal,
    });
    return Array.isArray(res?.conversations) ? res.conversations : [];
  }

  async readTranscript(pubkey, convKey, signal) {
    if (!convKey) return undefined;
    const res = await this.runCtl(pubkey, "transcripts-read", {
      readOnly: true,
      payload: { key: convKey },
      timeoutMs: 12_000,
      signal,
    });
    return res?.transcript || undefined;
  }

  async clearTranscript(pubkey, convKey, signal) {
    await this.runCtl(pubkey, "transcripts-clear", {
      payload: convKey ? { key: convKey } : { all: true },
      timeoutMs: 12_000,
      signal,
    });
  }
}

function registerStandaloneHarness(ctx, runtimesByKey, HivepodIcon) {
  const React = ctx.react;
  const h = React.createElement;
  const manager = new StandaloneManager(ctx, runtimesByKey);

  const selectStyle = {
    width: "100%",
    padding: "6px 10px",
    borderRadius: "8px",
    border: "1px solid var(--color-border, rgba(128,128,128,0.3))",
    background: "var(--color-surface, transparent)",
    color: "inherit",
    fontSize: "0.875rem",
  };

  const textareaStyle = {
    ...selectStyle,
    minHeight: "96px",
    resize: "vertical",
    fontFamily: "inherit",
    lineHeight: 1.45,
  };

  async function copyText(text) {
    if (ctx.host.writeClipboardText) {
      await ctx.host.writeClipboardText(text);
    } else if (globalThis.navigator?.clipboard?.writeText) {
      await globalThis.navigator.clipboard.writeText(text);
    }
  }

  function useStandaloneModels(runtimeKey, configInput) {
    const rt = runtimesByKey.get(runtimeKey) || null;
    const [models, setModels] = React.useState(() =>
      rt ? rt.getCachedModels() : { current: "", models: [] },
    );
    const [loading, setLoading] = React.useState(false);

    const refresh = React.useCallback(
      async (force = false) => {
        if (!rt) {
          setModels({ current: "", models: [] });
          return;
        }
        setLoading(true);
        try {
          const next = await rt.discoverModels(configInput, force);
          setModels(next);
        } finally {
          setLoading(false);
        }
      },
      [rt, configInput?.image, configInput?.authVolume],
    );

    React.useEffect(() => {
      if (!rt) {
        setModels({ current: "", models: [] });
        return;
      }
      setModels(rt.getCachedModels());
      let alive = true;
      rt.discoverModels(configInput, false).then((next) => {
        if (alive) setModels(next);
      });
      return () => {
        alive = false;
      };
    }, [rt, configInput?.image, configInput?.authVolume]);

    return { models, loading, refresh };
  }

  function StandaloneLoginCard({
    runtimeKey,
    config,
    targetHomeVol,
    targetWorkspaceVol,
    seedVolume,
    disabled,
    onSignedIn,
  }) {
    const ui = ctx.reflect.get("ui");
    const spec = standaloneSpecFor(runtimeKey);
    const rt = runtimesByKey.get(runtimeKey);
    const [status, setStatus] = React.useState("checking");
    const [phase, setPhase] = React.useState("idle");
    const [authUrl, setAuthUrl] = React.useState("");
    const [deviceCode, setDeviceCode] = React.useState("");
    const [codeInput, setCodeInput] = React.useState("");
    const [copiedKey, setCopiedKey] = React.useState("");
    const [error, setError] = React.useState("");
    const [notice, setNotice] = React.useState("");
    const loginRef = React.useRef(null);

    const checkStatus = React.useCallback(async () => {
      if (!rt || !spec) {
        setStatus("none");
        return;
      }
      setStatus("checking");
      try {
        const direct = await rt.checkVolumeAuth(config.image, targetHomeVol);
        if (direct) {
          setStatus("signed-in");
          return;
        }
        if (seedVolume && seedVolume !== targetHomeVol) {
          const seeded = await rt.checkVolumeAuth(config.image, seedVolume);
          if (seeded) {
            setStatus("seeded");
            return;
          }
        }
        setStatus("signed-out");
      } catch {
        setStatus("signed-out");
      }
    }, [rt, spec, config.image, targetHomeVol, seedVolume]);

    React.useEffect(() => {
      void checkStatus();
      return () => {
        if (loginRef.current) {
          void loginRef.current.cancel();
          loginRef.current = null;
        }
      };
    }, [checkStatus]);

    if (!spec || !rt) {
      return h(
        "div",
        { className: "ui-card", style: { padding: "12px", fontSize: "0.82rem", opacity: 0.85 } },
        "Built-in buzz-agent uses provider API keys (ANTHROPIC_API_KEY, OPENAI_API_KEY, or OPENROUTER_API_KEY) supplied via your Tools env file.",
      );
    }

    const loginSpec = spec.login;
    const btn = (label, onClick, opts = {}) =>
      ui?.Button
        ? h(ui.Button, { type: "button", size: "sm", onClick, ...opts }, label)
        : h("button", { type: "button", onClick, ...opts }, label);

    const handleCopy = async (key, text) => {
      try {
        await copyText(text);
        setCopiedKey(key);
        setTimeout(() => setCopiedKey((cur) => (cur === key ? "" : cur)), 2000);
      } catch {
        setError("Could not copy to clipboard.");
      }
    };

    const beginLogin = async () => {
      setError("");
      setNotice("");
      setAuthUrl("");
      setDeviceCode("");
      setCodeInput("");
      setPhase("starting");
      try {
        const session = await rt.startInteractiveLogin(config, targetHomeVol, targetWorkspaceVol);
        loginRef.current = session;
        session.done.then(async (res) => {
          if (loginRef.current === session) loginRef.current = null;
          if (res.ok) {
            setPhase("done");
            setAuthUrl("");
            setDeviceCode("");
            setCodeInput("");
            setStatus("signed-in");
            setNotice(`Signed in to ${spec.shortLabel}.`);
            await onSignedIn?.(targetHomeVol);
          } else if (!res.cancelled) {
            setPhase("idle");
            setError(res.error || "Sign-in did not complete.");
          } else {
            setPhase("idle");
          }
        });
        const info = await session.infoPromise;
        setAuthUrl(info.url);
        setDeviceCode(info.deviceCode || "");
        setPhase("awaiting");
        if (ctx.host.openExternal) {
          await ctx.host.openExternal(info.url).catch(() => undefined);
        }
      } catch (err) {
        setPhase("idle");
        setError(errorMessage(err));
      }
    };

    const submitCode = async () => {
      if (!loginRef.current) return;
      setError("");
      setPhase("submitting");
      try {
        await loginRef.current.submitCode(codeInput);
      } catch (err) {
        setPhase("awaiting");
        setError(errorMessage(err));
      }
    };

    const cancelLogin = async () => {
      const active = loginRef.current;
      loginRef.current = null;
      setPhase("idle");
      setAuthUrl("");
      setDeviceCode("");
      setCodeInput("");
      if (active) await active.cancel();
    };

    const statusBadge =
      status === "checking"
        ? "Checking sign-in…"
        : status === "signed-in"
          ? "Signed in"
          : status === "seeded"
            ? `Using auth from ${seedVolume}`
            : spec.authOptional
              ? "Free tier ready (optional sign-in)"
              : "Not signed in";

    const terminalCmd = `./buzzctl login ${targetHomeVol.replace(/_home$/, "")}`;

    return h(
      "div",
      {
        className: "ui-card",
        style: {
          padding: "var(--space-3, 12px)",
          display: "grid",
          gap: "var(--space-2, 8px)",
        },
      },
      h(
        "div",
        { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" } },
        h("strong", { style: { fontSize: "0.875rem" } }, `${spec.shortLabel} Account`),
        h("span", { style: { fontSize: "0.75rem", opacity: 0.8 } }, statusBadge),
      ),
      error &&
        h("p", { role: "alert", style: { color: "var(--color-danger, #e5534b)", fontSize: "0.8rem", margin: 0 } }, error),
      notice &&
        h("p", { style: { color: "var(--color-success, #3fb950)", fontSize: "0.8rem", margin: 0 } }, notice),
      loginSpec.mode === "terminal"
        ? h(
            "div",
            { style: { display: "grid", gap: "6px" } },
            h("p", { style: { fontSize: "0.78rem", opacity: 0.8, margin: 0 } }, loginSpec.hint),
            h(
              "div",
              { style: { display: "flex", gap: "6px", alignItems: "center" } },
              h(
                "code",
                {
                  style: {
                    flex: 1,
                    fontSize: "0.75rem",
                    padding: "4px 8px",
                    borderRadius: "6px",
                    background: "rgba(128,128,128,0.15)",
                    overflowX: "auto",
                  },
                },
                terminalCmd,
              ),
              btn(copiedKey === "cmd" ? "Copied!" : "Copy", () => void handleCopy("cmd", terminalCmd)),
            ),
          )
        : phase === "idle" || phase === "done"
          ? h(
              "div",
              { style: { display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" } },
              btn(
                status === "signed-in" ? loginSpec.reauthLabel : loginSpec.buttonLabel,
                () => void beginLogin(),
                { variant: status === "signed-in" ? undefined : "prominent", disabled },
              ),
              status === "signed-in" &&
                btn("Sign out", async () => {
                  setError("");
                  setNotice("");
                  await rt.logoutVolume(config.image, targetHomeVol);
                  setStatus("signed-out");
                  setNotice(`Signed out of ${spec.shortLabel}.`);
                }, { disabled }),
            )
          : phase === "starting"
            ? h(
                "div",
                { style: { display: "flex", gap: "8px", alignItems: "center" } },
                h("span", { style: { fontSize: "0.8rem", opacity: 0.8 } }, "Starting sign-in flow…"),
                btn("Cancel", () => void cancelLogin()),
              )
            : h(
                "div",
                { style: { display: "grid", gap: "8px" } },
                h("p", { style: { fontSize: "0.78rem", opacity: 0.85, margin: 0 } }, loginSpec.hint),
                authUrl &&
                  h(
                    "div",
                    { style: { display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" } },
                    btn(loginSpec.linkLabel, () => {
                      if (ctx.host.openExternal) void ctx.host.openExternal(authUrl);
                      else globalThis.open?.(authUrl, "_blank", "noopener");
                    }, { variant: "prominent" }),
                    btn(copiedKey === "url" ? "Copied link!" : "Copy link", () => void handleCopy("url", authUrl)),
                  ),
                loginSpec.mode === "device-code"
                  ? h(
                      "div",
                      { style: { display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" } },
                      h(
                        "code",
                        {
                          style: {
                            fontSize: "1rem",
                            fontWeight: 700,
                            letterSpacing: "0.08em",
                            padding: "4px 10px",
                            borderRadius: "6px",
                            background: "rgba(128,128,128,0.18)",
                          },
                        },
                        deviceCode,
                      ),
                      btn(copiedKey === "code" ? "Copied!" : "Copy code", () => void handleCopy("code", deviceCode)),
                      h("span", { style: { fontSize: "0.78rem", opacity: 0.75 } }, "Waiting for browser approval…"),
                      btn("Cancel", () => void cancelLogin()),
                    )
                  : h(
                      React.Fragment,
                      null,
                      h("input", {
                        type: "text",
                        value: codeInput,
                        disabled: phase === "submitting",
                        placeholder: loginSpec.placeholder,
                        style: selectStyle,
                        onChange: (e) => setCodeInput(e.target.value),
                        onKeyDown: (e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void submitCode();
                          }
                        },
                      }),
                      h(
                        "div",
                        { style: { display: "flex", gap: "8px", alignItems: "center" } },
                        btn(
                          phase === "submitting" ? "Completing sign-in…" : "Complete sign-in",
                          () => void submitCode(),
                          { variant: "prominent", disabled: phase === "submitting" || !codeInput.trim() },
                        ),
                        btn("Cancel", () => void cancelLogin(), { disabled: phase === "submitting" }),
                      ),
                    ),
              ),
    );
  }

  function CreateModel({ config, onChange, onReadyChange, disabled }) {
    const current = normalizeStandaloneConfig(config);
    const { models, loading, refresh } = useStandaloneModels(current.runtime, current);
    const ui = ctx.reflect.get("ui");

    React.useEffect(() => {
      onReadyChange?.(true);
    }, [onReadyChange]);

    return h(
      "div",
      { style: { display: "flex", alignItems: "center", gap: "8px", width: "100%" } },
      h(
        "select",
        {
          "aria-label": "Sandbox model",
          value: current.model,
          disabled,
          style: { ...selectStyle, flex: 1 },
          onChange: (e) => onChange({ ...current, model: e.target.value, effort: "" }),
        },
        h("option", { value: "" }, `Default (${models.current || current.runtime})`),
        ...models.models.map((m) => h("option", { key: m.id, value: m.id }, m.label)),
      ),
      ui?.Button
        ? h(
            ui.Button,
            {
              type: "button",
              size: "sm",
              disabled: disabled || loading,
              onClick: () => void refresh(true),
            },
            loading ? "…" : "Refresh",
          )
        : h(
            "button",
            {
              type: "button",
              disabled: disabled || loading,
              onClick: () => void refresh(true),
            },
            loading ? "…" : "Refresh",
          ),
    );
  }

  function CreateThinking({ config, onChange, disabled }) {
    const current = normalizeStandaloneConfig(config);
    const { models } = useStandaloneModels(current.runtime, current);
    const selectedId = current.model || models.current;
    const modelObj = models.models.find((m) => m.id === selectedId);
    const efforts = modelObj?.efforts?.length ? modelObj.efforts : DEFAULT_EFFORTS;

    return h(
      "select",
      {
        "aria-label": "Thinking level",
        value: current.effort,
        disabled,
        style: selectStyle,
        onChange: (e) => onChange({ ...current, effort: e.target.value }),
      },
      h("option", { value: "" }, "Default"),
      ...efforts.map((e) => h("option", { key: e.id, value: e.id }, e.label)),
    );
  }

  function CreateConfiguration({
    config,
    onChange,
    disabled,
    harnessControl,
    rowsOnly,
    showEffort = true,
    onReadyChange,
  }) {
    const current = normalizeStandaloneConfig(config);
    const { models, loading, refresh } = useStandaloneModels(current.runtime, current);
    const ui = ctx.reflect.get("ui");

    React.useEffect(() => {
      onReadyChange?.(true);
    }, [onReadyChange]);

    const selectedId = current.model || models.current;
    const modelObj = models.models.find((m) => m.id === selectedId);
    const efforts = modelObj?.efforts?.length ? modelObj.efforts : DEFAULT_EFFORTS;

    const wrapField = (label, child) =>
      ui?.Field
        ? h(ui.Field, { label }, child)
        : h(
            "label",
            { style: { display: "grid", gap: "4px", fontSize: "0.875rem" } },
            h("span", { style: { fontWeight: 500 } }, label),
            child,
          );

    const rows = h(
      React.Fragment,
      null,
      harnessControl,
      wrapField(
        "Runtime",
        h(
          "select",
          {
            "aria-label": "Standalone runtime",
            value: current.runtime,
            disabled,
            style: selectStyle,
            onChange: (e) => {
              const nextRuntime = e.target.value;
              const nextSpec = standaloneSpecFor(nextRuntime);
              onChange({
                ...current,
                runtime: nextRuntime,
                model: "",
                effort: "",
                authVolume: nextSpec?.defaultAuthVolume || "",
              });
            },
          },
          ...STANDALONE_RUNTIMES.map((r) => h("option", { key: r.key, value: r.key }, r.label)),
        ),
      ),
      wrapField(
        "Model",
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "8px", width: "100%" } },
          h(
            "select",
            {
              "aria-label": "Sandbox model",
              value: current.model,
              disabled,
              style: { ...selectStyle, flex: 1 },
              onChange: (e) => onChange({ ...current, model: e.target.value, effort: "" }),
            },
            h("option", { value: "" }, `Default (${models.current || current.runtime})`),
            ...models.models.map((m) => h("option", { key: m.id, value: m.id }, m.label)),
          ),
          ui?.Button
            ? h(
                ui.Button,
                {
                  type: "button",
                  size: "sm",
                  disabled: disabled || loading,
                  onClick: () => void refresh(true),
                },
                loading ? "…" : "Refresh",
              )
            : h(
                "button",
                {
                  type: "button",
                  disabled: disabled || loading,
                  onClick: () => void refresh(true),
                },
                loading ? "…" : "Refresh",
              ),
        ),
      ),
      showEffort &&
        wrapField(
          "Thinking",
          h(
            "select",
            {
              "aria-label": "Thinking level",
              value: current.effort,
              disabled,
              style: selectStyle,
              onChange: (e) => onChange({ ...current, effort: e.target.value }),
            },
            h("option", { value: "" }, "Default"),
            ...efforts.map((e) => h("option", { key: e.id, value: e.id }, e.label)),
          ),
        ),
      wrapField(
        "Who can talk to this agent",
        h(
          "select",
          {
            "aria-label": "Who can talk to this agent",
            value: current.respondTo,
            disabled,
            style: selectStyle,
            onChange: (e) => onChange({ ...current, respondTo: e.target.value }),
          },
          ...RESPOND_TO_OPTIONS.map((o) => h("option", { key: o.id, value: o.id }, o.label)),
        ),
      ),
      current.respondTo === "allowlist" &&
        wrapField(
          "Allowed pubkeys / npubs",
          h("textarea", {
            value: current.allowlist,
            disabled,
            placeholder: "npub1...\n64-char hex pubkey",
            style: { ...textareaStyle, minHeight: "72px", fontFamily: "monospace", fontSize: "0.8rem" },
            onChange: (e) => onChange({ ...current, allowlist: e.target.value }),
          }),
        ),
    );

    if (rowsOnly) return rows;
    return h("div", { style: { display: "grid", gap: "var(--space-3, 12px)" } }, rows);
  }

  function Create({ config, onChange, disabled }) {
    const current = normalizeStandaloneConfig(config);
    const ui = ctx.reflect.get("ui");
    const [volumes, setVolumes] = React.useState([]);

    const reloadVolumes = React.useCallback(async () => {
      const list = await manager.listDockerVolumes();
      setVolumes(list);
    }, []);

    React.useEffect(() => {
      void reloadVolumes();
    }, [reloadVolumes]);

    const wrapField = (label, description, child) =>
      ui?.Field
        ? h(ui.Field, { label, description }, child)
        : h(
            "label",
            { style: { display: "grid", gap: "4px", fontSize: "0.875rem" } },
            h("span", { style: { fontWeight: 500 } }, label),
            child,
            description &&
              h("span", { style: { opacity: 0.7, fontSize: "0.75rem" } }, description),
          );

    const authVolumes = [
      ...new Set([
        ...(current.authVolume ? [current.authVolume] : []),
        ...volumes.filter((v) => v.endsWith("_home")),
      ]),
    ];
    const spec = standaloneSpecFor(current.runtime);
    const loginVolume =
      current.authVolume || (spec ? `${spec.volPrefix}-shared_home` : "buzz-standalone-shared_home");

    return h(
      "div",
      { style: { display: "grid", gap: "var(--space-3, 12px)" } },
      wrapField(
        "Instructions",
        "System prompt saved at /home/agent/.config/buzz-sandbox/system-prompt.md.",
        h("textarea", {
          value: current.instructions,
          disabled,
          placeholder: "Describe this agent's role, repositories, and guardrails.",
          style: textareaStyle,
          onChange: (e) => onChange({ ...current, instructions: e.target.value }),
        }),
      ),
      h(StandaloneLoginCard, {
        runtimeKey: current.runtime,
        config: current,
        targetHomeVol: loginVolume,
        disabled,
        onSignedIn: async (vol) => {
          await reloadVolumes();
          if (current.authVolume !== vol) {
            onChange({ ...current, authVolume: vol });
          }
        },
      }),
      wrapField(
        "Sandbox Auth Volume",
        "Optional Docker volume to copy existing runtime credentials from on first launch.",
        h(
          "select",
          {
            value: current.authVolume,
            disabled,
            style: selectStyle,
            onChange: (e) => onChange({ ...current, authVolume: e.target.value }),
          },
          h("option", { value: "" }, "None (sign in per agent later)"),
          ...authVolumes.map((v) => h("option", { key: v, value: v }, v)),
        ),
      ),
      wrapField(
        "Tools env file (optional)",
        "Absolute host path to a KEY=VALUE env file (mounted read-only at /etc/buzz/tools.env) for GH_TOKEN, AWS_*, SENTRY_AUTH_TOKEN, GRAFANA_*, ALCHEMY_ACCESS_KEY, etc.",
        h("input", {
          type: "text",
          value: current.envFile,
          disabled,
          placeholder: "/path/to/agents/tools.env",
          style: selectStyle,
          onChange: (e) => onChange({ ...current, envFile: e.target.value }),
        }),
      ),
    );
  }

  function FallbackStandaloneTranscript({ transcript, working }) {
    if (!transcript || !transcript.turns?.length) {
      return h(
        "p",
        { style: { opacity: 0.7, fontSize: "0.875rem" } },
        "No turns recorded for this conversation yet.",
      );
    }
    return h(
      "div",
      { style: { display: "grid", gap: "12px" } },
      ...transcript.turns.map((turn) =>
        h(
          "div",
          {
            key: turn.turnId,
            className: "ui-card",
            style: { padding: "12px", display: "grid", gap: "8px" },
          },
          h(
            "div",
            { style: { fontSize: "0.75rem", opacity: 0.7 } },
            `${formatTime(turn.startedAt)}${turn.config?.length ? ` · ${turn.config.join(" · ")}` : ""}${working && !turn.endedAt ? " · Working…" : ""}`,
          ),
          ...(turn.items || []).map((item) => {
            if (item.type === "thought") {
              return h(
                "details",
                { key: item.id, open: !turn.endedAt },
                h("summary", { style: { cursor: "pointer", opacity: 0.8 } }, "Thinking"),
                h(
                  "pre",
                  { style: { whiteSpace: "pre-wrap", fontSize: "0.8rem", margin: "6px 0 0" } },
                  item.text,
                ),
              );
            }
            if (item.type === "tool") {
              return h(
                "details",
                { key: item.id },
                h("summary", { style: { cursor: "pointer" } }, `${item.title} (${item.status})`),
                item.input &&
                  h("pre", { style: { whiteSpace: "pre-wrap", fontSize: "0.75rem" } }, item.input),
                item.output &&
                  h("pre", { style: { whiteSpace: "pre-wrap", fontSize: "0.75rem" } }, item.output),
              );
            }
            if (item.type === "prompt" || item.type === "message" || item.type === "status") {
              return h(
                "div",
                { key: item.id, style: { whiteSpace: "pre-wrap", fontSize: "0.875rem" } },
                h(
                  "strong",
                  null,
                  item.type === "prompt"
                    ? `${item.author ? `${item.author}: ` : "Prompt: "}`
                    : item.type === "status"
                      ? "Status: "
                      : "Reply: ",
                ),
                item.text,
              );
            }
            return null;
          }),
        ),
      ),
    );
  }

  function StandaloneActivityTab({ agent, conversation, initialTranscript }) {
    const ui = ctx.reflect.get("ui");
    const TranscriptPanel = ctx.agents.ui?.Transcript;
    const [conversations, setConversations] = React.useState([]);
    const [selectedKey, setSelectedKey] = React.useState("");
    const [revision, setRevision] = React.useState(0);
    const [loadingList, setLoadingList] = React.useState(true);
    const [error, setError] = React.useState("");
    const [showLogs, setShowLogs] = React.useState(false);
    const [logsText, setLogsText] = React.useState("");
    const [loadingLogs, setLoadingLogs] = React.useState(false);
    const [fallbackData, setFallbackData] = React.useState(undefined);
    const handledOpening = React.useRef(null);

    const loadList = React.useCallback(async () => {
      try {
        const list = await manager.listTranscripts(agent.pubkey);
        setConversations(list);
        setError("");
        setRevision((r) => r + 1);
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setLoadingList(false);
      }
    }, [agent.pubkey]);

    React.useEffect(() => {
      setLoadingList(true);
      void loadList();
      const timer = setInterval(() => {
        void loadList();
      }, 2500);
      return () => clearInterval(timer);
    }, [loadList]);

    const matchedFromContext = React.useMemo(() => {
      if (!conversation || !conversations.length) return "";
      if (conversation.rootId) {
        const exactThread = conversations.find(
          (c) =>
            c.key === `${conversation.channelId}/${conversation.rootId}` ||
            (c.channelId === conversation.channelId && c.root === conversation.rootId),
        );
        if (exactThread) return exactThread.key;
      }
      const sameChannel = conversations.find(
        (c) => c.key === conversation.channelId || c.channelId === conversation.channelId,
      );
      return sameChannel ? sameChannel.key : "";
    }, [conversation, conversations]);

    React.useEffect(() => {
      if (initialTranscript && handledOpening.current !== initialTranscript.opening) {
        if (!loadingList) {
          handledOpening.current = initialTranscript.opening;
          if (matchedFromContext) setSelectedKey(matchedFromContext);
          initialTranscript.done();
        }
      }
    }, [initialTranscript, loadingList, matchedFromContext]);

    const activeKey =
      (selectedKey && conversations.some((c) => c.key === selectedKey) ? selectedKey : "") ||
      matchedFromContext ||
      conversations[0]?.key ||
      "";
    const activeConv = conversations.find((c) => c.key === activeKey);
    const working = Boolean(activeConv?.working);

    const readTranscript = React.useCallback(async () => {
      if (!activeKey) return undefined;
      return manager.readTranscript(agent.pubkey, activeKey);
    }, [agent.pubkey, activeKey, revision]);

    const readLatest = React.useCallback(async () => {
      if (!activeKey) return undefined;
      const t = await manager.readTranscript(agent.pubkey, activeKey);
      return t?.turns;
    }, [agent.pubkey, activeKey, revision]);

    React.useEffect(() => {
      if (TranscriptPanel || !activeKey) return;
      let alive = true;
      void manager
        .readTranscript(agent.pubkey, activeKey)
        .then((t) => {
          if (alive) setFallbackData(t);
        })
        .catch(() => undefined);
      return () => {
        alive = false;
      };
    }, [TranscriptPanel, agent.pubkey, activeKey, revision]);

    const loadLogs = React.useCallback(async () => {
      setLoadingLogs(true);
      try {
        const txt = await manager.getContainerLogs(agent.pubkey, 100);
        setLogsText(txt || "(no logs yet)");
      } catch (err) {
        setLogsText(`Could not read container logs: ${errorMessage(err)}`);
      } finally {
        setLoadingLogs(false);
      }
    }, [agent.pubkey]);

    const btn = (label, onClick, opts = {}) =>
      ui?.Button
        ? h(ui.Button, { type: "button", size: "sm", onClick, ...opts }, label)
        : h("button", { type: "button", onClick, ...opts }, label);

    return h(
      "div",
      { style: { display: "grid", gap: "var(--space-3, 12px)" } },
      error &&
        h(
          "p",
          { role: "alert", style: { color: "var(--color-danger, #e5534b)", fontSize: "0.8rem", margin: 0 } },
          error,
        ),
      h(
        "div",
        { style: { display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" } },
        conversations.length > 0 &&
          h(
            "select",
            {
              "aria-label": "Conversation",
              value: activeKey,
              style: { ...selectStyle, flex: 1, minWidth: "180px" },
              onChange: (e) => setSelectedKey(e.target.value),
            },
            ...conversations.map((c) => {
              const label = `${c.where || c.key}${c.root ? ` · ${c.root.slice(0, 8)}` : ""}${c.working ? " (Working)" : ""}${c.at ? ` · ${formatTime(c.at)}` : ""} (${c.turnCount})`;
              return h("option", { key: c.key, value: c.key }, label);
            }),
          ),
        btn("Refresh", () => void loadList()),
        activeKey &&
          btn("Clear log", async () => {
            await manager.clearTranscript(agent.pubkey, activeKey);
            await loadList();
          }),
        btn(showLogs ? "Hide logs" : "Container logs", () => {
          const next = !showLogs;
          setShowLogs(next);
          if (next) void loadLogs();
        }),
      ),
      showLogs &&
        h(
          "div",
          { className: "ui-card", style: { padding: "10px", display: "grid", gap: "6px" } },
          h(
            "div",
            { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
            h("strong", { style: { fontSize: "0.8rem" } }, `Logs (${manager.namesFor(agent.pubkey).containerName})`),
            btn(loadingLogs ? "Loading…" : "Reload logs", () => void loadLogs(), { disabled: loadingLogs }),
          ),
          h(
            "pre",
            {
              style: {
                margin: 0,
                maxHeight: "260px",
                overflow: "auto",
                fontSize: "0.72rem",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
              },
            },
            logsText || "Loading…",
          ),
        ),
      !activeKey
        ? h(
            "p",
            { style: { opacity: 0.7, fontSize: "0.875rem", margin: 0 } },
            loadingList
              ? "Loading standalone sandbox transcripts…"
              : "No recorded turns yet. Mention this agent (or have a teammate mention it in a shared channel) — all turns are persisted in its Docker volume even when Buzz Desktop is closed.",
          )
        : TranscriptPanel
          ? h(TranscriptPanel, {
              agent,
              read: readTranscript,
              readLatest,
              readKey: `standalone:${agent.pubkey}\u0000${activeKey}`,
              readAgain: String(revision),
              working,
              reading: "Loading standalone sandbox transcript…",
              failed: "Could not read standalone sandbox transcript",
              missing: h(
                "p",
                { style: { opacity: 0.7, fontSize: "0.875rem", margin: 0 } },
                "No turns recorded for this conversation yet.",
              ),
            })
          : h(FallbackStandaloneTranscript, {
              transcript: fallbackData,
              working,
            }),
    );
  }

  function StandaloneSettingsTab({ agent, settingsHost, settingsContent }) {
    const ui = ctx.reflect.get("ui");
    const [saved, setSaved] = React.useState(() => defaultStandaloneConfig());
    const [draft, setDraft] = React.useState(() => defaultStandaloneConfig());
    const [loaded, setLoaded] = React.useState(false);
    const [saving, setSaving] = React.useState(false);
    const [busyAction, setBusyAction] = React.useState(false);
    const [error, setError] = React.useState("");
    const [notice, setNotice] = React.useState("");
    const [containerStatus, setContainerStatus] = React.useState({
      exists: false,
      status: "checking",
      running: false,
      startedAt: "",
      restartCount: 0,
    });
    const [dockerInfo, setDockerInfo] = React.useState({
      checked: false,
      ok: false,
      version: null,
      images: [],
      volumes: [],
    });
    const { models, loading: loadingModels, refresh: refreshModels } = useStandaloneModels(
      draft.runtime,
      draft,
    );
    const names = manager.namesFor(agent.pubkey);

    const refreshState = React.useCallback(async () => {
      const [info, cStatus] = await Promise.all([
        manager.checkDockerStatus(),
        manager.getContainerStatus(agent.pubkey).catch(() => ({
          exists: false,
          status: "unknown",
          running: false,
          startedAt: "",
          restartCount: 0,
        })),
      ]);
      setDockerInfo({ checked: true, ...info });
      setContainerStatus(cStatus);
    }, [agent.pubkey]);

    React.useEffect(() => {
      let alive = true;
      setLoaded(false);
      setError("");
      setNotice("");
      void Promise.all([
        manager.getConfig(agent.pubkey).then((meta) => {
          if (!alive) return;
          const norm = normalizeStandaloneConfig(meta);
          setSaved(norm);
          setDraft(norm);
          setLoaded(true);
        }),
        refreshState(),
      ]).catch((err) => {
        if (alive) {
          setError(errorMessage(err));
          setLoaded(true);
        }
      });
      return () => {
        alive = false;
      };
    }, [agent.pubkey, refreshState]);

    const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
    const selectedModelId = draft.model || models.current;
    const modelObj = models.models.find((m) => m.id === selectedModelId);
    const efforts = modelObj?.efforts?.length ? modelObj.efforts : DEFAULT_EFFORTS;
    const volumes = [
      ...new Set([
        ...(draft.authVolume ? [draft.authVolume] : []),
        ...dockerInfo.volumes.filter((v) => v.endsWith("_home")),
      ]),
    ];
    const imageReady = dockerInfo.images.includes(draft.image);

    const wrapField = (label, description, child) =>
      ui?.Field
        ? h(ui.Field, { label, description }, child)
        : h(
            "label",
            { style: { display: "grid", gap: "4px", fontSize: "0.875rem" } },
            h("span", { style: { fontWeight: 500 } }, label),
            child,
            description &&
              h("span", { style: { opacity: 0.7, fontSize: "0.75rem" } }, description),
          );

    const btn = (label, onClick, opts = {}) =>
      ui?.Button
        ? h(ui.Button, { type: "button", size: "sm", onClick, ...opts }, label)
        : h("button", { type: "button", onClick, ...opts }, label);

    const onSubmit = async (e) => {
      e.preventDefault();
      setSaving(true);
      setError("");
      setNotice("");
      try {
        const updated = await manager.saveAndRestart(agent, draft);
        const norm = normalizeStandaloneConfig(updated);
        setSaved(norm);
        setDraft(norm);
        setNotice("Saved settings and restarted standalone container.");
        await refreshState();
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setSaving(false);
      }
    };

    const handleContainerAction = async (action) => {
      setBusyAction(true);
      setError("");
      setNotice("");
      try {
        if (action === "stop") {
          await manager.stopContainer(agent.pubkey);
          setNotice("Stopped standalone container.");
        } else {
          await manager.restartContainer(agent.pubkey);
          setNotice("Started standalone container.");
        }
        await refreshState();
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setBusyAction(false);
      }
    };

    return h(
      "form",
      {
        onSubmit,
        style: { display: "grid", gap: "var(--space-3, 14px)" },
      },
      error &&
        h("p", { role: "alert", style: { color: "var(--color-danger, #e5534b)", margin: 0 } }, error),
      notice &&
        h("p", { style: { color: "var(--color-success, #3fb950)", fontSize: "0.85rem", margin: 0 } }, notice),
      settingsHost?.typeControl?.(dirty),
      h(
        "div",
        {
          className: "ui-card",
          style: { padding: "var(--space-3, 12px)", display: "grid", gap: "8px" },
        },
        h(
          "div",
          { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" } },
          h("strong", { style: { fontSize: "0.875rem" } }, `Container: ${names.containerName}`),
          h(
            "span",
            {
              style: {
                fontSize: "0.75rem",
                fontWeight: 600,
                color: containerStatus.running
                  ? "var(--color-success, #3fb950)"
                  : "var(--color-danger, #e5534b)",
              },
            },
            containerStatus.running
              ? `Running${containerStatus.restartCount ? ` · ${containerStatus.restartCount} restarts` : ""}`
              : `Stopped (${containerStatus.status})`,
          ),
        ),
        h(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: "8px" } },
          btn(
            containerStatus.running ? "Restart container" : "Start container",
            () => void handleContainerAction("restart"),
            { disabled: saving || busyAction },
          ),
          containerStatus.running &&
            btn("Stop container", () => void handleContainerAction("stop"), {
              disabled: saving || busyAction,
            }),
          btn("Refresh status", () => void refreshState(), { disabled: saving || busyAction }),
        ),
      ),
      wrapField(
        "Who can talk to this agent",
        "Controls buzz-acp's inbound author gate (BUZZ_ACP_RESPOND_TO). Teammates can @mention this agent in shared channels when set to Anyone or Allowlist.",
        h(
          "select",
          {
            value: draft.respondTo,
            disabled: !loaded || saving,
            style: selectStyle,
            onChange: (e) => setDraft({ ...draft, respondTo: e.target.value }),
          },
          ...RESPOND_TO_OPTIONS.map((o) => h("option", { key: o.id, value: o.id }, o.label)),
        ),
      ),
      draft.respondTo === "allowlist" &&
        wrapField(
          "Allowed pubkeys / npubs",
          "One per line or comma-separated (64-char hex pubkeys or npub1... keys). You as owner are always allowed.",
          h("textarea", {
            value: draft.allowlist,
            disabled: !loaded || saving,
            placeholder: "npub1...\n64-char hex pubkey",
            style: { ...textareaStyle, minHeight: "76px", fontFamily: "monospace", fontSize: "0.8rem" },
            onChange: (e) => setDraft({ ...draft, allowlist: e.target.value }),
          }),
        ),
      wrapField(
        "Runtime",
        "Underlying ACP agent runtime executed by buzz-acp inside the container.",
        h(
          "select",
          {
            value: draft.runtime,
            disabled: !loaded || saving,
            style: selectStyle,
            onChange: (e) => setDraft({ ...draft, runtime: e.target.value, model: "", effort: "" }),
          },
          ...STANDALONE_RUNTIMES.map((r) => h("option", { key: r.key, value: r.key }, r.label)),
        ),
      ),
      wrapField(
        "Model",
        "Model ID passed as BUZZ_ACP_MODEL to the standalone container.",
        h(
          "div",
          { style: { display: "flex", gap: "8px", alignItems: "center" } },
          h(
            "select",
            {
              value: draft.model,
              disabled: !loaded || saving,
              style: { ...selectStyle, flex: 1 },
              onChange: (e) => setDraft({ ...draft, model: e.target.value, effort: "" }),
            },
            h("option", { value: "" }, `Default (${models.current || draft.runtime})`),
            ...models.models.map((m) => h("option", { key: m.id, value: m.id }, m.label)),
          ),
          btn(loadingModels ? "…" : "Refresh", () => void refreshModels(true), {
            disabled: !loaded || saving || loadingModels,
          }),
        ),
      ),
      wrapField(
        "Thinking level",
        "Reasoning/thinking effort passed as BUZZ_ACP_EFFORT_LEVEL when supported.",
        h(
          "select",
          {
            value: draft.effort,
            disabled: !loaded || saving,
            style: selectStyle,
            onChange: (e) => setDraft({ ...draft, effort: e.target.value }),
          },
          h("option", { value: "" }, "Default"),
          ...efforts.map((e) => h("option", { key: e.id, value: e.id }, e.label)),
        ),
      ),
      wrapField(
        "Instructions",
        "System prompt stored at /home/agent/.config/buzz-sandbox/system-prompt.md.",
        h("textarea", {
          value: draft.instructions,
          disabled: !loaded || saving,
          style: textareaStyle,
          onChange: (e) => setDraft({ ...draft, instructions: e.target.value }),
        }),
      ),
      wrapField(
        "Session scope",
        "Choose whether each thread gets its own ACP session or shares one per channel (BUZZ_ACP_SESSION_POLICY).",
        h(
          "select",
          {
            value: draft.scope,
            disabled: !loaded || saving,
            style: selectStyle,
            onChange: (e) =>
              setDraft({ ...draft, scope: e.target.value === "channel" ? "channel" : "thread" }),
          },
          h("option", { value: "thread" }, "One session per thread"),
          h("option", { value: "channel" }, "One session per channel"),
        ),
      ),
      h(StandaloneLoginCard, {
        runtimeKey: draft.runtime,
        config: draft,
        targetHomeVol: names.homeVol,
        targetWorkspaceVol: names.workspaceVol,
        seedVolume: draft.authVolume,
        disabled: !loaded || saving,
        onSignedIn: async () => {
          await manager.restartContainer(agent.pubkey).catch(() => undefined);
          await refreshState();
          await refreshModels(true);
        },
      }),
      h(
        "div",
        {
          className: "ui-card",
          style: { padding: "var(--space-3, 12px)", display: "grid", gap: "var(--space-2, 10px)" },
        },
        h(
          "div",
          { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
          h("strong", { style: { fontSize: "0.875rem" } }, "Docker Sandbox"),
          h(
            "span",
            { style: { fontSize: "0.75rem", opacity: 0.8 } },
            !dockerInfo.checked
              ? "Checking Docker…"
              : dockerInfo.ok
                ? `Docker ${dockerInfo.version} · ${imageReady ? "Image ready" : "Image not found"}`
                : "Docker daemon unreachable",
          ),
        ),
        wrapField(
          "Sandbox image",
          "Built from the buzz-agent Dockerfile (default: buzz-agent-sandbox:latest).",
          h("input", {
            type: "text",
            value: draft.image,
            disabled: !loaded || saving,
            style: selectStyle,
            onChange: (e) => setDraft({ ...draft, image: e.target.value }),
          }),
        ),
        wrapField(
          "Auth seed volume",
          "Optional Docker volume whose runtime credentials are copied into this agent's isolated home volume.",
          h(
            "select",
            {
              value: draft.authVolume,
              disabled: !loaded || saving,
              style: selectStyle,
              onChange: (e) => setDraft({ ...draft, authVolume: e.target.value }),
            },
            h("option", { value: "" }, "None"),
            ...volumes.map((v) => h("option", { key: v, value: v }, v)),
          ),
        ),
        wrapField(
          "Tools env file (optional)",
          "Absolute host path to a KEY=VALUE env file (mounted read-only at /etc/buzz/tools.env) for GH_TOKEN, AWS_*, SENTRY_AUTH_TOKEN, GRAFANA_*, ALCHEMY_ACCESS_KEY, etc.",
          h("input", {
            type: "text",
            value: draft.envFile,
            disabled: !loaded || saving,
            placeholder: "/path/to/agents/tools.env",
            style: selectStyle,
            onChange: (e) => setDraft({ ...draft, envFile: e.target.value }),
          }),
        ),
        h(
          "div",
          { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" } },
          wrapField(
            "Memory limit",
            undefined,
            h("input", {
              type: "text",
              value: draft.memoryLimit,
              disabled: !loaded || saving,
              style: selectStyle,
              onChange: (e) => setDraft({ ...draft, memoryLimit: e.target.value }),
            }),
          ),
          wrapField(
            "CPU limit",
            undefined,
            h("input", {
              type: "text",
              value: draft.cpuLimit,
              disabled: !loaded || saving,
              style: selectStyle,
              onChange: (e) => setDraft({ ...draft, cpuLimit: e.target.value }),
            }),
          ),
        ),
        h(
          "p",
          { style: { fontSize: "0.75rem", opacity: 0.7, margin: 0 } },
          `Isolated volumes: ${names.workspaceVol} (/workspace), ${names.homeVol} (/home/agent).`,
        ),
      ),
      h(
        "div",
        { style: { display: "flex", gap: "8px", alignItems: "center" } },
        ui?.Button
          ? h(
              ui.Button,
              {
                type: "submit",
                variant: "prominent",
                disabled: !loaded || !dirty || saving,
                loading: saving,
              },
              saving ? "Saving & restarting…" : "Save & Restart",
            )
          : h(
              "button",
              { type: "submit", disabled: !loaded || !dirty || saving },
              saving ? "Saving & restarting…" : "Save & Restart",
            ),
      ),
      settingsContent,
    );
  }

  ctx.agents.register({
    id: "docker-standalone",
    title: "Hivepod",
    description:
      "Runs a persistent standalone buzz-acp Docker container (Antigravity, Claude, Codex, OpenCode, Pi, or buzz-agent) that teammates can @mention in shared channels, with persistent ACP activity history.",
    icon: HivepodIcon,
    defaults: () => ({ config: { ...defaultStandaloneConfig() } }),
    adopt: (carry, raw) => {
      const cfg = normalizeStandaloneConfig(raw);
      return {
        ...cfg,
        ...(typeof carry?.instructions === "string" ? { instructions: carry.instructions } : {}),
        ...(carry?.scope === "channel" || carry?.scope === "thread" ? { scope: carry.scope } : {}),
      };
    },
    summary: (agent) => {
      const cached = manager.getSummary(agent.pubkey);
      const rtKey = cached?.runtime || "antigravity";
      const rtLabel = STANDALONE_RUNTIMES.find((r) => r.key === rtKey)?.label || rtKey;
      const accessLabel =
        cached?.respondTo === "owner-only"
          ? "Owner only"
          : cached?.respondTo === "allowlist"
            ? "Allowlist"
            : cached?.respondTo === "nobody"
              ? "Paused"
              : "Anyone";
      return `${rtLabel} · ${accessLabel} · Always-On`;
    },
    Create,
    CreateConfiguration,
    CreateModel,
    createModelReportsReadiness: true,
    CreateThinking,
    tabs: [
      {
        id: "settings",
        title: "Settings",
        role: "settings",
        component: StandaloneSettingsTab,
      },
      {
        id: "activity",
        title: "Activity",
        role: "activity",
        component: StandaloneActivityTab,
      },
    ],
    remote: {
      provision: (input) => manager.provision(input),
      activate: (input) => manager.activate(input),
      profile: (input) => manager.profile(input),
      instructions: {
        get: (input) => manager.getInstructions(input),
        set: (input) => manager.setInstructions(input),
      },
      remove: (input) => manager.remove(input),
    },
  });
}

export function apply(ctx) {
  const HivepodIcon = createHivepodIcon(ctx.react);
  const runtimesByKey = new Map();
  for (const spec of RUNTIME_SPECS) {
    runtimesByKey.set(spec.key, registerSandboxHarness(ctx, spec, HivepodIcon));
  }
  registerStandaloneHarness(ctx, runtimesByKey, HivepodIcon);
}
