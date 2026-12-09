<#
MGH App - Update (gemeinsam fuer update.bat und den Update-Knopf in der App)

Zwei Betriebsarten:
  -Mode Manual  Aufruf aus update.bat. Wechselt auf main, aktualisiert, baut,
                richtet die lokale KI ein. Beendet und startet die App NICHT -
                das macht man wie bisher selbst.
  -Mode Button  Aufruf aus der App (Einstellungen -> App-Update), nur auf dem
                Hauptrechner. Beendet die laufende App, aktualisiert, baut und
                startet sie wieder. Laeuft ohne Fenster; Fortschritt steht in
                .update\status.json und .update\logs\.

Reihenfolge und warum:
  1. Vorpruefung: keine geaenderten Dateien, Branch main, Fast-Forward moeglich.
  2. (Button) App beenden - sonst haelt sie die Prisma-DLL fest und
     "prisma generate" scheitert.
  3. git merge --ff-only, npm install, prisma generate.
  4. Bisheriges .next nach .next-vorher, dann bauen. "next build" schreibt in
     denselben Ordner, aus dem "next start" ausliefert; ohne die Sicherung waere
     die App nach einem fehlgeschlagenen Build kaputt.
  5. ERST NACH erfolgreichem Build: prisma migrate deploy. Scheitert der Build,
     ist die Datenbank also noch unberuehrt und der Rueckweg sauber.
  6. Bei einem Fehler in 3-5: zurueck auf den alten Commit, alte Pakete, alter
     Build.
  7. (Button) App wieder starten und warten, bis /api/health antwortet.

PowerShell liest das Skript beim Start komplett ein. Dass der Pull diese Datei
selbst ersetzt, stoert deshalb nicht (anders als bei .bat, siehe update.bat);
geaenderte Schritte wirken ab dem naechsten Lauf.

Bewusst nur ASCII in dieser Datei: Windows PowerShell 5.1 liest Skripte ohne
BOM in der ANSI-Codepage.
#>
param(
    [ValidateSet('Manual', 'Button')]
    [string]$Mode = 'Manual',
    [string]$ProjectDir = '',
    [int]$AppPid = 0,
    [string]$RequestedBy = '',
    [string]$RunId = '',
    [int]$Port = 3000
)

$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

# Darf nicht aus der laufenden App durchsickern: mit NODE_ENV=production liesse
# "npm install" die devDependencies weg, die der Build braucht. "next build"
# setzt es selbst, start-mgh-app-production.bat ebenso.
Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue

if (-not $ProjectDir) { $ProjectDir = Split-Path -Parent $PSScriptRoot }
$ProjectDir = (Resolve-Path -LiteralPath $ProjectDir).Path
Set-Location -LiteralPath $ProjectDir

if (-not $RunId) { $RunId = Get-Date -Format 'yyyyMMdd-HHmmss' }
if ($RequestedBy) {
    # Kommt aus der App Base64-kodiert, damit Anfuehrungszeichen im Namen die
    # Befehlszeile nicht zerlegen koennen.
    try { $RequestedBy = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($RequestedBy)) } catch { }
}

$StateDir = Join-Path $ProjectDir '.update'
$LogDir = Join-Path $StateDir 'logs'
$LockFile = Join-Path $StateDir 'lock'
$StatusFile = Join-Path $StateDir 'status.json'
$LogFile = Join-Path $LogDir "update-$RunId.log"
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

$Utf8 = New-Object System.Text.UTF8Encoding $false

function Write-Log([string]$Text) {
    $line = '{0}  {1}' -f (Get-Date -Format 'HH:mm:ss'), $Text
    [System.IO.File]::AppendAllText($script:LogFile, $line + "`r`n", $script:Utf8)
    if ($script:Mode -eq 'Manual') { Write-Host $Text }
}

# ---------------------------------------------------------------------------
# Sperre: nie zwei Updates gleichzeitig. Die Datei bleibt fuer die ganze
# Laufzeit offen (ohne Loesch-Freigabe). Stirbt der Prozess, gibt Windows den
# Griff frei; eine liegengebliebene Datei laesst sich dann loeschen - daran
# erkennt der naechste Lauf eine verwaiste Sperre.
# ---------------------------------------------------------------------------
$script:LockStream = $null
function Get-Lock {
    if (Test-Path -LiteralPath $LockFile) {
        try { Remove-Item -LiteralPath $LockFile -Force -ErrorAction Stop } catch { return $false }
    }
    try {
        $script:LockStream = [System.IO.File]::Open($LockFile, 'CreateNew', 'Write', 'Read')
        $bytes = $Utf8.GetBytes((@{ pid = $PID; runId = $RunId; mode = $Mode; startedAt = (Get-Date).ToString('o') } | ConvertTo-Json -Compress))
        $script:LockStream.Write($bytes, 0, $bytes.Length)
        $script:LockStream.Flush()
        return $true
    } catch {
        return $false
    }
}
function Remove-Lock {
    if ($script:LockStream) { $script:LockStream.Dispose(); $script:LockStream = $null }
    Remove-Item -LiteralPath $LockFile -Force -ErrorAction SilentlyContinue
}

