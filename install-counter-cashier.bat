@echo off
:: Counter Cashier - Installer Downloader & Runner
:: Downloads the latest Windows installer from GitHub Releases and installs it.

setlocal enabledelayedexpansion

echo ========================================
echo  Counter Cashier - Installer Downloader
echo ========================================
echo.

set "INSTALLER_URL=https://github.com/iremesofthub/counter-pos/releases/download/v0.1.3/CounterCashier-Setup-0.1.3.exe"
set "INSTALLER_NAME=CounterCashier-Setup-0.1.3.exe"
set "DOWNLOAD_DIR=%USERPROFILE%\Downloads"
set "INSTALLER_PATH=%DOWNLOAD_DIR%\%INSTALLER_NAME%"

echo Downloading installer from:
echo   %INSTALLER_URL%
echo Saving to:
echo   %INSTALLER_PATH%
echo.

:: Check if curl is available
where curl >nul 2>&1
if errorlevel 1 (
    echo [ERROR] curl is not available on this system.
    echo Please install curl or download the installer manually from:
    echo   https://github.com/iremesofthub/counter-pos/releases
    pause
    exit /b 1
)

:: Download the installer
curl -L -o "%INSTALLER_PATH%" "%INSTALLER_URL%"

if errorlevel 1 (
    echo [ERROR] Download failed. Please check your internet connection.
    pause
    exit /b 1
)

if not exist "%INSTALLER_PATH%" (
    echo [ERROR] Installer file was not created.
    pause
    exit /b 1
)

echo.
echo [OK] Download complete: %INSTALLER_PATH%
echo.

:: Run the installer
echo Installing Counter Cashier...
"%INSTALLER_PATH%"

if errorlevel 1 (
    echo.
    echo [WARNING] The installer returned an error. It may still have installed.
    echo If Counter Cashier does not start, run the installer manually.
) else (
    echo.
    echo [OK] Counter Cashier has been installed.
)

echo.
echo You can now launch Counter Cashier from the Start Menu or desktop shortcut.
pause
