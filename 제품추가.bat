@echo off
chcp 65001 >nul
cd /d "%~dp0"
where python >nul 2>nul
if %errorlevel%==0 (
    python add_product.py
) else (
    py add_product.py
)
echo.
pause
