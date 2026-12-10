// Hardened Docker operations for hivepod-daemon.
// Only this module touches the Docker daemon; enforces read-only rootfs, cap-drop ALL,
// image allowlisting, volume name validation, resource caps, and NIP-OA verification.

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { verifyNipOaAuthTag } from "./nostr.mjs";

const RUNTIME_SPECS = Object.freeze({
  antigravity: {
    key: "antigravity",
    shortLabel: "Antigravity",
    volPrefix: "buzz-agy",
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
      '  if [ -f "/src/.gemini/antigravity-cli/$f" ] && [ ! -f "/dst/.gemini/antigravity-cli/$f" ]; then cp -f "/src/.gemini/antigravity-cli/$f" "/dst/.gemini/antigravity-cli/$f"; fi',
      "done",
      "for f in acp-auth-state.json onboarding.json; do",
      '  if [ -f "/src/.gemini/antigravity-cli/cache/$f" ] && [ ! -f "/dst/.gemini/antigravity-cli/cache/$f" ]; then cp -f "/src/.gemini/antigravity-cli/cache/$f" "/dst/.gemini/antigravity-cli/cache/$f"; fi',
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
    },
  },
  claude: {
    key: "claude",
    shortLabel: "Claude",
    volPrefix: "buzz-claude",
    defaultAuthVolume: "buzz-claude-shared_home",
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
    },
  },
  codex: {
    key: "codex",
    shortLabel: "Codex",
    volPrefix: "buzz-codex",
    defaultAuthVolume: "buzz-codex-shared_home",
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
    },
  },
  opencode: {
    key: "opencode",
    shortLabel: "OpenCode",
    volPrefix: "buzz-opencode",
    defaultAuthVolume: "buzz-opencode-shared_home",
    initDirs: ["/dst/.local/share/opencode", "/dst/.config/opencode", "/dst/.cache/opencode"],
    seedScript: [
      "if [ -f /src/.local/share/opencode/auth.json ] && [ ! -f /dst/.local/share/opencode/auth.json ]; then cp -f /src/.local/share/opencode/auth.json /dst/.local/share/opencode/auth.json; fi",
      "if [ -f /src/.config/opencode/opencode.json ] && [ ! -f /dst/.config/opencode/opencode.json ]; then cp -f /src/.config/opencode/opencode.json /dst/.config/opencode/opencode.json; fi",
    ].join("\n"),
    chownPaths: "/dst/.local /dst/.config /dst/.cache",
    authCheckCmd: "test -s /home/agent/.local/share/opencode/auth.json",
    logoutCmd: "rm -f /home/agent/.local/share/opencode/auth.json",
    login: { mode: "terminal" },
  },
  pi: {
    key: "pi",
    shortLabel: "Pi",
    volPrefix: "buzz-pi",
    defaultAuthVolume: "buzz-pi-shared_home",
    initDirs: ["/dst/.pi/agent"],
    seedScript: [
      'if [ -f /src/.pi/agent/auth.json ] && ! jq -e \'(type == "object") and (length > 0)\' /dst/.pi/agent/auth.json >/dev/null 2>&1; then cp -f /src/.pi/agent/auth.json /dst/.pi/agent/auth.json; fi',
      'if [ -f /src/.pi/agent/models.json ] && ! jq -e \'((.providers | type) == "object") and ((.providers | length) > 0)\' /dst/.pi/agent/models.json >/dev/null 2>&1; then cp -f /src/.pi/agent/models.json /dst/.pi/agent/models.json; fi',
      'if [ -f /src/.pi/agent/settings.json ] && ! jq -e \'(.defaultProvider // "") != "" or (.defaultModel // "") != "" or ((.packages // []) | length) > 0\' /dst/.pi/agent/settings.json >/dev/null 2>&1; then cp -f /src/.pi/agent/settings.json /dst/.pi/agent/settings.json; fi',
      "chmod 0600 /dst/.pi/agent/auth.json /dst/.pi/agent/models.json 2>/dev/null || true",
    ].join("\n"),
    chownPaths: "/dst/.pi",
    authCheckCmd:
      'jq -e \'(type == "object") and (length > 0)\' /home/agent/.pi/agent/auth.json >/dev/null 2>&1 || jq -e \'((.providers | type) == "object") and ((.providers | length) > 0)\' /home/agent/.pi/agent/models.json >/dev/null 2>&1',
    logoutCmd: "rm -f /home/agent/.pi/agent/auth.json",
    login: { mode: "terminal" },
  },
});

