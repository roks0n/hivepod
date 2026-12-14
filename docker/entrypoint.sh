#!/usr/bin/env bash
set -euo pipefail

GATED_BIN_DIR="/usr/local/lib/buzz-tools/bin"
AGENT_BIN_DIR="/tmp/agent-bin"

log() {
  printf '[buzz-sandbox] %s\n' "$*" >&2
}

die() {
  printf '[buzz-sandbox] ERROR: %s\n' "$*" >&2
  exit 1
}

# ---------------------------------------------------------------------------
# 1. Ensure writable home/workspace subdirectories exist on fresh volumes
# ---------------------------------------------------------------------------
ensure_dirs() {
  WORKSPACE_DIR="${WORKSPACE_DIR:-/workspace}"
  mkdir -p \
    "${WORKSPACE_DIR}" \
    "${HOME}/.ssh" \
    "${HOME}/.config" \
    "${HOME}/.config/buzz-sandbox" \
    "${HOME}/.config/opencode" \
    "${HOME}/.cache" \
    "${HOME}/.claude" \
    "${HOME}/.codex" \
    "${HOME}/.gemini" \
    "${HOME}/.gemini/config" \
    "${HOME}/.pi/agent" \
    "${HOME}/.local/bin" \
    "${HOME}/.local/share" 2>/dev/null || true
  chmod 0700 "${HOME}/.ssh" 2>/dev/null || true
}

# ---------------------------------------------------------------------------
# 2. Safely load optional tool env files without executing shell code
# ---------------------------------------------------------------------------
is_reserved_tool_env_key() {
  case "$1" in
    PATH|HOME|PWD|USER|LOGNAME|SHELL|WORKSPACE_DIR|\
    BUZZ_PRIVATE_KEY|NOSTR_PRIVATE_KEY|BUZZ_RELAY_URL|BUZZ_AUTH_TAG|\
    BUZZ_ACP_AGENT_OWNER|BUZZ_ACP_AGENT_COMMAND|BUZZ_ACP_AGENT_ARGS|\
    BUZZ_ACP_MCP_COMMAND|AGENT_RUNTIME|BUZZ_SANDBOX_PREPARE|\
    BUZZ_SANDBOX_REAL_ACP_COMMAND|BUZZ_SANDBOX_REAL_ACP_ARGS|\
    BUZZ_ACP_TRANSCRIPT_DIR|BUZZ_ACP_RECORD_TRANSCRIPTS|\
    BUZZ_TOOL_INDEX_ENABLED|BUZZ_TOOL_INDEX_REFRESH_SECS|BUZZ_TOOL_INDEX_FILE|\
    BUZZ_TOOL_INDEX_CACHE_FILE|BUZZ_TOOL_INDEX_CACHE_SECS|BUZZ_TOOL_INDEX_FORCE_REFRESH|\
    BUZZ_TOOL_SKILLS_DIR|BUZZ_SANDBOX_RUNTIME|BUZZ_SANDBOX_MODE|\
    BUZZ_GRAFANA_MCP_ARGS_JSON|BUZZ_SENTRY_MCP_ARGS_JSON|\
    BUZZ_EFFECTIVE_PROMPT_FILE|BUZZ_BASE_SYSTEM_PROMPT_FILE|BUZZ_BASE_SYSTEM_PROMPT_INLINE)
      return 0 ;;
    *)
      return 1 ;;
  esac
}

is_reserved_agent_env_key() {
  case "$1" in
    PATH|HOME|PWD|USER|LOGNAME|SHELL|WORKSPACE_DIR|\
    BUZZ_SANDBOX_PREPARE|BUZZ_SANDBOX_REAL_ACP_COMMAND|BUZZ_SANDBOX_REAL_ACP_ARGS)
      return 0 ;;
    *)
      return 1 ;;
  esac
}

