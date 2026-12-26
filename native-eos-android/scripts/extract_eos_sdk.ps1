# Extracts Epic's proprietary EOS Android AAR from your local Downloads zip into
# android/app/libs/ (gitignored) without committing proprietary binaries to GitHub.
param(
  [string]$ZipPath = 'c:\Users\Ritesh\Downloads\EOS-SDK-Android-61511980-Release-v1.20.1.3.zip',
  [string]$ProjectRoot = (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))
)

$ErrorActionPreference = 'Stop'
if (!(Test-Path $ZipPath)) {
  throw "EOS SDK zip not found at: $ZipPath"
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
try {
  $aarEntry = $zip.GetEntry('SDK/Bin/Android/static-stdc++/aar/eossdk-StaticSTDC-release.aar')
  if (!$aarEntry) { throw 'eossdk-StaticSTDC-release.aar not found inside zip.' }

  $libsDir = Join-Path $ProjectRoot 'android\app\libs'
  New-Item -ItemType Directory -Path $libsDir -Force | Out-Null
  $outAar = Join-Path $libsDir 'eossdk-StaticSTDC-release.aar'
  [System.IO.Compression.ZipFileExtensions]::ExtractToFile($aarEntry, $outAar, $true)
  Write-Host "Extracted: $outAar ($((Get-Item $outAar).Length) bytes)"

  # Extract C/C++ headers required by eos_bridge.cpp into android/app/src/main/cpp/eos-include/
  $incRoot = Join-Path $ProjectRoot 'android\app\src\main\cpp\eos-include'
  New-Item -ItemType Directory -Path $incRoot -Force | Out-Null
  $count = 0
  foreach ($entry in $zip.Entries) {
    if ($entry.FullName -like 'SDK/Include/*' -and !$entry.FullName.EndsWith('/')) {
      $rel = $entry.FullName.Substring('SDK/Include/'.Length)
      $dest = Join-Path $incRoot $rel
      $parent = Split-Path -Parent $dest
      if (!(Test-Path $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
      [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $dest, $true)
      $count++
    }
  }
  Write-Host "Extracted $count EOS headers into: $incRoot"
} finally {
  $zip.Dispose()
}
