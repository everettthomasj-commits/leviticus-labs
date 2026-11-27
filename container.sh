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
# The whole Windows user folder at /pc, only if this PC opted in (an empty file
# %LOCALAPPDATA%\LeviticusLabs\share-user-folder). Secrets and app data stay out of reach: each of these is
# covered by an empty folder inside the container, as is any top-level folder named in blocked-repos.txt.
pc=""
local_dir="$(cygpath -u "${LOCALAPPDATA:-$home/AppData/Local}")/LeviticusLabs"
if [ -f "$local_dir/share-user-folder" ]; then
  pc="-v $(cygpath -w "$home"):/pc"
  for d in .ssh .aws .azure .gnupg .docker .config .claude .kube AppData; do
    [ -e "$home/$d" ] && pc="$pc --mount type=tmpfs,destination=/pc/$d"
  done
  if [ -f "$local_dir/blocked-repos.txt" ]; then
    for word in $(tr -d '\r' < "$local_dir/blocked-repos.txt"); do
      for f in "$home"/*; do
        n=$(basename "$f")
        case "$n" in *" "*) continue ;; esac # (none of the blocked folders have spaces; keeps the option list simple)
        echo "$n" | grep -qi -- "$word" && [ -d "$f" ] && pc="$pc --mount type=tmpfs,destination=/pc/$n"
      done
    done
  fi
fi
docker build -t leviticus-harness .
docker rm -f deepseek-harness >/dev/null 2>&1 || true
# shellcheck disable=SC2086 # $claude and $pc are lists of -v / --mount options
docker run -d --name deepseek-harness --restart unless-stopped \
  -p 127.0.0.1:3080:3080 \
  -p 127.0.0.1:5100-5119:5100-5119 \
  -v dsh-home:/root/.dsh -v dsh-npm:/usr/local/lib/node_modules \
  -v "$workspace:/workspace" $claude $pc \
  -e NPM_CONFIG_PREFIX=/usr/local \
  -e BROWSER=/root/.dsh/bin/open-in-chrome \
  -w /workspace \
  leviticus-harness sh -c 'H=/usr/local/lib/node_modules/@deepseek-ai/dsh; test -f $H/lib/bin.js || npm i -g @deepseek-ai/dsh@0.2.2-rc.5 --allow-scripts=@deepseek-ai/dsh-subprocess-local,koffi,node-pty,@google/genai,protobufjs; ln -sf $H/lib/bin.js /usr/local/bin/dsh; /root/.dsh/bin/keep-running --start-all || true; exec dsh --profile web --no-open --host $(hostname -i) --port 3080 --trusted-host localhost:3080 --trusted-host 127.0.0.1:3080'
echo "Container created. Now run install.sh."
