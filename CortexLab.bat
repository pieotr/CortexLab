@echo off
rem CortexLab - start on Windows (requires Python 3.10+)
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 -m cortexlab %*
) else (
  python -m cortexlab %*
)
if errorlevel 1 (
  echo.
  echo Nie udalo sie uruchomic CortexLab. Zainstaluj Python 3.10+ z https://www.python.org/ (zaznacz "Add python.exe to PATH").
  pause
)
