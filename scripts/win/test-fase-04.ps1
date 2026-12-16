# Fase 4 - Copy de prospeccao (Windows 11 / PowerShell)
. "$PSScriptRoot\test-fase.ps1"

Invoke-Phase -Phase 4 -Title "Copy de prospeccao por canal" -Body {
    Write-Section "Skill de copy e worker de cadencia"
    $copySkill = Join-Path $script:Root "skills\vektor-copy-multicanal\SKILL.md"
    if ((Test-Path -LiteralPath $copySkill) -and ((Get-Item -LiteralPath $copySkill).Length -gt 0)) {
        Pass "skill vektor-copy-multicanal presente"
    } else {
        Fail "skill vektor-copy-multicanal ausente"
    }
    if (Test-Path -LiteralPath $copySkill) {
        $txt = [System.IO.File]::ReadAllText($copySkill, [System.Text.Encoding]::UTF8)
        if ($txt.Contains("outreach_touches") -and $txt.Contains("lista-negra") -and $txt -match "350") {
            Pass "SKILL de copy exige historico outreach_touches, lista negra e limite de 350 caracteres"
        } else {
            Fail "SKILL de copy nao contem as regras esperadas (historico/lista negra/limite)"
        }
    }
    $workers = Get-SidecarJson -Path "/workers"
    $nomes = @()
    if ($null -ne $workers -and $null -ne $workers.workers) {
        $nomes = @($workers.workers | ForEach-Object { [string]$_.nome })
    }
    if ($nomes -contains "cadence") { Pass "worker cadence registrado (consumidor da copy)" }
    else { Fail "worker cadence ausente em GET /workers" }

    Write-Section "Geracao de copy por canal (Faro mockado e fallback sem LLM)"
    $node = Invoke-SidecarFile -Path "scripts/test-apoio/fase-04-copy.mjs"
    if ($node.Code -eq 0) {
        Pass "e-mail D0/F1/F2, WhatsApp e Instagram usam dados do lead; lista negra consultada e bloqueio funciona"
    } else {
        Fail ("teste de copy falhou: " + (Get-OutputTail -Text $node.Output -Lines 8 -MaxChars 500))
    }

    Write-Section "Lista negra e copy persistida no banco/API"
    $r1 = Invoke-ApiRequest -Method "POST" -Path "/api/v1/lista-negra/checar" -Body (ConvertTo-JsonCompact -Object @{ texto = "Ola, teste automatico da lista negra" })
    if ($r1.Status -eq 200) { Pass "POST /api/v1/lista-negra/checar respondeu 200" }
    else { Fail "POST /api/v1/lista-negra/checar retornou HTTP $($r1.Status)" }
    $r2 = Invoke-ApiRequest -Method "GET" -Path "/api/v1/lista-negra"
    if ($r2.Status -eq 200) { Pass "GET /api/v1/lista-negra respondeu 200" }
    else { Fail "GET /api/v1/lista-negra retornou HTTP $($r2.Status)" }

    $q = Invoke-SqlScalar "select count(*) from instagram_queue where texto is null or btrim(texto) = ''"
    if ($q -eq "0") { Pass "todo item da fila Instagram tem copy preenchida" }
    else { Fail "item da fila Instagram sem copy (contagem=$q)" }
    $q = Invoke-SqlScalar "select count(*) from instagram_queue where print_url is null or btrim(print_url) = ''"
    if ($q -eq "0") { Pass "todo item da fila Instagram tem print/link da previa" }
    else { Fail "item da fila Instagram sem print/link (contagem=$q)" }
    $q = Invoke-SqlScalar "select count(*) from instagram_queue where length(texto) > 350"
    if ($q -eq "0") { Pass "nenhuma copy de Instagram passa de 350 caracteres" }
    else { Fail "copy de Instagram acima de 350 caracteres (contagem=$q)" }
    $q = Invoke-SqlScalar "select count(*) from outreach_touches where canal = 'email' and enviado_em is not null and (corpo is null or btrim(corpo) = '')"
    if ($q -eq "0") { Pass "todo toque de e-mail enviado guarda o corpo da copy em outreach_touches" }
    else { Fail "toque de e-mail sem corpo persistido (contagem=$q)" }

    $q = Invoke-SqlScalar "select count(*) from `"Negocio`" where coalesce(email, '') <> '' or coalesce(whatsapp, '') <> '' or coalesce(instagram, '') <> ''"
    if ($q -match "^\d+$" -and [int]$q -ge 1) { Pass "ha leads com canal de contato disponivel para a copy ($q)" }
    else { Fail "nenhum lead com canal de contato (email/whatsapp/instagram) no banco" }
}
