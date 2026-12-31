@echo off
rem YaoQi XiaoJiang - fixed bookmark launcher (http://127.0.0.1:8765/)
rem Starts server via WMI Win32_Process with ShowWindow=0 (hidden background, no console window on taskbar).
setlocal
set "ROOT=%~dp0"
set "URL=http://127.0.0.1:8765/"
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri '%URL%' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel% equ 0 (
  start "" "%URL%"
  exit /b 0
)
powershell -NoProfile -Command "$c=New-Object System.Management.ManagementClass('Win32_ProcessStartup'); $s=$c.CreateInstance(); $s.Properties['ShowWindow'].Value=0; $p=New-Object System.Management.ManagementClass('Win32_Process'); $i=$p.GetMethodParameters('Create'); $i['CommandLine']='node.exe tools\serve.js --lan'; $i['CurrentDirectory']='%ROOT%'; $i['ProcessStartupInformation']=$s; $r=$p.InvokeMethod('Create',$i,$null); if ($r['ReturnValue'] -ne 0) { exit 1 }"
if %errorlevel% neq 0 (
  start "YaoQiServer8765" /min cmd /c "cd /d \"%ROOT%\" && title YaoQiServer8765 && node tools\serve.js --lan"
)
powershell -NoProfile -Command "for ($i=0; $i -lt 20; $i++) { try { $r = Invoke-WebRequest -Uri '%URL%' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; Start-Sleep -Milliseconds 500 } exit 1"
start "" "%URL%"
endlocal