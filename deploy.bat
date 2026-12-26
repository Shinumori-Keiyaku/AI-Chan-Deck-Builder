@echo off
setlocal

:: Run from this script's directory regardless of where it is launched.
cd /d "%~dp0"

echo ==================================================
echo   AI-Chan Deck Builder - GitHub Pages Deploy
echo ==================================================
echo.

:: 1. Build the production bundle (runs tsc + vite build).
echo [1/2] Building production bundle...
call npm.cmd run build
if errorlevel 1 (
    echo.
    echo [ERROR] Build failed. Deploy aborted.
    exit /b 1
)

:: 2. Publish the dist folder to the gh-pages branch.
echo.
echo [2/2] Publishing to GitHub Pages...
call npm.cmd run deploy
if errorlevel 1 (
    echo.
    echo [ERROR] Deploy failed.
    exit /b 1
)

echo.
echo ==================================================
echo   Deploy finished successfully!
echo   https://Shinumori-Keiyaku.github.io/AI-Chan-Deck-Builder/
echo ==================================================

endlocal
