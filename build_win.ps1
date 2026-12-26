param(
    [string]$Gpp = 'C:\mingw20\bin\g++.exe'
)
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $here
New-Item -ItemType Directory -Force -Path build | Out-Null
$tmp = Join-Path $env:TEMP 'flash_cleaner_build'
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
Copy-Item src\*.cpp $tmp -Force
Copy-Item include\*.h $tmp -Force
& $Gpp -std=c++17 -O2 -Wall -Wextra -I"$tmp" "$tmp\main.cpp" "$tmp\sysinfo.cpp" "$tmp\report.cpp" -o "$tmp\flash_cleaner.exe"
if ($LASTEXITCODE -ne 0) { Write-Host 'BUILD FAILED' -ForegroundColor Red; exit $LASTEXITCODE }
Copy-Item "$tmp\clean_report.exe" 'build\flash_cleaner.exe' -Force -ErrorAction SilentlyContinue
Copy-Item "$tmp\flash_cleaner.exe" 'build\flash_cleaner.exe' -Force
Write-Host 'BUILD OK: build\flash_cleaner.exe' -ForegroundColor Green