const VALID_RUNTIMES = new Set([...Object.keys(RUNTIME_SPECS), "buzz-agent"]);
const SHARED_VOLUME_RE = /^buzz-(?:agy|claude|codex|opencode|pi|standalone)-shared_home$/;
const AGENT_HOME_VOLUME_RE = /^buzz-standalone-[a-z0-9]{12}_home$/;
const IMAGE_RE = /^[a-zA-Z0-9][a-zA-Z0-9._/:@-]{1,200}$/;
const HEX64_RE = /^[0-9a-f]{64}$/;

function stripAnsi(text) {
  return String(text || "").replace(/\u001b\[[0-9;]*[A-Za-z]/g, "");
}

function safeSlug(text, maxLen = 12) {
  const clean = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, maxLen);
  return clean || "agent";
}

function parseMemToBytes(raw, fallbackBytes) {
  const m = /^(\d+(?:\.\d+)?)\s*([kmgKMG])?[bB]?$/.exec(String(raw || "").trim());
  if (!m) return fallbackBytes;
  const num = Number(m[1]);
  const unit = (m[2] || "").toLowerCase();
  const mult = unit === "g" ? 1024 ** 3 : unit === "m" ? 1024 ** 2 : unit === "k" ? 1024 : 1;
  return Math.max(256 * 1024 * 1024, Math.floor(num * mult));
}

function clampMemory(raw, maxRaw) {
  const maxBytes = parseMemToBytes(maxRaw || "4g", 4 * 1024 ** 3);
  const reqBytes = parseMemToBytes(raw || maxRaw || "4g", maxBytes);
  const bytes = Math.min(reqBytes, maxBytes);
  const mb = Math.max(256, Math.round(bytes / (1024 * 1024)));
  return `${mb}m`;
}

function clampCpus(raw, maxRaw) {
  const maxVal = Math.max(0.5, Number(maxRaw) || 2);
  const reqVal = Number(raw);
  if (!Number.isFinite(reqVal) || reqVal <= 0) return String(maxVal);
  return String(Math.max(0.25, Math.min(reqVal, maxVal)));
}

export function namesFor(pubkey) {
  const slug = safeSlug(pubkey, 12);
  return {
    slug,
    containerName: `buzz-standalone-${slug}`,
    homeVol: `buzz-standalone-${slug}_home`,
    workspaceVol: `buzz-standalone-${slug}_workspace`,
  };
}

export class DockerOps {
  constructor({
    store,
    defaultImage = "ghcr.io/roks0n/hivepod:latest",
    allowedImagePrefixes = [],
    maxMemory = "4g",
    maxCpus = "2",
  }) {
    this.store = store;
    this.defaultImage = defaultImage;
    this.maxMemory = maxMemory;
    this.maxCpus = maxCpus;
    const basePrefixes = [
      defaultImage.includes(":") ? `${defaultImage.split(":")[0]}:` : defaultImage,
      "ghcr.io/roks0n/hivepod:",
      "buzz-agent-sandbox:",
    ];
    this.allowedImagePrefixes = [
      ...new Set(
        [...basePrefixes, ...allowedImagePrefixes]
          .map((s) => String(s || "").trim())
          .filter(Boolean),
      ),
    ];
  }

  validateImage(rawImage) {
    const img = String(rawImage || "").trim() || this.defaultImage;
    if (!IMAGE_RE.test(img) || img.startsWith("-")) {
      throw new Error(`Invalid Docker image name: ${img}`);
    }
    const allowed = this.allowedImagePrefixes.some((prefix) =>
      prefix === "*" || img === prefix || img.startsWith(prefix),
    );
    if (!allowed) {
      throw new Error(
        `Image '${img}' is not allowed on this daemon (allowed prefixes: ${this.allowedImagePrefixes.join(", ")}).`,
      );
    }
    return img;
  }

  validateVolumeName(vol) {
    const clean = String(vol || "").trim();
    if (!clean) return "";
    if (!SHARED_VOLUME_RE.test(clean) && !AGENT_HOME_VOLUME_RE.test(clean)) {
      throw new Error(`Invalid Docker volume name: ${clean}`);
    }
    return clean;
  }

