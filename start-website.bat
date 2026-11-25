@echo off
title Our Little Universe - Dev Server
set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
cd /d "%~dp0"
echo ==============================================
echo   Our Little Universe - Local Development
echo ==============================================
echo.
echo Starting Vite server...
echo Once ready, open http://localhost:5173 in your browser.
echo.
npm run dev
pause
