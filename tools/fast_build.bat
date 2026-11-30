@echo off
rem -----------------------------------------------------------------------
rem Fast rebuild of the server executables.
rem
rem Skips the CMake configure step when the build folder already exists, so
rem only the files that changed are compiled. The first run configures.
rem Lua and settings changes need no build, only a server restart.
rem
rem Extra arguments are passed to tools\build.py, for example:
rem     tools\fast_build.bat --target xi_map
rem -----------------------------------------------------------------------
setlocal
pushd "%~dp0.."

rem A running server keeps its executable locked, and the build cannot replace it.
for %%S in (connect search profile world map) do (
    tasklist /FI "IMAGENAME eq xi_%%S.exe" 2>nul | find /I "xi_%%S.exe" >nul && (
        echo xi_%%S.exe is running. Close the server windows before building.
        popd
        pause
        exit /b 1
    )
)

set "PY=py -3"
where py >nul 2>nul || set "PY=python"

set "ARGS=--build-only"
if not exist "build\build.ninja" set "ARGS="

echo Started at %TIME%
%PY% tools\build.py %ARGS% %*
set "RESULT=%ERRORLEVEL%"
popd

if not "%RESULT%"=="0" (
    echo.
    echo Build FAILED with code %RESULT%.
    pause
    exit /b %RESULT%
)

echo.
echo Build finished at %TIME%
exit /b 0
