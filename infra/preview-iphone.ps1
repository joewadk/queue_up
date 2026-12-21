# Serve a snapshot of the practice pack exclusively on the current tailnet.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root "backend/internal/http/static"
$state = tailscale status --json | ConvertFrom-Json
if ($state.BackendState -ne "Running") {
    throw "Sign in to Tailscale on this PC and your iPhone, then run this script again."
}
$existing = tailscale serve status --json | ConvertFrom-Json
if ($existing.TCP.'443' -or $existing.AllowFunnel) {
    throw "There is already a Serve or Funnel configuration. Check tailscale serve status before sharing."
}
$files = @(
    "index.html", "styles.css", "icon.svg", "commute.webp", "manifest.webmanifest",
    "service-worker.js", "app.js", "stories.json", "interview.js", "interviews.json",
    "runner.js", "micropython.mjs", "micropython-settrace.wasm", "micropython-LICENSE.txt"
)
$folder = Join-Path ([System.IO.Path]::GetTempPath()) ("queue-up-" + [guid]::NewGuid())
$destination = Join-Path $folder "app"
New-Item -ItemType Directory -Path $destination | Out-Null
foreach ($file in $files) {
    Copy-Item -LiteralPath (Join-Path $source $file) -Destination $destination
}
$domain = $state.Self.DNSName.TrimEnd(".")
Write-Host "Once Serve is ready, open https://$domain/app/ in Safari. Ctrl+C stops sharing."
tailscale serve --https=443 $folder
if ($LASTEXITCODE -ne 0) { throw "Tailscale Serve failed. Check HTTPS access and administrator privileges." }
