# Builds vcam\build\AscifyVCam.dll with the Visual Studio 2022 C++ tools.
$ErrorActionPreference = 'Stop'
$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$vs = if (Test-Path $vswhere) { & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath } else { $null }
if (-not $vs) { $vs = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\2022\BuildTools" }
$vcvars = Join-Path $vs 'VC\Auxiliary\Build\vcvars64.bat'
if (-not (Test-Path $vcvars)) { throw "vcvars64.bat not found under $vs" }

$root = $PSScriptRoot
$out = Join-Path $root 'build'
New-Item -ItemType Directory -Force $out | Out-Null

$sources = 'activator.cpp', 'dllmain.cpp', 'frames.cpp', 'mediasource.cpp', 'mediastream.cpp' |
  ForEach-Object { "`"$root\src\$_`"" }
$cl = "cl /nologo /std:c++20 /EHsc /O2 /MT /W4 /utf-8 /LD /DUNICODE /D_UNICODE $($sources -join ' ') " +
      "/Fo`"$out\\`" /Fe`"$out\AscifyVCam.dll`" " +
      "/link /DEF:`"$root\AscifyVCam.def`" mfplat.lib mfuuid.lib ole32.lib advapi32.lib"
cmd /c "`"$vcvars`" >nul && $cl"
if ($LASTEXITCODE) { throw "build failed ($LASTEXITCODE)" }
Write-Host "Built $out\AscifyVCam.dll"
