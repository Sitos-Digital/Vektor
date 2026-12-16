# Fase 1 - Extracao de leads (Windows 11 / PowerShell)
. "$PSScriptRoot\test-fase.ps1"

Invoke-Phase -Phase 1 -Title "Extracao de leads" -Body {
    if (-not (Assert-StackPreconditions)) { return }

    Write-Section "Worker de expansao e configuracao"
    $workers = Get-SidecarJson -Path "/workers"
    $nomes = @()
    if ($null -ne $workers -and $null -ne $workers.workers) {
        $nomes = @($workers.workers | ForEach-Object { [string]$_.nome })
    }
    if ($nomes -contains "expansion") { Pass "worker expansion registrado no sidecar" }
    else { Fail "worker expansion ausente em GET /workers" }

    $health = Get-SidecarJson -Path "/health"
    if ($null -ne $health -and (Get-JsonField $health "dryRun") -eq $false) {
        Pass "sidecar fora de dry-run (coleta habilitada)"
    } else {
        Fail "sidecar em SIDECAR_DRY_RUN=1 ou /health indisponivel; a coleta nao roda"
    }

    $nicho = Get-EnvValue "EXPANSION_NICHO" "estetica"
    $regiao = Get-EnvValue "EXPANSION_REGIAO" "campo-mourao-pr"
    if ($nicho -eq "estetica" -and $regiao -eq "campo-mourao-pr") {
        Pass "celula piloto configurada: estetica x campo-mourao-pr"
    } else {
        Fail "celula piloto fora do esperado (EXPANSION_NICHO=$nicho, EXPANSION_REGIAO=$regiao)"
    }

    Write-Section "Thompson, quarentena, supressao e config (unitario)"
    $node = Invoke-SidecarFile -Path "scripts/test-apoio/fase-01-extracao.mjs"
    if ($node.Code -eq 0) {
        Pass "Thompson, quarentena em Postgres, supressao e config de expansao passaram"
    } else {
        Fail ("unidade de extracao falhou: " + (Get-OutputTail -Text $node.Output))
    }

    Write-Section "Celulas, coleta e deduplicacao"
    $ativas = Invoke-SqlScalar "select count(*) from thompson_cells where quarentena_ate is null or quarentena_ate <= now()"
    if ($ativas -match "^\d+$" -and [int]$ativas -ge 1) { Pass "ha celula Thompson ativa para sorteio ($ativas)" }
    else { Fail "nenhuma celula Thompson ativa (contagem=$ativas); rode o worker expansion" }

    $dups = Invoke-SqlScalar "select count(*) from (select `"placeId`" from `"Negocio`" where `"placeId`" is not null group by `"placeId`" having count(*) > 1) t"
    if ($dups -eq "0") { Pass "nenhum placeId duplicado em Negocio" }
    else { Fail "ha placeId duplicado em Negocio (contagem=$dups)" }

    $coletados = Invoke-SqlScalar "select count(*) from `"Negocio`" where origem = 'rastro'"
    if ($coletados -match "^\d+$" -and [int]$coletados -ge 1) {
        Pass "ha lead coletado pelo rastro no banco ($coletados)"
    } else {
        Skip "nenhum lead com origem=rastro ainda (contagem=$coletados); o teste de deduplicacao cobre a API"
    }

    $sufixo = "$PID-" + [Guid]::NewGuid().ToString("N").Substring(0, 6)
    $placeId = "vektor-teste-fase1-dedup-$sufixo"
    $nome = "Teste-Fase1-dedup-$sufixo"
    $extra = '"placeId":"' + $placeId + '","cidade":"Campo Mourao"'
    $id1 = New-TestLead -Name $nome -ExtraJson $extra
    if ($null -ne $id1) {
        $body = '{"nome":"' + $nome + '",' + $extra + '}'
        $segunda = Invoke-ApiRequest -Method "POST" -Path "/api/v1/negocios" -Body $body
        if (@(200, 201) -contains $segunda.Status) {
            $id2 = [string](Get-JsonField $segunda.Body "negocio.id")
            if ([string]::IsNullOrWhiteSpace($id2)) { $id2 = [string](Get-JsonField $segunda.Body "id") }
            if (-not [string]::IsNullOrWhiteSpace($id2) -and $id2 -ne $id1 -and $id2 -match "^[A-Za-z0-9_-]{1,80}$") {
                Register-CleanupLead -Id $id2
            }
        }
        $listaResp = Invoke-ApiRequest -Method "GET" -Path "/api/v1/negocios?q=$nome"
        $quantidade = -1
        if ($listaResp.Status -eq 200) {
            try {
                $j = $listaResp.Body | ConvertFrom-Json
                $arr = @()
                if ($null -ne $j.negocios) { $arr = @($j.negocios) }
                $achados = @($arr | Where-Object { $_.placeId -eq $placeId -or $_.nome -eq $nome })
                $quantidade = $achados.Count
            } catch {
                $quantidade = -1
            }
        }
        if ($listaResp.Status -eq 200 -and $quantidade -eq 1) {
            Pass "mesmo placeId coletado duas vezes nao duplicou o lead (API retornou 1)"
        } else {
            Fail "deduplicacao por placeId falhou (HTTP $($listaResp.Status), ocorrencias=$quantidade)"
        }
    } else {
        Fail "nao foi possivel criar lead temporario para o teste de deduplicacao"
    }
}
