# Fase 2 - Enriquecimento (Windows 11 / PowerShell)
. "$PSScriptRoot\test-fase.ps1"

Invoke-Phase -Phase 2 -Title "Enriquecimento de leads" -Body {
    Write-Section "Worker de enriquecimento e configuracao"
    $workers = Get-SidecarJson -Path "/workers"
    $nomes = @()
    if ($null -ne $workers -and $null -ne $workers.workers) {
        $nomes = @($workers.workers | ForEach-Object { [string]$_.nome })
    }
    if ($nomes -contains "enrichment") { Pass "worker enrichment registrado no sidecar" }
    else { Fail "worker enrichment ausente em GET /workers" }

    $health = Get-SidecarJson -Path "/health"
    if ($null -ne $health -and (Get-JsonField $health "dryRun") -eq $false) {
        Pass "sidecar fora de dry-run (enriquecimento habilitado)"
    } else {
        Fail "sidecar em SIDECAR_DRY_RUN=1 ou /health indisponivel; o enriquecimento nao roda"
    }

    Write-Section "Score score_v1, bonus MX, hard-stop e sonda SMTP (unitario)"
    $node = Invoke-SidecarFile -Path "scripts/test-apoio/fase-02-enriquecimento.mjs"
    if ($node.Code -eq 0) {
        Pass "todos os casos de score, MX, hard-stop, SMTP invalido e config de enriquecimento passaram"
    } else {
        Fail ("unidade de enriquecimento falhou: " + (Get-OutputTail -Text $node.Output))
    }

    $amb = Get-SidecarAmbiente
    if ($null -ne $amb) {
        if ((Get-JsonField $amb "openserpUrl") -eq $true) { Pass "OPENSERP_URL configurada no sidecar" }
        else { Fail "OPENSERP_URL ausente no sidecar" }
        if ((Get-JsonField $amb "apolloApiKey") -eq $true) { Pass "APOLLO_API_KEY configurada no sidecar" }
        else { Fail "APOLLO_API_KEY ausente no sidecar" }
    } else {
        Fail "nao foi possivel ler ambiente do sidecar"
    }

    Write-Section "Invariantes de score e hard-stop no banco"
    $enriquecidos = Invoke-SqlScalar "select count(*) from `"Negocio`" where score is not null and `"scoreVersao`" = 'score_v1'"
    if ($enriquecidos -match "^\d+$" -and [int]$enriquecidos -ge 1) {
        Pass "ha leads enriquecidos com score_v1 no banco ($enriquecidos)"
    } else {
        Fail "nenhum lead com score_v1 (contagem=$enriquecidos); o enriquecimento ainda nao rodou"
    }

    $q = Invoke-SqlScalar "select count(*) from `"Negocio`" where score is not null and (score < 0 or score > 100)"
    if ($q -eq "0") { Pass "scores estao em 0..100" } else { Fail "scores fora de 0..100 (contagem=$q)" }

    $q = Invoke-SqlScalar "select count(*) from `"Negocio`" where score is not null and (coalesce(`"scoreVersao`", '') <> 'score_v1' or coalesce(`"scoreDetalhe`", '') = '')"
    if ($q -eq "0") { Pass "todo lead com score tem scoreVersao=score_v1 e scoreDetalhe preenchido" }
    else { Fail "lead com score sem versao/detalhe (contagem=$q)" }

    $q = Invoke-SqlScalar "select count(*) from `"Negocio`" where score is not null and score < 60 and subestado = 'qualificado'"
    if ($q -eq "0") { Pass "nenhum lead abaixo do corte 60 esta marcado como qualificado" }
    else { Fail "lead com score < 60 marcado como qualificado (contagem=$q)" }

    $q = Invoke-SqlScalar "select count(*) from `"Negocio`" where score is not null and score < 45 and subestado in ('qualificado','reavaliar')"
    if ($q -eq "0") { Pass "nenhum lead com score < 45 ficou em qualificado/reavaliar" }
    else { Fail "lead com score < 45 em faixa errada (contagem=$q)" }

    $q = Invoke-SqlScalar "select count(*) from `"Negocio`" where `"scoreDetalhe`" is not null and (`"scoreDetalhe`"::jsonb->'presenca'->>'status') = 'proprio_ativo' and not (score = 0 and subestado = 'descartado' and etapa = 'DESCARTADO')"
    if ($q -eq "0") { Pass "todo lead com site proprio ativo esta DESCARTADO com score 0 (hard-stop)" }
    else { Fail "lead com site proprio ativo fora do hard-stop (contagem=$q)" }

    $q = Invoke-SqlScalar "select count(*) from `"Negocio`" where `"scoreDetalhe`" is not null and (`"scoreDetalhe`"::jsonb->'presenca'->>'status') = 'proprio_ativo' and coalesce(`"scoreDetalhe`"::jsonb->'apollo'->>'usado', 'false') = 'true'"
    if ($q -eq "0") { Pass "hard-stop nao acionou Apollo" }
    else { Fail "lead com site proprio ativo acionou Apollo (contagem=$q)" }

    $q = Invoke-SqlScalar "select count(*) from `"Negocio`" where `"scoreDetalhe`" is not null and (`"scoreDetalhe`"::jsonb->'detalhe'->>'bonusMx') = '10' and subestado = 'descartado'"
    if ($q -eq "0") { Pass "lead com bonus MX nao foi descartado" }
    else { Fail "lead com bonus MX descartado (contagem=$q)" }

    $bonusMx = Invoke-SqlScalar "select count(*) from `"Negocio`" where `"scoreDetalhe`" is not null and (`"scoreDetalhe`"::jsonb->'detalhe'->>'bonusMx') = '10'"
    Info "leads com bonus MX pontuados: $bonusMx"

    Write-Section "Cota do Apollo"
    $limite = 75
    if ($null -ne $amb -and $null -ne (Get-JsonField $amb "apolloLimiteMes")) {
        $limite = [int](Get-JsonField $amb "apolloLimiteMes")
    } else {
        $limite = [int](Get-EnvValue "APOLLO_LIMITE_MES" "75")
    }
    if ($limite -gt 0 -and $limite -le 75) { Pass "APOLLO_LIMITE_MES=$limite (dentro dos 75 creditos gratuitos)" }
    else { Fail "APOLLO_LIMITE_MES=$limite maior que 75 ou invalido" }

    $apolloMes = Invoke-SqlScalar "select coalesce((select valor from sidecar_counters where chave = 'apollo:' || to_char(now() at time zone 'utc', 'YYYY-MM')), 0)"
    if ($apolloMes -match "^\d+$" -and [int]$apolloMes -le $limite) {
        Pass "creditos Apollo usados no mes: $apolloMes/$limite"
    } else {
        Fail "creditos Apollo usados ($apolloMes) passaram do limite ($limite)"
    }
}
