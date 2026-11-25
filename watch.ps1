# Runs on the PC while Leviticus Labs is up (started by launch.ps1; only one copy runs). Two bridges for the
# agent in the container, which has no keys of its own:
# - opens the localhost links it asks for (open-in-chrome writes them to dsh-workspace\.open-in-chrome) in Chrome
# - does its GitHub requests (the `github` command writes them to dsh-workspace\.github-requests) with the user's
#   own GitHub login (gh), after checking them: repos on this PC's blocked list are refused, only folders in
#   dsh-workspace can be pushed, only to the signed-in account, and nothing can be deleted.
# Blocked list: %LOCALAPPDATA%\LeviticusLabs\blocked-repos.txt, one word per line (e.g. a company name); any repo
# whose name contains one is refused. It lives on this PC only, never in the repo.
$ws = "$env:USERPROFILE\dsh-workspace"
$file = "$ws\.open-in-chrome"
$requests = "$ws\.github-requests"
$results = "$ws\.github-results"
$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
$one = New-Object System.Threading.Mutex($false, 'Local\LeviticusLabsWatcher')
if (-not $one.WaitOne(0)) { exit }
$owner = gh api user --jq .login 2>$null # the signed-in GitHub account; empty = GitHub not set up
$blocked = @(Get-Content "$env:LOCALAPPDATA\LeviticusLabs\blocked-repos.txt" -ErrorAction SilentlyContinue | ForEach-Object { $_.Trim() } | Where-Object { $_ })
function Test-Blocked([string]$s) { foreach ($b in $blocked) { if ($s -like "*$b*") { return $true } }; $false }
if (Test-Path $file) { Clear-Content $file } # links queued while no watcher ran are stale
New-Item -ItemType Directory -Force $requests, $results | Out-Null
# Folders the container created are owned by another user as far as git is concerned; trust them, in this process only.
$env:GIT_CONFIG_COUNT = '1'; $env:GIT_CONFIG_KEY_0 = 'safe.directory'; $env:GIT_CONFIG_VALUE_0 = '*'
$env:GIT_TERMINAL_PROMPT = '0'

function Invoke-Quiet { $out = & $args[0] $args[1..($args.Count - 1)] 2>&1 | Out-String; @($LASTEXITCODE, $out.Trim()) }
function Invoke-GitHubRequest([string]$line) {
  $verb, $arg = $line.Trim() -split '\s+', 2
  if (-not $owner) { return 1, 'github: GitHub is not set up on this PC (run: gh auth login).' }
  if ($arg -and (Test-Blocked $arg)) { return 1, 'github: that repo is off-limits here.' }
  switch ($verb) {
    'list' {
      $names = gh repo list $owner --limit 200 --json name --jq '.[].name' 2>$null | Where-Object { $_ -and -not (Test-Blocked $_) }
      return 0, ($names -join "`n")
    }
    'clone' {
      if ($arg -notmatch '^[A-Za-z0-9._-]{1,100}$') { return 2, "github: '$arg' is not a repo name" }
      $dest = Join-Path $ws $arg
      if (Test-Path $dest) { return 1, "github: /workspace/$arg already exists" }
      $code, $out = Invoke-Quiet gh repo clone "$owner/$arg" $dest
      if ($code -eq 0) { return 0, "Cloned $owner/$arg into /workspace/$arg" } else { return 1, $out }
    }
    'push' {
      if ($arg -notmatch '^[A-Za-z0-9._ /-]{1,200}$' -or $arg -match '(^|/)\.\.?(/|$)') { return 2, "github: '$arg' is not a project folder" }
      $dir = [IO.Path]::GetFullPath((Join-Path $ws ($arg -replace '/', '\')))
      if (-not $dir.StartsWith("$ws\") -or -not (Test-Path "$dir\.git")) { return 2, "github: /workspace/$arg is not a git project" }
      $remote = git -C $dir remote get-url origin 2>$null
      if ($remote -and (Test-Blocked $remote)) { return 1, 'github: that repo is off-limits here.' }
      if ($remote -and $remote -notmatch "github\.com[:/]$owner/") { return 1, "github: origin points outside $owner's account ($remote)" }
      if (-not $remote) {
        $name = (Split-Path $dir -Leaf) -replace '[^A-Za-z0-9._-]', '-'
        $code, $out = Invoke-Quiet gh repo create "$owner/$name" --private --source $dir --remote origin --push
        if ($code -eq 0) { return 0, "Created private repo github.com/$owner/$name and pushed." } else { return 1, $out }
      }
      $code, $out = Invoke-Quiet git -C $dir push -u origin HEAD
      if ($code -eq 0) { return 0, "Pushed to $remote" } else { return 1, $out }
    }
    default { return 2, "github: unknown request '$verb'" }
  }
}

while ($true) {
  if ((Test-Path $file) -and (Get-Item $file).Length -gt 0) {
    $urls = Get-Content $file
    Clear-Content $file
    foreach ($u in $urls) {
      # The file is written from inside the container: open plain localhost links only, nothing else.
      if ($u -match '^https?://localhost(:\d{1,5})?(/[^\s"<>]*)?$') {
        if (Test-Path $chrome) { Start-Process $chrome $u } else { Start-Process $u }
      }
    }
  }
  foreach ($req in Get-ChildItem $requests -Filter '*.req' -ErrorAction SilentlyContinue) {
    $id = $req.BaseName
    $line = Get-Content $req.FullName -Raw
    Remove-Item $req.FullName -Force
    if ($id -notmatch '^[0-9]+-[0-9]+$') { continue }
    try { $code, $text = Invoke-GitHubRequest $line } catch { $code, $text = 1, "github: $($_.Exception.Message)" }
    # Plain UTF-8, no byte-order mark, no trailing CRLF: read by sh in the container.
    [IO.File]::WriteAllText("$results\$id.out", "$text`n", (New-Object Text.UTF8Encoding $false))
    [IO.File]::WriteAllText("$results\$id.done", "$code")
  }
  Start-Sleep -Milliseconds 700
}