  execDocker(args, { stdin, timeoutMs = 30_000, onOutput } = {}) {
    return new Promise((resolve, reject) => {
      const child = spawn("docker", args, {
        stdio: ["pipe", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";
      let settled = false;
      const timer = setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {
          // Ignore.
        }
      }, timeoutMs);

      child.stdout.on("data", (chunk) => {
        const txt = chunk.toString("utf8");
        stdout += txt;
        onOutput?.(txt);
      });
      child.stderr.on("data", (chunk) => {
        const txt = chunk.toString("utf8");
        stderr += txt;
        onOutput?.(txt);
      });
      child.on("error", (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });
      child.on("close", (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ code: code ?? 1, stdout, stderr });
      });

      if (stdin !== undefined) {
        child.stdin.write(stdin);
      }
      child.stdin.end();
    });
  }

  async checkStatus() {
    const [verRes, imgRes, volRes] = await Promise.all([
      this.execDocker(["version", "--format", "{{.Server.Version}}"], { timeoutMs: 10_000 }).catch(
        (err) => ({ code: 1, stdout: "", stderr: err.message }),
      ),
      this.execDocker(["images", "--format", "{{.Repository}}:{{.Tag}}"], { timeoutMs: 10_000 }).catch(
        () => ({ code: 1, stdout: "", stderr: "" }),
      ),
      this.execDocker(["volume", "ls", "--format", "{{.Name}}"], { timeoutMs: 10_000 }).catch(
        () => ({ code: 1, stdout: "", stderr: "" }),
      ),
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
            .filter((v) => SHARED_VOLUME_RE.test(v) || AGENT_HOME_VOLUME_RE.test(v))
        : [];
    return {
      ok: Boolean(version),
      version,
      defaultImage: this.defaultImage,
      images,
      volumes,
      error: verRes.code !== 0 ? verRes.stderr.trim() || "Docker daemon unreachable" : "",
    };
  }

  async pullImage(rawImage, { onProgress } = {}) {
    const img = this.validateImage(rawImage);
    const res = await this.execDocker(["pull", img], {
      timeoutMs: 10 * 60_000,
      onOutput: onProgress,
    });
    if (res.code !== 0) {
      throw new Error(`Failed to pull ${img}: ${res.stderr.trim() || res.stdout.trim() || `exit ${res.code}`}`);
    }
    return { ok: true, image: img };
  }

  async ensureImagePresent(rawImage) {
    const img = this.validateImage(rawImage);
    const inspect = await this.execDocker(["image", "inspect", "--format", "{{.Id}}", img], {
      timeoutMs: 10_000,
    });
    if (inspect.code === 0 && inspect.stdout.trim()) return img;
    if (img.includes("/")) {
      await this.pullImage(img);
      return img;
    }
    throw new Error(`Image '${img}' is not present on this Hivepod daemon.`);
  }

  async listContainers() {
    const fmt =
      '{{.Names}}\t{{.State}}\t{{.Status}}\t{{.Label "buzz.agent.pubkey"}}\t{{.Label "buzz.agent.name"}}\t{{.Label "buzz.agent.runtime"}}\t{{.Label "buzz.agent.owner"}}\t{{.Image}}';
    const res = await this.execDocker(
      ["ps", "-a", "--filter", "label=buzz.agent.standalone=true", "--format", fmt],
      { timeoutMs: 10_000 },
    );
    if (res.code !== 0) {
      throw new Error(res.stderr.trim() || `docker ps failed (exit ${res.code})`);
    }
    return res.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [containerName, state, status, pubkey, name, runtime, ownerLabel, image] =
          line.split("\t");
        const rec = pubkey ? this.store.getAgentRecord(pubkey) : null;
        return {
          containerName: containerName || "",
          state: state || "unknown",
          running: state === "running",
          status: status || state || "unknown",
          pubkey: (pubkey || "").toLowerCase(),
          name: name || rec?.name || containerName || "",
          runtime: runtime || rec?.runtime || "antigravity",
          ownerPubkey: (ownerLabel || rec?.ownerPubkey || "").toLowerCase(),
          image: image || "",
        };
      });
  }

  async resolveAgentOwner(pubkey) {
    const pk = String(pubkey || "").toLowerCase();
    const rec = this.store.getAgentRecord(pk);
    if (rec?.ownerPubkey) return rec.ownerPubkey;

    const { containerName } = namesFor(pk);
    const inspect = await this.execDocker(
      ["inspect", "--format", '{{index .Config.Labels "buzz.agent.owner"}}', containerName],
      { timeoutMs: 6_000 },
    ).catch(() => ({ code: 1, stdout: "" }));
    const labelOwner = inspect.code === 0 ? inspect.stdout.trim().toLowerCase() : "";
    if (HEX64_RE.test(labelOwner)) {
      this.store.recordAgent(pk, { ownerPubkey: labelOwner });
      return labelOwner;
    }

    try {
      const meta = await this.runCtl(pk, "get-config", { readOnly: true });
      const metaOwner = String(meta?.owner || "").trim().toLowerCase();
      if (HEX64_RE.test(metaOwner)) {
        this.store.recordAgent(pk, { ownerPubkey: metaOwner, name: meta.name, runtime: meta.runtime });
        return metaOwner;
      }
    } catch {
      // Volume may not exist yet.
    }
    return "";
  }

  async ensureVolumesSeeded(pubkey, cfg) {
    const { homeVol, workspaceVol } = namesFor(pubkey);
    const runtime = VALID_RUNTIMES.has(cfg.runtime) ? cfg.runtime : "antigravity";
    const spec = RUNTIME_SPECS[runtime] || null;
    const img = await this.ensureImagePresent(cfg.image);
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

    const authVol = this.validateVolumeName(cfg.authVolume || spec?.defaultAuthVolume || "");
    if (authVol && SHARED_VOLUME_RE.test(authVol)) {
      const volList = await this.execDocker(["volume", "ls", "--format", "{{.Name}}"], {
        timeoutMs: 8_000,
      });
      const existing = volList.stdout.split(/\r?\n/).map((s) => s.trim());
      if (existing.includes(authVol)) {
        args.push("-v", `${authVol}:/src:ro`);
      }
    }

    args.push("--entrypoint", "sh", img, "-c", scriptLines.join("\n"));
    const res = await this.execDocker(args, { timeoutMs: 25_000 });
    if (res.code !== 0) {
      throw new Error(`Failed to initialize volumes (exit ${res.code}): ${res.stderr.trim()}`);
    }
  }

  async runCtl(pubkey, action, { payload, image, network = false, readOnly = false, timeoutMs = 25_000 } = {}) {
    const pk = String(pubkey || "").toLowerCase();
    if (!HEX64_RE.test(pk)) throw new Error("Invalid agent pubkey");
    const { containerName, homeVol } = namesFor(pk);
    const img = this.validateImage(image || this.store.getAgentRecord(pk)?.image || this.defaultImage);
    const stdinStr = payload !== undefined ? `${JSON.stringify(payload)}\n` : undefined;

    const execArgs = ["exec"];
    if (stdinStr !== undefined) execArgs.push("-i");
    execArgs.push(containerName, "/usr/local/bin/buzz-standalone-ctl", action);
    const execRes = await this.execDocker(execArgs, { stdin: stdinStr, timeoutMs });
    if (execRes.code === 0 && execRes.stdout.trim()) {
      return JSON.parse(execRes.stdout.trim());
    }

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
    const runRes = await this.execDocker(runArgs, { stdin: stdinStr, timeoutMs });
    if (runRes.code !== 0) {
      throw new Error(
        `buzz-standalone-ctl ${action} failed: ${runRes.stderr.trim() || execRes.stderr.trim() || `exit ${runRes.code}`}`,
      );
    }
    return runRes.stdout.trim() ? JSON.parse(runRes.stdout.trim()) : {};
  }

  async writeToolsEnv(pubkey, enabledTools, { image } = {}) {
    const entries = this.store.compileToolsEntries(enabledTools);
    const hasEntries = Object.keys(entries).length > 0;
    try {
      const res = await this.runCtl(pubkey, "set-tools", {
        image,
        payload: hasEntries ? { entries } : { clear: true },
      });
      return Array.isArray(res?.keys) ? res.keys : Object.keys(entries).sort();
    } catch (err) {
      if (!/unknown action/i.test(err.message)) throw err;
    }

    const { homeVol } = namesFor(pubkey);
    const img = this.validateImage(image || this.defaultImage);
    const lines = Object.entries(entries)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`);
    const content = hasEntries ? `# Auto-generated by hivepod-daemon.\n${lines.join("\n")}\n` : "";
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
      { stdin: hasEntries ? content : undefined, timeoutMs: 20_000 },
    );
    if (res.code !== 0) {
      throw new Error(`Failed to write tools.env: ${res.stderr.trim() || `exit ${res.code}`}`);
    }
    return Object.keys(entries).sort();
  }

  async recreateAndStartContainer(pubkey, meta, ownerPubkey) {
    const { slug, containerName, homeVol, workspaceVol } = namesFor(pubkey);
    const img = await this.ensureImagePresent(meta.image);
    const mem = clampMemory(meta.memoryLimit, this.maxMemory);
    const cpus = clampCpus(meta.cpuLimit, this.maxCpus);
    const owner = String(ownerPubkey || meta.owner || "").toLowerCase();

    await this.execDocker(["rm", "-f", containerName], { timeoutMs: 15_000 }).catch(() => undefined);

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
      mem,
      "--cpus",
      cpus,
      "--tmpfs",
      "/tmp:rw,nosuid,nodev,size=1g",
      "-v",
      `${workspaceVol}:/workspace`,
      "-v",
      `${homeVol}:/home/agent`,
      "--label",
      "buzz.agent.managed=true",
      "--label",
      "buzz.agent.standalone=true",
      "--label",
      `buzz.agent.pubkey=${pubkey}`,
      "--label",
      `buzz.agent.owner=${owner}`,
      "--label",
      `buzz.agent.name=${String(meta.name || slug).replace(/[\r\n]/g, " ")}`,
      "--label",
      `buzz.agent.runtime=${meta.runtime || "antigravity"}`,
      img,
    ];

    const res = await this.execDocker(args, { timeoutMs: 30_000 });
    if (res.code !== 0) {
      throw new Error(`Failed to start ${containerName}: ${res.stderr.trim() || `exit ${res.code}`}`);
    }
    this.store.recordAgent(pubkey, {
      ownerPubkey: owner,
      name: meta.name || slug,
      runtime: meta.runtime || "antigravity",
      image: img,
      enabledTools: Array.isArray(meta.enabledTools) ? meta.enabledTools : [],
    });
  }

  _sanitizeClientConfig(rawConfig) {
    const cfg = rawConfig && typeof rawConfig === "object" ? rawConfig : {};
    const runtime = VALID_RUNTIMES.has(String(cfg.runtime || "").toLowerCase())
      ? String(cfg.runtime).toLowerCase()
      : "antigravity";
    const spec = RUNTIME_SPECS[runtime] || null;
    return {
      runtime,
      model: String(cfg.model || "").trim(),
      effort: String(cfg.effort || "").trim(),
      instructions: typeof cfg.instructions === "string" ? cfg.instructions : "",
      scope: cfg.scope === "channel" ? "channel" : "thread",
      respondTo: ["anyone", "allowlist", "owner-only", "nobody"].includes(cfg.respondTo)
        ? cfg.respondTo
        : "anyone",
      allowlist: cfg.allowlist || "",
      enabledTools: Array.isArray(cfg.enabledTools)
        ? [...new Set(cfg.enabledTools.map((x) => String(x || "").trim()).filter(Boolean))]
        : [],
      image: this.validateImage(cfg.image),
      authVolume: this.validateVolumeName(cfg.authVolume ?? spec?.defaultAuthVolume ?? ""),
      // Remote daemon NEVER accepts arbitrary host bind mounts from clients.
      envFile: "",
      memoryLimit: clampMemory(cfg.memoryLimit, this.maxMemory),
      cpuLimit: clampCpus(cfg.cpuLimit, this.maxCpus),
    };
  }

  async provision({ name, picture, community, config }, caller) {
    const cfg = this._sanitizeClientConfig(config);
    const img = await this.ensureImagePresent(cfg.image);
    cfg.image = img;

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
      { timeoutMs: 25_000 },
    );
    if (keyRes.code !== 0 || !keyRes.stdout.trim()) {
      throw new Error(`keygen failed in ${img}: ${keyRes.stderr.trim() || `exit ${keyRes.code}`}`);
    }
    const { privkey_hex: privkeyHex, pubkey } = JSON.parse(keyRes.stdout.trim());
    if (!HEX64_RE.test(pubkey)) {
      throw new Error("buzz-standalone-ctl keygen returned invalid pubkey");
    }

    await this.ensureVolumesSeeded(pubkey, cfg);
    const meta = await this.runCtl(pubkey, "init-agent", {
      image: img,
      payload: {
        privkey_hex: privkeyHex,
        pubkey,
        name: String(name || "agent").trim(),
        ...(picture ? { picture: String(picture).trim() } : {}),
        community: String(community || "").trim(),
        owner: caller.pubkey,
        config: cfg,
      },
    });
    if (cfg.enabledTools.length > 0) {
      await this.writeToolsEnv(pubkey, cfg.enabledTools, { image: img });
    }
    this.store.recordAgent(pubkey, {
      ownerPubkey: caller.pubkey,
      name: meta.name || name,
      runtime: cfg.runtime,
      image: img,
      enabledTools: cfg.enabledTools,
    });
    return { pubkey, ...(picture ? { picture } : {}) };
  }

  async activate({ pubkey, name, community, auth, config }, caller) {
    const pk = String(pubkey || "").toLowerCase();
    if (!HEX64_RE.test(pk)) throw new Error("Invalid agent pubkey");

    // Cryptographically verify Buzz's NIP-OA owner authorization tag.
    const verifiedOwner = verifyNipOaAuthTag(pk, auth);
    if (!verifiedOwner) {
      throw new Error("Invalid NIP-OA owner authorization signature.");
    }
    if (caller.role !== "admin" && verifiedOwner !== caller.pubkey) {
      throw new Error("NIP-OA owner pubkey does not match your signed-in Nostr account.");
    }

    let existing = {};
    try {
      existing = await this.runCtl(pk, "get-config", { readOnly: true });
    } catch {
      // Fresh volume.
    }
    const cfg = this._sanitizeClientConfig(config !== undefined ? { ...existing, ...config } : existing);
    await this.ensureVolumesSeeded(pk, cfg);

    const updated = await this.runCtl(pk, "set-config", {
      image: cfg.image,
      payload: {
        ...cfg,
        name: String(name || existing.name || "agent").trim(),
        community: String(community || existing.community || "").trim(),
        owner: verifiedOwner,
        auth,
      },
    });

    await this.writeToolsEnv(pk, cfg.enabledTools, { image: cfg.image });

    await this.runCtl(pk, "publish-profile", {
      image: cfg.image,
      network: true,
      payload: {
        name: String(name || existing.name || "agent").trim(),
        community: String(community || existing.community || "").trim(),
      },
      timeoutMs: 25_000,
    });

    await this.recreateAndStartContainer(pk, updated, verifiedOwner);
    return { ok: true };
  }

  async updateConfig({ pubkey, name, community, config }, caller) {
    const pk = String(pubkey || "").toLowerCase();
    const owner = (await this.resolveAgentOwner(pk)) || caller.pubkey;
    const cfg = this._sanitizeClientConfig(config);
    await this.ensureVolumesSeeded(pk, cfg);
    const updated = await this.runCtl(pk, "set-config", {
      image: cfg.image,
      payload: {
        ...cfg,
        ...(name ? { name } : {}),
        ...(community ? { community } : {}),
      },
    });
    const toolKeys = await this.writeToolsEnv(pk, cfg.enabledTools, { image: cfg.image });
    await this.recreateAndStartContainer(pk, updated, owner);
    return { ...updated, toolKeys };
  }

  async getContainerStatus(pubkey) {
    const { containerName } = namesFor(pubkey);
    const res = await this.execDocker(
      [
        "inspect",
        "--format",
        "{{.State.Status}}|{{.State.Running}}|{{.State.StartedAt}}|{{.RestartCount}}",
        containerName,
      ],
      { timeoutMs: 8_000 },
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

  async containerAction(pubkey, action) {
    const { containerName } = namesFor(pubkey);
    if (action === "stop") {
      const res = await this.execDocker(["stop", containerName], { timeoutMs: 20_000 });
      if (res.code !== 0) throw new Error(res.stderr.trim() || `docker stop failed`);
      return { ok: true };
    }
    if (action === "start") {
      const res = await this.execDocker(["start", containerName], { timeoutMs: 20_000 });
      if (res.code !== 0) throw new Error(res.stderr.trim() || `docker start failed`);
      return { ok: true };
    }
    const meta = await this.runCtl(pubkey, "get-config", { readOnly: true });
    const owner = await this.resolveAgentOwner(pubkey);
    await this.recreateAndStartContainer(pubkey, meta, owner);
    return { ok: true };
  }

  async removeAgent(pubkey) {
    const { containerName, workspaceVol, homeVol } = namesFor(pubkey);
    await this.execDocker(["rm", "-f", containerName], { timeoutMs: 20_000 }).catch(() => undefined);
    await this.execDocker(["volume", "rm", "-f", workspaceVol, homeVol], { timeoutMs: 20_000 }).catch(
      () => undefined,
    );
    this.store.deleteAgentRecord(pubkey);
    return { ok: true };
  }

  async getLogs(pubkey, tail = 100) {
    const { containerName } = namesFor(pubkey);
    const n = Math.max(10, Math.min(Number(tail) || 100, 1000));
    const res = await this.execDocker(["logs", "--tail", String(n), containerName], {
      timeoutMs: 12_000,
    });
    return { logs: `${res.stdout}${res.stderr}`.trim() };
  }

  async checkVolumeAuth(runtimeKey, volumeName, image) {
    const spec = RUNTIME_SPECS[runtimeKey];
    if (!spec) return { signedIn: false };
    const vol = this.validateVolumeName(volumeName);
    if (!vol) return { signedIn: false };
    const volList = await this.execDocker(["volume", "ls", "--format", "{{.Name}}"], {
      timeoutMs: 8_000,
    });
    if (!volList.stdout.split(/\r?\n/).map((s) => s.trim()).includes(vol)) {
      return { signedIn: false };
    }
    const img = this.validateImage(image);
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
        `${vol}:/home/agent:ro`,
        "--entrypoint",
        "sh",
        img,
        "-c",
        spec.authCheckCmd,
      ],
      { timeoutMs: 10_000 },
    );
    return { signedIn: res.code === 0 };
  }

  async logoutVolume(runtimeKey, volumeName, image) {
    const spec = RUNTIME_SPECS[runtimeKey];
    if (!spec) return { ok: true };
    const vol = this.validateVolumeName(volumeName);
    if (!vol) return { ok: true };
    const img = this.validateImage(image);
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
        `${vol}:/home/agent`,
        "--entrypoint",
        "sh",
        img,
        "-c",
        spec.logoutCmd,
      ],
      { timeoutMs: 10_000 },
    );
    return { ok: true };
  }

  async syncPiConfig({
    volumeName,
    image,
    modelsJson,
    authJson,
    settingsJson,
    defaultProvider,
    defaultModel,
  } = {}) {
    const vol = this.validateVolumeName(volumeName);
    if (!vol) throw new Error("Valid volume name is required.");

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
      if (typeof raw === "object" && !Array.isArray(raw)) {
        return raw;
      }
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
    const providerNames = Object.keys(providersObj).sort();
    const authKeys = auth ? Object.keys(auth).sort() : [];

    const settingsProvider =
      settings && typeof settings.defaultProvider === "string" ? settings.defaultProvider.trim() : "";
    const settingsModel =
      settings && typeof settings.defaultModel === "string" ? settings.defaultModel.trim() : "";

    let chosenProvider = overrideProvider || settingsProvider;
    let chosenModel =
      overrideModel || (overrideProvider && overrideProvider !== settingsProvider ? "" : settingsModel);

    if (!chosenProvider) {
      for (const pName of providerNames) {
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
    if (Buffer.byteLength(envelope, "utf8") > 512 * 1024) {
      throw new Error("Pi config payload exceeds 512 KiB limit.");
    }

    const img = await this.ensureImagePresent(image);
    const writerScript = [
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
        `${vol}:/dst`,
        "--entrypoint",
        "node",
        img,
        "-e",
        writerScript,
      ],
      { stdin: `${envelope}\n`, timeoutMs: 25_000 },
    );
    if (res.code !== 0) {
      throw new Error(`Failed to sync Pi config into ${vol}: ${res.stderr.trim() || `exit ${res.code}`}`);
    }

    return {
      ok: true,
      volume: vol,
      providers: providerNames,
      authKeys,
      defaultProvider: chosenProvider,
      defaultModel: chosenModel,
    };
  }

  async startInteractiveLogin({ runtimeKey, volumeName, image, onDone }) {
    const spec = RUNTIME_SPECS[runtimeKey];
    if (!spec || !spec.login || spec.login.mode === "terminal") {
      throw new Error(`Interactive web login is not supported for ${runtimeKey}.`);
    }
    const vol = this.validateVolumeName(volumeName);
    if (!vol) throw new Error("Valid volume name is required.");
    const img = await this.ensureImagePresent(image);

    // Ensure volume dirs exist and are owned by 1000:1000
    const prepScript = [
      "set -e",
      "chown 1000:1000 /dst",
      `mkdir -p ${spec.initDirs.join(" ")}`,
      `chown -R 1000:1000 ${spec.chownPaths}`,
    ].join("\n");
    const prepRes = await this.execDocker(
      [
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
        `${vol}:/dst`,
        "--entrypoint",
        "sh",
        img,
        "-c",
        prepScript,
      ],
      { timeoutMs: 20_000 },
    );
    if (prepRes.code !== 0) {
      throw new Error(`Could not prepare volume ${vol}: ${prepRes.stderr.trim()}`);
    }

    const sessionId = crypto.randomBytes(8).toString("hex");
    const containerName = `${spec.volPrefix}-login-${sessionId}`;
    const child = spawn(
      "docker",
      [
        "run",
        "-i",
        "--rm",
        "--name",
        containerName,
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
        `${vol}:/home/agent`,
        "-e",
        "HOME=/home/agent",
        "-e",
        "TERM=dumb",
        img,
        ...spec.login.cmd,
      ],
      { stdio: ["pipe", "pipe", "pipe"] },
    );

    let output = "";
    let cancelled = false;
    let infoResolved = false;

    const infoPromise = new Promise((resolve, reject) => {
      const urlTimer = setTimeout(() => {
        if (!infoResolved) {
          infoResolved = true;
          try {
            child.kill("SIGKILL");
          } catch {
            // Ignore.
          }
          reject(new Error(`Timed out waiting for sign-in link from ${spec.login.cmd.join(" ")}.`));
        }
      }, 25_000);

      const handleChunk = (buf) => {
        output += buf.toString("utf8");
        if (infoResolved) return;
        const clean = stripAnsi(output);
        const urlMatch = spec.login.urlRegex?.exec(clean);
        if (!urlMatch) return;
        if (spec.login.mode === "device-code") {
          const codeMatch = spec.login.codeRegex?.exec(clean);
          if (!codeMatch) return;
          infoResolved = true;
          clearTimeout(urlTimer);
          resolve({ sessionId, url: urlMatch[0], deviceCode: codeMatch[0] });
        } else {
          infoResolved = true;
          clearTimeout(urlTimer);
          resolve({ sessionId, url: urlMatch[0], deviceCode: "" });
        }
      };

      child.stdout.on("data", handleChunk);
      child.stderr.on("data", handleChunk);
      child.on("close", (code) => {
        clearTimeout(urlTimer);
        if (!infoResolved) {
          infoResolved = true;
          reject(
            new Error(
              stripAnsi(output).trim() || `Sign-in exited early (code ${code ?? "signal"}).`,
            ),
          );
        }
        onDone?.({
          sessionId,
          ok: !cancelled && code === 0,
          cancelled,
          error:
            !cancelled && code !== 0
              ? stripAnsi(output).trim() || `${spec.shortLabel} sign-in failed (exit ${code})`
              : "",
        });
      });
    });

    const info = await infoPromise;
    return {
      sessionId,
      info,
      submitCode: (code) => {
        const clean = String(code || "").trim();
        if (!clean) throw new Error("Authorization code is required.");
        child.stdin.write(`${clean}\n`);
      },
      cancel: () => {
        cancelled = true;
        try {
          child.kill("SIGKILL");
        } catch {
          // Ignore.
        }
        void this.execDocker(["rm", "-f", containerName], { timeoutMs: 8_000 }).catch(
          () => undefined,
        );
      },
    };
  }
}
