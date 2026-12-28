# Installs the Zerops Mate Connector, which lets your Mate use this Windows PC as far as you allow. Mate
# shows the whole line to paste in PowerShell, with what you chose there at its end:
#   $MateLine = '<project>', '<host>', '<files|programs>', '<Mate>'; irm https://mate.zerops.io/computer.ps1 | iex
# A Mate that is not updated yet shows a line that passes the same words as arguments.
#
# It gets what is missing (zcli and WireGuard), signs you in to Zerops in your browser, connects this
# PC to your project's VPN, and starts the connector. With "files" your Mate can only exchange files with
# this PC, in one folder. Anything more asks you here first and waits for Enter; it is no lock on your
# files or accounts, so allow it only to a Mate you trust.
if ($args) { $MateLine = $args }
# A block of its own keeps these variables and functions out of the person's PowerShell window.
& {
[string]$Project, [string]$Mate, [string]$Level, [string]$Who = $MateLine
if (-not $Mate) { $Mate = 'zcp' }
$ErrorActionPreference = 'Stop'
# Since this version signing in and a new VPN key are approved in the browser.
$zcliOldest = [version]'1.1.4'
$from = if ($env:MATE_FROM) { $env:MATE_FROM } else { 'https://mate.zerops.io' }
# What the connector runs on, its own and checked against the digests below: nodejs.org/dist/v24.24.0/SHASUMS256.txt.
$nodeVersion = '24.24.0'

# Windows PowerShell takes anything a program says on its error stream for a failure of the script.
function Invoke-Program([scriptblock]$Do) {
  $before = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { & $Do } finally { $ErrorActionPreference = $before }
}
function Test-Program([string]$Name) { [bool](Get-Command $Name -ErrorAction SilentlyContinue) }

# Talks to the Mate over the VPN, which is what lets this PC in; your own ssh keys take no part.
function Invoke-Mate([string[]]$Words) {
  $options = '-F', 'none', '-T', '-n'
  foreach ($option in 'BatchMode=yes', 'StrictHostKeyChecking=no', 'UserKnownHostsFile=NUL', 'IdentityFile=none', 'ConnectTimeout=5', 'LogLevel=ERROR') {
    $options += '-o', $option
  }
  Invoke-Program { & ssh @options "zerops@$Mate.zerops" @Words 2>$null }
}
# Every project's Mate has the same name on its own VPN, so it is asked whose it is.
function Test-Mate {
  $script:answered = (Invoke-Mate 'printenv projectId') -join ''
  $script:answered -eq $Project
}

function Get-Zcli {
  $found = Get-Command zcli -ErrorAction SilentlyContinue
  if ($found -and ((Invoke-Program { & $found.Source version 2>$null }) -join ' ') -match 'v(\d+\.\d+\.\d+)' -and [version]$Matches[1] -ge $zcliOldest) { return $found.Source }
  Write-Host 'Getting zcli...'
  Invoke-RestMethod https://zerops.io/zcli/install.ps1 | Invoke-Expression | Out-Null
  $installed = Join-Path $(if ($env:ZCLI_INSTALL) { $env:ZCLI_INSTALL } else { Join-Path $HOME '.zerops' }) 'bin\zcli.exe'
  if (-not (Test-Path $installed)) { throw 'zcli could not be downloaded. Paste the line again.' }
  $installed
}

function Connect-Project {
  $zcli = Get-Zcli
  $wireguard = Join-Path $env:ProgramFiles 'WireGuard'
  if (-not (Test-Path (Join-Path $wireguard 'wireguard.exe'))) {
    Write-Host 'Getting WireGuard, for the VPN. Windows asks you to allow it.'
    if (Test-Program winget) { Invoke-Program { & winget install --id WireGuard.WireGuard --exact --silent --accept-source-agreements --accept-package-agreements 2>&1 | Out-Null } }
    if (-not (Test-Path (Join-Path $wireguard 'wireguard.exe'))) { throw 'WireGuard could not be installed. Get it from wireguard.com/install, then paste the line again.' }
  }
  $env:Path += ";$wireguard"
  Invoke-Program { & $zcli project list *> $null }
  if ($LASTEXITCODE -ne 0) {
    Write-Host 'Sign in to Zerops in your browser.'
    Invoke-Program { & $zcli login }
    if ($LASTEXITCODE -ne 0) { throw 'You are not signed in yet. Paste the line again.' }
  }
  if ($answered) { Write-Host "This PC is on another project's VPN and can be on one at a time. You are asked before it switches." }
  Write-Host 'Connecting this PC to your project. Windows asks you to allow it, and your browser may open.'
  # Named by the flag: a project saved with "zcli scope" wins over one named without it.
  Invoke-Program { & $zcli vpn up "--project-id=$Project" }
  if ($LASTEXITCODE -ne 0) { throw 'The VPN did not connect. Paste the line again.' }
  for ($try = 0; -not (Test-Mate); $try++) {
    if ($answered) { return }
    if ($try -ge 10) { throw "This project's Mate does not answer. If you kept another project's VPN on, nothing changed. Otherwise check that the Mate runs, then paste the line again." }
    Start-Sleep 1
  }
}

function Get-Node([string]$Work) {
  $arm = $env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64'
  if ($arm) { $build = 'win-arm64'; $sum = 'e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f' } else { $build = 'win-x64'; $sum = '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc' }
  $folder = Join-Path $HOME ".zerops-mate\node-v$nodeVersion"
  $node = Join-Path $folder 'node.exe'
  if (Test-Path $node) { return $node }
  Write-Host 'Getting the Zerops Mate Connector...'
  $ProgressPreference = 'SilentlyContinue'
  $zip = Join-Path $Work 'node.zip'
  Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/v$nodeVersion/node-v$nodeVersion-$build.zip" -OutFile $zip
  $got = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($zip))).Replace('-', '')
  if ($got -ne $sum) { throw 'The download is damaged. Paste the line again.' }
  & (Join-Path $env:SystemRoot 'System32\tar.exe') -xf $zip -C $Work
  if (Test-Path $folder) { Remove-Item -Recurse -Force $folder }
  Move-Item (Join-Path $Work "node-v$nodeVersion-$build") $folder
  $node
}

