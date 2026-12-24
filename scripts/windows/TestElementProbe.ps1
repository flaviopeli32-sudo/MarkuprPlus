$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$form = New-Object System.Windows.Forms.Form
$form.StartPosition = 'Manual'
$form.Location = [Drawing.Point]::new(25,25)
$button = New-Object System.Windows.Forms.Button
$button.Text = 'Save example'
$button.Dock = 'Fill'
$form.Controls.Add($button)
try {
  $form.Show()
  [System.Windows.Forms.Application]::DoEvents()
  $point = $button.PointToScreen([Drawing.Point]::new(50,50))
  $file = Resolve-Path '.\release\win-unpacked\resources\build\ElementProbe.exe'
  $proc = Start-Process -FilePath $file.Path -ArgumentList @($point.X,$point.Y,0,$form.Handle.ToInt64()) -PassThru -NoNewWindow -RedirectStandardOutput "$env:RUNNER_TEMP\element-test.json"
  $timer = [Diagnostics.Stopwatch]::StartNew()
  while (!$proc.HasExited -and $timer.ElapsedMilliseconds -lt 8000) {
    [System.Windows.Forms.Application]::DoEvents()
    Start-Sleep -Milliseconds 10
  }
  if (!$proc.HasExited) { $proc.Kill(); throw 'Probe timeout' }
  $proc.WaitForExit()
  $hit = Get-Content -Raw "$env:RUNNER_TEMP\element-test.json" | ConvertFrom-Json
  if ($hit.name -ne 'Save example' -or $hit.role -ne 'Button' -or $hit.width -lt 1) { throw 'Button detection failed' }
  Write-Host "Identified $($hit.name) as $($hit.role), $($hit.width) x $($hit.height)"
} finally { $form.Dispose() }
