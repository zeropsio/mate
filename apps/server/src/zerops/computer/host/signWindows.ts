/**
 * The sign beside the clock on Windows, drawn by the PowerShell every Windows has. It reads a line of
 * JSON whenever the words change, writes what the pressed one `says`, and ends with the program that gives
 * it words. The file is plain ASCII but for what it reads.
 *
 * @module computer/host/signWindows
 */
export const WINDOWS_SIGN = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$words = New-Object IO.StreamReader([Console]::OpenStandardInput(), (New-Object Text.UTF8Encoding $false))
$said = New-Object IO.StreamWriter([Console]::OpenStandardOutput())
$said.AutoFlush = $true

function New-Picture($closed) {
  $picture = New-Object Drawing.Bitmap 32, 32
  $draw = [Drawing.Graphics]::FromImage($picture)
  $draw.SmoothingMode = 'AntiAlias'
  $pen = New-Object Drawing.Pen ([Drawing.Color]::FromArgb(0, 204, 187)), 3
  $draw.DrawRectangle($pen, 3, 5, 26, 17)
  $draw.DrawLine($pen, 16, 22, 16, 28)
  $draw.DrawLine($pen, 9, 28, 23, 28)
  if ($closed) {
    $draw.FillEllipse([Drawing.Brushes]::Orange, 14, 14, 18, 18)
    $mark = New-Object Drawing.Pen ([Drawing.Color]::Black), 3
    $draw.DrawLine($mark, 23, 17, 23, 24)
    $draw.DrawLine($mark, 23, 26, 23, 29)
  }
  [Drawing.Icon]::FromHandle($picture.GetHicon())
}
$usual = New-Picture $false
$waits = New-Picture $true

$sign = New-Object Windows.Forms.NotifyIcon
$sign.Icon = $usual
$menu = New-Object Windows.Forms.ContextMenuStrip
$sign.ContextMenuStrip = $menu
$show = [Windows.Forms.NotifyIcon].GetMethod('ShowContextMenu', [Reflection.BindingFlags]'Instance, NonPublic')
$sign.add_MouseClick({ if ($_.Button -eq 'Left') { [void]$show.Invoke($sign, $null) } })

function Add-Words($text) {
  $item = New-Object Windows.Forms.ToolStripMenuItem ($text -replace '&', '&&')
  $item.Enabled = $false
  [void]$menu.Items.Add($item)
}
function Add-Press($text, $does) {
  $item = New-Object Windows.Forms.ToolStripMenuItem ($text -replace '&', '&&')
  $item.Tag = $does
  $item.add_Click({
    if ("$($this.Tag)" -like 'http*') { Start-Process $this.Tag } else { $said.WriteLine($this.Tag) }
  })
  [void]$menu.Items.Add($item)
}
function Set-Words($now) {
  $menu.Items.Clear()
  $mates = @($now.mates)
  for ($mate = 0; $mate -lt $mates.Count; $mate++) {
    Add-Words $mates[$mate].title
    # None from a program from before them, whose one line is all it says.
    $lines = $mates[$mate].lines
    if ($null -eq $lines) { $lines = $mates[$mate].line }
    foreach ($line in @($lines)) { Add-Words $line }
    foreach ($press in @($mates[$mate].presses)) { Add-Press $press.label $press.says }
    [void]$menu.Items.Add((New-Object Windows.Forms.ToolStripSeparator))
  }
  Add-Press 'Open Mate' $now.opens
  $closed = @($mates | Where-Object { $_.closed })
  if ($closed.Count -gt 0) {
    $sign.Icon = $waits
    # Windows takes at most 63 characters there.
    $sign.Text = $closed[0].title.Substring(0, [Math]::Min(63, $closed[0].title.Length))
  } else {
    $sign.Icon = $usual
    $sign.Text = 'Zerops Mate Connector'
  }
  $sign.Visible = $mates.Count -gt 0
}

$script:next = $words.ReadLineAsync()
$timer = New-Object Windows.Forms.Timer
$timer.Interval = 300
$timer.add_Tick({
  # Words that change under an open menu would move what the person is about to press.
  if ($menu.Visible -or -not $script:next.IsCompleted) { return }
  $line = $script:next.Result
  if ($null -eq $line) { $sign.Visible = $false; [Windows.Forms.Application]::Exit(); return }
  $script:next = $words.ReadLineAsync()
  Set-Words ($line | ConvertFrom-Json)
})
$timer.Start()
[Windows.Forms.Application]::Run()
$sign.Dispose()
`;
