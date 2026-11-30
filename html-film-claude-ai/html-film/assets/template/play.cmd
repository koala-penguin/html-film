@echo off
rem Plays the film fullscreen WITH sound. Alt+F4 to exit.
rem Separate browser profile so the sound flag works even if the browser is already open.
set "F="
for %%f in ("%~dp0dist\*.html") do set "F=%%f"
if not defined F (echo No film in dist\ yet. Run: node build.mjs & pause & exit /b 1)
set "B=C:\Program Files\Google\Chrome\Application\chrome.exe"
if not exist "%B%" set "B=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
start "" "%B%" --user-data-dir="%TEMP%\htmlfilm" --autoplay-policy=no-user-gesture-required --kiosk --edge-kiosk-type=fullscreen --no-first-run "%F%"
