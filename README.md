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
| **Headless CLI (`./buzzctl`)** | Always-on agents managed from the terminal on a workstation, homelab, or VPS | Yes (Docker Compose service per agent) | Terminal (`./buzzctl` and `agents/<name>.env`) |

## Prerequisites

- **Connecting to a remote Hivepod Daemon from Buzz Desktop:** Only Buzz Desktop and the Hivepod plugin are required. No local Docker or SSH access is needed on the client machine.
- **Running a Hivepod Daemon or local containers:** Docker or Podman with Docker Compose v2 (`docker compose` or `podman compose`).
- **Using `./buzzctl` commands:** `python3` for `join`, `claim-owner`, `sync-pi`, and `transcripts`; `jq` for `transcripts`; `ssh` and `rsync` for `deploy`.

## What runs inside the sandbox

- **Hardened container defaults.** Containers run as non-root UID 1000 (`agent`) with a read-only root filesystem, `cap_drop: ALL`, `no-new-privileges`, `tini` init, PID, memory, and CPU limits, and JSON log rotation.
- **Six agent runtimes (`full` target, default).** Built-in `buzz-agent` (from Block's static [`ghcr.io/block/buzz-sprig`](https://github.com/block/buzz) binary), Claude Code (`claude-agent-acp`), OpenAI Codex (`codex-acp`), Google Antigravity (`agy acp`), Pi (`pi-acp`), and OpenCode (`opencode acp`). Use `--target minimal` if you only need `buzz-agent`, `buzz-dev-mcp`, `git`, and `gh`.
- **Developer toolchain (`full` target).** Node.js 26 LTS, `pnpm`, Python 3 with `uv` and `uvx`, Git with `git-lfs` and Nostr git helpers, `rg`, `fd`, `tree`, `jq`, `yq`, `sqlite3`, `psql`, and `redis-cli`.
- **Credential-gated tools and auto-MCP.** External CLIs (`gh`, `aws` v2, `sentry-cli` v3, `buzz`) and stdio MCP servers (`mcp-grafana`, `sentry-mcp`, read-only `alchemy-usage-mcp`) are installed outside default `$PATH`. At container startup, `docker/entrypoint.sh` symlinks a tool into `/tmp/agent-bin` and registers its MCP server only when its credentials are present. Unconfigured tools remain hidden.
- **Persistent transcripts and tool index.** Always-on containers record ACP (Agent Client Protocol) turns in `/home/agent/.local/share/buzz-sandbox/transcripts` and build a compact index of enabled CLI and MCP tools so the agent knows what is available.
- **Pre-built GHCR images.** Pushes to `master` publish `ghcr.io/roks0n/hivepod:latest` (sandbox) and `ghcr.io/roks0n/hivepod-daemon:latest` (daemon) via [.github/workflows/publish-image.yml](.github/workflows/publish-image.yml). You can pull these images directly or build locally with `./buzzctl build`.

## Option 1: Buzz Desktop (Hivepod plugin)

The Buzz 1.x Desktop (`block/buzz-app`) Cordis plugin in [plugins/hivepod/](plugins/hivepod/) adds the always-on **Hivepod** harness, five on-demand local sandbox harnesses, and a **Settings > Plugins > Hivepod** management page with five tabs (**Hosts**, **Users**, **Tools**, **Accounts**, and **Agents**).

### Install the plugin

1. If you plan to run agents on local Docker, either build the local image or pull the published image:
   ```bash
   ./buzzctl build --pull
   # Or pull the pre-built image and tag it locally:
   docker pull ghcr.io/roks0n/hivepod:latest
   ```
   Skip this step if you are only connecting to a remote Hivepod Daemon.
2. Print the plugin folder path:
   ```bash
   ./buzzctl plugin-path
   ```
3. In Buzz Desktop, open **Settings > Plugins > Manage plugins > Add > Browse** (under *Add from folder*) and select `<repo>/plugins/hivepod`.
4. Click **Install** and enable **Hivepod**.

![Hivepod enabled in Buzz Desktop Settings > Manage plugins](docs/media/01-settings-plugins.png)

### Connect a host and configure tools

Open **Settings > Plugins > Hivepod** to manage your hosts, users, tool credentials, and shared runtime accounts:

- **Hosts:** Local Docker is built in. To connect to a remote **Hivepod Daemon**, paste a one-time `hivepod://<host>?code=...` pairing link and click **Connect Daemon**. You can also expand **Advanced: Add Remote Docker Host over SSH (no daemon)** to target a remote Docker socket over SSH.
- **Users** *(shown when connected to a Hivepod Daemon as an Admin)*: Add Nostr public keys (`npub1...` or 64-char hex) as **Admin** or **User**, generate one-time pairing links, change roles, or revoke access and active sessions.
- **Tools:** Configure credentials once per host for **GitHub**, **Sentry**, **Grafana**, **AWS**, **Alchemy Usage**, **Model API Keys**, or **Custom Variables** (or paste a `.env` snippet). On a Hivepod Daemon, credentials live on the server at mode `0600` and are never exposed to non-admin Users. On Local or SSH Docker, credentials are written into each agent's isolated `/home/agent/.config/buzz-sandbox/tools.env` volume file at mode `0600`.
- **Accounts:** Sign in once to a shared auth volume (`buzz-<runtime>-shared_home`) on any host so new agents on that host inherit your subscription credentials automatically.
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

## Option 3: Headless CLI (`./buzzctl`)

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
# Built-in buzz-agent (Anthropic, OpenAI or compatible, OpenRouter, or Databricks API keys)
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

1. **Connect to a community.** Claim an invite link directly to join the community, write `BUZZ_RELAY_URL` into `agents/<name>.env`, and publish the agent's `kind:0` profile:
   ```bash
   ./buzzctl join <name> 'https://<your-community>.communities.buzz.xyz/invite/v2....'
   ```
   For a self-hosted relay without invite links, edit `BUZZ_RELAY_URL` in `agents/<name>.env` and register the agent's `pk_hex` or `npub` on the relay manually.
2. **Claim ownership (required with the default `owner-only` policy).** New instances default to `BUZZ_ACP_RESPOND_TO=owner-only` and ignore messages until an owner is set. Register yourself as the owner on the relay (`kind:30177`):
   ```bash
   ./buzzctl claim-owner <name>
   ```
   This prompts for your personal Nostr private key (`nsec`, hidden input, never written to disk) and writes `BUZZ_ACP_AGENT_OWNER` and `BUZZ_AUTH_TAG` into `agents/<name>.env`. To allow teammates, set `BUZZ_ACP_RESPOND_TO` to `allowlist` (with `BUZZ_ACP_RESPOND_TO_ALLOWLIST`) or `anyone` in `agents/<name>.env`.

### 4. Authenticate the LLM runtime and optional tools

- **Subscription OAuth (recommended for `claude`, `codex`, `antigravity`, `pi`, and `opencode`).** Leave provider API key variables commented out in `agents/<name>.env` and run:
  ```bash
  ./buzzctl login <name>
  ```
  Credentials persist inside that agent's `home` Docker volume (`/home/agent`). For Claude, you can set `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token` on your host) in `agents/<name>.env` instead. For Pi, sync host models, auth, and local packages with `./buzzctl sync-pi <name>`.
- **API keys (required for `buzz-agent`, optional for all other runtimes).** Set `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, or `GEMINI_API_KEY` in `agents/<name>.env`.
- **Per-agent tools and secrets.** Add tool credentials (`GH_TOKEN`, `AWS_*`, `SENTRY_AUTH_TOKEN`, `GRAFANA_*`, `ALCHEMY_ACCESS_KEY`, `DATABASE_URL`) directly to `agents/<name>.env`.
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
# Pass --keep-volumes to keep workspace and home volumes, or -y to skip confirmation
```

### Deploy CLI instances to a remote Linux host over SSH

If you prefer `./buzzctl` over the Hivepod Daemon, sync the repository and your local `agents/*.env` configs over SSH, build remotely, and start the containers in one command:

```bash
# Sync project and all local agents/*.env configs, build remotely, and start all agents
./buzzctl deploy user@remote-host.example.com ~/buzz-agent --all

# Or deploy a single named agent
./buzzctl deploy user@remote-host.example.com ~/buzz-agent coder
```

## Environment isolation and secrets

- `.gitignore` excludes `agents/*` (except `agents/.env.example`) and all `*.env`, `*.key`, and `*.pem` files. `.dockerignore` excludes the entire `agents/` directory from image builds.
- For CLI instances, only variables listed in `agents/<name>.env` enter that container via Docker Compose `env_file`. Host shell variables never leak in.
- For Hivepod Daemon instances, tool secrets are stored on the daemon host at mode `0600` (`HIVEPOD_DATA_DIR`), written only into the target agent's isolated volume when enabled, and never returned to non-admin Users.
- Before `exec buzz-acp`, [docker/entrypoint.sh](docker/entrypoint.sh) strips host-side container controls (`AGENT_IMAGE`, `AGENT_MEM_LIMIT`, `AGENT_CPUS`, `AGENT_PIDS_LIMIT`, `AGENT_READ_ONLY_ROOTFS`, `AGENT_PROMPT_FILE`, `AGENT_SSH_KEY_FILE`, `GIT_REPOS`) and raw SSH key variables (`SSH_PRIVATE_KEY`, `SSH_PRIVATE_KEY_B64`).

## Runtime modes

| `AGENT_RUNTIME` | Underlying ACP command | Default MCP | Subscription auth (`./buzzctl login <name>`) | API key auth |
|---|---|---|---|---|
| `buzz-agent` *(default)* | `buzz-agent` | `buzz-dev-mcp` | API key only | `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, or `DATABRICKS_HOST` |
| `claude` | `claude-agent-acp` | built-in | `claude auth login` (or `CLAUDE_CODE_OAUTH_TOKEN`) | `ANTHROPIC_API_KEY` |
| `codex` | `codex-acp` | built-in | `codex login --device-auth` (ChatGPT Plus, Pro, or Business) | `OPENAI_API_KEY` or `CODEX_API_KEY` |
| `antigravity` *(alias `agy`)* | `agy acp --dangerously-skip-permissions` | built-in | `agy acp --login` (Google OAuth) | `GEMINI_API_KEY` or `GOOGLE_API_KEY` |
| `pi` | `pi-acp` (`pi --mode rpc`) | built-in | `pi` then `/login` (or `./buzzctl sync-pi`) | Provider API keys |
| `opencode` | `opencode acp` | built-in | `opencode auth login` | Provider API keys |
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
├── buzzctl                          # Multi-instance lifecycle, auth, transcript, and SSH deploy CLI
├── docker-compose.yml               # Hardened per-instance container definition
├── docker-compose.daemon.yml        # Self-hosted Hivepod Daemon Compose stack
├── docker-compose.prompt.yml        # Auto-included overlay when agents/<name>.prompt.md exists
├── docker-compose.ssh.yml           # Auto-included overlay when agents/<name>.key exists
├── agents/
│   └── .env.example                 # Documented per-instance environment template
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
