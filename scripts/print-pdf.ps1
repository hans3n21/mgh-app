<#
  Druckt ein PDF (z. B. ein DHL-Label) auf einen Windows-Drucker, ohne
  zusaetzliche Programme: Windows zeichnet die Seiten ueber seine eingebaute
  PDF-Funktion (Windows.Data.Pdf), danach geht jede Seite als Bild an den
  Drucker. Gezeichnet wird in der Aufloesung des Druckers (Zebra GK420d:
  203 dpi), damit Barcodes nicht nachtraeglich verkleinert werden.

  Aufruf durch die App (lib/shop/print.ts):
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\print-pdf.ps1 -Pdf <datei> -Printer <name>
  -List gibt nur die Druckernamen aus. -OutFile druckt in eine Datei (zum
  Testen mit "Microsoft Print to PDF").
#>
param(
  [string]$Pdf,
  [string]$Printer,
  [string]$OutFile,
  [switch]$List
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing

if ($List) {
  [System.Drawing.Printing.PrinterSettings]::InstalledPrinters | ForEach-Object { $_ }
  exit 0
}
if (-not $Pdf -or -not $Printer) { throw 'Pdf und Printer angeben.' }

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]

$asTaskMethods = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$asTaskOp = $asTaskMethods | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
$asTaskAction = $asTaskMethods | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' } | Select-Object -First 1

function Wait-Op($op, [Type]$type) {
  $task = $asTaskOp.MakeGenericMethod($type).Invoke($null, @($op))
  $null = $task.Wait(-1)
  return $task.Result
}
function Wait-Action($op) {
  $task = $asTaskAction.Invoke($null, @($op))
  $null = $task.Wait(-1)
}

# Drucker pruefen und Aufloesung/Seitengroesse lesen
$doc = New-Object System.Drawing.Printing.PrintDocument
$doc.PrinterSettings.PrinterName = $Printer
if (-not $doc.PrinterSettings.IsValid) { throw "Drucker nicht gefunden: $Printer" }
if ($OutFile) {
  $doc.PrinterSettings.PrintToFile = $true
  $doc.PrinterSettings.PrintFileName = $OutFile
}
$doc.DocumentName = [System.IO.Path]::GetFileName($Pdf)
$ps = $doc.DefaultPageSettings
$dpiX = [Math]::Max(96, $ps.PrinterResolution.X)
$dpiY = [Math]::Max(96, $ps.PrinterResolution.Y)
if ($ps.PrinterResolution.X -le 0) { $dpiX = 203; $dpiY = 203 }
# Seitengroesse des Druckers in 1/100 Zoll
$pageW = $ps.Bounds.Width
$pageH = $ps.Bounds.Height

$file = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync((Resolve-Path -LiteralPath $Pdf).Path)) ([Windows.Storage.StorageFile])
$pdfDoc = Wait-Op ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])

$pages = New-Object System.Collections.ArrayList
for ($i = 0; $i -lt $pdfDoc.PageCount; $i++) {
  $page = $pdfDoc.GetPage([uint32]$i)
  # PDF-Seite in 1/100 Zoll (PdfPage.Size ist in 1/96 Zoll)
  $w = $page.Size.Width / 96 * 100
  $h = $page.Size.Height / 96 * 100
  # Quer liegende Seite auf hochkantem Label (oder umgekehrt): drehen
  $rotate = (($w -gt $h) -ne ($pageW -gt $pageH)) -and ($pageW -ne $pageH)
  $fitW = if ($rotate) { $h } else { $w }
  $fitH = if ($rotate) { $w } else { $h }
  $scale = [Math]::Min($pageW / $fitW, $pageH / $fitH)
  $drawW = $fitW * $scale
  $drawH = $fitH * $scale

  # Genau in Druckerpunkten zeichnen
  $opts = New-Object Windows.Data.Pdf.PdfPageRenderOptions
  $pxW = if ($rotate) { $drawH } else { $drawW }
  $pxH = if ($rotate) { $drawW } else { $drawH }
  $opts.DestinationWidth = [uint32][Math]::Round($pxW / 100 * $(if ($rotate) { $dpiY } else { $dpiX }))
  $opts.DestinationHeight = [uint32][Math]::Round($pxH / 100 * $(if ($rotate) { $dpiX } else { $dpiY }))
  $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
  Wait-Action ($page.RenderToStreamAsync($stream, $opts))
  $stream.Seek(0)
  $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStream($stream)
  $img = [System.Drawing.Image]::FromStream($net)
  if ($rotate) { $img.RotateFlip([System.Drawing.RotateFlipType]::Rotate90FlipNone) }
  $null = $pages.Add(@{ Image = $img; W = $drawW; H = $drawH })
  $page.Dispose()
}
if ($pages.Count -eq 0) { throw 'Das PDF hat keine Seiten.' }

$script:index = 0
$doc.add_PrintPage({
  param($sender, $e)
  $p = $pages[$script:index]
  $g = $e.Graphics
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
  # Nullpunkt auf die Blattkante legen (nicht auf den Druckrand)
  $g.TranslateTransform(-$e.PageSettings.HardMarginX, -$e.PageSettings.HardMarginY)
  $g.DrawImage($p.Image, [single]0, [single]0, [single]$p.W, [single]$p.H)
  $script:index++
  $e.HasMorePages = $script:index -lt $pages.Count
})
$doc.Print()
foreach ($p in $pages) { $p.Image.Dispose() }
Write-Output "gedruckt: $($pages.Count) Seite(n) auf $Printer"
