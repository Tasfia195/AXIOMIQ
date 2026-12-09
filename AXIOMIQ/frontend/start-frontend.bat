@echo off
REM ============ AXIOMIQ Next.js frontend (Windows) ============
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js not found. Install the LTS version from https://nodejs.org & pause & exit /b 1)
if not exist ".env.local" copy ".env.local.example" ".env.local" >nul
if not exist "node_modules" (
  echo Installing npm packages - first time takes a few minutes...
  call npm install || (echo npm install failed. & pause & exit /b 1)
)
echo.
echo  AXIOMIQ app:  http://localhost:3000
echo.
call npm run dev
pause
