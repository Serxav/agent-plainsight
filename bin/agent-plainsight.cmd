@echo off
rem The same as bin/agent-plainsight, for Windows. The first time it downloads the engine and checks its fingerprint.
setlocal
set "VERSION=0.1.0"
set "ENGINE=%~dp0..\engine\target\release\agent-plainsight.exe"
if exist "%ENGINE%" goto run
if defined PLAINSIGHT_HOME (set "KEEP=%PLAINSIGHT_HOME%") else (set "KEEP=%USERPROFILE%\.agent-plainsight")
set "ENGINE=%KEEP%\engine-%VERSION%\agent-plainsight.exe"
if exist "%ENGINE%" goto run
powershell -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0get-engine.ps1" -Version "%VERSION%" -To "%ENGINE%" 1>&2
if errorlevel 1 exit /b 1
:run
"%ENGINE%" %*
exit /b %ERRORLEVEL%
