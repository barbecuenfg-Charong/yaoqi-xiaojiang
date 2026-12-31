@echo off
cd /d "%~dp0"
title YaoQi XiaoJiang (LAN)
node tools\serve.js --open --lan
pause
