// Buzz 1.x Desktop Cordis plugin: Hivepod
// Registers the always-on Hivepod harness (RemoteAgentType) plus 5 local Docker-sandboxed ACP harnesses:
//   - Antigravity (Sandbox)  -> agy acp --dangerously-skip-permissions
//   - Claude (Sandbox)       -> claude-agent-acp
//   - Codex (Sandbox)        -> codex-acp
//   - OpenCode (Sandbox)     -> opencode acp
//   - Pi (Sandbox)           -> pi-acp
// Zero runtime imports — uses ctx.react, ctx.agents, ctx.host, and optional ctx.reflect.get("ui").

export const inject = ["react", "agents", "host", "settingsCards"];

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
      hint: "Sync your ~/.pi/agent config below, or run this command in a terminal and type /login inside Pi:",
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

const PI_CONFIG_WRITER_SCRIPT = [
  'const fs = require("fs");',
  'const rl = require("readline").createInterface({ input: process.stdin });',
  'rl.once("line", (line) => {',
  "  rl.close();",
  "  const data = JSON.parse(line);",
  '  fs.mkdirSync("/dst/.pi/agent", { recursive: true });',
  "  if (data.models !== null) {",
  '    fs.writeFileSync("/dst/.pi/agent/models.json", JSON.stringify(data.models, null, 2) + "\\n", { mode: 0o600 });',
  '    fs.chmodSync("/dst/.pi/agent/models.json", 0o600);',
  "  }",
  "  if (data.auth !== null) {",
  '    fs.writeFileSync("/dst/.pi/agent/auth.json", JSON.stringify(data.auth, null, 2) + "\\n", { mode: 0o600 });',
  '    fs.chmodSync("/dst/.pi/agent/auth.json", 0o600);',
  "  }",
  "  if (data.settings !== null) {",
  '    fs.writeFileSync("/dst/.pi/agent/settings.json", JSON.stringify(data.settings, null, 2) + "\\n", { mode: 0o644 });',
  "  }",
  '  fs.chownSync("/dst", 1000, 1000);',
  '  fs.chownSync("/dst/.pi", 1000, 1000);',
  '  fs.chownSync("/dst/.pi/agent", 1000, 1000);',
  '  for (const f of ["models.json", "auth.json", "settings.json"]) {',
  '    const p = "/dst/.pi/agent/" + f;',
  "    if (fs.existsSync(p)) fs.chownSync(p, 1000, 1000);",
  "  }",
  "  process.exit(0);",
  "});",
].join("\n");

function terminalLoginCommand(spec, targetHomeVol, effectiveImage, dockerHost = "") {
  const img = String(effectiveImage || "buzz-agent-sandbox:latest").trim();
  const cmd =
    spec?.key === "pi"
      ? "pi"
      : spec?.key === "opencode"
        ? "opencode auth login"
        : spec?.acpCmd?.[0] || spec?.key || "sh";
  const hostPrefix = dockerHost ? `-H ${dockerHost} ` : "";
  return `docker ${hostPrefix}run --rm -it --network=host --user 1000:1000 -e HOME=/home/agent -v ${targetHomeVol}:/home/agent ${img} ${cmd}`;
}

function buildPiConfigEnvelope({
  modelsJson,
  authJson,
  settingsJson,
  defaultProvider,
  defaultModel,
} = {}) {
  const parseOptionalObject = (raw, label) => {
    if (raw === undefined || raw === null) return null;
    if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (!trimmed) return null;
      let parsed;
      try {
        parsed = JSON.parse(trimmed);
      } catch (err) {
        throw new Error(`${label} is not valid JSON: ${err.message}`);
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(`${label} must be a JSON object.`);
      }
      return parsed;
    }
    if (typeof raw === "object" && !Array.isArray(raw)) return raw;
    throw new Error(`${label} must be a JSON object.`);
  };

  const models = parseOptionalObject(modelsJson, "models.json");
  const auth = parseOptionalObject(authJson, "auth.json");
  const settings = parseOptionalObject(settingsJson, "settings.json");
  const overrideProvider = String(defaultProvider || "").trim();
  const overrideModel = String(defaultModel || "").trim();

  if (!models && !auth && !settings && !overrideProvider && !overrideModel) {
    throw new Error("Provide at least models.json, auth.json, or settings.json.");
  }

  const providersObj =
    models && models.providers && typeof models.providers === "object" && !Array.isArray(models.providers)
      ? models.providers
      : {};
  const providers = Object.keys(providersObj).sort();
  const authKeys = auth ? Object.keys(auth).sort() : [];

  const settingsProvider =
    settings && typeof settings.defaultProvider === "string" ? settings.defaultProvider.trim() : "";
  const settingsModel =
    settings && typeof settings.defaultModel === "string" ? settings.defaultModel.trim() : "";

  let chosenProvider = overrideProvider || settingsProvider;
  let chosenModel =
    overrideModel || (overrideProvider && overrideProvider !== settingsProvider ? "" : settingsModel);

  if (!chosenProvider) {
    for (const pName of providers) {
      const pCfg = providersObj[pName];
      const pModels = pCfg && Array.isArray(pCfg.models) ? pCfg.models : [];
      if (pModels.some((m) => m && typeof m === "object" && typeof m.id === "string" && m.id.trim())) {
        chosenProvider = pName;
        break;
      }
    }
  }
  if (!chosenModel && chosenProvider && providersObj[chosenProvider]) {
    const pModels = Array.isArray(providersObj[chosenProvider].models)
      ? providersObj[chosenProvider].models
      : [];
    const first = pModels.find((m) => m && typeof m === "object" && typeof m.id === "string" && m.id.trim());
    if (first) chosenModel = first.id.trim();
  }

  let sandboxSettings = null;
  if (settings || models || chosenProvider || chosenModel) {
    sandboxSettings = {
      hideThinkingBlock: Boolean(settings?.hideThinkingBlock),
    };
    if (chosenProvider) sandboxSettings.defaultProvider = chosenProvider;
    if (chosenModel) sandboxSettings.defaultModel = chosenModel;
    if (Array.isArray(settings?.packages)) {
      const safePkgs = settings.packages.filter(
        (p) => typeof p === "string" && p.trim().startsWith("~/.pi/packages/"),
      );
      if (safePkgs.length) sandboxSettings.packages = safePkgs;
    }
  }

  const envelope = JSON.stringify({ models, auth, settings: sandboxSettings });
  if (new TextEncoder().encode(envelope).length > 512 * 1024) {
    throw new Error("Pi config payload exceeds 512 KiB limit.");
  }

  return {
    envelope,
    providers,
    authKeys,
    defaultProvider: chosenProvider,
    defaultModel: chosenModel,
  };
}

function createPiConfigSyncSection(React, h, selectStyle, textareaStyle) {
  return function PiConfigSyncSection({ btn, disabled, onSync, onSuccess, onError }) {
    const [open, setOpen] = React.useState(false);
    const [modelsJson, setModelsJson] = React.useState("");
    const [authJson, setAuthJson] = React.useState("");
    const [settingsJson, setSettingsJson] = React.useState("");
    const [defaultProvider, setDefaultProvider] = React.useState("");
    const [defaultModel, setDefaultModel] = React.useState("");
    const [loadedFiles, setLoadedFiles] = React.useState([]);
    const [syncing, setSyncing] = React.useState(false);

    const handleFiles = async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      onError?.("");
      const names = [];
      try {
        for (const file of files) {
          const text = await file.text();
          const lower = String(file.name || "").toLowerCase();
          if (lower === "models.json" || lower.endsWith("models.json")) {
            setModelsJson(text);
            names.push(file.name);
          } else if (lower === "auth.json" || lower.endsWith("auth.json")) {
            setAuthJson(text);
            names.push(file.name);
          } else if (lower === "settings.json" || lower.endsWith("settings.json")) {
            setSettingsJson(text);
            names.push(file.name);
          } else {
            // Inspect keys to auto-route renamed JSON files
            const parsed = JSON.parse(text);
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              if (parsed.providers && typeof parsed.providers === "object") {
                setModelsJson(text);
              } else if ("defaultProvider" in parsed || "defaultModel" in parsed || "hideThinkingBlock" in parsed) {
                setSettingsJson(text);
              } else {
                setAuthJson(text);
              }
              names.push(file.name);
            }
          }
        }
        setLoadedFiles(names);
      } catch (err) {
        onError?.(`Could not read selected file: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        e.target.value = "";
      }
    };

    const handleSync = async () => {
      onError?.("");
      setSyncing(true);
      try {
        const res = await onSync({
          modelsJson,
          authJson,
          settingsJson,
          defaultProvider,
          defaultModel,
        });
        setAuthJson("");
        setLoadedFiles([]);
        setOpen(false);
        const parts = [];
        if (res?.providers?.length) parts.push(`providers: ${res.providers.join(", ")}`);
        if (res?.authKeys?.length) parts.push(`auth: ${res.authKeys.join(", ")}`);
        if (res?.defaultProvider || res?.defaultModel) {
          parts.push(`default: ${[res.defaultProvider, res.defaultModel].filter(Boolean).join("/")}`);
        }
        onSuccess?.(`Synced Pi config${parts.length ? ` (${parts.join(" · ")})` : ""}.`);
      } catch (err) {
        onError?.(err instanceof Error ? err.message : String(err));
      } finally {
        setSyncing(false);
      }
    };

    return h(
      "div",
      { style: { display: "grid", gap: "8px", paddingTop: "2px" } },
      h(
        "div",
        { style: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } },
        btn(open ? "Hide Pi config sync" : "Sync Pi config (models.json / auth.json)", () => setOpen((v) => !v), {
          disabled,
        }),
      ),
      open &&
        h(
          "div",
          {
            style: {
              display: "grid",
              gap: "8px",
              padding: "10px",
              borderRadius: "8px",
              border: "1px solid var(--color-border, rgba(128,128,128,0.25))",
              background: "rgba(128,128,128,0.06)",
            },
          },
          h(
            "p",
            { style: { fontSize: "0.78rem", opacity: 0.85, margin: 0 } },
            "Select or paste your ~/.pi/agent/models.json, auth.json, and/or settings.json to sync providers and credentials into this Pi volume.",
          ),
          h(
            "label",
            { style: { display: "grid", gap: "4px", fontSize: "0.78rem" } },
            h("span", { style: { fontWeight: 600 } }, "Load JSON files (select one or multiple)"),
            h("input", {
              type: "file",
              multiple: true,
              accept: ".json,application/json",
              disabled: disabled || syncing,
              onChange: (e) => void handleFiles(e),
              style: { fontSize: "0.78rem" },
            }),
            loadedFiles.length > 0 &&
              h("span", { style: { opacity: 0.75 } }, `Loaded: ${loadedFiles.join(", ")}`),
          ),
          h(
            "label",
            { style: { display: "grid", gap: "4px", fontSize: "0.78rem" } },
            h("span", { style: { fontWeight: 600 } }, "models.json (optional)"),
            h("textarea", {
              value: modelsJson,
              disabled: disabled || syncing,
              placeholder: '{"providers": { ... }}',
              style: { ...textareaStyle, minHeight: "64px", fontFamily: "monospace", fontSize: "0.76rem" },
              onChange: (e) => setModelsJson(e.target.value),
            }),
          ),
          h(
            "label",
            { style: { display: "grid", gap: "4px", fontSize: "0.78rem" } },
            h("span", { style: { fontWeight: 600 } }, "auth.json (optional — stored mode 0600)"),
            h("textarea", {
              value: authJson,
              disabled: disabled || syncing,
              placeholder: '{"anthropic": { ... }}',
              style: { ...textareaStyle, minHeight: "64px", fontFamily: "monospace", fontSize: "0.76rem" },
              onChange: (e) => setAuthJson(e.target.value),
            }),
          ),
          h(
            "label",
            { style: { display: "grid", gap: "4px", fontSize: "0.78rem" } },
            h("span", { style: { fontWeight: 600 } }, "settings.json (optional)"),
            h("textarea", {
              value: settingsJson,
              disabled: disabled || syncing,
              placeholder: '{"defaultProvider": "...", "defaultModel": "..."}',
              style: { ...textareaStyle, minHeight: "48px", fontFamily: "monospace", fontSize: "0.76rem" },
              onChange: (e) => setSettingsJson(e.target.value),
            }),
          ),
          h(
            "div",
            { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" } },
            h(
              "label",
              { style: { display: "grid", gap: "4px", fontSize: "0.78rem" } },
              h("span", { style: { fontWeight: 600 } }, "Default provider (optional)"),
              h("input", {
                type: "text",
                value: defaultProvider,
                disabled: disabled || syncing,
                placeholder: "Auto from models.json",
                style: selectStyle,
                onChange: (e) => setDefaultProvider(e.target.value),
              }),
            ),
            h(
              "label",
              { style: { display: "grid", gap: "4px", fontSize: "0.78rem" } },
              h("span", { style: { fontWeight: 600 } }, "Default model (optional)"),
              h("input", {
                type: "text",
                value: defaultModel,
                disabled: disabled || syncing,
                placeholder: "Auto from models.json",
                style: selectStyle,
                onChange: (e) => setDefaultModel(e.target.value),
              }),
            ),
          ),
          h(
            "div",
            { style: { display: "flex", gap: "8px", alignItems: "center" } },
            btn(syncing ? "Syncing…" : "Sync to volume", () => void handleSync(), {
              variant: "prominent",
              disabled:
                disabled ||
                syncing ||
                (!modelsJson.trim() && !authJson.trim() && !settingsJson.trim() && !defaultProvider.trim() && !defaultModel.trim()),
            }),
            btn("Cancel", () => setOpen(false), { disabled: syncing }),
          ),
        ),
    );
  };
}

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
      const cfg = normalizeConfig(this.spec, configInput);
      throw new Error(
        `Run '${terminalLoginCommand(this.spec, homeVol, cfg.image || "buzz-agent-sandbox:latest")}' in your terminal.`,
      );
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

  async syncPiConfig(image, homeVol, payload) {
    if (!this.host.spawn) {
      throw new Error("Pi config sync requires Buzz Desktop host process support.");
    }
    if (!homeVol) throw new Error("Valid volume name is required.");
    const built = buildPiConfigEnvelope(payload);
    const stderr = [];
    const proc = await this.host.spawn("docker", {
      args: [
        "run",
        "--rm",
        "-i",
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
        `${homeVol}:/dst`,
        "--entrypoint",
        "node",
        image || "buzz-agent-sandbox:latest",
        "-e",
        PI_CONFIG_WRITER_SCRIPT,
      ],
      onStderr: (chunk) => stderr.push(asString(chunk)),
    });
    const timer = setTimeout(() => void proc.kill(), 25_000);
    try {
      await proc.write(`${built.envelope}\n`);
      const code = await proc.exited;
      if (code !== 0) {
        throw new Error(
          `Failed to sync Pi config into ${homeVol} (exit ${code})${stderr.length ? `: ${stderr.join("").trim()}` : ""}`,
        );
      }
      for (const key of [...this.seededHomes]) {
        if (key.startsWith(`${homeVol}<-`)) this.seededHomes.delete(key);
      }
      this.modelCache = null;
      writeStorage(this.modelCacheKey, null);
      this.notify();
      return {
        ok: true,
        volume: homeVol,
        providers: built.providers,
        authKeys: built.authKeys,
        defaultProvider: built.defaultProvider,
        defaultModel: built.defaultModel,
      };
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

  const PiConfigSyncSection = createPiConfigSyncSection(React, h, selectStyle, textareaStyle);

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

    const cliCmd = terminalLoginCommand(spec, targetHomeVol, config.image || "buzz-agent-sandbox:latest");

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
            spec.key === "pi" &&
              h(PiConfigSyncSection, {
                btn,
                disabled,
                onSync: (payload) => runtime.syncPiConfig(config.image, targetHomeVol, payload),
                onError: (msg) => setError(msg),
                onSuccess: async (msg) => {
                  setError("");
                  setNotice(msg);
                  await checkStatus();
                  await onSignedIn?.(targetHomeVol);
                },
              }),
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

const DEFAULT_LOCAL_IMAGE = "buzz-agent-sandbox:latest";
const DEFAULT_REMOTE_IMAGE = "ghcr.io/roks0n/hivepod:latest";
const HOSTS_STORAGE_KEY = `${STORAGE_PREFIX}hosts:v1`;
const TOOLS_STORAGE_KEY = `${STORAGE_PREFIX}tools:v1`;
const REG_INTENT_PREFIX = `${STORAGE_PREFIX}standalone:intent:v1:`;
const REG_INTENT_TTL_MS = 24 * 60 * 60 * 1000;

const LOCAL_HOST = Object.freeze({
  id: "local",
  kind: "local",
  name: "Local Docker",
  dockerHost: "",
  defaultImage: DEFAULT_LOCAL_IMAGE,
  builtin: true,
});

const RESERVED_TOOL_ENV_KEYS = new Set([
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

const TOOL_DEFINITIONS = Object.freeze([
  {
    id: "github",
    title: "GitHub",
    subtitle: "Enables gh CLI & git HTTPS auth",
    fields: [
      { key: "GH_TOKEN", label: "GitHub Token", secret: true, required: true, placeholder: "ghp_... or github_pat_..." },
      { key: "GIT_USER_NAME", label: "Git User Name (optional)", secret: false, required: false, placeholder: "Hivepod Bot" },
      { key: "GIT_USER_EMAIL", label: "Git User Email (optional)", secret: false, required: false, placeholder: "bot@example.com" },
    ],
  },
  {
    id: "sentry",
    title: "Sentry",
    subtitle: "Enables sentry-cli & sentry-mcp",
    fields: [
      { key: "SENTRY_AUTH_TOKEN", label: "Sentry Auth Token", secret: true, required: true, placeholder: "sntrys_..." },
      { key: "SENTRY_ORG", label: "Sentry Org Slug (optional)", secret: false, required: false, placeholder: "my-org" },
      { key: "SENTRY_HOST", label: "Sentry Host (optional)", secret: false, required: false, placeholder: "https://sentry.io" },
    ],
  },
  {
    id: "grafana",
    title: "Grafana",
    subtitle: "Enables mcp-grafana",
    fields: [
      { key: "GRAFANA_URL", label: "Grafana URL", secret: false, required: true, placeholder: "https://grafana.example.com" },
      { key: "GRAFANA_SERVICE_ACCOUNT_TOKEN", label: "Service Account Token", secret: true, required: true, placeholder: "glsa_..." },
    ],
  },
  {
    id: "aws",
    title: "AWS",
    subtitle: "Enables aws CLI",
    fields: [
      { key: "AWS_ACCESS_KEY_ID", label: "Access Key ID", secret: false, required: true, placeholder: "AKIA..." },
      { key: "AWS_SECRET_ACCESS_KEY", label: "Secret Access Key", secret: true, required: true, placeholder: "••••••••" },
      { key: "AWS_DEFAULT_REGION", label: "Default Region (optional)", secret: false, required: false, placeholder: "us-east-1" },
      { key: "AWS_SESSION_TOKEN", label: "Session Token (optional)", secret: true, required: false, placeholder: "" },
    ],
  },
  {
    id: "alchemy",
    title: "Alchemy Usage",
    subtitle: "Enables read-only alchemy-usage-mcp",
    fields: [
      { key: "ALCHEMY_ACCESS_KEY", label: "Alchemy Access Key", secret: true, required: true, placeholder: "••••••••" },
    ],
  },
  {
    id: "llm",
    title: "Model API Keys",
    subtitle: "For built-in buzz-agent, OpenCode, or Pi",
    fields: [
      { key: "ANTHROPIC_API_KEY", label: "Anthropic API Key", secret: true, required: false, placeholder: "sk-ant-..." },
      { key: "OPENAI_API_KEY", label: "OpenAI API Key", secret: true, required: false, placeholder: "sk-..." },
      { key: "OPENROUTER_API_KEY", label: "OpenRouter API Key", secret: true, required: false, placeholder: "sk-or-..." },
      { key: "GEMINI_API_KEY", label: "Gemini API Key", secret: true, required: false, placeholder: "AIza..." },
    ],
  },
  {
    id: "custom",
    title: "Custom Variables",
    subtitle: "Any extra KEY=VALUE pairs injected into tools.env",
    freeform: true,
    fields: [],
  },
]);

const KEY_TO_TOOL_ID = (() => {
  const map = new Map();
  for (const def of TOOL_DEFINITIONS) {
    for (const f of def.fields) {
      map.set(f.key, def.id);
    }
  }
  return map;
})();

function normalizeDockerHost(raw) {
  const s = asString(raw).trim();
  if (!s) return "";
  if (/[\s\r\n\0]/.test(s) || s.startsWith("-")) {
    throw new Error("Invalid Docker host: must not contain spaces or start with '-'.");
  }
  if (/^(ssh|tcp|unix|npipe):\/\//i.test(s)) {
    return s;
  }
  if (/^[A-Za-z0-9._@:\-\[\]]+$/.test(s)) {
    return `ssh://${s}`;
  }
  throw new Error("Enter an SSH host alias (e.g. slopworks), user@host, or ssh://user@host.");
}

function parseEnvText(text) {
  const entries = {};
  for (const rawLine of asString(text).split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (/^export\s+/.test(line)) line = line.replace(/^export\s+/, "").trim();
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || RESERVED_TOOL_ENV_KEYS.has(key)) continue;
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

function serializeEnvEntries(entries) {
  const keys = Object.keys(entries || {})
    .filter((k) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) && !RESERVED_TOOL_ENV_KEYS.has(k))
    .sort();
  const lines = [];
  for (const key of keys) {
    const val = asString(entries[key]).replace(/[\r\n]+/g, " ").trim();
    if (val) lines.push(`${key}=${val}`);
  }
  return lines.join("\n");
}

function standaloneSpecFor(runtimeKey) {
  return RUNTIME_SPECS.find((s) => s.key === runtimeKey) || null;
}

function defaultStandaloneConfig(runtimeKey = "antigravity", host = LOCAL_HOST) {
  const spec = standaloneSpecFor(runtimeKey);
  return Object.freeze({
    hostId: host?.id || "local",
    runtime: STANDALONE_RUNTIMES.some((r) => r.key === runtimeKey) ? runtimeKey : "antigravity",
    model: "",
    effort: "",
    instructions: "",
    scope: "thread",
    respondTo: "anyone",
    allowlist: "",
    enabledTools: [],
    image: host?.defaultImage || DEFAULT_LOCAL_IMAGE,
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
  const hostId =
    typeof input.hostId === "string" && input.hostId.trim() ? input.hostId.trim() : "local";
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
  const enabledTools = Array.isArray(input.enabledTools)
    ? [...new Set(input.enabledTools.map((s) => String(s || "").trim()).filter(Boolean))]
    : [];
  return {
    hostId,
    runtime: runtimeKey,
    model: typeof input.model === "string" ? input.model.trim() : defaults.model,
    effort: typeof input.effort === "string" ? input.effort.trim() : defaults.effort,
    instructions:
      typeof input.instructions === "string" ? input.instructions : defaults.instructions,
    scope,
    respondTo,
    allowlist,
    enabledTools,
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

function parseDaemonConnectInput(rawInput, fallbackCode = "") {
  const raw = asString(rawInput).trim();
  if (!raw) throw new Error("Paste a hivepod:// pairing link or daemon host URL.");
  let code = asString(fallbackCode).trim();
  let normalized = raw;
  if (/^hivepod:\/\//i.test(normalized)) {
    normalized = normalized.replace(/^hivepod:\/\//i, "https://");
  } else if (!/^(https?|wss?):\/\//i.test(normalized)) {
    const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(?::|$)/i.test(normalized);
    normalized = `${isLocal ? "http" : "https"}://${normalized}`;
  }
  let u;
  try {
    u = new URL(normalized);
  } catch {
    throw new Error("Invalid daemon URL or hivepod:// pairing link.");
  }
  if (!code) {
    code = asString(u.searchParams.get("code") || "").trim();
  }
  const wsProto = u.protocol === "http:" || u.protocol === "ws:" ? "ws:" : "wss:";
  const wsPath = u.pathname && u.pathname !== "/" ? u.pathname : "/ws";
  const wsUrl = `${wsProto}//${u.host}${wsPath}`;
  return {
    wsUrl,
    displayHost: u.host,
    code,
  };
}

class DaemonClient {
  constructor(wsUrl, token = "", { onUserUpdate } = {}) {
    this.wsUrl = wsUrl;
    this.token = token;
    this.onUserUpdate = onUserUpdate;
    this.ws = null;
    this.connecting = null;
    this.authenticated = false;
    this.nextId = 1;
    this.pending = new Map();
    this.eventListeners = new Set();
  }

  onEvent(fn) {
    this.eventListeners.add(fn);
    return () => this.eventListeners.delete(fn);
  }

  close() {
    this.authenticated = false;
    const ws = this.ws;
    this.ws = null;
    this.connecting = null;
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error("Daemon connection closed."));
    }
    this.pending.clear();
    if (ws) {
      try {
        ws.close();
      } catch {
        // Ignore.
      }
    }
  }

  async _ensureOpen({ resume = true } = {}) {
    if (this.ws && this.ws.readyState === 1 && (!resume || this.authenticated || !this.token)) {
      return this.ws;
    }
    if (this.connecting) return this.connecting;
    if (typeof WebSocket === "undefined") {
      throw new Error("WebSocket support is unavailable in this environment.");
    }
    this.connecting = new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {
          // Ignore.
        }
        this.connecting = null;
        reject(new Error(`Timed out connecting to ${this.wsUrl}`));
      }, 12_000);

      ws.onopen = async () => {
        clearTimeout(timer);
        this.ws = ws;
        this.authenticated = false;
        this.connecting = null;
        if (resume && this.token) {
          try {
            const res = await this._rawRpc(ws, "auth.resume", { token: this.token }, 12_000);
            this.authenticated = true;
            if (res?.user) this.onUserUpdate?.(res.user, res.server);
          } catch (err) {
            this.close();
            reject(err);
            return;
          }
        }
        resolve(ws);
      };

      ws.onerror = () => {
        clearTimeout(timer);
        if (this.connecting) {
          this.connecting = null;
          reject(new Error(`Could not connect to Hivepod daemon at ${this.wsUrl}`));
        }
      };

      ws.onclose = () => {
        clearTimeout(timer);
        if (this.ws === ws) {
          this.ws = null;
          this.authenticated = false;
        }
        for (const [id, entry] of [...this.pending.entries()]) {
          if (entry.ws === ws) {
            clearTimeout(entry.timer);
            this.pending.delete(id);
            entry.reject(new Error("Connection to Hivepod daemon closed."));
          }
        }
      };

      ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(asString(ev.data));
        } catch {
          return;
        }
        if (msg?.event) {
          for (const fn of [...this.eventListeners]) {
            try {
              fn(msg.event, msg.data);
            } catch {
              // Ignore listener errors.
            }
          }
          return;
        }
        const entry = this.pending.get(msg?.id);
        if (!entry) return;
        clearTimeout(entry.timer);
        this.pending.delete(msg.id);
        if (msg.error) {
          const err = new Error(msg.error.message || "Daemon request failed.");
          err.rpcCode = msg.error.code;
          entry.reject(err);
        } else {
          entry.resolve(msg.result);
        }
      };
    });
    return this.connecting;
  }

  _rawRpc(ws, method, params, timeoutMs = 30_000, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error("Operation cancelled."));
        return;
      }
      const id = this.nextId++;
      const onAbort = () => {
        const entry = this.pending.get(id);
        if (entry) {
          clearTimeout(entry.timer);
          this.pending.delete(id);
          reject(new Error("Operation cancelled."));
        }
      };
      const timer = setTimeout(() => {
        this.pending.delete(id);
        signal?.removeEventListener("abort", onAbort);
        reject(new Error(`Daemon RPC '${method}' timed out.`));
      }, timeoutMs);
      signal?.addEventListener("abort", onAbort, { once: true });
      this.pending.set(id, {
        ws,
        timer,
        resolve: (val) => {
          signal?.removeEventListener("abort", onAbort);
          resolve(val);
        },
        reject: (err) => {
          signal?.removeEventListener("abort", onAbort);
          reject(err);
        },
      });
      try {
        ws.send(JSON.stringify({ id, method, params: params || {} }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        signal?.removeEventListener("abort", onAbort);
        reject(err);
      }
    });
  }

  async redeem(code, deviceName = "Buzz Desktop") {
    const ws = await this._ensureOpen({ resume: false });
    const res = await this._rawRpc(ws, "auth.redeem", { code, deviceName }, 15_000);
    this.token = res.token;
    this.authenticated = true;
    return res;
  }

  async rpc(method, params = {}, { timeoutMs = 45_000, signal } = {}) {
    const ws = await this._ensureOpen({ resume: true });
    return this._rawRpc(ws, method, params, timeoutMs, signal);
  }
}

