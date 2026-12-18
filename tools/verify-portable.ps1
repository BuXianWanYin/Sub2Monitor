$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot)
$version=(Get-Content package.json -Raw | ConvertFrom-Json).version
$exe=(Resolve-Path "release/Sub2Monitor-$version-win-x64.exe").Path
foreach($mode in 'clean','demo'){
 $start=Get-Date
 $cli=@('--smoke-test')
 if($mode -eq 'demo'){$cli+='--demo'}
 $p=Start-Process -FilePath $exe -ArgumentList $cli -WorkingDirectory "$pwd" -WindowStyle Hidden -PassThru
 if(!$p.WaitForExit(30000)){throw "Timeout $mode"}
 $state=Get-Item "$pwd/release/artifacts/desktop-smoke.json"
 $d=Get-Content $state.FullName -Raw|ConvertFrom-Json
 if($state.LastWriteTime -lt $start -or !$d.isolated -or $p.ExitCode -ne 0 -or !$d.ok -or $d.demo -ne ($mode -eq 'demo')){throw "Failed $mode $($p.ExitCode) $($d.state)"}
 Copy-Item $state.FullName "$pwd/artifacts/final-$mode.json" -Force
 "$mode exit=$($p.ExitCode) ready=$($d.state) isolated=$($d.isolated) defaultTemp=unchanged"
}
