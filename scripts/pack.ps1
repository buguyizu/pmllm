param(
    [string]$OutputDirectory = "."
)

$ErrorActionPreference = "Stop"
$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$outputPath = if ([System.IO.Path]::IsPathRooted($OutputDirectory)) {
    $OutputDirectory
} else {
    Join-Path $projectRoot.Path $OutputDirectory
}

New-Item -ItemType Directory -Path $outputPath -Force | Out-Null

$zipName = "pmllm-{0}.zip" -f (Get-Date -Format "yyyyMMdd-HHmmss")
$zipPath = Join-Path $outputPath $zipName

if (Test-Path $zipPath) {
    Remove-Item -LiteralPath $zipPath -Force
}

$excludeNames = @(
    "node_modules",
    "dist",
    ".git",
    ".github",
    ".copilot",
    ".env",
    "*.log",
    "*.zip"
)

$sourceItems = Get-ChildItem -LiteralPath $projectRoot.Path -Force |
    Where-Object {
        $item = $_
        -not ($excludeNames | Where-Object {
            if ($_ -like "*`**") {
                $item.Name -like $_
            } else {
                $item.Name -eq $_
            }
        })
    }

$tempDirectory = Join-Path ([System.IO.Path]::GetTempPath()) ("pmllm-pack-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $tempDirectory | Out-Null

try {
    foreach ($item in $sourceItems) {
        Copy-Item -LiteralPath $item.FullName -Destination $tempDirectory -Recurse -Force
    }
    Compress-Archive -Path (Join-Path $tempDirectory "*") -DestinationPath $zipPath -CompressionLevel Optimal
}
finally {
    Remove-Item -LiteralPath $tempDirectory -Recurse -Force
}

Write-Output "ZIP=$zipPath"
