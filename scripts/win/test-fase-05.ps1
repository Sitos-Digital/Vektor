# Fase 5 - Envio de e-mail/WhatsApp (Windows 11 / PowerShell)
. "$PSScriptRoot\test-fase.ps1"

Invoke-Phase -Phase 5 -Title "Envio de e-mails e mensagens WhatsApp" -Body {
    Write-Section "Worker de cadencia e estado do motor"
    $workers = Get-SidecarJson -Path "/workers"
    $nomes = @()
    if ($null -ne $workers -and $null -ne $workers.workers) {
        $nomes = @($workers.workers | ForEach-Object { [string]$_.nome })
    }
    if ($nomes -contains "cadence") { Pass "worker cadence registrado no sidecar" }
    else { Fail "worker cadence ausente em GET /workers" }
    $health = Get-SidecarJson -Path "/health"
    if ($null -ne $health -and (Get-JsonField $health "dryRun") -eq $false) {
        Pass "sidecar fora de dry-run (envio habilitado)"
    } else {
        Fail "sidecar em SIDECAR_DRY_RUN=1 ou /health indisponivel; envio bloqueado"
    }

    Write-Section "Envio com email catcher SMTP e mock HTTP do Faro"
    $node = Invoke-SidecarFile -Path "scripts/test-apoio/fase-05-envio.mjs" -EnvOverrides @{ SIDECAR_DRY_RUN = "0" }
    if ($node.Code -eq 0) {
        Pass "EmailEngine enviou via SMTP para o catcher (headers/opt-out/corpo), caixas respeitam limite diario, supressao bloqueia e FaroClient chamou o mock de WhatsApp"
    } else {
        Fail ("teste de envio falhou: " + (Get-OutputTail -Text $node.Output -Lines 10 -MaxChars 600))
    }

    Write-Section "Invariantes de envio em outreach_touches"
    $q = Invoke-SqlScalar "select count(*) from outreach_touches where canal not in ('email','whatsapp','instagram') or tentativa_tipo not in ('D0','F1','F2','MANUAL') or status not in ('enviado','respondeu','bounce_hard','bounce_soft','optout')"
    if ($q -eq "0") { Pass "canal, tentativa e status dos toques sao validos" }
    else { Fail "outreach_touches com canal/tentativa/status invalido (contagem=$q)" }

    $q = Invoke-SqlScalar "select count(*) from outreach_touches where canal = 'email' and enviado_em is not null and (dia_semana_envio is null or dia_semana_envio not between 0 and 6 or hora_envio is null or hora_envio !~ '^[0-9]{2}:[0-9]{2}$')"
    if ($q -eq "0") { Pass "todo toque de e-mail enviado tem dia da semana e hora (HH:MM)" }
    else { Fail "toques de e-mail sem dia/hora validos (contagem=$q)" }

    $q = Invoke-SqlScalar "select count(*) from outreach_touches where canal = 'email' and enviado_em is not null and (caixa is null or btrim(caixa) = '')"
    if ($q -eq "0") { Pass "todo toque de e-mail enviado registra a caixa remetente (sticky sender)" }
    else { Fail "toque de e-mail sem caixa remetente (contagem=$q)" }

    $q = Invoke-SqlScalar "select count(*) from outreach_touches where status = 'respondeu' and respondeu_em is null"
    if ($q -eq "0") { Pass "toque respondido tem respondeu_em preenchido" }
    else { Fail "toque respondido sem respondeu_em (contagem=$q)" }

    $enviados = Invoke-SqlScalar "select count(*) from outreach_touches where enviado_em is not null"
    Info "toques enviados registrados no banco: $enviados"
}
