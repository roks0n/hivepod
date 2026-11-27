# syntax=docker/dockerfile:1.7

ARG SPRIG_IMAGE=ghcr.io/block/buzz-sprig:main

# Pull the static musl multicall sprig binary (buzz-acp, buzz-agent, buzz-dev-mcp, buzz, rg, tree, git-*-nostr)
FROM ${SPRIG_IMAGE} AS sprig

# ---------------------------------------------------------------------------
# Minimal target: lightweight Debian slim + sprig + git/ssh/curl/jq
# ---------------------------------------------------------------------------
FROM debian:bookworm-slim AS minimal

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
      bash \
      ca-certificates \
      curl \
      git \
      jq \
      openssh-client \
      tini \
    && rm -rf /var/lib/apt/lists/*

# Install GitHub CLI (gh)
RUN install -d -m 0755 /etc/apt/keyrings \
    && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg \
         -o /etc/apt/keyrings/githubcli-archive-keyring.gpg \
    && chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg \
    && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
         > /etc/apt/sources.list.d/github-cli.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends gh \
    && rm -rf /var/lib/apt/lists/*

# Install sprig multicall binary and all its personality symlinks
COPY --from=sprig --chmod=0755 /usr/local/bin/sprig /usr/local/bin/sprig
RUN for name in \
      buzz-acp buzz-agent buzz-dev-mcp rg tree buzz \
      git-credential-nostr git-sign-nostr; do \
        ln -sf /usr/local/bin/sprig "/usr/local/bin/${name}"; \
    done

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
    PATH=/home/agent/.local/bin:/usr/local/bin:/usr/local/sbin:/usr/sbin:/usr/bin:/sbin:/bin

WORKDIR /workspace
USER agent

ENTRYPOINT ["/usr/bin/tini", "-s", "--", "/usr/local/bin/buzz-sandbox-entrypoint"]

# ---------------------------------------------------------------------------
# Full target (default): Node.js 22, Python 3, build tools, Claude & Codex ACP
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS full

ENV DEBIAN_FRONTEND=noninteractive

# Replace the default UID 1000 'node' user with 'agent' so UID/GID 1000 stays consistent
RUN userdel -r node 2>/dev/null || true \
    && groupdel node 2>/dev/null || true \
    && groupadd --gid 1000 agent \
    && useradd --uid 1000 --gid 1000 --shell /bin/bash --create-home --home-dir /home/agent agent

RUN apt-get update && apt-get install -y --no-install-recommends \
      bash \
      build-essential \
      ca-certificates \
      curl \
      git \
      jq \
      openssh-client \
      pkg-config \
      python3 \
      python3-pip \
      python3-venv \
      tini \
      unzip \
      xz-utils \
    && rm -rf /var/lib/apt/lists/*

# Install GitHub CLI (gh)
RUN install -d -m 0755 /etc/apt/keyrings \
    && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg \
         -o /etc/apt/keyrings/githubcli-archive-keyring.gpg \
    && chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg \
    && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
         > /etc/apt/sources.list.d/github-cli.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends gh \
    && rm -rf /var/lib/apt/lists/*

# Enable pnpm via corepack and install ACP coding agent adapters
RUN corepack enable \
    && npm install -g --no-fund --no-audit \
         @agentclientprotocol/claude-agent-acp \
         @agentclientprotocol/codex-acp \
    && npm cache clean --force

# Install sprig multicall binary and all its personality symlinks
COPY --from=sprig --chmod=0755 /usr/local/bin/sprig /usr/local/bin/sprig
RUN for name in \
      buzz-acp buzz-agent buzz-dev-mcp rg tree buzz \
      git-credential-nostr git-sign-nostr; do \
        ln -sf /usr/local/bin/sprig "/usr/local/bin/${name}"; \
    done

RUN install -d -o agent -g agent -m 0755 \
      /workspace /home/agent /home/agent/.ssh /home/agent/.config /home/agent/.cache /home/agent/.local/bin \
    && install -d -m 0755 /etc/buzz

COPY --chmod=0755 docker/entrypoint.sh /usr/local/bin/buzz-sandbox-entrypoint

ENV HOME=/home/agent \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    TERM=xterm-256color \
    WORKSPACE_DIR=/workspace \
    NPM_CONFIG_PREFIX=/home/agent/.local \
    PIP_USER=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PATH=/home/agent/.local/bin:/usr/local/bin:/usr/local/sbin:/usr/sbin:/usr/bin:/sbin:/bin

WORKDIR /workspace
USER agent

ENTRYPOINT ["/usr/bin/tini", "-s", "--", "/usr/local/bin/buzz-sandbox-entrypoint"]
