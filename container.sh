#!/bin/sh
# (Re)creates the DeepSeek Harness container. Settings, sessions and the installed Harness live in
# Docker volumes, so recreating loses nothing (Harness is reused from the volume, not reinstalled).
# Run from Git Bash (setup.ps1 does), then run install.sh.
set -e
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")"
home=$(cygpath -u "${USERPROFILE:-$HOME}") # e.g. /c/Users/name
mkdir -p "$home/dsh-workspace"
workspace=$(cygpath -w "$home/dsh-workspace") # Docker wants the Windows form: C:\Users\name\dsh-workspace
# Claude Code skills and plugins, read-only, if this PC has them (link-skills.js links them into Harness).
claude=""
for d in skills plugins; do
  [ -d "$home/.claude/$d" ] && claude="$claude -v $(cygpath -w "$home/.claude/$d"):/claude/$d:ro"
done
docker build -t leviticus-harness .
docker rm -f deepseek-harness >/dev/null 2>&1 || true
# shellcheck disable=SC2086 # $claude is a list of -v options
docker run -d --name deepseek-harness --restart unless-stopped \
  -p 127.0.0.1:3080:3080 \
  -p 127.0.0.1:5100-5119:5100-5119 \
  -v dsh-home:/root/.dsh -v dsh-npm:/usr/local/lib/node_modules \
  -v "$workspace:/workspace" $claude \
  -e NPM_CONFIG_PREFIX=/usr/local \
  -e BROWSER=/root/.dsh/bin/open-in-chrome \
  -w /workspace \
  leviticus-harness sh -c 'H=/usr/local/lib/node_modules/@deepseek-ai/dsh; test -f $H/lib/bin.js || npm i -g @deepseek-ai/dsh@0.2.2-rc.5 --allow-scripts=@deepseek-ai/dsh-subprocess-local,koffi,node-pty,@google/genai,protobufjs; ln -sf $H/lib/bin.js /usr/local/bin/dsh; /root/.dsh/bin/keep-running --start-all || true; exec dsh --profile web --no-open --host $(hostname -i) --port 3080 --trusted-host localhost:3080 --trusted-host 127.0.0.1:3080'
echo "Container created. Now run install.sh."