# ---------------------------------------------------------------------------
# Status fuer die App (.update\status.json)
# ---------------------------------------------------------------------------
$script:Status = [ordered]@{
    runId       = $RunId
    mode        = $Mode
    state       = 'running'   # running | success | up_to_date | rolled_back | failed
    phase       = 'preflight'
    message     = ''
    from        = ''
    to          = ''
    requestedBy = $RequestedBy
    startedAt   = (Get-Date).ToString('o')
    finishedAt  = $null
    log         = "logs/update-$RunId.log"
    warnings    = @()
}
function Save-Status {
    $json = $script:Status | ConvertTo-Json -Depth 4
    $tmp = "$StatusFile.tmp"
    [System.IO.File]::WriteAllText($tmp, $json, $script:Utf8)
    Move-Item -LiteralPath $tmp -Destination $StatusFile -Force
}
function Set-Phase([string]$Phase, [string]$Label) {
    $script:Status.phase = $Phase
    Save-Status
    Write-Log ''
    Write-Log "=== $Label ==="
}
function Add-Warning([string]$Text) {
    $script:Status.warnings = @($script:Status.warnings) + $Text
    Write-Log "HINWEIS: $Text"
    Save-Status
}

# Fuehrt einen Befehl ueber cmd aus und schreibt die Ausgabe zeilenweise ins
# Log. stderr wird in cmd zusammengefuehrt, nicht in PowerShell - PS 5.1 macht
# daraus sonst Fehlerobjekte.
function Invoke-Logged([string]$CommandLine) {
    Write-Log "> $CommandLine"
    & cmd.exe /d /c "$CommandLine 2>&1" | ForEach-Object { Write-Log "  $_" }
    return $LASTEXITCODE
}
function Get-GitOut([string]$GitArgs) {
    $out = & cmd.exe /d /c "git $GitArgs 2>nul"
    if ($LASTEXITCODE -ne 0) { return $null }
    return (($out | Out-String).Trim())
}

# ---------------------------------------------------------------------------
# App beenden und starten (nur Button)
# ---------------------------------------------------------------------------
$script:AppTaskPath = $null
$script:AppTaskName = $null

function Find-AppTask {
    # Aufgabenplanung: Aufgabe, deren Aktion start-mgh-app*.bat startet. Eine
    # laufende hat Vorrang.
    try {
        $tasks = @(Get-ScheduledTask -ErrorAction Stop | Where-Object {
            $_.Actions | Where-Object { ("{0} {1}" -f $_.Execute, $_.Arguments) -like '*start-mgh-app*' }
        })
        $running = @($tasks | Where-Object { $_.State -eq 'Running' })
        if ($running.Count -gt 0) { return $running[0] }
        if ($tasks.Count -gt 0) { return $tasks[0] }
    } catch { }
    return $null
}

function Get-AppProcesses {
    # Alle Prozesse, die zu DIESER App gehoeren: der Startskript-cmd und
    # node-Prozesse, deren Befehlszeile das Projektverzeichnis und "next" enthaelt.
    $dir = $ProjectDir.ToLowerInvariant()
    @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
        $cl = "$($_.CommandLine)".ToLowerInvariant()
        $_.ProcessId -ne $PID -and (
            ($_.Name -eq 'node.exe' -and $cl.Contains($dir) -and $cl.Contains('next')) -or
            ($_.Name -eq 'cmd.exe' -and $cl.Contains('start-mgh-app'))
        )
    })
}

function Get-TreeRoot([int]$StartPid) {
    # Vom App-Prozess nach oben bis zum aeussersten cmd/node der App laufen,
    # also in der Regel bis zum cmd von start-mgh-app-production.bat
    # (cmd -> node npm -> cmd -> node next).
    $all = @{}
    Get-CimInstance Win32_Process | ForEach-Object { $all[[int]$_.ProcessId] = $_ }
    $current = $all[$StartPid]
    if (-not $current) { return $StartPid }
    for ($i = 0; $i -lt 10; $i++) {
        if ("$($current.CommandLine)" -like '*start-mgh-app*') { break }
        $parent = $all[[int]$current.ParentProcessId]
        if (-not $parent -or $parent.Name -notin @('cmd.exe', 'node.exe')) { break }
        $current = $parent
    }
    return [int]$current.ProcessId
}

