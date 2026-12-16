# Biblioteca comum dos testes por fase do vektor para Windows 11 (PowerShell 5.1+).
# Os scripts .ps1 chamam os mesmos testes Node de scripts/test-apoio/*.mjs dentro do
# container do sidecar, via Docker Desktop (containers Linux).

Add-Type -AssemblyName System.Net.Http
$ErrorActionPreference = "Stop"

$script:WinDir = $PSScriptRoot
$script:Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location -LiteralPath $script:Root

$script:Env = @{}
$script:TestOk = 0
$script:TestFail = 0
$script:TestSkip = 0
$script:TmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("vektor-testes-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $script:TmpDir -Force | Out-Null

$script:CleanupLeads = New-Object System.Collections.ArrayList
$script:CleanupHashes = New-Object System.Collections.ArrayList
$script:CleanupDatabases = New-Object System.Collections.ArrayList

$script:HttpClient = New-Object System.Net.Http.HttpClient
$script:HttpClient.Timeout = [TimeSpan]::FromSeconds(60)
$script:ApiBase = "http://127.0.0.1:3000"

$script:Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Write-Title {
    param([string]$Text)
    Write-Host ""
    Write-Host ("=" * 4 + " " + $Text + " " + "=" * 4) -ForegroundColor Cyan
}

function Write-Section {
    param([string]$Text)
    Write-Host ""
    Write-Host ("-- " + $Text + " --") -ForegroundColor DarkCyan
}

function Pass {
    param([string]$Text)
    $script:TestOk += 1
    Write-Host "  [ok] $Text" -ForegroundColor Green
}

function Fail {
    param([string]$Text)
    $script:TestFail += 1
    Write-Host "  [FALHA] $Text" -ForegroundColor Red
}

function Skip {
    param([string]$Text)
    $script:TestSkip += 1
    Write-Host "  [skip] $Text" -ForegroundColor Yellow
}

function Info {
    param([string]$Text)
    Write-Host "  [info] $Text" -ForegroundColor DarkGray
}

function Read-EnvFile {
    $path = Join-Path $script:Root ".env"
    if (-not (Test-Path -LiteralPath $path)) {
        throw ".env nao existe em $($script:Root); rode 'make setup' (ou scripts/bootstrap.sh no Git Bash/WSL)."
    }
    $hash = @{}
    foreach ($line in [System.IO.File]::ReadAllLines($path)) {
        $l = $line.Trim()
        if ($l.Length -eq 0 -or $l.StartsWith("#")) { continue }
        if ($l -match '^export\s+') { $l = $l.Substring(7) }
        $idx = $l.IndexOf("=")
        if ($idx -lt 1) { continue }
        $k = $l.Substring(0, $idx).Trim()
        $v = $l.Substring($idx + 1).Trim()
        if ($v.Length -ge 2) {
            $first = $v.Substring(0, 1)
            $last = $v.Substring($v.Length - 1, 1)
            if (($first -eq '"' -and $last -eq '"') -or ($first -eq "'" -and $last -eq "'")) {
                $v = $v.Substring(1, $v.Length - 2)
            }
        }
        $hash[$k] = $v
    }
    $script:Env = $hash
    $porta = Get-EnvValue "PAINEL_PORTA" "3000"
    $script:ApiBase = "http://127.0.0.1:$porta"
}

function Get-EnvValue {
    param([string]$Name, [string]$Default = "")
    if ($script:Env.ContainsKey($Name) -and -not [string]::IsNullOrWhiteSpace($script:Env[$Name])) {
        return [string]$script:Env[$Name]
    }
    $proc = [Environment]::GetEnvironmentVariable($Name)
    if (-not [string]::IsNullOrWhiteSpace($proc)) { return [string]$proc }
    return $Default
}

function Convert-NativeOutput {
    param($Items)
    $linhas = @()
    foreach ($item in @($Items)) {
        if ($item -is [System.Management.Automation.ErrorRecord]) {
            $linhas += [string]$item.Exception.Message
        } else {
            $linhas += [string]$item
        }
    }
    return (($linhas -join "`n") -replace "`r`n", "`n").Trim()
}

function Invoke-NativeCommand {
    param([string]$FilePath, [string[]]$Arguments = @())
    $old = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $items = & $FilePath @Arguments 2>&1
        $code = $LASTEXITCODE
        if ($null -eq $code) { $code = 0 }
        $out = Convert-NativeOutput -Items $items
    } catch {
        $out = $_.Exception.Message
        $code = 127
    } finally {
        $ErrorActionPreference = $old
    }
    return [pscustomobject]@{
        Output = $out
        Code   = [int]$code
    }
}

