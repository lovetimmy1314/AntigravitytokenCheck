$ErrorActionPreference = "Stop"

$SourceDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$TargetDir = Join-Path $HOME ".gemini\config\plugins\context-monitor"

Write-Host "Installing Antigravity Context Monitor to: $TargetDir" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js (>= 18) is required. Please install Node.js first."
}

$NodeVersionRaw = (node -v).Trim()
$NodeMajor = [int](($NodeVersionRaw -replace '^v', '').Split('.')[0])
if ($NodeMajor -lt 18) {
    throw "Node.js >= 18 is required, but detected $NodeVersionRaw. Please upgrade Node.js."
}

New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $TargetDir "src"), (Join-Path $TargetDir "assets"), (Join-Path $TargetDir "dist") -Force | Out-Null

foreach ($f in @("plugin.json", "mcp_config.json", "package.json", "package-lock.json", "server.mjs", "build.mjs", "README.md", "README.zh-CN.md", "LICENSE")) {
    $srcFile = Join-Path $SourceDir $f
    if (Test-Path $srcFile) {
        Copy-Item -Path $srcFile -Destination (Join-Path $TargetDir $f) -Force
    }
}

Copy-Item -Path (Join-Path $SourceDir "src\*") -Destination (Join-Path $TargetDir "src") -Recurse -Force
Copy-Item -Path (Join-Path $SourceDir "assets\*") -Destination (Join-Path $TargetDir "assets") -Recurse -Force
if (Test-Path (Join-Path $SourceDir "dist\*")) {
    Copy-Item -Path (Join-Path $SourceDir "dist\*") -Destination (Join-Path $TargetDir "dist") -Recurse -Force
}

Push-Location $TargetDir
try {
    Write-Host "Installing npm dependencies..." -ForegroundColor Cyan
    if (Test-Path (Join-Path $TargetDir "package-lock.json")) {
        npm ci --no-audit --no-fund
    } else {
        npm install --no-audit --no-fund
    }
    Write-Host "Building dist/app.html..." -ForegroundColor Cyan
    npm run build
} finally {
    Pop-Location
}

Write-Host "`nDone! Open Antigravity and click '+' in the right side pane -> 'Context Monitor'." -ForegroundColor Green
