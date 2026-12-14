<p>
  <img src="logo-light.png" alt="hivepod" width="280" />
</p>

# Hivepod

Hivepod runs one or many [Buzz (`buzz.xyz`)](https://buzz.xyz) AI agents inside hardened Docker sandboxes on your machine or on a shared Linux server.

Each agent gets its own container, isolated `/workspace` and `/home/agent` Docker volumes, an explicit environment variable allowlist, and credential-gated CLI and MCP tools.

> Working on this repository with an AI coding or ops agent? Read [AGENTS.md](AGENTS.md) for the file map, container naming namespaces, entrypoint invariants, and verification commands.

## Choose a deployment mode

| Mode | Best for | Stays online when Buzz Desktop closes | How you manage it |
|---|---|---|---|
| **Buzz Desktop + Hivepod Daemon** | Teams sharing one Linux server with Nostr RBAC and no SSH access for users | Yes (always-on `buzz-acp` container on the daemon host) | Buzz Desktop **Settings > Plugins > Hivepod**, **My Agents**, and **Agent Sidebar** |
| **Buzz Desktop: Hivepod (Local or SSH Docker)** | Always-on team agents hosted on your workstation or a Linux host over SSH | Yes (always-on `buzz-acp` container) | Buzz Desktop **Settings > Plugins > Hivepod**, **My Agents**, and **Agent Sidebar** |
| **Buzz Desktop: `<Runtime> (Hivepod)`** | Personal local agents (`Antigravity`, `Claude`, `Codex`, `OpenCode`, `Pi`) | No (started on demand by Buzz Desktop) | Buzz Desktop **My Agents** and **Agent Sidebar** |

## Prerequisites

- **Connecting to a remote Hivepod Daemon from Buzz Desktop:** Only Buzz Desktop and the Hivepod plugin are required. No local Docker or SSH access is needed on the client machine.
- **Running a Hivepod Daemon or local containers:** Docker or Podman with Docker Compose v2 (`docker compose` or `podman compose`).

## What runs inside the sandbox

- **Hardened container defaults.** Containers run as non-root UID 1000 (`agent`) with a read-only root filesystem, `cap_drop: ALL`, `no-new-privileges`, `tini` init, PID, memory, and CPU limits, and JSON log rotation.
- **Six agent runtimes (`full` target, default).** Built-in `buzz-agent` (from Block's static [`ghcr.io/block/buzz-sprig`](https://github.com/block/buzz) binary), Claude Code (`claude-agent-acp`), OpenAI Codex (`codex-acp`), Google Antigravity (`agy acp`), Pi (`pi-acp`), and OpenCode (`opencode acp`). Use `--target minimal` if you only need `buzz-agent`, `buzz-dev-mcp`, `git`, and `gh`.
- **Developer toolchain (`full` target).** Node.js 26 LTS, `pnpm`, Python 3 with `uv` and `uvx`, Git with `git-lfs` and Nostr git helpers, `rg`, `fd`, `tree`, `jq`, `yq`, `sqlite3`, `psql`, and `redis-cli`.
- **Credential-gated tools and auto-MCP.** External CLIs (`gh`, `aws` v2, `sentry-cli` v3, `buzz`) and stdio MCP servers (`mcp-grafana`, `sentry-mcp`, read-only `alchemy-usage-mcp`) are installed outside default `$PATH`. At container startup, `docker/entrypoint.sh` symlinks a tool into `/tmp/agent-bin` and registers its MCP server only when its credentials are present. Unconfigured tools remain hidden.
- **Persistent transcripts, tool index, and native harness skills.** Always-on containers record ACP (Agent Client Protocol) turns in `/home/agent/.local/share/buzz-sandbox/transcripts`. Both always-on and on-demand containers build a compact runtime-aware tool index, sync credential-gated `SKILL.md` runbooks and global rules (`GEMINI.md`, `CLAUDE.md`, `AGENTS.md`) into the active harness's config directory, and trim `mcp-grafana` tool bloat by default (configurable via `BUZZ_GRAFANA_MCP_WRITE`, `BUZZ_GRAFANA_MCP_FULL`, or `BUZZ_GRAFANA_MCP_ARGS`).
- **Pre-built GHCR images.** Pushes to `master` publish `ghcr.io/roks0n/hivepod:latest` (sandbox) and `ghcr.io/roks0n/hivepod-daemon:latest` (daemon) via [.github/workflows/publish-image.yml](.github/workflows/publish-image.yml). You can pull these images directly or build locally with `docker build -t buzz-agent-sandbox:latest .`.

## Option 1: Buzz Desktop (Hivepod plugin)

The Buzz 1.x Desktop (`block/buzz-app`) Cordis plugin in [plugins/hivepod/](plugins/hivepod/) adds the always-on **Hivepod** harness, five on-demand local sandbox harnesses, and a **Settings > Plugins > Hivepod** management page with five tabs (**Hosts**, **Users**, **Tools**, **Accounts**, and **Agents**).

### Install the plugin

1. If you plan to run agents on local Docker, either pull the published image or build it locally:
   ```bash
   docker pull ghcr.io/roks0n/hivepod:latest
   # Or build locally from this repository:
   docker build --pull -t buzz-agent-sandbox:latest .
   ```
   Skip this step if you are only connecting to a remote Hivepod Daemon.
2. In Buzz Desktop, open **Settings > Plugins > Manage plugins > Add > Browse** (under *Add from folder*) and select `<repo>/plugins/hivepod`.
3. Click **Install** and enable **Hivepod**.

![Hivepod enabled in Buzz Desktop Settings > Manage plugins](docs/media/01-settings-plugins.png)

### Connect a host and configure tools

Open **Settings > Plugins > Hivepod** to manage your hosts, users, tool credentials, and shared runtime accounts:

- **Hosts:** Local Docker is built in. To connect to a remote **Hivepod Daemon**, paste a one-time `hivepod://<host>?code=...` pairing link and click **Connect Daemon**. You can also expand **Advanced: Add Remote Docker Host over SSH (no daemon)** to target a remote Docker socket over SSH.
- **Users** *(shown when connected to a Hivepod Daemon as an Admin)*: Add Nostr public keys (`npub1...` or 64-char hex) as **Admin** or **User**, generate one-time pairing links, change roles, or revoke access and active sessions.
- **Tools:** Configure credentials once per host for **GitHub**, **Sentry**, **Grafana**, **AWS**, **Alchemy Usage**, **Model API Keys**, or **Custom Variables** (or paste a `.env` snippet). On a Hivepod Daemon, credentials live on the server at mode `0600` and are never exposed to non-admin Users. On Local or SSH Docker, credentials are written into each agent's isolated `/home/agent/.config/buzz-sandbox/tools.env` volume file at mode `0600`.
- **Accounts:** Sign in once to a shared auth volume (`buzz-<runtime>-shared_home`) on any host so new agents on that host inherit your subscription credentials automatically. For Pi, you can also upload or paste `~/.pi/agent/models.json`, `auth.json`, and `settings.json` directly into the Pi volume from the Accounts card.
- **Agents:** View all Hivepod containers across every configured host and start, stop, restart, or open them in **Agents**.

### Create an agent in Buzz Desktop

1. Open **Agents > New agent > Harness** and choose one of:
   - **Hivepod** *(under Remote)*: always-on standalone `buzz-acp` container (`antigravity`, `claude`, `codex`, `opencode`, `pi`, or `buzz-agent`) on Local Docker, a paired Hivepod Daemon, or an SSH Docker host.
   - **Antigravity (Hivepod)**, **Claude (Hivepod)**, **Codex (Hivepod)**, **OpenCode (Hivepod)**, or **Pi (Hivepod)**: on-demand local desktop sandboxes.
2. For **Hivepod**, pick the **Host**, **Runtime**, **Model**, **Thinking** level, and **Who can talk to this agent** (`Anyone`, `Allowlist`, `Owner only`, or `Paused`).
3. Enter **Instructions**, check the tools you want to expose under **Tools & Credentials**, and complete the runtime **Account** sign-in if the host does not already have a shared auth volume.
4. Click **Create agent**. To override the sandbox image, auth seed volume, or legacy host `tools.env` path, expand **Advanced (image, auth seed volume, legacy env file)** before creating.

After creation, open the agent in **Agents** to manage its container, access policy, enabled tools, and recorded transcripts:

| Manage the running container and teammate access | Inspect persisted thinking and tool transcripts |
|---|---|
| ![Agent sidebar Settings tab showing running Hivepod standalone container and access policy](docs/media/04-hivepod-settings.png) | ![Agent sidebar Activity tab showing persisted ACP thinking and tool-call transcript](docs/media/05-hivepod-activity.png) |

See [plugins/hivepod/README.md](plugins/hivepod/README.md) for plugin architecture and transcript details.

## Option 2: Self-hosted Hivepod Daemon (team server)

Run `hivepod-daemon` on a Linux server behind Caddy, Nginx, Traefik, or Cloudflare Tunnel so Buzz Desktop users can deploy and manage always-on agents without SSH keys or local Docker.

The daemon is a zero-dependency Node.js HTTP and WebSocket control plane (`daemon/`) that enforces Nostr-based RBAC, NIP-OA auth-tag verification, image allowlists, read-only root filesystems, `cap_drop: ALL`, and memory and CPU caps on every container it creates.

### Start the daemon

1. Set at least one Admin Nostr public key and your public hostname, then start the service with [docker-compose.daemon.yml](docker-compose.daemon.yml):
   ```bash
   export HIVEPOD_ADMINS="npub1youradminkey..."
   export HIVEPOD_PUBLIC_HOST="hivepod.example.com"
   docker compose -f docker-compose.daemon.yml up -d
   ```
2. Terminate TLS in front of `127.0.0.1:8443` and forward WebSocket upgrades on `/ws` (plus `/health` for health checks).
3. Read the first-time Admin pairing link from the container logs:
   ```bash
   docker compose -f docker-compose.daemon.yml logs hivepod-daemon
   ```
4. Paste the `hivepod://hivepod.example.com?code=HIVE-...` link into Buzz Desktop under **Settings > Plugins > Hivepod > Hosts > Connect to Hivepod Daemon**.

### Roles and CLI management

- **Admins** manage authorized Nostr users and invites, pull sandbox images, configure shared server-side tool secrets and shared auth volumes, and manage all agents on the daemon.
- **Users** create and manage only agents owned by their own Nostr public key. They can toggle Admin-configured shared tools on their agents without viewing raw tokens.

You can manage users from Buzz Desktop (**Settings > Plugins > Hivepod > Users**) or directly on the server with `hivepod-ctl`:

```bash
# Generate a one-time pairing link for a teammate
docker exec hivepod-daemon hivepod-ctl pair npub1... --role user --label Alice --ttl 24h

# Add or update a user without generating an invite
docker exec hivepod-daemon hivepod-ctl add-user npub1... --role admin --label Bob

# List configured users
docker exec hivepod-daemon hivepod-ctl users

# Remove a user and revoke their active sessions
docker exec hivepod-daemon hivepod-ctl remove-user npub1...
```

Supported daemon environment variables in [docker-compose.daemon.yml](docker-compose.daemon.yml) and [daemon/server.mjs](daemon/server.mjs):

| Variable | Default | Purpose |
|---|---|---|
| `HIVEPOD_ADMINS` | *(required)* | Comma-separated Nostr `npub1...` or 64-char hex pubkeys granted Admin role |
| `HIVEPOD_USERS` | *(empty)* | Optional comma-separated pubkeys granted User role at startup |
| `HIVEPOD_PUBLIC_HOST` | `hivepod.example.com` | Public hostname embedded in `hivepod://` pairing links |
| `HIVEPOD_NAME` | `Hivepod Daemon` | Display name shown in Buzz Desktop |
| `HIVEPOD_SANDBOX_IMAGE` | `ghcr.io/roks0n/hivepod:latest` | Default sandbox image for new agents |
| `HIVEPOD_ALLOWED_IMAGES` | *(empty, allows default image)* | Optional comma-separated list of additional allowed image prefixes |
| `HIVEPOD_MAX_MEMORY` | `4g` | Maximum memory limit enforced per agent container |
| `HIVEPOD_MAX_CPUS` | `2` | Maximum CPU limit enforced per agent container |
| `HIVEPOD_PORT` / `HIVEPOD_BIND` | `8443` / `0.0.0.0` | Internal listen port and bind address |
| `HIVEPOD_LISTEN` | `127.0.0.1:8443` | Host bind address and port mapped by `docker-compose.daemon.yml` |
| `HIVEPOD_DATA_DIR` | `/data` | Persistent state directory for users, hashed invites, sessions, and `0600` tool secrets |

## Environment isolation and secrets

- `.gitignore` excludes `agents/*` and all `*.env`, `*.key`, and `*.pem` files. `.dockerignore` excludes the entire `agents/` directory from image builds.
- For Hivepod Daemon instances, tool secrets are stored on the daemon host at mode `0600` (`HIVEPOD_DATA_DIR`), written only into the target agent's isolated volume when enabled, and never returned to non-admin Users.
- Before `exec buzz-acp`, [docker/entrypoint.sh](docker/entrypoint.sh) strips host-side container controls (`AGENT_IMAGE`, `AGENT_MEM_LIMIT`, `AGENT_CPUS`, `AGENT_PIDS_LIMIT`, `AGENT_READ_ONLY_ROOTFS`, `AGENT_PROMPT_FILE`, `AGENT_SSH_KEY_FILE`, `GIT_REPOS`) and raw SSH key variables (`SSH_PRIVATE_KEY`, `SSH_PRIVATE_KEY_B64`).

## Runtime modes

| `AGENT_RUNTIME` | Underlying ACP command | Default MCP | Subscription / OAuth auth | API key auth |
|---|---|---|---|---|
| `buzz-agent` *(default)* | `buzz-agent` | `buzz-dev-mcp` | API key only | `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, or `DATABRICKS_HOST` |
| `claude` | `claude-agent-acp` | built-in | In-app OAuth (`claude auth login`) or `CLAUDE_CODE_OAUTH_TOKEN` | `ANTHROPIC_API_KEY` |
| `codex` | `codex-acp` | built-in | In-app Device Login (`codex login --device-auth`) | `OPENAI_API_KEY` or `CODEX_API_KEY` |
| `antigravity` *(alias `agy`)* | `agy acp --dangerously-skip-permissions` | built-in | In-app Google OAuth (`agy acp --login`) | `GEMINI_API_KEY` or `GOOGLE_API_KEY` |
| `pi` | `pi-acp` (`pi --mode rpc`) | built-in | In-app Pi config sync (`models.json`/`auth.json`) or `docker run ... pi` (`/login`) | Provider API keys |
| `opencode` | `opencode acp` | built-in | Free OpenCode Zen models or `docker run ... opencode auth login` | Provider API keys |
| `custom` | `$BUZZ_ACP_AGENT_COMMAND` | optional (`BUZZ_ACP_MCP_COMMAND`) | Runtime-specific | Runtime-specific |

## Repository layout

```text
.
├── .github/
│   └── workflows/
│       └── publish-image.yml        # Builds and publishes sandbox and daemon images to GHCR
├── AGENTS.md                        # Architecture, invariants, and checks for AI agents
├── Dockerfile                       # Multi-stage sandbox image (targets: minimal, full)
├── Dockerfile.daemon                # Minimal Node 24 Alpine image for hivepod-daemon
├── docker-compose.daemon.yml        # Self-hosted Hivepod Daemon Compose stack
├── daemon/
│   ├── server.mjs                   # HTTP and WebSocket JSON-RPC control plane
│   ├── ws-server.mjs                # Zero-dependency RFC 6455 WebSocket server
│   ├── docker-ops.mjs               # Hardened Docker lifecycle, auth login, and NIP-OA verification
│   ├── store.mjs                    # Nostr RBAC users, hashed invites, sessions, and tool secrets
│   ├── nostr.mjs                    # Pure Node.js BIP-340 Schnorr, Bech32 npub, and NIP-OA verifier
│   └── cli.mjs                      # hivepod-ctl CLI (pair, add-user, remove-user, users)
├── docker/
│   ├── entrypoint.sh                # Env loading, tool gating, MCP sync, runtime setup, exec buzz-acp
│   ├── acp-recorder.mjs             # Transparent ACP JSON-RPC stdio transcript recorder
│   ├── standalone-ctl.py            # Container-side key, profile, config, tool, and transcript helper
│   ├── refresh-tool-index.mjs       # Generates compact CLI and MCP tool index and effective prompt
│   └── alchemy-usage-mcp.mjs        # Strictly read-only Alchemy Usage stdio MCP server and CLI
├── plugins/
│   └── hivepod/
│       ├── icon.png                 # Buzz Desktop plugin icon (48x48 PNG)
│       ├── manifest.json            # Buzz 1.x Desktop plugin manifest and host grants
│       ├── plugin.js                # Zero-import Cordis plugin (Hivepod, daemon client, 5 local harnesses)
│       └── README.md                # Hivepod plugin install, multi-host, and activity history notes
└── docs/
    ├── media/                       # Buzz Desktop Hivepod screenshots
    └── remote-desktop-agents-plan.md # Original design plan for remote 24/7 Buzz Desktop agents
```
