$localCopilot = Join-Path $PSScriptRoot "..\node_modules\.bin\copilot.cmd"
if (Test-Path $localCopilot) {
    & $localCopilot login --web-flow
    exit $LASTEXITCODE
}

$installedCommand = Get-Command copilot -ErrorAction SilentlyContinue
if ($installedCommand) {
    & $installedCommand.Source login --web-flow
    exit $LASTEXITCODE
}

Write-Error "GitHub Copilot CLI was not found. Run pnpm install in the project directory."
exit 1
