@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "AUDE_DEV_DIR=%LOCALAPPDATA%\aude-dev"
if not exist "%AUDE_DEV_DIR%" mkdir "%AUDE_DEV_DIR%"
if not exist "%AUDE_DEV_DIR%\package.json" echo {"name":"aude-dev","private":true}> "%AUDE_DEV_DIR%\package.json"
call npm install
if errorlevel 1 goto fail
call npm install --prefix "%AUDE_DEV_DIR%" embedded-postgres smtp-server mailparser
if errorlevel 1 goto fail
node scripts\dev.mjs
:fail
pause
