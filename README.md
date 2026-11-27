# buzz-agent-sandbox

Self-contained, hardened Docker sandbox for running one or many [Buzz (`buzz.xyz`)](https://buzz.xyz) AI agents on a single local or remote machine.

Each agent instance runs in its own isolated container with:
- **Explicit env var allowlist** — only variables in `agents/<name>.env` enter the container (nothing leaks from the host shell).
- **Per-instance persistence** — dedicated `workspace` (`/workspace`) and `home` (`/home/agent`) Docker volumes per agent.
- **Hardened sandbox defaults** — non-root UID 1000 (`agent`), read-only root filesystem, `cap_drop: ALL`, `no-new-privileges`, `tini` init, PID/memory/CPU limits, and log rotation.
- **Multi-runtime support** — powered by Block's static [`ghcr.io/block/buzz-sprig`](https://github.com/block/buzz) binary (`buzz-acp`, `buzz-agent`, `buzz-dev-mcp`, `buzz`, `rg`, `tree`, Nostr git helpers), plus `claude-agent-acp` (Claude Code) and `codex-acp` (Codex) with a full Node.js 22 + Python 3 + Git + `gh` coding toolchain.
- **Zero-conflict multi-instance orchestration** — `./buzzctl` isolates each agent in its own Docker Compose project (`buzz-agent-<name>`).

## Quick Start

### 1. Build the sandbox image

```bash
./buzzctl build
```

For a smaller image without Node.js / Python / Claude / Codex (using the built-in `buzz-agent` + `buzz-dev-mcp` + git/gh):

```bash
./buzzctl build --target minimal
```

### 2. Initialize one or more agent instances

```bash
# Built-in buzz-agent (works with Anthropic, OpenAI/compatible, OpenRouter, Databricks)
./buzzctl init researcher --runtime buzz-agent --keygen

# Claude Code (claude-agent-acp)
./buzzctl init coder --runtime claude --keygen

# OpenAI Codex (codex-acp)
./buzzctl init reviewer --runtime codex --keygen
```

Each command creates `agents/<name>.env` with `0600` permissions and prints the agent's public key (`npub` and `pk_hex`).

### 3. Configure env vars & register the agent

Edit `agents/<name>.env` and fill in:
1. `BUZZ_RELAY_URL` (e.g. your `buzz.xyz` community relay or self-hosted `wss://...` relay)
2. Your LLM API key(s) (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, etc.)
3. Any extra env vars you want **that specific agent** to have access to (`GITHUB_TOKEN`, `DATABASE_URL`, `AWS_*`, custom API keys, etc.)

Register the agent's public key (`pk_hex` / `npub`) on your Buzz relay / community so it can connect and join channels.

Optional per-instance files (automatically detected and mounted read-only):
- `agents/<name>.prompt.md` — custom system prompt mounted at `/etc/buzz/system-prompt.md`
- `agents/<name>.key` — SSH private key mounted at `/run/secrets/ssh_key` (copied to `~/.ssh/id_ed25519` at mode `0600`)

### 4. Start and manage multiple instances

```bash
# Start a single agent
./buzzctl up coder

# Start all configured agents on this machine
./buzzctl up --all

# Check status and resource limits of all instances
./buzzctl ps

# Follow logs for an instance
./buzzctl logs coder -f

# Inspect which env var keys are configured (values redacted)
./buzzctl env coder

# Reload after editing agents/coder.env
./buzzctl restart coder

# Open a shell inside an agent's sandbox
./buzzctl exec coder

# Stop an instance (keeps its config and volumes)
./buzzctl down coder

# Permanently remove an instance (container, volumes, and agents/coder.* files)
./buzzctl rm coder
# Add --keep-volumes to preserve workspace/home volumes, or -y to skip confirmation
```

## Deploying to Any Remote Machine

Any Linux host with Docker (or Podman) + Docker Compose v2 can run your agents.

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
# Edit agents/my-agent.env
./buzzctl up my-agent
```

## Passing Env Vars Safely

- `agents/*.env`, `agents/*.key`, and `agents/*.pem` are excluded from both `.gitignore` and `.dockerignore`.
- Only variables listed in `agents/<name>.env` are passed into that container via Docker Compose `env_file`.
- Host-side container controls (`AGENT_MEM_LIMIT`, `AGENT_CPUS`, `AGENT_PIDS_LIMIT`, `AGENT_READ_ONLY_ROOTFS`, `AGENT_IMAGE`) and bootstrap secrets (`SSH_PRIVATE_KEY`, `SSH_PRIVATE_KEY_B64`) are stripped by the entrypoint before `exec buzz-acp`.
- Running multiple agents on one machine means `coder` can have `GITHUB_TOKEN` + `ANTHROPIC_API_KEY` while `ops` has completely separate credentials and an isolated `/workspace`.

## Runtime Modes

| `AGENT_RUNTIME` | Underlying ACP Command | Default MCP | Required Auth |
|---|---|---|---|
| `buzz-agent` *(default)* | `buzz-agent` | `buzz-dev-mcp` | `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, or `DATABRICKS_HOST` |
| `claude` | `claude-agent-acp` | built-in | `ANTHROPIC_API_KEY` |
| `codex` | `codex-acp` | built-in | `OPENAI_API_KEY` |
| `custom` | `$BUZZ_ACP_AGENT_COMMAND` | optional (`BUZZ_ACP_MCP_COMMAND`) | runtime-specific |

## Directory Layout

```text
.
├── Dockerfile                 # Multi-stage sandbox image (targets: minimal, full)
├── docker/
│   └── entrypoint.sh          # Runtime selection, SSH/Git setup, env hygiene, exec buzz-acp
├── docker-compose.yml         # Hardened per-instance container definition
├── docker-compose.prompt.yml  # Auto-included overlay when agents/<name>.prompt.md exists
├── docker-compose.ssh.yml     # Auto-included overlay when agents/<name>.key exists
├── agents/
│   └── .env.example           # Documented per-instance env template
└── buzzctl                    # Multi-instance lifecycle & SSH deploy CLI
```
