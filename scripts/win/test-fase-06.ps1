# Fase 6 - Handler de resposta e notificacao (Windows 11 / PowerShell)
. "$PSScriptRoot\test-fase.ps1"

Invoke-Phase -Phase 6 -Title "Handler de resposta e notificacao" -Body {
    Write-Section "Handler de e-mail, hard bounce -> WhatsApp e notificacao (banco temporario + mocks)"
    $dbName = "faro_fase6_test_$PID"
    $temp = New-TempDatabase -Name $dbName
    if ($temp.Ok) {
        $node = Invoke-SidecarFile -Path "scripts/test-apoio/fase-06-respostas.mjs" -EnvOverrides @{ DATABASE_URL = $temp.Url }
        if ($node.Code -eq 0) {
            Pass "resposta marca RESPONDEU/pausa, auto-resposta nao pausa, hard bounce escala WhatsApp e alerta notifica/deduplica/resolve"
        } else {
            Fail ("teste de respostas/notificacao falhou: " + (Get-OutputTail -Text $node.Output -Lines 10 -MaxChars 600))
        }
        Remove-TempDatabase -Name $dbName
    } else {
        Fail ("schema no banco temporario falhou: " + (Get-OutputTail -Text $temp.Output -Lines 5 -MaxChars 300))
    }

    Write-Section "Endpoints de conversas do Faro (WhatsApp)"
    foreach ($rota in @("/api/v1/conversas/novas", "/api/v1/conversas/travas")) {
        $r = Invoke-ApiRequest -Method "GET" -Path $rota
        if ($r.Status -eq 200) { Pass "GET $rota respondeu 200" }
        else { Fail "GET $rota retornou HTTP $($r.Status)" }
    }

    Write-Section "Invariantes de resposta e escalada no banco"
    $q = Invoke-SqlScalar "select count(*) from outreach_touches t join `"Negocio`" n on n.id = t.negocio_id where t.status = 'respondeu' and n.etapa not in ('RESPONDEU','FECHADO')"
    if ($q -eq "0") { Pass "toque respondido sempre esta em lead RESPONDEU/FECHADO" }
    else { Fail "ha toque respondido em lead fora de RESPONDEU/FECHADO (contagem=$q)" }
    $q = Invoke-SqlScalar "select count(*) from `"Negocio`" where etapa = 'RESPONDEU' and coalesce(`"conversaPausada`", false) = false"
    if ($q -eq "0") { Pass "todo lead em RESPONDEU esta com conversaPausada=true" }
    else { Fail "lead em RESPONDEU sem conversaPausada=true (contagem=$q)" }
    $q = Invoke-SqlScalar "select count(*) from (select distinct t.negocio_id from outreach_touches t join `"Negocio`" n on n.id = t.negocio_id where t.status = 'bounce_hard' and n.etapa not in ('DESCARTADO') and coalesce(n.subestado, '') not in ('whatsapp','fila_instagram','sem_resposta','optout','descartado','anonimizado') and not exists (select 1 from outreach_touches x where x.negocio_id = t.negocio_id and x.canal in ('whatsapp','instagram')) and not exists (select 1 from instagram_queue q where q.negocio_id = t.negocio_id)) x"
    if ($q -eq "0") { Pass "todo hard bounce tem escalada registrada (WhatsApp/Instagram/Fila)" }
    else { Fail "hard bounce sem escalada registrada (contagem=$q)" }
    $bounces = Invoke-SqlScalar "select count(*) from outreach_touches where status = 'bounce_hard'"
    Info "toques com bounce_hard registrados: $bounces"

    Write-Section "Notificacao no ambiente real"
    $tgToken = Get-EnvValue "TELEGRAM_BOT_TOKEN" ""
    $tgChat = Get-EnvValue "TELEGRAM_CHAT_ID" ""
    if (-not [string]::IsNullOrWhiteSpace($tgToken) -and -not [string]::IsNullOrWhiteSpace($tgChat)) {
        Pass "TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID configurados"
    } else {
        Fail "variaveis do Telegram vazias no .env"
    }
    $notifyScript = Join-Path $script:Root "scripts\notify-telegram.sh"
    if ((Test-Path -LiteralPath $notifyScript) -and ((Get-Item -LiteralPath $notifyScript).Length -gt 0)) {
        Pass "scripts/notify-telegram.sh presente"
    } else {
        Fail "scripts/notify-telegram.sh ausente"
    }
    if ($env:VEKTOR_TESTE_TELEGRAM -eq "1") {
        try {
            $req = New-Object System.Net.Http.HttpRequestMessage
            $req.Method = New-Object System.Net.Http.HttpMethod("POST")
            $req.RequestUri = [Uri]"https://api.telegram.org/bot$tgToken/sendMessage"
            $payload = ConvertTo-JsonCompact -Object @{ chat_id = $tgChat; text = ("Teste automatico Fase 6 vektor " + [DateTime]::UtcNow.ToString("o")); disable_web_page_preview = $true }
            $req.Content = New-Object System.Net.Http.StringContent($payload, [System.Text.Encoding]::UTF8, "application/json")
            $resp = $script:HttpClient.SendAsync($req).GetAwaiter().GetResult()
            $code = [int]$resp.StatusCode
            $body = $resp.Content.ReadAsStringAsync().GetAwaiter().GetResult()
            $resp.Dispose(); $req.Dispose()
            if ($code -ge 200 -and $code -lt 300) { Pass "mensagem de teste enviada ao Telegram real" }
            else { Fail "Telegram retornou HTTP ${code}: $body" }
        } catch {
            Fail "falha ao enviar ao Telegram real: $($_.Exception.Message)"
        }
    } else {
        Skip "envio real ao Telegram pulado (use VEKTOR_TESTE_TELEGRAM=1 para enviar)"
    }
    $alerta = Invoke-SqlScalar "select case when to_regclass('public.alert_state') is null then 'nao' else 'sim' end"
    if ($alerta -eq "sim") { Pass "tabela alert_state existe para dedup de alertas" }
    else { Fail "tabela alert_state ausente" }
}
