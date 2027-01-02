# Runs every CDP scenario sequentially (they share the :3011 preview + own a
# Chrome each, so they must not overlap) and writes a one-line summary.
# Usage:  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-all-scenarios.ps1
param([string[]]$Scenarios = @('survival','combat','save','nether','end','bed','doorladder','swim'))

# Accept a single comma-separated list too (powershell -File passes it as one string).
if ($Scenarios.Count -eq 1 -and $Scenarios[0] -match ',') { $Scenarios = $Scenarios[0] -split ',' }

$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root
$summary = @()

foreach ($s in $Scenarios) {
  Write-Host ("=== running {0} ===" -f $s)
  & npm run ("test:{0}" -f $s) *> (Join-Path $root (".test-tmp\matrix-{0}.log" -f $s))
  $rep = Join-Path $root (".test-tmp\minecraft-{0}-playtest\report.json" -f $s)
  if (Test-Path $rep) {
    $r = Get-Content $rep -Raw | ConvertFrom-Json
    $fails = ''
    if ($r.failures) { $fails = ($r.failures -join ',') }
    $tag = ''
    if ($fails) { $tag = " [$fails]" }
    $summary += ("{0}={1}{2}" -f $s, $r.passed, $tag)
    Write-Host ("{0}: passed={1} failures={2} errors={3}" -f $s, $r.passed, $fails, $r.errors.Count)
  } else {
    $summary += ("{0}=NO_REPORT" -f $s)
    Write-Host ("{0}: NO REPORT (see .test-tmp/matrix-{0}.log)" -f $s)
  }
}

$line = $summary -join '  '
Write-Host ""
Write-Host ("MATRIX: {0}" -f $line)
$line | Set-Content (Join-Path $root ".test-tmp\matrix-summary.txt")
