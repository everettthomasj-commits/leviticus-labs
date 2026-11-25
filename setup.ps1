# Leviticus Labs installer for Windows. In PowerShell:
#   irm https://raw.githubusercontent.com/everettthomasj-commits/leviticus-labs/main/setup.ps1 | iex
# Safe to run again (it updates). Installs what is missing (Git, Node.js, GitHub CLI, Docker Desktop), puts
# Leviticus Labs in %USERPROFILE%\leviticus-labs, builds it, adds a Start menu + Desktop shortcut, opens it.
$ErrorActionPreference = 'Stop'
$repoUrl = 'https://github.com/everettthomasj-commits/leviticus-labs.git'
$dir = "$env:USERPROFILE\leviticus-labs"
function Say($m) { Write-Host "`n==> $m" -ForegroundColor Cyan }
function Refresh-Path { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') }
function Install-IfMissing($command, $id, $name) {
  if (Get-Command $command -ErrorAction SilentlyContinue) { return }
  Say "Installing $name"
  winget install --id $id -e --silent --accept-source-agreements --accept-package-agreements | Out-Host
  Refresh-Path
}

# 1. Tools
Install-IfMissing git Git.Git 'Git'
Install-IfMissing node OpenJS.NodeJS.LTS 'Node.js'
Install-IfMissing gh GitHub.cli 'GitHub CLI'
$dockerExe = "$env:ProgramFiles\Docker\Docker\Docker Desktop.exe"
if (-not (Test-Path $dockerExe)) {
  Say 'Installing Docker Desktop (the biggest download)'
  winget install --id Docker.DockerDesktop -e --silent --accept-source-agreements --accept-package-agreements | Out-Host
  Write-Host "`nDocker Desktop is installed. Restart your PC, open Docker Desktop once and accept its terms," -ForegroundColor Yellow
  Write-Host "then run the same install command again to finish." -ForegroundColor Yellow
  return
}

# 2. Docker running, and starting with Windows from now on (so Leviticus Labs opens instantly)
docker info *> $null
if ($LASTEXITCODE -ne 0) {
  Say 'Starting Docker Desktop'
  Start-Process $dockerExe
  $deadline = (Get-Date).AddMinutes(4)
  do { Start-Sleep 3; docker info *> $null } until ($LASTEXITCODE -eq 0 -or (Get-Date) -gt $deadline)
  if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop did not start. Open it once (accept its terms), then run the install command again.' }
}
$store = "$env:APPDATA\Docker\settings-store.json"
if (Test-Path $store) { $j = Get-Content $store -Raw | ConvertFrom-Json; $j | Add-Member AutoStart $true -Force; $j | ConvertTo-Json -Depth 20 | Set-Content $store -Encoding utf8 }
Set-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' 'Docker Desktop' "`"$dockerExe`" -Autostart"

# 3. The code
if (Test-Path "$dir\.git") { Say 'Updating Leviticus Labs'; git -C $dir pull -q }
else { Say 'Downloading Leviticus Labs'; git clone -q $repoUrl $dir }

# 4. The desktop window (Electron). npm blocks Electron's own download step, so it is run directly.
Say 'Installing the desktop window'
Push-Location "$dir\app"
npm install --no-audit --no-fund | Out-Host
node node_modules\electron\install.js
Pop-Location

# 5. Harness in Docker: build the tools image and the container (first time: 5-15 minutes), then the skin.
Say 'Building Leviticus Labs (first time takes a while)'
$sh = "$env:ProgramFiles\Git\bin\sh.exe"
& $sh "$dir/container.sh"
if ($LASTEXITCODE -ne 0) { throw 'Building the container failed (see above).' }
$deadline = (Get-Date).AddMinutes(5)
do { Start-Sleep 3; curl.exe -s -o NUL --max-time 2 http://localhost:3080/ } until ($LASTEXITCODE -eq 0 -or (Get-Date) -gt $deadline)
& $sh "$dir/install.sh"

# 6. Shortcuts, GitHub (optional), open it
powershell -NoProfile -ExecutionPolicy Bypass -File "$dir\make-shortcut.ps1" | Out-Null # .ps1 files may be blocked by default
gh auth status *> $null
if ($LASTEXITCODE -ne 0) {
  $answer = Read-Host "`nConnect your GitHub so Leviticus Labs can save your projects there? (y/n)"
  if ($answer -match '^y') { gh auth login --web --git-protocol https }
}
Say 'Opening Leviticus Labs'
$lnk = (New-Object -ComObject WScript.Shell).CreateShortcut("$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Leviticus Labs.lnk")
Start-Process $lnk.TargetPath $lnk.Arguments -WorkingDirectory $lnk.WorkingDirectory

Write-Host "`nDone. Last step, in the app: click the project name at the top > Settings > Models, and paste" -ForegroundColor Green
Write-Host "  - an OpenRouter key (openrouter.ai, add a few dollars of credit) for Kimi, Qwen, GLM, Opus, GPT, Gemini..." -ForegroundColor Green
Write-Host "  - and/or a DeepSeek key (platform.deepseek.com) for the DeepSeek models." -ForegroundColor Green
Write-Host "Find it any time in the Start menu or on your Desktop: Leviticus Labs." -ForegroundColor Green
