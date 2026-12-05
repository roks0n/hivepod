<p>
  <img src="logo-light.png" alt="hivepod" width="280" />
</p>

# Hivepod

Self-contained, hardened Docker sandbox for running one or many [Buzz (`buzz.xyz`)](https://buzz.xyz) AI agents on a local machine or Linux server.

Each agent runs in its own container with dedicated `/workspace` and `/home/agent` Docker volumes, an explicit environment variable allowlist, and credential-gated CLI and MCP tools.

> Working on this repository with an AI coding or ops agent? See [AGENTS.md](AGENTS.md) for the full file map, container naming namespaces, entrypoint invariants, and verification commands.

## Choose your mode

| Mode | Best for | Stays online when Desktop closes? | How you manage it |
|---|---|---|---|
| **Buzz Desktop: Hivepod** (under *Remote*) | Team agents that teammates `@mention` in shared channels | Yes (always-on `buzz-acp` container) | Buzz Desktop **My Agents** and **Agent Sidebar** |
| **Buzz Desktop: `<Runtime> (Hivepod)`** | Personal desktop agents (`Antigravity`, `Claude`, `Codex`, `OpenCode`, `Pi`) | No (started on demand by Buzz Desktop) | Buzz Desktop **My Agents** and **Agent Sidebar** |
| **Headless CLI (`./buzzctl`)** | Always-on agents on your workstation, homelab, or VPS | Yes (Docker Compose service per agent) | Terminal (`./buzzctl` and `agents/<name>.env`) |

## Prerequisites

- **Docker or Podman** with Docker Compose v2 (`docker compose` or `podman compose`).
- **`python3`** on the host for `./buzzctl join`, `./buzzctl claim-owner`, `./buzzctl sync-pi`, and `./buzzctl transcripts`.
- **`jq`** on the host for `./buzzctl transcripts`.
- **`ssh` and `rsync`** on the host for `./buzzctl deploy`.

## What runs inside the sandbox

- **Hardened container defaults.** Non-root UID 1000 (`agent`), read-only root filesystem, `cap_drop: ALL`, `no-new-privileges`, `tini` init, PID/memory/CPU limits, and JSON log rotation.
- **Six agent runtimes (`full` target, default).** Built-in `buzz-agent` (from Block's static [`ghcr.io/block/buzz-sprig`](https://github.com/block/buzz) binary), Claude Code (`claude-agent-acp`), OpenAI Codex (`codex-acp`), Google Antigravity (`agy acp`), Pi (`pi-acp`), and OpenCode (`opencode acp`). Use `--target minimal` if you only need `buzz-agent`, `buzz-dev-mcp`, `git`, and `gh`.
- **Developer toolchain (`full` target).** Node.js 26 LTS, `pnpm`, Python 3 with `uv`/`uvx`, Git with `git-lfs` and Nostr git helpers, `rg`, `fd`, `tree`, `jq`, `yq`, `sqlite3`, `psql`, and `redis-cli`.
- **Credential-gated tools and auto-MCP.** External CLIs (`gh`, `aws` v2, `sentry-cli`, `buzz`) and stdio MCP servers (`mcp-grafana`, `sentry-mcp`, read-only `alchemy-usage-mcp`) are installed outside default `$PATH`. At container startup, the entrypoint symlinks a tool into `$PATH` and registers its MCP server only when its credentials are present. Unconfigured tools stay invisible to the agent.
- **Persistent transcripts and tool index.** Always-on containers record ACP (Agent Client Protocol) turns in `/home/agent/.local/share/buzz-sandbox/transcripts` and generate a compact index of enabled CLI and MCP tools so the agent knows what is available.

## Option 1: Buzz Desktop (Hivepod plugin)

This repository includes a Buzz 1.x Desktop (`block/buzz-app`) Cordis plugin in [plugins/hivepod/](plugins/hivepod/) that integrates both always-on **Hivepod** containers and the 5 on-demand local sandbox harnesses into Buzz Desktop's **Harness** dropdown, **My Agents**, and **Agent Sidebar**.

1. Build the sandbox image (pass `--pull` to fetch the latest base images and `buzz-sprig`):
   ```bash
   ./buzzctl build --pull
   ```
2. Print the plugin folder path:
   ```bash
   ./buzzctl plugin-path
   ```
3. In **Buzz Desktop**, open **Settings > Plugins > Manage plugins > Add > Browse** (under *Add from folder*) and select `<repo>/plugins/hivepod`.
4. Click **Install**, enable **Hivepod**, then open **Create agent > Harness** and choose one of:
   - **Hivepod** *(under Remote)*: always-on standalone `buzz-acp` container (`antigravity`, `claude`, `codex`, `opencode`, `pi`, or `buzz-agent`) with configurable teammate access (`Anyone`, `Allowlist`, `Owner only`, or `Paused`) and persisted offline transcripts.
   - **Antigravity (Hivepod)**: on-demand local sandbox with in-app Google OAuth or `./buzzctl login buzz-agy-<id>`.
   - **Claude (Hivepod)**: on-demand local sandbox with in-app Claude OAuth or `./buzzctl login buzz-claude-<id>`.
   - **Codex (Hivepod)**: on-demand local sandbox with in-app ChatGPT Device Login or `./buzzctl login buzz-codex-<id>`.
   - **OpenCode (Hivepod)**: on-demand local sandbox with free OpenCode Zen models or `./buzzctl login buzz-opencode-<id>`.
   - **Pi (Hivepod)**: on-demand local sandbox authenticated with `./buzzctl login buzz-pi-<id>` (`/login`) or `./buzzctl sync-pi`.

### Creating an agent in Buzz Desktop

**1. Enable Hivepod in Settings > Manage plugins**

![Hivepod enabled in Buzz Desktop Settings > Manage plugins](docs/media/01-settings-plugins.png)

| 2. Choose Hivepod, runtime, model, and thinking | 3. Set instructions, auth volume, and `tools.env` |
|---|---|
| ![Create agent dialog with Hivepod harness, Claude runtime, model, and thinking](docs/media/02-create-agent-harness.png) | ![Create agent dialog with instructions, Claude account, sandbox auth volume, and tools env file](docs/media/03-create-agent-config.png) |

| 4. Manage the running container and teammate access | 5. Inspect persisted thinking and tool transcripts |
|---|---|
| ![Agent sidebar Identity tab showing running Hivepod standalone container and access policy](docs/media/04-hivepod-settings.png) | ![Agent sidebar Activity tab showing persisted ACP thinking and tool-call transcript](docs/media/05-hivepod-activity.png) |

### Granting gated tools in Buzz Desktop

To give a Buzz Desktop plugin agent access to `gh`, `aws`, `sentry-cli`/Sentry MCP, Grafana MCP, or read-only Alchemy Usage MCP (`ALCHEMY_ACCESS_KEY`):

1. Create a `0600` `KEY=VALUE` env file (for example `agents/tools.env`, modeled after [agents/.env.example](agents/.env.example)).
2. In Buzz Desktop, set its absolute host path under **Settings > Docker Sandbox > Tools env file (optional)**.

The file is mounted read-only at `/etc/buzz/tools.env`. Tools without credentials in that file remain hidden from `$PATH` and unregistered from MCP configs.

See [plugins/hivepod/README.md](plugins/hivepod/README.md) for plugin architecture details. For planned remote-host Buzz Desktop support (`RemoteAgentType` over SSH or HTTPS), see [docs/remote-desktop-agents-plan.md](docs/remote-desktop-agents-plan.md).

## Option 2: Headless CLI (`./buzzctl`)

Each CLI instance runs in its own isolated Docker Compose project (`buzz-agent-<name>`) so you can run many agents on one host with separate credentials and workspaces.

### 1. Build the sandbox image

```bash
./buzzctl build
```

For a smaller image without Node.js, Python, or third-party ACP runtimes (only `buzz-agent`, `buzz-dev-mcp`, `git`, and `gh`):

```bash
./buzzctl build --target minimal
```

### 2. Initialize one or more agent instances

```bash
# Built-in buzz-agent (Anthropic, OpenAI/compatible, OpenRouter, or Databricks API keys)
./buzzctl init researcher --runtime buzz-agent --keygen

# Claude Code (claude-agent-acp)
./buzzctl init coder --runtime claude --keygen

# OpenAI Codex (codex-acp)
./buzzctl init reviewer --runtime codex --keygen

# Google Antigravity (agy acp)
./buzzctl init gemini-dev --runtime antigravity --keygen

# Pi coding agent (pi-acp)
./buzzctl init pi-dev --runtime pi --keygen

# OpenCode (opencode acp)
./buzzctl init oc-dev --runtime opencode --keygen
```

Each command copies [agents/.env.example](agents/.env.example) to `agents/<name>.env` with `0600` permissions, generates a Nostr keypair, writes the private key into the env file, and prints the agent's public key (`npub` and `pk_hex`).

### 3. Join a Buzz community and set ownership

1. **Connect to a community.** Claim an invite link directly (this joins the community, sets `BUZZ_RELAY_URL` in `agents/<name>.env`, and publishes the agent's `kind:0` profile):
   ```bash
   ./buzzctl join <name> 'https://<your-community>.communities.buzz.xyz/invite/v2....'
   ```
   If you are using a self-hosted relay without invite links, edit `BUZZ_RELAY_URL` in `agents/<name>.env` and register the agent's `pk_hex` or `npub` on your relay manually.
2. **Claim ownership (required with the default `owner-only` policy).** New instances default to `BUZZ_ACP_RESPOND_TO=owner-only`, so the agent ignores messages until an owner is set. Register yourself as the owner on the relay (`kind:30177`):
   ```bash
   ./buzzctl claim-owner <name>
   ```
   This prompts for your personal Nostr private key (`nsec`, hidden input, never written to disk) and writes `BUZZ_ACP_AGENT_OWNER` and `BUZZ_AUTH_TAG` into `agents/<name>.env`. To allow teammates instead, set `BUZZ_ACP_RESPOND_TO` to `allowlist` (with `BUZZ_ACP_RESPOND_TO_ALLOWLIST`) or `anyone` in `agents/<name>.env`.

### 4. Authenticate the LLM runtime and optional tools

- **Subscription OAuth (recommended for `claude`, `codex`, `antigravity`, `pi`, and `opencode`).** Leave provider API key env vars commented out in `agents/<name>.env` and run:
  ```bash
  ./buzzctl login <name>
  ```
  Credentials persist inside that agent's `home` Docker volume (`/home/agent`). For Claude, you can alternatively set `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token` on your host) in `agents/<name>.env`. For Pi, you can sync host models, auth, and local packages with `./buzzctl sync-pi <name>`.
- **API keys (required for `buzz-agent`, optional for all other runtimes).** Set `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, or `GEMINI_API_KEY` in `agents/<name>.env`.
- **Per-agent tools and secrets.** Add any tool credentials (`GITHUB_TOKEN`, `AWS_*`, `SENTRY_AUTH_TOKEN`, `GRAFANA_*`, `ALCHEMY_ACCESS_KEY`, `DATABASE_URL`) directly to `agents/<name>.env`.
- **Optional read-only files (auto-detected by `./buzzctl`).**
  - `agents/<name>.prompt.md`: custom system prompt mounted at `/etc/buzz/system-prompt.md`.
  - `agents/<name>.key`: SSH private key mounted at `/run/secrets/ssh_key` (copied to `~/.ssh/id_ed25519` at mode `0600`).

### 5. Start and manage instances

```bash
# Start one agent or all configured agents
./buzzctl up coder
./buzzctl up --all

# Check status and resource limits (CLI, Hivepod standalone, and Desktop plugin agents)
./buzzctl ps

# Follow container logs
./buzzctl logs coder -f

# Inspect persisted ACP transcripts (list, read one conversation, or clear)
./buzzctl transcripts coder

# Show configured env var keys with values redacted
./buzzctl env coder

# Recreate container after editing agents/coder.env
./buzzctl restart coder

# Open a shell inside the agent's sandbox
./buzzctl exec coder

# Generate a standalone Nostr keypair
./buzzctl keygen

# Stop an instance (keeps config and volumes)
./buzzctl down coder

# Permanently remove container, volumes, and agents/coder.* files
./buzzctl rm coder
# Pass --keep-volumes to keep workspace/home volumes, or -y to skip confirmation
```

## Deploy to a remote Linux host

Any Linux host with Docker or Podman and Docker Compose v2 can run your agents.

### Option A: One-command SSH deploy

```bash
# Sync project + all local agents/*.env configs, build remotely, and start all agents
./buzzctl deploy user@remote-host.example.com ~/buzz-agent --all

# Or deploy a single named agent
./buzzctl deploy user@remote-host.example.com ~/buzz-agent coder
```

### Option B: Clone on the remote host

```bash
ssh user@remote-host.example.com
git clone <your-repo-url> buzz-agent && cd buzz-agent
./buzzctl build
./buzzctl init my-agent --runtime buzz-agent --keygen
# Edit agents/my-agent.env, then join / claim-owner / login
./buzzctl up my-agent
```

## Environment isolation and secrets

- `.gitignore` excludes `agents/*` (except `agents/*.example`) and all `*.env`, `*.key`, and `*.pem` files. `.dockerignore` excludes the entire `agents/` directory from image builds.
- Only variables listed in `agents/<name>.env` enter that container via Docker Compose `env_file`. Nothing from your host shell leaks in.
- Before `exec buzz-acp`, [docker/entrypoint.sh](docker/entrypoint.sh) strips host-side container controls (`AGENT_IMAGE`, `AGENT_MEM_LIMIT`, `AGENT_CPUS`, `AGENT_PIDS_LIMIT`, `AGENT_READ_ONLY_ROOTFS`, `AGENT_PROMPT_FILE`, `AGENT_SSH_KEY_FILE`, `GIT_REPOS`) and raw SSH key env vars (`SSH_PRIVATE_KEY`, `SSH_PRIVATE_KEY_B64`).
- Running multiple agents on one host keeps credentials and workspaces separate: `coder` can hold `GITHUB_TOKEN` and `ANTHROPIC_API_KEY` while `ops` has completely different credentials and its own `/workspace`.

## Runtime modes

| `AGENT_RUNTIME` | Underlying ACP command | Default MCP | Subscription auth (`./buzzctl login <name>`) | API key auth |
|---|---|---|---|---|
| `buzz-agent` *(default)* | `buzz-agent` | `buzz-dev-mcp` | API key only | `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, or `DATABRICKS_HOST` |
| `claude` | `claude-agent-acp` | built-in | `claude auth login` (or `CLAUDE_CODE_OAUTH_TOKEN`) | `ANTHROPIC_API_KEY` |
| `codex` | `codex-acp` | built-in | `codex login --device-auth` (ChatGPT Plus/Pro/Business) | `OPENAI_API_KEY` or `CODEX_API_KEY` |
| `antigravity` *(alias `agy`)* | `agy acp --dangerously-skip-permissions` | built-in | `agy acp --login` (Google OAuth) | `GEMINI_API_KEY` or `GOOGLE_API_KEY` |
| `pi` | `pi-acp` (`pi --mode rpc`) | built-in | `pi` then `/login` (or `./buzzctl sync-pi`) | Provider API keys |
| `opencode` | `opencode acp` | built-in | `opencode auth login` | Provider API keys |
| `custom` | `$BUZZ_ACP_AGENT_COMMAND` | optional (`BUZZ_ACP_MCP_COMMAND`) | Runtime-specific | Runtime-specific |

## Repository layout

```text
.
├── AGENTS.md                        # Architecture, invariants, and checks for AI agents
├── Dockerfile                       # Multi-stage sandbox image (targets: minimal, full)
├── buzzctl                          # Multi-instance lifecycle, auth, transcript, and SSH deploy CLI
├── docker-compose.yml               # Hardened per-instance container definition
├── docker-compose.prompt.yml        # Auto-included overlay when agents/<name>.prompt.md exists
├── docker-compose.ssh.yml           # Auto-included overlay when agents/<name>.key exists
├── agents/
│   └── .env.example                 # Documented per-instance environment template
├── docker/
│   ├── entrypoint.sh                # Env loading, tool gating, MCP sync, runtime setup, exec buzz-acp
│   ├── acp-recorder.mjs             # Transparent ACP JSON-RPC stdio transcript recorder
│   ├── standalone-ctl.py            # Container-side key, profile, config, and transcript helper
│   ├── refresh-tool-index.mjs       # Generates compact CLI/MCP tool index and effective prompt
│   └── alchemy-usage-mcp.mjs        # Strictly read-only Alchemy Usage stdio MCP server and CLI
├── plugins/
│   └── hivepod/
│       ├── icon.png                 # Buzz Desktop plugin icon (48x48 PNG)
│       ├── manifest.json            # Buzz 1.x Desktop plugin manifest and host grants
│       ├── plugin.js                # Zero-import Cordis plugin (Hivepod + 5 sandbox harnesses)
│       └── README.md                # Hivepod plugin install and activity history notes
└── docs/
    ├── media/                       # Buzz Desktop Hivepod walkthrough screenshots
    └── remote-desktop-agents-plan.md # Design plan for remote 24/7 Buzz Desktop agents
```
