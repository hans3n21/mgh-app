@echo off
REM Schaltet die lokale KI an DIESEM Rechner aus: Personenerkennung (Python-
REM Analysedienst), KI-Vorschlaege und Ollama. Bleibt aus - auch nach Neustart
REM und Updates -, bis lokale-ki-an.bat sie wieder einschaltet. Die App laeuft
REM weiter und erkennt Namen/Adressen dann nur ueber die Regeln.
REM Die anderen Rechner sind nicht betroffen (Schalter ist eine Datei hier).
cd /d "%~dp0"
if not exist "services\mail-ai\data" mkdir "services\mail-ai\data"
echo Lokale KI an diesem Rechner aus. Loeschen oder lokale-ki-an.bat schaltet sie ein.> "services\mail-ai\data\lokale-ki-aus.txt"

REM Laufenden Analysedienst und Ollama beenden, damit der Speicher sofort frei wird.
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter 'Name=''python.exe''' | Where-Object { $_.CommandLine -like '*services\mail-ai*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -Confirm:$false }; Get-Process -Name 'ollama app','ollama' -ErrorAction SilentlyContinue | Stop-Process -Force -Confirm:$false"

echo.
echo Lokale KI ist an diesem Rechner AUS.
echo Die App muss dafuer nicht neu gestartet werden.
echo Wieder einschalten: lokale-ki-an.bat
echo.
pause
