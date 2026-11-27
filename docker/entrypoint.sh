#!/usr/bin/env bash
set -euo pipefail

log() {
  printf '[buzz-sandbox] %s\n' "$*" >&2
}

die() {
  printf '[buzz-sandbox] ERROR: %s\n' "$*" >&2
  exit 1
}

# Allow ad-hoc utility commands (e.g. `docker run ... bash`, `buzz ...`, `buzz-acp --help`)
if [[ $# -gt 0 && "$1" != --* ]]; then
  exec "$@"
fi

# ---------------------------------------------------------------------------
# 1. Ensure writable home/workspace subdirectories exist on fresh volumes
# ---------------------------------------------------------------------------
WORKSPACE_DIR="${WORKSPACE_DIR:-/workspace}"
mkdir -p "${WORKSPACE_DIR}" "${HOME}/.ssh" "${HOME}/.config" "${HOME}/.cache" "${HOME}/.local/bin"
chmod 0700 "${HOME}/.ssh"

# ---------------------------------------------------------------------------
# 2. Configure SSH key (if provided via env or mounted secret)
# ---------------------------------------------------------------------------
setup_ssh() {
  local key_dest="${HOME}/.ssh/id_ed25519"
  local wrote_key=0

  if [[ -n "${SSH_PRIVATE_KEY_B64:-}" ]]; then
    printf '%s' "${SSH_PRIVATE_KEY_B64}" | base64 -d > "${key_dest}"
    wrote_key=1
  elif [[ -n "${SSH_PRIVATE_KEY:-}" ]]; then
    printf '%s\n' "${SSH_PRIVATE_KEY}" > "${key_dest}"
    wrote_key=1
  elif [[ -f "/run/secrets/ssh_key" ]]; then
    cp /run/secrets/ssh_key "${key_dest}"
    wrote_key=1
  fi

  # Remove raw private key env vars so they do not linger in subprocess environments
  unset SSH_PRIVATE_KEY SSH_PRIVATE_KEY_B64

  if [[ "${wrote_key}" -eq 1 ]]; then
    chmod 0600 "${key_dest}"
    cat > "${HOME}/.ssh/config" <<'EOF'
Host *
  IdentityFile ~/.ssh/id_ed25519
  IdentitiesOnly yes
  StrictHostKeyChecking accept-new
  UserKnownHostsFile ~/.ssh/known_hosts
EOF
    chmod 0600 "${HOME}/.ssh/config"
    log "Configured SSH private key at ${key_dest}"
  fi
}

# ---------------------------------------------------------------------------
# 3. Configure GitHub / Git credentials (preserves Buzz's Nostr git helpers)
# ---------------------------------------------------------------------------
setup_git() {
  if [[ -n "${GITHUB_TOKEN:-}" && -z "${GH_TOKEN:-}" ]]; then
    export GH_TOKEN="${GITHUB_TOKEN}"
  elif [[ -n "${GH_TOKEN:-}" && -z "${GITHUB_TOKEN:-}" ]]; then
    export GITHUB_TOKEN="${GH_TOKEN}"
  fi

  if [[ -n "${GH_TOKEN:-}" ]] && command -v gh >/dev/null 2>&1; then
    gh auth setup-git >/dev/null 2>&1 || true
    log "Configured GitHub CLI git credentials"
  fi

  if [[ -n "${GIT_USER_NAME:-}" ]]; then
    git config --global user.name "${GIT_USER_NAME}"
  fi
  if [[ -n "${GIT_USER_EMAIL:-}" ]]; then
    git config --global user.email "${GIT_USER_EMAIL}"
  fi

  # Optional comma-separated list of git repos to clone into /workspace on first boot
  if [[ -n "${GIT_REPOS:-}" ]]; then
    local IFS=','
    for repo in ${GIT_REPOS}; do
      repo="$(printf '%s' "${repo}" | xargs)"
      [[ -z "${repo}" ]] && continue
      local dir_name
      dir_name="$(basename "${repo}" .git)"
      if [[ ! -d "${WORKSPACE_DIR}/${dir_name}/.git" ]]; then
        log "Cloning ${repo} into ${WORKSPACE_DIR}/${dir_name}"
        git clone "${repo}" "${WORKSPACE_DIR}/${dir_name}" || log "WARNING: Failed to clone ${repo}"
      fi
    done
  fi
}

# ---------------------------------------------------------------------------
# 4. Resolve runtime profile (buzz-agent | claude | codex | custom)
# ---------------------------------------------------------------------------
configure_runtime() {
  local runtime="${AGENT_RUNTIME:-buzz-agent}"
  runtime="$(printf '%s' "${runtime}" | tr '[:upper:]' '[:lower:]')"

  case "${runtime}" in
    buzz-agent)
      export BUZZ_ACP_AGENT_COMMAND="${BUZZ_ACP_AGENT_COMMAND:-buzz-agent}"
      export BUZZ_ACP_MCP_COMMAND="${BUZZ_ACP_MCP_COMMAND:-buzz-dev-mcp}"
      export BUZZ_AGENT_REQUIRE_REPLY="${BUZZ_AGENT_REQUIRE_REPLY:-1}"

      # Convenience: auto-detect BUZZ_AGENT_PROVIDER when not explicitly set
      if [[ -z "${BUZZ_AGENT_PROVIDER:-}" ]]; then
        if [[ -n "${ANTHROPIC_API_KEY:-}" ]]; then
          export BUZZ_AGENT_PROVIDER="anthropic"
        elif [[ -n "${OPENROUTER_API_KEY:-}" ]]; then
          export BUZZ_AGENT_PROVIDER="openrouter"
        elif [[ -n "${OPENAI_COMPAT_API_KEY:-}" || -n "${OPENAI_API_KEY:-}" ]]; then
          export BUZZ_AGENT_PROVIDER="openai"
        elif [[ -n "${DATABRICKS_HOST:-}" ]]; then
          export BUZZ_AGENT_PROVIDER="databricks"
        fi
      fi

      # Convenience: allow OPENAI_API_KEY to populate OPENAI_COMPAT_API_KEY
      if [[ "${BUZZ_AGENT_PROVIDER:-}" == "openai" && -z "${OPENAI_COMPAT_API_KEY:-}" && -n "${OPENAI_API_KEY:-}" ]]; then
        export OPENAI_COMPAT_API_KEY="${OPENAI_API_KEY}"
      fi

      # Sensible default models if omitted
      case "${BUZZ_AGENT_PROVIDER:-}" in
        anthropic)
          export ANTHROPIC_MODEL="${ANTHROPIC_MODEL:-claude-sonnet-4-5}"
          ;;
        openai)
          export OPENAI_COMPAT_MODEL="${OPENAI_COMPAT_MODEL:-gpt-5}"
          ;;
        openrouter)
          export OPENROUTER_MODEL="${OPENROUTER_MODEL:-anthropic/claude-sonnet-4.5}"
          ;;
      esac

      if [[ -z "${BUZZ_AGENT_PROVIDER:-}" ]]; then
        die "AGENT_RUNTIME=buzz-agent requires BUZZ_AGENT_PROVIDER (or ANTHROPIC_API_KEY / OPENAI_API_KEY / OPENROUTER_API_KEY)"
      fi
      ;;

    claude|claude-code)
      command -v claude-agent-acp >/dev/null 2>&1 || die "claude-agent-acp is not installed in this image (use the 'full' build target)"
      export BUZZ_ACP_AGENT_COMMAND="${BUZZ_ACP_AGENT_COMMAND:-claude-agent-acp}"
      ;;

    codex)
      command -v codex-acp >/dev/null 2>&1 || die "codex-acp is not installed in this image (use the 'full' build target)"
      export BUZZ_ACP_AGENT_COMMAND="${BUZZ_ACP_AGENT_COMMAND:-codex-acp}"
      ;;

    custom)
      [[ -n "${BUZZ_ACP_AGENT_COMMAND:-}" ]] || die "AGENT_RUNTIME=custom requires BUZZ_ACP_AGENT_COMMAND"
      ;;

    *)
      die "Unsupported AGENT_RUNTIME='${runtime}' (expected: buzz-agent, claude, codex, custom)"
      ;;
  esac

  # Wire mounted prompt file if present and no inline/file prompt is already configured
  if [[ -f "/etc/buzz/system-prompt.md" && -z "${BUZZ_ACP_SYSTEM_PROMPT:-}" && -z "${BUZZ_ACP_SYSTEM_PROMPT_FILE:-}" ]]; then
    export BUZZ_ACP_SYSTEM_PROMPT_FILE="/etc/buzz/system-prompt.md"
  fi

  log "Runtime=${runtime} command=${BUZZ_ACP_AGENT_COMMAND} relay=${BUZZ_RELAY_URL:-ws://localhost:3000} mcp=${BUZZ_ACP_MCP_COMMAND:-none}"
}

# ---------------------------------------------------------------------------
# 5. Validate required Buzz settings and strip container-control env vars
# ---------------------------------------------------------------------------
[[ -n "${BUZZ_PRIVATE_KEY:-}" ]] || die "BUZZ_PRIVATE_KEY is required (generate one with: ./buzzctl keygen)"

setup_ssh
setup_git
configure_runtime

# Strip host-side orchestration vars so the agent sees a clean environment
unset AGENT_NAME AGENT_IMAGE AGENT_TARGET AGENT_MEM_LIMIT AGENT_CPUS AGENT_PIDS_LIMIT \
      AGENT_READ_ONLY_ROOTFS AGENT_ENV_FILE AGENT_PROMPT_FILE AGENT_SSH_KEY_FILE \
      GIT_REPOS

cd "${WORKSPACE_DIR}"

# Build buzz-acp args cleanly
acp_args=()
if [[ -n "${BUZZ_ACP_EXTRA_ARGS:-}" ]]; then
  # shellcheck disable=SC2206
  acp_args+=(${BUZZ_ACP_EXTRA_ARGS})
fi

exec buzz-acp "${acp_args[@]}" "$@"
