# Lets your Zerops Mate use this Windows PC. Your Mate shows the whole line to paste in PowerShell:
#   & ([scriptblock]::Create((irm https://mate.zerops.io/computer.ps1))) <project>
#
# It gets what is missing (zcli and WireGuard), signs you in to Zerops in your browser, connects this
# PC to your project's VPN, and starts your Mate's program, which works in a folder of its own.
param([string]$Project, [string]$Mate = 'zcp')
$ErrorActionPreference = 'Stop'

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
function Test-Mate { ((Invoke-Mate 'printenv projectId') -join '') -eq $Project }

function Get-Zcli {
  # Signing in through the browser came with zcli 1.1.3; an older one is left alone and not used.
  $found = Get-Command zcli -ErrorAction SilentlyContinue
  if ($found -and ((Invoke-Program { & $found.Source version 2>$null }) -join ' ') -match 'v(\d+\.\d+\.\d+)' -and [version]$Matches[1] -ge [version]'1.1.3') { return $found.Source }
  Write-Host 'Getting zcli...'
  Invoke-RestMethod https://zerops.io/zcli/install.ps1 | Invoke-Expression | Out-Null
  Join-Path $HOME '.zerops\bin\zcli.exe'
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
  Write-Host 'Connecting this PC to your project. Windows asks you to allow it.'
  Invoke-Program { & $zcli vpn up $Project }
  if ($LASTEXITCODE -ne 0) { throw 'The VPN did not connect. Paste the line again.' }
  for ($try = 0; -not (Test-Mate); $try++) {
    if ($try -ge 10) { throw 'This PC is on the VPN, but your Mate does not answer. Is it running?' }
    Start-Sleep 1
  }
}

if (-not $Project) { throw 'The end of the line is missing. Copy it again from your Mate.' }
if (-not (Test-Program ssh)) { throw 'This PC has no ssh. In Settings, under Optional features, add OpenSSH Client, then paste the line again.' }
if (-not (Test-Mate)) { Connect-Project }
$setup = (Invoke-Mate 'computer setup windows') -join "`n"
if (-not $setup.Contains('program.mjs')) { throw 'Your Mate is too old for this. Update it in its settings, then paste the line again.' }
& ([scriptblock]::Create($setup))
