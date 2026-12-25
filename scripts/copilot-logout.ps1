$copilotCli = Get-Command copilot -ErrorAction SilentlyContinue

if (-not $copilotCli) {
    $npmPrefix = npm prefix -g
    $copilotCli = Get-Item (Join-Path $npmPrefix "copilot.cmd") -ErrorAction SilentlyContinue
}

if (-not $copilotCli) {
    Write-Error "GitHub Copilot CLI was not found."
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
