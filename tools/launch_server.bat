@echo off
rem -----------------------------------------------------------------------
rem Starts every server process, each in its own window.
rem
rem Order: xi_connect, xi_search, xi_profile, xi_world, then xi_map.
rem A process that is already running is left alone, so this is safe to run
rem twice. The database service has to be running already.
rem
rem Pass "portal" to also start the account portal in tools\account_portal:
rem     tools\launch_server.bat portal
rem
rem This starts a single xi_map. For a multi-process setup with several zone
rem ports, use "Launch Server" in tools\dbtool.py.
rem -----------------------------------------------------------------------
setlocal
pushd "%~dp0.."

if not exist "xi_map.exe" (
    echo xi_map.exe was not found in %CD%
    echo Build the server first with tools\fast_build.bat
    popd
    pause
    exit /b 1
)

if not exist "log" mkdir "log"

for %%S in (connect search profile world) do call :launch %%S

rem Give the other processes a moment before the map server connects to them.
timeout /t 2 /nobreak >nul

call :launch map

if /I "%~1"=="portal" call :portal

popd
echo.
echo Done. Close a server window to stop that process.
exit /b 0

:launch
if not exist "xi_%1.exe" (
    echo Skipping xi_%1.exe, not found.
    exit /b 0
)

tasklist /FI "IMAGENAME eq xi_%1.exe" 2>nul | find /I "xi_%1.exe" >nul && (
    echo xi_%1 is already running, skipping.
    exit /b 0
)

echo Starting xi_%1
start "xi_%1" /D "%CD%" "xi_%1.exe" --log log\%1-server.log
exit /b 0

:portal
if not exist "tools\account_portal\.env" (
    echo Skipping the account portal, tools\account_portal\.env not found.
    exit /b 0
)

where node >nul 2>nul || (
    echo Skipping the account portal, node was not found on PATH.
    exit /b 0
)

rem The portal has no process name of its own, so look for its listening port.
set "PORTAL_PORT=8080"
for /f "usebackq tokens=1,* delims==" %%A in ("tools\account_portal\.env") do (
    if /I "%%A"=="PORT" set "PORTAL_PORT=%%B"
)

netstat -ano | findstr /R /C:":%PORTAL_PORT% .*LISTENING" >nul && (
    echo Port %PORTAL_PORT% is already in use, skipping the account portal.
    exit /b 0
)

echo Starting the account portal on port %PORTAL_PORT%
start "xi_portal" /D "%CD%\tools\account_portal" node --env-file=.env src/server.js
exit /b 0
