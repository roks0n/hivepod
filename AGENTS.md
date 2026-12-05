# AGENTS.md

Reference for AI coding and operations agents working in `buzz-agent`.

## Architecture overview

This repository builds one hardened Docker image (`buzz-agent-sandbox:latest`, targets `minimal` and `full`) and runs it in three ways:

1. **CLI Compose instances (`./buzzctl`).** Always-on containers managed with `docker-compose.yml`, reading per-agent config from `agents/<name>.env` and running `exec buzz-acp`.
2. **Hivepod always-on standalone agents (`plugins/hivepod/plugin.js`, `docker-standalone`).** Persistent `buzz-acp` containers created and managed by Buzz 1.x Desktop (`RemoteAgentType`). Config and identity live inside the agent's `home` volume under `/home/agent/.config/buzz-sandbox/`.
3. **Hivepod on-demand plugin agents (`plugins/hivepod/plugin.js`).** Short-lived containers spawned per session by Buzz Desktop (`docker run ... <acp-cmd>`) with `BUZZ_SANDBOX_PREPARE=1`, bridging Buzz tools over Buzz Desktop's loopback MCP server.

There is no build pipeline, bundler, or root `package.json`. Every host and container helper script uses only Bash, Node.js built-ins, or Python 3 stdlib.

## File map

| Path | Role | Runtime / dependencies |
|---|---|---|
| `Dockerfile` | Multi-stage image (`minimal` = Debian Trixie + `buzz-sprig` + `git`/`gh`; `full` = Node 26 + Python 3 + `uv` + CLIs + all ACP runtimes + `docker/*` helpers) | Docker / Podman |
| `buzzctl` | Host CLI for build, init, Nostr `join`/`claim-owner`, OAuth `login`, `sync-pi`, Compose lifecycle, `transcripts`, and SSH `deploy` | Bash + inline Python 3 stdlib + `jq` (`transcripts`) + `rsync`/`ssh` (`deploy`) |
| `docker-compose.yml` | Hardened single-instance Compose template (`user: 1000:1000`, `read_only`, `cap_drop: ALL`, `no-new-privileges`, `tmpfs /tmp`) | Docker Compose v2 |
| `docker-compose.prompt.yml` | Bind-mounts `AGENT_PROMPT_FILE` read-only at `/etc/buzz/system-prompt.md` | Auto-added by `buzzctl` |
| `docker-compose.ssh.yml` | Bind-mounts `AGENT_SSH_KEY_FILE` read-only at `/run/secrets/ssh_key` | Auto-added by `buzzctl` |
| `agents/.env.example` | Source of truth for supported env vars and defaults; copied by `./buzzctl init` | Template |
| `docker/entrypoint.sh` | Installed at `/usr/local/bin/buzz-sandbox-entrypoint`. Handles dual-mode startup, safe env loading, SSH/Git setup, tool gating, MCP sync, tool-index generation, recorder wrapping, and env stripping | Bash + `jq` |
| `docker/acp-recorder.mjs` | Installed at `/usr/local/bin/buzz-acp-recorder`. Transparent ACP JSON-RPC stdio wrapper that persists Buzz Desktop transcript JSON into `BUZZ_ACP_TRANSCRIPT_DIR` | Node.js built-ins only |
| `docker/standalone-ctl.py` | Installed at `/usr/local/bin/buzz-standalone-ctl`. Container-side manager for keys, `agent.json`/`agent.env`, `system-prompt.md`, NIP-OA `kind:0` profile publishing, and transcript CRUD | Python 3 stdlib only |
| `docker/refresh-tool-index.mjs` | Installed at `/usr/local/bin/buzz-refresh-tool-index`. Probes enabled binaries in `/tmp/agent-bin`, writes `~/.config/buzz-sandbox/tool-index.md`, and builds `/tmp/buzz-effective-system-prompt.md` | Node.js built-ins only |
| `docker/alchemy-usage-mcp.mjs` | Installed at `/usr/local/lib/buzz-tools/bin/alchemy-usage-mcp`. Strictly read-only Alchemy Admin Usage MCP server (`GET /v1/usage/summary`, `POST /v1/usage/time-series`) | Node.js built-ins only |
| `plugins/hivepod/icon.png` | Plugin icon automatically loaded by Buzz 1.x Desktop alongside `manifest.json` (`manifest.json` uses `deny_unknown_fields` and does not accept an `icon` key) | PNG |
| `plugins/hivepod/manifest.json` | Buzz 1.x Desktop Cordis plugin manifest (`id: "buzz-agent.hivepod"`). Declares `host.processes` (`docker`), `host.commands`, and `host.mcp: true` | JSON |
| `plugins/hivepod/plugin.js` | Single-file (~5,650-line) zero-import Cordis plugin using `ctx.react`, `ctx.agents`, `ctx.host`, and optional `ctx.reflect.get("ui")`. No build step | ES module |
| `docs/remote-desktop-agents-plan.md` | Architecture plan for future remote-host `RemoteAgentType` support | Markdown |

