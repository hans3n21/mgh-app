@echo off
REM Schaltet die lokale KI an DIESEM Rechner wieder ein (Gegenstueck zu
REM lokale-ki-aus.bat) und startet den Analysedienst und Ollama sofort.
REM Bleibt an, bis lokale-ki-aus.bat sie wieder ausschaltet.
cd /d "%~dp0"
if exist "services\mail-ai\data\lokale-ki-aus.txt" del "services\mail-ai\data\lokale-ki-aus.txt"

if exist "services\mail-ai\.venv\Scripts\python.exe" (
    start "MGH Mail-Analyse" /min powershell -NoProfile -ExecutionPolicy Bypass -File "services\mail-ai\Start-MailAi.ps1"
) else (
    echo HINWEIS: Der Analysedienst ist auf diesem Rechner noch nicht eingerichtet.
    echo Dafuer einmal update.bat ausfuehren ^(erster Lauf laedt mehrere GB^).
)
if exist "%LOCALAPPDATA%\Programs\Ollama\ollama app.exe" start "" "%LOCALAPPDATA%\Programs\Ollama\ollama app.exe"

echo.
echo Lokale KI ist an diesem Rechner AN.
echo Ausschalten: lokale-ki-aus.bat
echo.
pause
