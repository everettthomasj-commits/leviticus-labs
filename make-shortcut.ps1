# Points the "Leviticus Labs" shortcuts (Start menu, Desktop, taskbar pins) at the desktop app in app\
# (Electron; first time: cd app; npm install; node node_modules/electron/install.js). Run after changes here.
# The shortcuts carry the app's taskbar ID (app.setAppUserModelId in app\main.js), so the open window sits on
# the pinned icon instead of a second taskbar button.
$id = 'LeviticusLabs.App'
$exe = "$PSScriptRoot\app\node_modules\electron\dist\electron.exe"
if (-not (Test-Path $exe)) { throw "Electron is not installed in $PSScriptRoot\app" }
Add-Type -Path "$PSScriptRoot\Aumid.cs"
$shell = New-Object -ComObject WScript.Shell
function Set-AppShortcut($lnk) {
  $s = $shell.CreateShortcut($lnk)
  $s.TargetPath = $exe
  $s.Arguments = "`"$PSScriptRoot\app`""
  $s.WorkingDirectory = "$PSScriptRoot\app"
  $s.IconLocation = "$PSScriptRoot\app.ico,0"
  $s.Description = 'Leviticus Labs'
  $s.Save()
  [Aumid]::SetOnShortcut($lnk, $id)
  "Updated $lnk"
}
Set-AppShortcut "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Leviticus Labs.lnk"
$desk = "$([Environment]::GetFolderPath('Desktop'))\Leviticus Labs.lnk"
if (Test-Path $desk) { Set-AppShortcut $desk }
# Taskbar pins are copies of the shortcut: update the ones that point at this app (old launcher or new).
Get-ChildItem "$env:APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar" -Filter '*.lnk' |
  Where-Object { $c = $shell.CreateShortcut($_.FullName); $c.Arguments -like '*launch.vbs*' -or $c.TargetPath -like '*harness\app\*' } |
  ForEach-Object { Set-AppShortcut $_.FullName }
