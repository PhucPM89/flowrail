param(
    [string]$KeyName = "flowrail",
    [string]$Remote = "https://rpc.onyx.testnets.gno.land:443",
    [string]$ChainId = "onyx-1",
    [string]$GasFee = "1000000ugnot",
    [string]$GasWanted = "20000000",
    [string]$AddPkgMaxDeposit = "50000000ugnot",
    [string]$CallMaxDeposit = "5000000ugnot",
    [switch]$SeedDemoStreams
)

$ErrorActionPreference = "Stop"
$gobin = (go env GOPATH) + "\bin"
$gnokey = Join-Path $gobin "gnokey.exe"

if (!(Test-Path $gnokey)) {
    throw "gnokey.exe not found at $gnokey. Install gnolang/gno v1.8.0 first."
}

$keyList = & $gnokey list | Out-String
$pattern = "(?m)^\d+\.\s+$([regex]::Escape($KeyName))\s+\(local\)\s+-\s+addr:\s+(g1[a-z0-9]+)"
$m = [regex]::Match($keyList, $pattern)
if (!$m.Success) {
    Write-Host "Key '$KeyName' not found in gnokey. Create one first:" -ForegroundColor Yellow
    Write-Host "  $gnokey add $KeyName"
    Write-Host "Then fund the g1... address at https://onyx.testnets.gno.land/faucet"
    exit 1
}

$addr = $m.Groups[1].Value
Write-Host "Deploying Flowrail to $ChainId as $KeyName ($addr)..." -ForegroundColor Cyan

# Prepare clean staging copy with real deployer g1 namespace
$stage = "d:\Hackathon\.deploy-stage"
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Force -Path $stage | Out-Null

$pFlow = "gno.land/p/$addr/flowcurve"
$rFusd = "gno.land/r/$addr/flowusd"
$rFlow = "gno.land/r/$addr/flowrail/v2"
$rDao  = "gno.land/r/$addr/flowdao"

Copy-Item -Recurse "d:\Hackathon\contracts\p\flowrail\flowcurve" "$stage\flowcurve"
Copy-Item -Recurse "d:\Hackathon\contracts\r\flowrail\flowusd" "$stage\flowusd"
Copy-Item -Recurse "d:\Hackathon\contracts\r\flowrail\flowrail" "$stage\flowrail"
Copy-Item -Recurse "d:\Hackathon\contracts\r\flowrail\flowdao" "$stage\flowdao"

# Rewrite module paths and internal imports in staging copy
Get-ChildItem $stage -Recurse -Include "*.toml","*.gno" | ForEach-Object {
    $txt = Get-Content $_.FullName -Raw
    $txt = $txt -replace "gno\.land/p/flowrail/flowcurve", $pFlow
    $txt = $txt -replace "gno\.land/r/flowrail/flowusd", $rFusd
    $txt = $txt -replace "gno\.land/r/flowrail/flowrail", $rFlow
    $txt = $txt -replace "gno\.land/r/flowrail/flowdao", $rDao
    Set-Content -Path $_.FullName -Value $txt -NoNewline
}

# Remove test files from on-chain deployment payload to minimize gas & storage deposit
Get-ChildItem $stage -Recurse -Filter "*_test.gno" | Remove-Item -Force