if (-not $Project) { throw 'The end of the line is missing. Copy it again from your Mate.' }
if (-not (Test-Program ssh)) { throw 'This PC has no ssh. In Settings, under Optional features, add OpenSSH Client, then paste the line again.' }
Write-Host 'Setting up the Zerops Mate Connector. Connect this PC only to a Mate you trust.'
if (-not (Test-Mate)) { Connect-Project }
if ($answered -ne $Project) {
  Write-Host "Nothing changed. This PC stays on the other project's VPN."
  return
}
# Beside where it goes: Windows moves no folder to another drive.
$work = Join-Path $HOME ".zerops-mate\new-$([guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory -Force $work | Out-Null
try {
  $node = Get-Node $work
  # From our own address, not from the Mate: what holds a Mate to what you allow is never the Mate's.
  $program = Join-Path $work 'program.mjs'
  $said = ''
  try {
    Invoke-WebRequest -UseBasicParsing "$from/computer/program.mjs" -OutFile $program
    $said = (Invoke-Program { & $node $program check 2>$null }) -join ''
  } catch { }
  if ($said -ne 'zerops-mate-connector') { throw 'The Zerops Mate Connector could not be downloaded. Nothing changed. Paste the line again.' }
  # Windows PowerShell drops an empty word, so one that is not there is not passed.
  $words = @($Project, $Mate)
  if ($Level) { $words += $Level; if ($Who) { $words += $Who } }
  # It says itself why nothing was set up; its exit code stays in $LASTEXITCODE.
  Invoke-Program { & $node $program connect @words }
} finally {
  Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
}
}
