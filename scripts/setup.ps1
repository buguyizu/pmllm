param(
    [switch]$SuppressKeyOutput
)

$ErrorActionPreference = "Stop"
$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$envPath = Join-Path $projectRoot.Path ".env"
$examplePath = Join-Path $projectRoot.Path ".env.example"

if (Test-Path $envPath) {
    $content = Get-Content -LiteralPath $envPath
    $keyLine = $content | Where-Object { $_ -match '^LOCAL_API_KEY=' } | Select-Object -First 1

    if ($keyLine -and $keyLine -notmatch '^LOCAL_API_KEY=$|^LOCAL_API_KEY=replace-with') {
        Write-Host "Local configuration already exists."
        exit 0
    }
}

if (-not (Test-Path $examplePath)) {
    throw ".env.example was not found."
}

$randomBytes = New-Object byte[] 32
$random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try {
    $random.GetBytes($randomBytes)
} finally {
    $random.Dispose()
}
$newKey = "sk-local-" + ([System.BitConverter]::ToString($randomBytes)).Replace("-", "").ToLowerInvariant()

$lines = Get-Content -LiteralPath $examplePath
$foundKey = $false
$updatedLines = foreach ($line in $lines) {
    if ($line -match '^LOCAL_API_KEY=') {
        "LOCAL_API_KEY=$newKey"
        $foundKey = $true
    } else {
        $line
    }
}

if (-not $foundKey) {
    $updatedLines += "LOCAL_API_KEY=$newKey"
}

[System.IO.File]::WriteAllLines($envPath, $updatedLines, [System.Text.UTF8Encoding]::new($false))

if ($SuppressKeyOutput) {
    Write-Host "Local API Key generated."
} else {
    Write-Host ""
    Write-Host "Local API Key generated:"
    Write-Host $newKey
    Write-Host ""
    Write-Host "Configure this key as the API Key in your Agent."
}
