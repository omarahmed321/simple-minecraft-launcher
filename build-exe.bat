@echo off
cd /d "%~dp0"

rem bun only puts the icon and the task manager name in the exe when it builds on windows
rem 1.4.2 is pinned because it made the smallest exe of every version tried (82 MB, 1.4.5 makes 110 MB)
rem the windows version field only takes numbers so 0.7.4-alpha is written as 0.7.4.0
for /f %%v in ('node -p "require('./package.json').version.split('-')[0]"') do set "version=%%v"

call npx -y bun@1.4.2 build --compile --minify --target=bun-windows-x64 ^
  --windows-icon=assets\icon.ico ^
  --windows-title="Simple Launcher" ^
  --windows-description="Simple Launcher" ^
  --windows-publisher="Omar Ahmed" ^
  --windows-version=%version%.0 ^
  minecraft-verision-installer.js --outfile dist\simple-launcher.exe

pause
