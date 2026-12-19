# Builds the Microsoft Store package (MSIX) from the release executable that
# `pnpm app:build` (or tauri-action) already compiled. ADR 0007.
#
#   pwsh scripts/build-msix.ps1                      # Store package, identity from store/identity.json
#   pwsh scripts/build-msix.ps1 -Test -Out test.msix # test identity, for the CI install check
#
# The Store package is unsigned on purpose: Partner Center signs it after
# certification. Only the test package gets a throwaway signature in CI.
param(
  [switch]$Test,
  [string]$Out = ""
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$tauri = Join-Path $root "src-tauri"

$version = (Get-Content (Join-Path $tauri "tauri.conf.json") -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "Unexpected version '$version' in tauri.conf.json" }
# The Store reserves the fourth number; it must be 0.
$msixVersion = "$version.0"

if ($Test) {
  $identity = @{ name = "IMUNIXX.Test"; publisher = "CN=IMUNIXX Test"; publisherDisplayName = "IMUNIXX (teste)" }
} else {
  # The Store package must carry the seller's license key (ADR 0010).
  node (Join-Path $PSScriptRoot "check-license-key.mjs")
  if ($LASTEXITCODE -ne 0) { throw "No seller license key: the Store package is not built (docs/LICENCAS.md)." }
  $identity = Get-Content (Join-Path $tauri "store/identity.json") -Raw | ConvertFrom-Json
  foreach ($k in "name", "publisher", "publisherDisplayName") {
    if ([string]::IsNullOrWhiteSpace($identity.$k)) {
      throw "store/identity.json has no '$k' yet. Copy it from Partner Center (docs/STORE.md)."
    }
  }
}
if (-not $Out) { $Out = Join-Path $root "IMUNIXX_${version}_x64.msix" }

# Windows SDK tools (present on GitHub's Windows runners and with Visual Studio).
$makeappx = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\makeappx.exe" -ErrorAction SilentlyContinue |
  Sort-Object FullName -Descending | Select-Object -First 1
if (-not $makeappx) { throw "makeappx.exe not found. Install the Windows 10/11 SDK." }

$exe = Join-Path $tauri "target/release/creatordoc.exe"
if (-not (Test-Path $exe)) { throw "Release executable not found at $exe. Run 'pnpm app:build' first." }

$stage = Join-Path ([System.IO.Path]::GetTempPath()) ("creatordoc-msix-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path (Join-Path $stage "Assets") | Out-Null
try {
  Copy-Item $exe (Join-Path $stage "IMUNIXX.exe")
  foreach ($icon in "Square44x44Logo", "Square71x71Logo", "Square150x150Logo", "StoreLogo") {
    Copy-Item (Join-Path $tauri "icons/$icon.png") (Join-Path $stage "Assets/$icon.png")
  }
  $escape = { param($s) [System.Security.SecurityElement]::Escape($s) }
  $manifest = (Get-Content (Join-Path $tauri "store/AppxManifest.xml") -Raw -Encoding UTF8).
    Replace("{{NAME}}", (& $escape $identity.name)).
    Replace("{{PUBLISHER}}", (& $escape $identity.publisher)).
    Replace("{{PUBLISHER_DISPLAY_NAME}}", (& $escape $identity.publisherDisplayName)).
    Replace("{{VERSION}}", $msixVersion)
  if ($manifest -match "\{\{") { throw "AppxManifest.xml still has an unfilled field." }
  [System.IO.File]::WriteAllText((Join-Path $stage "AppxManifest.xml"), $manifest, (New-Object System.Text.UTF8Encoding($false)))

  if (Test-Path $Out) { Remove-Item $Out }
  & $makeappx.FullName pack /o /d $stage /p $Out
  if ($LASTEXITCODE -ne 0) { throw "makeappx failed ($LASTEXITCODE)" }
  Write-Host "MSIX $msixVersion ($($identity.name)) written to $Out"
} finally {
  Remove-Item -Recurse -Force $stage -ErrorAction SilentlyContinue
}
