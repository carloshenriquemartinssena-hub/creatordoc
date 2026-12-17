# Starts the release build of CreatorDoc with WebView2's DevTools port open,
# runs scripts/e2e-windows.mjs against the real window, then checks that the
# app is still running and that its log reports no crash. Used in CI after
# `pnpm app:build`.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root "src-tauri/target/release/creatordoc.exe"

$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=9222"
$app = Start-Process $exe -PassThru

$ready = $false
for ($i = 0; $i -lt 60 -and -not $ready; $i++) {
  try { Invoke-RestMethod "http://127.0.0.1:9222/json/version" | Out-Null; $ready = $true } catch { Start-Sleep -Seconds 1 }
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
