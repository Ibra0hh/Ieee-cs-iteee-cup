@echo off
title ITEEE CUP - Plan B (keep this window open)
cd /d "%~dp0"
if not exist server.js (
  echo Extract the ZIP first: right click it, Extract All, then run Plan-B.bat from the new folder.
  pause
  exit /b
)
set PLANB=1
set PORT=5070
set NODE=node
if exist node.exe set NODE="%~dp0node.exe"
rem the second laptop has to get through this laptop's firewall: Windows asks once, press Yes
netsh advfirewall firewall show rule name=ITEEE-CUP-Plan-B >nul 2>&1
if errorlevel 1 powershell -NoProfile -Command "try { Start-Process netsh -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList 'advfirewall firewall add rule name=ITEEE-CUP-Plan-B dir=in action=allow protocol=TCP localport=5070 profile=any' } catch { }"
start "" cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:5070/var"
%NODE% server.js
pause
