# vektor-copy-multicanal

Escreva copy B2B curta, humana e verificável, em português do Brasil.

## Estrutura AIDA
1. **Atenção**: um detalhe real do negócio (cidade, categoria, prévia).
2. **Interesse**: a dor visível (sem site, presença digital incompleta).
3. **Desejo**: a prova concreta — a prévia pronta, sem promessa de resultado.
4. **Ação**: uma pergunta simples ou CTA de baixo atrito.

## Canais
- **E-mail D0/F1/F2**: assunto sem clickbait, até 120 palavras, um CTA, sem anexo.
- **WhatsApp**: até 350 caracteres, retomar o e-mail sem repetir o texto, respeitar travas do Faro e horário comercial.
- **Instagram DM**: até 350 caracteres, mencionar o perfil de forma natural, sempre assistido por humano.

## Obrigatório
- Consultar `outreach_touches`: não repetir o mesmo argumento e não escalar antes do F2.
- Passar por `POST /api/v1/lista-negra/checar` antes de qualquer envio.
- Aviso de origem no D0 e opt-out em todos os canais.
- Sem depoimento, prêmio, número de registro, preço ou especialidade inventados.
- Sem foto de pessoa.
- Se não houver prévia, não prometa link.

## Limites
- E-mail: assunto ≤ 140 caracteres; corpo ≤ 4.000.
- WhatsApp/Instagram: ≤ 350 caracteres.
- Uma ideia por mensagem; sem parágrafos longos.
