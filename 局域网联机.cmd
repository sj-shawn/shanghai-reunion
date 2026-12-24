@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if exist "runtime\node.exe" (
    "runtime\node.exe" "dist\server.mjs" --open --lan
) else (
    node "dist\server.mjs" --open --lan
)
if errorlevel 1 pause
