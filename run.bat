@echo off
cd /d "%~dp0"
rem a node downloaded on an earlier run goes first since the path is forgotten when the window closes
if exist node\node.exe set "PATH=%~dp0node;%PATH%"
:run
if not exist node_modules call npm install
node minecraft-verision-installer.js
rem 9009 is what windows gives when node is missing, so nothing is checked before the launcher starts
rem node is downloaded only then and the launcher starts again
if %errorlevel%==9009 if not exist node\node.exe (
  echo Node.js was not found, downloading it...
  curl -L -o node.zip https://nodejs.org/dist/v24.18.1/node-v24.18.1-win-x64.zip
  tar -xf node.zip
  ren node-v24.18.1-win-x64 node
  del node.zip
  set "PATH=%~dp0node;%PATH%"
  goto run
)
rem exit closes the window right away and an error stays open so it can be read
if errorlevel 1 pause
