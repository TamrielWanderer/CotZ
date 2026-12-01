@echo off
rem -----------------------------------------------------------------------
rem Rebuilds the server the way LandSandBoat's own automated builds do: with the
rem Visual Studio 2022 compiler (MSVC 14.44) and without precompiled headers.
rem
rem Install it first: Visual Studio Installer, Modify, Individual components,
rem "MSVC v143 - VS 2022 C++ x64/x86 build tools (v14.44)".
rem
rem The first run moves the current build folder to build_msvc_default and
rem builds everything again, which takes a while. After that,
rem tools\fast_build.bat keeps using the same compiler.
rem
rem To go back to the default compiler: delete the build folder and rename
rem build_msvc_default to build.
rem -----------------------------------------------------------------------
setlocal
set "TOOLSET=14.44"
pushd "%~dp0.."

set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
set "VSROOT="
for /f "usebackq delims=" %%i in (`"%VSWHERE%" -latest -products * -property installationPath`) do set "VSROOT=%%i"
if not defined VSROOT goto :no_vs

dir /b /ad "%VSROOT%\VC\Tools\MSVC\%TOOLSET%*" >nul 2>nul
if errorlevel 1 goto :no_toolset

if exist "build\cotz_toolset.txt" goto :build
if exist "build_msvc_default" goto :old_folder_exists

if exist "build" (
    echo Moving the current build folder to build_msvc_default
    move "build" "build_msvc_default" >nul
    if errorlevel 1 goto :move_failed
)

mkdir "build"
>"build\cotz_toolset.txt" echo %TOOLSET%

:build
popd
call "%~dp0fast_build.bat" %*
exit /b %ERRORLEVEL%

:no_vs
echo Visual Studio was not found.
goto :fail

:no_toolset
echo The MSVC %TOOLSET% build tools are not installed in %VSROOT%
echo Open the Visual Studio Installer, choose Modify, then Individual components,
echo and add "MSVC v143 - VS 2022 C++ x64/x86 build tools (v14.44)".
goto :fail

:old_folder_exists
echo A folder named build_msvc_default already exists. Delete or rename it, then run this again.
goto :fail

:move_failed
echo The build folder could not be moved. Close the server and any program using it, then run this again.
goto :fail

:fail
popd
pause
exit /b 1