function Stop-App {
    $task = Find-AppTask
    if ($task) {
        # Auch merken, wenn sie gerade nicht laeuft (App von Hand gestartet):
        # dann laeuft die App nach dem Update wieder unter der Aufgabe, wie
        # nach einem Neustart des Rechners.
        $script:AppTaskPath = $task.TaskPath
        $script:AppTaskName = $task.TaskName
    }
    if ($task -and $task.State -eq 'Running') {
        Write-Log "App laeuft als geplante Aufgabe '$($task.TaskPath)$($task.TaskName)' - beende sie."
        try { Stop-ScheduledTask -TaskPath $task.TaskPath -TaskName $task.TaskName -ErrorAction Stop }
        catch { Write-Log "Aufgabe liess sich nicht beenden: $($_.Exception.Message)" }
        Start-Sleep -Seconds 2
    }

    if ($AppPid -gt 0 -and (Get-Process -Id $AppPid -ErrorAction SilentlyContinue)) {
        $root = Get-TreeRoot $AppPid
        Write-Log "Beende App-Prozessbaum ab PID $root (App-PID $AppPid)."
        Invoke-Logged "taskkill /PID $root /T /F" | Out-Null
    }

    # Nachzuegler (z. B. ein zweites Startfenster) ebenfalls beenden und
    # warten, bis wirklich nichts mehr laeuft - sonst ist die DLL gesperrt.
    for ($i = 0; $i -lt 30; $i++) {
        $left = Get-AppProcesses
        if ($left.Count -eq 0) { Write-Log 'App ist beendet.'; return $true }
        if ($i -eq 3 -or $i -eq 15) {
            foreach ($p in $left) {
                Write-Log "Beende verbliebenen Prozess $($p.ProcessId) ($($p.Name))."
                Invoke-Logged "taskkill /PID $($p.ProcessId) /T /F" | Out-Null
            }
        }
        Start-Sleep -Seconds 1
    }
    return $false
}

function Start-App {
    if ($script:AppTaskName) {
        Write-Log "Starte geplante Aufgabe '$($script:AppTaskPath)$($script:AppTaskName)'."
        try {
            Start-ScheduledTask -TaskPath $script:AppTaskPath -TaskName $script:AppTaskName -ErrorAction Stop
            return
        } catch {
            Write-Log "Aufgabe liess sich nicht starten: $($_.Exception.Message) - starte direkt."
        }
    }
    Write-Log 'Starte start-mgh-app-production.bat (ohne Fenster).'
    Start-Process -FilePath 'cmd.exe' -ArgumentList '/d', '/c', 'start-mgh-app-production.bat' -WorkingDirectory $ProjectDir -WindowStyle Hidden
}

function Wait-AppHealthy([int]$TimeoutSec = 240) {
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    $url = "http://127.0.0.1:$Port/api/health"
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 3
        try {
            $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 10
            Write-Log "App antwortet (HTTP $($r.StatusCode))."
            return $true
        } catch [System.Net.WebException] {
            if ($_.Exception.Response) {
                Write-Log "App antwortet (HTTP $([int]$_.Exception.Response.StatusCode)) - Datenbank pruefen."
                return $true
            }
        } catch { }
    }
    return $false
}

# ---------------------------------------------------------------------------
# Ende eines Laufs
# ---------------------------------------------------------------------------
function Complete-Run([string]$State, [string]$Message) {
    $script:Status.state = $State
    $script:Status.message = $Message
    $script:Status.phase = 'done'
    $script:Status.finishedAt = (Get-Date).ToString('o')
    Save-Status
    Write-Log ''
    Write-Log "ERGEBNIS: $State - $Message"
    Remove-Lock
    # Nur die letzten 20 Logs behalten.
    Get-ChildItem -LiteralPath $LogDir -Filter 'update-*.log' | Sort-Object Name -Descending | Select-Object -Skip 20 | Remove-Item -Force -ErrorAction SilentlyContinue
    # 0 = installiert, 3 = war schon aktuell, 1 = Fehler (update.bat wertet das aus)
    if ($State -eq 'success') { exit 0 } elseif ($State -eq 'up_to_date') { exit 3 } else { exit 1 }
}

# ===========================================================================
# Ablauf
# ===========================================================================
if (-not (Get-Lock)) {
    # Kein Status schreiben: der laufende Lauf gehoert jemand anderem.
    $msg = 'Es laeuft bereits ein Update (.update\lock). Abbruch.'
    [System.IO.File]::AppendAllText($LogFile, $msg + "`r`n", $Utf8)
    if ($Mode -eq 'Manual') { Write-Host $msg }
    exit 2
}

