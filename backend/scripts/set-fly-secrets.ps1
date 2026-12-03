# Push backend/.env to Fly secrets for app daira-api without printing any value.
param([string]$App = 'daira-api', [string]$EnvFile = "$PSScriptRoot\..\.env")
if (-not (Test-Path $EnvFile)) { Write-Error "Missing $EnvFile (copy .env.example)"; exit 1 }
$lines = Get-Content $EnvFile | Where-Object { $_ -match '^\s*[A-Z_]+=.+' -and $_ -notmatch '^\s*#' }
if (-not $lines) { Write-Error 'No NAME=value lines with values in .env'; exit 1 }
$names = $lines | ForEach-Object { ($_ -split '=', 2)[0].Trim() }
$lines | flyctl secrets import -a $App --stage
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Output ("Staged secrets (names only): " + ($names -join ', ') + ". They apply on the next deploy.")
