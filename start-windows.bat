@echo off
setlocal
cd /d "%~dp0"

set "PYTHON_CMD=py -3.14"
%PYTHON_CMD% -c "import sys; raise SystemExit(0 if sys.version_info >= (3,11) else 1)" >nul 2>&1
if errorlevel 1 (
  set "PYTHON_CMD=py -3"
  %PYTHON_CMD% -c "import sys; raise SystemExit(0 if sys.version_info >= (3,11) else 1)" >nul 2>&1
  if errorlevel 1 (
    set "PYTHON_CMD=python"
    python -c "import sys; raise SystemExit(0 if sys.version_info >= (3,11) else 1)" >nul 2>&1
    if errorlevel 1 (
      echo [ERROR] Python 3.11+ was not found. Install Python 3.11-3.14 x64 and try again.
      pause
      exit /b 1
    )
  )
)

if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -c "import sys; raise SystemExit(0 if sys.version_info >= (3,11) else 1)" >nul 2>&1
  if errorlevel 1 (
    echo [JobPilot] Rebuilding the virtual environment for Python 3.11+...
    rmdir /s /q ".venv"
  )
)

if not exist ".venv\Scripts\python.exe" (
  %PYTHON_CMD% -m venv .venv
  if errorlevel 1 (
    echo [ERROR] Could not create the Python virtual environment.
    pause
    exit /b 1
  )
)

echo [JobPilot] Updating pip...
".venv\Scripts\python.exe" -m pip install --upgrade pip
if errorlevel 1 goto install_failed

echo [JobPilot] Installing dependencies...
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 goto install_failed

echo [JobPilot] Starting local server...
".venv\Scripts\python.exe" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
pause
exit /b 0

:install_failed
echo [ERROR] Dependency installation failed. Your data folder has not been changed.
pause
exit /b 1
