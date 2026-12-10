# Hivepod Buzz 1.x Desktop Plugin

A Buzz Desktop (`block/buzz-app`) Cordis plugin that adds **Hivepod** (an always-on standalone `RemoteAgentType` harness supporting Local Docker, self-hosted **Hivepod Daemons**, and remote SSH Docker hosts) plus five on-demand local Docker-sandboxed harnesses into **Create agent > Harness**, **My Agents**, **Agent Sidebar**, and **Settings > Plugins > Hivepod**.

| Harness in Buzz | Mode | Teammate access (`respond_to`) | Offline activity history | Sign-in |
|---|---|---|---|---|
| **Hivepod** *(recommended for team agents)* | Persistent standalone `buzz-acp` container (`antigravity`, `claude`, `codex`, `opencode`, `pi`, `buzz-agent`) on Local Docker, a Hivepod Daemon, or SSH Docker | Configurable: **Anyone**, **Allowlist** (`npub` or hex), **Owner only**, or **Paused** | **Yes.** `buzz-acp-recorder` persists every turn in the agent's Docker volume | In-app OAuth or Device Login plus per-host shared auth volume |
| **Antigravity (Hivepod)** | Local desktop container (`agy acp`) | Buzz Desktop local policy | Desktop `localStorage` | In-app Google OAuth |
| **Claude (Hivepod)** | Local desktop container (`claude-agent-acp`) | Buzz Desktop local policy | Desktop `localStorage` | In-app Claude OAuth |
| **Codex (Hivepod)** | Local desktop container (`codex-acp`) | Buzz Desktop local policy | Desktop `localStorage` | In-app ChatGPT Device Login |
| **OpenCode (Hivepod)** | Local desktop container (`opencode acp`) | Buzz Desktop local policy | Desktop `localStorage` | Free OpenCode Zen models or `docker run ... opencode auth login` |
| **Pi (Hivepod)** | Local desktop container (`pi-acp`) | Buzz Desktop local policy | Desktop `localStorage` | In-app Pi config sync (`models.json` / `auth.json`) or `docker run ... pi` (`/login`) |

## Install or update in Buzz Desktop

1. If you run containers on local Docker, pull or build the sandbox image from the repository root so `/usr/local/bin/buzz-acp-recorder` and `/usr/local/bin/buzz-standalone-ctl` are up to date:
   ```bash
   docker pull ghcr.io/roks0n/hivepod:latest
   # Or build locally:
   docker build -t buzz-agent-sandbox:latest .
   ```
   Skip this step if you only connect to a remote Hivepod Daemon.
2. Open **Buzz Desktop > Settings > Plugins > Manage plugins > Add > Browse** (under *Add from folder*) and select:
   ```text
   <path-to-buzz-agent>/plugins/hivepod
   ```
   If the plugin is already installed, click **Update** and reload it.
3. Open **Settings > Plugins > Hivepod** to manage:
   - **Hosts:** Connect a remote Hivepod Daemon with a one-time `hivepod://<host>?code=...` pairing link, add an optional SSH Docker host, test connectivity, or pull sandbox images.
   - **Users** *(Daemon Admins only)*: Add Nostr public keys as **Admin** or **User**, copy one-time pairing links, change roles, or revoke access.
   - **Tools:** Configure credentials once per host (GitHub, Sentry, Grafana, AWS, Alchemy Usage, Model API Keys, or Custom Variables) and toggle them per agent under **Tools & Credentials**.
   - **Accounts:** Sign in once per runtime to a host's shared auth volume (`buzz-<runtime>-shared_home`).
   - **Agents:** Inspect and start, stop, or restart Hivepod containers across every configured host.
4. Open **Agents > New agent** and select **Hivepod** for always-on team agents, or choose one of the five local `(Hivepod)` harnesses for personal laptop agents.

## How Hivepod activity history works

- Every **Hivepod** container wraps its ACP runtime with `/usr/local/bin/buzz-acp-recorder`, which tees ACP JSON-RPC messages (prompts, thinking chunks, tool calls, diffs, plans, replies) into `/home/agent/.local/share/buzz-sandbox/transcripts/` on the agent's isolated Docker volume (`buzz-standalone-<id>_home`).
- Clicking the agent in Buzz Desktop opens the **Activity** tab (`ctx.agents.ui.Transcript`) backed by those persisted transcripts, so full thinking and tool-call history stays available even for turns triggered while Buzz Desktop was closed.
- The container also runs with `BUZZ_ACP_RELAY_OBSERVER=true` for live NIP-AO (`kind:24200`) telemetry.

*(If you previously installed the old `plugins/buzz-sandbox` or `plugins/antigravity-sandbox` plugin, you can disable and remove it after installing `plugins/hivepod`. Existing `buzz-standalone-*_home` and `buzz-agy-*_home` volumes remain intact and reusable.)*
