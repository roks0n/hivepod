# Hivepod — Buzz 1.x Desktop Plugin

A single Buzz Desktop (`block/buzz-app`) Cordis plugin that adds **5 local Docker-sandboxed harnesses** plus **Hivepod** (an always-on standalone `RemoteAgentType` harness) natively into Buzz Desktop's **Create agent → Harness** dropdown, **My Agents**, and **Agent Sidebar**:

| Harness in Buzz | Mode | Teammate Access (`respond_to`) | Offline Activity History | Sign-In |
|---|---|---|---|---|
| **Hivepod** *(recommended for team agents)* | Persistent standalone `buzz-acp` container (`antigravity`, `claude`, `codex`, `opencode`, `pi`, `buzz-agent`) | Configurable: **Anyone** / **Allowlist** (`npub` or hex) / **Owner only** / **Paused** | **Yes** — ACP recorder persists every turn in the container volume | In-app OAuth / Device Login + auth seed volume |
| **Antigravity (Hivepod)** | Local desktop container (`agy acp`) | Buzz Desktop local policy | Desktop `localStorage` | In-app Google OAuth + `./buzzctl login buzz-agy-<id>` |
| **Claude (Hivepod)** | Local desktop container (`claude-agent-acp`) | Buzz Desktop local policy | Desktop `localStorage` | In-app Claude OAuth + `./buzzctl login buzz-claude-<id>` |
| **Codex (Hivepod)** | Local desktop container (`codex-acp`) | Buzz Desktop local policy | Desktop `localStorage` | In-app ChatGPT Device Login + `./buzzctl login buzz-codex-<id>` |
| **OpenCode (Hivepod)** | Local desktop container (`opencode acp`) | Buzz Desktop local policy | Desktop `localStorage` | Free OpenCode Zen models + `./buzzctl login buzz-opencode-<id>` |
| **Pi (Hivepod)** | Local desktop container (`pi-acp`) | Buzz Desktop local policy | Desktop `localStorage` | `./buzzctl login buzz-pi-<id>` (`/login`) |

## Install / Update in Buzz Desktop

1. Build (or rebuild) the sandbox image from the repo root so `/usr/local/bin/buzz-acp-recorder` and `/usr/local/bin/buzz-standalone-ctl` are included:
   ```bash
   ./buzzctl build
   ```
2. Open **Buzz Desktop → Settings → Plugins → Manage plugins → Add → Browse** (under *Add from folder*) and select:
   ```text
   <path-to-buzz-agent>/plugins/hivepod
   ```
   *(If already installed, click **Update** / reload the plugin.)*
3. Open **Create agent** → pick **Hivepod** for always-on team agents that other users should be able to `@mention` in shared channels and stay online when Buzz Desktop is closed, or pick any of the 5 local `(Hivepod)` harnesses for personal laptop agents.

## How Hivepod Activity History Works

- Every **Hivepod** container wraps its ACP runtime with `/usr/local/bin/buzz-acp-recorder`, which transparently tees ACP JSON-RPC messages (prompts, thinking chunks, tool calls, diffs, plans, replies) into `/home/agent/.local/share/buzz-sandbox/transcripts/` on the agent's isolated Docker volume (`buzz-standalone-<id>_home`).
- Clicking the agent in Buzz Desktop opens the native **Activity** tab (`ctx.agents.ui.Transcript`) backed by those persisted transcripts, so you see full thinking & tool-call history even for turns triggered by teammates while Buzz Desktop was closed.
- The container also runs with `BUZZ_ACP_RELAY_OBSERVER=true` for live NIP-AO (`kind:24200`) telemetry.

*(If you previously installed the old `plugins/buzz-sandbox` or `plugins/antigravity-sandbox` plugin, you can disable/remove it after installing `plugins/hivepod` — existing `buzz-standalone-*_home` and `buzz-agy-*_home` volumes remain intact and reusable.)*
