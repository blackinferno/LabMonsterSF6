param(
    [string]$Repo = "blackinferno/LabMonsterSF6",
    [switch]$SkipUpdateCheck,
    [switch]$NoLaunch,
    [switch]$ShowCompletionReport
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Get-ScriptRoot {
    if ($PSScriptRoot) {
        return $PSScriptRoot
    }
    if ($PSCommandPath) {
        return Split-Path -Parent $PSCommandPath
    }
    throw "Unable to resolve script root path."
}

function Resolve-AppRoot([string]$ScriptRoot) {
    $candidateLocal = Join-Path $ScriptRoot "index.html"
    if (Test-Path $candidateLocal) {
        return $ScriptRoot
    }
    $parent = Split-Path -Parent $ScriptRoot
    $candidateParent = Join-Path $parent "index.html"
    if (Test-Path $candidateParent) {
        return $parent
    }
    throw "Could not resolve app root from script root: $ScriptRoot"
}

function New-UpdateRunContext([string]$AppRoot) {
    $logDir = Join-Path $AppRoot "logs"
    if (-not (Test-Path $logDir)) {
        New-Item -Path $logDir -ItemType Directory -Force | Out-Null
    }
    $stamp = Get-Date -Format "yyyyMMdd_HHmmss"
    return [ordered]@{
        StartedAt = Get-Date
        LogDir = $logDir
        LogPath = Join-Path $logDir ("update_$stamp.log")
        ReportPath = Join-Path $logDir "update_last_report.txt"
        Status = "Started"
        LocalVersion = ""
        LatestVersion = ""
        LatestTag = ""
        Applied = $false
        Error = ""
        FilesCopied = 0
        AssetsSynced = $false
        IndexUpdated = $false
        LauncherStaged = $false
        ExeUpdated = $false
    }
}

function Write-UpdateLog($Context, [string]$Message) {
    $line = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Message
    Write-Host $line
    if ($Context -and $Context.LogPath) {
        Add-Content -Path $Context.LogPath -Value $line -Encoding UTF8
    }
}

function Write-UpdateWarning($Context, [string]$Message) {
    $line = "[{0}] WARNING: {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Message
    Write-Warning $Message
    if ($Context -and $Context.LogPath) {
        Add-Content -Path $Context.LogPath -Value $line -Encoding UTF8
    }
}

function Write-UpdateReport($Context) {
    if (-not $Context) { return }
    $finished = Get-Date
    $duration = [int][Math]::Round(($finished - $Context.StartedAt).TotalSeconds)
    $lines = @(
        "Lab Monster SF6 Update Report",
        "Status: $($Context.Status)",
        "Started: $($Context.StartedAt.ToString('yyyy-MM-dd HH:mm:ss'))",
        "Finished: $($finished.ToString('yyyy-MM-dd HH:mm:ss'))",
        "Duration: $duration sec",
        "Local Version: $($Context.LocalVersion)",
        "Latest Version: $($Context.LatestVersion)",
        "Latest Tag: $($Context.LatestTag)",
        "Applied Update: $($Context.Applied)",
        "Assets Synced: $($Context.AssetsSynced)",
        "Index Updated: $($Context.IndexUpdated)",
        "Launcher Update Staged: $($Context.LauncherStaged)",
        "Launcher EXE Updated: $($Context.ExeUpdated)",
        "Files Copied/Updated: $($Context.FilesCopied)",
        "Log: $($Context.LogPath)"
    )
    if ([string]$Context.Error) {
        $lines += "Error: $($Context.Error)"
    }
    $text = ($lines -join [Environment]::NewLine)
    Set-Content -Path $Context.ReportPath -Value $text -Encoding UTF8
}

function Show-UpdateCompletionPopup($Context) {
    if (-not $Context) { return }
    $report = ""
    if ($Context.ReportPath -and (Test-Path $Context.ReportPath)) {
        $report = Get-Content -Path $Context.ReportPath -Raw -ErrorAction SilentlyContinue
    }
    if (-not $report) {
        $report = "Update finished. Report: $($Context.ReportPath)"
    }
    try {
        Add-Type -AssemblyName PresentationFramework -ErrorAction Stop
        [System.Windows.MessageBox]::Show($report, "Lab Monster SF6 Update", "OK", "Information") | Out-Null
    }
    catch {
        try {
            $shell = New-Object -ComObject WScript.Shell
            [void]$shell.Popup($report, 0, "Lab Monster SF6 Update", 64)
        }
        catch {
            Write-Host $report
        }
    }
}

function Parse-SemVer([string]$Value) {
    $raw = ([string]$Value).Trim()
    if ($raw.StartsWith("v", [System.StringComparison]::OrdinalIgnoreCase)) {
        $raw = $raw.Substring(1)
    }
    $parts = $raw.Split(".")
    $out = @(0, 0, 0)
    for ($i = 0; $i -lt 3; $i++) {
        $n = 0
        if ($i -lt $parts.Length) {
            [void][int]::TryParse($parts[$i], [ref]$n)
        }
        $out[$i] = $n
    }
    return $out
}

function Compare-SemVer([string]$A, [string]$B) {
    $av = Parse-SemVer $A
    $bv = Parse-SemVer $B
    for ($i = 0; $i -lt 3; $i++) {
        if ($av[$i] -gt $bv[$i]) { return 1 }
        if ($av[$i] -lt $bv[$i]) { return -1 }
    }
    return 0
}

function Get-LocalVersion([string]$AppRoot) {
    $updatesTxt = Join-Path $AppRoot "assets\data\updates.txt"
    if (Test-Path $updatesTxt) {
        $content = Get-Content -Path $updatesTxt -Raw -ErrorAction SilentlyContinue
        if ($content) {
            $m = [regex]::Match($content, "(?im)^\s*CURRENT_VERSION:\s*([^\s]+)\s*$")
            if ($m.Success) {
                return $m.Groups[1].Value.Trim()
            }
        }
    }

    $indexPath = Join-Path $AppRoot "index.html"
    if (Test-Path $indexPath) {
        $html = Get-Content -Path $indexPath -Raw -ErrorAction SilentlyContinue
        if ($html) {
            $m = [regex]::Match($html, 'data-version="([^"]+)"')
            if ($m.Success) {
                return $m.Groups[1].Value.Trim()
            }
        }
    }

    return "0.0.0"
}

function Get-GitHubJson([string]$Url) {
    $headers = @{
        "User-Agent" = "LabMonsterLauncher"
        "Accept" = "application/vnd.github+json"
    }
    $token = [string]$env:GITHUB_TOKEN
    if ($token.Trim()) {
        $headers["Authorization"] = "Bearer $token"
    }
    return Invoke-RestMethod -Uri $Url -Headers $headers -Method Get -TimeoutSec 20
}

function Get-LatestReleaseTag([string]$RepoName) {
    $release = Get-GitHubJson "https://api.github.com/repos/$RepoName/releases/latest"
    $tag = [string]$release.tag_name
    if (-not $tag.Trim()) {
        throw "Latest release tag is missing."
    }
    return $tag.Trim()
}

function Sync-DirectoryMirror([string]$SourceDir, [string]$TargetDir, $Context = $null) {
    if (-not (Test-Path $SourceDir)) {
        throw "Source directory missing: $SourceDir"
    }
    if (-not (Test-Path $TargetDir)) {
        New-Item -Path $TargetDir -ItemType Directory -Force | Out-Null
    }
    $output = & robocopy $SourceDir $TargetDir /MIR /R:2 /W:1 /NP 2>&1
    $code = $LASTEXITCODE
    if ($Context) {
        foreach ($line in $output) {
            if ([string]$line) {
                Add-Content -Path $Context.LogPath -Value ([string]$line) -Encoding UTF8
            }
        }
        $copied = 0
        foreach ($line in $output) {
            $text = [string]$line
            if ($text -match "^\s*Files\s*:\s+(.+)$") {
                $columns = $matches[1] -split "\s+"
                if ($columns.Length -ge 2) {
                    [void][int]::TryParse($columns[1], [ref]$copied)
                }
            }
        }
        $Context.FilesCopied = [int]$Context.FilesCopied + $copied
    }
    if ($code -ge 8) {
        throw "robocopy failed with exit code $code while syncing '$SourceDir' -> '$TargetDir'."
    }
}

function Apply-Update([string]$RepoName, [string]$Tag, [string]$AppRoot, $Context = $null) {
    Write-UpdateLog $Context "[update] Downloading $Tag ..."
    $tmpRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("labmonster_update_" + [guid]::NewGuid().ToString("N"))
    $zipPath = Join-Path $tmpRoot "release.zip"
    $extractDir = Join-Path $tmpRoot "extract"
    New-Item -Path $tmpRoot -ItemType Directory -Force | Out-Null
    New-Item -Path $extractDir -ItemType Directory -Force | Out-Null

    try {
        $zipUrl = "https://github.com/$RepoName/archive/refs/tags/$Tag.zip"
        Write-UpdateLog $Context "[update] Download URL: $zipUrl"
        Invoke-WebRequest -Uri $zipUrl -OutFile $zipPath -TimeoutSec 120
        Write-UpdateLog $Context "[update] Downloaded archive: $zipPath"
        Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force
        Write-UpdateLog $Context "[update] Extracted archive: $extractDir"

        $runtimeDir = Get-ChildItem -Path $extractDir -Recurse -Directory -Filter "sf6_viewer_unified" |
            Select-Object -First 1
        if (-not $runtimeDir) {
            throw "Could not find 'sf6_viewer_unified' in downloaded package."
        }

        $srcRoot = $runtimeDir.FullName
        $srcAssets = Join-Path $srcRoot "assets"
        $dstAssets = Join-Path $AppRoot "assets"
        Sync-DirectoryMirror -SourceDir $srcAssets -TargetDir $dstAssets -Context $Context
        if ($Context) { $Context.AssetsSynced = $true }

        $srcIndex = Join-Path $srcRoot "index.html"
        $dstIndex = Join-Path $AppRoot "index.html"
        if (-not (Test-Path $srcIndex)) {
            throw "Downloaded package is missing index.html"
        }
        Copy-Item -Path $srcIndex -Destination $dstIndex -Force
        if ($Context) {
            $Context.IndexUpdated = $true
            $Context.FilesCopied = [int]$Context.FilesCopied + 1
        }

        $srcLauncherDir = Join-Path $srcRoot "launcher"
        $dstLauncherDir = Join-Path $AppRoot "launcher"
        if (-not (Test-Path $dstLauncherDir)) {
            New-Item -Path $dstLauncherDir -ItemType Directory -Force | Out-Null
        }
        if (Test-Path $srcLauncherDir) {
            $srcPs = Join-Path $srcLauncherDir "Start_LabMonster.ps1"
            if (Test-Path $srcPs) {
                $dstPs = Join-Path $dstLauncherDir "Start_LabMonster.ps1.new"
                Copy-Item -Path $srcPs -Destination $dstPs -Force
                if ($Context) {
                    $Context.LauncherStaged = $true
                    $Context.FilesCopied = [int]$Context.FilesCopied + 1
                }
            }
            $srcUpdateBat = Join-Path $srcLauncherDir "Update_LabMonster.bat"
            if (Test-Path $srcUpdateBat) {
                # Stage updater BAT as .new to avoid replacing a currently running batch file.
                $dstUpdateBat = Join-Path $dstLauncherDir "Update_LabMonster.bat.new"
                Copy-Item -Path $srcUpdateBat -Destination $dstUpdateBat -Force
                if ($Context) {
                    $Context.LauncherStaged = $true
                    $Context.FilesCopied = [int]$Context.FilesCopied + 1
                }
            }
        }
        else {
            # Backward compatibility for older packages that kept launcher files at root.
            $srcPsLegacy = Join-Path $srcRoot "Start_LabMonster.ps1"
            if (Test-Path $srcPsLegacy) {
                $dstPs = Join-Path $dstLauncherDir "Start_LabMonster.ps1.new"
                Copy-Item -Path $srcPsLegacy -Destination $dstPs -Force
                if ($Context) {
                    $Context.LauncherStaged = $true
                    $Context.FilesCopied = [int]$Context.FilesCopied + 1
                }
            }
            $srcUpdateBatLegacy = Join-Path $srcRoot "Update_LabMonster.bat"
            if (Test-Path $srcUpdateBatLegacy) {
                # Stage updater BAT as .new to avoid replacing a currently running batch file.
                $dstUpdateBat = Join-Path $dstLauncherDir "Update_LabMonster.bat.new"
                Copy-Item -Path $srcUpdateBatLegacy -Destination $dstUpdateBat -Force
                if ($Context) {
                    $Context.LauncherStaged = $true
                    $Context.FilesCopied = [int]$Context.FilesCopied + 1
                }
            }
        }
        $srcExe = Join-Path $srcRoot "Start_LabMonster.exe"
        if (Test-Path $srcExe) {
            $dstExe = Join-Path $AppRoot "Start_LabMonster.exe"
            Copy-Item -Path $srcExe -Destination $dstExe -Force
            if ($Context) {
                $Context.ExeUpdated = $true
                $Context.FilesCopied = [int]$Context.FilesCopied + 1
            }
        }

        if ($Context) {
            $Context.Applied = $true
            $Context.Status = "Updated"
        }
        Write-UpdateLog $Context "[update] Update applied: $Tag"
    }
    finally {
        if (Test-Path $tmpRoot) {
            Remove-Item -Path $tmpRoot -Recurse -Force -ErrorAction SilentlyContinue
            Write-UpdateLog $Context "[update] Cleaned temp folder: $tmpRoot"
        }
    }
}

function Finalize-LauncherSelfUpdate([string]$ScriptRoot) {
    $pairs = @(
        @{
            NewPath = Join-Path $ScriptRoot "Start_LabMonster.ps1.new"
            CurrentPath = Join-Path $ScriptRoot "Start_LabMonster.ps1"
        },
        @{
            NewPath = Join-Path $ScriptRoot "Update_LabMonster.bat.new"
            CurrentPath = Join-Path $ScriptRoot "Update_LabMonster.bat"
        }
    )

    foreach ($pair in $pairs) {
        $newPath = [string]$pair.NewPath
        $currentPath = [string]$pair.CurrentPath
        if (-not (Test-Path $newPath)) {
            continue
        }
        try {
            Move-Item -Path $newPath -Destination $currentPath -Force
        }
        catch {
            Write-Warning ("Failed to finalize launcher self-update file '{0}': {1}" -f $currentPath, $_.Exception.Message)
        }
    }
}

$scriptRoot = Get-ScriptRoot
$appRoot = Resolve-AppRoot -ScriptRoot $scriptRoot
$updateContext = New-UpdateRunContext -AppRoot $appRoot
$indexPath = Join-Path $appRoot "index.html"
if (-not (Test-Path $indexPath)) {
    throw "index.html not found: $indexPath"
}

Finalize-LauncherSelfUpdate -ScriptRoot $scriptRoot

try {
    Write-UpdateLog $updateContext "[update] App root: $appRoot"
    Write-UpdateLog $updateContext "[update] Log file: $($updateContext.LogPath)"
    if (-not $SkipUpdateCheck) {
        $localVersion = Get-LocalVersion -AppRoot $appRoot
        $latestTag = Get-LatestReleaseTag -RepoName $Repo
        $latestVersion = ($latestTag -replace "^[vV]", "")
        $updateContext.LocalVersion = $localVersion
        $updateContext.LatestVersion = $latestVersion
        $updateContext.LatestTag = $latestTag

        Write-UpdateLog $updateContext "[update] Local version: $localVersion"
        Write-UpdateLog $updateContext "[update] Latest version: $latestVersion ($latestTag)"

        if ((Compare-SemVer $latestVersion $localVersion) -gt 0) {
            Apply-Update -RepoName $Repo -Tag $latestTag -AppRoot $appRoot -Context $updateContext
        }
        else {
            $updateContext.Status = "Already up to date"
            Write-UpdateLog $updateContext "[update] Already up to date."
        }
    }
    else {
        $updateContext.Status = "Skipped"
        Write-UpdateLog $updateContext "[update] Update check skipped."
    }
}
catch {
    $updateContext.Status = "Failed"
    $updateContext.Error = $_.Exception.Message
    Write-UpdateWarning $updateContext ("Update check failed: " + $_.Exception.Message)
    Write-UpdateWarning $updateContext "Starting current local version."
}
finally {
    Write-UpdateReport $updateContext
    Write-UpdateLog $updateContext "[update] Report file: $($updateContext.ReportPath)"
    if ($ShowCompletionReport) {
        Show-UpdateCompletionPopup $updateContext
    }
}

if (-not $NoLaunch) {
    Start-Process -FilePath $indexPath | Out-Null
}
