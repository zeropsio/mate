# Installs the Zerops Mate Connector, which lets your Mate use this Windows PC as far as you allow. Mate
# shows the whole line to paste in PowerShell, with what you chose there at its end:
#   $MateLine = '<project>', '<host>', '<files|programs>', '<Mate>', '<code>', 'for=<this-work|always>'; irm https://mate.zerops.io/computer.ps1 | iex
# A Mate that is not updated yet shows a line that passes the same words as arguments.
#
# It starts the connector, which asks your Mate to let this PC in: Mate shows it with the same code as
# here, and you say there that it is the same. The connector carries its own way into your project, so nothing else
# is installed and this PC's network stays as it is. With "files" your Mate can only exchange files with
# this PC, in one folder. What you allow is said here last, before Enter connects it; it is no lock on your
# files or accounts, so allow it only to a Mate you trust.
if ($args) { $MateLine = $args }
# A block of its own keeps these variables and functions out of the person's PowerShell window.
& {
[string]$Project, [string]$Mate, [string]$Level, [string]$Who, [string]$Code, [string]$Lends = $MateLine
if (-not $Mate) { $Mate = 'zcp' }
$ErrorActionPreference = 'Stop'
# From where Zerops' downloads are, not from the Mate: what holds a Mate to what you allow is never the Mate's.
$releases = if ($env:MATE_FROM -match '^http://(localhost|127\.0\.0\.1):') { "$env:MATE_FROM/computer/releases" } else { 'https://get.zerops.io/mate-connector/releases' }
# What the connector runs on, its own and checked against the digests below: nodejs.org/dist/v24.24.0/SHASUMS256.txt.
$nodeVersion = '24.24.0'

# Windows PowerShell takes anything a program says on its error stream for a failure of the script.
function Invoke-Program([scriptblock]$Do) {
  $before = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { & $Do } finally { $ErrorActionPreference = $before }
}
function Get-Digest([string]$File) {
  [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($File))).Replace('-', '')
}
function Test-Program([string]$Name) { [bool](Get-Command $Name -ErrorAction SilentlyContinue) }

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
  if ((Get-Digest $zip) -ne $sum) { throw 'The download is damaged. Paste the line again.' }
  & (Join-Path $env:SystemRoot 'System32\tar.exe') -xf $zip -C $Work
  if (Test-Path $folder) { Remove-Item -Recurse -Force $folder }
  Move-Item (Join-Path $Work "node-v$nodeVersion-$build") $folder
  $node
}

if (-not $Project) { throw 'The end of the line is missing. Copy it again from your Mate.' }
if (-not (Test-Program ssh)) { throw 'This PC has no ssh. In Settings, under Optional features, add OpenSSH Client, then paste the line again.' }
Write-Host 'Setting up the Zerops Mate Connector. Connect this PC only to a Mate you trust.'
# Beside where it goes: Windows moves no folder to another drive.
$work = Join-Path $HOME ".zerops-mate\new-$([guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory -Force $work | Out-Null
try {
  $node = Get-Node $work
  $program = Join-Path $work 'program.mjs'
  $said = ''
  try {
    # The live version, whole: latest.json names it with its digest.
    $named = Join-Path $work 'latest.json'
    Invoke-WebRequest -UseBasicParsing "$releases/latest/download/latest.json" -OutFile $named
    $latest = Get-Content -Raw $named | ConvertFrom-Json
    Invoke-WebRequest -UseBasicParsing "$releases/download/v$($latest.version)/program.mjs" -OutFile $program
    if ((Get-Digest $program) -eq $latest.program) { $said = (Invoke-Program { & $node $program check 2>$null }) -join '' }
  } catch { }
  if ($said -ne 'zerops-mate-connector') { throw 'The Zerops Mate Connector could not be downloaded from get.zerops.io. Nothing changed. Paste the line again in a few minutes.' }
  # Windows PowerShell drops an empty word, so one that is not there is not passed.
  $words = @($Project, $Mate)
  if ($Level) { $words += $Level; if ($Who) { $words += $Who } }
  if ($Code) { $words += $Code }
  if ($Lends) { $words += $Lends }
  # It says itself why nothing was set up; its exit code stays in $LASTEXITCODE.
  Invoke-Program { & $node $program connect @words }
} finally {
  Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
}
}
