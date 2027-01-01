[CmdletBinding()]
param(
    [switch]$Yes,
    [string]$Agents,
    [string]$Forges,
    [switch]$Thurbox,
    [switch]$Service,
    [switch]$Vega,
    [string]$Ref,
    [switch]$Upgrade,
    [switch]$EditConfig
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true

$VegaCommit = '99ae7d5b6d2e13ddaae8fc7154f2dbbbcdcdb126'
$WingetIds = @{
    git  = 'Git.Git'
    jq   = 'jqlang.jq'
    node = 'OpenJS.NodeJS.LTS'
    gh   = 'GitHub.cli'
    glab = 'GLab.GLab'
}

$Repository = if ($env:THURSTACK_REPOSITORY) { $env:THURSTACK_REPOSITORY } else { 'https://github.com/Thurbeen/thurstack' }
$KnownAgents = @('claude-code', 'codex', 'cursor', 'gemini-cli', 'opencode', 'github-copilot')
$KnownForges = @('github', 'gitlab')
$DataDir = Join-Path $env:LOCALAPPDATA 'thurstack'
$Checkout = Join-Path $DataDir 'checkout'
$AnswersFile = Join-Path $env:APPDATA 'thurstack\setup.toml'
$FleetConfig = if ($env:FLEET_CONFIG) { $env:FLEET_CONFIG } else { Join-Path $env:APPDATA 'fleet\config.toml' }
$FleetBinDir = Join-Path $env:LOCALAPPDATA 'Programs\thurbox'
$env:DISABLE_TELEMETRY = '1'
$env:DO_NOT_TRACK = '1'

$script:Failed = $false
$script:Notes = @()
$script:ConfigCreated = $false
$script:ConfigChanged = $false
$script:CheckoutUpgraded = $false
$script:BelowFloor = ''

function Say([string]$Line) { Write-Host $Line }
function Ok([string]$What) { Say "ok         $What" }
function Installed([string]$What) { Say "installed  $What" }
function Note([string]$What) { Say "note       $What"; $script:Notes += $What }
function Fail-Step([string]$What) { Say "failed     $What"; $script:Failed = $true }
function Succeeds([scriptblock]$Command) {
    $PSNativeCommandUseErrorActionPreference = $false
    & $Command *> $null
    $LASTEXITCODE -eq 0
}
function Has([string]$Name) { [bool](Get-Command $Name -ErrorAction SilentlyContinue) }
function Interactive { -not $Yes -and [Environment]::UserInteractive -and -not [Console]::IsInputRedirected }

function Confirm-Change([string]$Question) {
    if (-not (Interactive)) { return $false }
    (Read-Host "$Question [y/N]") -match '^(y|yes)$'
}

function Update-SessionPath {
    $env:Path = @(
        [Environment]::GetEnvironmentVariable('Path', 'Machine'),
        [Environment]::GetEnvironmentVariable('Path', 'User'),
        (Join-Path $HOME '.local\bin')
    ) -join ';'
}

function Read-Recorded([string]$Key) {
    if (-not (Test-Path $AnswersFile)) { return $null }
    $line = Get-Content $AnswersFile | Where-Object { $_ -like "$Key = *" } | Select-Object -First 1
    if (-not $line) { return $null }
    $value = $line.Substring($Key.Length + 3)
    if ($value -match '^\[') { return , @($value -replace '[\[\]",]', ' ' -split ' ' | Where-Object { $_ }) }
    $value -eq 'true'
}

function Default-Answer([string]$Key) {
    switch ($Key) {
        'agents' {
            $map = [ordered]@{ claude = 'claude-code'; codex = 'codex'; 'cursor-agent' = 'cursor'; gemini = 'gemini-cli'; opencode = 'opencode'; copilot = 'github-copilot' }
            $found = @($map.Keys | Where-Object { Has $_ } | ForEach-Object { $map[$_] })
            if ($found.Count) { return , $found } else { return , $KnownAgents }
        }
        'forges' {
            $found = @()
            if (Has gh) { $found += 'github' }
            if (Has glab) { $found += 'gitlab' }
            if ($found.Count) { return , $found } else { return , @('github') }
        }
        'thurbox' { Has thurbox }
        'service' { $true }
        'vega' { Test-Path (Join-Path $DataDir 'vega') }
    }
}

function As-List([string]$Text, [string[]]$Known, [string]$Key) {
    if ($Text -eq 'none') { return , @() }
    $items = @($Text -split '[ ,]+' | Where-Object { $_ })
    foreach ($item in $items) { if ($Known -notcontains $item) { throw "${Key}: '$item' is not in: $($Known -join ' ')" } }
    , $items
}

function Resolve-Choices {
    $choices = [ordered]@{}
    $unanswered = $false
    foreach ($key in 'agents', 'forges', 'thurbox', 'service', 'vega') {
        $recorded = Read-Recorded $key
        if ($null -ne $recorded) { $choices[$key] = $recorded } else { $choices[$key] = Default-Answer $key; $unanswered = $true }
    }
    if ($Agents) { $choices.agents = As-List $Agents $KnownAgents 'agents' }
    if ($Forges) { $choices.forges = As-List $Forges $KnownForges 'forges' }
    foreach ($key in 'Thurbox', 'Service', 'Vega') {
        if ($script:Bound.ContainsKey($key)) { $choices[$key.ToLower()] = [bool]$script:Bound[$key] }
    }
    if ($unanswered -and (Interactive)) {
        Say 'thurstack setup will use these answers. Press Enter to accept them, or type the ones'
        Say 'to change, for example: thurbox=yes forges=github,gitlab'
        Say "  agents  = $($choices.agents -join ',')   coding agents to install the skills for ($($KnownAgents -join ','))"
        Say "  forges  = $(if ($choices.forges.Count) { $choices.forges -join ',' } else { 'none' })   forge CLIs to install and log in to (github,gitlab or none)"
        Say "  thurbox = $($choices.thurbox)   thurbox, the terminal interface for Fleet"
        Say "  service = $($choices.service)   run fleet up as a user service"
        Say "  vega    = $($choices.vega)   VEGA, the dispatcher session"
        Say '  herdr is not offered: herdr-core does not run on Windows'
        foreach ($pair in ((Read-Host '>') -split ' ' | Where-Object { $_ })) {
            $key, $value = $pair -split '=', 2
            switch ($key) {
                'agents' { $choices.agents = As-List $value $KnownAgents 'agents' }
                'forges' { $choices.forges = As-List $value $KnownForges 'forges' }
                { $_ -in 'thurbox', 'service', 'vega' } {
                    if ($value -notmatch '^(yes|no|true|false|y|n)$') { throw "${key}: '$value' is not yes or no" }
                    $choices[$key] = $value -match '^(yes|true|y)$'
                }
                default { throw "unknown answer '$key'; the answers are: agents forges thurbox service vega" }
            }
        }
    }
    $lines = @(
        "agents = [$(($choices.agents | ForEach-Object { '"' + $_ + '"' }) -join ', ')]",
        "forges = [$(($choices.forges | ForEach-Object { '"' + $_ + '"' }) -join ', ')]",
        "thurbox = $(([string]$choices.thurbox).ToLower())",
        "service = $(([string]$choices.service).ToLower())",
        "vega = $(([string]$choices.vega).ToLower())"
    )
    $text = ($lines -join "`n") + "`n"
    New-Item -ItemType Directory -Force -Path (Split-Path $AnswersFile) | Out-Null
    if (-not (Test-Path $AnswersFile) -or (Get-Content -Raw $AnswersFile) -ne $text) {
        [IO.File]::WriteAllText($AnswersFile, $text)
    }
    $choices
}

function Get-Pinned([string]$Tool) { [Environment]::GetEnvironmentVariable("THURSTACK_${Tool}_VERSION") }

function Invoke-Lookup([string]$Uri) {
    $headers = @{}
    $token = if ($env:GITHUB_TOKEN) { $env:GITHUB_TOKEN } else { $env:GH_TOKEN }
    if ($token -and $Uri.StartsWith('https://api.github.com/')) { $headers.Authorization = "Bearer $token" }
    Invoke-RestMethod -Uri $Uri -Headers $headers
}

function Resolve-Version([string]$Tool, [string]$Uri, [scriptblock]$Pick) {
    $version = Get-Pinned $Tool
    if (-not $version) {
        try { $version = & $Pick (Invoke-Lookup $Uri) } catch { $version = $null }
    }
    if (-not $version) {
        $tokenHint = if ($Uri.StartsWith('https://api.github.com/')) { ", set GITHUB_TOKEN to lift GitHub's limit" } else { '' }
        throw "could not look up its latest release at $Uri (offline, or rate limited?); retry$tokenHint, or pin one with `$env:THURSTACK_${Tool}_VERSION = '<version>'"
    }
    "$version".TrimStart('v')
}

function Get-Floor([string]$File, [string]$Pattern) {
    $path = Join-Path $Checkout $File
    if (-not (Test-Path $path)) { return $null }
    $found = Select-String -Path $path -Pattern $Pattern | Select-Object -First 1
    if ($found) { [version]$found.Matches[0].Groups[1].Value }
}

function Get-InstalledVersion([string]$Program) {
    $PSNativeCommandUseErrorActionPreference = $false
    $text = & $Program --version 2>$null | Select-Object -First 1
    if ("$text" -match '(\d+\.\d+(\.\d+)?)') { [version]$Matches[1] }
}

function Test-Keep([string]$Program, $Floor) {
    $script:BelowFloor = ''
    if (-not (Has $Program)) { return $false }
    $current = Get-InstalledVersion $Program
    if ($Floor -and $current -and $current -lt $Floor) { $script:BelowFloor = " (was $current, below $Floor)"; return $false }
    if ($Upgrade) { return $false }
    Ok ("$Program $current".TrimEnd())
    $true
}

function Test-Current([string]$Program, [string]$Version) {
    if (-not (Has $Program)) { return $false }
    $current = Get-InstalledVersion $Program
    if (-not $current -or $current -lt [version]$Version) { return $false }
    Ok "$Program $current"
    $true
}

function Install-Winget([string]$Program, $Floor = $null) {
    if (Test-Keep $Program $Floor) { return }
    if (-not (Has winget)) { Fail-Step "$Program is missing or out of date and winget is not available: install $($WingetIds[$Program])"; return }
    $arguments = @('install', '--exact', '--id', $WingetIds[$Program], '--silent', '--accept-package-agreements', '--accept-source-agreements')
    $pinned = Get-Pinned $Program.ToUpper()
    if ($pinned) { $arguments += @('--version', $pinned.TrimStart('v')) }
    $PSNativeCommandUseErrorActionPreference = $false
    winget @arguments | Out-Null
    Update-SessionPath
    if (Has $Program) { Installed "$Program $(Get-InstalledVersion $Program)$script:BelowFloor" } else { Fail-Step "$Program is still missing after winget" }
}

function Install-Fleet([bool]$WithThurbox) {
    $parts = (Has runtime-mux) -and (-not $WithThurbox -or (Has thurbox))
    $script:BelowFloor = ''
    if ($parts -and (Test-Keep fleet (Get-Floor 'fleet-plugin.toml' '^requires_fleet *= *">= *([0-9.]+)"'))) { return }
    $version = Resolve-Version FLEET 'https://api.github.com/repos/Thurbeen/thurbox/releases/latest' { param($release) $release.tag_name }
    if ($parts -and (Test-Current fleet $version)) { return }
    $installer = Join-Path ([IO.Path]::GetTempPath()) 'thurbox-install.ps1'
    Invoke-WebRequest "https://raw.githubusercontent.com/Thurbeen/thurbox/v$version/scripts/install.ps1" -OutFile $installer
    $arguments = @('-NoProfile', '-File', $installer, '-Version', "v$version")
    if (-not $WithThurbox) { $arguments += '-FleetOnly' }
    & (Get-Process -Id $PID).Path @arguments
    if ($LASTEXITCODE -ne 0) { throw "Fleet's installer exited with $LASTEXITCODE" }
    Update-SessionPath
    Installed "fleet $version$script:BelowFloor, runtime-mux$(if ($WithThurbox) { ', thurbox' })"
}

function Install-Psmux {
    if ((Has psmux) -and -not $Upgrade) { Ok 'psmux'; return }
    $pinned = Get-Pinned PSMUX
    $uri = if ($pinned) { "https://api.github.com/repos/psmux/psmux/releases/tags/v$($pinned.TrimStart('v'))" } else { 'https://api.github.com/repos/psmux/psmux/releases/latest' }
    try { $release = Invoke-Lookup $uri }
    catch { throw "could not look up the psmux release at $uri (offline, or rate limited?); retry, set GITHUB_TOKEN for GitHub's limit, or pin one with `$env:THURSTACK_PSMUX_VERSION = '<version>'" }
    $tag = $release.tag_name
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
    $asset = $release.assets | Where-Object { $_.name -eq "psmux-$tag-windows-$arch.zip" } | Select-Object -First 1
    $digest = if ($asset -and $asset.PSObject.Properties['digest']) { $asset.digest }
    if (-not $digest) { throw "psmux $tag has no checksummed psmux-$tag-windows-$arch.zip" }
    $zip = Join-Path ([IO.Path]::GetTempPath()) $asset.name
    Invoke-WebRequest $asset.browser_download_url -OutFile $zip
    if ("sha256:$((Get-FileHash -Algorithm SHA256 $zip).Hash.ToLower())" -ne $digest) { Fail-Step 'psmux: checksum mismatch'; return }
    $unpacked = Join-Path ([IO.Path]::GetTempPath()) "psmux-$tag"
    Expand-Archive -Force $zip $unpacked
    New-Item -ItemType Directory -Force -Path $FleetBinDir | Out-Null
    Get-ChildItem -Recurse -Filter *.exe $unpacked | Copy-Item -Destination $FleetBinDir -Force
    Update-SessionPath
    if (-not (Has psmux)) { $env:Path = "$env:Path;$FleetBinDir" }
    Installed "psmux $tag"
}

function Install-Thurview {
    if (Test-Keep thurview $null) { return }
    $version = Resolve-Version THURVIEW 'https://registry.npmjs.org/thurview/latest' { param($package) $package.version }
    if (Test-Current thurview $version) { return }
    npm install --global --no-fund --no-audit --loglevel=error "thurview@$version" | Out-Null
    Update-SessionPath
    Installed "thurview $version"
}

function Get-LatestRelease {
    (Invoke-Lookup 'https://api.github.com/repos/Thurbeen/thurstack/releases/latest').tag_name
}

function Install-Checkout {
    $target = $Ref
    if (Test-Path (Join-Path $Checkout '.git')) {
        if (-not $Ref -and -not $Upgrade) { Ok "thurstack $(git -C $Checkout rev-parse HEAD)"; return }
        git -C $Checkout fetch --quiet --tags origin
        if (-not $target) { $target = Get-LatestRelease }
        if ((git -C $Checkout rev-parse HEAD) -eq (git -C $Checkout rev-parse "$target^{commit}")) { Ok "thurstack $target"; return }
        $script:CheckoutUpgraded = $true
    } else {
        New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
        git clone --quiet $Repository $Checkout
    }
    if (-not $target) { $target = Get-LatestRelease }
    git -C $Checkout checkout --quiet --detach $target
    Installed "thurstack $target in $Checkout"
}

function Install-Skills([string[]]$AgentList) {
    $present = $true
    foreach ($skill in Get-ChildItem -Directory (Join-Path $Checkout 'skills')) {
        if (-not (Test-Path (Join-Path $HOME ".agents\skills\$($skill.Name)\SKILL.md"))) { $present = $false }
        if ($AgentList -contains 'claude-code' -and -not (Test-Path (Join-Path $HOME ".claude\skills\$($skill.Name)"))) { $present = $false }
    }
    if ($present -and -not $script:CheckoutUpgraded) { Ok 'thurstack skills'; return }
    $version = Resolve-Version SKILLS 'https://registry.npmjs.org/skills/latest' { param($package) $package.version }
    Push-Location $HOME
    try { npx --yes "skills@$version" add $Checkout --global --skill '*' --agent universal @(if ($AgentList -contains 'claude-code') { 'claude-code' }) --yes | Out-Null }
    finally { Pop-Location }
    Installed "thurstack skills for $($AgentList -join ' ')"
}

function Get-DesiredConfig([string]$Current, [string[]]$ForgeList) {
    $desired = $Current
    $hosts = @{ github = @('github.com', 'gh'); gitlab = @('gitlab.com', 'glab') }
    foreach ($forge in $ForgeList) {
        $hostName, $cli = $hosts[$forge]
        $escaped = [regex]::Escape($hostName)
        if ($Current -notmatch "(?m)^\[forge\.hosts\.`"$escaped`"\]|^ *`"$escaped`" *=") {
            $desired += "`n[forge.hosts.`"$hostName`"]`nkind = `"$forge`"`ncli = `"$cli`"`n"
        }
    }
    if ($Current -notmatch '(?m)^\[plugins\.thurstack\]') {
        $node = (Get-Command node).Source -replace '\\', '/'
        $root = $Checkout -replace '\\', '/'
        $desired += "`n[plugins.thurstack]`nprogram = `"$node`"`nargs = [`"$root/plugin/src/plugin.ts`"]`ncwd = `"$root`"`ntasks = `"own`"`nenvFrom = [{ name = `"thurstack-adapters`" }]`n"
    }
    $desired
}

function Set-FleetConfig([string[]]$ForgeList) {
    if (Test-Path $FleetConfig) { Ok "Fleet config $FleetConfig" }
    else { fleet init | Out-Null; $script:ConfigCreated = $true; Installed "Fleet config $FleetConfig (fleet init)" }
    $current = Get-Content -Raw $FleetConfig
    $desired = Get-DesiredConfig $current $ForgeList
    if ($desired -eq $current) { Ok 'Fleet config entries' }
    else {
        Say 'Fleet config change (lines added at the end):'
        $desired.Substring($current.Length).Split("`n") | ForEach-Object { Say "+$_" }
        if ($script:ConfigCreated -or $EditConfig -or (Confirm-Change "Apply this change to ${FleetConfig}?")) {
            [IO.File]::WriteAllText($FleetConfig, $desired)
            $script:ConfigChanged = $true
            Installed 'Fleet config entries'
        } else {
            Fail-Step 'Fleet config left as it was; answer yes, or run setup again with -EditConfig'
            return
        }
    }
    if (Succeeds { fleet get EnvProvider thurstack-adapters }) { Ok 'EnvProvider thurstack-adapters' }
    else {
        '{"apiVersion": "fleet/v1alpha1", "kind": "EnvProvider", "metadata": {"name": "thurstack-adapters"}, "spec": {"data": {}}}' | fleet apply -f - | Out-Null
        Installed 'EnvProvider thurstack-adapters'
    }
}

function Confirm-Logins([string[]]$ForgeList) {
    foreach ($forge in $ForgeList) {
        $cli = @{ github = 'gh'; gitlab = 'glab' }[$forge]
        if (-not (Has $cli)) { continue }
        if (Succeeds { & $cli auth status }) { Ok "logged in to $forge" }
        elseif (Interactive) { & $cli auth login }
        else { Note "not logged in to ${forge}: run '$cli auth login'" }
    }
}

function Set-FleetService {
    if (Succeeds { fleet service status }) {
        if ($script:ConfigChanged) { fleet service restart | Out-Null; Say 'restarted  fleet up, to read the new config' }
        else { Ok 'fleet up user service' }
        return
    }
    fleet service install --now | Out-Null
    Installed 'fleet up user service'
}

function Find-Vega {
    try {
        $tasks = fleet list tasks --json | Out-String
        $tasks | jq -r -f (Join-Path $PSScriptRoot 'vega-task.jq')
    } catch { 'unclear' }
}

function Install-Vega {
    $found = [string](Find-Vega)
    if ($found -clike 'task *') { Ok "VEGA, the Task $($found.Substring(5))"; return }
    if ($found -cne 'none') {
        Note "VEGA not installed: could not tell whether one already runs here; look with 'fleet list tasks'"
        return
    }
    $vegaDir = Join-Path $DataDir 'vega'
    if (-not (Test-Path (Join-Path $vegaDir '.git'))) {
        git clone --quiet https://github.com/Thurbeen/vega $vegaDir
        git -C $vegaDir checkout --quiet --detach $VegaCommit
    }
    & (Get-Process -Id $PID).Path -NoProfile -File (Join-Path $vegaDir 'install.ps1')
    if ($LASTEXITCODE -ne 0) { throw "VEGA's installer exited with $LASTEXITCODE" }
    Installed 'VEGA'
}

function Invoke-Step([string]$Name, [scriptblock]$Body) {
    try { & $Body } catch { Fail-Step "${Name}: $($_.Exception.Message)" }
}

$script:Bound = $PSBoundParameters
Update-SessionPath
try { $choices = Resolve-Choices } catch { Write-Error "setup: $($_.Exception.Message)" -ErrorAction Continue; exit 2 }

Invoke-Step 'git' { Install-Winget git }
if (-not (Has git)) { Write-Error 'setup: setup needs git, and could not install it; install it, then run setup again' -ErrorAction Continue; exit 1 }
Invoke-Step 'checkout' { Install-Checkout }
Invoke-Step 'jq' { Install-Winget jq }
Invoke-Step 'node' { Install-Winget node (Get-Floor 'package.json' '"node": *">= *([0-9.]+)"') }
foreach ($forge in $choices.forges) { Invoke-Step $forge { Install-Winget (@{ github = 'gh'; gitlab = 'glab' }[$forge]) } }
Invoke-Step 'fleet' { Install-Fleet $choices.thurbox }
Invoke-Step 'psmux' { Install-Psmux }
Invoke-Step 'thurview' { Install-Thurview }
Invoke-Step 'skills' { Install-Skills $choices.agents }
Invoke-Step 'config' { Set-FleetConfig $choices.forges }
Invoke-Step 'logins' { Confirm-Logins $choices.forges }
if ($choices.service) { Invoke-Step 'service' { Set-FleetService } }
if ($choices.vega) { Invoke-Step 'vega' { Install-Vega } }

Say 'fleet doctor:'
$PSNativeCommandUseErrorActionPreference = $false
fleet doctor
$doctorStatus = $LASTEXITCODE
if ($script:Notes.Count) { Say "To finish by hand:"; $script:Notes | ForEach-Object { Say "  $_" } }
if ($script:Failed) { Write-Error 'setup: some steps failed; fix them and run setup again' -ErrorAction Continue; exit 1 }
if ($doctorStatus -ne 0) { Write-Error 'setup: fleet doctor reported a failure' -ErrorAction Continue; exit 1 }
Say "thurstack is set up. Answers: $AnswersFile"
