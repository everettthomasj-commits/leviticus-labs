#!/bin/sh
# Puts the Leviticus Labs skin, agent instructions and helper commands into the running Harness container.
# Safe to run again. Restarts Harness only when settings were added (page, skin and tools apply live;
# the server reads them on every request). Optional $1: version id recorded for the launcher.
# Run from Git Bash: sh builds/harness/install.sh
set -e
export MSYS_NO_PATHCONV=1 # stop Git Bash rewriting the container paths below
cd "$(dirname "$0")"
C=deepseek-harness
D=/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-web-frontend/dist
P=/root/.dsh/profiles/web/cordis.patch.yml
docker exec "$C" sh -c "[ -f $P ] && cp $P $P.prev || true" # a copy of the settings as they were before this run

docker cp skin.css "$C:$D/leviticus.css"
docker cp mark.png "$C:$D/leviticus-mark.png"
docker cp icon-192.png "$C:$D/leviticus-192.png"
docker cp icon-512.png "$C:$D/leviticus-512.png"
docker cp page.js "$C:$D/leviticus-page.js"
docker cp sw.js "$C:$D/leviticus-sw.js"
docker cp AGENTS.md "$C:/root/.dsh/AGENTS.md"
# Leviticus Labs' own app (built from builds/leviticus-app), served by Harness at /leviticus/index.html.
# The old copy is cleared first so stale hashed files don't pile up.
docker exec "$C" sh -c "rm -rf '$D/leviticus' && mkdir -p '$D/leviticus'"
docker cp ui/. "$C:$D/leviticus/"
docker exec "$C" mkdir -p /root/.dsh/bin
docker cp open-in-chrome "$C:/root/.dsh/bin/open-in-chrome"
docker exec "$C" chmod +x /root/.dsh/bin/open-in-chrome
docker cp keep-running "$C:/root/.dsh/bin/keep-running"
docker exec "$C" chmod +x /root/.dsh/bin/keep-running
docker cp github "$C:/root/.dsh/bin/github"
docker exec "$C" chmod +x /root/.dsh/bin/github
# Leviticus Labs' own skills (e.g. /clear, which page.js turns into a fresh chat), next to the linked Claude skills.
docker exec "$C" mkdir -p /root/.dsh/skills
docker cp skills/. "$C:/root/.dsh/skills/"
# Commits made in the container carry the same name and email as this PC's git (pushing is done by the PC).
name=$(git config user.name || true); email=$(git config user.email || true)
docker exec "$C" git config --global user.name "${name:-Leviticus Labs}"
docker exec "$C" git config --global user.email "${email:-leviticus-labs@users.noreply.github.com}"
docker exec "$C" git config --global init.defaultBranch main
docker cp link-skills.js "$C:/root/.dsh/bin/link-skills.js"
docker exec "$C" node /root/.dsh/bin/link-skills.js

# The server reads index.html on every request, so a page change needs no restart (servers keep running).
docker exec "$C" sh -c "cd $D && { [ -f index.html.orig ] || cp index.html index.html.orig; } && sed \
  -e 's|<title>DeepSeek Harness</title>|<title>Leviticus Labs</title>|' \
  -e 's|content=\"DSH\"|content=\"Leviticus Labs\"|' \
  -e 's|type=\"image/svg+xml\" href=\"./favicon-dark.svg\"|type=\"image/png\" href=\"./leviticus-mark.png\"|' \
  -e 's|type=\"image/svg+xml\" href=\"./favicon.svg\"|type=\"image/png\" href=\"./leviticus-mark.png\"|' \
  -e 's|</head>|<meta name=\"theme-color\" content=\"#000000\"><link rel=\"stylesheet\" href=\"./leviticus.css\"><script src=\"./leviticus-page.js\"></script></head>|' \
  index.html.orig > index.new && \
  { [ -f manifest.webmanifest.orig ] || cp manifest.webmanifest manifest.webmanifest.orig; } && sed \
  -e 's|\"DeepSeek Harness\"|\"Leviticus Labs\"|' -e 's|\"DSH\"|\"Leviticus\"|' -e 's|#ffffff|#000000|g' \
  -e 's|\"display\": \"standalone\",|\"id\": \"/\", \"display\": \"standalone\", \"display_override\": [\"window-controls-overlay\"], \"launch_handler\": { \"client_mode\": \"focus-existing\" },|' \
  -e 's|\"icon-192.png\"|\"leviticus-192.png\"|' -e 's|\"icon-512.png\"|\"leviticus-512.png\"|' -e 's|\"icon-maskable-512.png\"|\"leviticus-512.png\"|' \
  manifest.webmanifest.orig > manifest.webmanifest && \
  mv index.new index.html"