Save-Status
Write-Log "MGH App - Update ($Mode), Lauf $RunId"
if ($RequestedBy) { Write-Log "Ausgeloest von: $RequestedBy" }
Write-Log "Projekt: $ProjectDir"

# --- 1. Vorpruefung --------------------------------------------------------
Set-Phase 'preflight' '1. Vorpruefung'

if ((Invoke-Logged 'git fetch origin main') -ne 0) {
    Complete-Run 'failed' 'git fetch fehlgeschlagen - keine Verbindung zu GitHub?'
}

# package-lock.json schreibt "npm install" um; sie stand frueher jedem Update im
# Weg. Erzeugt, keine Handarbeit - nur diese eine Datei zuruecksetzen.
Invoke-Logged 'git checkout -- package-lock.json' | Out-Null

# Vor dem Branch-Wechsel pruefen, damit ein Abbruch nichts veraendert hat.
$dirty = Get-GitOut 'status --porcelain --untracked-files=no'
if ($dirty) {
    Write-Log 'Geaenderte Dateien:'
    $dirty -split "`n" | ForEach-Object { Write-Log "  $_" }
    Complete-Run 'failed' 'Im Arbeitsordner gibt es nicht committete Aenderungen. Update abgebrochen, nichts veraendert.'
}

$branch = Get-GitOut 'rev-parse --abbrev-ref HEAD'
if ($branch -ne 'main') {
    if ($Mode -eq 'Button') {
        Complete-Run 'failed' "Arbeitsordner steht auf Branch '$branch' statt main. Bitte von Hand pruefen."
    }
    if ((Invoke-Logged 'git checkout main') -ne 0) {
        Complete-Run 'failed' "Wechsel von '$branch' auf main fehlgeschlagen. Bitte git status pruefen."
    }
}

$from = Get-GitOut 'rev-parse HEAD'
$to = Get-GitOut 'rev-parse origin/main'
$script:Status.from = $from
$script:Status.to = $to
Save-Status
Write-Log "Stand jetzt: $from"
Write-Log "Neu:         $to"

if ($from -eq $to) {
    Complete-Run 'up_to_date' 'Schon auf dem neuesten Stand.'
}
& cmd.exe /d /c "git merge-base --is-ancestor $from $to"
if ($LASTEXITCODE -ne 0) {
    Complete-Run 'failed' 'Der lokale Stand ist nicht in origin/main enthalten (eigene Commits?). Kein Fast-Forward moeglich.'
}
Invoke-Logged "git log --oneline $from..$to" | Out-Null

# --- 2. App beenden (Button) ---------------------------------------------
if ($Mode -eq 'Button') {
    Set-Phase 'stopping' '2. App beenden'
    if (-not (Stop-App)) {
        Write-Log 'App liess sich nicht vollstaendig beenden.'
        Start-App
        Complete-Run 'failed' 'Die laufende App liess sich nicht beenden. Nichts veraendert, App neu gestartet.'
    }
}

# --- 3.-7. Aktualisieren, bauen, migrieren ----------------------------------
$failedStep = $null
$migrateStarted = $false
$nextDir = Join-Path $ProjectDir '.next'
$prevDir = Join-Path $ProjectDir '.next-vorher'

do {
    Set-Phase 'pull' '3. Aenderungen holen'
    if ((Invoke-Logged "git merge --ff-only $to") -ne 0) { $failedStep = 'git merge'; break }

    Set-Phase 'install' '4. Abhaengigkeiten installieren'
    if ((Invoke-Logged 'npm install --ignore-scripts --no-audit --no-fund') -ne 0) { $failedStep = 'npm install'; break }

    # Muss gelingen: ein alter Client kennt neue Enum-Werte nicht und die App
    # stuerzt beim ersten Lesen ab (18.08.2026).
    Set-Phase 'generate' '5. Datenbank-Client erzeugen'
    if ((Invoke-Logged 'npx prisma generate') -ne 0) { $failedStep = 'prisma generate'; break }

    Set-Phase 'build' '6. App bauen'
    if (Test-Path -LiteralPath $prevDir) { Remove-Item -LiteralPath $prevDir -Recurse -Force -ErrorAction SilentlyContinue }
    if (Test-Path -LiteralPath $nextDir) {
        try { Rename-Item -LiteralPath $nextDir -NewName '.next-vorher' -ErrorAction Stop }
        catch { Write-Log "Konnte .next nicht sichern: $($_.Exception.Message)"; $failedStep = 'Build sichern (laeuft die App noch?)'; break }
    }
    if ((Invoke-Logged 'npm run build') -ne 0) { $failedStep = 'npm run build'; break }

    Set-Phase 'migrate' '7. Datenbank-Schema aktualisieren'
    $migrateStarted = $true
    if ((Invoke-Logged 'npx prisma migrate deploy') -ne 0) { $failedStep = 'prisma migrate deploy'; break }
} while ($false)

