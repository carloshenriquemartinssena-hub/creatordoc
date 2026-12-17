# Installs the test MSIX on the CI runner and checks that CreatorDoc really
# starts inside the Store container: the process stays up, the database is
# created in the package's LocalState folder (src-tauri/src/distribution.rs)
# and the log says "store install". Prints a screenshot as base64 between
# markers so it can be read from the job log. Needs an administrator shell and
# runs in Windows PowerShell 5.1 (the Appx cmdlets are not native in pwsh 7).
param([Parameter(Mandatory)][string]$Package)
$ErrorActionPreference = "Stop"

$sdk = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\signtool.exe" |
  Sort-Object FullName -Descending | Select-Object -First 1

# Throwaway certificate whose subject matches the test identity's publisher.
$cert = New-SelfSignedCertificate -Type Custom -Subject "CN=CreatorDoc Test" -KeyUsage DigitalSignature `
  -CertStoreLocation "Cert:\CurrentUser\My" `
  -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.3", "2.5.29.19={text}")
$pfx = Join-Path $env:RUNNER_TEMP "creatordoc-test.pfx"
$pw = ConvertTo-SecureString -String "test" -Force -AsPlainText
Export-PfxCertificate -Cert $cert -FilePath $pfx -Password $pw | Out-Null
& $sdk.FullName sign /fd SHA256 /f $pfx /p test $Package
if ($LASTEXITCODE -ne 0) { throw "signtool failed" }
Import-PfxCertificate -FilePath $pfx -CertStoreLocation "Cert:\LocalMachine\TrustedPeople" -Password $pw | Out-Null

Add-AppxPackage -Path $Package
$pkg = Get-AppxPackage -Name "CreatorDoc.Test"
if (-not $pkg) { throw "Package did not install" }
Write-Host "Installed $($pkg.PackageFullName)"

Start-Process "shell:AppsFolder\$($pkg.PackageFamilyName)!CreatorDoc"
Start-Sleep -Seconds 25

$proc = Get-Process -Name CreatorDoc -ErrorAction SilentlyContinue
$packageData = Join-Path $env:LOCALAPPDATA "Packages\$($pkg.PackageFamilyName)"
$db = Join-Path $packageData "LocalState\creatordoc.sqlite3"
# The log may be redirected into the package folder or written to the usual place.
# (Only CreatorDoc.log: WebView2 keeps its own files called "LOG".)
$logs = @(Get-ChildItem $packageData -Recurse -Filter CreatorDoc.log -ErrorAction SilentlyContinue) +
  @(Get-ChildItem (Join-Path $env:LOCALAPPDATA "app.creatordoc.desktop\logs") -Filter CreatorDoc.log -ErrorAction SilentlyContinue)

Write-Host "--- files in the package data folder"
Get-ChildItem $packageData -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object { Write-Host $_.FullName.Substring($packageData.Length) }
Write-Host "--- log"
$logs | ForEach-Object { Get-Content $_.FullName | Write-Host }

# Screenshot of the main screen, scaled down, for a human check from the log.
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$shot = New-Object System.Drawing.Bitmap $b.Width, $b.Height
[System.Drawing.Graphics]::FromImage($shot).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$small = New-Object System.Drawing.Bitmap $shot, ([int]($b.Width / 2)), ([int]($b.Height / 2))
$ms = New-Object System.IO.MemoryStream
$small.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host "SCREENSHOT-BEGIN"
Write-Host ([Convert]::ToBase64String($ms.ToArray()))
Write-Host "SCREENSHOT-END"

$failures = @()
if (-not $proc) { $failures += "CreatorDoc is not running 25 s after launch" }
if (-not (Test-Path $db)) { $failures += "database not created in LocalState" }
if (-not ($logs | Select-String -Pattern "store install" -Quiet)) { $failures += "log does not report a store install" }
if ($logs | Select-String -Pattern "crash:" -Quiet) { $failures += "log reports a crash" }

$proc | Stop-Process -Force -ErrorAction SilentlyContinue
Remove-AppxPackage -Package $pkg.PackageFullName -ErrorAction SilentlyContinue

if ($failures) { throw ("MSIX check failed: " + ($failures -join "; ")) }
Write-Host "MSIX check passed: app running, data in LocalState, store install detected."
