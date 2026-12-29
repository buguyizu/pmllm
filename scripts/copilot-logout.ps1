$localCopilot = Join-Path $PSScriptRoot "..\node_modules\.bin\copilot.cmd"
$copilotCli = Get-Item $localCopilot -ErrorAction SilentlyContinue

if (-not $copilotCli) {
    $copilotCli = Get-Command copilot -ErrorAction SilentlyContinue
}

if (-not $copilotCli) {
    Write-Error "GitHub Copilot CLI was not found. Run pnpm install in the project directory."
    exit 1
}

Write-Host "Copilot interactive logout:"
Write-Host "1. Enter /logout"
Write-Host "2. Enter /exit"

if ($copilotCli.Source) {
    & $copilotCli.Source
} else {
    & $copilotCli.FullName
}
