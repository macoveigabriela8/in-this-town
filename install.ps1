# in-this-town installer for Windows (PowerShell). One line, no admin rights, no Python, no git, no ffmpeg:
#   & ([scriptblock]::Create((irm https://raw.githubusercontent.com/macoveigabriela8/in-this-town/main/install.ps1))) claude
#   (or ... antigravity   ·   ... both)
# It puts the skill in the AI app's skills folder, brings its own Node if the computer has none (in %USERPROFILE%\.in-this-town),
# then runs the skill's setup (packages, the free voice, a browser if Chrome/Edge is missing) and says ALL SET.
param([string]$App = "both")
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Src = if ($env:IN_THIS_TOWN_SRC) { $env:IN_THIS_TOWN_SRC } else { "https://github.com/macoveigabriela8/in-this-town/archive/refs/heads/main.zip" }
# run from a downloaded or cloned copy (powershell -File install.ps1): install from that copy, no download
if (-not $env:IN_THIS_TOWN_SRC -and $PSScriptRoot -and (Test-Path (Join-Path $PSScriptRoot "town.mjs")) -and (Test-Path (Join-Path $PSScriptRoot "SKILL.md"))) { $Src = $PSScriptRoot }
$Tools = Join-Path $env:USERPROFILE ".in-this-town"
# Claude Code reads skills from %CLAUDE_CONFIG_DIR%\skills when that is set (a second login), else %USERPROFILE%\.claude\skills
$Claude = if ($env:CLAUDE_CONFIG_DIR) { Join-Path $env:CLAUDE_CONFIG_DIR "skills\in-this-town" } else { Join-Path $env:USERPROFILE ".claude\skills\in-this-town" }
# Antigravity has read skills from more than one folder over its versions: the skill is linked into each of them
$Gemini = @(".gemini\antigravity\skills", ".gemini\config\skills", ".gemini\skills") | ForEach-Object { Join-Path $env:USERPROFILE "$_\in-this-town" }
$Targets = switch ($App) { "claude" { @($Claude) } "antigravity" { $Gemini } default { @($Claude) + $Gemini } }
$Main = $Targets[0]
Write-Host "in-this-town: installing into $Main"

# 1. Node: the computer's own if it is 18 or newer, otherwise a private copy (no admin needed)
$Node = $null
$sys = Get-Command node -ErrorAction SilentlyContinue
if ($sys) { try { if ([int](& $sys.Source -p "process.versions.node.split('.')[0]") -ge 18) { $Node = $sys.Source } } catch {} }
$private = Join-Path $Tools "node\node.exe"
if (-not $Node -and (Test-Path $private)) { $Node = $private }
if (-not $Node) {
  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { "arm64" } else { "x64" }
  $ver = "v22.12.0"
  try { $ver = ((Invoke-RestMethod "https://nodejs.org/dist/index.json") | Where-Object { $_.lts } | Select-Object -First 1).version } catch {}
  Write-Host "... this computer has no Node: bringing a private copy ($ver, about 30 MB, one time)"
  $zip = Join-Path $env:TEMP "in-this-town-node.zip"
  Invoke-WebRequest "https://nodejs.org/dist/$ver/node-$ver-win-$arch.zip" -OutFile $zip
  $tmp = Join-Path $env:TEMP "in-this-town-node"
  if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
  Expand-Archive $zip -DestinationPath $tmp
  New-Item -ItemType Directory -Force -Path (Join-Path $Tools "node") | Out-Null
  Copy-Item (Join-Path (Get-ChildItem $tmp | Select-Object -First 1).FullName "*") (Join-Path $Tools "node") -Recurse -Force
  Remove-Item $zip, $tmp -Recurse -Force
  $Node = $private
}
Write-Host "OK Node $(& $Node -v) at $Node"

# 2. The skill's files (a fresh copy; packages and the voice cache are kept when updating)
New-Item -ItemType Directory -Force -Path $Main | Out-Null
$same = (Test-Path $Src -PathType Container) -and ((Resolve-Path $Src).Path.TrimEnd('\') -eq (Resolve-Path $Main).Path.TrimEnd('\'))
if ($same) {
  # already running from the installed folder
} elseif (Test-Path $Src -PathType Container) {
  Get-ChildItem $Src -Force | Where-Object { @("node_modules", ".git", ".cache", ".browser", "town-videos") -notcontains $_.Name } |
    ForEach-Object { Copy-Item $_.FullName $Main -Recurse -Force }
} else {
  $zip = Join-Path $env:TEMP "in-this-town.zip"; $tmp = Join-Path $env:TEMP "in-this-town-src"
  Invoke-WebRequest $Src -OutFile $zip
  if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
  Expand-Archive $zip -DestinationPath $tmp
  Copy-Item (Join-Path (Get-ChildItem $tmp | Select-Object -First 1).FullName "*") $Main -Recurse -Force
  Remove-Item $zip, $tmp -Recurse -Force
}
Write-Host "OK skill files"

# 3. A second app gets its own link to the same folder (a junction: no admin rights needed)
foreach ($t in ($Targets | Select-Object -Skip 1)) {
  New-Item -ItemType Directory -Force -Path (Split-Path $t) | Out-Null
  if (-not (Test-Path $t)) { New-Item -ItemType Junction -Path $t -Target $Main | Out-Null }
  Write-Host "OK also linked for: $t"
}

# 4. Setup: packages, browser, the free voice
$env:PATH = (Split-Path $Node) + ";" + $env:PATH
& $Node (Join-Path $Main "town.mjs") setup
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host ""
Write-Host "Installed. Ask your AI: 'Make me an In this town short' (it will offer 3 story ideas),"
Write-Host "or give it your own: 'In this town, everybody ... except me. Make me a video.'"
