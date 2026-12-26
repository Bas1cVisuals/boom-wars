@echo off
title Boom Wars Multiplayer Server (playit.gg ready)
cd /d "%~dp0"
echo ==========================================================
echo   Boom Wars: Tactical Battle Royale Server
echo   Local URL:  http://localhost:8080
echo   playit.gg:  https://wap-antiques.tun.ply.gg
echo   Point your playit.gg tunnel to 127.0.0.1:8080 (HTTP/TCP)
echo ==========================================================
echo.
if not defined PORT set PORT=8080
node server/server.js
pause
