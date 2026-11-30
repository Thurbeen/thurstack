[CmdletBinding()]
param(
    [switch]$Yes,
    [string]$Agents,
    [string]$Forges,
    [switch]$Thurbox,
    [switch]$Service,
    [switch]$Vega,
    [string]$Ref,
    [switch]$EditConfig
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true

$FleetVersion = 'v3.31.12'
$PsmuxVersion = 'v3.4.0'
$PsmuxSha256 = @{
    'x64'   = 'a66b6be7c13c6fa0dc3660a267b9e34eaa91a4eb7f07fbd55a0468018bd0f721'
    'arm64' = 'b123398e3b37408032bc268b4da6e7a6eab5b56461e0c3414914513a57a7a5cf'
}
$NodeMinimum = [version]'22.20'
$ThurviewVersion = '0.43.1'
$SkillsCliVersion = '1.9.1'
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

function Install-Winget([string]$Program) {
    if (Has $Program) { Ok $Program; return }
    if (-not (Has winget)) { Fail-Step "$Program is missing and winget is not available: install $($WingetIds[$Program])"; return }
    winget install --exact --id $WingetIds[$Program] --silent --accept-package-agreements --accept-source-agreements | Out-Null
    Update-SessionPath
    if (Has $Program) { Installed $Program } else { Fail-Step "$Program is still missing after winget" }
}

function Install-Node {
    if ((Has node) -and ([version]((node --version).TrimStart('v')) -ge $NodeMinimum)) { Ok 'node'; return }
    if (-not (Has winget)) { Fail-Step "node $NodeMinimum or later is missing and winget is not available"; return }
    winget install --exact --id $WingetIds.node --silent --accept-package-agreements --accept-source-agreements | Out-Null
    Update-SessionPath
    Installed 'node'
}

function Install-Fleet([bool]$WithThurbox) {
    $ready = (Has fleet) -and ((fleet --version) -match ' 3\.') -and (Has runtime-mux)
    if ($ready -and (-not $WithThurbox -or (Has thurbox))) { Ok "fleet $((fleet --version).Split(' ')[1])"; return }
    $installer = Join-Path ([IO.Path]::GetTempPath()) 'thurbox-install.ps1'
    Invoke-WebRequest "https://raw.githubusercontent.com/Thurbeen/thurbox/$FleetVersion/scripts/install.ps1" -OutFile $installer
    $arguments = @('-NoProfile', '-File', $installer, '-Version', $FleetVersion)
    if (-not $WithThurbox) { $arguments += '-FleetOnly' }
    & (Get-Process -Id $PID).Path @arguments
    if ($LASTEXITCODE -ne 0) { throw "Fleet's installer exited with $LASTEXITCODE" }
    Update-SessionPath
    Installed "fleet $FleetVersion, runtime-mux$(if ($WithThurbox) { ', thurbox' })"
}

function Install-Psmux {
    if (Has psmux) { Ok 'psmux'; return }
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
    $zip = Join-Path ([IO.Path]::GetTempPath()) "psmux-$PsmuxVersion-windows-$arch.zip"
    Invoke-WebRequest "https://github.com/psmux/psmux/releases/download/$PsmuxVersion/psmux-$PsmuxVersion-windows-$arch.zip" -OutFile $zip
    if ((Get-FileHash -Algorithm SHA256 $zip).Hash.ToLower() -ne $PsmuxSha256[$arch]) { Fail-Step 'psmux: checksum mismatch'; return }
    $unpacked = Join-Path ([IO.Path]::GetTempPath()) "psmux-$PsmuxVersion"
    Expand-Archive -Force $zip $unpacked
    New-Item -ItemType Directory -Force -Path $FleetBinDir | Out-Null
    Get-ChildItem -Recurse -Filter *.exe $unpacked | Copy-Item -Destination $FleetBinDir -Force
    Update-SessionPath
    if (-not (Has psmux)) { $env:Path = "$env:Path;$FleetBinDir" }
    Installed "psmux $PsmuxVersion"
}

function Install-Thurview {
    if (Has thurview) { Ok 'thurview'; return }
    npm install --global --no-fund --no-audit --loglevel=error "thurview@$ThurviewVersion" | Out-Null
    Update-SessionPath
    Installed "thurview $ThurviewVersion"
}

function Install-Checkout {
    if (Test-Path (Join-Path $Checkout '.git')) {
        if (-not $Ref) { Ok "thurstack $(git -C $Checkout rev-parse HEAD)"; return }
        git -C $Checkout fetch --quiet --tags origin
        if ((git -C $Checkout rev-parse HEAD) -eq (git -C $Checkout rev-parse "$Ref^{commit}")) { Ok "thurstack $Ref"; return }
        $script:CheckoutUpgraded = $true
    } else {
        New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
        git clone --quiet $Repository $Checkout
    }
    $target = if ($Ref) { $Ref } else { (Invoke-RestMethod 'https://api.github.com/repos/Thurbeen/thurstack/releases/latest').tag_name }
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
    Push-Location $HOME
    try { npx --yes "skills@$SkillsCliVersion" add $Checkout --global --skill '*' --agent universal @(if ($AgentList -contains 'claude-code') { 'claude-code' }) --yes | Out-Null }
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

function Install-Vega {
    if (Succeeds { fleet get Task vega }) { Ok 'VEGA'; return }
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
Invoke-Step 'jq' { Install-Winget jq }
Invoke-Step 'node' { Install-Node }
foreach ($forge in $choices.forges) { Invoke-Step $forge { Install-Winget (@{ github = 'gh'; gitlab = 'glab' }[$forge]) } }
Invoke-Step 'fleet' { Install-Fleet $choices.thurbox }
Invoke-Step 'psmux' { Install-Psmux }
Invoke-Step 'thurview' { Install-Thurview }
Invoke-Step 'checkout' { Install-Checkout }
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
