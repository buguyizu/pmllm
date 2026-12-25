$npmPrefix = npm prefix -g
$copilotCommand = Join-Path $npmPrefix "copilot.cmd"

if (Test-Path $copilotCommand) {
    & $copilotCommand login --web-flow
    exit $LASTEXITCODE
}

$installedCommand = Get-Command copilot -ErrorAction SilentlyContinue
if ($installedCommand) {
    & $installedCommand.Source login --web-flow
    exit $LASTEXITCODE
}

Write-Error "GitHub Copilot CLI was not found. Run npm install -g @github/copilot."
exit 1
