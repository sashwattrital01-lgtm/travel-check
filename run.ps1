param([int]$Port=8000)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    uv sync --frozen --no-dev
    if ($LASTEXITCODE) { throw 'Python dependency installation failed.' }
    npm.cmd --prefix web ci --ignore-scripts --no-fund --no-audit
    if ($LASTEXITCODE) { throw 'Browser dependency installation failed.' }
    npm.cmd --prefix web run build
    if ($LASTEXITCODE) { throw 'Browser build failed.' }
    uv run --no-sync uvicorn api:app --host 127.0.0.1 --port $Port
} finally {
    Pop-Location
}
