@echo off
title Our Little Universe - Mobile Dev Server
cd /d "D:\praivate web\our-little-universe"
echo ========================================================
echo   Starting Our Little Universe Server for Mobile
echo ========================================================
echo.
echo Local PC:    http://localhost:5173/
echo Mobile Wi-Fi: http://192.168.1.10:5173/
echo.
echo [!] Keep this window OPEN while using the app on your phone.
echo ========================================================
echo.

call "%LOCALAPPDATA%\Programs\nodejs\npm.cmd" run dev
pause
