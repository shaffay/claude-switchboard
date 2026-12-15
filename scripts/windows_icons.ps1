# Prints {"claude": "<png base64>", ...}: each tool's icon, read from its own app on this computer.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -Namespace Switchboard -Name Icons -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)]
public static extern uint PrivateExtractIcons(string file, int index, int cx, int cy, IntPtr[] icons, uint[] ids, uint count, uint flags);
'@
$size = 64

function Get-StoreIcon($name) {
    $app = Get-AppxPackage -Name $name | Sort-Object Version -Descending | Select-Object -First 1
    if (-not $app) { return $null }
    $file = Join-Path $app.InstallLocation 'Assets\Square44x44Logo.targetsize-256_altform-unplated.png'
    if (Test-Path -LiteralPath $file) { return [System.Drawing.Image]::FromFile($file) }
}

function Get-ExeIcon($file) {
    if (-not (Test-Path -LiteralPath $file)) { return $null }
    $handles = New-Object IntPtr[] 1
    $found = [Switchboard.Icons]::PrivateExtractIcons($file, 0, $size, $size, $handles, (New-Object uint32[] 1), 1, 0)
    if ($found -ge 1 -and $handles[0] -ne [IntPtr]::Zero) { return [System.Drawing.Icon]::FromHandle($handles[0]).ToBitmap() }
}

# The ChatGPT mark is plain white, so it gets a dark tile to stay visible in a light theme.
function ConvertTo-Png($image, $onTile) {
    $canvas = New-Object System.Drawing.Bitmap $size, $size
    $draw = [System.Drawing.Graphics]::FromImage($canvas)
    $draw.SmoothingMode = 'AntiAlias'
    $draw.InterpolationMode = 'HighQualityBicubic'
    $inset = 0
    if ($onTile) {
        $inset = 10
        $round = 28
        $tile = New-Object System.Drawing.Drawing2D.GraphicsPath
        $tile.AddArc(0, 0, $round, $round, 180, 90)
        $tile.AddArc($size - $round - 1, 0, $round, $round, 270, 90)
        $tile.AddArc($size - $round - 1, $size - $round - 1, $round, $round, 0, 90)
        $tile.AddArc(0, $size - $round - 1, $round, $round, 90, 90)
        $tile.CloseFigure()
        $draw.FillPath([System.Drawing.Brushes]::Black, $tile)
    }
    $draw.DrawImage($image, $inset, $inset, $size - 2 * $inset, $size - 2 * $inset)
    $out = New-Object System.IO.MemoryStream
    $canvas.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
    [Convert]::ToBase64String($out.ToArray())
}

$programs = Join-Path $env:LOCALAPPDATA 'Programs'
$sources = [ordered]@{
    claude      = { Get-StoreIcon 'Claude' }
    codex       = { Get-StoreIcon 'OpenAI.Codex' }
    # Grok Build ships inside the Cursor app and shares its icon.
    grok        = { Get-ExeIcon (Join-Path $programs 'cursor\Cursor.exe') }
    antigravity = { Get-ExeIcon (Join-Path $programs 'antigravity\Antigravity.exe') }
}
$icons = @{}
foreach ($name in $sources.Keys) {
    try {
        $image = & $sources[$name]
        if ($image) { $icons[$name] = ConvertTo-Png $image ($name -eq 'codex') }
    } catch { }
}
$icons | ConvertTo-Json -Compress