if ($failedStep) {
    # --- Rueckweg ----------------------------------------------------------
    Set-Phase 'rollback' 'Rueckweg: alter Stand wird wiederhergestellt'
    Write-Log "Fehlgeschlagen bei: $failedStep"
    $rollbackOk = $true
    # --keep statt --hard: laesst lokale Aenderungen in Ruhe (es sollte keine
    # geben, die Vorpruefung hat das sichergestellt - aber sicher ist sicher).
    if ((Invoke-Logged "git reset --keep $from") -ne 0) { $rollbackOk = $false }
    if ((Invoke-Logged 'npm install --ignore-scripts --no-audit --no-fund') -ne 0) { $rollbackOk = $false }
    if ((Invoke-Logged 'npx prisma generate') -ne 0) { $rollbackOk = $false }
    if (Test-Path -LiteralPath $prevDir) {
        if (Test-Path -LiteralPath $nextDir) { Remove-Item -LiteralPath $nextDir -Recurse -Force -ErrorAction SilentlyContinue }
        try { Rename-Item -LiteralPath $prevDir -NewName '.next' -ErrorAction Stop; Write-Log 'Alter Build wiederhergestellt.' }
        catch { Write-Log "Alter Build liess sich nicht zurueckholen: $($_.Exception.Message)"; $rollbackOk = $false }
    }
    if ($migrateStarted) {
        Add-Warning 'Die Datenbank-Migration ist fehlgeschlagen und wurde evtl. teilweise angewendet. Bitte "npx prisma migrate status" pruefen.'
    }

    $msg = "Update fehlgeschlagen bei '$failedStep'."
    if ($Mode -eq 'Button') {
        Set-Phase 'starting' 'App wieder starten (alter Stand)'
        Start-App
        if (-not (Wait-AppHealthy)) { $rollbackOk = $false; $msg += ' Die App antwortet danach nicht.' }
    }
    if ($rollbackOk) {
        Complete-Run 'rolled_back' "$msg Der alte Stand ist wiederhergestellt."
    } else {
        Complete-Run 'failed' "$msg Der Rueckweg hat nicht vollstaendig geklappt - bitte am Hauptrechner pruefen (Log)."
    }
}

# --- 8. Lokale KI -------------------------------------------------------------
# Nur beim Update von Hand. Auf dem Hauptrechner (Knopf) laeuft keine lokale
# KI; der erste Lauf laedt mehrere GB und die Auszeit wuerde unnoetig lang.
$localAiInstaller = Join-Path $ProjectDir 'services\mail-ai\Install-LocalAi.ps1'
if ($Mode -eq 'Manual' -and (Test-Path -LiteralPath $localAiInstaller)) {
    Set-Phase 'local_ai' '8. Lokale KI einrichten bzw. aktualisieren'
    # Eigener Prozess, damit seine Ausgabe live erscheint und seine Fehler den
    # Update-Lauf nicht abbrechen.
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $localAiInstaller
    if ($LASTEXITCODE -ne 0) {
        Add-Warning 'Die lokale KI ist nicht vollstaendig eingerichtet. Die App funktioniert trotzdem, dann nur mit den Regeln.'
    }
} elseif ($Mode -eq 'Button' -and (Test-Path -LiteralPath (Join-Path $ProjectDir 'services\mail-ai\.venv'))) {
    Add-Warning 'Die lokale KI ist auf diesem Rechner eingerichtet, wird beim Update per Knopf aber nicht aktualisiert. Bei Bedarf update.bat ausfuehren.'
}

# --- 9. App starten (Button) -------------------------------------------------
if ($Mode -eq 'Button') {
    Set-Phase 'starting' '9. App starten'
    Start-App
    if (-not (Wait-AppHealthy)) {
        Complete-Run 'failed' 'Update installiert, aber die App antwortet nach dem Start nicht. Bitte am Hauptrechner pruefen (Log).'
    }
    Complete-Run 'success' 'Update installiert, die App laeuft mit dem neuen Stand.'
}

Complete-Run 'success' 'Update installiert. Die App jetzt neu starten (start-mgh-app-production.bat bzw. start-mgh-app.bat).'
