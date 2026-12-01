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

rem A build folder set up by tools\build_vs2022_toolset.bat names its compiler version in this
rem file. Every later build has to enter the same compiler environment.
set "TOOLSET="
if exist "build\cotz_toolset.txt" set /p TOOLSET=<"build\cotz_toolset.txt"
if defined TOOLSET call :enter_toolset
if defined TOOLSET if errorlevel 1 (
    popd
    pause
    exit /b 1
)

rem That kind of build folder is also configured without precompiled headers, the way
rem LandSandBoat's automated builds are. With them, the Visual Studio 2022 linker refuses to
rem link the map server: error LNK2011, precompiled object not linked in.
if defined TOOLSET (
    findstr /C:"PCH_ENABLE:BOOL=OFF" "build\CMakeCache.txt" >nul 2>nul
    if errorlevel 1 (
        echo Configuring the build without precompiled headers
        cmake --preset default -DPCH_ENABLE=OFF
        if errorlevel 1 (
            echo Configuring FAILED.
            popd
            pause
            exit /b 1
        )
    )
)

set "PY=py -3"
where py >nul 2>nul || set "PY=python"

set "ARGS=--build-only"
if not exist "build\build.ninja" set "ARGS="

echo Started at %TIME%
%PY% tools\build.py %ARGS% %*
set "RESULT=%ERRORLEVEL%"

rem On failure, run the failed steps once more and keep their output in a file, so the
rem error can be read later without copying it from this window.
if not "%RESULT%"=="0" if exist "build" (
    echo.
    echo Saving the error to build\last_build_error.log
    %PY% tools\build.py --build-only %* > "build\last_build_error.log" 2>&1
)

popd

if not "%RESULT%"=="0" (
    echo.
    echo Build FAILED with code %RESULT%. The error is in build\last_build_error.log
    pause
    exit /b %RESULT%
)

echo.
echo Build finished at %TIME%
exit /b 0

:enter_toolset
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
set "VSROOT="
for /f "usebackq delims=" %%i in (`"%VSWHERE%" -latest -products * -property installationPath`) do set "VSROOT=%%i"
if not defined VSROOT (
    echo Visual Studio was not found.
    exit /b 1
)

set "VCToolsVersion="
call "%VSROOT%\VC\Auxiliary\Build\vcvarsall.bat" x64 -vcvars_ver=%TOOLSET% >nul
if not defined VCToolsVersion (
    echo The MSVC %TOOLSET% build tools could not be loaded. Install them with the Visual Studio Installer.
    exit /b 1
)

echo %VCToolsVersion% | findstr /B /C:"%TOOLSET%" >nul
if errorlevel 1 (
    echo Expected MSVC build tools %TOOLSET% but got %VCToolsVersion%.
    exit /b 1
)

echo Using MSVC build tools %VCToolsVersion%
exit /b 0
