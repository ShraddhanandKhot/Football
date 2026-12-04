@echo off
cd /d "%~dp0"
start "Striker Arena Server" cmd /k python -m http.server 8123
timeout /t 1 >nul
start "" http://localhost:8123
