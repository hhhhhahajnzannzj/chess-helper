# Installs SuperChess-Setup.exe for real, opens the app and drives it like a user: floating window, reading a board, reading it
# under the floating window, arrows, an auto move, stop, uninstall. Fails the build at the first thing that does not work.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Win {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string t);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
}
'@
function Shot($name) {
  $b = New-Object Drawing.Bitmap 1024, 768
  [Drawing.Graphics]::FromImage($b).CopyFromScreen(0, 0, 0, 0, $b.Size)
  $b.Save("$pwd\shots\$name.png")
}
function WaitFor($what, $seconds, [scriptblock]$test) {
  foreach ($i in 1..($seconds * 2)) {
    try { if (& $test) { Write-Host "ok   $what"; return } } catch { }
    Start-Sleep -Milliseconds 500
  }
  Shot 'failed'
  Get-Process | Where-Object MainWindowTitle | ForEach-Object { Write-Host "window: $($_.ProcessName) '$($_.MainWindowTitle)'" }
  try { Write-Host "state: $(State | ConvertTo-Json -Compress)" } catch { }
  throw "FAIL $what"
}
New-Item -ItemType Directory -Force shots | Out-Null

$setup = Start-Process .\SuperChess-Setup.exe '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG=shots\install.log' -PassThru
if (-not $setup.WaitForExit(300000)) { throw 'FAIL the installer froze' }
if ($setup.ExitCode -ne 0) { throw "FAIL installer exit code $($setup.ExitCode)" }
$app = "$env:LOCALAPPDATA\Programs\SuperChess"
if (-not (Test-Path "$app\SuperChess.exe")) { throw 'FAIL SuperChess.exe was not installed' }
Write-Host 'ok   installed'

Start-Process "$app\SuperChess.exe"
$base = 'http://127.0.0.1:47831'
WaitFor 'the start page is served' 60 { (Invoke-WebRequest "$base/" -UseBasicParsing).Content -match '/mode\.html\?t=([0-9a-f]+)' -and ($script:token = $Matches[1]) }
$h = @{'X-SC-Token' = $token}
function State { Invoke-RestMethod "$base/api/state" -Headers $h }
function HomeState { Invoke-RestMethod "$base/api/home" -Headers $h }
function Cmd($q) { Invoke-RestMethod "$base/api/cmd?$q" -Method Post -Headers $h | Out-Null }
Start-Sleep 5
Shot '1-start-page'

Cmd 'c=float'
WaitFor 'the floating window opens' 60 { (HomeState).floating }
WaitFor 'its window is found by title' 30 { [Win]::FindWindowW([NullString]::Value, 'SuperChess Float') -ne [IntPtr]::Zero }
$float = [Win]::FindWindowW([NullString]::Value, 'SuperChess Float')
[Win]::SetWindowPos($float, [IntPtr](-1), 720, 0, 300, 400, 0x10) | Out-Null

Start-Process java -ArgumentList '.github\windows\Board.java', '.github\windows\board.png'
$start = 'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR'
WaitFor 'the board on the screen is read' 60 { (State).board -ceq $start }

[Win]::SetWindowPos($float, [IntPtr](-1), 500, 420, 300, 300, 0x10) | Out-Null        # over e2..h1
Start-Sleep 4
if ((State).board -cne $start) { Shot 'failed'; throw "FAIL board lost under the floating window: $((State).board) $((State).msg)" }
Write-Host 'ok   still read under the floating window'

Cmd 'c=marks&a=52:36:best:55%25'
Start-Sleep 3
$s = State
Write-Host "arrows drawn: $($s.arrows), left out of screen capture: $($s.unseen)"
if ($s.board -cne $start) { throw "FAIL arrows disturbed the reading: $($s.board)" }
Shot '2-under-floating-window'

Remove-Item clicks.txt -ErrorAction SilentlyContinue
Cmd 'c=move&a=52,36,'
WaitFor 'the auto move clicks both squares, one of them under the floating window' 15 { (Get-Content clicks.txt) -join ',' -eq '4 6,4 4' }

Cmd 'c=close'
WaitFor 'Stop closes the floating window' 15 { -not (HomeState).floating }

Get-Process SuperChess, java, msedge -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 2
$un = Start-Process "$app\unins000.exe" '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART' -PassThru
if (-not $un.WaitForExit(120000)) { throw 'FAIL the uninstaller froze' }
WaitFor 'uninstalled' 30 { -not (Test-Path "$app\SuperChess.exe") }
