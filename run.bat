@echo off
cd /d "%~dp0"
rem no node or its broken so grab one
node -v >nul 2>nul
if errorlevel 1 (
  if not exist node\node.exe (
    echo Node.js was not found, downloading it...
    curl -L -o node.zip https://nodejs.org/dist/v24.18.1/node-v24.18.1-win-x64.zip
    tar -xf node.zip
    ren node-v24.18.1-win-x64 node
    del node.zip
  )
  set "PATH=%~dp0node;%PATH%"
)
if not exist node_modules call npm install
node minecraft-verision-installer.js
pause
