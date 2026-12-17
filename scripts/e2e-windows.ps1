# Builds CreatorDoc with WebView2's DevTools port open, starts it,
# runs scripts/e2e-windows.mjs against the real window, then checks that the
# app is still running and that its log reports no crash. Used in CI after
# `pnpm app:build`.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root "src-tauri/target/release/creatordoc.exe"

# A test build of the same app whose WebView2 opens a DevTools port. The flags
# Tauri passes by default on Windows are kept. Runs after the Store package
# was made from the release executable, since this replaces it.
$conf = Get-Content (Join-Path $root "src-tauri/tauri.conf.json") -Raw | ConvertFrom-Json
$window = $conf.app.windows[0]
$window | Add-Member -NotePropertyName additionalBrowserArgs -Force -NotePropertyValue `
  "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --remote-debugging-port=9222"
$testConf = Join-Path $env:RUNNER_TEMP "tauri.e2e.conf.json"
@{ app = @{ windows = @($window) } } | ConvertTo-Json -Depth 10 | Set-Content $testConf -Encoding utf8
$env:CREATORDOC_DEV_FEATURES = "0"
pnpm tauri build --no-bundle --config $testConf
if ($LASTEXITCODE -ne 0) { throw "test build failed" }

$app = Start-Process $exe -PassThru

$ready = $false
for ($i = 0; $i -lt 60 -and -not $ready; $i++) {
  try { Invoke-RestMethod "http://127.0.0.1:9222/json/version" -TimeoutSec 2 | Out-Null; $ready = $true } catch { Start-Sleep -Seconds 1 }
}
if (-not $ready) { throw "WebView2 DevTools port did not open (app exited: $($app.HasExited))" }

$env:PW_DIR = Join-Path $env:RUNNER_TEMP "pw"
npm install --silent --no-audit --no-fund --prefix $env:PW_DIR playwright-core | Out-Null
node (Join-Path $root "scripts/e2e-windows.mjs") "http://127.0.0.1:9222"
$walkthrough = $LASTEXITCODE
Start-Sleep -Seconds 3

$log = Join-Path $env:LOCALAPPDATA "app.creatordoc.desktop\logs\CreatorDoc.log"
Write-Host "--- CreatorDoc.log"
if (Test-Path $log) { Get-Content $log | Write-Host }

$failures = @()
if ($app.HasExited) { $failures += "the app closed by itself (exit code $($app.ExitCode))" }
if ($walkthrough -ne 0) { $failures += "the walkthrough failed (exit code $walkthrough)" }
if ((Test-Path $log) -and (Select-String -Path $log -Pattern "crash:" -Quiet)) { $failures += "the log reports a crash" }
if (-not $app.HasExited) { Stop-Process -Id $app.Id -Force }

if ($failures) { throw ("Walkthrough check failed: " + ($failures -join "; ")) }
Write-Host "Walkthrough passed: profile filled, modules opened, idea and content created, app still running."
