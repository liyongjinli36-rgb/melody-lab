@echo off
chcp 65001 >nul
setlocal

set "ROOT_DIR=%~dp0"
if "%ROOT_DIR:~-1%"=="\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"
cd /d "%ROOT_DIR%"

echo ==========================================================
echo   Melody Lab V5 - One-Click Windows Launcher
echo   Working Directory: %ROOT_DIR%
echo ==========================================================

where node >nul 2>nul
if errorlevel 1 (
    echo [Error] Node.js not found. Please install Node.js ^(https://nodejs.org/^).
    pause
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo [Error] npm not found. Please install Node.js ^(https://nodejs.org/^).
    pause
    exit /b 1
)

where python >nul 2>nul
if errorlevel 1 (
    echo [Error] Python 3 not found. Please install Python 3.
    pause
    exit /b 1
)

if not exist "%ROOT_DIR%\node_modules" (
    echo [Setup] Installing frontend dependencies via npm install...
    call npm install
    if errorlevel 1 (
        echo [Error] npm install failed.
        pause
        exit /b 1
    )
)

if not exist "%ROOT_DIR%\.venv\Scripts\uvicorn.exe" (
    echo [Setup] Initializing Python .venv and backend dependencies...
    if not exist "%ROOT_DIR%\.venv" (
        python -m venv "%ROOT_DIR%\.venv"
        if errorlevel 1 (
            echo [Error] Failed to create .venv.
            pause
            exit /b 1
        )
    )
    "%ROOT_DIR%\.venv\Scripts\python.exe" -m pip install -r "%ROOT_DIR%\backend\requirements.txt"
    if errorlevel 1 (
        echo [Error] Failed to install backend\requirements.txt.
        pause
        exit /b 1
    )
)

node "%ROOT_DIR%\scripts\start.mjs"
set "EXIT_CODE=%errorlevel%"

if not "%EXIT_CODE%"=="0" (
    echo.
    echo [Error] Melody Lab exited with code %EXIT_CODE%.
    pause
    exit /b %EXIT_CODE%
)
