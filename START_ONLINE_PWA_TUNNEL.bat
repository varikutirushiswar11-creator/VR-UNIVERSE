@echo off
title Our Little Universe - Mobile HTTPS Tunnel (1-Click PWA Install)
cd /d "D:\praivate web\our-little-universe"
echo ========================================================
echo   Launching Secure HTTPS Tunnel for Mobile PWA Install
echo ========================================================
echo.
echo Open the generated https://*.trycloudflare.com link on your phone!
echo.

"D:\praivate web\cloudflared.exe" tunnel --edge-ip-version 4 --url http://127.0.0.1:5173
pause