## Container and volume naming namespaces

Three naming conventions coexist on one host. `buzzctl ps`, `logs`, `exec`, `login`, `sync-pi`, and `transcripts` inspect them in this order:

| Namespace | Container name | Volumes | Metadata / config location |
|---|---|---|---|
| CLI Compose | `buzz-agent-<name>` | `buzz-agent-<name>_workspace`, `buzz-agent-<name>_home` | Host `agents/<name>.env` (+ optional `.prompt.md`, `.key`) |
| Hivepod always-on | `buzz-standalone-<id>` (label `buzz.agent.standalone=true`) | `buzz-standalone-<id>_workspace`, `buzz-standalone-<id>_home` | Inside `home` volume at `/home/agent/.config/buzz-sandbox/` |
| Hivepod on-demand | `buzz-{agy,claude,codex,opencode,pi}-<id>-*` (ephemeral) | `buzz-{agy,claude,codex,opencode,pi}-<id>_home` and `_workspace` | Buzz Desktop storage + optional shared seed volumes (`buzz-agy-shared_home`, `buzz-pi-shared_home`) |

`list_configured_agents()` in `buzzctl` scans `agents/*.env` and skips `.env.example`, `tools.env`, and `*.tools.env`. Keep any shared tools env file named `tools.env` or `*.tools.env` so `buzzctl --all` does not treat it as an agent instance.

## Runtime invariants in `docker/entrypoint.sh`

Keep these invariants intact when changing the Dockerfile, entrypoint, `buzzctl`, or plugin:

1. **Ad-hoc vs. daemon entrypoint mode.**
   If container arguments exist and `$1` does not start with `--`, `entrypoint.sh` executes `"$@"`. It runs `ensure_dirs`, `load_tools_env`, `setup_ssh`, `setup_gated_tools`, `setup_git`, and `sync_tool_mcps` before `exec` **only** when `BUZZ_SANDBOX_PREPARE=1` (or `true`). Without `BUZZ_SANDBOX_PREPARE`, gated tools and MCP configs are untouched.
2. **Safe env file parsing and precedence.**
   `load_env_file_safe` parses `KEY=VALUE` lines without `source` or shell evaluation. `load_standalone_agent_env` reads `~/.config/buzz-sandbox/agent.env`, then `load_tools_env` reads `/etc/buzz/tools.env` and `~/.config/buzz-sandbox/tools.env`. Existing non-empty container env vars are never overwritten. Keys listed in `is_reserved_tool_env_key` and `is_reserved_agent_env_key` are always ignored from those files so a tools env file cannot hijack `PATH`, Nostr keys, or `BUZZ_ACP_AGENT_COMMAND`.
