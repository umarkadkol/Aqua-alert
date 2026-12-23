@echo off
title AquaAlert Server (UN SDG 6)
cd /d "%~dp0"

echo Starting AquaAlert Water Issue Reporting Server...
echo Once started, open http://localhost:3000 in your browser.
echo Press Ctrl+C to stop the server.
echo.

if not exist "node_modules" (
  echo Installing server dependencies first...
  call npm install
)

if not exist "client\dist\index.html" (
  echo Building React frontend...
  if not exist "client\node_modules" call npm --prefix client install
  call npm run build
)

start "" http://localhost:3000
node server.js
pause