load_env_file_safe() {
  local file="$1"
  local mode="${2:-tools}"
  [[ -f "${file}" && -r "${file}" ]] || return 0

  local line key val
  while IFS= read -r line || [[ -n "${line}" ]]; do
    line="${line%$'\r'}"
    # Trim leading whitespace
    line="${line#"${line%%[![:space:]]*}"}"
    [[ -z "${line}" || "${line}" == \#* ]] && continue
    [[ "${line}" == export[[:space:]]* ]] && line="${line#export}" && line="${line#"${line%%[![:space:]]*}"}"
    [[ "${line}" == *=* ]] || continue

    key="${line%%=*}"
    val="${line#*=}"
    # Trim whitespace around key and value
    key="${key%"${key##*[![:space:]]}"}"
    val="${val#"${val%%[![:space:]]*}"}"
    val="${val%"${val##*[![:space:]]}"}"

    [[ "${key}" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    if [[ "${mode}" == "agent" ]]; then
      is_reserved_agent_env_key "${key}" && continue
    else
      is_reserved_tool_env_key "${key}" && continue
    fi

    # Strip matching surrounding quotes
    if [[ "${val}" == \"*\" && "${val}" == *\" && ${#val} -ge 2 ]]; then
      val="${val:1:${#val}-2}"
    elif [[ "${val}" == \'*\' && "${val}" == *\' && ${#val} -ge 2 ]]; then
      val="${val:1:${#val}-2}"
    fi

    # Never overwrite an already non-empty container env var
    if [[ -n "${val}" && -z "${!key:-}" ]]; then
      export "${key}=${val}"
    fi
  done < "${file}"
}

load_standalone_agent_env() {
  load_env_file_safe "${HOME}/.config/buzz-sandbox/agent.env" "agent"
}

load_tools_env() {
  load_env_file_safe "/etc/buzz/tools.env" "tools"
  load_env_file_safe "${HOME}/.config/buzz-sandbox/tools.env" "tools"
}

# ---------------------------------------------------------------------------
# 3. Configure SSH key (if provided via env or mounted secret)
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
# 4. Credential-gated tool binaries (/usr/local/lib/buzz-tools/bin -> /tmp/agent-bin)
#    Unconfigured binaries stay off $PATH so agents simply ignore them.
# ---------------------------------------------------------------------------
expose_gated_bin() {
  local name="$1"
  if [[ -x "${GATED_BIN_DIR}/${name}" ]]; then
    ln -sf "${GATED_BIN_DIR}/${name}" "${AGENT_BIN_DIR}/${name}"
    return 0
  fi
  return 1
}

setup_gated_tools() {
  rm -rf "${AGENT_BIN_DIR}"
  mkdir -p "${AGENT_BIN_DIR}"

  case ":${PATH}:" in
    *":${AGENT_BIN_DIR}:"*) ;;
    *) export PATH="${AGENT_BIN_DIR}:${PATH}" ;;
  esac

  # Normalize common credential aliases
  if [[ -n "${GITHUB_TOKEN:-}" && -z "${GH_TOKEN:-}" ]]; then
    export GH_TOKEN="${GITHUB_TOKEN}"
  elif [[ -n "${GH_TOKEN:-}" && -z "${GITHUB_TOKEN:-}" ]]; then
    export GITHUB_TOKEN="${GH_TOKEN}"
  fi
  if [[ -n "${SENTRY_ACCESS_TOKEN:-}" && -z "${SENTRY_AUTH_TOKEN:-}" ]]; then
    export SENTRY_AUTH_TOKEN="${SENTRY_ACCESS_TOKEN}"
  fi
  if [[ -n "${ALCHEMY_ADMIN_ACCESS_KEY:-}" && -z "${ALCHEMY_ACCESS_KEY:-}" ]]; then
    export ALCHEMY_ACCESS_KEY="${ALCHEMY_ADMIN_ACCESS_KEY}"
  fi

  local expose_all=0
  if [[ "${BUZZ_EXPOSE_ALL_TOOLS:-}" == "true" || "${BUZZ_EXPOSE_ALL_TOOLS:-}" == "1" ]]; then
    expose_all=1
  fi

  local enabled=()
  local hidden=()

  # GitHub CLI (`gh`)
  if [[ "${expose_all}" -eq 1 || -n "${GH_TOKEN:-}" || -s "${HOME}/.config/gh/hosts.yml" ]]; then
    if expose_gated_bin "gh"; then enabled+=("gh"); fi
  elif [[ -x "${GATED_BIN_DIR}/gh" ]]; then
    hidden+=("gh")
  fi

  # AWS CLI v2 (`aws`)
  if [[ "${expose_all}" -eq 1 \
     || -n "${AWS_ACCESS_KEY_ID:-}" \
     || -n "${AWS_SECRET_ACCESS_KEY:-}" \
     || -n "${AWS_SESSION_TOKEN:-}" \
     || -n "${AWS_PROFILE:-}" \
     || -n "${AWS_WEB_IDENTITY_TOKEN_FILE:-}" \
     || -n "${AWS_BEARER_TOKEN_BEDROCK:-}" \
     || -s "${HOME}/.aws/credentials" \
     || -s "${HOME}/.aws/config" ]]; then
    if expose_gated_bin "aws"; then
      expose_gated_bin "aws_completer" || true
      enabled+=("aws")
    fi
  elif [[ -x "${GATED_BIN_DIR}/aws" ]]; then
    hidden+=("aws")
  fi

  # Sentry CLI (`sentry-cli`)
  if [[ "${expose_all}" -eq 1 \
     || -n "${SENTRY_AUTH_TOKEN:-}" \
     || -n "${SENTRY_DSN:-}" \
     || -s "${HOME}/.sentryclirc" ]]; then
    if expose_gated_bin "sentry-cli"; then enabled+=("sentry-cli"); fi
  elif [[ -x "${GATED_BIN_DIR}/sentry-cli" ]]; then
    hidden+=("sentry-cli")
  fi

  # Sentry MCP server (`sentry-mcp`)
  if [[ "${expose_all}" -eq 1 \
     || -n "${SENTRY_AUTH_TOKEN:-}" \
     || -s "${HOME}/.sentryclirc" ]]; then
    if expose_gated_bin "sentry-mcp"; then enabled+=("sentry-mcp"); fi
  elif [[ -x "${GATED_BIN_DIR}/sentry-mcp" ]]; then
    hidden+=("sentry-mcp")
  fi

  # Grafana MCP server (`mcp-grafana`)
  local has_grafana_auth=0
  if [[ -n "${GRAFANA_SERVICE_ACCOUNT_TOKEN:-}" \
     || -n "${GRAFANA_SERVICE_ACCOUNT_TOKEN_FILE:-}" \
     || -n "${GRAFANA_API_KEY:-}" \
     || ( -n "${GRAFANA_USERNAME:-}" && -n "${GRAFANA_PASSWORD:-}" ) ]]; then
    has_grafana_auth=1
  fi
  if [[ "${expose_all}" -eq 1 || ( -n "${GRAFANA_URL:-}" && "${has_grafana_auth}" -eq 1 ) ]]; then
    if expose_gated_bin "mcp-grafana"; then enabled+=("mcp-grafana"); fi
  elif [[ -x "${GATED_BIN_DIR}/mcp-grafana" ]]; then
    hidden+=("mcp-grafana")
  fi

  # Alchemy Usage read-only MCP server & CLI (`alchemy-usage-mcp`)
  if [[ "${expose_all}" -eq 1 || -n "${ALCHEMY_ACCESS_KEY:-}" ]]; then
    if expose_gated_bin "alchemy-usage-mcp"; then enabled+=("alchemy-usage-mcp"); fi
  elif [[ -x "${GATED_BIN_DIR}/alchemy-usage-mcp" ]]; then
    hidden+=("alchemy-usage-mcp")
  fi

  # Buzz CLI (`buzz`) — only exposed when relay credentials are configured
  if [[ "${expose_all}" -eq 1 \
     || -n "${BUZZ_PRIVATE_KEY:-}" \
     || -n "${NOSTR_PRIVATE_KEY:-}" \
     || -n "${BUZZ_API_TOKEN:-}" ]]; then
    if expose_gated_bin "buzz"; then enabled+=("buzz"); fi
  elif [[ -x "${GATED_BIN_DIR}/buzz" ]]; then
    hidden+=("buzz")
  fi

  log "Tools enabled=[${enabled[*]:-none}] hidden(unconfigured)=[${hidden[*]:-none}]"
}

# ---------------------------------------------------------------------------
# 5. Auto-register / prune stdio MCP servers (mcp-grafana, sentry-mcp, alchemy-usage-mcp)
#    Writes ONLY command paths and validated flags (zero secrets written to disk).
# ---------------------------------------------------------------------------
resolve_mcp_server_args() {
  local grafana_args=("-t" "stdio")
  if [[ -x "${AGENT_BIN_DIR}/mcp-grafana" ]]; then
    if [[ -n "${BUZZ_GRAFANA_MCP_ARGS:-}" ]]; then
      local -a raw_toks=()
      read -r -a raw_toks <<< "${BUZZ_GRAFANA_MCP_ARGS}"
      local tok
      for tok in "${raw_toks[@]}"; do
        if [[ "${tok}" =~ ^--[A-Za-z0-9][A-Za-z0-9._=,-]*$ ]]; then
          grafana_args+=("${tok}")
        fi
      done
    elif [[ "${BUZZ_GRAFANA_MCP_FULL:-}" != "1" && "${BUZZ_GRAFANA_MCP_FULL:-}" != "true" ]]; then
      local help_out=""
      help_out="$("${AGENT_BIN_DIR}/mcp-grafana" --help 2>&1 || true)"
      local candidates=(
        "--disable-admin"
        "--disable-agento11y"
        "--disable-asserts"
        "--disable-assistant"
        "--disable-azuremonitor"
        "--disable-cloudlogging"
        "--disable-cloudwatch"
        "--disable-config"
        "--disable-dbo11y"
        "--disable-docs"
        "--disable-elasticsearch"
        "--disable-errortracking"
        "--disable-examples"
        "--disable-graphite"
        "--disable-incident"
        "--disable-influxdb"
        "--disable-notebooks"
        "--disable-oncall"
        "--disable-plugin"
        "--disable-provisioning"
        "--disable-pyroscope"
        "--disable-quickwit"
        "--disable-rendering"
        "--disable-sift"
        "--disable-snapshot"
        "--disable-sql"
        "--disable-user"
        "--disable-xray"
      )
      if [[ "${BUZZ_GRAFANA_MCP_WRITE:-}" != "1" && "${BUZZ_GRAFANA_MCP_WRITE:-}" != "true" ]]; then
        candidates=("--disable-write" "${candidates[@]}")
      fi
      local flag flag_name
      for flag in "${candidates[@]}"; do
        flag_name="${flag#--}"
        # Go's flag package prints `-flag` in --help even though it accepts `--flag`.
        if printf '%s\n' "${help_out}" | grep -qE "(^|[[:space:]])--?${flag_name}([[:space:]]|=|$)"; then
          grafana_args+=("${flag}")
        fi
      done
    fi
  fi
  export BUZZ_GRAFANA_MCP_ARGS_JSON
  BUZZ_GRAFANA_MCP_ARGS_JSON="$(printf '%s\n' "${grafana_args[@]}" | jq -R . | jq -sc .)"

  local sentry_args=()
  if [[ -x "${AGENT_BIN_DIR}/sentry-mcp" ]]; then
    local sentry_skills="${BUZZ_SENTRY_MCP_SKILLS:-}"
    if [[ -z "${sentry_skills}" && "${BUZZ_SENTRY_MCP_FULL:-}" != "1" && "${BUZZ_SENTRY_MCP_FULL:-}" != "true" ]]; then
      sentry_skills="inspect,triage"
    fi
    if [[ -n "${sentry_skills}" && "${sentry_skills}" =~ ^[A-Za-z0-9_,.-]+$ ]]; then
      local sentry_help=""
      sentry_help="$("${AGENT_BIN_DIR}/sentry-mcp" mcp --help 2>&1 || "${AGENT_BIN_DIR}/sentry-mcp" --help 2>&1 || true)"
      if [[ "${sentry_help}" == *"--skills"* ]]; then
        if [[ "${sentry_help}" == *"sentry-mcp mcp"* ]]; then
          sentry_args+=("mcp" "--skills" "${sentry_skills}")
        else
          sentry_args+=("--skills=${sentry_skills}")
        fi
      fi
    fi
  fi
  export BUZZ_SENTRY_MCP_ARGS_JSON
  if [[ "${#sentry_args[@]}" -gt 0 ]]; then
    BUZZ_SENTRY_MCP_ARGS_JSON="$(printf '%s\n' "${sentry_args[@]}" | jq -R . | jq -sc .)"
  else
    BUZZ_SENTRY_MCP_ARGS_JSON="[]"
  fi
}

sync_json_mcp_file() {
  local file="$1"
  local mode="$2" # standard | opencode
  local has_grafana="$3"
  local has_sentry="$4"
  local has_alchemy="$5"
  local grafana_args_json="${BUZZ_GRAFANA_MCP_ARGS_JSON:-[\"-t\",\"stdio\"]}"
  local sentry_args_json="${BUZZ_SENTRY_MCP_ARGS_JSON:-[]}"

  # Skip creating unused config files when no MCP is enabled and file doesn't exist
  if [[ "${has_grafana}" -eq 0 && "${has_sentry}" -eq 0 && "${has_alchemy}" -eq 0 && ! -f "${file}" ]]; then
    return 0
  fi

  local dir
  dir="$(dirname "${file}")"
  mkdir -p "${dir}" 2>/dev/null || return 0
  [[ -w "${dir}" ]] || return 0

  local base_json="{}"
  if [[ -s "${file}" ]] && jq -e 'type == "object"' "${file}" >/dev/null 2>&1; then
    base_json="$(cat "${file}")"
  fi

  local tmp_file
  tmp_file="$(mktemp "${dir}/.mcp-sync.XXXXXX")" || return 0

  if [[ "${mode}" == "opencode" ]]; then
    printf '%s' "${base_json}" | jq \
      --argjson has_grafana "${has_grafana}" \
      --argjson has_sentry "${has_sentry}" \
      --argjson has_alchemy "${has_alchemy}" \
      --argjson grafana_args "${grafana_args_json}" \
      --argjson sentry_args "${sentry_args_json}" \
      --arg bin_dir "${AGENT_BIN_DIR}" \
      '
        .mcp = (if (.mcp | type) == "object" then .mcp else {} end)
        | if $has_grafana == 1 then
            .mcp.grafana = {"type": "local", "command": ([$bin_dir + "/mcp-grafana"] + $grafana_args), "enabled": true}
          elif ((.mcp.grafana.command // []) | .[0]? // "" | startswith($bin_dir + "/")) then
            del(.mcp.grafana)
          else . end
        | if $has_sentry == 1 then
            .mcp.sentry = {"type": "local", "command": ([$bin_dir + "/sentry-mcp"] + $sentry_args), "enabled": true}
          elif ((.mcp.sentry.command // []) | .[0]? // "" | startswith($bin_dir + "/")) then
            del(.mcp.sentry)
          else . end
        | if $has_alchemy == 1 then
            .mcp.alchemy = {"type": "local", "command": [($bin_dir + "/alchemy-usage-mcp")], "enabled": true}
          elif ((.mcp.alchemy.command // []) | .[0]? // "" | startswith($bin_dir + "/")) then
            del(.mcp.alchemy)
          else . end
      ' > "${tmp_file}" 2>/dev/null && mv "${tmp_file}" "${file}" || rm -f "${tmp_file}"
  else
    printf '%s' "${base_json}" | jq \
      --argjson has_grafana "${has_grafana}" \
      --argjson has_sentry "${has_sentry}" \
      --argjson has_alchemy "${has_alchemy}" \
      --argjson grafana_args "${grafana_args_json}" \
      --argjson sentry_args "${sentry_args_json}" \
      --arg bin_dir "${AGENT_BIN_DIR}" \
      '
        .mcpServers = (if (.mcpServers | type) == "object" then .mcpServers else {} end)
        | if $has_grafana == 1 then
            .mcpServers.grafana = {"command": ($bin_dir + "/mcp-grafana"), "args": $grafana_args}
          elif ((.mcpServers.grafana.command // "") | startswith($bin_dir + "/")) then
            del(.mcpServers.grafana)
          else . end
        | if $has_sentry == 1 then
            .mcpServers.sentry = {"command": ($bin_dir + "/sentry-mcp"), "args": $sentry_args}
          elif ((.mcpServers.sentry.command // "") | startswith($bin_dir + "/")) then
            del(.mcpServers.sentry)
          else . end
        | if $has_alchemy == 1 then
            .mcpServers.alchemy = {"command": ($bin_dir + "/alchemy-usage-mcp"), "args": []}
          elif ((.mcpServers.alchemy.command // "") | startswith($bin_dir + "/")) then
            del(.mcpServers.alchemy)
          else . end
      ' > "${tmp_file}" 2>/dev/null && mv "${tmp_file}" "${file}" || rm -f "${tmp_file}"
  fi
}

sync_codex_toml_mcps() {
  local file="${HOME}/.codex/config.toml"
  local has_grafana="$1"
  local has_sentry="$2"
  local has_alchemy="$3"
  local grafana_args_json="${BUZZ_GRAFANA_MCP_ARGS_JSON:-[\"-t\",\"stdio\"]}"
  local sentry_args_json="${BUZZ_SENTRY_MCP_ARGS_JSON:-[]}"

  if [[ "${has_grafana}" -eq 0 && "${has_sentry}" -eq 0 && "${has_alchemy}" -eq 0 && ! -f "${file}" ]]; then
    return 0
  fi

  local dir
  dir="$(dirname "${file}")"
  mkdir -p "${dir}" 2>/dev/null || return 0
  [[ -w "${dir}" ]] || return 0

  local start_marker="# BEGIN buzz-sandbox-managed-mcps"
  local end_marker="# END buzz-sandbox-managed-mcps"
  local tmp_file
  tmp_file="$(mktemp "${dir}/.codex-mcp.XXXXXX")" || return 0

  if [[ -f "${file}" ]]; then
    awk -v s="${start_marker}" -v e="${end_marker}" '
      $0 == s { skip = 1; next }
      $0 == e { skip = 0; next }
      !skip { print }
    ' "${file}" > "${tmp_file}"
  fi

  if [[ "${has_grafana}" -eq 1 || "${has_sentry}" -eq 1 || "${has_alchemy}" -eq 1 ]]; then
    {
      [[ -s "${tmp_file}" ]] && printf '\n'
      printf '%s\n' "${start_marker}"
      if [[ "${has_grafana}" -eq 1 ]]; then
        cat <<EOF
[mcp_servers.grafana]
command = "${AGENT_BIN_DIR}/mcp-grafana"
args = ${grafana_args_json}
env_vars = ["GRAFANA_URL", "GRAFANA_SERVICE_ACCOUNT_TOKEN", "GRAFANA_SERVICE_ACCOUNT_TOKEN_FILE", "GRAFANA_API_KEY", "GRAFANA_USERNAME", "GRAFANA_PASSWORD"]
EOF
      fi
      if [[ "${has_sentry}" -eq 1 ]]; then
        cat <<EOF
[mcp_servers.sentry]
command = "${AGENT_BIN_DIR}/sentry-mcp"
args = ${sentry_args_json}
env_vars = ["SENTRY_AUTH_TOKEN", "SENTRY_ACCESS_TOKEN", "SENTRY_HOST", "SENTRY_ORG", "SENTRY_PROJECT"]
EOF
      fi
      if [[ "${has_alchemy}" -eq 1 ]]; then
        cat <<EOF
[mcp_servers.alchemy]
command = "${AGENT_BIN_DIR}/alchemy-usage-mcp"
args = []
env_vars = ["ALCHEMY_ACCESS_KEY", "ALCHEMY_ADMIN_ACCESS_KEY", "ALCHEMY_ADMIN_BASE_URL"]
EOF
      fi
      printf '%s\n' "${end_marker}"
    } >> "${tmp_file}"
  fi

  mv "${tmp_file}" "${file}" 2>/dev/null || rm -f "${tmp_file}"
}

sync_tool_mcps() {
  command -v jq >/dev/null 2>&1 || return 0
  resolve_mcp_server_args
  local has_grafana=0
  local has_sentry=0
  local has_alchemy=0
  [[ -x "${AGENT_BIN_DIR}/mcp-grafana" ]] && has_grafana=1
  [[ -x "${AGENT_BIN_DIR}/sentry-mcp" ]] && has_sentry=1
  [[ -x "${AGENT_BIN_DIR}/alchemy-usage-mcp" ]] && has_alchemy=1

  # Antigravity (agy acp)
  sync_json_mcp_file "${HOME}/.gemini/config/mcp_config.json" "standard" "${has_grafana}" "${has_sentry}" "${has_alchemy}"
  # Claude Code (claude-agent-acp)
  sync_json_mcp_file "${HOME}/.claude.json" "standard" "${has_grafana}" "${has_sentry}" "${has_alchemy}"
  # OpenCode (opencode acp)
  sync_json_mcp_file "${HOME}/.config/opencode/opencode.json" "opencode" "${has_grafana}" "${has_sentry}" "${has_alchemy}"
  # Codex (codex-acp)
  sync_codex_toml_mcps "${has_grafana}" "${has_sentry}" "${has_alchemy}"
}

# ---------------------------------------------------------------------------
# 6. Configure GitHub / Git credentials (preserves Buzz's Nostr git helpers)
# ---------------------------------------------------------------------------
setup_git() {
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
# Ad-hoc / plugin command mode (e.g. `docker run ... agy acp`, `docker run ... bash`)
# When BUZZ_SANDBOX_PREPARE=1 (set by Buzz Desktop plugins), run tool/credential
# gating, MCP sync, and cached tool index/skills sync before exec'ing the agent.
# ---------------------------------------------------------------------------
detect_adhoc_runtime() {
  local cmd_base
  cmd_base="$(basename "${1:-}")"
  case "${cmd_base}" in
    agy) printf 'antigravity' ;;
    claude|claude-agent-acp) printf 'claude' ;;
    codex|codex-acp) printf 'codex' ;;
    opencode) printf 'opencode' ;;
    pi|pi-acp) printf 'pi' ;;
    buzz-agent) printf 'buzz-agent' ;;
    *) printf '' ;;
  esac
}

if [[ $# -gt 0 && "$1" != --* ]]; then
  if [[ "${BUZZ_SANDBOX_PREPARE:-}" == "1" || "${BUZZ_SANDBOX_PREPARE:-}" == "true" ]]; then
    unset BUZZ_SANDBOX_PREPARE
    ensure_dirs
    load_tools_env
    setup_ssh
    setup_gated_tools
    setup_git
    sync_tool_mcps
    if [[ "${BUZZ_TOOL_INDEX_ENABLED:-true}" != "false" && "${BUZZ_TOOL_INDEX_ENABLED:-true}" != "0" ]] \
       && [[ -x "/usr/local/bin/buzz-refresh-tool-index" ]] \
       && command -v node >/dev/null 2>&1; then
      BUZZ_SANDBOX_MODE="on-demand" \
      BUZZ_SANDBOX_RUNTIME="$(detect_adhoc_runtime "$1")" \
      /usr/local/bin/buzz-refresh-tool-index || true
    fi
  fi
  exec "$@"
fi

ensure_dirs
load_standalone_agent_env
load_tools_env

# ---------------------------------------------------------------------------
# 7. Resolve runtime profile (buzz-agent | claude | codex | antigravity | pi | opencode | custom)
# ---------------------------------------------------------------------------
configure_runtime() {
  local runtime="${AGENT_RUNTIME:-buzz-agent}"
  runtime="$(printf '%s' "${runtime}" | tr '[:upper:]' '[:lower:]')"

  # Unset blank API/OAuth env vars (e.g. `KEY=` in .env) so runtimes fall back cleanly to persisted OAuth subscriptions
  local key
  for key in ANTHROPIC_API_KEY CLAUDE_CODE_OAUTH_TOKEN OPENAI_API_KEY CODEX_API_KEY GEMINI_API_KEY GOOGLE_API_KEY OPENROUTER_API_KEY; do
    if [[ -z "${!key:-}" ]]; then
      unset "${key}"
    fi
  done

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
      mkdir -p "${HOME}/.claude"
      if [[ -z "${ANTHROPIC_API_KEY:-}" && -z "${CLAUDE_CODE_OAUTH_TOKEN:-}" && ! -s "${HOME}/.claude/.credentials.json" ]]; then
        log "Claude has no API key or OAuth credentials yet — sign in via Hivepod Accounts (or set CLAUDE_CODE_OAUTH_TOKEN / ANTHROPIC_API_KEY)"
      fi
      ;;

    codex)
      command -v codex-acp >/dev/null 2>&1 || die "codex-acp is not installed in this image (use the 'full' build target)"
      export BUZZ_ACP_AGENT_COMMAND="${BUZZ_ACP_AGENT_COMMAND:-codex-acp}"
      mkdir -p "${HOME}/.codex"
      if [[ -z "${OPENAI_API_KEY:-}" && -z "${CODEX_API_KEY:-}" && ! -s "${HOME}/.codex/auth.json" ]]; then
        log "Codex has no API key or ChatGPT OAuth credentials yet — sign in via Hivepod Accounts (or set OPENAI_API_KEY)"
      fi
      ;;

    antigravity|agy)
      command -v agy >/dev/null 2>&1 || die "agy is not installed in this image (use the 'full' build target)"
      export BUZZ_ACP_AGENT_COMMAND="${BUZZ_ACP_AGENT_COMMAND:-agy}"
      export BUZZ_ACP_AGENT_ARGS="${BUZZ_ACP_AGENT_ARGS:-acp,--dangerously-skip-permissions}"

      # Convenience: allow GOOGLE_API_KEY to populate GEMINI_API_KEY
      if [[ -z "${GEMINI_API_KEY:-}" && -n "${GOOGLE_API_KEY:-}" ]]; then
        export GEMINI_API_KEY="${GOOGLE_API_KEY}"
      fi

      local agy_dir="${HOME}/.gemini/antigravity-cli"
      local agy_settings="${agy_dir}/settings.json"
      mkdir -p "${agy_dir}"

      if [[ -n "${GEMINI_API_KEY:-}" ]]; then
        # agy acp requires modelProvider="gemini" in settings.json to authenticate with GEMINI_API_KEY
        if [[ -s "${agy_settings}" ]] && jq -e 'type == "object"' "${agy_settings}" >/dev/null 2>&1; then
          local tmp_settings
          tmp_settings="$(mktemp "${agy_dir}/.settings.XXXXXX")"
          jq '. + {"modelProvider": "gemini"}' "${agy_settings}" > "${tmp_settings}"
          mv "${tmp_settings}" "${agy_settings}"
        else
          printf '{"modelProvider":"gemini"}\n' > "${agy_settings}"
        fi
        chmod 0600 "${agy_settings}"
        log "Configured Antigravity API key mode (modelProvider=gemini)"
      else
        if [[ -s "${agy_settings}" ]] && jq -e 'type == "object" and .modelProvider == "gemini"' "${agy_settings}" >/dev/null 2>&1; then
          # Clear stale API-key provider setting when switching back to Google OAuth / ADC
          local tmp_settings
          tmp_settings="$(mktemp "${agy_dir}/.settings.XXXXXX")"
          jq 'del(.modelProvider)' "${agy_settings}" > "${tmp_settings}"
          mv "${tmp_settings}" "${agy_settings}"
          chmod 0600 "${agy_settings}"
          log "Cleared modelProvider=gemini from Antigravity settings (no GEMINI_API_KEY set)"
        fi
        if [[ -z "${GOOGLE_APPLICATION_CREDENTIALS:-}" ]]; then
          log "Antigravity using persisted OAuth/ADC credentials (if unauthenticated, set GEMINI_API_KEY or sign in via Hivepod Accounts)"
        fi
      fi
      ;;

    pi)
      command -v pi >/dev/null 2>&1 || die "pi is not installed in this image (use the 'full' build target)"
      command -v pi-acp >/dev/null 2>&1 || die "pi-acp is not installed in this image (use the 'full' build target)"
      export BUZZ_ACP_AGENT_COMMAND="${BUZZ_ACP_AGENT_COMMAND:-pi-acp}"
      export PI_CODING_AGENT_DIR="${PI_CODING_AGENT_DIR:-${HOME}/.pi/agent}"
      mkdir -p "${PI_CODING_AGENT_DIR}"
      ;;

    opencode)
      command -v opencode >/dev/null 2>&1 || die "opencode is not installed in this image (use the 'full' build target)"
      export BUZZ_ACP_AGENT_COMMAND="${BUZZ_ACP_AGENT_COMMAND:-opencode}"
      export BUZZ_ACP_AGENT_ARGS="${BUZZ_ACP_AGENT_ARGS:-acp}"
      mkdir -p "${HOME}/.config/opencode" "${HOME}/.local/share/opencode"
      ;;

    custom)
      [[ -n "${BUZZ_ACP_AGENT_COMMAND:-}" ]] || die "AGENT_RUNTIME=custom requires BUZZ_ACP_AGENT_COMMAND"
      ;;

    *)
      die "Unsupported AGENT_RUNTIME='${runtime}' (expected: buzz-agent, claude, codex, antigravity, pi, opencode, custom)"
      ;;
  esac

  # Wire mounted or volume-persisted prompt file if present and non-empty
  if [[ -s "/etc/buzz/system-prompt.md" && -z "${BUZZ_ACP_SYSTEM_PROMPT:-}" && -z "${BUZZ_ACP_SYSTEM_PROMPT_FILE:-}" ]]; then
    export BUZZ_ACP_SYSTEM_PROMPT_FILE="/etc/buzz/system-prompt.md"
  elif [[ -s "${HOME}/.config/buzz-sandbox/system-prompt.md" && -z "${BUZZ_ACP_SYSTEM_PROMPT:-}" && -z "${BUZZ_ACP_SYSTEM_PROMPT_FILE:-}" ]]; then
    export BUZZ_ACP_SYSTEM_PROMPT_FILE="${HOME}/.config/buzz-sandbox/system-prompt.md"
  fi
  if [[ -n "${BUZZ_ACP_SYSTEM_PROMPT_FILE:-}" && ! -s "${BUZZ_ACP_SYSTEM_PROMPT_FILE}" ]]; then
    unset BUZZ_ACP_SYSTEM_PROMPT_FILE
  fi

  # Generate compact CLI & MCP command index, skills, and native global rules on startup and every 24h
  local tool_index_status="off"
  if [[ "${BUZZ_TOOL_INDEX_ENABLED:-true}" != "false" && "${BUZZ_TOOL_INDEX_ENABLED:-true}" != "0" ]] \
     && [[ -x "/usr/local/bin/buzz-refresh-tool-index" ]] \
     && command -v node >/dev/null 2>&1; then
    export BUZZ_SANDBOX_MODE="standalone"
    export BUZZ_SANDBOX_RUNTIME="${runtime}"
    export BUZZ_BASE_SYSTEM_PROMPT_FILE="${BUZZ_ACP_SYSTEM_PROMPT_FILE:-}"
    export BUZZ_BASE_SYSTEM_PROMPT_INLINE="${BUZZ_ACP_SYSTEM_PROMPT:-}"
    export BUZZ_EFFECTIVE_PROMPT_FILE="/tmp/buzz-effective-system-prompt.md"
    if BUZZ_UPDATE_EFFECTIVE_PROMPT=1 /usr/local/bin/buzz-refresh-tool-index --force; then
      if [[ -s "${BUZZ_EFFECTIVE_PROMPT_FILE}" ]]; then
        export BUZZ_ACP_SYSTEM_PROMPT_FILE="${BUZZ_EFFECTIVE_PROMPT_FILE}"
        unset BUZZ_ACP_SYSTEM_PROMPT
        tool_index_status="on"
      fi
    fi
    local refresh_secs="${BUZZ_TOOL_INDEX_REFRESH_SECS:-86400}"
    if [[ "${refresh_secs}" =~ ^[0-9]+$ && "${refresh_secs}" -ge 60 ]]; then
      (
        while sleep "${refresh_secs}"; do
          BUZZ_UPDATE_EFFECTIVE_PROMPT=1 /usr/local/bin/buzz-refresh-tool-index --force >/dev/null 2>&1 || true
        done
      ) >/dev/null 2>&1 &
    fi
  fi

  # Enable encrypted NIP-AO observer frames (live thinking & tool calls in Buzz Desktop) when an owner is configured
  if [[ -n "${BUZZ_ACP_AGENT_OWNER:-}" && -z "${BUZZ_ACP_RELAY_OBSERVER:-}" ]]; then
    export BUZZ_ACP_RELAY_OBSERVER="true"
  fi

  # Transparent ACP stdio transcript recorder (persists full thinking/tool history across restarts & offline turns)
  local real_cmd="${BUZZ_ACP_AGENT_COMMAND}"
  local real_args="${BUZZ_ACP_AGENT_ARGS:-}"
  local recorder_status="off"
  if [[ "${BUZZ_ACP_RECORD_TRANSCRIPTS:-true}" != "false" && "${BUZZ_ACP_RECORD_TRANSCRIPTS:-true}" != "0" ]] \
     && [[ -x "/usr/local/bin/buzz-acp-recorder" ]] \
     && command -v node >/dev/null 2>&1; then
    export BUZZ_SANDBOX_REAL_ACP_COMMAND="${real_cmd}"
    export BUZZ_SANDBOX_REAL_ACP_ARGS="${real_args}"
    export BUZZ_ACP_TRANSCRIPT_DIR="${BUZZ_ACP_TRANSCRIPT_DIR:-${HOME}/.local/share/buzz-sandbox/transcripts}"
    mkdir -p "${BUZZ_ACP_TRANSCRIPT_DIR}" 2>/dev/null || true
    export BUZZ_ACP_AGENT_COMMAND="/usr/local/bin/buzz-acp-recorder"
    export BUZZ_ACP_AGENT_ARGS="${real_args}"
    recorder_status="on"
  fi

  log "Runtime=${runtime} command=${real_cmd} args=${real_args:-none} relay=${BUZZ_RELAY_URL:-ws://localhost:3000} respond_to=${BUZZ_ACP_RESPOND_TO:-owner-only} mcp=${BUZZ_ACP_MCP_COMMAND:-none} observer=${BUZZ_ACP_RELAY_OBSERVER:-false} recorder=${recorder_status} tool_index=${tool_index_status}"
}

# ---------------------------------------------------------------------------
# 8. Validate required Buzz settings and strip container-control env vars
# ---------------------------------------------------------------------------
[[ -n "${BUZZ_PRIVATE_KEY:-}" ]] || die "BUZZ_PRIVATE_KEY is required (provision via Hivepod or buzz-standalone-ctl)"

setup_ssh
setup_gated_tools
setup_git
sync_tool_mcps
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