3. **Credential-gated binaries and MCP sync.**
   `gh`, `aws`, `sentry-cli`, `sentry-mcp`, `mcp-grafana`, `alchemy-usage-mcp`, and `buzz` live in `/usr/local/lib/buzz-tools/bin` (not on default `$PATH`). `setup_gated_tools` symlinks only credentialed binaries into `/tmp/agent-bin` (which is first on `$PATH`), unless `BUZZ_EXPOSE_ALL_TOOLS=true`. `sync_tool_mcps` writes and prunes command paths only (zero secrets on disk) in:
   - `~/.gemini/config/mcp_config.json` (Antigravity)
   - `~/.claude.json` (Claude Code)
   - `~/.config/opencode/opencode.json` (OpenCode)
   - `~/.codex/config.toml` (Codex, strictly between `# BEGIN buzz-sandbox-managed-mcps` and `# END buzz-sandbox-managed-mcps`)
4. **System prompt and tool index rewriting.**
   In daemon mode, if `BUZZ_TOOL_INDEX_ENABLED` is not `false`/`0` and `node` is present, `entrypoint.sh` runs `buzz-refresh-tool-index` on startup and in a background loop every `BUZZ_TOOL_INDEX_REFRESH_SECS` (default `86400`, minimum `60`). It merges the base prompt (`BUZZ_ACP_SYSTEM_PROMPT_FILE` or `BUZZ_ACP_SYSTEM_PROMPT`) with `~/.config/buzz-sandbox/tool-index.md` into `/tmp/buzz-effective-system-prompt.md` and points `BUZZ_ACP_SYSTEM_PROMPT_FILE` there.
5. **Transparent ACP transcript recording.**
   In daemon mode, unless `BUZZ_ACP_RECORD_TRANSCRIPTS` is `false`/`0`, `entrypoint.sh` saves the resolved runtime in `BUZZ_SANDBOX_REAL_ACP_COMMAND` and `BUZZ_SANDBOX_REAL_ACP_ARGS` and sets `BUZZ_ACP_AGENT_COMMAND=/usr/local/bin/buzz-acp-recorder`. Any new runtime must preserve raw ACP JSON-RPC stdio compatibility with `docker/acp-recorder.mjs`.
6. **Pre-exec environment hygiene.**
   `setup_ssh` unsets `SSH_PRIVATE_KEY` and `SSH_PRIVATE_KEY_B64` immediately after writing `~/.ssh/id_ed25519`. Before `exec buzz-acp`, `entrypoint.sh` unsets `AGENT_NAME`, `AGENT_IMAGE`, `AGENT_TARGET`, `AGENT_MEM_LIMIT`, `AGENT_CPUS`, `AGENT_PIDS_LIMIT`, `AGENT_READ_ONLY_ROOTFS`, `AGENT_ENV_FILE`, `AGENT_PROMPT_FILE`, `AGENT_SSH_KEY_FILE`, and `GIT_REPOS`.

## Security constraints

- Never commit, print, or log contents of `agents/*.env`, `agents/*.key`, `*.pem`, `nsec`, API keys, or OAuth tokens.
- Never parse env files with `source` or `eval`; keep `read_env_var` in `buzzctl` and `load_env_file_safe` in `docker/entrypoint.sh` non-executing.
- Never pass Nostr private keys in process `argv` or environment variables when avoidable; `buzzctl` passes signing keys to inline Python over file descriptors 3 and 4.
- Keep `docker/alchemy-usage-mcp.mjs` strictly read-only (`GET /v1/usage/summary` and `POST /v1/usage/time-series` only).
- Adding a new entry under `host` in `plugins/hivepod/manifest.json` requires the user to click **Update** in Buzz Desktop Plugin Settings before the new grant takes effect.

## Verification commands

Run the checks that match the files you changed:

```bash
# Shell syntax
bash -n buzzctl docker/entrypoint.sh

# JavaScript / ES module syntax (Node.js built-in parser)
node --check docker/acp-recorder.mjs docker/refresh-tool-index.mjs docker/alchemy-usage-mcp.mjs plugins/hivepod/plugin.js

# Python syntax
python3 -m py_compile docker/standalone-ctl.py

# Plugin manifest JSON validity
jq empty plugins/hivepod/manifest.json

# CLI smoke check
./buzzctl help
./buzzctl ps

# Full or minimal image build check
./buzzctl build
./buzzctl build --target minimal
```
