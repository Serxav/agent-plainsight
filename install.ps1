# Installs Agent Plainsight for you only, without administrator rights. Run it again to update.
#   irm https://raw.githubusercontent.com/Serxav/agent-plainsight/main/install.ps1 | iex
& {
  $ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $from = if ($env:PLAINSIGHT_FROM) { $env:PLAINSIGHT_FROM } else { 'https://github.com/Serxav/agent-plainsight/releases/latest/download' }
  $name = 'agent-plainsight-windows-x64.exe'; $bin = Join-Path $env:USERPROFILE '.local\bin'; $to = Join-Path $bin 'plainsight.exe'
  $new = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid()); New-Item -ItemType Directory $new | Out-Null
  try {
    Write-Host 'Downloading Agent Plainsight...'
    foreach ($f in $name, 'SHA256SUMS') { Invoke-WebRequest -UseBasicParsing "$from/$f" -OutFile (Join-Path $new $f) }
    $want = (Get-Content (Join-Path $new 'SHA256SUMS') | Where-Object { ($_ -split '\s+')[1] -eq $name }) -split '\s+' | Select-Object -First 1
    $sha = [Security.Cryptography.SHA256]::Create(); $got = -join ($sha.ComputeHash([IO.File]::ReadAllBytes((Join-Path $new $name))) | ForEach-Object { $_.ToString('x2') })
    if (-not $want -or $want -ne $got) { throw 'Agent Plainsight: the download is damaged. Nothing was changed.' }
    New-Item -ItemType Directory -Force $bin | Out-Null
    # Windows does not let go of a program that is running, but it lets it change its name
    Remove-Item -Force "$to.old" -ErrorAction SilentlyContinue
    try { if (Test-Path $to) { Move-Item -Force $to "$to.old" } } catch { throw 'Agent Plainsight: close its window first, then run this again. Nothing was changed.' }
    try { Move-Item -Force (Join-Path $new $name) $to } catch { if (Test-Path "$to.old") { Move-Item -Force "$to.old" $to }; throw }
    Remove-Item -Force "$to.old" -ErrorAction SilentlyContinue
    if ($env:PLAINSIGHT_QUIET) { return }
    Write-Host "`nReady: Agent Plainsight $(& $to --version)"
    $path = [Environment]::GetEnvironmentVariable('Path', 'User')
    if (";$path;" -notlike "*;$bin;*") { [Environment]::SetEnvironmentVariable('Path', "$bin;$path".TrimEnd(';'), 'User') }
    if (";$env:Path;" -notlike "*;$bin;*") { $env:Path = "$bin;$env:Path" }
    Write-Host '  Type: plainsight'
  } finally { Remove-Item -Recurse -Force $new }
}
