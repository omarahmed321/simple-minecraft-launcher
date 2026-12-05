@echo off
cd /d "%~dp0"

echo The launcher only finds java in C:\Program Files\Eclipse Adoptium
echo This is the default folder if you installed Temurin without changing it, it is already there.
echo.

rem no need to ask about node since it can be checked
node -v >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found, installing it...
  winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
)

choice /m "Have you already installed java 8 (minecraft 1.16.5 and older) in the default folder"
if %errorlevel%==2 winget install -e --id EclipseAdoptium.Temurin.8.JRE --accept-package-agreements --accept-source-agreements

choice /m "Have you already installed java 17 (minecraft 1.17 to 1.20.4) in the default folder"
if %errorlevel%==2 winget install -e --id EclipseAdoptium.Temurin.17.JRE --accept-package-agreements --accept-source-agreements

choice /m "Have you already installed java 21 (minecraft 1.20.5 to 1.21) in the default folder"
if %errorlevel%==2 winget install -e --id EclipseAdoptium.Temurin.21.JRE --accept-package-agreements --accept-source-agreements

choice /m "Have you already installed java 25 (minecraft 26.x) in the default folder"
if %errorlevel%==2 winget install -e --id EclipseAdoptium.Temurin.25.JDK --accept-package-agreements --accept-source-agreements

rem windows terminal lets apps add their own profile so the launcher gets a see through window
rem without touching the user settings, acrylic adds blur so the text stays readable
where wt >nul 2>nul && powershell -NoProfile -Command "$f=$env:LOCALAPPDATA+'\Microsoft\Windows Terminal\Fragments\SimpleLauncher'; New-Item -ItemType Directory -Force $f | Out-Null; $p=@{name='Simple Launcher'; commandline='cmd.exe /c \"%~dp0run.bat\"'; startingDirectory='%~dp0.'; icon=$env:LOCALAPPDATA+'\SimpleLauncher\icon.ico'; tabTitle='Simple Launcher'; suppressApplicationTitle=$true; opacity=70; useAcrylic=$true; colorScheme='One Half Dark'}; [IO.File]::WriteAllText($f+'\simple-launcher.json', (@{profiles=@($p)} | ConvertTo-Json -Depth 3))"

choice /m "Interested in adding desktop shortcut with icon"
rem copy the icon somewhere fixed so moving the folder dont break it
rem a copy of the shortcut also goes in the launcher folder so it is easy to find there
rem with windows terminal the shortcut opens the see through profile, without it run.bat like before
if %errorlevel%==1 (
  mkdir "%LOCALAPPDATA%\SimpleLauncher" 2>nul
  copy /y "%~dp0assets\icon.ico" "%LOCALAPPDATA%\SimpleLauncher\icon.ico" >nul
  powershell -NoProfile -Command "$d=[Environment]::GetFolderPath('Desktop'); if (-not (Test-Path $d)) { $d=[Environment]::GetFolderPath('Programs'); Write-Host 'Desktop folder not found the shortcut was added to the start menu instead.' }; $s=(New-Object -ComObject WScript.Shell).CreateShortcut($d+'\Simple Minecraft Launcher (SL).lnk'); $wt=(Get-Command wt -ErrorAction SilentlyContinue).Source; if ($wt) { $s.TargetPath=$wt; $s.Arguments='-p \"Simple Launcher\"' } else { $s.TargetPath='%~dp0run.bat' }; $s.WorkingDirectory='%~dp0'; $s.IconLocation='%LOCALAPPDATA%\SimpleLauncher\icon.ico'; $s.Save(); Copy-Item $s.FullName '%~dp0.'"
)

explorer.exe "%~dp0."
explorer.exe "%~dp0run.bat"