Write-Host "`n[1/3] Deploying pure package $pFlow ..." -ForegroundColor Green
& $gnokey maketx addpkg `
    -pkgpath $pFlow `
    -pkgdir "$stage\flowcurve" `
    -gas-fee $GasFee `
    -gas-wanted $GasWanted `
    -max-deposit $AddPkgMaxDeposit `
    -broadcast `
    -chainid $ChainId `
    -remote $Remote `
    $KeyName

Write-Host "`n[2/3] Deploying FlowUSD GRC20 realm $rFusd ..." -ForegroundColor Green
& $gnokey maketx addpkg `
    -pkgpath $rFusd `
    -pkgdir "$stage\flowusd" `
    -gas-fee $GasFee `
    -gas-wanted $GasWanted `
    -max-deposit $AddPkgMaxDeposit `
    -broadcast `
    -chainid $ChainId `
    -remote $Remote `
    $KeyName

Write-Host "`n[3/4] Deploying Flowrail V2 core realm $rFlow ..." -ForegroundColor Green
& $gnokey maketx addpkg `
    -pkgpath $rFlow `
    -pkgdir "$stage\flowrail" `
    -gas-fee $GasFee `
    -gas-wanted 95000000 `
    -max-deposit $AddPkgMaxDeposit `
    -broadcast `
    -chainid $ChainId `
    -remote $Remote `
    $KeyName

Write-Host "`n[4/4] Deploying FlowDAO cross-realm consumer $rDao ..." -ForegroundColor Green
& $gnokey maketx addpkg `
    -pkgpath $rDao `
    -pkgdir "$stage\flowdao" `
    -gas-fee $GasFee `
    -gas-wanted 30000000 `
    -max-deposit $AddPkgMaxDeposit `
    -broadcast `
    -chainid $ChainId `
    -remote $Remote `
    $KeyName

# Write web/.env.local pointing directly to live Onyx deployment
$envContent = @"
NEXT_PUBLIC_GNO_CHAIN_ID=$ChainId
NEXT_PUBLIC_GNO_RPC_URL=https://rpc.onyx.testnets.gno.land
NEXT_PUBLIC_GNOWEB_URL=https://onyx.testnets.gno.land
NEXT_PUBLIC_FLOWRAIL_PKG_PATH=$rFlow
NEXT_PUBLIC_FLOWDAO_PKG_PATH=$rDao
NEXT_PUBLIC_FUSD_PKG_PATH=$rFusd
NEXT_PUBLIC_FUSD_TOKEN_KEY=$rFusd.FUSD
"@
Set-Content -Path "d:\Hackathon\web\.env.local" -Value $envContent

Write-Host "`nDeployment complete!" -ForegroundColor Cyan
Write-Host "  flowcurve : https://onyx.testnets.gno.land/p/$addr/flowcurve"
Write-Host "  flowusd   : https://onyx.testnets.gno.land/r/$addr/flowusd"
Write-Host "  flowrail  : https://onyx.testnets.gno.land/r/$addr/flowrail/v2"
Write-Host "  flowdao   : https://onyx.testnets.gno.land/r/$addr/flowdao"
Write-Host "  audit     : https://onyx.testnets.gno.land/r/$addr/flowrail/v2:audit"
Write-Host "  web/.env.local updated automatically."

if ($SeedDemoStreams) {
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $demoRec = "g1d9h8vhmjv4347v2lta047h6lta047h6lv2jfvy"
    Write-Host "`nSeeding live demo streams on $ChainId ..." -ForegroundColor Cyan

    & $gnokey maketx call -pkgpath $rFlow -func "CreateLinear" `
        -args $demoRec -args "ugnot" -args "2000000" -args "$now" -args "$($now + 86400)" `
        -args "true" -args "true" -args "true" -args "Live Onyx Linear GNOT Payroll" `
        -send "2000000ugnot" -max-deposit $CallMaxDeposit -gas-fee $GasFee -gas-wanted $GasWanted -broadcast -chainid $ChainId -remote $Remote $KeyName

    & $gnokey maketx call -pkgpath $rFlow -func "CreateExponential" `
        -args $demoRec -args "ugnot" -args "1500000" -args "$now" -args "$($now + 172800)" `
        -args "3" -args "false" -args "false" -args "true" -args "Irrevocable Cubic (t^3) Retention Stream" `
        -send "1500000ugnot" -max-deposit $CallMaxDeposit -gas-fee $GasFee -gas-wanted $GasWanted -broadcast -chainid $ChainId -remote $Remote $KeyName

    & $gnokey maketx call -pkgpath $rFusd -func "Faucet" `
        -args "5000000000" -max-deposit $CallMaxDeposit -gas-fee $GasFee -gas-wanted $GasWanted -broadcast -chainid $ChainId -remote $Remote $KeyName

    Write-Host "Seeded live GNOT streams and minted 5,000 FUSD!" -ForegroundColor Green
}
