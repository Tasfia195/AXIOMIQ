@echo off
REM ============ AXIOMIQ FastAPI backend (Windows) ============
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Creating Python virtual environment...
  python -m venv .venv || (echo Python not found. Install Python 3.12 and tick "Add to PATH". & pause & exit /b 1)
)
call .venv\Scripts\activate.bat
if not exist ".env" copy ".env.example" ".env" >nul
if not exist ".venv\installed.flag" (
  echo Installing Python packages - first time takes a few minutes...
  python -m pip install --upgrade pip
  pip install -r requirements.txt || (echo Package installation failed. & pause & exit /b 1)
  echo done> ".venv\installed.flag"
)
echo.
echo  AXIOMIQ API:  http://localhost:8000/docs
echo.
uvicorn app.main:app --reload --port 8000
pause
