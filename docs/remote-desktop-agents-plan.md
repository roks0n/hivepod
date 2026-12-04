# Plan: Remote Sandboxed Agents in Buzz 1.x Desktop

This document outlines the design and milestones for managing **24/7 remotely deployed `buzz-agent-sandbox` containers** natively inside **Buzz 1.x Desktop (`block/buzz-app`)** — appearing under **Create agent → Remote**, **My Agents**, and the **Agent Sidebar** with live thinking history, tool calls, memory, instructions, and settings.

## Background

- **Local Buzz 1.x plugin (`plugins/hivepod/`)** spawns Docker containers on the desktop machine (both on-demand harnesses bridging Buzz tools over Buzz Desktop's local loopback MCP server, and local always-on **Hivepod** (`docker-standalone`) containers via `RemoteAgentType`).
- **Standalone remote deploy (`./buzzctl deploy`)** already runs hardened `buzz-agent-sandbox` containers 24/7 on any remote Linux host, connected directly to the Buzz relay via `buzz-acp`, but does not appear under Buzz Desktop's **My Agents / Agent Sidebar**.

Buzz 1.x provides a first-class **`RemoteAgentType`** contract (`AgentType.remote`) — the same mechanism used by Builderlab under **Create agent → Remote**.

## Target Architecture

```text
Buzz 1.x Desktop (plugins/hivepod)
  │  AgentType.remote: provision / activate / profile / interrupt / instructions / remove
  ▼  (Phase 1: ssh host -> buzzctl remote ... | Phase 2: optional HTTPS control API)
Remote Linux Host (VPS / Homelab)
  ├── buzzctl remote <action>   (manages agents/<id>.env, volumes, Docker Compose)
  └── buzz-agent-sandbox containers (24/7)
        ├── buzz-acp + runtime (antigravity | claude | codex | opencode | pi | buzz-agent)
        ├── BUZZ_AUTH_TAG (NIP-OA owner attestation from Buzz Desktop activate())
        └── BUZZ_ACP_RELAY_OBSERVER=true (NIP-AO kind:24200 encrypted thinking/tool telemetry)
              │
              ▼
        Buzz Community Relay (wss://...) ◄──► Buzz 1.x Desktop (My Agents + Agent Sidebar)
```

### 1. Buzz 1.x Plugin Contract (`RemoteAgentType`)

Per `block/buzz-app`'s `src/features/agents/service.ts`:
- A hosted/remote `AgentType` sets `remote: RemoteAgentType` and omits `run`, `models`, and `timeoutMs`.
- Every lifecycle callback must be **idempotent** (Buzz retries steps after partial failures):
  - `provision({ name, picture, community, config, signal })` → `{ pubkey, picture? }`
    - Generates an isolated keypair on the remote host, creates `agents/<id>.env` (`0600`) and isolated Docker volumes, and returns the agent's hex `pubkey` (never returns the private key).
  - `activate({ pubkey, name, community, auth, config, signal })` → `void`
    - Stores `BUZZ_RELAY_URL`, `BUZZ_ACP_AGENT_OWNER` (`auth[1]`), `BUZZ_AUTH_TAG` (`JSON.stringify(auth)`), and `BUZZ_ACP_RELAY_OBSERVER=true`.
    - Publishes `kind:0` profile with the NIP-OA `auth` tag, joins/connects to the community relay, and starts the hardened container (`buzz-agent-sandbox:latest`).
  - `profile({ pubkey, community, name, picture, signal })` → `void`
    - Republishes the agent's `kind:0` profile metadata (preserving its NIP-OA `auth` tag).
  - `instructions: { get({ pubkey, community, signal }), set({ pubkey, community, instructions, signal }) }`
    - Reads/updates `agents/<id>.prompt.md` on the remote host and restarts/reloads the container.
  - `interrupt?({ pubkey, community, channelId, threadRootId, signal })` → `boolean`
    - Signals cancellation for an active turn (or returns `false` if idle).
  - `remove({ pubkey, community, signal })` → `void`
    - Stops and removes the container, config, and volumes (succeeds if already removed).

### 2. Transport

- **Phase 1 — SSH transport (zero exposed ports, zero TLS setup):**
  - Declare `{ "id": "ssh", "program": "ssh" }` in `plugins/hivepod/manifest.json` under `host.processes` (note: adding a new `host` grant requires clicking **Update** in Buzz Plugin Settings).
  - Configure one or more remote targets in Settings (e.g. `user@host`, remote `buzz-agent` directory, default runtime & auth seed volume).
  - Plugin invokes `ssh -o BatchMode=yes <target> <remote-dir>/buzzctl remote <subcommand>` passing JSON over stdin and reading JSON from stdout.
- **Phase 2 — Optional HTTPS Control API:**
  - Lightweight authenticated HTTP(S) wrapper around `buzzctl remote` for environments without SSH access (uses `manifest.host.networkOrigins` + `ctx.host.request`).

### 3. Thinking History & Activity Sidebar

- Containers run with `BUZZ_ACP_RELAY_OBSERVER=true` and `BUZZ_AUTH_TAG`, publishing encrypted NIP-AO (`kind:24200`) telemetry to the relay.
- **Open verification item before implementation:** Confirm in `block/buzz-app` whether Buzz Desktop automatically renders the native NIP-AO observer Activity tab for third-party `RemoteAgentType` plugins, or whether the plugin's `ActivityTab` should subscribe to `kind:24200` via `ctx.relay` and feed `ctx.agents.ui.Transcript`.

### 4. Subscription Auth on the Remote Host

- Reuse the same volume-seeding pattern as local sandboxes:
  - Authenticate a shared volume once per runtime on the remote host (`ssh user@host 'cd ~/buzz-agent && ./buzzctl login buzz-agy-shared'`), and seed newly provisioned remote agents from it.
  - Optionally support in-app URL/device-code sign-in directly from Buzz Desktop by running `ssh <target> ... agy acp --login` / `codex login --device-auth` / `claude auth login`.

## Milestones

1. **M1 — `buzzctl remote` CLI contract:** Implement idempotent JSON subcommands (`provision`, `activate`, `profile`, `instructions`, `interrupt`, `remove`, `status`) in `buzzctl` with local unit/integration tests.
2. **M2 — Verify Buzz 1.x `RemoteAgentType` UI & observer wiring:** Inspect how Builderlab registers `RemoteAgentType` and its Activity/Settings tabs in `block/buzz-app` to ensure full parity for thinking history, memory, and settings.
3. **M3 — Add Remote harness to `plugins/hivepod/`:** Add SSH target configuration, `RemoteAgentType` registration (with runtime selector: Antigravity, Claude, Codex, OpenCode, Pi, buzz-agent), and remote auth status/login UI.
4. **M4 — End-to-end verification:** Provision and activate a remote agent on a real Linux host over SSH, send mentions while Buzz Desktop is closed, reopen Buzz Desktop, and verify thinking history, memory, instructions edit, and clean removal.
