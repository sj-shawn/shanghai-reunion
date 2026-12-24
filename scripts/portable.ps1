[CmdletBinding()]
param(
    [string]$NodePath = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source,
    [string]$ArchiveName = '真人寻踪-全上海版-Windows-x64.zip'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$outDir = Join-Path $root 'release'
$prefix = '真人寻踪-上海站/'

function Get-GameFileHash([string]$FilePath) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($FilePath)
    try { return [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
    finally { $stream.Dispose(); $sha.Dispose() }
}

# This unmodified Node binary matches the license included with this release.
# https://nodejs.org/dist/v25.8.2/SHASUMS256.txt  win-x64/node.exe
$nodeHash = 'F8D22C62786C547DC76B15C744E86C0AC1FE9DC38F2E0610DBAD4D2B223A4544'
if ((Get-GameFileHash $NodePath) -ne $nodeHash) {
    throw 'Supply the verified Windows x64 v25.8.2 node.exe with -NodePath or update the pinned hash and corresponding Node license.'
}
if ([IO.Path]::GetFileName($ArchiveName) -ne $ArchiveName -or -not $ArchiveName.EndsWith('.zip')) {
    throw 'ArchiveName must be a file name ending in .zip'
}
[void][IO.Directory]::CreateDirectory($outDir)
$output = Join-Path $outDir $ArchiveName
if (Test-Path -LiteralPath $output) { throw "File already exists. Specify another -ArchiveName. $output" }

# Ship only the current build entries. Never gather accounts, .data, test fixtures or source files.
$files = [ordered]@{ 'runtime/node.exe' = $NodePath }
function Add-GameResource([string]$Name) {
    $file = (Resolve-Path -LiteralPath (Join-Path $root $Name)).Path
    if (-not $file.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Unexpected resource path' }
    $files[$Name] = $file
}
foreach ($name in @('启动真人寻踪.cmd','局域网联机.cmd','使用说明.txt','dist/server.mjs','dist/client/index.html')) {
    Add-GameResource $name
}
$index = [IO.File]::ReadAllText($files['dist/client/index.html'])
$bundles = [regex]::Matches($index, '/assets/(?:index|places)-[A-Za-z0-9_-]+\.(?:css|js)')
if ($bundles.Count -ne 3) { throw 'Expected application JS, place index JS and CSS. Build first.' }
foreach ($bundle in $bundles) { Add-GameResource ('dist/client' + $bundle.Value) }
foreach ($name in @('overview.json','district.json','street.json','places.json','overview.json.gz','district.json.gz','street.json.gz')) {
    Add-GameResource ('dist/client/atlas/' + $name)
}
foreach ($folder in @('dist/client/art','dist/client/assets','docs/licenses')) {
    foreach ($entry in Get-ChildItem -File -LiteralPath (Join-Path $root $folder)) {
        if ($entry.Extension -in @('.webp','.woff','.woff2','.txt')) {
            Add-GameResource ($folder + '/' + $entry.Name)
        }
    }
}
foreach ($required in @('docs/licenses/Node-v25.8.2.txt','docs/licenses/OpenStreetMap.txt','dist/client/art/districts.webp','dist/client/art/shanghai.webp','dist/client/art/players.webp','dist/client/art/skyline.webp')) {
    if (-not $files.Contains($required)) { throw "Missing $required" }
}

$archive = [IO.Compression.ZipFile]::Open($output,[IO.Compression.ZipArchiveMode]::Create,[Text.Encoding]::UTF8)
try {
    foreach ($name in $files.Keys) {
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $archive, $files[$name], $prefix + $name, [IO.Compression.CompressionLevel]::Optimal)
    }
}
finally { $archive.Dispose() }
Write-Output "$output ($($files.Count) files)"
Write-Output ('SHA256 ' + (Get-GameFileHash $output))
