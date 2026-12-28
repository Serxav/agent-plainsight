# Downloads the engine for Windows from this project's releases. It is kept only if its fingerprint is the published one.
param(
  [Parameter(Mandatory)][string]$Version,
  [Parameter(Mandatory)][string]$To,
  [string]$From = "https://github.com/Serxav/agent-plainsight/releases/download/v$Version"
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$name = 'agent-plainsight-windows-x64.exe'
$new = "$To.$PID.new"
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  New-Item -ItemType Directory -Force -Path (Split-Path $To) | Out-Null
  Invoke-WebRequest -UseBasicParsing -Uri "$From/$name" -OutFile $new
  Invoke-WebRequest -UseBasicParsing -Uri "$From/SHA256SUMS" -OutFile "$new.sums"
  $line = Get-Content "$new.sums" | Where-Object { ($_ -split '\s+')[1] -eq $name } | Select-Object -First 1
  $want = if ($line) { ($line -split '\s+')[0] } else { '' }
  # not Get-FileHash: it is missing when this starts from a newer PowerShell
  $sha = [Security.Cryptography.SHA256]::Create()
  $got = [BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($new))).Replace('-', '')
  if ($got -ne $want) { throw 'the download is damaged. Nothing was started.' }
  Move-Item -Force -Path $new -Destination $To
} catch {
  [Console]::Error.WriteLine("Agent Plainsight: $($_.Exception.Message) ($From)")
  exit 1
} finally {
  Remove-Item -Force -ErrorAction SilentlyContinue -Path $new, "$new.sums"
}
