# syntax=docker/dockerfile:1

ARG SPRIG_IMAGE=ghcr.io/block/buzz-sprig:main
ARG UV_IMAGE=ghcr.io/astral-sh/uv:latest
ARG GRAFANA_MCP_IMAGE=grafana/mcp-grafana:latest

# Pull static multicall sprig binary (buzz-acp, buzz-agent, buzz-dev-mcp, buzz, rg, tree, git-*-nostr)
FROM ${SPRIG_IMAGE} AS sprig
# Pull static Astral uv/uvx binaries (Python package & MCP runner)
FROM ${UV_IMAGE} AS uv
# Pull official Grafana MCP server static Go binary
FROM ${GRAFANA_MCP_IMAGE} AS mcp-grafana

# ---------------------------------------------------------------------------
# Minimal target: lightweight Debian 13 (Trixie) slim + sprig + git/ssh/curl/jq
# ---------------------------------------------------------------------------
FROM debian:trixie-slim AS minimal

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends \
      bash \
      ca-certificates \
      curl \
      git \
      jq \
      openssh-client \
      tini \
    && rm -rf /var/lib/apt/lists/*

# Install GitHub CLI (gh) into the credential-gated tools directory
RUN install -d -m 0755 /etc/apt/keyrings /usr/local/lib/buzz-tools/bin \
    && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg \
         -o /etc/apt/keyrings/githubcli-archive-keyring.gpg \
    && chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg \
    && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
         > /etc/apt/sources.list.d/github-cli.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends gh \
    && mv /usr/bin/gh /usr/local/lib/buzz-tools/bin/gh \
    && rm -rf /var/lib/apt/lists/*

# Install sprig multicall binary and its personality symlinks
# Note: `buzz` CLI lives in /usr/local/lib/buzz-tools/bin so it is only exposed on $PATH
# when Buzz relay credentials (BUZZ_PRIVATE_KEY / BUZZ_API_TOKEN) are configured.
COPY --from=sprig --chmod=0755 /usr/local/bin/sprig /usr/local/bin/sprig
RUN for name in \
      buzz-acp buzz-agent buzz-dev-mcp rg tree \
      git-credential-nostr git-sign-nostr; do \
        ln -sf /usr/local/bin/sprig "/usr/local/bin/${name}"; \
    done \
    && ln -sf /usr/local/bin/sprig /usr/local/lib/buzz-tools/bin/buzz

# Create non-root sandbox user (UID/GID 1000)
RUN groupadd --gid 1000 agent \
    && useradd --uid 1000 --gid 1000 --shell /bin/bash --create-home --home-dir /home/agent agent \
    && install -d -o agent -g agent -m 0755 /workspace /home/agent /home/agent/.ssh /home/agent/.config /home/agent/.cache \
    && install -d -m 0755 /etc/buzz

COPY --chmod=0755 docker/entrypoint.sh /usr/local/bin/buzz-sandbox-entrypoint

ENV HOME=/home/agent \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    TERM=xterm-256color \
    WORKSPACE_DIR=/workspace \
    PATH=/tmp/agent-bin:/home/agent/.local/bin:/usr/local/bin:/usr/local/sbin:/usr/sbin:/usr/bin:/sbin:/bin

WORKDIR /workspace
USER agent

ENTRYPOINT ["/usr/bin/tini", "-s", "--", "/usr/local/bin/buzz-sandbox-entrypoint"]

# ---------------------------------------------------------------------------
# Full target (default): Node.js 26 LTS (Trixie), Python 3 + uv, dev/db/net CLIs,
# credential-gated cloud/observability tools (gh, aws, sentry-cli, sentry-mcp, mcp-grafana, alchemy-usage-mcp),
# and Claude, Codex, Antigravity, Pi & OpenCode ACP harnesses
# ---------------------------------------------------------------------------
FROM node:26-trixie-slim AS full

ENV DEBIAN_FRONTEND=noninteractive

# Replace the default UID 1000 'node' user with 'agent' so UID/GID 1000 stays consistent
RUN userdel -r node 2>/dev/null || true \
    && groupdel node 2>/dev/null || true \
    && groupadd --gid 1000 agent \
    && useradd --uid 1000 --gid 1000 --shell /bin/bash --create-home --home-dir /home/agent agent

RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends \
      bash \
      build-essential \
      ca-certificates \
      curl \
      dnsutils \
      fd-find \
      file \
      git \
      git-lfs \
      gnupg \
      iproute2 \
      jq \
      less \
      netcat-openbsd \
      openssh-client \
      pkgconf \
      postgresql-client \
      procps \
      python3 \
      python3-pip \
      python3-venv \
      redis-tools \
      rsync \
      sqlite3 \
      tini \
      unzip \
      wget \
      xz-utils \
      zip \
    && ln -sf /usr/bin/fdfind /usr/local/bin/fd \
    && git lfs install --system \
    && install -d -m 0755 /usr/local/lib/buzz-tools/bin \
    && rm -rf /var/lib/apt/lists/*

# Install Astral uv/uvx and mikefarah/yq (always-available dev tools)
COPY --from=uv --chmod=0755 /uv /uvx /usr/local/bin/
RUN arch="$(dpkg --print-architecture)" \
    && curl -fsSL "https://github.com/mikefarah/yq/releases/latest/download/yq_linux_${arch}" \
         -o /usr/local/bin/yq \
    && chmod 0755 /usr/local/bin/yq \
    && /usr/local/bin/yq --version \
    && /usr/local/bin/uv --version

# Install GitHub CLI (gh) into the credential-gated tools directory
RUN install -d -m 0755 /etc/apt/keyrings \
    && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg \
         -o /etc/apt/keyrings/githubcli-archive-keyring.gpg \
    && chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg \
    && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
         > /etc/apt/sources.list.d/github-cli.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends gh \
    && mv /usr/bin/gh /usr/local/lib/buzz-tools/bin/gh \
    && /usr/local/lib/buzz-tools/bin/gh --version \
    && rm -rf /var/lib/apt/lists/*

# Install AWS CLI v2 into the credential-gated tools directory
RUN arch="$(uname -m)" \
    && curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-${arch}.zip" -o /tmp/awscliv2.zip \
    && unzip -q /tmp/awscliv2.zip -d /tmp/aws-install \
    && /tmp/aws-install/aws/install --install-dir /usr/local/aws-cli --bin-dir /usr/local/lib/buzz-tools/bin \
    && rm -rf /tmp/awscliv2.zip /tmp/aws-install \
    && /usr/local/lib/buzz-tools/bin/aws --version

# Install sentry-cli v3 into the credential-gated tools directory
# (Sentry CLI v4 renamed the binary to `sentry` and broke `sentry-cli` compatibility)
RUN curl -fsSL https://sentry.io/get-cli/ | INSTALL_DIR=/usr/local/lib/buzz-tools/bin SENTRY_CLI_VERSION=3 sh \
    && if [ ! -x /usr/local/lib/buzz-tools/bin/sentry-cli ] && [ -x /usr/local/bin/sentry-cli ]; then \
         mv /usr/local/bin/sentry-cli /usr/local/lib/buzz-tools/bin/sentry-cli; \
       fi \
    && /usr/local/lib/buzz-tools/bin/sentry-cli --version

# Install Grafana MCP server binary into the credential-gated tools directory
COPY --from=mcp-grafana --chmod=0755 /app/mcp-grafana /usr/local/lib/buzz-tools/bin/mcp-grafana

# Install latest pnpm, ACP coding agent adapters, interactive CLIs, and @sentry/mcp-server
RUN npm install -g --no-fund --no-audit \
         pnpm@latest \
         @anthropic-ai/claude-code@latest \
         @agentclientprotocol/claude-agent-acp@latest \
         @openai/codex@latest \
         @agentclientprotocol/codex-acp@latest \
         @opencode/cli@latest \
         pi-acp@latest \
         @sentry/mcp-server@latest \
    && npm install -g --no-fund --no-audit --ignore-scripts \
         @earendil-works/pi-coding-agent@latest \
    && node -e ' \
         const fs = require("fs"); \
         const path = require("path"); \
         const pkgDir = "/usr/local/lib/node_modules/@sentry/mcp-server"; \
         const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8")); \
         const bins = typeof pkg.bin === "string" ? { "sentry-mcp": pkg.bin } : (pkg.bin || {}); \
         const names = Object.keys(bins); \
         if (!names.length) throw new Error("@sentry/mcp-server has no bin entry"); \
         const target = path.resolve(pkgDir, bins[names[0]]); \
         for (const n of names) { \
           try { fs.unlinkSync(path.join("/usr/local/bin", n)); } catch {} \
         } \
         fs.symlinkSync(target, "/usr/local/lib/buzz-tools/bin/sentry-mcp"); \
       ' \
    && chmod 0755 /usr/local/lib/buzz-tools/bin/sentry-mcp \
    && npm cache clean --force

# Install Google Antigravity CLI (agy) into /usr/local/bin so it is available
# to the non-root 'agent' user and not shadowed by the /home/agent volume mount.
RUN mkdir -p /tmp/agy-install \
    && curl -fsSL https://antigravity.google/cli/install.sh -o /tmp/agy-install/install.sh \
    && HOME=/tmp/agy-install bash /tmp/agy-install/install.sh \
    && if [ -x /tmp/agy-install/.local/bin/agy ]; then \
         install -m 0755 /tmp/agy-install/.local/bin/agy /usr/local/bin/agy; \
       elif [ ! -x /usr/local/bin/agy ]; then \
         echo "ERROR: agy binary not found after install" >&2; exit 1; \
       fi \
    && rm -rf /tmp/agy-install \
    && /usr/local/bin/agy --version

# Install sprig multicall binary and its personality symlinks
# Note: `buzz` CLI lives in /usr/local/lib/buzz-tools/bin so it is only exposed on $PATH
# when Buzz relay credentials (BUZZ_PRIVATE_KEY / BUZZ_API_TOKEN) are configured.
COPY --from=sprig --chmod=0755 /usr/local/bin/sprig /usr/local/bin/sprig
RUN for name in \
      buzz-acp buzz-agent buzz-dev-mcp rg tree \
      git-credential-nostr git-sign-nostr; do \
        ln -sf /usr/local/bin/sprig "/usr/local/bin/${name}"; \
    done \
    && ln -sf /usr/local/bin/sprig /usr/local/lib/buzz-tools/bin/buzz

RUN install -d -o agent -g agent -m 0755 \
      /workspace /home/agent /home/agent/.ssh /home/agent/.config /home/agent/.cache /home/agent/.claude /home/agent/.codex /home/agent/.gemini /home/agent/.pi/agent /home/agent/.local/bin /home/agent/.local/share \
    && install -d -m 0755 /etc/buzz

COPY --chmod=0755 docker/entrypoint.sh /usr/local/bin/buzz-sandbox-entrypoint
COPY --chmod=0755 docker/acp-recorder.mjs /usr/local/bin/buzz-acp-recorder
COPY --chmod=0755 docker/standalone-ctl.py /usr/local/bin/buzz-standalone-ctl
COPY --chmod=0755 docker/refresh-tool-index.mjs /usr/local/bin/buzz-refresh-tool-index
COPY --chmod=0755 docker/alchemy-usage-mcp.mjs /usr/local/lib/buzz-tools/bin/alchemy-usage-mcp

ENV HOME=/home/agent \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    TERM=xterm-256color \
    WORKSPACE_DIR=/workspace \
    NPM_CONFIG_PREFIX=/home/agent/.local \
    PIP_USER=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PATH=/tmp/agent-bin:/home/agent/.local/bin:/usr/local/bin:/usr/local/sbin:/usr/sbin:/usr/bin:/sbin:/bin

WORKDIR /workspace
USER agent

ENTRYPOINT ["/usr/bin/tini", "-s", "--", "/usr/local/bin/buzz-sandbox-entrypoint"]
