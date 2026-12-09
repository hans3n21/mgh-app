@echo off
setlocal

REM ---------------------------------------------------------------------------
REM Selbstkopie - MUSS als Erstes passieren.
REM
REM Windows liest eine laufende Batch-Datei Zeile fuer Zeile von der Platte
REM nach, gemerkt wird dabei nur die Byte-Position. Aktualisiert sich die Datei
REM mittendrin - und genau das tut dieses Skript beim "git pull", wenn es sich
REM selbst mit ausliefert - liest cmd.exe an der alten Position in der neuen
REM Datei weiter und landet mitten in irgendeiner Zeile. Am 18.08.2026 kamen so
REM Meldungen wie 'Der Befehl "codex" ... konnte nicht gefunden werden' und ein
REM Update, das mit erfundenen Fehlern abbrach, obwohl alles geklappt hatte.
REM
REM Loesung: Das Skript kopiert sich beim Start ins Temp-Verzeichnis und
REM arbeitet von dort. Die Kopie bleibt unangetastet, egal was der Pull mit der
REM Originaldatei macht. Der erste Parameter merkt sich, dass wir schon die
REM Kopie sind, der zweite traegt das Projektverzeichnis herueber.
REM ---------------------------------------------------------------------------
if not "%~1"=="--aus-kopie" (
    copy /y "%~f0" "%TEMP%\mgh-update-kopie.bat" >nul
    if errorlevel 1 (
        echo FEHLER: Konnte das Update-Skript nicht ins Temp-Verzeichnis kopieren.
        pause
        exit /b 1
    )
    call "%TEMP%\mgh-update-kopie.bat" --aus-kopie "%~dp0"
    exit /b %errorlevel%
)

REM Ab hier laufen wir aus der Kopie; %~2 ist das Projektverzeichnis.
cd /d "%~2"
if errorlevel 1 (
    echo FEHLER: Projektverzeichnis %~2 nicht gefunden.
    pause
    exit /b 1
)

echo ========================================
echo MGH App - Update
echo ========================================
echo.
echo WICHTIG: Falls die App gerade laeuft (start-mgh-app.bat oder
echo start-mgh-app-production.bat), bitte das Fenster vorher schliessen.
echo Sonst schlaegt "Datenbank-Client erzeugen" fehl (Datei gesperrt) und das
echo Update rollt auf den alten Stand zurueck.
echo.
echo Auf dem Hauptrechner geht es auch ohne dieses Fenster:
echo Einstellungen - App-Update in der App.
echo.
pause
echo.

REM Die eigentlichen Schritte stehen in scripts\app-update.ps1 - dasselbe
REM Skript nutzt der Update-Knopf in der App, damit beide Wege nicht
REM auseinanderlaufen. Es baut zuerst und aktualisiert das Datenbank-Schema
REM erst danach; scheitert ein Schritt, kehrt es zum alten Stand zurueck.
REM Das Log liegt unter .update\logs\.
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\app-update.ps1" -Mode Manual -ProjectDir "%CD%"
set "ERGEBNIS=%errorlevel%"
echo.

if "%ERGEBNIS%"=="0" (
    echo ========================================
    echo Update erfolgreich abgeschlossen!
    echo ========================================
    echo.
    echo Die App muss jetzt NEU GESTARTET werden - sonst laeuft im Speicher
    echo weiterhin die alte Version. Dazu dieselbe Datei starten wie sonst
    echo auch ^(start-mgh-app-production.bat bzw. start-mgh-app.bat^).
    echo.
    pause
    exit /b 0
)

if "%ERGEBNIS%"=="3" (
    echo Die App ist schon auf dem neuesten Stand - nichts zu tun.
    echo.
    pause
    exit /b 0
)

echo Update abgebrochen ^(siehe Meldungen oben und .update\logs\^).
echo.
pause
exit /b 1
