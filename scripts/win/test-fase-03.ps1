# Fase 3 - Geracao do site (Windows 11 / PowerShell)
. "$PSScriptRoot\test-fase.ps1"

Invoke-Phase -Phase 3 -Title "Geracao do site e previa" -Body {
    Write-Section "Workers de midia/site e configuracao de LLM"
    $workers = Get-SidecarJson -Path "/workers"
    $nomes = @()
    if ($null -ne $workers -and $null -ne $workers.workers) {
        $nomes = @($workers.workers | ForEach-Object { [string]$_.nome })
    }
    foreach ($w in @("media", "site-builder")) {
        if ($nomes -contains $w) { Pass "worker registrado: $w" } else { Fail "worker ausente em GET /workers: $w" }
    }
    $health = Get-SidecarJson -Path "/health"
    if ($null -ne $health -and (Get-JsonField $health "dryRun") -eq $false) {
        Pass "sidecar fora de dry-run (geracao de site habilitada)"
    } else {
        Fail "sidecar em SIDECAR_DRY_RUN=1 ou /health indisponivel; midia/site nao rodam"
    }
    $amb = Get-SidecarAmbiente
    if ($null -ne $amb -and (Get-JsonField $amb "hasLlmKey") -eq $true) {
        Pass "ha chave de LLM configurada no sidecar"
    } else {
        Fail "nenhuma chave de LLM (OPENROUTER_API_KEY/OPENCODE_API_KEY) no sidecar"
    }
    $dry = Get-EnvValue "SIDECAR_DRY_RUN" ""
    if ($dry -eq "0" -or $dry -eq "false") { Pass "SIDECAR_DRY_RUN desligado no .env" }
    else { Fail "SIDECAR_DRY_RUN=$dry no .env" }

    Write-Section "Skills do gerador de site (ui-craft e lp-aida-high-conversion)"
    foreach ($arquivo in @(
        "skills\ui-craft\SKILL.md",
        "skills\ui-craft\references\ux-checklist.md",
        "skills\ui-craft\references\themes.md",
        "skills\ui-craft\references\anti-slop.md",
        "skills\lp-aida-high-conversion\SKILL.md"
    )) {
        $full = Join-Path $script:Root $arquivo
        if ((Test-Path -LiteralPath $full) -and ((Get-Item -LiteralPath $full).Length -gt 0)) {
            Pass "skill presente: $arquivo"
        } else {
            Fail "skill ausente ou vazia: $arquivo"
        }
    }
    $uiText = [System.IO.File]::ReadAllText((Join-Path $script:Root "skills\ui-craft\SKILL.md"), [System.Text.Encoding]::UTF8)
    $aidaText = [System.IO.File]::ReadAllText((Join-Path $script:Root "skills\lp-aida-high-conversion\SKILL.md"), [System.Text.Encoding]::UTF8)
    if ($uiText -match "(?i)anti-slop" -and $aidaText -match "(?i)AIDA") {
        Pass "ui-craft e lp-aida-high-conversion sao as skills de geracao do site"
    } else {
        Fail "skills ui-craft/lp-aida-high-conversion sem as regras esperadas"
    }

    $skillsResp = Invoke-ApiRequest -Method "GET" -Path "/api/v1/skills?conteudo=1"
    if ($skillsResp.Status -eq 200) {
        try {
            $j = $skillsResp.Body | ConvertFrom-Json
            $lista = @()
            if ($null -ne $j.skills) { $lista = @($j.skills) }
            elseif ($null -ne $j.lista) { $lista = @($j.lista) }
            elseif ($j -is [System.Array]) { $lista = @($j) }
            $slugs = @(Get-ChildItem -LiteralPath (Join-Path $script:Root "skills") -Directory | Where-Object { Test-Path (Join-Path $_.FullName "SKILL.md") } | ForEach-Object { $_.Name })
            $problemas = @()
            foreach ($slug in $slugs) {
                $n = @($lista | Where-Object { $_.slug -eq $slug -or $_.nome -eq $slug }).Count
                if ($n -ne 1) { $problemas += "$slug=$n" }
            }
            if ($problemas.Count -eq 0) { Pass "todas as skills do repo estao no Faro sem duplicar slug" }
            else { Fail ("skills do repo ausentes/duplicadas no Faro: " + ($problemas -join ", ")) }
        } catch {
            Fail "resposta de /api/v1/skills invalida: $($_.Exception.Message)"
        }
    } else {
        Fail "GET /api/v1/skills?conteudo=1 retornou HTTP $($skillsResp.Status)"
    }

    Write-Section "Invariantes de midia"
    $q = Invoke-SqlScalar "select count(*) from lead_media where categoria not in ('logo','simbolo','pessoas','local','produto_ou_servico')"
    if ($q -eq "0") { Pass "toda imagem em lead_media tem uma das 5 categorias validas" } else { Fail "lead_media tem categoria invalida (contagem=$q)" }
    $q = Invoke-SqlScalar "select count(*) from lead_media where svg_otimizado is not null and categoria not in ('logo','simbolo')"
    if ($q -eq "0") { Pass "SVG so existe para logo/simbolo" } else { Fail "ha SVG em categoria diferente de logo/simbolo (contagem=$q)" }
    $q = Invoke-SqlScalar "select count(*) from lead_media where categoria = 'pessoas' and aprovado = true"
    if ($q -eq "0") { Pass "nenhuma imagem de pessoas esta aprovada para publicacao" } else { Fail "ha imagem de pessoas aprovada (contagem=$q)" }

    Write-Section "Lock global do Chromium (advisory lock)"
    if ($null -ne $amb -and [int](Get-JsonField $amb "chromiumLockKey") -eq 1447381844) {
        Pass "CHROMIUM_LOCK_KEY do sidecar = 1447381844 (0x56454b54)"
    } else {
        Fail "CHROMIUM_LOCK_KEY do sidecar inesperada"
    }
    $patchPath = Join-Path $script:Root "patches\faro\0003-rastro-advisory-lock.patch"
    if ((Test-Path -LiteralPath $patchPath) -and ((Get-Content -Raw -LiteralPath $patchPath) -match "56454b54") -and ((Get-Content -Raw -LiteralPath $patchPath) -match "pg_try_advisory_lock")) {
        Pass "patch do rastro usa a mesma chave e pg_try_advisory_lock"
    } else {
        Fail "patch 0003 do rastro nao corresponde a chave do sidecar"
    }
    $vendorLock = Join-Path $script:Root "vendor\faro\servicos\rastro\src\chromium-lock.ts"
    if (Test-Path -LiteralPath $vendorLock) {
        if ((Get-Content -Raw -LiteralPath $vendorLock) -match "0x56454b54") { Pass "vendor/faro/servicos/rastro usa a chave compartilhada" }
        else { Fail "vendor/faro/servicos/rastro/src/chromium-lock.ts sem a chave 0x56454b54" }
    }
    $lockTest = Invoke-SidecarFile -Path "scripts/test-apoio/fase-03-lock.mjs"
    if ($lockTest.Code -eq 0) { Pass "advisory lock serializa duas sessoes no Postgres e libera apos release" }
    else { Fail ("teste do lock falhou: " + (Get-OutputTail -Text $lockTest.Output)) }

    Write-Section "Previa publicada: resposta, noindex, responsividade e rastreamento"
    $previewUrl = Invoke-SqlScalar "select `"linkPublico`" from `"Previa`" where `"linkPublico`" is not null and status <> 'DESCARTADA' and (`"expiraEm`" is null or `"expiraEm`" > now()) order by `"publicadaEm`" desc nulls last, `"criadoEm`" desc limit 1"
    if ($previewUrl -match "^https?://") {
        Pass "previa ativa encontrada para o teste: $previewUrl"
        $resp = Invoke-AbsoluteGet -Url $previewUrl -TimeoutSeconds 20
        if ($resp.Status -eq 200) { Pass "previa respondeu HTTP 200" } else { Fail "previa retornou status $($resp.Status): $($resp.Body)" }
        if ($resp.ElapsedMs -gt 0 -and $resp.ElapsedMs -lt 2000) { Pass "previa respondeu em $($resp.ElapsedMs)ms (< 2000ms)" }
        else { Fail "previa demorou $($resp.ElapsedMs)ms (alvo < 2s)" }
        $robots = [string]$resp.Headers["x-robots-tag"]
        if ($robots -match "(?i)noindex") { Pass "previa tem header X-Robots-Tag: noindex" }
        else { Fail "previa sem header X-Robots-Tag: noindex" }
        if ($resp.Body -match '(?i)<script[^>]+src=["'']https?://' -or $resp.Body -match '(?i)<link[^>]+href=["'']https?://') {
            Fail "HTML da previa contem <script>/<link> externo nao permitido"
        } else {
            Pass "HTML da previa nao carrega script/link externo via CDN"
        }

        $eventosAntes = Invoke-SqlScalar 'select count(*) from "EventoPrevia"'
        $visitou = $false
        if ($env:VEKTOR_TESTE_PULAR_PLAYWRIGHT -eq "1") {
            Skip "checagem Playwright 1440/375 pulada por VEKTOR_TESTE_PULAR_PLAYWRIGHT=1"
        } else {
            $pw = Invoke-SidecarFile -Path "scripts/test-apoio/fase-03-preview.mjs" -EnvOverrides @{ PREVIEW_URL = $previewUrl }
            if ($pw.Code -eq 0) {
                Pass "Playwright (sob advisory lock) validou 1440px e 375px sem overflow horizontal"
                $visitou = $true
            } else {
                Fail ("Playwright reprovou a previa em 1440px/375px: " + (Get-OutputTail -Text $pw.Output))
            }
        }
        if ($visitou) {
            $eventosDepois = $eventosAntes
            for ($ok = 0; $ok -lt 5; $ok++) {
                Start-Sleep -Seconds 1
                $eventosDepois = Invoke-SqlScalar 'select count(*) from "EventoPrevia"'
                if ($eventosAntes -match "^\d+$" -and $eventosDepois -match "^\d+$" -and [int]$eventosDepois -gt [int]$eventosAntes) { break }
            }
            if ($eventosAntes -match "^\d+$" -and $eventosDepois -match "^\d+$" -and [int]$eventosDepois -gt [int]$eventosAntes) {
                Pass "visita a previa registrou evento em EventoPrevia ($eventosAntes -> $eventosDepois)"
            } else {
                Fail "visita a previa nao registrou novo EventoPrevia (antes=$eventosAntes, depois=$eventosDepois)"
            }
        } else {
            Skip "evento de abertura/clique nao verificado porque a visita Playwright nao rodou"
        }
    } else {
        Fail "nenhuma previa publicada ativa encontrada em Previa.linkPublico (resultado=$previewUrl)"
    }

    Write-Section "Modelos e custo de LLM"
    $q = Invoke-SqlScalar "select count(*) from `"Previa`" p left join `"Modelo`" m on m.id = p.`"modeloId`" where m.id is null"
    if ($q -eq "0") { Pass "toda previa referencia um Modelo existente" } else { Fail "previas sem Modelo valido (contagem=$q)" }
    $q = Invoke-SqlScalar "select count(*) from llm_calls where status not in ('ok','erro','fallback','parse_falhou') or custo_usd < 0 or tokens_in < 0 or tokens_out < 0"
    if ($q -eq "0") { Pass "registro de llm_calls tem status e custos/tokens validos" } else { Fail "llm_calls com status/custo invalido (contagem=$q)" }

    $budgetRaw = Get-EnvValue "LLM_LEAD_BUDGET_BRL" "2"
    $rateRaw = Get-EnvValue "USD_BRL_RATE" "5.5"
    $budget = 0.0
    $rate = 0.0
    $okB = [double]::TryParse(($budgetRaw -replace ",", "."), [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$budget)
    $okR = [double]::TryParse(($rateRaw -replace ",", "."), [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$rate)
    if ($okB -and $okR -and $budget -gt 0 -and $budget -le 2 -and $rate -gt 0) {
        $estourados = Invoke-SqlScalar "select count(*) from (select lead_id, sum(custo_usd) as total from llm_calls where lead_id is not null group by lead_id) t where t.total::numeric * ${rate}::numeric > ${budget}::numeric"
        if ($estourados -eq "0") { Pass "nenhum lead estourou o teto de R$ $budget de LLM" }
        else { Fail "$estourados lead(s) com custo de LLM acima de R$ $budget" }
    } else {
        Fail "orcamento/cambio de LLM invalidos (LLM_LEAD_BUDGET_BRL=$budgetRaw, USD_BRL_RATE=$rateRaw)"
    }
}
