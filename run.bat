@echo off
echo ========================================================
echo               Launching ExoQuest Web Portal
echo ========================================================
echo.

if exist "E:\anaconda3\python.exe" (
    "E:\anaconda3\python.exe" app.py
) else (
    python app.py
)

pause
