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

rem copy the icon somewhere fixed so moving the folder dont break it
set "launcher=%~dp0"
set "icon=%LOCALAPPDATA%\SimpleLauncher\icon.ico"
mkdir "%LOCALAPPDATA%\SimpleLauncher" 2>nul
copy /y "%launcher%assets\icon.ico" "%icon%" >nul

rem windows terminal lets apps add their own profile so the launcher gets a see through window
rem without touching the user settings, acrylic adds blur so the text stays readable
where wt >nul 2>nul
if errorlevel 1 goto shortcut

rem utf-8 so a folder name in arabic or any other language is written right
chcp 65001 >nul
rem json needs every \ written twice
set "launcher_json=%launcher:\=\\%"
set "icon_json=%icon:\=\\%"
set "profile_dir=%LOCALAPPDATA%\Microsoft\Windows Terminal\Fragments\SimpleLauncher"
set "profile=%profile_dir%\simple-launcher.json"
mkdir "%profile_dir%" 2>nul
rem a black background so the see through part is not tinted gray, acrylic blurs what is behind
rem the colors and padding are kitty's own defaults so windows looks like the launcher on linux
> "%profile%" echo {
>>"%profile%" echo   "profiles": [{
>>"%profile%" echo     "name": "Simple Launcher",
>>"%profile%" echo     "tabTitle": "Simple Launcher",
>>"%profile%" echo     "suppressApplicationTitle": true,
>>"%profile%" echo     "commandline": "cmd.exe /c \"%launcher_json%run.bat\"",
>>"%profile%" echo     "startingDirectory": "%launcher_json%",
>>"%profile%" echo     "icon": "%icon_json%",
>>"%profile%" echo     "colorScheme": "Simple Launcher",
>>"%profile%" echo     "scrollbarState": "hidden",
>>"%profile%" echo     "padding": "25",
>>"%profile%" echo     "opacity": 10,
>>"%profile%" echo     "useAcrylic": true
>>"%profile%" echo   }],
>>"%profile%" echo   "schemes": [{
>>"%profile%" echo     "name": "Simple Launcher",
>>"%profile%" echo     "background": "#000000",
>>"%profile%" echo     "foreground": "#DDDDDD",
>>"%profile%" echo     "cursorColor": "#CCCCCC",
>>"%profile%" echo     "selectionBackground": "#FFFACD",
>>"%profile%" echo     "black": "#000000",
>>"%profile%" echo     "red": "#CC0403",
>>"%profile%" echo     "green": "#19CB00",
>>"%profile%" echo     "yellow": "#CECB00",
>>"%profile%" echo     "blue": "#0D73CC",
>>"%profile%" echo     "purple": "#CB1ED1",
>>"%profile%" echo     "cyan": "#0DCDCD",
>>"%profile%" echo     "white": "#DDDDDD",
>>"%profile%" echo     "brightBlack": "#767676",
>>"%profile%" echo     "brightRed": "#F2201F",
>>"%profile%" echo     "brightGreen": "#23FD00",
>>"%profile%" echo     "brightYellow": "#FFFD00",
>>"%profile%" echo     "brightBlue": "#1A8FFF",
>>"%profile%" echo     "brightPurple": "#FD28FF",
>>"%profile%" echo     "brightCyan": "#14FFFF",
>>"%profile%" echo     "brightWhite": "#FFFFFF"
>>"%profile%" echo   }]
>>"%profile%" echo }

:shortcut
choice /m "Interested in adding desktop shortcut with icon"
if errorlevel 2 goto open_folder

rem the user picks how the window looks, without windows terminal the shortcut opens run.bat like before
set "target=%launcher%run.bat"
set "arguments="
set "window_options="
rem 1 is a normal window and 3 is maximized, only the old black window reads it
set "window_style=1"
set "has_wt=no"
for /f "delims=" %%w in ('where wt 2^>nul') do set "target=%%w" & set "has_wt=yes"

rem focus mode hides the title bar and tabs so only the launcher shows, but the mouse cant drag it
if "%has_wt%"=="no" goto ask_maximized
choice /m "Hide the title bar on top (the window can still be moved with Win + arrow keys)"
if not errorlevel 2 set "window_options=--focus "

:ask_maximized
choice /m "Open the launcher maximized"
if not errorlevel 2 (
  set "window_options=%window_options%--maximized "
  set "window_style=3"
)
if "%has_wt%"=="yes" set "arguments=%window_options%-p "Simple Launcher""

rem the desktop can be moved (onedrive does that) so windows is asked where it is
set "desktop="
for /f "delims=" %%d in ('powershell -NoProfile -Command "[Environment]::GetFolderPath('Desktop')"') do set "desktop=%%d"
if not exist "%desktop%" (
  echo Desktop folder not found the shortcut was added to the start menu instead.
  set "desktop=%APPDATA%\Microsoft\Windows\Start Menu\Programs"
)

rem only powershell can make a .lnk file, it reads the values above from the environment
set "shortcut=%desktop%\Simple Minecraft Launcher (SL).lnk"
powershell -NoProfile -Command "$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:shortcut); $s.TargetPath = $env:target; $s.Arguments = $env:arguments; $s.WorkingDirectory = $env:launcher; $s.WindowStyle = $env:window_style; $s.IconLocation = $env:icon; $s.Save()"

rem a copy in the launcher folder so it is easy to find there too
copy /y "%shortcut%" "%launcher%" >nul

:open_folder
explorer.exe "%launcher%."
explorer.exe "%launcher%run.bat"