changed=""

# Settings: default workspace in the shared folder (the container has no Documents folder), dark by default.
changed="$changed$(docker exec "$C" sh -c "
  grep -q 'id: workspace-controller' $P || { printf '%s\n' '- id: workspace-controller' '  name: \"@deepseek-ai/dsh-api-workspace-controller\"' '  config:' '    documentsDirectory: /workspace' >> $P; echo ws; }
  grep -q 'id: ui-theme' $P || { printf '%s\n' '- id: ui-theme' '  name: \"@deepseek-ai/dsh-client-ui-theme\"' '  config:' '    preference: dark' >> $P; echo theme; }
  grep -q 'id: mcp-manager' $P || { printf '%s\n' '- id: mcp-manager' '  name: \"@deepseek-ai/dsh-mcp-manager\"' '  config:' '    servers:' \
    '      supabase-docs: { transport: streamable-http, url: \"https://mcp.supabase.com/mcp?features=docs\" }' >> $P; echo mcp; }")"
# Only added when absent: after that, Settings > MCP owns this list (it writes the same entry).
# rea and craft-anything (reverse engineering) are installed but not connected: their tool lists added ~85k tokens
# to every single message. Add them in Settings > MCP when needed: command `rea` / `craft-anything`, args `mcp`.

# The agent may write anywhere in the shared folder, not just the open project: keep-running (/workspace/.servers)
# and open-in-chrome (/workspace/.open-in-chrome) live at its root and would otherwise ask for full access.
changed="$changed$(docker exec "$C" sh -c "
  grep -q 'id: sandbox-policy' $P || { printf '%s\n' '- id: sandbox-policy' '  name: \"@deepseek-ai/dsh-sandbox-policy\"' '  config:' '    additionalWritableRoots: [/workspace]' >> $P; echo sandbox; }")"
# This PC shares its user folder (container.sh mounts it at /pc): the agent may write there too, without asking.
if [ -f "$(cygpath -u "${LOCALAPPDATA:-$HOME/AppData/Local}")/LeviticusLabs/share-user-folder" ]; then
  changed="$changed$(docker exec "$C" sh -c "
    grep -q 'additionalWritableRoots:.*/pc' $P || { sed -i 's#additionalWritableRoots: \[ */workspace *\]#additionalWritableRoots: [/workspace, /pc]#' $P; grep -q 'additionalWritableRoots:.*/pc' $P && echo pc-folder; }")"
fi

# OpenRouter (one key, every company's models): the best current model per lab, not every version, plus
# OpenRouter's Auto (it picks a model per message). The key itself goes in Settings > Models
# (stored in Harness's credential store, never here). Added once; Settings owns it after. skin.css merges the
# picker into one list with Opus 5.5, Fable 5.2 and GPT-6.2 Astra first.
changed="$changed$(docker exec "$C" sh -c "
  grep -q 'id: llm-pi-ai' $P || { printf '%s\n' '- id: llm-pi-ai' '  name: \"@deepseek-ai/dsh-llm-pi-ai\"' '  config:' '    providers:' '      openrouter:' '        models:' '          - { id: anthropic/claude-opus-5.5 }' '          - { id: anthropic/claude-fable-5.2 }' '          - { id: openai/gpt-6.2-astra }' '          - { id: google/gemini-4-neon }' '          - { id: x-ai/grok-4.7 }' '          - { id: moonshotai/kimi-k3.1-pro }' '          - { id: z-ai/glm-5.3-prime }' '          - { id: qwen/qwen4-max }' '          - { id: mistralai/mistral-large-4-0 }' '          - { id: meta/muse-spark-1.3 }' '          - { id: openrouter/auto, name: Best value }' >> $P; echo models; }")"

