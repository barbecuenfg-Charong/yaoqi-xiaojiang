@echo off
rem Stop the YaoQi XiaoJiang fixed-port server on 8765 (only that port's listener).
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":8765" ^| findstr "LISTENING"') do taskkill /PID %%p /T /F >nul 2>&1
exit /b 0