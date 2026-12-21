$ErrorActionPreference = "Stop"
Push-Location $PSScriptRoot
try {
    $workerName = $env:QUEUE_UP_WORKER_NAME
    if (!$workerName -and (Test-Path ".wrangler/worker-name.txt")) {
        $workerName = (Get-Content -Raw ".wrangler/worker-name.txt").Trim()
    }
    if ($workerName -cnotmatch '^[a-z0-9][a-z0-9-]*$') { throw "Set QUEUE_UP_WORKER_NAME before deploying." }
    $dir = ".wrangler/preview/app"
    $files = @(
        "index.html", "styles.css", "icon.svg", "commute.webp", "manifest.webmanifest",
        "service-worker.js", "app.js", "sync.js", "stories.json", "interview.js", "interviews.json",
        "runner.js", "micropython.mjs", "micropython-settrace.wasm", "micropython-LICENSE.txt"
    )
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    foreach ($file in $files) {
        Copy-Item -LiteralPath "../../backend/internal/http/static/$file" -Destination $dir
    }
    Copy-Item -LiteralPath "widget.html" -Destination $dir
    $assets = Get-ChildItem .wrangler/preview -Recurse -File -Force
    if ($assets.Count -ne ($files.Count + 1)) { throw "Unexpected files in preview directory." }
    $secret = ".wrangler/credentials.json"
    if (!(Test-Path $secret)) {
        $keys = @{ACCESS_CODE = [guid]::NewGuid().ToString("N"); SESSION_KEY = [guid]::NewGuid().ToString("N")}
        $keys | ConvertTo-Json | Set-Content -Encoding ascii $secret
        $keys.ACCESS_CODE | Set-Content -Encoding ascii .wrangler/iphone-code.txt
    }
    $env:WRANGLER_HIDE_BANNER = "true"
    npx --yes wrangler@4.176.0 deploy --name $workerName --secrets-file $secret
    if ($LASTEXITCODE) { throw "Deployment failed." }
} finally {
    Pop-Location
}
