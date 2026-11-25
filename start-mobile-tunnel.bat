@echo off
title Our Little Universe - Mobile Cloudflare Tunnel
cd /d "%~dp0"
echo ==============================================
echo   Our Little Universe - Mobile Access (Cloudflare)
echo ==============================================
echo.
echo Connecting Cloudflare high-speed secure tunnel to port 5173...
echo Look for the link ending in .trycloudflare.com below!
echo.
"..\cloudflared.exe" tunnel --url http://127.0.0.1:5173
pause
