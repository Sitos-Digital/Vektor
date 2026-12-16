# Fase 7 - Metricas e monitoramento (Windows 11 / PowerShell)
. "$PSScriptRoot\test-fase.ps1"

Invoke-Phase -Phase 7 -Title "Metricas e monitoramento" -Body {
    Write-Section "Saude do sidecar e workers"
    $health = Get-SidecarJson -Path "/health"
    if ($null -ne $health -and (Get-JsonField $health "ok") -eq $true -and [string](Get-JsonField $health "db") -eq "ok") {
        Pass "sidecar /health ok=true e db=ok"
    } else {
        Fail "sidecar /health sem ok/db"
    }
    if ($null -ne $health -and $null -ne $health.PSObject.Properties["llm"]) {
        Pass "sidecar /health expoe estado de LLM"
    } else {
        Fail "sidecar /health sem estado de LLM"
    }
    $workers = Get-SidecarJson -Path "/workers"
    $nomes = @()
    if ($null -ne $workers -and $null -ne $workers.workers) {
        $nomes = @($workers.workers | ForEach-Object { [string]$_.nome })
    }
    foreach ($w in @("expansion", "enrichment", "media", "site-builder", "cadence", "maintenance", "llm-probe")) {
        if ($nomes -contains $w) { Pass "worker monitorado: $w" }
        else { Fail "worker ausente em GET /workers: $w" }
    }

    Write-Section "Metricas de funil e custo no banco"
    $leads7d = Invoke-SqlScalar "select count(*) from `"Negocio`" where `"criadoEm`" >= now() - interval '7 days'"
    if ($leads7d -match "^\d+$") { Pass "metrica leads/dia (ultimos 7 dias) consultavel: $leads7d leads" }
    else { Fail "consulta de leads/dia falhou (resultado=$leads7d)" }

    $taxa = Invoke-SqlScalar "select coalesce(round(100.0 * count(*) filter (where status = 'respondeu') / nullif(count(*), 0), 1), 0) from outreach_touches where canal = 'email' and enviado_em is not null"
    if ($taxa -match "^[0-9.]+$") { Pass "taxa de resposta por canal consultavel (e-mail: $taxa%)" }
    else { Fail "consulta de taxa de resposta falhou (resultado=$taxa)" }

    $bounce = Invoke-SqlScalar "select coalesce(round(100.0 * count(*) filter (where status in ('bounce_hard','bounce_soft')) / nullif(count(*), 0), 1), 0) from outreach_touches where canal = 'email' and enviado_em is not null"
    if ($bounce -match "^[0-9.]+$") { Pass "taxa de bounce consultavel (e-mail: $bounce%)" }
    else { Fail "consulta de bounce rate falhou (resultado=$bounce)" }

    $previaAtiva = Invoke-SqlScalar "select count(*) from `"Previa`" where `"linkPublico`" is not null and status <> 'DESCARTADA' and (`"expiraEm`" is null or `"expiraEm`" > now())"
    if ($previaAtiva -match "^\d+$") { Pass "metrica de previas ativas consultavel: $previaAtiva" }
    else { Fail "consulta de previas ativas falhou (resultado=$previaAtiva)" }

    $vencidas = Invoke-SqlScalar "select count(*) from `"Previa`" where `"expiraEm`" < now() and `"linkPublico`" is not null and status <> 'DESCARTADA'"
    if ($vencidas -eq "0") { Pass "nenhuma previa vencida continua publicada" }
    else { Fail "ha previa vencida publicada (contagem=$vencidas)" }

    $llmTotal = Invoke-SqlScalar "select count(*) from llm_calls"
    if ($llmTotal -match "^\d+$") { Pass "contabilidade de LLM consultavel ($llmTotal chamadas registradas)" }
    else { Fail "consulta de llm_calls falhou (resultado=$llmTotal)" }

    $q = Invoke-SqlScalar "select count(*) from llm_calls where provedor is null or btrim(provedor) = '' or modelo is null or btrim(modelo) = '' or custo_usd < 0 or tokens_in < 0 or tokens_out < 0"
    if ($q -eq "0") { Pass "toda chamada de LLM tem provedor/modelo e custo/tokens nao negativos" }
    else { Fail "llm_calls com provedor/modelo/custo invalido (contagem=$q)" }

    $budgetRaw = Get-EnvValue "LLM_LEAD_BUDGET_BRL" "2"
    $rateRaw = Get-EnvValue "USD_BRL_RATE" "5.5"
    $budget = 0.0
    $rate = 0.0
    $okB = [double]::TryParse(($budgetRaw -replace ",", "."), [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$budget)
    $okR = [double]::TryParse(($rateRaw -replace ",", "."), [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$rate)
    if ($okB -and $okR -and $budget -gt 0 -and $budget -le 2 -and $rate -gt 0) {
        $estourados = Invoke-SqlScalar "select count(*) from (select lead_id, sum(custo_usd) as total from llm_calls where lead_id is not null group by lead_id) t where t.total::numeric * ${rate}::numeric > ${budget}::numeric"
        $custoMes = Invoke-SqlScalar "select coalesce(round(sum(custo_usd)::numeric * ${rate}::numeric, 2), 0) from llm_calls where criado_em >= date_trunc('month', now())"
        if ($estourados -eq "0") { Pass "custo por lead respeita o teto de R$ $budget; custo do mes: R$ $custoMes" }
        else { Fail "$estourados lead(s) com custo de LLM acima de R$ $budget" }
    } else {
        Fail "orcamento/cambio de LLM invalidos (LLM_LEAD_BUDGET_BRL=$budgetRaw, USD_BRL_RATE=$rateRaw)"
    }

    $apolloMes = Invoke-SqlScalar "select coalesce((select valor from sidecar_counters where chave = 'apollo:' || to_char(now() at time zone 'utc', 'YYYY-MM')), 0)"
    if ($apolloMes -match "^\d+$") { Pass "contador mensal do Apollo consultavel: $apolloMes/75" }
    else { Fail "consulta do contador Apollo falhou (resultado=$apolloMes)" }

    Write-Section "Rastreamento de previas e eventos"
    $abriu = Invoke-SqlScalar "select count(*) from `"EventoPrevia`" e where exists (select 1 from jsonb_each_text(to_jsonb(e)) kv where lower(kv.value) = 'abriu')"
    if ($abriu -match "^\d+$" -and [int]$abriu -ge 1) { Pass "EventoPrevia registra abertura (ABRIU=$abriu)" }
    else { Fail "nenhum evento ABRIU em EventoPrevia (contagem=$abriu)" }
    $clique = Invoke-SqlScalar "select count(*) from `"EventoPrevia`" e where exists (select 1 from jsonb_each_text(to_jsonb(e)) kv where lower(kv.value) = 'clique')"
    if ($clique -match "^\d+$" -and [int]$clique -ge 1) { Pass "EventoPrevia registra clique (CLIQUE=$clique)" }
    else { Fail "nenhum evento CLIQUE em EventoPrevia (contagem=$clique)" }

    Write-Section "Rotas de metricas e pos-venda da API"
    foreach ($rota in @("/api/v1/custos", "/api/v1/cobrancas", "/api/v1/clientes")) {
        $r = Invoke-ApiRequest -Method "GET" -Path $rota
        if ($r.Status -eq 200) { Pass "GET $rota respondeu 200" }
        else { Fail "GET $rota retornou HTTP $($r.Status)" }
    }
    foreach ($tabela in @("Site", "SiteChecagem")) {
        $existe = Invoke-SqlScalar "select case when to_regclass('public.`"$tabela`"') is null then 'nao' else 'sim' end"
        if ($existe -eq "sim") { Pass "tabela de monitoramento existe: $tabela" }
        else { Fail "tabela de monitoramento ausente: $tabela" }
    }

    Write-Section "Observabilidade da VPS e alertas"
    if (Test-ServiceRunning -Service "beszel") {
        $info = Get-ServiceInfo -Service "beszel"
        if ($null -ne $info -and ($info.Health -eq "healthy" -or $info.Health -eq "sem-healthcheck")) {
            Pass "Beszel rodando ($($info.Health))"
        } elseif ($null -ne $info) {
            Fail "Beszel com healthcheck $($info.Health)"
        } else {
            Fail "nao foi possivel inspecionar o Beszel"
        }
    } else {
        Fail "container do Beszel nao esta rodando"
    }
    if (Test-ServiceRunning -Service "uptime-kuma") { Pass "Uptime Kuma rodando" }
    else { Skip "Uptime Kuma nao esta rodando (profile monitoring opcional)" }

    $tgToken = Get-EnvValue "TELEGRAM_BOT_TOKEN" ""
    $tgChat = Get-EnvValue "TELEGRAM_CHAT_ID" ""
    if (-not [string]::IsNullOrWhiteSpace($tgToken) -and -not [string]::IsNullOrWhiteSpace($tgChat)) {
        Pass "TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID configurados"
    } else {
        Fail "variaveis do Telegram vazias no .env"
    }
    foreach ($doc in @("docs\runbook.md", "docs\alerts.md")) {
        $full = Join-Path $script:Root $doc
        if ((Test-Path -LiteralPath $full) -and ((Get-Item -LiteralPath $full).Length -gt 0)) { Pass "documento de operacao/alerta presente: $doc" }
        else { Fail "documento ausente ou vazio: $doc" }
    }

    $ram = Get-ComposeMemoryMB
    $limiteRam = 3500
    if (Get-EnvValue "VEKTOR_RAM_PICO_MB" "") { $limiteRam = [int](Get-EnvValue "VEKTOR_RAM_PICO_MB" "3500") }
    if ($ram -le $limiteRam) { Pass "containers da stack usam $ram MB agora (limite de pico $limiteRam MB)" }
    else { Fail "containers da stack usam $ram MB, acima do limite de pico de $limiteRam MB" }

    try {
        $rootDrive = [System.IO.Path]::GetPathRoot($script:Root).TrimEnd("\").TrimEnd(":")
        $drive = Get-PSDrive -Name $rootDrive -ErrorAction Stop
        if ($null -ne $drive.Used -and $null -ne $drive.Free -and ($drive.Used + $drive.Free) -gt 0) {
            $pct = [int][Math]::Round(100 * $drive.Used / ($drive.Used + $drive.Free))
            if ($pct -lt 85) { Pass "disco ${rootDrive}: (projeto) em $pct% (< 85%)" }
            else { Fail "disco ${rootDrive}: (projeto) em $pct% (limite 85%)" }
        }
    } catch {
        Skip "nao foi possivel ler uso do disco do projeto"
    }
    $hc = Join-Path $script:Root "scripts\healthcheck.sh"
    if (Test-Path -LiteralPath $hc) { Pass "scripts/healthcheck.sh presente (uso via Git Bash/WSL opcional no Windows)" }
    else { Fail "scripts/healthcheck.sh ausente" }
}
