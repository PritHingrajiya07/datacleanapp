@echo off
rem ===================================================================
rem  DataClean Studio - one-click start for Windows
rem  Double-click this file. The first run installs what the app needs
rem  (about 1-2 minutes); later runs start in a few seconds.
rem  Then open http://127.0.0.1:8000 (the browser opens automatically).
rem  Close this window to stop the app.
rem ===================================================================
setlocal
cd /d "%~dp0"
title DataClean Studio

set "PORT=8000"
set "VENV=backend\.venv"
set "VPY=%VENV%\Scripts\python.exe"
set "CHECK=import fastapi, uvicorn, multipart, pandas, numpy, openpyxl, xlsxwriter, xlrd, pyxlsb"

rem ---- 1. Python environment -------------------------------------------
rem A .venv copied from another computer usually does not work: rebuild it.
if exist "%VPY%" (
    "%VPY%" -c "%CHECK%" >nul 2>nul
    if errorlevel 1 (
        echo Repairing the Python environment...
        rmdir /s /q "%VENV%"
    )
)

if exist "%VPY%" goto :have_venv
call :find_python
if not defined PYEXE goto :no_python
echo Creating the Python environment (first run only)...
%PYEXE% -m venv "%VENV%"
if errorlevel 1 goto :fail
:have_venv

"%VPY%" -c "%CHECK%" >nul 2>nul
if errorlevel 1 (
    echo Installing Python packages ^(first run only, needs internet^)...
    "%VPY%" -m pip install --disable-pip-version-check --upgrade pip >nul
    "%VPY%" -m pip install --disable-pip-version-check -r backend\requirements.txt
    if errorlevel 1 goto :fail
)

rem ---- 2. Web page files (already built in frontend\dist) -------------
if not exist "frontend\dist\index.html" (
    echo The built web page ^(frontend\dist^) is missing. Building it with Node.js...
    where npm >nul 2>nul
    if errorlevel 1 (
        echo.
        echo Node.js is needed to rebuild the web page. Install it from https://nodejs.org
        echo or copy the frontend\dist folder from the original computer.
        goto :fail
    )
    pushd frontend
    if not exist node_modules call npm install
    call npm run build
    if errorlevel 1 (
        popd
        goto :fail
    )
    popd
)

rem ---- 3. Start ---------------------------------------------------------
echo.
echo  DataClean Studio is running at  http://127.0.0.1:%PORT%
echo  Close this window (or press Ctrl+C) to stop it.
echo.
if not defined DATACLEAN_NO_BROWSER start "" /b cmd /c "timeout /t 3 /nobreak >nul & start "" http://127.0.0.1:%PORT%"
"%VPY%" -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port %PORT%
if errorlevel 1 (
    echo.
    echo The server stopped with an error. If it says the port is in use, another copy is
    echo already running: open http://127.0.0.1:%PORT% or close the other window first.
    pause
)
exit /b 0

rem ---- helpers ----------------------------------------------------------
:find_python
set "PYEXE="
where py >nul 2>nul
if not errorlevel 1 (
    py -3 -c "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
    if not errorlevel 1 set "PYEXE=py -3"
)
if not defined PYEXE (
    python -c "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
    if not errorlevel 1 set "PYEXE=python"
)
if not defined PYEXE (
    for /d %%D in ("%LOCALAPPDATA%\Programs\Python\Python3*" "%ProgramFiles%\Python3*") do (
        if not defined PYEXE if exist "%%~fD\python.exe" (
            "%%~fD\python.exe" -c "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
            if not errorlevel 1 set "PYEXE=%%~fD\python.exe"
        )
    )
)
exit /b 0

:no_python
echo.
echo Python 3.10 or newer was not found.
echo Install it from https://www.python.org/downloads/  (tick "Add python.exe to PATH"),
echo then double-click start.bat again.
goto :fail

:fail
echo.
echo Setup did not finish. Read the message above, fix it, and run start.bat again.
pause
exit /b 1
  