function Invoke-Docker {
    param([string[]]$Arguments)
    return Invoke-NativeCommand -FilePath "docker" -Arguments (@("compose") + $Arguments)
}

function Invoke-CmdLine {
    param([string]$CmdLine)
    $old = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $items = & cmd.exe /c $CmdLine 2>&1
        $code = $LASTEXITCODE
        if ($null -eq $code) { $code = 0 }
        $out = Convert-NativeOutput -Items $items
    } catch {
        $out = $_.Exception.Message
        $code = 1
    } finally {
        $ErrorActionPreference = $old
    }
    return [pscustomobject]@{
        Output = $out
        Code   = [int]$code
    }
}

function Invoke-SidecarFile {
    param([string]$Path, [hashtable]$EnvOverrides = @{})
    if (-not [System.IO.Path]::IsPathRooted($Path)) {
        $Path = Join-Path $script:Root $Path
    }
    $envArgs = ""
    foreach ($k in $EnvOverrides.Keys) {
        $envArgs += " -e `"$k=$($EnvOverrides[$k])`""
    }
    $cmd = "docker compose exec -T$envArgs sidecar node --input-type=module < `"$Path`""
    return Invoke-CmdLine -CmdLine $cmd
}

function Write-SqlTempFile {
    param([string]$Sql)
    $file = Join-Path $script:TmpDir ("sql-" + [Guid]::NewGuid().ToString("N") + ".sql")
    [System.IO.File]::WriteAllText($file, $Sql, $script:Utf8NoBom)
    return $file
}

function Invoke-PsqlRaw {
    param([string]$Sql, [string]$Database = "", [switch]$Quiet)
    if ([string]::IsNullOrWhiteSpace($Database)) { $Database = Get-EnvValue "POSTGRES_DB" "faro" }
    $user = Get-EnvValue "POSTGRES_USER" "vektor"
    $file = Write-SqlTempFile -Sql $Sql
    try {
        $flags = if ($Quiet) { "-q" } else { "-tA" }
        $cmd = "docker compose exec -T postgres psql -U $user -d $Database -v ON_ERROR_STOP=1 $flags < `"$file`""
        return Invoke-CmdLine -CmdLine $cmd
    } finally {
        Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue
    }
}

function Invoke-SqlScalar {
    param([string]$Sql, [string]$Database = "")
    $r = Invoke-PsqlRaw -Sql $Sql -Database $Database
    if ($r.Code -ne 0) { return "erro" }
    return [string]$r.Output
}

function Invoke-SqlExec {
    param([string]$Sql, [string]$Database = "")
    $r = Invoke-PsqlRaw -Sql $Sql -Database $Database -Quiet
    return ($r.Code -eq 0)
}

function Invoke-ApiRequest {
    param(
        [string]$Method,
        [string]$Path,
        [string]$Body = $null,
        [switch]$NoAuth,
        [hashtable]$Headers = @{}
    )
    $url = $script:ApiBase + $Path
    $req = New-Object System.Net.Http.HttpRequestMessage
    $req.Method = New-Object System.Net.Http.HttpMethod($Method)
    $req.RequestUri = [Uri]$url
    if (-not $NoAuth) {
        $key = Get-EnvValue "FARO_API_KEY"
        [void]$req.Headers.TryAddWithoutValidation("Authorization", "Bearer $key")
    }
    if ($null -ne $Body -and $Body.Length -gt 0) {
        $req.Content = New-Object System.Net.Http.StringContent($Body, [System.Text.Encoding]::UTF8, "application/json")
    }
    foreach ($hk in $Headers.Keys) {
        [void]$req.Headers.TryAddWithoutValidation($hk, [string]$Headers[$hk])
    }
    try {
        $resp = $script:HttpClient.SendAsync($req).GetAwaiter().GetResult()
        $content = $resp.Content.ReadAsStringAsync().GetAwaiter().GetResult()
        $status = [int]$resp.StatusCode
        $h = @{}
        foreach ($item in $resp.Headers) { $h[$item.Key.ToLower()] = ($item.Value -join ", ") }
        foreach ($item in $resp.Content.Headers) { $h[$item.Key.ToLower()] = ($item.Value -join ", ") }
        $resp.Dispose()
        $req.Dispose()
        return [pscustomobject]@{ Status = $status; Body = $content; Headers = $h }
    } catch {
        $req.Dispose()
        return [pscustomobject]@{ Status = 0; Body = $_.Exception.Message; Headers = @{} }
    }
}

function Invoke-AbsoluteGet {
    param([string]$Url, [int]$TimeoutSeconds = 30)
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $client = New-Object System.Net.Http.HttpClient
    $client.Timeout = [TimeSpan]::FromSeconds($TimeoutSeconds)
    try {
        $resp = $client.GetAsync($Url).GetAwaiter().GetResult()
        $content = $resp.Content.ReadAsStringAsync().GetAwaiter().GetResult()
        $status = [int]$resp.StatusCode
        $h = @{}
        foreach ($item in $resp.Headers) { $h[$item.Key.ToLower()] = ($item.Value -join ", ") }
        foreach ($item in $resp.Content.Headers) { $h[$item.Key.ToLower()] = ($item.Value -join ", ") }
        $resp.Dispose()
        $sw.Stop()
        return [pscustomobject]@{ Status = $status; Body = $content; Headers = $h; ElapsedMs = [int]$sw.ElapsedMilliseconds }
    } catch {
        $sw.Stop()
        return [pscustomobject]@{ Status = 0; Body = $_.Exception.Message; Headers = @{}; ElapsedMs = [int]$sw.ElapsedMilliseconds }
    } finally {
        $client.Dispose()
    }
}

function ConvertTo-JsonCompact {
    param($Object)
    return ($Object | ConvertTo-Json -Compress -Depth 8)
}

function Get-OutputTail {
    param([string]$Text, [int]$Lines = 6, [int]$MaxChars = 400)
    if ($null -eq $Text) { return "" }
    $parts = @($Text -split "`r?`n" | Where-Object { $_.Trim().Length -gt 0 })
    $tail = ($parts | Select-Object -Last $Lines) -join " "
    if ($tail.Length -gt $MaxChars) { $tail = $tail.Substring(0, $MaxChars) }
    return $tail
}

function Get-JsonField {
    param($ObjectOrJson, [string]$Path)
    $obj = $ObjectOrJson
    if ($obj -is [string]) {
        try { $obj = $obj | ConvertFrom-Json } catch { return $null }
    }
    foreach ($part in $Path.Split(".")) {
        if ($null -eq $obj) { return $null }
        if ($part -match "^\d+$" -and $obj -is [System.Array]) {
            $idx = [int]$part
            if ($idx -ge $obj.Length) { return $null }
            $obj = $obj[$idx]
        } else {
            $prop = $obj.PSObject.Properties[$part]
            if ($null -eq $prop) { return $null }
            $obj = $prop.Value
        }
    }
    return $obj
}

function Get-SidecarJson {
    param([string]$Path)
    $r = Invoke-SidecarFile -Path "scripts/test-apoio/win-sidecar-http.mjs" -EnvOverrides @{ SIDECAR_HTTP_PATH = $Path }
    if ($r.Code -ne 0) { return $null }
    try { return ($r.Output | ConvertFrom-Json) } catch { return $null }
}

function Get-SidecarAmbiente {
    $r = Invoke-SidecarFile -Path "scripts/test-apoio/win-ambiente.mjs"
    if ($r.Code -ne 0) { return $null }
    try { return ($r.Output | ConvertFrom-Json) } catch { return $null }
}

function Test-DockerReady {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { return $false }
    $info = Invoke-NativeCommand -FilePath "docker" -Arguments @("info")
    return ($info.Code -eq 0)
}

function Test-ServiceRunning {
    param([string]$Service)
    $r = Invoke-Docker -Arguments @("ps", "--status", "running", "--services")
    if ($r.Code -ne 0) { return $false }
    $services = $r.Output -split "`r?`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ }
    return ($services -contains $Service)
}

function Get-ServiceInfo {
    param([string]$Service)
    $ids = Invoke-Docker -Arguments @("ps", "-q", $Service)
    $lines = @($ids.Output -split "`r?`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    if ($lines.Count -eq 0) { return $null }
    $inspect = Invoke-NativeCommand -FilePath "docker" -Arguments @("inspect", $lines[0])
    if ($inspect.Code -ne 0) { return $null }
    try {
        $obj = $inspect.Output | ConvertFrom-Json
        if ($obj -is [System.Array]) { $obj = $obj[0] }
        $health = "sem-healthcheck"
        if ($null -ne $obj.State.Health) { $health = [string]$obj.State.Health.Status }
        return [pscustomobject]@{
            Status = [string]$obj.State.Status
            Health = $health
        }
    } catch {
        return $null
    }
}

function Get-ComposeMemoryMB {
    $ps = Invoke-Docker -Arguments @("ps", "-q")
    $ids = @($ps.Output -split "`r?`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    if ($ids.Count -eq 0) { return 0 }
    $args = @("stats", "--no-stream", "--format", "{{.MemUsage}}") + $ids
    $r = Invoke-NativeCommand -FilePath "docker" -Arguments $args
    if ($r.Code -ne 0) { return 0 }
    $total = 0.0
    foreach ($line in ($r.Output -split "`r?`n")) {
        if ($line -match "^\s*([0-9.,]+)\s*([KMGT]?i?B)\s*/") {
            $v = [double]($matches[1] -replace ",", ".")
            $unit = $matches[2]
            switch ($unit) {
                "B"   { $mb = $v / 1048576 }
                "KiB" { $mb = $v / 1024 }
                "MiB" { $mb = $v }
                "GiB" { $mb = $v * 1024 }
                "TiB" { $mb = $v * 1024 * 1024 }
                default { $mb = 0 }
            }
            $total += $mb
        }
    }
    return [int][Math]::Round($total)
}

# --- banco/API temáticos -----------------------------------------------------

function Register-TempDatabase {
    param([string]$Name)
    if (-not $script:CleanupDatabases.Contains($Name)) {
        [void]$script:CleanupDatabases.Add($Name)
    }
}

function New-TempDatabase {
    param([string]$Name)
    $user = Get-EnvValue "POSTGRES_USER" "vektor"
    $r = Invoke-Docker -Arguments @("exec", "-T", "postgres", "createdb", "-U", $user, "-T", "template0", $Name)
    if ($r.Code -ne 0) { return [pscustomobject]@{ Ok = $false; Url = ""; Output = $r.Output } }
    Register-TempDatabase -Name $Name
    $dbUrl = Get-EnvValue "DATABASE_URL"
    $tempUrl = [System.Text.RegularExpressions.Regex]::Replace($dbUrl, "/[^/]+$", "/$Name")
    $apply = Invoke-Docker -Arguments @("exec", "-T", "-e", "DATABASE_URL=$tempUrl", "sistema", "node", "scripts/db.mjs")
    return [pscustomobject]@{ Ok = ($apply.Code -eq 0); Url = $tempUrl; Output = $apply.Output }
}

function Remove-TempDatabase {
    param([string]$Name)
    if ($Name -notmatch "^[a-z0-9_]{1,63}$") { return }
    $user = Get-EnvValue "POSTGRES_USER" "vektor"
    [void](Invoke-Docker -Arguments @("exec", "-T", "postgres", "dropdb", "-U", $user, "--force", "--if-exists", $Name))
}

function Register-CleanupLead {
    param([string]$Id)
    if (-not $script:CleanupLeads.Contains($Id)) { [void]$script:CleanupLeads.Add($Id) }
}

function Register-CleanupHash {
    param([string]$Hash)
    if (-not $script:CleanupHashes.Contains($Hash)) { [void]$script:CleanupHashes.Add($Hash) }
}

function Remove-TestLead {
    param([string]$Id)
    if ($Id -notmatch "^[A-Za-z0-9_-]{1,80}$") { return }
    $statements = @(
        "delete from instagram_queue where negocio_id = '$Id'",
        "delete from outreach_touches where negocio_id = '$Id'",
        "delete from lead_media where negocio_id = '$Id'",
        "delete from `"EventoPrevia`" where `"previaId`" in (select id from `"Previa`" where `"negocioId`" = '$Id')",
        "delete from `"Evento`" where `"negocioId`" = '$Id'",
        "delete from `"Previa`" where `"negocioId`" = '$Id'",
        "delete from `"Cobranca`" where `"negocioId`" = '$Id'",
        "delete from `"Cliente`" where `"negocioId`" = '$Id'",
        "delete from `"Negocio`" where id = '$Id'"
    )
    foreach ($sql in $statements) { [void](Invoke-SqlExec -Sql $sql) }
}

function Remove-SuppressionHash {
    param([string]$Hash)
    if ($Hash -notmatch "^[a-f0-9]{64}$") { return }
    [void](Invoke-SqlExec -Sql "delete from suppression_hashes where hash_sha256 = '$Hash'")
}

function Get-TestLeadField {
    param([string]$Name, [string]$ExtraJson = "")
    return [pscustomobject]@{ Name = $Name; ExtraJson = $ExtraJson }
}

function New-TestLead {
    param([string]$Name, [string]$ExtraJson = "")
    $body = ""
    if ([string]::IsNullOrWhiteSpace($ExtraJson)) {
        $body = ConvertTo-JsonCompact -Object @{ nome = $Name }
    } else {
        # ExtraJson e um trecho JSON de campos extras; injeta-o no objeto sem depender de parser externo.
        $body = '{"nome":"' + $Name + '",' + $ExtraJson + '}'
    }
    $resp = Invoke-ApiRequest -Method "POST" -Path "/api/v1/negocios" -Body $body
    if (@(200, 201) -notcontains $resp.Status) {
        Write-Host "  [detalhe] POST /api/v1/negocios HTTP $($resp.Status): $($resp.Body)" -ForegroundColor DarkGray
        return $null
    }
    $id = [string](Get-JsonField $resp.Body "negocio.id")
    if ([string]::IsNullOrWhiteSpace($id)) { $id = [string](Get-JsonField $resp.Body "id") }
    if ($id -notmatch "^[A-Za-z0-9_-]{1,80}$") { return $null }
    Register-CleanupLead -Id $id
    return $id
}

function Invoke-PhaseCleanup {
    foreach ($db in @($script:CleanupDatabases)) { Remove-TempDatabase -Name $db }
    foreach ($h in @($script:CleanupHashes)) { Remove-SuppressionHash -Hash $h }
    foreach ($lead in @($script:CleanupLeads)) { Remove-TestLead -Id $lead }
    if (Test-Path -LiteralPath $script:TmpDir) {
        Remove-Item -LiteralPath $script:TmpDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}

function Assert-StackPreconditions {
    $falhasAntes = $script:TestFail
    Write-Section "Pré-requisitos da stack (Docker Desktop)"
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        Fail "comando 'docker' nao encontrado; instale/abra o Docker Desktop"
        return $false
    }
    if (-not (Test-DockerReady)) {
        Fail "Docker nao respondeu; abra o Docker Desktop e espere o engine iniciar"
        return $false
    }
    $cfg = Invoke-Docker -Arguments @("config", "-q")
    if ($cfg.Code -eq 0) { Pass "docker compose config valido" } else { Fail "docker compose config falhou: $($cfg.Output)" }
    $pgUser = Get-EnvValue "POSTGRES_USER" "vektor"
    $pgDb = Get-EnvValue "POSTGRES_DB" "faro"
    $ready = Invoke-Docker -Arguments @("exec", "-T", "postgres", "pg_isready", "-U", $pgUser, "-d", $pgDb)
    if ($ready.Code -eq 0) { Pass "Postgres pronto" } else { Fail "Postgres nao esta pronto" }
    $health = Get-SidecarJson -Path "/health"
    if ($null -ne $health -and (Get-JsonField $health "ok") -eq $true -and [string](Get-JsonField $health "db") -eq "ok") {
        Pass "sidecar saudavel (/health ok e db ok)"
    } else {
        Fail "sidecar /health nao respondeu ok/db"
    }
    $apiKey = Get-EnvValue "FARO_API_KEY" ""
    $portaPainel = Get-EnvValue "PAINEL_PORTA" "3000"
    if ([string]::IsNullOrWhiteSpace($apiKey)) {
        Fail "FARO_API_KEY vazio no .env; crie uma chave no painel do Faro (http://127.0.0.1:$portaPainel/chaves) e preencha o .env"
    } else {
        Pass "FARO_API_KEY definido no .env"
    }
    $map = Invoke-ApiRequest -Method "GET" -Path "/api/v1"
    if ($map.Status -eq 200 -and $map.Body -match "\{") {
        Pass "GET /api/v1 autenticado com Bearer respondeu 200"
    } elseif ($map.Status -eq 401) {
        Fail "GET /api/v1 com Bearer retornou 401 (FARO_API_KEY vazia, invalida ou revogada)"
    } else {
        Fail "GET /api/v1 retornou HTTP $($map.Status)"
    }
    $neg = Invoke-ApiRequest -Method "GET" -Path "/api/v1/negocios"
    if ($neg.Status -eq 200 -and $neg.Body -match '"negocios"') {
        Pass "GET /api/v1/negocios autenticado com Bearer (HTTP 200)"
    } elseif ($neg.Status -eq 401) {
        Fail "GET /api/v1/negocios com Bearer retornou 401 (confira FARO_API_KEY no .env)"
    } else {
        Fail "GET /api/v1/negocios com Bearer retornou HTTP $($neg.Status)"
    }
    return ($script:TestFail -eq $falhasAntes)
}

function Invoke-PhaseDependencies {
    param([int]$Phase)
    if ($env:VEKTOR_TESTE_SEM_DEPS -eq "1") { return }
    for ($i = 1; $i -lt $Phase; $i++) {
        $scriptPath = Join-Path $script:Root ("scripts\win\test-fase-0" + $i + ".ps1")
        if (-not (Test-Path -LiteralPath $scriptPath)) {
            Write-Host "[falha] script pre-requisito ausente: $scriptPath" -ForegroundColor Red
            exit 1
        }
        Write-Host ""
        Write-Host (">> Pre-requisito: executando a Fase $i antes da Fase $Phase") -ForegroundColor Magenta
        $previous = $env:VEKTOR_TESTE_SEM_DEPS
        $env:VEKTOR_TESTE_SEM_DEPS = "1"
        $exe = (Get-Process -Id $PID).Path
        & $exe -NoProfile -ExecutionPolicy Bypass -File $scriptPath
        $code = $LASTEXITCODE
        if ([string]::IsNullOrEmpty($previous)) {
            Remove-Item Env:\VEKTOR_TESTE_SEM_DEPS -ErrorAction SilentlyContinue
        } else {
            $env:VEKTOR_TESTE_SEM_DEPS = $previous
        }
        if ($code -ne 0) {
            Write-Host ""
            Write-Host (">> A Fase $i falhou; a Fase $Phase nao pode ser aprovada sem os pre-requisitos.") -ForegroundColor Red
            exit 1
        }
    }
}

function Complete-Phase {
    param([int]$Phase)
    Write-Host ""
    Write-Host ("Resumo Fase ${Phase}: $($script:TestOk) ok, $($script:TestFail) falha(s), $($script:TestSkip) pulado(s)") -ForegroundColor Cyan
    if ($script:TestFail -gt 0) {
        Write-Host ("Fase $Phase REPROVADA ($($script:TestFail) falha(s)).") -ForegroundColor Red
        exit 1
    }
    Write-Host ("Fase $Phase APROVADA.") -ForegroundColor Green
    exit 0
}

function Invoke-Phase {
    param([int]$Phase, [string]$Title, [scriptblock]$Body)
    $ErrorActionPreference = "Stop"
    try {
        Write-Title ("Fase $Phase - $Title")
        Invoke-PhaseDependencies -Phase $Phase
        Read-EnvFile
        & $Body
    } catch {
        Fail "erro inesperado na Fase ${Phase}: $($_.Exception.Message)"
    } finally {
        Invoke-PhaseCleanup
    }
    Complete-Phase -Phase $Phase
}