class StandaloneManager {
  constructor(ctx, runtimesByKey) {
    this.ctx = ctx;
    this.host = ctx.host;
    this.runtimesByKey = runtimesByKey;
    this.listeners = new Set();
    this.summaryCache = readStorage(`${STORAGE_PREFIX}standalone:summaries`, {}) || {};
    this.customHosts = this._loadCustomHosts();
    this.toolsConfig = this._loadToolsConfig();
    this.daemonClients = new Map();
    this.activeLogins = new Set();
    this.loginSeq = 1;
    ctx.effect?.(() => () => {
      for (const client of this.daemonClients.values()) client.close();
      this.daemonClients.clear();
    });
  }

  _loadCustomHosts() {
    const raw = readStorage(HOSTS_STORAGE_KEY, []);
    if (!Array.isArray(raw)) return [];
    const out = [];
    const seen = new Set(["local"]);
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const id = asString(item.id).trim();
      const name = asString(item.name).trim();
      if (!id || !name || seen.has(id)) continue;
      if (item.kind === "daemon") {
        const wsUrl = asString(item.wsUrl).trim();
        const token = asString(item.token).trim();
        if (!wsUrl || !token) continue;
        seen.add(id);
        out.push({
          id,
          kind: "daemon",
          name,
          wsUrl,
          displayHost: asString(item.displayHost).trim() || wsUrl,
          token,
          user: item.user && typeof item.user === "object" ? item.user : null,
          defaultImage: asString(item.defaultImage).trim() || DEFAULT_REMOTE_IMAGE,
          builtin: false,
        });
        continue;
      }
      try {
        const dockerHost = normalizeDockerHost(item.dockerHost);
        if (!dockerHost) continue;
        seen.add(id);
        out.push({
          id,
          kind: "ssh",
          name,
          dockerHost,
          defaultImage: asString(item.defaultImage).trim() || DEFAULT_REMOTE_IMAGE,
          builtin: false,
        });
      } catch {
        // Ignore corrupted entry.
      }
    }
    return out;
  }

  _saveCustomHosts() {
    writeStorage(
      HOSTS_STORAGE_KEY,
      this.customHosts.map((h) =>
        h.kind === "daemon"
          ? {
              id: h.id,
              kind: "daemon",
              name: h.name,
              wsUrl: h.wsUrl,
              displayHost: h.displayHost,
              token: h.token,
              user: h.user,
              defaultImage: h.defaultImage,
            }
          : {
              id: h.id,
              kind: "ssh",
              name: h.name,
              dockerHost: h.dockerHost,
              defaultImage: h.defaultImage,
            },
      ),
    );
    this.notify();
  }

  getDaemonClient(hostOrId) {
    const host = typeof hostOrId === "string" ? this.getHost(hostOrId) : hostOrId;
    if (!host || host.kind !== "daemon") return null;
    let client = this.daemonClients.get(host.id);
    if (!client || client.wsUrl !== host.wsUrl || client.token !== host.token) {
      if (client) client.close();
      client = new DaemonClient(host.wsUrl, host.token, {
        onUserUpdate: (user, server) => {
          const target = this.customHosts.find((h) => h.id === host.id);
          if (!target) return;
          let changed = false;
          if (user && JSON.stringify(target.user) !== JSON.stringify(user)) {
            target.user = user;
            changed = true;
          }
          if (server?.defaultImage && target.defaultImage !== server.defaultImage) {
            target.defaultImage = server.defaultImage;
            changed = true;
          }
          if (changed) this._saveCustomHosts();
        },
      });
      this.daemonClients.set(host.id, client);
    }
    return client;
  }

  async connectDaemonHost({ connectInput, code = "", name = "" }) {
    const parsed = parseDaemonConnectInput(connectInput, code);
    if (!parsed.code) {
      throw new Error("Enter the one-time pairing code (or paste the full hivepod://... link).");
    }
    const client = new DaemonClient(parsed.wsUrl, "");
    let res;
    try {
      res = await client.redeem(parsed.code, "Buzz Desktop");
    } catch (err) {
      client.close();
      throw err;
    }
    const cleanName =
      asString(name).trim() ||
      asString(res.server?.name).trim() ||
      parsed.displayHost.split(".")[0] ||
      "Hivepod";
    const slug = safeSlug(`daemon-${parsed.displayHost}`, 24);
    const id = slug === "local" ? `daemon-${shortHash(parsed.wsUrl).slice(0, 6)}` : slug;
    const entry = {
      id,
      kind: "daemon",
      name: cleanName,
      wsUrl: parsed.wsUrl,
      displayHost: parsed.displayHost,
      token: res.token,
      user: res.user,
      defaultImage: asString(res.server?.defaultImage).trim() || DEFAULT_REMOTE_IMAGE,
      builtin: false,
    };
    const idx = this.customHosts.findIndex((h) => h.id === id || h.wsUrl === parsed.wsUrl);
    if (idx >= 0) {
      const oldId = this.customHosts[idx].id;
      this.daemonClients.get(oldId)?.close();
      this.daemonClients.delete(oldId);
      entry.id = oldId;
      this.customHosts[idx] = entry;
    } else {
      this.customHosts.push(entry);
    }
    this.daemonClients.set(entry.id, client);
    this._saveCustomHosts();
    return entry;
  }

  async disconnectDaemonHost(hostId) {
    const host = this.getHost(hostId);
    if (host.kind === "daemon") {
      const client = this.daemonClients.get(host.id);
      if (client) {
        await client.rpc("auth.logout", {}, { timeoutMs: 5_000 }).catch(() => undefined);
        client.close();
        this.daemonClients.delete(host.id);
      }
    }
    this.removeHost(hostId);
  }

  _loadToolsConfig() {
    const raw = readStorage(TOOLS_STORAGE_KEY, {});
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out = {};
    for (const [toolId, entries] of Object.entries(raw)) {
      if (!entries || typeof entries !== "object" || Array.isArray(entries)) continue;
      const clean = {};
      for (const [k, v] of Object.entries(entries)) {
        const key = asString(k).trim();
        const val = asString(v).replace(/[\r\n]+/g, " ").trim();
        if (key && val && /^[A-Za-z_][A-Za-z0-9_]*$/.test(key) && !RESERVED_TOOL_ENV_KEYS.has(key)) {
          clean[key] = val;
        }
      }
      if (Object.keys(clean).length) out[toolId] = clean;
    }
    return out;
  }

  _saveToolsConfig() {
    writeStorage(TOOLS_STORAGE_KEY, this.toolsConfig);
    this.notify();
  }

  listHosts() {
    return [LOCAL_HOST, ...this.customHosts];
  }

  getHost(hostId) {
    const id = asString(hostId).trim() || "local";
    if (id === "local") return LOCAL_HOST;
    return this.customHosts.find((h) => h.id === id) || LOCAL_HOST;
  }

  upsertHost({ id, name, dockerHost, defaultImage }) {
    const cleanName = asString(name).trim();
    if (!cleanName) throw new Error("Enter a display name for this host (e.g. slopworks).");
    const cleanEndpoint = normalizeDockerHost(dockerHost);
    if (!cleanEndpoint) throw new Error("Enter an SSH host target (e.g. slopworks or user@host).");
    const cleanImage = asString(defaultImage).trim() || DEFAULT_REMOTE_IMAGE;
    const slug = safeSlug(id || cleanName, 24);
    const targetId = slug === "local" ? `remote-${shortHash(cleanEndpoint).slice(0, 6)}` : slug;
    const entry = {
      id: targetId,
      kind: "ssh",
      name: cleanName,
      dockerHost: cleanEndpoint,
      defaultImage: cleanImage,
      builtin: false,
    };
    const idx = this.customHosts.findIndex((h) => h.id === targetId);
    if (idx >= 0) {
      this.customHosts[idx] = entry;
    } else {
      this.customHosts.push(entry);
    }
    this._saveCustomHosts();
    return entry;
  }

  removeHost(hostId) {
    if (!hostId || hostId === "local") return;
    const client = this.daemonClients.get(hostId);
    if (client) {
      client.close();
      this.daemonClients.delete(hostId);
    }
    const next = this.customHosts.filter((h) => h.id !== hostId);
    if (next.length !== this.customHosts.length) {
      this.customHosts = next;
      this._saveCustomHosts();
    }
  }

  async getToolsSummaryForHost(hostId = "local", signal) {
    const host = this.getHost(hostId);
    if (host.kind === "daemon") {
      const res = await this.getDaemonClient(host).rpc("tools.summary", {}, { timeoutMs: 12_000, signal });
      return Array.isArray(res?.tools) ? res.tools : [];
    }
    return TOOL_DEFINITIONS.map((def) => {
      const entries = this.toolsConfig[def.id] || {};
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

  async daemonGetTools(hostId, signal) {
    const client = this.getDaemonClient(hostId);
    if (!client) throw new Error("Not a Hivepod daemon host.");
    return client.rpc("tools.get", {}, { timeoutMs: 12_000, signal });
  }

  async daemonSetTool(hostId, toolId, entries, signal) {
    const client = this.getDaemonClient(hostId);
    if (!client) throw new Error("Not a Hivepod daemon host.");
    const res = await client.rpc("tools.set", { toolId, entries }, { timeoutMs: 12_000, signal });
    this.notify();
    return res;
  }

  async daemonClearTool(hostId, toolId, signal) {
    const client = this.getDaemonClient(hostId);
    if (!client) throw new Error("Not a Hivepod daemon host.");
    const res = await client.rpc("tools.clear", { toolId }, { timeoutMs: 12_000, signal });
    this.notify();
    return res;
  }

  async daemonImportEnv(hostId, text, signal) {
    const client = this.getDaemonClient(hostId);
    if (!client) throw new Error("Not a Hivepod daemon host.");
    const res = await client.rpc("tools.importEnv", { text }, { timeoutMs: 12_000, signal });
    this.notify();
    return res;
  }

  async daemonListUsers(hostId, signal) {
    const client = this.getDaemonClient(hostId);
    if (!client) throw new Error("Not a Hivepod daemon host.");
    return client.rpc("users.list", {}, { timeoutMs: 12_000, signal });
  }

  async daemonUpsertUser(hostId, payload, signal) {
    const client = this.getDaemonClient(hostId);
    if (!client) throw new Error("Not a Hivepod daemon host.");
    return client.rpc("users.upsert", payload, { timeoutMs: 12_000, signal });
  }

  async daemonRemoveUser(hostId, pubkey, signal) {
    const client = this.getDaemonClient(hostId);
    if (!client) throw new Error("Not a Hivepod daemon host.");
    return client.rpc("users.remove", { pubkey }, { timeoutMs: 12_000, signal });
  }

  async daemonCreateInvite(hostId, payload, signal) {
    const client = this.getDaemonClient(hostId);
    if (!client) throw new Error("Not a Hivepod daemon host.");
    return client.rpc("users.createInvite", payload, { timeoutMs: 12_000, signal });
  }

  async daemonRevokeInvite(hostId, id, signal) {
    const client = this.getDaemonClient(hostId);
    if (!client) throw new Error("Not a Hivepod daemon host.");
    return client.rpc("users.revokeInvite", { id }, { timeoutMs: 12_000, signal });
  }

  resolveDockerHost(hostIdOrEndpoint) {
    const raw = asString(hostIdOrEndpoint).trim();
    if (!raw || raw === "local") return "";
    if (/^(ssh|tcp|unix|npipe):\/\//i.test(raw)) return normalizeDockerHost(raw);
    const found = this.customHosts.find((h) => h.id === raw);
    return found ? found.dockerHost : "";
  }

  getToolsConfig() {
    return this.toolsConfig;
  }

  getToolEntries(toolId) {
    return { ...(this.toolsConfig[toolId] || {}) };
  }

  setToolEntries(toolId, rawEntries) {
    const clean = {};
    for (const [k, v] of Object.entries(rawEntries || {})) {
      const key = asString(k).trim();
      const val = asString(v).replace(/[\r\n]+/g, " ").trim();
      if (key && val && /^[A-Za-z_][A-Za-z0-9_]*$/.test(key) && !RESERVED_TOOL_ENV_KEYS.has(key)) {
        clean[key] = val;
      }
    }
    if (Object.keys(clean).length) {
      this.toolsConfig[toolId] = clean;
    } else {
      delete this.toolsConfig[toolId];
    }
    this._saveToolsConfig();
  }

  clearTool(toolId) {
    if (toolId in this.toolsConfig) {
      delete this.toolsConfig[toolId];
      this._saveToolsConfig();
    }
  }

  isToolConfigured(toolId) {
    const entries = this.toolsConfig[toolId];
    if (!entries || !Object.keys(entries).length) return false;
    const def = TOOL_DEFINITIONS.find((d) => d.id === toolId);
    if (!def) return Object.keys(entries).length > 0;
    const required = def.fields.filter((f) => f.required);
    if (!required.length) return Object.keys(entries).length > 0;
    return required.every((f) => Boolean(asString(entries[f.key]).trim()));
  }

  configuredToolIds() {
    return TOOL_DEFINITIONS.map((d) => d.id).filter((id) => this.isToolConfigured(id));
  }

  importEnvSnippet(text) {
    const parsed = parseEnvText(text);
    const touchedTools = new Set();
    let importedCount = 0;
    for (const [key, val] of Object.entries(parsed)) {
      const toolId = KEY_TO_TOOL_ID.get(key) || "custom";
      const cur = { ...(this.toolsConfig[toolId] || {}) };
      cur[key] = val;
      this.toolsConfig[toolId] = cur;
      touchedTools.add(toolId);
      importedCount += 1;
    }
    if (importedCount > 0) {
      this._saveToolsConfig();
    }
    return { importedCount, toolIds: [...touchedTools] };
  }

  compileToolsEntries(enabledTools) {
    const merged = {};
    for (const toolId of enabledTools || []) {
      const entries = this.toolsConfig[toolId];
      if (!entries) continue;
      for (const [k, v] of Object.entries(entries)) {
        if (v) merged[k] = v;
      }
    }
    return merged;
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

  cacheSummary(pubkey, meta, hostIdOverride) {
    if (!pubkey || !meta) return;
    const existingHostId = this.summaryCache[pubkey]?.hostId;
    const hostId = asString(hostIdOverride || meta.hostId || existingHostId || "local").trim() || "local";
    const host = this.getHost(hostId);
    this.summaryCache[pubkey] = {
      hostId: host.id,
      dockerHost: host.dockerHost,
      runtime: meta.runtime || "antigravity",
      model: meta.model || "",
      effort: meta.effort || "",
      respondTo: meta.respondTo || "anyone",
      image: meta.image || host.defaultImage || DEFAULT_LOCAL_IMAGE,
      envFile: meta.envFile || "",
      enabledTools: Array.isArray(meta.enabledTools) ? meta.enabledTools : [],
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

  hostForPubkey(pubkey) {
    const cached = this.summaryCache[pubkey];
    if (cached?.hostId) {
      const found = this.listHosts().find((h) => h.id === cached.hostId);
      if (found) return found;
      if (cached.dockerHost) {
        return {
          id: cached.hostId,
          name: cached.hostId,
          dockerHost: cached.dockerHost,
          defaultImage: cached.image || DEFAULT_REMOTE_IMAGE,
          builtin: false,
        };
      }
    }
    return LOCAL_HOST;
  }

  async discoverHostForPubkey(pubkey, signal) {
    if (this.summaryCache[pubkey]?.hostId) {
      return this.hostForPubkey(pubkey);
    }
    const { containerName, homeVol } = this.namesFor(pubkey);
    for (const host of this.listHosts()) {
      if (host.kind === "daemon") {
        const res = await this.getDaemonClient(host)
          .rpc("agents.list", {}, { timeoutMs: 8_000, signal })
          .catch(() => null);
        if (res?.agents?.some((a) => a.pubkey === pubkey)) {
          this.cacheSummary(pubkey, { hostId: host.id, image: host.defaultImage }, host.id);
          return host;
        }
        continue;
      }
      const res = await this.execDocker(["inspect", "--format", "{{.Id}}", containerName], {
        dockerHost: host.dockerHost,
        timeoutMs: 6_000,
        signal,
      }).catch(() => ({ code: 1, stdout: "", stderr: "" }));
      if (res.code === 0 && res.stdout.trim()) {
        this.cacheSummary(pubkey, { hostId: host.id, image: host.defaultImage }, host.id);
        return host;
      }
      const volRes = await this.execDocker(["volume", "inspect", "--format", "{{.Name}}", homeVol], {
        dockerHost: host.dockerHost,
        timeoutMs: 6_000,
        signal,
      }).catch(() => ({ code: 1, stdout: "", stderr: "" }));
      if (volRes.code === 0 && volRes.stdout.trim()) {
        this.cacheSummary(pubkey, { hostId: host.id, image: host.defaultImage }, host.id);
        return host;
      }
    }
    return LOCAL_HOST;
  }

  defaultImageFor(pubkey, hostId) {
    if (this.summaryCache[pubkey]?.image) return this.summaryCache[pubkey].image;
    return this.getHost(hostId).defaultImage || DEFAULT_LOCAL_IMAGE;
  }

  async execDocker(args, { dockerHost = "", stdin, timeoutMs = 30_000, signal, onOutput } = {}) {
    if (!this.host.spawn) {
      throw new Error("Hivepod requires Buzz Desktop host process support.");
    }
    if (signal?.aborted) {
      throw new Error("Operation cancelled.");
    }
    const fullArgs = dockerHost ? ["-H", dockerHost, ...args] : args;
    let stdout = "";
    let stderr = "";
    const proc = await this.host.spawn("docker", {
      args: fullArgs,
      onStdout: (chunk) => {
        const txt = asString(chunk);
        stdout += txt;
        onOutput?.(txt);
      },
      onStderr: (chunk) => {
        const txt = asString(chunk);
        stderr += txt;
        onOutput?.(txt);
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

  async listDockerVolumes(hostId = "local", signal) {
    const host = this.getHost(hostId);
    if (host.kind === "daemon") {
      const st = await this.getDaemonClient(host)
        .rpc("system.status", {}, { timeoutMs: 12_000, signal })
        .catch(() => null);
      return Array.isArray(st?.volumes) ? st.volumes : [];
    }
    const dockerHost = this.resolveDockerHost(hostId);
    if (!dockerHost && this.host.runCommand) {
      const raw = await this.host.runCommand("docker-volumes");
      if (!raw) return [];
      return raw
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
    const res = await this.execDocker(["volume", "ls", "--format", "{{.Name}}"], {
      dockerHost,
      timeoutMs: 12_000,
      signal,
    }).catch(() => ({ code: 1, stdout: "", stderr: "" }));
    if (res.code !== 0) return [];
    return res.stdout
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async checkDockerStatus(hostId = "local", signal) {
    const host = this.getHost(hostId);
    if (host.kind === "daemon") {
      try {
        return await this.getDaemonClient(host).rpc("system.status", {}, { timeoutMs: 12_000, signal });
      } catch (err) {
        return { ok: false, version: null, images: [], volumes: [], error: errorMessage(err) };
      }
    }
    const dockerHost = this.resolveDockerHost(hostId);
    if (!dockerHost) {
      const anyRt = this.runtimesByKey.values().next().value;
      if (anyRt) return anyRt.checkDockerStatus();
    }
    const [verRes, imgRes, volRes] = await Promise.all([
      this.execDocker(["version", "--format", "{{.Server.Version}}"], {
        dockerHost,
        timeoutMs: 12_000,
        signal,
      }).catch((err) => ({ code: 1, stdout: "", stderr: errorMessage(err) })),
      this.execDocker(["images", "--format", "{{.Repository}}:{{.Tag}}"], {
        dockerHost,
        timeoutMs: 12_000,
        signal,
      }).catch(() => ({ code: 1, stdout: "", stderr: "" })),
      this.execDocker(["volume", "ls", "--format", "{{.Name}}"], {
        dockerHost,
        timeoutMs: 12_000,
        signal,
      }).catch(() => ({ code: 1, stdout: "", stderr: "" })),
    ]);
    const version = verRes.code === 0 ? verRes.stdout.trim() : null;
    const images =
      imgRes.code === 0
        ? imgRes.stdout
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter((s) => s && s !== "<none>:<none>")
        : [];
    const volumes =
      volRes.code === 0
        ? volRes.stdout
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    return {
      ok: Boolean(version),
      version,
      images,
      volumes,
      error: verRes.code !== 0 ? verRes.stderr.trim() || `Docker unreachable on ${dockerHost || "local"}` : "",
    };
  }

  async pullImage(image, hostId = "local", { onProgress, signal } = {}) {
    const host = this.getHost(hostId);
    if (host.kind === "daemon") {
      const client = this.getDaemonClient(host);
      const stop = onProgress
        ? client.onEvent((event, data) => {
            if (event === "pull.progress" && data?.chunk) onProgress(asString(data.chunk));
          })
        : () => {};
      try {
        await client.rpc("system.pullImage", { image: asString(image).trim() || host.defaultImage }, {
          timeoutMs: 10 * 60_000,
          signal,
        });
        return true;
      } finally {
        stop();
      }
    }
    const dockerHost = this.resolveDockerHost(hostId);
    const cleanImage = asString(image).trim();
    if (!cleanImage) throw new Error("Image name is required.");
    const res = await this.execDocker(["pull", cleanImage], {
      dockerHost,
      timeoutMs: 10 * 60_000,
      signal,
      onOutput: onProgress,
    });
    if (res.code !== 0) {
      throw new Error(
        `Failed to pull ${cleanImage}${dockerHost ? ` on ${dockerHost}` : ""}: ${res.stderr.trim() || res.stdout.trim() || `exit ${res.code}`}`,
      );
    }
    return true;
  }

  async ensureImagePresent(image, hostId = "local", { autoPull = true, signal } = {}) {
    const dockerHost = this.resolveDockerHost(hostId);
    const cleanImage = asString(image).trim() || this.getHost(hostId).defaultImage || DEFAULT_LOCAL_IMAGE;
    const inspect = await this.execDocker(["image", "inspect", "--format", "{{.Id}}", cleanImage], {
      dockerHost,
      timeoutMs: 12_000,
      signal,
    });
    if (inspect.code === 0 && inspect.stdout.trim()) return cleanImage;
    if (autoPull && cleanImage.includes("/")) {
      await this.pullImage(cleanImage, hostId, { signal });
      return cleanImage;
    }
    throw new Error(
      dockerHost
        ? `Image '${cleanImage}' is not present on ${dockerHost}. Pull a registry image (e.g. ${DEFAULT_REMOTE_IMAGE}) in Settings → Plugins → Hivepod → Hosts, or build '${cleanImage}' on that server.`
        : `Image '${cleanImage}' is not built locally yet. Run 'docker build -t ${cleanImage} .' or pull '${DEFAULT_REMOTE_IMAGE}'.`,
    );
  }

  async listStandaloneContainers(hostId = "local", signal) {
    const host = this.getHost(hostId);
    if (host.kind === "daemon") {
      const res = await this.getDaemonClient(host).rpc("agents.list", {}, { timeoutMs: 12_000, signal });
      return (Array.isArray(res?.agents) ? res.agents : []).map((row) => ({
        ...row,
        hostId: host.id,
      }));
    }
    const dockerHost = this.resolveDockerHost(hostId);
    const fmt =
      '{{.Names}}\t{{.State}}\t{{.Status}}\t{{.Label "buzz.agent.pubkey"}}\t{{.Label "buzz.agent.name"}}\t{{.Label "buzz.agent.runtime"}}\t{{.Image}}';
    const res = await this.execDocker(
      ["ps", "-a", "--filter", "label=buzz.agent.standalone=true", "--format", fmt],
      { dockerHost, timeoutMs: 12_000, signal },
    );
    if (res.code !== 0) {
      throw new Error(res.stderr.trim() || `Could not list containers on ${dockerHost || "local"}`);
    }
    return res.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [containerName, state, status, pubkey, name, runtime, image] = line.split("\t");
        return {
          hostId,
          containerName: containerName || "",
          state: state || "unknown",
          running: state === "running",
          status: status || state || "unknown",
          pubkey: pubkey || "",
          name: name || containerName || "",
          runtime: runtime || "antigravity",
          image: image || "",
        };
      });
  }

  async checkVolumeAuth(runtimeKey, image, homeVol, hostId = "local", signal) {
    const spec = standaloneSpecFor(runtimeKey);
    if (!spec || !homeVol) return false;
    const host = this.getHost(hostId);
    if (host.kind === "daemon") {
      const res = await this.getDaemonClient(host)
        .rpc("login.check", { runtimeKey, volumeName: homeVol, image }, { timeoutMs: 12_000, signal })
        .catch(() => ({ signedIn: false }));
      return Boolean(res?.signedIn);
    }
    const dockerHost = this.resolveDockerHost(hostId);
    if (!dockerHost) {
      const rt = this.runtimesByKey.get(runtimeKey);
      if (rt) return rt.checkVolumeAuth(image, homeVol);
    }
    const volumes = await this.listDockerVolumes(hostId, signal);
    if (!volumes.includes(homeVol)) return false;
    const img = image || this.getHost(hostId).defaultImage || DEFAULT_LOCAL_IMAGE;
    const res = await this.execDocker(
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
        "-v",
        `${homeVol}:/home/agent:ro`,
        "--entrypoint",
        "sh",
        img,
        "-c",
        spec.authCheckCmd,
      ],
      { dockerHost, timeoutMs: 10_000, signal },
    );
    return res.code === 0;
  }

  async prepareVolumeForLogin(spec, image, homeVol, workspaceVol, hostId = "local", signal) {
    const dockerHost = this.resolveDockerHost(hostId);
    const img = await this.ensureImagePresent(image, hostId, { signal });
    const mkdirs = spec.initDirs.join(" ");
    const script = [
      "set -e",
      workspaceVol ? "chown 1000:1000 /workspace /dst" : "chown 1000:1000 /dst",
      `mkdir -p ${mkdirs}`,
      `chown -R 1000:1000 ${spec.chownPaths}`,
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
      img,
      "-c",
      script,
    ];
    const res = await this.execDocker(args, { dockerHost, timeoutMs: 20_000, signal });
    if (res.code !== 0) {
      throw new Error(
        `Could not initialize volume ${homeVol} (exit ${res.code})${res.stderr.trim() ? `: ${res.stderr.trim()}` : ""}`,
      );
    }
    return img;
  }

  async syncPiConfig(image, homeVol, payload, hostId = "local", signal) {
    if (!homeVol) throw new Error("Valid volume name is required.");
    const host = this.getHost(hostId);
    let result;
    if (host.kind === "daemon") {
      result = await this.getDaemonClient(host).rpc(
        "pi.syncConfig",
        {
          volumeName: homeVol,
          image: image || host.defaultImage,
          modelsJson: payload?.modelsJson,
          authJson: payload?.authJson,
          settingsJson: payload?.settingsJson,
          defaultProvider: payload?.defaultProvider,
          defaultModel: payload?.defaultModel,
        },
        { timeoutMs: 30_000, signal },
      );
    } else {
      const dockerHost = this.resolveDockerHost(hostId);
      const built = buildPiConfigEnvelope(payload);
      const img = await this.ensureImagePresent(image, hostId, { signal });
      const res = await this.execDocker(
        [
          "run",
          "--rm",
          "-i",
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
          `${homeVol}:/dst`,
          "--entrypoint",
          "node",
          img,
          "-e",
          PI_CONFIG_WRITER_SCRIPT,
        ],
        { dockerHost, stdin: `${built.envelope}\n`, timeoutMs: 25_000, signal },
      );
      if (res.code !== 0) {
        throw new Error(
          `Failed to sync Pi config into ${homeVol}: ${res.stderr.trim() || `exit ${res.code}`}`,
        );
      }
      result = {
        ok: true,
        volume: homeVol,
        providers: built.providers,
        authKeys: built.authKeys,
        defaultProvider: built.defaultProvider,
        defaultModel: built.defaultModel,
      };
    }
    const piRt = this.runtimesByKey.get("pi");
    if (piRt) {
      piRt.modelCache = null;
      writeStorage(piRt.modelCacheKey, null);
      piRt.notify();
    }
    this.notify();
    return result;
  }

  async startInteractiveLogin(runtimeKey, image, homeVol, workspaceVol, hostId = "local") {
    const spec = standaloneSpecFor(runtimeKey);
    const loginSpec = spec?.login;
    if (!spec || !loginSpec || loginSpec.mode === "terminal") {
      const host = this.getHost(hostId);
      throw new Error(
        `Run '${terminalLoginCommand(spec, homeVol, image || host.defaultImage || DEFAULT_LOCAL_IMAGE, host.dockerHost)}' in your terminal.`,
      );
    }
    const host = this.getHost(hostId);
    if (host.kind === "daemon") {
      const client = this.getDaemonClient(host);
      let sessionId = "";
      let resolveDone;
      const done = new Promise((resolve) => {
        resolveDone = resolve;
      });
      const stopEvents = client.onEvent((event, data) => {
        if (event === "login.done" && data?.sessionId && data.sessionId === sessionId) {
          stopEvents();
          resolveDone(data);
        }
      });
      let info;
      try {
        info = await client.rpc(
          "login.start",
          { runtimeKey, volumeName: homeVol, image: image || host.defaultImage },
          { timeoutMs: 35_000 },
        );
        sessionId = info.sessionId;
      } catch (err) {
        stopEvents();
        throw err;
      }
      return {
        infoPromise: Promise.resolve({ url: info.url, deviceCode: info.deviceCode || "" }),
        submitCode: async (codeOrUrl) => {
          const clean = asString(codeOrUrl).trim();
          if (!clean) throw new Error("Paste the authorization code first.");
          await client.rpc("login.submit", { sessionId, code: clean }, { timeoutMs: 15_000 });
        },
        cancel: async () => {
          stopEvents();
          await client.rpc("login.cancel", { sessionId }, { timeoutMs: 10_000 }).catch(() => undefined);
          resolveDone({ ok: false, cancelled: true });
        },
        done,
      };
    }
    const dockerHost = this.resolveDockerHost(hostId);
    if (!dockerHost) {
      const rt = this.runtimesByKey.get(runtimeKey);
      if (rt) return rt.startInteractiveLogin({ image }, homeVol, workspaceVol);
    }
    if (!this.host.spawn) {
      throw new Error("Sign-in requires Buzz Desktop host process support.");
    }
    const img = await this.prepareVolumeForLogin(spec, image, homeVol, workspaceVol, hostId);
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

    const containerName = `${spec.volPrefix}-login-${Date.now().toString(36)}-${this.loginSeq++}`;
    const args = [
      ...(dockerHost ? ["-H", dockerHost] : []),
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
      img,
      ...loginSpec.cmd,
    ];
    const proc = await this.host.spawn("docker", {
      args,
      onStdout: handleChunk,
      onStderr: handleChunk,
    });
    this.activeLogins.add(proc);

    const urlTimer = setTimeout(() => {
      if (!infoResolved) {
        infoResolved = true;
        rejectInfo(
          new Error(`Timed out waiting for sign-in link from ${loginSpec.cmd.join(" ")}.`),
        );
      }
    }, 25_000);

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
      if (cancelled) return { ok: false, cancelled: true };
      if (code === 0) return { ok: true, output: stripAnsi(output).trim() };
      return {
        ok: false,
        error:
          stripAnsi(output).trim() ||
          `${spec.shortLabel} sign-in failed (exit ${code ?? "signal"}).`,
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

  async logoutVolume(runtimeKey, image, homeVol, hostId = "local", signal) {
    const spec = standaloneSpecFor(runtimeKey);
    if (!spec || !homeVol) return;
    const host = this.getHost(hostId);
    if (host.kind === "daemon") {
      await this.getDaemonClient(host).rpc(
        "login.logout",
        { runtimeKey, volumeName: homeVol, image: image || host.defaultImage },
        { timeoutMs: 15_000, signal },
      );
      return;
    }
    const dockerHost = this.resolveDockerHost(hostId);
    if (!dockerHost) {
      const rt = this.runtimesByKey.get(runtimeKey);
      if (rt) return rt.logoutVolume(image, homeVol);
    }
    const volumes = await this.listDockerVolumes(hostId, signal);
    if (!volumes.includes(homeVol)) return;
    const img = image || this.getHost(hostId).defaultImage || DEFAULT_LOCAL_IMAGE;
    await this.execDocker(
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
        "-v",
        `${homeVol}:/home/agent`,
        "--entrypoint",
        "sh",
        img,
        "-c",
        spec.logoutCmd,
      ],
      { dockerHost, timeoutMs: 10_000, signal },
    );
  }

  async ensureVolumesSeeded(pubkey, cfg, hostId, signal) {
    const targetHostId = hostId || cfg.hostId || "local";
    const dockerHost = this.resolveDockerHost(targetHostId);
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
      const existing = await this.listDockerVolumes(targetHostId, signal);
      if (existing.includes(cfg.authVolume)) {
        args.push("-v", `${cfg.authVolume}:/src:ro`);
      }
    }
    const img = cfg.image || this.getHost(targetHostId).defaultImage || DEFAULT_LOCAL_IMAGE;
    args.push("--entrypoint", "sh", img, "-c", scriptLines.join("\n"));

    const res = await this.execDocker(args, { dockerHost, timeoutMs: 25_000, signal });
    if (res.code !== 0) {
      throw new Error(
        `Failed to initialize sandbox volumes (exit ${res.code})${res.stderr.trim() ? `: ${res.stderr.trim()}` : ""}`,
      );
    }
  }

  async runCtl(
    pubkey,
    action,
    { hostId, payload, image, network = false, readOnly = false, timeoutMs = 25_000, signal } = {},
  ) {
    const resolvedHost = hostId ? this.getHost(hostId) : await this.discoverHostForPubkey(pubkey, signal);
    const dockerHost = resolvedHost.dockerHost;
    const { containerName, homeVol } = this.namesFor(pubkey);
    const img = image || this.defaultImageFor(pubkey, resolvedHost.id);
    const stdinStr = payload !== undefined ? `${JSON.stringify(payload)}\n` : undefined;

    // Fast path: docker exec into the already-running container
    const execArgs = ["exec"];
    if (stdinStr !== undefined) execArgs.push("-i");
    execArgs.push(containerName, "/usr/local/bin/buzz-standalone-ctl", action);
    const execRes = await this.execDocker(execArgs, { dockerHost, stdin: stdinStr, timeoutMs, signal });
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
    const runRes = await this.execDocker(runArgs, { dockerHost, stdin: stdinStr, timeoutMs, signal });
    if (runRes.code !== 0) {
      const msg = runRes.stderr.trim() || execRes.stderr.trim() || `exit ${runRes.code}`;
      throw new Error(`buzz-standalone-ctl ${action} failed: ${msg}`);
    }
    return runRes.stdout.trim() ? JSON.parse(runRes.stdout.trim()) : {};
  }

  async writeToolsEnv(pubkey, enabledTools, { hostId, image, signal } = {}) {
    const resolvedHost = hostId ? this.getHost(hostId) : await this.discoverHostForPubkey(pubkey, signal);
    const entries = this.compileToolsEntries(enabledTools);
    const hasEntries = Object.keys(entries).length > 0;
    try {
      await this.runCtl(pubkey, "set-tools", {
        hostId: resolvedHost.id,
        image,
        payload: hasEntries ? { entries } : { clear: true },
        signal,
      });
      return Object.keys(entries).sort();
    } catch (err) {
      // Backwards-compatible fallback for images built before `set-tools` existed.
      if (!/unknown action/i.test(errorMessage(err))) throw err;
    }

    const dockerHost = resolvedHost.dockerHost;
    const { homeVol } = this.namesFor(pubkey);
    const img = image || this.defaultImageFor(pubkey, resolvedHost.id);
    const content = hasEntries
      ? `# Auto-generated by Hivepod. Do not commit.\n${serializeEnvEntries(entries)}\n`
      : "";
    const script = hasEntries
      ? "umask 077 && mkdir -p /home/agent/.config/buzz-sandbox && cat > /home/agent/.config/buzz-sandbox/tools.env && chmod 0600 /home/agent/.config/buzz-sandbox/tools.env"
      : "rm -f /home/agent/.config/buzz-sandbox/tools.env";
    const res = await this.execDocker(
      [
        "run",
        "--rm",
        ...(hasEntries ? ["-i"] : []),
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
        img,
        "-c",
        script,
      ],
      { dockerHost, stdin: hasEntries ? content : undefined, timeoutMs: 20_000, signal },
    );
    if (res.code !== 0) {
      throw new Error(`Failed to write tools.env into volume: ${res.stderr.trim() || `exit ${res.code}`}`);
    }
    return Object.keys(entries).sort();
  }

  async recreateAndStartContainer(pubkey, meta, hostIdOverride, signal) {
    const resolvedHost = hostIdOverride
      ? this.getHost(hostIdOverride)
      : await this.discoverHostForPubkey(pubkey, signal);
    const dockerHost = resolvedHost.dockerHost;
    const { slug, containerName, homeVol, workspaceVol } = this.namesFor(pubkey);
    const image = meta.image || this.defaultImageFor(pubkey, resolvedHost.id);

    // Stop & remove any existing container with the same name
    await this.execDocker(["rm", "-f", containerName], {
      dockerHost,
      timeoutMs: 15_000,
      signal,
    }).catch(() => undefined);

    const isLoopback =
      !dockerHost &&
      /^wss?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test(asString(meta.community).trim());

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
      `buzz.agent.host=${resolvedHost.id}`,
      "--label",
      `buzz.agent.pubkey=${pubkey}`,
      "--label",
      `buzz.agent.name=${asString(meta.name || slug).replace(/[\r\n]/g, " ")}`,
      "--label",
      `buzz.agent.runtime=${meta.runtime || "antigravity"}`,
      image,
    );

    const res = await this.execDocker(args, { dockerHost, timeoutMs: 30_000, signal });
    if (res.code !== 0) {
      throw new Error(
        `Failed to start standalone container ${containerName} (exit ${res.code})${res.stderr.trim() ? `: ${res.stderr.trim()}` : ""}`,
      );
    }
    this.cacheSummary(pubkey, meta, resolvedHost.id);
  }

  _intentStorageKey(hostId, name) {
    return `${REG_INTENT_PREFIX}${safeSlug(hostId || "local", 24)}:${shortHash(asString(name).trim().toLowerCase())}`;
  }

  _readIntent(hostId, name) {
    const rec = readStorage(this._intentStorageKey(hostId, name), null);
    if (!rec || typeof rec !== "object" || typeof rec.pubkey !== "string") return null;
    if (Date.now() - Number(rec.at || 0) > REG_INTENT_TTL_MS) {
      writeStorage(this._intentStorageKey(hostId, name), null);
      return null;
    }
    return rec;
  }

  _saveIntent(hostId, name, pubkey) {
    writeStorage(this._intentStorageKey(hostId, name), {
      hostId,
      name,
      pubkey,
      at: Date.now(),
    });
  }

  _clearIntentForPubkey(pubkey) {
    try {
      if (typeof localStorage === "undefined") return;
      for (let i = localStorage.length - 1; i >= 0; i -= 1) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(REG_INTENT_PREFIX)) continue;
        const val = readStorage(k, null);
        if (val?.pubkey === pubkey) localStorage.removeItem(k);
      }
    } catch {
      // Ignore storage errors.
    }
  }

  async provision({ name, picture, community, config, signal }) {
    const cfg = normalizeStandaloneConfig(config);
    const host = this.getHost(cfg.hostId);
    if (host.kind === "daemon") {
      const res = await this.getDaemonClient(host).rpc(
        "agents.provision",
        { name, picture, community, config: { ...cfg, image: cfg.image || host.defaultImage } },
        { timeoutMs: 10 * 60_000, signal },
      );
      this.cacheSummary(res.pubkey, { ...cfg, hostId: host.id, image: cfg.image || host.defaultImage }, host.id);
      return res;
    }
    const img = await this.ensureImagePresent(cfg.image, host.id, { signal });
    cfg.image = img;
    cfg.hostId = host.id;

    // Replay previous unactivated provision for the same (host, name) if its volume still exists.
    const pending = this._readIntent(host.id, name);
    if (pending?.pubkey) {
      const existing = await this.runCtl(pending.pubkey, "get-config", {
        hostId: host.id,
        image: img,
        readOnly: true,
        signal,
      }).catch(() => null);
      if (existing?.pubkey === pending.pubkey) {
        this.cacheSummary(pending.pubkey, { ...existing, hostId: host.id, image: img }, host.id);
        return { pubkey: pending.pubkey, ...(picture ? { picture } : {}) };
      }
    }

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
        img,
        "keygen",
      ],
      { dockerHost: host.dockerHost, timeoutMs: 25_000, signal },
    );
    if (keyRes.code !== 0 || !keyRes.stdout.trim()) {
      throw new Error(
        `Failed to generate agent keypair in ${img}: ${keyRes.stderr.trim() || `exit ${keyRes.code}`}`,
      );
    }
    const { privkey_hex: privkeyHex, pubkey } = JSON.parse(keyRes.stdout.trim());
    if (!pubkey || !/^[0-9a-f]{64}$/.test(pubkey)) {
      throw new Error("buzz-standalone-ctl keygen returned an invalid pubkey");
    }

    await this.ensureVolumesSeeded(pubkey, cfg, host.id, signal);
    const meta = await this.runCtl(pubkey, "init-agent", {
      hostId: host.id,
      image: img,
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
    if (cfg.enabledTools.length > 0) {
      await this.writeToolsEnv(pubkey, cfg.enabledTools, { hostId: host.id, image: img, signal });
    }
    this._saveIntent(host.id, name, pubkey);
    this.cacheSummary(pubkey, meta, host.id);
    return { pubkey, ...(picture ? { picture } : {}) };
  }

  async activate({ pubkey, name, community, auth, config, signal }) {
    this._clearIntentForPubkey(pubkey);
    const resolvedHost = config?.hostId
      ? this.getHost(config.hostId)
      : await this.discoverHostForPubkey(pubkey, signal);
    if (resolvedHost.kind === "daemon") {
      await this.getDaemonClient(resolvedHost).rpc(
        "agents.activate",
        { pubkey, name, community, auth, config },
        { timeoutMs: 10 * 60_000, signal },
      );
      this.cacheSummary(pubkey, { ...(config || {}), hostId: resolvedHost.id }, resolvedHost.id);
      return;
    }
    let existing = {};
    try {
      existing = await this.getConfig(pubkey, signal, resolvedHost.id);
    } catch {
      // Fresh volume or retry before init.
    }
    const cfg = normalizeStandaloneConfig(
      config !== undefined ? { ...existing, ...config, hostId: resolvedHost.id } : { ...existing, hostId: resolvedHost.id },
    );
    cfg.image = await this.ensureImagePresent(cfg.image, resolvedHost.id, { signal });
    await this.ensureVolumesSeeded(pubkey, cfg, resolvedHost.id, signal);

    const updated = await this.runCtl(pubkey, "set-config", {
      hostId: resolvedHost.id,
      image: cfg.image,
      payload: {
        ...cfg,
        name,
        community,
        auth,
      },
      signal,
    });

    if (cfg.enabledTools.length > 0 || (Array.isArray(config?.enabledTools) && config.enabledTools.length === 0)) {
      await this.writeToolsEnv(pubkey, cfg.enabledTools, {
        hostId: resolvedHost.id,
        image: cfg.image,
        signal,
      });
    }

    await this.runCtl(pubkey, "publish-profile", {
      hostId: resolvedHost.id,
      image: cfg.image,
      network: true,
      payload: { name, community },
      timeoutMs: 25_000,
      signal,
    });

    await this.recreateAndStartContainer(pubkey, updated, resolvedHost.id, signal);
  }

  async profile({ pubkey, community, name, picture, signal }) {
    const host = await this.discoverHostForPubkey(pubkey, signal);
    if (host.kind === "daemon") {
      await this.getDaemonClient(host).rpc(
        "agents.profile",
        { pubkey, community, name, picture: picture || "" },
        { timeoutMs: 30_000, signal },
      );
      return;
    }
    await this.runCtl(pubkey, "publish-profile", {
      hostId: host.id,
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
    const host = await this.discoverHostForPubkey(pubkey, signal);
    if (host.kind === "daemon") {
      const res = await this.getDaemonClient(host).rpc(
        "agents.getInstructions",
        { pubkey },
        { timeoutMs: 20_000, signal },
      );
      return asString(res?.instructions);
    }
    const res = await this.runCtl(pubkey, "get-instructions", { hostId: host.id, readOnly: true, signal });
    return asString(res?.instructions);
  }

  async setInstructions({ pubkey, instructions, signal }) {
    const host = await this.discoverHostForPubkey(pubkey, signal);
    if (host.kind === "daemon") {
      await this.getDaemonClient(host).rpc(
        "agents.setInstructions",
        { pubkey, instructions: asString(instructions) },
        { timeoutMs: 30_000, signal },
      );
      return;
    }
    await this.runCtl(pubkey, "set-instructions", {
      hostId: host.id,
      payload: { instructions: asString(instructions) },
      signal,
    });
    const { containerName } = this.namesFor(pubkey);
    const status = await this.getContainerStatus(pubkey, signal, host.id);
    if (status.running) {
      await this.execDocker(["restart", containerName], {
        dockerHost: host.dockerHost,
        timeoutMs: 20_000,
        signal,
      });
    }
  }

  async remove({ pubkey, signal }) {
    this._clearIntentForPubkey(pubkey);
    const host = await this.discoverHostForPubkey(pubkey, signal);
    if (host.kind === "daemon") {
      await this.getDaemonClient(host)
        .rpc("agents.remove", { pubkey }, { timeoutMs: 30_000, signal })
        .catch(() => undefined);
      this.deleteSummary(pubkey);
      return;
    }
    const { containerName, workspaceVol, homeVol } = this.namesFor(pubkey);
    await this.execDocker(["rm", "-f", containerName], {
      dockerHost: host.dockerHost,
      timeoutMs: 20_000,
      signal,
    }).catch(() => undefined);
    await this.execDocker(["volume", "rm", "-f", workspaceVol, homeVol], {
      dockerHost: host.dockerHost,
      timeoutMs: 20_000,
      signal,
    }).catch(() => undefined);
    this.deleteSummary(pubkey);
  }

  async getConfig(pubkey, signal, hostIdOverride) {
    const host = hostIdOverride
      ? this.getHost(hostIdOverride)
      : await this.discoverHostForPubkey(pubkey, signal);
    if (host.kind === "daemon") {
      const meta = await this.getDaemonClient(host).rpc(
        "agents.getConfig",
        { pubkey },
        { timeoutMs: 20_000, signal },
      );
      const merged = { ...meta, hostId: host.id };
      this.cacheSummary(pubkey, merged, host.id);
      return merged;
    }
    const meta = await this.runCtl(pubkey, "get-config", {
      hostId: host.id,
      readOnly: true,
      signal,
    });
    const merged = { ...meta, hostId: host.id };
    this.cacheSummary(pubkey, merged, host.id);
    return merged;
  }

  async saveAndRestart(agent, draft, signal) {
    const cfg = normalizeStandaloneConfig(draft);
    const host = await this.discoverHostForPubkey(agent.pubkey, signal);
    cfg.hostId = host.id;
    if (host.kind === "daemon") {
      const updated = await this.getDaemonClient(host).rpc(
        "agents.updateConfig",
        {
          pubkey: agent.pubkey,
          name: agent.name,
          community: agent.relay,
          config: cfg,
        },
        { timeoutMs: 10 * 60_000, signal },
      );
      const merged = { ...updated, hostId: host.id };
      this.cacheSummary(agent.pubkey, merged, host.id);
      return merged;
    }
    cfg.image = await this.ensureImagePresent(cfg.image, host.id, { signal });
    await this.ensureVolumesSeeded(agent.pubkey, cfg, host.id, signal);
    const updated = await this.runCtl(agent.pubkey, "set-config", {
      hostId: host.id,
      image: cfg.image,
      payload: {
        ...cfg,
        name: agent.name,
        community: agent.relay,
      },
      signal,
    });
    const toolKeys = await this.writeToolsEnv(agent.pubkey, cfg.enabledTools, {
      hostId: host.id,
      image: cfg.image,
      signal,
    });
    await this.recreateAndStartContainer(agent.pubkey, updated, host.id, signal);
    return { ...updated, hostId: host.id, toolKeys };
  }

  async getContainerStatus(pubkey, signal, hostIdOverride) {
    const host = hostIdOverride
      ? this.getHost(hostIdOverride)
      : await this.discoverHostForPubkey(pubkey, signal);
    if (host.kind === "daemon") {
      const st = await this.getDaemonClient(host).rpc(
        "agents.status",
        { pubkey },
        { timeoutMs: 12_000, signal },
      );
      return { ...st, host };
    }
    const { containerName } = this.namesFor(pubkey);
    const res = await this.execDocker(
      [
        "inspect",
        "--format",
        "{{.State.Status}}|{{.State.Running}}|{{.State.StartedAt}}|{{.RestartCount}}",
        containerName,
      ],
      { dockerHost: host.dockerHost, timeoutMs: 10_000, signal },
    );
    if (res.code !== 0 || !res.stdout.trim()) {
      return {
        exists: false,
        status: "missing",
        running: false,
        startedAt: "",
        restartCount: 0,
        host,
      };
    }
    const [status, runningRaw, startedAt, restartsRaw] = res.stdout.trim().split("|");
    return {
      exists: true,
      status: status || "unknown",
      running: runningRaw === "true",
      startedAt: startedAt || "",
      restartCount: Number(restartsRaw) || 0,
      host,
    };
  }

  async stopContainer(pubkey, signal, hostIdOverride) {
    const host = hostIdOverride
      ? this.getHost(hostIdOverride)
      : await this.discoverHostForPubkey(pubkey, signal);
    if (host.kind === "daemon") {
      await this.getDaemonClient(host).rpc("agents.stop", { pubkey }, { timeoutMs: 25_000, signal });
      return;
    }
    const { containerName } = this.namesFor(pubkey);
    await this.execDocker(["stop", containerName], {
      dockerHost: host.dockerHost,
      timeoutMs: 20_000,
      signal,
    });
  }

  async startOrRestartContainerByName(containerName, hostId = "local", action = "restart", signal, pubkey = "") {
    const host = this.getHost(hostId);
    if (host.kind === "daemon") {
      const method = action === "stop" ? "agents.stop" : action === "start" ? "agents.start" : "agents.restart";
      await this.getDaemonClient(host).rpc(method, { pubkey }, { timeoutMs: 30_000, signal });
      return;
    }
    const dockerHost = this.resolveDockerHost(hostId);
    const cmd = action === "stop" ? "stop" : action === "start" ? "start" : "restart";
    const res = await this.execDocker([cmd, containerName], {
      dockerHost,
      timeoutMs: 25_000,
      signal,
    });
    if (res.code !== 0) {
      throw new Error(res.stderr.trim() || `docker ${cmd} ${containerName} failed (exit ${res.code})`);
    }
  }

  async restartContainer(pubkey, signal, hostIdOverride) {
    const host = hostIdOverride
      ? this.getHost(hostIdOverride)
      : await this.discoverHostForPubkey(pubkey, signal);
    if (host.kind === "daemon") {
      await this.getDaemonClient(host).rpc("agents.restart", { pubkey }, { timeoutMs: 35_000, signal });
      return;
    }
    const meta = await this.getConfig(pubkey, signal, host.id);
    await this.recreateAndStartContainer(pubkey, meta, host.id, signal);
  }

  async getContainerLogs(pubkey, tail = 80, signal) {
    const host = await this.discoverHostForPubkey(pubkey, signal);
    if (host.kind === "daemon") {
      const res = await this.getDaemonClient(host).rpc(
        "agents.logs",
        { pubkey, tail },
        { timeoutMs: 15_000, signal },
      );
      return asString(res?.logs);
    }
    const { containerName } = this.namesFor(pubkey);
    const res = await this.execDocker(["logs", "--tail", String(tail), containerName], {
      dockerHost: host.dockerHost,
      timeoutMs: 12_000,
      signal,
    });
    return `${res.stdout}${res.stderr}`.trim();
  }

  async listTranscripts(pubkey, signal) {
    const host = await this.discoverHostForPubkey(pubkey, signal);
    if (host.kind === "daemon") {
      const res = await this.getDaemonClient(host).rpc(
        "agents.transcripts.list",
        { pubkey },
        { timeoutMs: 15_000, signal },
      );
      return Array.isArray(res?.conversations) ? res.conversations : [];
    }
    const res = await this.runCtl(pubkey, "transcripts-list", {
      hostId: host.id,
      readOnly: true,
      timeoutMs: 12_000,
      signal,
    });
    return Array.isArray(res?.conversations) ? res.conversations : [];
  }

  async readTranscript(pubkey, convKey, signal) {
    if (!convKey) return undefined;
    const host = await this.discoverHostForPubkey(pubkey, signal);
    if (host.kind === "daemon") {
      const res = await this.getDaemonClient(host).rpc(
        "agents.transcripts.read",
        { pubkey, key: convKey },
        { timeoutMs: 15_000, signal },
      );
      return res?.transcript || undefined;
    }
    const res = await this.runCtl(pubkey, "transcripts-read", {
      hostId: host.id,
      readOnly: true,
      payload: { key: convKey },
      timeoutMs: 12_000,
      signal,
    });
    return res?.transcript || undefined;
  }

  async clearTranscript(pubkey, convKey, signal) {
    const host = await this.discoverHostForPubkey(pubkey, signal);
    if (host.kind === "daemon") {
      await this.getDaemonClient(host).rpc(
        "agents.transcripts.clear",
        { pubkey, key: convKey || "" },
        { timeoutMs: 15_000, signal },
      );
      return;
    }
    await this.runCtl(pubkey, "transcripts-clear", {
      hostId: host.id,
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

  const PiConfigSyncSection = createPiConfigSyncSection(React, h, selectStyle, textareaStyle);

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

  function useManagerVersion() {
    const [ver, setVer] = React.useState(0);
    React.useEffect(() => manager.subscribe(() => setVer((v) => v + 1)), []);
    return ver;
  }

  function openHivepodSettings(tab) {
    const nav = ctx.reflect.get("navigation");
    if (!nav?.open) return;
    void nav.open({
      version: 1,
      kind: "settings",
      section: "buzz-agent.hivepod/hivepod",
      ...(tab ? { route: { version: 1, params: tab } } : {}),
    });
  }

  function hostDisplayLabel(host) {
    if (!host || host.builtin) return "Local Docker";
    if (host.kind === "daemon") {
      const role = host.user?.role ? ` · ${host.user.role}` : "";
      return `${host.name} (${host.displayHost || "daemon"}${role})`;
    }
    return `${host.name} (${host.dockerHost})`;
  }

  function ToolSelectorCard({ hostId = "local", enabledTools, activeToolKeys = [], disabled, onChange }) {
    const version = useManagerVersion();
    const ui = ctx.reflect.get("ui");
    const nav = ctx.reflect.get("navigation");
    const host = manager.getHost(hostId);
    const [summary, setSummary] = React.useState([]);
    const [loading, setLoading] = React.useState(false);

    React.useEffect(() => {
      let alive = true;
      setLoading(host.kind === "daemon");
      void manager
        .getToolsSummaryForHost(host.id)
        .then((rows) => {
          if (alive) setSummary(rows);
        })
        .catch(() => {
          if (alive) setSummary([]);
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
      return () => {
        alive = false;
      };
    }, [host.id, host.kind, version]);

    const selected = new Set(Array.isArray(enabledTools) ? enabledTools : []);
    const configuredDefs = summary.filter((d) => d.configured);
    const unconfiguredCount = Math.max(0, summary.length - configuredDefs.length);
    const canManage = host.kind !== "daemon" || host.user?.role === "admin";

    const btn = (label, onClick, opts = {}) =>
      ui?.Button
        ? h(ui.Button, { type: "button", size: "sm", onClick, ...opts }, label)
        : h("button", { type: "button", onClick, ...opts }, label);

    const toggle = (toolId) => {
      const next = new Set(selected);
      if (next.has(toolId)) next.delete(toolId);
      else next.add(toolId);
      onChange([...next]);
    };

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
        h(
          "strong",
          { style: { fontSize: "0.875rem" } },
          `Tools & Credentials${host.kind === "daemon" ? ` · ${host.name}` : ""}`,
        ),
        nav?.open &&
          canManage &&
          btn("Manage tools", () => openHivepodSettings("tools"), { disabled }),
      ),
      loading
        ? h("p", { style: { fontSize: "0.78rem", opacity: 0.72, margin: 0 } }, "Loading available tools…")
        : configuredDefs.length === 0
          ? h(
              "p",
              { style: { fontSize: "0.78rem", opacity: 0.78, margin: 0 } },
              host.kind === "daemon" && host.user?.role !== "admin"
                ? `No shared tools are configured on ${host.name} yet. Ask a daemon Admin to enable tools.`
                : "No tool credentials configured yet. Add GitHub, Sentry, Grafana, AWS, Alchemy, or API keys once in Settings → Plugins → Hivepod → Tools — no .env file paths needed.",
            )
          : h(
              "div",
              { style: { display: "grid", gap: "6px" } },
              ...configuredDefs.map((def) => {
                const checked = selected.has(def.id);
                const keyCount = Number(def.keyCount) || 0;
                return h(
                  "label",
                  {
                    key: def.id,
                    style: {
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      fontSize: "0.84rem",
                      cursor: disabled ? "default" : "pointer",
                    },
                  },
                  h("input", {
                    type: "checkbox",
                    checked,
                    disabled,
                    onChange: () => toggle(def.id),
                  }),
                  h("span", { style: { fontWeight: 500 } }, def.title),
                  h(
                    "span",
                    { style: { fontSize: "0.74rem", opacity: 0.7 } },
                    `${def.subtitle} (${keyCount} ${keyCount === 1 ? "key" : "keys"})`,
                  ),
                );
              }),
              unconfiguredCount > 0 &&
                canManage &&
                h(
                  "p",
                  { style: { fontSize: "0.74rem", opacity: 0.68, margin: "2px 0 0" } },
                  "Configure additional tools in Settings → Plugins → Hivepod → Tools.",
                ),
            ),
      activeToolKeys.length > 0 &&
        h(
          "p",
          { style: { fontSize: "0.74rem", opacity: 0.75, margin: 0 } },
          `Active in volume tools.env: ${activeToolKeys.join(", ")}`,
        ),
    );
  }

  function StandaloneLoginCard({
    runtimeKey,
    config,
    hostId,
    targetHomeVol,
    targetWorkspaceVol,
    seedVolume,
    disabled,
    onSignedIn,
  }) {
    const ui = ctx.reflect.get("ui");
    const spec = standaloneSpecFor(runtimeKey);
    const effectiveHostId = hostId || config?.hostId || "local";
    const host = manager.getHost(effectiveHostId);
    const effectiveImage = config?.image || host.defaultImage || DEFAULT_LOCAL_IMAGE;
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
      if (!spec) {
        setStatus("none");
        return;
      }
      setStatus("checking");
      try {
        const direct = await manager.checkVolumeAuth(
          runtimeKey,
          effectiveImage,
          targetHomeVol,
          effectiveHostId,
        );
        if (direct) {
          setStatus("signed-in");
          return;
        }
        if (seedVolume && seedVolume !== targetHomeVol) {
          const seeded = await manager.checkVolumeAuth(
            runtimeKey,
            effectiveImage,
            seedVolume,
            effectiveHostId,
          );
          if (seeded) {
            setStatus("seeded");
            return;
          }
        }
        setStatus("signed-out");
      } catch {
        setStatus("signed-out");
      }
    }, [runtimeKey, spec, effectiveImage, targetHomeVol, seedVolume, effectiveHostId]);

    React.useEffect(() => {
      void checkStatus();
      return () => {
        if (loginRef.current) {
          void loginRef.current.cancel();
          loginRef.current = null;
        }
      };
    }, [checkStatus]);

    if (!spec) {
      return h(
        "div",
        { className: "ui-card", style: { padding: "12px", fontSize: "0.82rem", opacity: 0.85 } },
        "Built-in buzz-agent uses provider API keys (ANTHROPIC_API_KEY, OPENAI_API_KEY, or OPENROUTER_API_KEY) configured under Model API Keys in Settings → Plugins → Hivepod → Tools.",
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
        const session = await manager.startInteractiveLogin(
          runtimeKey,
          effectiveImage,
          targetHomeVol,
          targetWorkspaceVol,
          effectiveHostId,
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
            setNotice(`Signed in to ${spec.shortLabel}${host.builtin ? "" : ` on ${host.name}`}.`);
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

    const terminalCmd = terminalLoginCommand(spec, targetHomeVol, effectiveImage, host.dockerHost);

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
        h(
          "strong",
          { style: { fontSize: "0.875rem" } },
          `${spec.shortLabel} Account${host.builtin ? "" : ` · ${host.name}`}`,
        ),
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
              btn("Recheck", () => void checkStatus()),
            ),
            spec.key === "pi" &&
              h(PiConfigSyncSection, {
                btn,
                disabled,
                onSync: (payload) => manager.syncPiConfig(effectiveImage, targetHomeVol, payload, effectiveHostId),
                onError: (msg) => setError(msg),
                onSuccess: async (msg) => {
                  setError("");
                  setNotice(msg);
                  await checkStatus();
                  await onSignedIn?.(targetHomeVol);
                },
              }),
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
                  await manager.logoutVolume(runtimeKey, effectiveImage, targetHomeVol, effectiveHostId);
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
    useManagerVersion();
    const current = normalizeStandaloneConfig(config);
    const hosts = manager.listHosts();
    const activeHost = manager.getHost(current.hostId);
    const { models, loading, refresh } = useStandaloneModels(current.runtime, current);
    const ui = ctx.reflect.get("ui");
    const nav = ctx.reflect.get("navigation");
    const [hostStatus, setHostStatus] = React.useState({ checked: false, ok: false, version: null, images: [], error: "" });

    React.useEffect(() => {
      onReadyChange?.(true);
    }, [onReadyChange]);

    React.useEffect(() => {
      let alive = true;
      setHostStatus({ checked: false, ok: false, version: null, images: [], error: "" });
      void manager
        .checkDockerStatus(activeHost.id)
        .then((info) => {
          if (alive) setHostStatus({ checked: true, ...info });
        })
        .catch((err) => {
          if (alive) {
            setHostStatus({ checked: true, ok: false, version: null, images: [], error: errorMessage(err) });
          }
        });
      return () => {
        alive = false;
      };
    }, [activeHost.id]);

    const selectedId = current.model || models.current;
    const modelObj = models.models.find((m) => m.id === selectedId);
    const efforts = modelObj?.efforts?.length ? modelObj.efforts : DEFAULT_EFFORTS;
    const imageReady = hostStatus.images.includes(current.image);

    const wrapField = (label, child, description) =>
      ui?.Field
        ? h(ui.Field, { label, description }, child)
        : h(
            "label",
            { style: { display: "grid", gap: "4px", fontSize: "0.875rem" } },
            h("span", { style: { fontWeight: 500 } }, label),
            child,
            description &&
              h("span", { style: { opacity: 0.72, fontSize: "0.75rem" } }, description),
          );

    const hostHint = !hostStatus.checked
      ? `Checking Docker on ${activeHost.name}…`
      : hostStatus.ok
        ? `Docker ${hostStatus.version}${activeHost.dockerHost ? ` (${activeHost.dockerHost})` : ""} · ${
            imageReady
              ? `Image ready`
              : current.image.includes("/")
                ? `Will pull ${current.image} on create`
                : `Image '${current.image}' not found`
          }`
        : hostStatus.error || `Docker unreachable on ${activeHost.name}`;

    const rows = h(
      React.Fragment,
      null,
      harnessControl,
      wrapField(
        "Host",
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "8px", width: "100%" } },
          h(
            "select",
            {
              "aria-label": "Docker host",
              value: activeHost.id,
              disabled,
              style: { ...selectStyle, flex: 1 },
              onChange: (e) => {
                const nextHost = manager.getHost(e.target.value);
                const prevDefault = activeHost.defaultImage || DEFAULT_LOCAL_IMAGE;
                const nextImage =
                  !current.image || current.image === prevDefault
                    ? nextHost.defaultImage
                    : current.image;
                onChange({
                  ...current,
                  hostId: nextHost.id,
                  image: nextImage,
                });
              },
            },
            ...hosts.map((host) =>
              h(
                "option",
                { key: host.id, value: host.id },
                hostDisplayLabel(host),
              ),
            ),
          ),
          nav?.open &&
            (ui?.Button
              ? h(
                  ui.Button,
                  {
                    type: "button",
                    size: "sm",
                    disabled,
                    onClick: () => openHivepodSettings("hosts"),
                  },
                  "Hosts",
                )
              : h(
                  "button",
                  {
                    type: "button",
                    disabled,
                    onClick: () => openHivepodSettings("hosts"),
                  },
                  "Hosts",
                )),
        ),
        hostHint,
      ),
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
    useManagerVersion();
    const current = normalizeStandaloneConfig(config);
    const activeHost = manager.getHost(current.hostId);
    const ui = ctx.reflect.get("ui");
    const [volumes, setVolumes] = React.useState([]);

    const reloadVolumes = React.useCallback(async () => {
      const list = await manager.listDockerVolumes(activeHost.id);
      setVolumes(list);
    }, [activeHost.id]);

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
      h(ToolSelectorCard, {
        hostId: activeHost.id,
        enabledTools: current.enabledTools,
        disabled,
        onChange: (enabledTools) => onChange({ ...current, enabledTools }),
      }),
      h(StandaloneLoginCard, {
        runtimeKey: current.runtime,
        config: current,
        hostId: activeHost.id,
        targetHomeVol: loginVolume,
        disabled,
        onSignedIn: async (vol) => {
          await reloadVolumes();
          if (current.authVolume !== vol) {
            onChange({ ...current, authVolume: vol });
          }
        },
      }),
      h(
        "details",
        {
          className: "ui-card",
          style: { padding: "var(--space-3, 12px)" },
        },
        h(
          "summary",
          { style: { cursor: "pointer", fontSize: "0.84rem", fontWeight: 500 } },
          "Advanced (image, auth seed volume, legacy env file)",
        ),
        h(
          "div",
          { style: { display: "grid", gap: "var(--space-3, 12px)", marginTop: "10px" } },
          wrapField(
            "Sandbox image",
            `Docker image on ${activeHost.name} (default: ${activeHost.defaultImage}).`,
            h("input", {
              type: "text",
              value: current.image,
              disabled,
              style: selectStyle,
              onChange: (e) => onChange({ ...current, image: e.target.value }),
            }),
          ),
          wrapField(
            "Sandbox Auth Volume",
            `Optional Docker volume on ${activeHost.name} to copy existing runtime credentials from on first launch.`,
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
          activeHost.kind !== "daemon" &&
            wrapField(
              "Legacy host Tools env file (optional)",
              "Optional absolute file path on the target Docker host mounted at /etc/buzz/tools.env. Prefer Tools & Credentials above instead.",
              h("input", {
                type: "text",
                value: current.envFile,
                disabled,
                placeholder: "/path/to/agents/tools.env",
                style: selectStyle,
                onChange: (e) => onChange({ ...current, envFile: e.target.value }),
              }),
            ),
        ),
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
    useManagerVersion();
    const ui = ctx.reflect.get("ui");
    const [saved, setSaved] = React.useState(() => defaultStandaloneConfig());
    const [draft, setDraft] = React.useState(() => defaultStandaloneConfig());
    const [activeToolKeys, setActiveToolKeys] = React.useState([]);
    const [loaded, setLoaded] = React.useState(false);
    const [saving, setSaving] = React.useState(false);
    const [busyAction, setBusyAction] = React.useState(false);
    const [pulling, setPulling] = React.useState(false);
    const [error, setError] = React.useState("");
    const [notice, setNotice] = React.useState("");
    const [containerStatus, setContainerStatus] = React.useState({
      exists: false,
      status: "checking",
      running: false,
      startedAt: "",
      restartCount: 0,
      host: LOCAL_HOST,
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
    const activeHost = manager.getHost(draft.hostId || containerStatus.host?.id || "local");

    const refreshState = React.useCallback(async (hostIdHint) => {
      const host = hostIdHint
        ? manager.getHost(hostIdHint)
        : await manager.discoverHostForPubkey(agent.pubkey);
      const [info, cStatus] = await Promise.all([
        manager.checkDockerStatus(host.id),
        manager.getContainerStatus(agent.pubkey, undefined, host.id).catch(() => ({
          exists: false,
          status: "unknown",
          running: false,
          startedAt: "",
          restartCount: 0,
          host,
        })),
      ]);
      setDockerInfo({ checked: true, ...info });
      setContainerStatus({ ...cStatus, host });
    }, [agent.pubkey]);

    React.useEffect(() => {
      let alive = true;
      setLoaded(false);
      setError("");
      setNotice("");
      void manager
        .getConfig(agent.pubkey)
        .then(async (meta) => {
          if (!alive) return;
          const norm = normalizeStandaloneConfig(meta);
          setSaved(norm);
          setDraft(norm);
          setActiveToolKeys(Array.isArray(meta.toolKeys) ? meta.toolKeys : []);
          setLoaded(true);
          await refreshState(norm.hostId);
        })
        .catch(async (err) => {
          if (alive) {
            setError(errorMessage(err));
            setLoaded(true);
            await refreshState().catch(() => undefined);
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
        setActiveToolKeys(Array.isArray(updated.toolKeys) ? updated.toolKeys : []);
        setNotice("Saved settings and restarted standalone container.");
        await refreshState(norm.hostId);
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
          await manager.stopContainer(agent.pubkey, undefined, activeHost.id);
          setNotice("Stopped standalone container.");
        } else {
          await manager.restartContainer(agent.pubkey, undefined, activeHost.id);
          setNotice("Started standalone container.");
        }
        await refreshState(activeHost.id);
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setBusyAction(false);
      }
    };

    const handlePullImage = async () => {
      setPulling(true);
      setError("");
      setNotice("");
      try {
        await manager.pullImage(draft.image, activeHost.id);
        setNotice(`Pulled ${draft.image} on ${activeHost.name}.`);
        await refreshState(activeHost.id);
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setPulling(false);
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
          { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" } },
          h(
            "strong",
            { style: { fontSize: "0.875rem" } },
            `Container: ${names.containerName}${activeHost.builtin ? "" : ` · ${activeHost.name}`}`,
          ),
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
        !activeHost.builtin &&
          h(
            "span",
            { style: { fontSize: "0.75rem", opacity: 0.72 } },
            activeHost.kind === "daemon"
              ? `Hivepod Daemon: ${activeHost.displayHost}${activeHost.user?.role ? ` (${activeHost.user.role})` : ""}`
              : `Remote Docker host: ${activeHost.dockerHost}`,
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
          btn("Refresh status", () => void refreshState(activeHost.id), { disabled: saving || busyAction }),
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
      h(ToolSelectorCard, {
        hostId: activeHost.id,
        enabledTools: draft.enabledTools,
        activeToolKeys,
        disabled: !loaded || saving,
        onChange: (enabledTools) => setDraft({ ...draft, enabledTools }),
      }),
      h(StandaloneLoginCard, {
        runtimeKey: draft.runtime,
        config: draft,
        hostId: activeHost.id,
        targetHomeVol: names.homeVol,
        targetWorkspaceVol: names.workspaceVol,
        seedVolume: draft.authVolume,
        disabled: !loaded || saving,
        onSignedIn: async () => {
          await manager.restartContainer(agent.pubkey, undefined, activeHost.id).catch(() => undefined);
          await refreshState(activeHost.id);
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
          { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" } },
          h("strong", { style: { fontSize: "0.875rem" } }, `Docker Sandbox · ${activeHost.name}`),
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
          `Image on ${activeHost.name} (e.g. ${DEFAULT_REMOTE_IMAGE} or ${DEFAULT_LOCAL_IMAGE}).`,
          h(
            "div",
            { style: { display: "flex", gap: "8px", alignItems: "center" } },
            h("input", {
              type: "text",
              value: draft.image,
              disabled: !loaded || saving,
              style: { ...selectStyle, flex: 1 },
              onChange: (e) => setDraft({ ...draft, image: e.target.value }),
            }),
            draft.image.includes("/") &&
              btn(pulling ? "Pulling…" : "Pull image", () => void handlePullImage(), {
                disabled: !loaded || saving || pulling,
              }),
          ),
        ),
        wrapField(
          "Auth seed volume",
          `Optional Docker volume on ${activeHost.name} whose runtime credentials are copied into this agent's isolated home volume.`,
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
        activeHost.kind !== "daemon" &&
          wrapField(
            "Legacy host Tools env file (optional)",
            "Optional absolute host path mounted at /etc/buzz/tools.env. Prefer Tools & Credentials above instead.",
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
          `Isolated volumes on ${activeHost.name}: ${names.workspaceVol} (/workspace), ${names.homeVol} (/home/agent).`,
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
      const host = cached?.hostId ? manager.getHost(cached.hostId) : LOCAL_HOST;
      const hostLabel = host.builtin ? "Always-On" : host.name;
      return `${rtLabel} · ${accessLabel} · ${hostLabel}`;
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

  function HivepodHostsPanel({ btn, wrapField }) {
    useManagerVersion();
    const ui = ctx.reflect.get("ui");
    const hosts = manager.listHosts();
    const [statuses, setStatuses] = React.useState({});
    const [pullingId, setPullingId] = React.useState("");
    const [pullLog, setPullLog] = React.useState("");
    const [connectInput, setConnectInput] = React.useState("");
    const [pairingCodeInput, setPairingCodeInput] = React.useState("");
    const [daemonLabel, setDaemonLabel] = React.useState("");
    const [connecting, setConnecting] = React.useState(false);
    const [nameInput, setNameInput] = React.useState("");
    const [endpointInput, setEndpointInput] = React.useState("");
    const [imageInput, setImageInput] = React.useState(DEFAULT_REMOTE_IMAGE);
    const [formError, setFormError] = React.useState("");
    const [formNotice, setFormNotice] = React.useState("");

    const probeHost = React.useCallback(async (host) => {
      setStatuses((prev) => ({
        ...prev,
        [host.id]: { ...(prev[host.id] || {}), checking: true },
      }));
      const info = await manager.checkDockerStatus(host.id).catch((err) => ({
        ok: false,
        version: null,
        images: [],
        volumes: [],
        error: errorMessage(err),
      }));
      setStatuses((prev) => ({
        ...prev,
        [host.id]: { checking: false, ...info },
      }));
    }, []);

    const hostsKey = hosts.map((x) => `${x.id}:${x.kind}:${x.wsUrl || x.dockerHost || ""}`).join(",");
    React.useEffect(() => {
      for (const host of manager.listHosts()) {
        void probeHost(host);
      }
    }, [hostsKey, probeHost]);

    const onConnectDaemon = async (e) => {
      e.preventDefault();
      setFormError("");
      setFormNotice("");
      setConnecting(true);
      try {
        const saved = await manager.connectDaemonHost({
          connectInput,
          code: pairingCodeInput,
          name: daemonLabel,
        });
        setConnectInput("");
        setPairingCodeInput("");
        setDaemonLabel("");
        setFormNotice(
          `Connected to ${saved.name} (${saved.displayHost}) as ${saved.user?.role || "user"} (${(saved.user?.npub || "").slice(0, 18)}…).`,
        );
        await probeHost(saved);
      } catch (err) {
        setFormError(errorMessage(err));
      } finally {
        setConnecting(false);
      }
    };

    const onAddSshHost = async (e) => {
      e.preventDefault();
      setFormError("");
      setFormNotice("");
      try {
        const saved = manager.upsertHost({
          name: nameInput,
          dockerHost: endpointInput,
          defaultImage: imageInput,
        });
        setNameInput("");
        setEndpointInput("");
        setImageInput(DEFAULT_REMOTE_IMAGE);
        setFormNotice(`Saved SSH Docker host '${saved.name}' (${saved.dockerHost}). Testing connection…`);
        await probeHost(saved);
      } catch (err) {
        setFormError(errorMessage(err));
      }
    };

    const onPull = async (host) => {
      setPullingId(host.id);
      setPullLog(`Pulling ${host.defaultImage} on ${host.name}…\n`);
      setFormError("");
      setFormNotice("");
      try {
        await manager.pullImage(host.defaultImage, host.id, {
          onProgress: (chunk) => {
            setPullLog((prev) => (prev + chunk).slice(-3000));
          },
        });
        setFormNotice(`Pulled ${host.defaultImage} on ${host.name}.`);
        await probeHost(host);
      } catch (err) {
        setFormError(errorMessage(err));
      } finally {
        setPullingId("");
      }
    };

    return h(
      "div",
      { style: { display: "grid", gap: "var(--space-3, 12px)" } },
      h(
        "p",
        { style: { fontSize: "0.82rem", opacity: 0.8, margin: 0 } },
        "Connect to a self-hosted Hivepod Daemon (no SSH or local Docker required, role-based Nostr access) or run agents on Local Docker.",
      ),
      formError &&
        h("p", { role: "alert", style: { color: "var(--color-danger, #e5534b)", fontSize: "0.82rem", margin: 0 } }, formError),
      formNotice &&
        h("p", { style: { color: "var(--color-success, #3fb950)", fontSize: "0.82rem", margin: 0 } }, formNotice),
      ...hosts.map((host) => {
        const st = statuses[host.id];
        const hasImage = Boolean(st?.images?.includes(host.defaultImage));
        const canPull =
          host.defaultImage.includes("/") &&
          (host.kind !== "daemon" || host.user?.role === "admin");
        const subtitle =
          host.kind === "daemon"
            ? `Daemon · ${host.displayHost} · ${host.user?.role || "user"}${host.user?.npub ? ` (${host.user.npub.slice(0, 14)}…)` : ""}`
            : `${host.dockerHost || "local socket"} · ${host.defaultImage}`;
        return h(
          "div",
          {
            key: host.id,
            className: "ui-card",
            style: { padding: "var(--space-3, 12px)", display: "grid", gap: "6px" },
          },
          h(
            "div",
            { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" } },
            h(
              "div",
              { style: { display: "grid", gap: "2px" } },
              h("strong", { style: { fontSize: "0.9rem" } }, host.name),
              h("span", { style: { fontSize: "0.75rem", opacity: 0.72, fontFamily: "monospace" } }, subtitle),
            ),
            h(
              "span",
              {
                style: {
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  color: st?.checking
                    ? "inherit"
                    : st?.ok
                      ? "var(--color-success, #3fb950)"
                      : "var(--color-danger, #e5534b)",
                },
              },
              !st || st.checking
                ? "Checking…"
                : st.ok
                  ? `Docker ${st.version} · ${hasImage ? "Image ready" : "Image missing"}`
                  : "Unreachable",
            ),
          ),
          st &&
            !st.checking &&
            !st.ok &&
            st.error &&
            h("p", { style: { fontSize: "0.75rem", color: "var(--color-danger, #e5534b)", margin: 0 } }, st.error),
          h(
            "div",
            { style: { display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "2px" } },
            btn("Test", () => void probeHost(host), { disabled: Boolean(st?.checking) }),
            canPull &&
              btn(
                pullingId === host.id ? "Pulling…" : hasImage ? "Update image" : "Pull image",
                () => void onPull(host),
                { disabled: Boolean(pullingId), variant: !hasImage && st?.ok ? "prominent" : undefined },
              ),
            !host.builtin &&
              btn(
                host.kind === "daemon" ? "Disconnect" : "Remove",
                () =>
                  host.kind === "daemon"
                    ? void manager.disconnectDaemonHost(host.id)
                    : manager.removeHost(host.id),
                { disabled: Boolean(pullingId) },
              ),
          ),
        );
      }),
      pullLog &&
        h(
          "pre",
          {
            className: "ui-card",
            style: {
              margin: 0,
              padding: "10px",
              maxHeight: "180px",
              overflow: "auto",
              fontSize: "0.72rem",
              whiteSpace: "pre-wrap",
            },
          },
          pullLog,
        ),
      h(
        "form",
        {
          onSubmit: onConnectDaemon,
          className: "ui-card",
          style: { padding: "var(--space-3, 12px)", display: "grid", gap: "10px" },
        },
        h("strong", { style: { fontSize: "0.875rem" } }, "Connect to Hivepod Daemon"),
        wrapField(
          "Pairing link or Daemon URL",
          "Paste the one-time hivepod://host?code=... link from your server logs or Admin invite.",
          h("input", {
            type: "text",
            value: connectInput,
            disabled: connecting,
            placeholder: "hivepod://hivepod.slopworks.xyz?code=HIVE-...",
            style: { ...selectStyle, fontFamily: "monospace", fontSize: "0.8rem" },
            onChange: (e) => setConnectInput(e.target.value),
          }),
        ),
        !connectInput.includes("code=") &&
          wrapField(
            "Pairing code (if not in link)",
            undefined,
            h("input", {
              type: "text",
              value: pairingCodeInput,
              disabled: connecting,
              placeholder: "HIVE-XXXX-XXXX-XXXX-XXXX",
              style: { ...selectStyle, fontFamily: "monospace", fontSize: "0.8rem" },
              onChange: (e) => setPairingCodeInput(e.target.value),
            }),
          ),
        wrapField(
          "Label (optional)",
          "Override the display name shown in Buzz.",
          h("input", {
            type: "text",
            value: daemonLabel,
            disabled: connecting,
            placeholder: "slopworks",
            style: selectStyle,
            onChange: (e) => setDaemonLabel(e.target.value),
          }),
        ),
        h(
          "div",
          null,
          ui?.Button
            ? h(
                ui.Button,
                { type: "submit", size: "sm", variant: "prominent", disabled: connecting || !connectInput.trim() },
                connecting ? "Connecting…" : "Connect Daemon",
              )
            : h(
                "button",
                { type: "submit", disabled: connecting || !connectInput.trim() },
                connecting ? "Connecting…" : "Connect Daemon",
              ),
        ),
      ),
      h(
        "details",
        { className: "ui-card", style: { padding: "var(--space-3, 12px)" } },
        h(
          "summary",
          { style: { cursor: "pointer", fontSize: "0.84rem", fontWeight: 500 } },
          "Advanced: Add Remote Docker Host over SSH (no daemon)",
        ),
        h(
          "form",
          {
            onSubmit: onAddSshHost,
            style: { display: "grid", gap: "10px", marginTop: "10px" },
          },
          wrapField(
            "Name",
            "Friendly label shown in the New Agent host picker.",
            h("input", {
              type: "text",
              value: nameInput,
              placeholder: "slopworks-ssh",
              style: selectStyle,
              onChange: (e) => setNameInput(e.target.value),
            }),
          ),
          wrapField(
            "SSH Target",
            "SSH config alias or user@host (requires passwordless SSH and Docker access).",
            h("input", {
              type: "text",
              value: endpointInput,
              placeholder: "slopworks  or  slop@slopworks.xyz",
              style: selectStyle,
              onChange: (e) => setEndpointInput(e.target.value),
            }),
          ),
          wrapField(
            "Default Image",
            undefined,
            h("input", {
              type: "text",
              value: imageInput,
              placeholder: DEFAULT_REMOTE_IMAGE,
              style: selectStyle,
              onChange: (e) => setImageInput(e.target.value),
            }),
          ),
          h(
            "div",
            null,
            ui?.Button
              ? h(ui.Button, { type: "submit", size: "sm" }, "Add SSH Host")
              : h("button", { type: "submit" }, "Add SSH Host"),
          ),
        ),
      ),
    );
  }

  function HivepodUsersPanel({ btn, wrapField }) {
    useManagerVersion();
    const ui = ctx.reflect.get("ui");
    const adminDaemons = manager.listHosts().filter((x) => x.kind === "daemon" && x.user?.role === "admin");
    const [selectedHostId, setSelectedHostId] = React.useState(adminDaemons[0]?.id || "");
    const activeHost = adminDaemons.find((x) => x.id === selectedHostId) || adminDaemons[0] || null;
    const [users, setUsers] = React.useState([]);
    const [invites, setInvites] = React.useState([]);
    const [loading, setLoading] = React.useState(false);
    const [busy, setBusy] = React.useState(false);
    const [pubkeyInput, setPubkeyInput] = React.useState("");
    const [labelInput, setLabelInput] = React.useState("");
    const [roleInput, setRoleInput] = React.useState("user");
    const [latestInvite, setLatestInvite] = React.useState("");
    const [notice, setNotice] = React.useState("");
    const [error, setError] = React.useState("");

    const reload = React.useCallback(async () => {
      if (!activeHost) return;
      setLoading(true);
      setError("");
      try {
        const res = await manager.daemonListUsers(activeHost.id);
        setUsers(Array.isArray(res?.users) ? res.users : []);
        setInvites(Array.isArray(res?.invites) ? res.invites : []);
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setLoading(false);
      }
    }, [activeHost?.id]);

    React.useEffect(() => {
      void reload();
    }, [reload]);

    if (!activeHost) {
      return h(
        "div",
        { className: "ui-card", style: { padding: "var(--space-3, 12px)", display: "grid", gap: "6px" } },
        h("strong", { style: { fontSize: "0.875rem" } }, "No Admin Daemon Connected"),
        h(
          "p",
          { style: { fontSize: "0.82rem", opacity: 0.78, margin: 0 } },
          "Connect to a Hivepod Daemon as an Admin in the Hosts tab to manage which Nostr users (Admins & Users) can deploy and manage bots on that server.",
        ),
      );
    }

    const onAddAndInvite = async (e) => {
      e.preventDefault();
      setBusy(true);
      setError("");
      setNotice("");
      setLatestInvite("");
      try {
        const inv = await manager.daemonCreateInvite(activeHost.id, {
          pubkey: pubkeyInput,
          role: roleInput,
          label: labelInput,
        });
        setPubkeyInput("");
        setLabelInput("");
        setLatestInvite(inv.connectUri);
        await copyText(inv.connectUri).catch(() => undefined);
        setNotice(`Added ${inv.role} and copied 1-time invite link to clipboard!`);
        await reload();
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setBusy(false);
      }
    };

    const handleCopyInvite = async (u) => {
      setBusy(true);
      setError("");
      setNotice("");
      try {
        const inv = await manager.daemonCreateInvite(activeHost.id, {
          pubkey: u.pubkey,
          role: u.role,
          label: u.label,
        });
        setLatestInvite(inv.connectUri);
        await copyText(inv.connectUri).catch(() => undefined);
        setNotice(`Copied fresh 1-time invite link for ${u.label || u.npub.slice(0, 16) + "…"}.`);
        await reload();
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setBusy(false);
      }
    };

    const handleRoleChange = async (u, nextRole) => {
      setBusy(true);
      setError("");
      setNotice("");
      try {
        await manager.daemonUpsertUser(activeHost.id, {
          pubkey: u.pubkey,
          role: nextRole,
          label: u.label,
        });
        setNotice(`Updated ${u.label || u.npub.slice(0, 16) + "…"} to ${nextRole}.`);
        await reload();
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setBusy(false);
      }
    };

    const handleRemove = async (u) => {
      setBusy(true);
      setError("");
      setNotice("");
      try {
        await manager.daemonRemoveUser(activeHost.id, u.pubkey);
        setNotice(`Removed ${u.label || u.npub.slice(0, 16) + "…"} and revoked their sessions.`);
        await reload();
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setBusy(false);
      }
    };

    return h(
      "div",
      { style: { display: "grid", gap: "var(--space-3, 12px)" } },
      h(
        "p",
        { style: { fontSize: "0.82rem", opacity: 0.8, margin: 0 } },
        "Control which Nostr pubkeys can manage bots on this daemon. Admins manage users, shared tools, and all bots; Users can create and manage only their own bots using shared tools without seeing raw tokens.",
      ),
      adminDaemons.length > 1 &&
        wrapField(
          "Daemon",
          undefined,
          h(
            "select",
            {
              value: activeHost.id,
              style: selectStyle,
              onChange: (e) => setSelectedHostId(e.target.value),
            },
            ...adminDaemons.map((d) => h("option", { key: d.id, value: d.id }, hostDisplayLabel(d))),
          ),
        ),
      error &&
        h("p", { role: "alert", style: { color: "var(--color-danger, #e5534b)", fontSize: "0.82rem", margin: 0 } }, error),
      notice &&
        h("p", { style: { color: "var(--color-success, #3fb950)", fontSize: "0.82rem", margin: 0 } }, notice),
      latestInvite &&
        h(
          "div",
          { className: "ui-card", style: { padding: "10px", display: "grid", gap: "6px" } },
          h("strong", { style: { fontSize: "0.8rem" } }, "One-time invite link (send via Buzz DM):"),
          h(
            "div",
            { style: { display: "flex", gap: "6px", alignItems: "center" } },
            h(
              "code",
              {
                style: {
                  flex: 1,
                  fontSize: "0.74rem",
                  padding: "4px 8px",
                  borderRadius: "6px",
                  background: "rgba(128,128,128,0.15)",
                  overflowX: "auto",
                },
              },
              latestInvite,
            ),
            btn("Copy", () => void copyText(latestInvite)),
          ),
        ),
      h(
        "form",
        {
          onSubmit: onAddAndInvite,
          className: "ui-card",
          style: { padding: "var(--space-3, 12px)", display: "grid", gap: "10px" },
        },
        h("strong", { style: { fontSize: "0.875rem" } }, `Add Nostr User to ${activeHost.name}`),
        wrapField(
          "Nostr Public Key",
          "npub1... or 64-char hex pubkey.",
          h("input", {
            type: "text",
            value: pubkeyInput,
            disabled: busy,
            placeholder: "npub1...",
            style: { ...selectStyle, fontFamily: "monospace", fontSize: "0.8rem" },
            onChange: (e) => setPubkeyInput(e.target.value),
          }),
        ),
        h(
          "div",
          { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" } },
          wrapField(
            "Label (optional)",
            undefined,
            h("input", {
              type: "text",
              value: labelInput,
              disabled: busy,
              placeholder: "Alice",
              style: selectStyle,
              onChange: (e) => setLabelInput(e.target.value),
            }),
          ),
          wrapField(
            "Role",
            undefined,
            h(
              "select",
              {
                value: roleInput,
                disabled: busy,
                style: selectStyle,
                onChange: (e) => setRoleInput(e.target.value),
              },
              h("option", { value: "user" }, "User (own bots only)"),
              h("option", { value: "admin" }, "Admin (full server control)"),
            ),
          ),
        ),
        h(
          "div",
          null,
          ui?.Button
            ? h(
                ui.Button,
                { type: "submit", size: "sm", variant: "prominent", disabled: busy || !pubkeyInput.trim() },
                "Add & Copy Invite",
              )
            : h("button", { type: "submit", disabled: busy || !pubkeyInput.trim() }, "Add & Copy Invite"),
        ),
      ),
      h(
        "div",
        { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
        h("strong", { style: { fontSize: "0.85rem" } }, `Authorized Users (${users.length})`),
        btn(loading ? "Refreshing…" : "Refresh", () => void reload(), { disabled: loading }),
      ),
      ...users.map((u) =>
        h(
          "div",
          {
            key: u.pubkey,
            className: "ui-card",
            style: { padding: "var(--space-3, 12px)", display: "grid", gap: "6px" },
          },
          h(
            "div",
            { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" } },
            h(
              "div",
              { style: { display: "grid", gap: "2px" } },
              h(
                "strong",
                { style: { fontSize: "0.875rem" } },
                `${u.label || "Unnamed"}${u.bootstrap ? " · env" : ""}`,
              ),
              h("span", { style: { fontSize: "0.74rem", opacity: 0.72, fontFamily: "monospace" } }, u.npub),
            ),
            h(
              "span",
              {
                style: {
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  color: u.role === "admin" ? "var(--color-success, #3fb950)" : "inherit",
                },
              },
              u.role === "admin" ? "Admin" : "User",
            ),
          ),
          h(
            "div",
            { style: { display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" } },
            btn("Copy Invite", () => void handleCopyInvite(u), { disabled: busy }),
            !u.bootstrap &&
              btn(
                u.role === "admin" ? "Make User" : "Make Admin",
                () => void handleRoleChange(u, u.role === "admin" ? "user" : "admin"),
                { disabled: busy },
              ),
            !u.bootstrap &&
              btn("Remove", () => void handleRemove(u), { disabled: busy }),
          ),
        ),
      ),
      invites.length > 0 &&
        h(
          "div",
          { style: { display: "grid", gap: "6px" } },
          h("strong", { style: { fontSize: "0.82rem", opacity: 0.85 } }, `Pending Invites (${invites.length})`),
          ...invites.map((inv) =>
            h(
              "div",
              {
                key: inv.id,
                className: "ui-card",
                style: { padding: "8px 10px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" },
              },
              h(
                "span",
                { style: { fontSize: "0.75rem", fontFamily: "monospace" } },
                `${inv.role} · ${inv.label || inv.npub.slice(0, 20) + "…"} · expires ${formatTime(inv.expiresAt)}`,
              ),
              btn("Revoke", async () => {
                await manager.daemonRevokeInvite(activeHost.id, inv.id);
                await reload();
              }, { disabled: busy }),
            ),
          ),
        ),
    );
  }

  function HivepodToolsPanel({ btn, wrapField }) {
    useManagerVersion();
    const hosts = manager.listHosts();
    const daemons = hosts.filter((x) => x.kind === "daemon");
    const [selectedHostId, setSelectedHostId] = React.useState(daemons[0]?.id || "local");
    const activeHost = manager.getHost(selectedHostId);
    const isDaemon = activeHost.kind === "daemon";
    const isReadOnlyUser = isDaemon && activeHost.user?.role !== "admin";

    const [remoteSummary, setRemoteSummary] = React.useState([]);
    const [remoteTools, setRemoteTools] = React.useState({});
    const [loading, setLoading] = React.useState(false);
    const [expandedId, setExpandedId] = React.useState("");
    const [drafts, setDrafts] = React.useState({});
    const [revealed, setRevealed] = React.useState({});
    const [showImport, setShowImport] = React.useState(false);
    const [importText, setImportText] = React.useState("");
    const [notice, setNotice] = React.useState("");
    const [error, setError] = React.useState("");

    const loadTools = React.useCallback(async () => {
      if (!isDaemon) {
        setRemoteSummary([]);
        setRemoteTools({});
        return;
      }
      setLoading(true);
      setError("");
      try {
        if (isReadOnlyUser) {
          const sum = await manager.getToolsSummaryForHost(activeHost.id);
          setRemoteSummary(sum);
          setRemoteTools({});
        } else {
          const res = await manager.daemonGetTools(activeHost.id);
          setRemoteSummary(Array.isArray(res?.summary) ? res.summary : []);
          setRemoteTools(res?.tools && typeof res.tools === "object" ? res.tools : {});
        }
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setLoading(false);
      }
    }, [activeHost.id, isDaemon, isReadOnlyUser]);

    React.useEffect(() => {
      setExpandedId("");
      setNotice("");
      void loadTools();
    }, [loadTools]);

    const getStoredEntries = (toolId) =>
      isDaemon ? { ...(remoteTools[toolId] || {}) } : manager.getToolEntries(toolId);

    const isConfigured = (toolId) => {
      if (isDaemon) {
        return Boolean(remoteSummary.find((s) => s.id === toolId)?.configured);
      }
      return manager.isToolConfigured(toolId);
    };

    const keyCountFor = (toolId) => {
      if (isDaemon) {
        return Number(remoteSummary.find((s) => s.id === toolId)?.keyCount) || 0;
      }
      return Object.keys(manager.getToolEntries(toolId)).length;
    };

    const openEditor = (def) => {
      if (isReadOnlyUser) return;
      if (expandedId === def.id) {
        setExpandedId("");
        return;
      }
      const existing = getStoredEntries(def.id);
      setDrafts((prev) => ({
        ...prev,
        [def.id]: def.freeform ? serializeEnvEntries(existing) : existing,
      }));
      setExpandedId(def.id);
      setNotice("");
      setError("");
    };

    const saveTool = async (def) => {
      setError("");
      const raw = drafts[def.id];
      const entries = def.freeform ? parseEnvText(asString(raw)) : raw || {};
      try {
        if (isDaemon) {
          await manager.daemonSetTool(activeHost.id, def.id, entries);
          await loadTools();
        } else {
          manager.setToolEntries(def.id, entries);
        }
        setNotice(`Saved ${def.title} credentials${isDaemon ? ` on ${activeHost.name}` : ""}.`);
        setExpandedId("");
      } catch (err) {
        setError(errorMessage(err));
      }
    };

    const handleImport = async () => {
      setError("");
      try {
        const res = isDaemon
          ? await manager.daemonImportEnv(activeHost.id, importText)
          : manager.importEnvSnippet(importText);
        if (!res.importedCount) {
          setError("No valid KEY=VALUE entries found.");
          return;
        }
        if (isDaemon) await loadTools();
        setImportText("");
        setShowImport(false);
        setNotice(
          `Imported ${res.importedCount} keys into ${res.toolIds.join(", ")}${isDaemon ? ` on ${activeHost.name}` : ""}.`,
        );
      } catch (err) {
        setError(errorMessage(err));
      }
    };

    return h(
      "div",
      { style: { display: "grid", gap: "var(--space-3, 12px)" } },
      wrapField(
        "Target Host",
        isDaemon
          ? isReadOnlyUser
            ? `Shared tools on ${activeHost.name} are managed by Admins. You can enable them on your bots without viewing raw tokens.`
            : `Credentials are stored on ${activeHost.name} (mode 0600, never in browser storage) and shared securely with authorized users.`
          : "Credentials are written directly into each local/SSH agent's Docker volume (~/.config/buzz-sandbox/tools.env, mode 0600).",
        h(
          "select",
          {
            value: activeHost.id,
            style: selectStyle,
            onChange: (e) => setSelectedHostId(e.target.value),
          },
          ...hosts.map((host) => h("option", { key: host.id, value: host.id }, hostDisplayLabel(host))),
        ),
      ),
      !isReadOnlyUser &&
        h(
          "div",
          { style: { display: "flex", justifyContent: "flex-end", gap: "8px" } },
          btn(showImport ? "Hide import" : "Paste .env snippet", () => setShowImport((v) => !v)),
        ),
      error &&
        h("p", { role: "alert", style: { color: "var(--color-danger, #e5534b)", fontSize: "0.82rem", margin: 0 } }, error),
      notice &&
        h("p", { style: { color: "var(--color-success, #3fb950)", fontSize: "0.82rem", margin: 0 } }, notice),
      loading &&
        h("p", { style: { fontSize: "0.8rem", opacity: 0.72, margin: 0 } }, "Loading server tools…"),
      showImport &&
        !isReadOnlyUser &&
        h(
          "div",
          { className: "ui-card", style: { padding: "var(--space-3, 12px)", display: "grid", gap: "8px" } },
          h("strong", { style: { fontSize: "0.85rem" } }, "Import from .env snippet"),
          h(
            "p",
            { style: { fontSize: "0.76rem", opacity: 0.78, margin: 0 } },
            "Paste KEY=VALUE lines. Known keys route to GitHub, Sentry, Grafana, AWS, Alchemy, or Model API Keys; other keys go to Custom Variables.",
          ),
          h("textarea", {
            value: importText,
            placeholder: "GH_TOKEN=ghp_...\nSENTRY_AUTH_TOKEN=sntrys_...\nGRAFANA_URL=https://...\nGRAFANA_SERVICE_ACCOUNT_TOKEN=glsa_...",
            style: { ...textareaStyle, fontFamily: "monospace", fontSize: "0.78rem" },
            onChange: (e) => setImportText(e.target.value),
          }),
          h(
            "div",
            { style: { display: "flex", gap: "8px" } },
            btn("Import keys", () => void handleImport(), { variant: "prominent", disabled: !importText.trim() }),
            btn("Cancel", () => {
              setShowImport(false);
              setImportText("");
            }),
          ),
        ),
      ...TOOL_DEFINITIONS.map((def) => {
        const configured = isConfigured(def.id);
        const keyCount = keyCountFor(def.id);
        const isOpen = !isReadOnlyUser && expandedId === def.id;
        const draftVal = drafts[def.id];

        return h(
          "div",
          {
            key: def.id,
            className: "ui-card",
            style: { padding: "var(--space-3, 12px)", display: "grid", gap: "8px" },
          },
          h(
            "div",
            { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" } },
            h(
              "div",
              { style: { display: "grid", gap: "2px" } },
              h("strong", { style: { fontSize: "0.875rem" } }, def.title),
              h("span", { style: { fontSize: "0.75rem", opacity: 0.72 } }, def.subtitle),
            ),
            h(
              "div",
              { style: { display: "flex", alignItems: "center", gap: "8px" } },
              h(
                "span",
                {
                  style: {
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    color: configured ? "var(--color-success, #3fb950)" : "inherit",
                    opacity: configured ? 1 : 0.6,
                  },
                },
                configured ? `Configured (${keyCount})` : "Not configured",
              ),
              !isReadOnlyUser &&
                btn(isOpen ? "Close" : configured ? "Edit" : "Configure", () => openEditor(def)),
            ),
          ),
          isOpen &&
            h(
              "div",
              { style: { display: "grid", gap: "8px", paddingTop: "4px" } },
              def.freeform
                ? wrapField(
                    "KEY=VALUE lines",
                    "One KEY=VALUE per line. Reserved runtime keys (PATH, BUZZ_PRIVATE_KEY, etc.) are ignored.",
                    h("textarea", {
                      value: asString(draftVal),
                      placeholder: "MY_API_KEY=...\nMY_ENDPOINT=https://...",
                      style: { ...textareaStyle, fontFamily: "monospace", fontSize: "0.8rem" },
                      onChange: (e) =>
                        setDrafts((prev) => ({ ...prev, [def.id]: e.target.value })),
                    }),
                  )
                : def.fields.map((field) => {
                    const revealKey = `${def.id}:${field.key}`;
                    const showVal = !field.secret || Boolean(revealed[revealKey]);
                    return wrapField(
                      field.label,
                      undefined,
                      h(
                        "div",
                        { style: { display: "flex", gap: "6px", alignItems: "center" } },
                        h("input", {
                          type: showVal ? "text" : "password",
                          value: asString(draftVal?.[field.key]),
                          placeholder: field.placeholder || "",
                          style: { ...selectStyle, flex: 1, fontFamily: field.secret ? "monospace" : "inherit" },
                          onChange: (e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [def.id]: { ...(prev[def.id] || {}), [field.key]: e.target.value },
                            })),
                        }),
                        field.secret &&
                          btn(showVal ? "Hide" : "Show", () =>
                            setRevealed((prev) => ({ ...prev, [revealKey]: !prev[revealKey] })),
                          ),
                      ),
                    );
                  }),
              h(
                "div",
                { style: { display: "flex", gap: "8px", alignItems: "center" } },
                btn("Save", () => void saveTool(def), { variant: "prominent" }),
                keyCount > 0 &&
                  btn("Clear", async () => {
                    if (isDaemon) {
                      await manager.daemonClearTool(activeHost.id, def.id);
                      await loadTools();
                    } else {
                      manager.clearTool(def.id);
                    }
                    setExpandedId("");
                    setNotice(`Cleared ${def.title} credentials.`);
                  }),
              ),
            ),
        );
      }),
    );
  }

  function HivepodAccountsPanel({ wrapField }) {
    useManagerVersion();
    const hosts = manager.listHosts();
    const [selectedHostId, setSelectedHostId] = React.useState(hosts[0]?.id || "local");
    const activeHost = manager.getHost(selectedHostId);
    const readOnlyShared = activeHost.kind === "daemon" && activeHost.user?.role !== "admin";

    return h(
      "div",
      { style: { display: "grid", gap: "var(--space-3, 12px)" } },
      h(
        "p",
        { style: { fontSize: "0.82rem", opacity: 0.8, margin: 0 } },
        "Sign in once to a shared auth volume on any host so new Hivepod agents created on that host automatically inherit your subscription credentials.",
      ),
      wrapField(
        "Target Host",
        `Shared auth volumes live on ${activeHost.name}.`,
        h(
          "select",
          {
            value: activeHost.id,
            style: selectStyle,
            onChange: (e) => setSelectedHostId(e.target.value),
          },
          ...hosts.map((host) => h("option", { key: host.id, value: host.id }, hostDisplayLabel(host))),
        ),
      ),
      readOnlyShared &&
        h(
          "p",
          { style: { fontSize: "0.8rem", opacity: 0.78, margin: 0 } },
          `Shared auth volumes on ${activeHost.name} are managed by Admins. You can still sign in per agent inside each agent's Settings tab.`,
        ),
      ...RUNTIME_SPECS.map((spec) =>
        h(StandaloneLoginCard, {
          key: `${activeHost.id}:${spec.key}`,
          runtimeKey: spec.key,
          hostId: activeHost.id,
          disabled: readOnlyShared,
          config: { hostId: activeHost.id, image: activeHost.defaultImage },
          targetHomeVol: `${spec.volPrefix}-shared_home`,
        }),
      ),
    );
  }

  function HivepodAgentsPanel({ btn }) {
    useManagerVersion();
    const hosts = manager.listHosts();
    const [rows, setRows] = React.useState([]);
    const [loading, setLoading] = React.useState(true);
    const [hostErrors, setHostErrors] = React.useState([]);
    const [busyKey, setBusyKey] = React.useState("");
    const nav = ctx.reflect.get("navigation");
    const hostsKey = hosts.map((x) => `${x.id}:${x.kind}:${x.wsUrl || x.dockerHost || ""}`).join(",");

    const loadAll = React.useCallback(async () => {
      setLoading(true);
      const collected = [];
      const errs = [];
      await Promise.all(
        manager.listHosts().map(async (host) => {
          try {
            const items = await manager.listStandaloneContainers(host.id);
            for (const item of items) {
              collected.push({ ...item, hostName: host.name, hostBuiltin: host.builtin });
            }
          } catch (err) {
            errs.push(`${host.name}: ${errorMessage(err)}`);
          }
        }),
      );
      collected.sort((a, b) => a.name.localeCompare(b.name));
      setRows(collected);
      setHostErrors(errs);
      setLoading(false);
    }, [hostsKey]);

    React.useEffect(() => {
      void loadAll();
    }, [loadAll]);

    const runAction = async (row, action) => {
      const key = `${row.hostId}:${row.containerName}`;
      setBusyKey(key);
      try {
        await manager.startOrRestartContainerByName(
          row.containerName,
          row.hostId,
          action,
          undefined,
          row.pubkey,
        );
        await loadAll();
      } finally {
        setBusyKey("");
      }
    };

    const openAgent = (pubkey) => {
      if (!pubkey || !nav?.open) return;
      void nav.open({
        version: 1,
        kind: "page",
        pluginId: "buzz.agents",
        pageId: "agents",
        route: { version: 1, params: pubkey },
      });
    };

    return h(
      "div",
      { style: { display: "grid", gap: "var(--space-3, 12px)" } },
      h(
        "div",
        { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" } },
        h(
          "span",
          { style: { fontSize: "0.82rem", opacity: 0.8 } },
          loading
            ? "Scanning configured hosts…"
            : `${rows.length} Hivepod agent${rows.length === 1 ? "" : "s"} across ${hosts.length} host${hosts.length === 1 ? "" : "s"}`,
        ),
        btn(loading ? "Refreshing…" : "Refresh", () => void loadAll(), { disabled: loading }),
      ),
      ...hostErrors.map((msg, idx) =>
        h("p", { key: idx, role: "alert", style: { color: "var(--color-danger, #e5534b)", fontSize: "0.78rem", margin: 0 } }, msg),
      ),
      !loading &&
        rows.length === 0 &&
        h(
          "p",
          { style: { fontSize: "0.82rem", opacity: 0.72, margin: 0 } },
          "No Hivepod containers found yet. Create one in Agents → New agent → Hivepod.",
        ),
      ...rows.map((row) => {
        const key = `${row.hostId}:${row.containerName}`;
        const busy = busyKey === key;
        const inBuzz = Boolean(row.pubkey && ctx.agents.find?.(row.pubkey));
        return h(
          "div",
          {
            key,
            className: "ui-card",
            style: { padding: "var(--space-3, 12px)", display: "grid", gap: "6px" },
          },
          h(
            "div",
            { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" } },
            h(
              "div",
              { style: { display: "grid", gap: "2px" } },
              h("strong", { style: { fontSize: "0.9rem" } }, row.name),
              h(
                "span",
                { style: { fontSize: "0.75rem", opacity: 0.72 } },
                `${row.runtime} · ${row.hostName} · ${row.containerName}`,
              ),
            ),
            h(
              "span",
              {
                style: {
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  color: row.running
                    ? "var(--color-success, #3fb950)"
                    : "var(--color-danger, #e5534b)",
                },
              },
              row.status,
            ),
          ),
          h(
            "div",
            { style: { display: "flex", flexWrap: "wrap", gap: "8px" } },
            row.running
              ? btn("Restart", () => void runAction(row, "restart"), { disabled: busy })
              : btn("Start", () => void runAction(row, "start"), { disabled: busy, variant: "prominent" }),
            row.running && btn("Stop", () => void runAction(row, "stop"), { disabled: busy }),
            inBuzz && nav?.open && btn("Open in Agents", () => openAgent(row.pubkey)),
          ),
        );
      }),
    );
  }

  function HivepodSettingsPage({ navigation }) {
    useManagerVersion();
    const ui = ctx.reflect.get("ui");
    const hasAdminDaemon = manager
      .listHosts()
      .some((x) => x.kind === "daemon" && x.user?.role === "admin");
    const routeTab =
      navigation?.target?.kind === "settings" && navigation?.target?.route?.version === 1
        ? asString(navigation.target.route.params)
        : "";
    const validTabs = ["hosts", "users", "tools", "accounts", "agents"];
    const [tab, setTab] = React.useState(validTabs.includes(routeTab) ? routeTab : "hosts");

    React.useEffect(() => {
      if (validTabs.includes(routeTab)) {
        setTab(routeTab);
      }
    }, [routeTab]);

    const btn = React.useCallback(
      (label, onClick, opts = {}) =>
        ui?.Button
          ? h(ui.Button, { type: "button", size: "sm", onClick, ...opts }, label)
          : h("button", { type: "button", onClick, ...opts }, label),
      [ui],
    );

    const wrapField = React.useCallback(
      (label, description, child) =>
        ui?.Field
          ? h(ui.Field, { label, description }, child)
          : h(
              "label",
              { style: { display: "grid", gap: "4px", fontSize: "0.875rem" } },
              h("span", { style: { fontWeight: 500 } }, label),
              child,
              description &&
                h("span", { style: { opacity: 0.72, fontSize: "0.75rem" } }, description),
            ),
      [ui],
    );

    const TABS = [
      { id: "hosts", label: "Hosts" },
      ...(hasAdminDaemon ? [{ id: "users", label: "Users" }] : []),
      { id: "tools", label: "Tools" },
      { id: "accounts", label: "Accounts" },
      { id: "agents", label: "Agents" },
    ];

    return h(
      "div",
      { style: { display: "grid", gap: "var(--space-3, 14px)" } },
      h(
        "div",
        { style: { display: "flex", flexWrap: "wrap", gap: "6px" } },
        ...TABS.map((t) =>
          btn(t.label, () => setTab(t.id), {
            key: t.id,
            variant: tab === t.id ? "prominent" : undefined,
          }),
        ),
      ),
      tab === "hosts" && h(HivepodHostsPanel, { btn, wrapField }),
      tab === "users" && h(HivepodUsersPanel, { btn, wrapField }),
      tab === "tools" && h(HivepodToolsPanel, { btn, wrapField }),
      tab === "accounts" && h(HivepodAccountsPanel, { wrapField }),
      tab === "agents" && h(HivepodAgentsPanel, { btn }),
    );
  }

  if (ctx.settingsCards?.register) {
    ctx.settingsCards.register({
      id: "hivepod",
      title: "Hivepod",
      icon: HivepodIcon,
      group: "Plugins",
      component: HivepodSettingsPage,
    });
  }
}

export function apply(ctx) {
  const HivepodIcon = createHivepodIcon(ctx.react);
  const runtimesByKey = new Map();
  for (const spec of RUNTIME_SPECS) {
    runtimesByKey.set(spec.key, registerSandboxHarness(ctx, spec, HivepodIcon));
  }
  registerStandaloneHarness(ctx, runtimesByKey, HivepodIcon);
}
