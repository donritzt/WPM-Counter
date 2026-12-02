@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto missing_node
where npm.cmd >nul 2>nul
if errorlevel 1 goto missing_node

if not exist "node_modules\uiohook-napi\package.json" goto install
if not exist "node_modules\ws\package.json" goto install
if not exist "node_modules\electron\dist\electron.exe" goto install
goto start

:install
echo Afhankelijkheden installeren...
call npm.cmd install
if errorlevel 1 goto failed

:start
echo.
echo WPM starten. De overlay verschijnt linksonder op het hoofdscherm.
echo Stop de server met Ctrl+C.
echo.
call npm.cmd start
if errorlevel 1 goto failed
goto end

:missing_node
echo Node.js en npm zijn nodig. Installeer Node.js en probeer opnieuw.
goto failed

:failed
echo.
echo Starten is mislukt. Controleer de melding hierboven.
pause
exit /b 1

:end
endlocal
