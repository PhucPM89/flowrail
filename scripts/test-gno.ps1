$ErrorActionPreference = "Stop"
$gnoDir = "$env:USERPROFILE\.gno\gno-repo"
$gobin = (go env GOPATH) + "\bin"

foreach ($sub in @("p\flowrail", "r\flowrail")) {
    $dst = Join-Path "$gnoDir\examples\gno.land" $sub
    if (Test-Path $dst) {
        $item = Get-Item $dst -Force
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            cmd /c rmdir "$dst" | Out-Null
        } else {
            Remove-Item -Recurse -Force $dst
        }
    }
    New-Item -ItemType Directory -Force -Path $dst | Out-Null
    $src = Join-Path "d:\Hackathon\contracts" $sub
    robocopy $src $dst /E /NFL /NDL /NJH /NJS /NC /NS | Out-Null
}

Push-Location "$gnoDir\examples"
try {
    & "$gobin\gno.exe" test -v ./gno.land/p/flowrail/flowcurve ./gno.land/r/flowrail/flowusd ./gno.land/r/flowrail/flowrail ./gno.land/r/flowrail/flowdao ./gno.land/r/flowrail/flowreceipt
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
    Pop-Location
}
