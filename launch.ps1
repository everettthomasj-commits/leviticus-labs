# Housekeeping for Leviticus Labs, run hidden by the desktop app (app\main.js) when it starts and when it is
# brought back. Harness normally stays running in the background (Docker Desktop starts with Windows, the
# container restarts with it), so usually there is little to do:
# 1. cold start, only if Harness isn't running (first open after a restart, or Docker was quit)
# 2. watcher: opens the agent's localhost links in the browser, does its GitHub requests
# 3. re-link Claude skills, install the newest pushed version if it changed
# Works both as the root of the leviticus-labs repo and as a folder inside a bigger repo.
param([switch]$WindowOpened) # passed by the app; kept so older shortcuts still work
$here = $PSScriptRoot
$repo = git -C $here rev-parse --show-toplevel 2>$null
$prefix = (git -C $here rev-parse --show-prefix 2>$null) -replace '/$', '' # '' at the repo root, e.g. 'builds/harness' inside one
$dist = '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-web-frontend/dist'
$env:MSYS_NO_PATHCONV = '1'   # for install.sh under Git's sh
$env:GIT_TERMINAL_PROMPT = '0' # never sit waiting on a hidden password prompt

function Show-Problem($text) {
  Add-Type -AssemblyName PresentationFramework
  [System.Windows.MessageBox]::Show($text, 'Leviticus Labs') | Out-Null
  exit 1
}
function Test-Docker { docker info *> $null; $LASTEXITCODE -eq 0 }
# curl.exe ships with Windows; any HTTP answer (even 401) means Harness is up. Invoke-WebRequest misreads its 401.
function Test-Harness { curl.exe -s -o NUL --max-time 2 http://localhost:3080/; $LASTEXITCODE -eq 0 }
function Wait-Until($test, $seconds) { for ($i = 0; $i -lt $seconds * 4; $i++) { if (& $test) { return $true }; Start-Sleep -Milliseconds 250 }; $false }

# 1. Cold start, only when Harness isn't running.
if (-not (Test-Harness)) {
  if (-not (Test-Docker)) {
    Start-Process "$env:ProgramFiles\Docker\Docker\Docker Desktop.exe"
    if (-not (Wait-Until ${function:Test-Docker} 120)) { Show-Problem 'Docker Desktop did not start. Open it, then try again.' }
  }
  docker start deepseek-harness *> $null
  if (-not (Wait-Until ${function:Test-Harness} 90)) { Show-Problem 'Harness did not start. Check Docker Desktop > Containers > deepseek-harness.' }
}

# 2. Watcher (exits by itself if one is already running).
Start-Process powershell -WindowStyle Hidden -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$here\watch.ps1`""

# 3. Claude skills added or removed since last time:
docker exec deepseek-harness node /root/.dsh/bin/link-skills.js *> $null
# Newest pushed version (the open page reloads itself on its next focus). Offline or a failed fetch keeps what is installed.
if ($repo) {
  git -C $repo fetch -q origin main 2>$null
  $rev = git -C $repo rev-parse "origin/main:$prefix" 2>$null
  if ($rev) {
    $have = docker exec deepseek-harness cat "$dist/skin-rev" 2>$null
    if ("$have".Trim() -ne $rev) {
      $tmp = Join-Path $env:TEMP 'leviticus-skin'
      Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
      New-Item -ItemType Directory $tmp | Out-Null
      if ($prefix) { git -C $repo archive -o "$tmp\skin.tar" origin/main $prefix } else { git -C $repo archive -o "$tmp\skin.tar" origin/main }
      & "$env:WINDIR\System32\tar.exe" -xf "$tmp\skin.tar" -C $tmp # Windows' tar: Git's tar reads "C:" as a host
      $installer = if ($prefix) { "$tmp/$prefix/install.sh" } else { "$tmp/install.sh" }
      & "$env:ProgramFiles\Git\bin\sh.exe" $installer $rev
    }
  }
}
