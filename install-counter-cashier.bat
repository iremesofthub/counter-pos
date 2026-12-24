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
set "MIN_FILESIZE=1048576"
set "GITHUB_TOKEN=%GITHUB_TOKEN%"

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

:: Build curl options
set "CURL_OPTS=-fL"
if not "%GITHUB_TOKEN%"=="" (
    set "CURL_OPTS=-fL -H \"Authorization: token %GITHUB_TOKEN%\""
    echo [INFO] Using GitHub token for authentication.
)

:: Download the installer (-f fails on HTTP errors like 404 instead of saving error HTML)
curl %CURL_OPTS% -o "%INSTALLER_PATH%" "%INSTALLER_URL%"

if errorlevel 1 (
    echo.
    echo [ERROR] Download failed.
    echo If the repository is private, set a GitHub Personal Access Token:
    echo   set GITHUB_TOKEN=your_pat_here
    echo   install-counter-cashier.bat
    echo.
    echo Or download manually from:
    echo   https://github.com/iremesofthub/counter-pos/releases
    if exist "%INSTALLER_PATH%" del "%INSTALLER_PATH%"
    pause
    exit /b 1
)

:: Verify file exists
if not exist "%INSTALLER_PATH%" (
    echo [ERROR] Installer file was not created.
    pause
    exit /b 1
)

:: Verify file size is larger than 1MB (a real NSIS installer is several MB)
for %%F in ("%INSTALLER_PATH%") do set FILESIZE=%%~zF
if %FILESIZE% LSS %MIN_FILESIZE% (
    echo.
    echo [ERROR] Downloaded file is too small (%FILESIZE% bytes).
    echo It may be an HTML error page instead of the real installer.
    echo Expected at least %MIN_FILESIZE% bytes (1 MB).
    del "%INSTALLER_PATH%"
    pause
    exit /b 1
)

echo.
echo [OK] Download complete: %INSTALLER_PATH% (%FILESIZE% bytes)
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
