@echo off
cd /d "%~dp0"

echo === Mahadex — Dev Server ===

if not exist "node_modules" (
    echo Installing dependencies...
    call npm install
    if errorlevel 1 (
        echo npm install failed
        pause
        exit /b 1
    )
)

if not exist ".env.local" (
    echo Creating .env.local from .env.example...
    copy .env .env.local >nul 2>&1 || copy .env.example .env.local >nul 2>&1
)

echo Starting Vite dev server...
echo Open http://localhost:3000 in your browser
echo.
npm run dev
pause
