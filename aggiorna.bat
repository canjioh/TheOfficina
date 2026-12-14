@echo off
rem Doppio clic: copia in TheOfficina le ultime versioni dei progetti.
cd /d "%~dp0"
python aggiorna.py %*
echo.
pause
