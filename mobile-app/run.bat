@echo off
set "PATH=%LOCALAPPDATA%\nvm\v22.14.0;%PATH%"
echo ===================================================
echo     Starting SmartRental Mobile App (Expo Go)
for /f "delims=" %%v in ('node -v') do echo     Node version: %%v
echo ===================================================
call npx expo start --lan --clear
