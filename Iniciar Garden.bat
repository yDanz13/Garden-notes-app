@echo off
chcp 65001 >nul
echo Iniciando o Garden...
start "" "http://localhost:8090"
powershell -ExecutionPolicy Bypass -NoProfile -File "%~dp0server.ps1"
pause