# Chinese models first: chats start on Kimi K3.1 Pro; the agent may hand a task to a helper on a stronger model,
# climbing the ladder in AGENTS.md only as far as the task needs. Both are Settings-owned after the first install.
changed="$changed$(docker exec "$C" sh -c "
  grep -q 'id: agent-default-model' $P || { printf '%s\n' '- id: agent-default-model' '  name: \"@deepseek-ai/dsh-agent-default-model\"' '  config:' '    provider: openrouter' '    model: moonshotai/kimi-k3.1-pro' >> $P; echo default-model; }
  grep -q 'id: subagent-model-selection-settings' $P || { printf '%s\n' '- id: subagent-model-selection-settings' '  name: \"@deepseek-ai/dsh-tool-subagent/model-selection-settings\"' '  config:' '    enabled: true' '    allowedModels:' \
    '      - { provider: openrouter, model: moonshotai/kimi-k3.1-pro }' '      - { provider: deepseek-official, model: deepseek-flash }' '      - { provider: deepseek-official, model: deepseek-v4-pro }' \
    '      - { provider: openrouter, model: qwen/qwen4-max }' '      - { provider: openrouter, model: z-ai/glm-5.3-prime }' '      - { provider: openrouter, model: anthropic/claude-opus-5.5 }' \
    '      - { provider: openrouter, model: openai/gpt-6.2-astra }' '      - { provider: openrouter, model: anthropic/claude-fable-5.2 }' >> $P; echo helper-models; }")"

# Claude Code's modes: Plan mode, Auto, Bypass permissions (modes.yml). Only Auto asks for one-time permissions.
# Replaces any older permission block once (marker line); Settings owns it after that.
docker cp modes.yml "$C:/tmp/leviticus-modes.yml"
changed="$changed$(docker exec "$C" sh -c "
  grep -q 'leviticus-modes v2' $P || { awk 'skip && /^(- |#)/ { skip=0 } /^- id: permission\$/ { skip=1 } !skip' $P > $P.new &&
    cat /tmp/leviticus-modes.yml >> $P.new && mv $P.new $P; echo modes; }")"

# Leviticus Auto: OpenRouter requests go through auto-router.mjs, which gives openrouter/auto the model ladder
# (cheapest that can do the job, climbing for hard tasks). Chats default to Auto. One-time switch: after it,
# Settings owns the default model. keep-running brings the router back after every restart.
docker cp auto-router.mjs "$C:/root/.dsh/bin/auto-router.mjs"
docker exec "$C" node /root/.dsh/bin/auto-router.mjs --check
docker exec -w /root/.dsh/bin "$C" /root/.dsh/bin/keep-running leviticus-auto-router "node auto-router.mjs" >/dev/null
changed="$changed$(docker exec "$C" sh -c "
  grep -q '127.0.0.1:5199' $P || { sed -i -e 's#^      openrouter:\$#      openrouter:\n        baseURL: http://127.0.0.1:5199/api/v1#' \
    -e 's#^    model: moonshotai/kimi-k3.1-pro\$#    model: openrouter/auto#' $P; echo auto; }")"

# DeepSeek Flash through OpenRouter (one key for everything): in the picker and the helper allowlist, the default rung.
changed="$changed$(docker exec "$C" sh -c "
  grep -q 'deepseek/deepseek-v4.1-flash' $P || { sed -i -e 's#^          - { id: moonshotai/kimi-k3.1-pro }\$#          - { id: deepseek/deepseek-v4.1-flash, name: DeepSeek Flash }\n&#' \
    -e 's#^      - { provider: deepseek-official, model: deepseek-flash }\$#      - { provider: openrouter, model: deepseek/deepseek-v4.1-flash }\n&#' $P; echo flash; }")"

# A General mode beside the coding one (Claude vs Claude Code): Harness's own Standard preset, same tools and
# skills, with a general-assistant persona. Built from the installed standard preset so it follows Harness updates.
changed="$changed$(docker exec "$C" sh -c "
  grep -q 'id: preset-general' $P || { sed -e 's/id: preset-standard/id: preset-general/' \
    -e 's/^        id: standard\$/        id: general\n        name: General\n        description: \"Everyday assistant like Claude. Research, writing, planning, analysis, questions; still uses code and skills when it helps.\"/' \
    -e 's/^        order: 1\$/        order: 0/' \
    -e 's/prefix: You are a coding agent powered by the {{model}} model./prefix: \"You are a general assistant powered by the {{model}} model, like Claude in the Claude app. Help with anything: research, writing, planning, analysis, decisions, learning and everyday questions. Answer directly and plainly; search the web when facts may be recent; use files, code and skills only when they genuinely help.\"/' \
    \$(dirname $D)/../dsh-web-app/presets/standard.patch.yml >> $P; echo general-mode; }")"

# Version the open window and the launcher compare (git tree id from the launcher, else a content hash).
rev=${1:-$(cat skin.css page.js AGENTS.md ui/index.html | md5sum | cut -c1-12)}
docker exec "$C" sh -c "echo $rev > $D/skin-rev"
if [ -n "$changed" ]; then docker restart "$C" >/dev/null; echo "Installed; Harness restarted ($changed)."; else echo "Installed."; fi
