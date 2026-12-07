$ErrorActionPreference = 'Stop'

$factoryRoot = $PSScriptRoot
$pipeline = Join-Path $factoryRoot 'auto_pipeline.py'
$python = Get-Command python -ErrorAction Stop

if (-not (Test-Path -LiteralPath $pipeline -PathType Leaf)) {
	throw "Auto-pipeline script not found: $pipeline"
}

if (-not $env:ONE_WORLD_GAME_ROOT) {
	$env:ONE_WORLD_GAME_ROOT = 'C:\Users\acer\Documents\lagos-open-world'
}

Write-Host "Starting ONE WORLD asset watcher."
Write-Host "Factory: $factoryRoot"
Write-Host "Game: $env:ONE_WORLD_GAME_ROOT"
Write-Host "Press Ctrl+C to stop."

& $python.Source $pipeline --watch
if ($LASTEXITCODE -ne 0) {
	throw "Asset watcher exited with code $LASTEXITCODE."
}
