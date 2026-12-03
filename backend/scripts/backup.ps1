# Pull the newest PocketBase backup off the Fly machine into backend/backups/.
# PocketBase writes a zip of pb_data every day at 03:00 UTC (keeps 7) — see
# migration 1790000001. This copies the latest one to your PC so a lost
# volume is not a lost cooperative. Requires: flyctl logged in.
param([string]$App = 'daira-api')
$ErrorActionPreference = 'Stop'
$dest = Join-Path $PSScriptRoot '..\backups'
New-Item -ItemType Directory -Force -Path $dest | Out-Null
# the machine auto-stops when idle: one request through the proxy wakes it
try { Invoke-WebRequest -UseBasicParsing "https://$App.fly.dev/health" -TimeoutSec 30 | Out-Null } catch { }
$latest = (flyctl ssh console -a $App -C "sh -c 'ls -1t /pb/pb_data/backups/*.zip 2>/dev/null | head -1'" | Out-String).Trim()
if (-not $latest) { Write-Error 'No backup zip on the machine yet (first one runs at 03:00 UTC; or create one now in the admin UI: /_/ → Settings → Backups).'; exit 1 }
$file = Join-Path $dest (Split-Path $latest -Leaf)
flyctl ssh sftp get -a $App $latest $file
Write-Output "Saved $file"
