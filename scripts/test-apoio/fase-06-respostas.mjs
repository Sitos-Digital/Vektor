import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import http from "node:http";

// Banco temporário: a variável DATABASE_URL vem do docker compose exec.
// O mock Faro fica em loopback no container do sidecar.
const chamadasFaro = [];
let telegramCalls = [];
let fetchOriginal = null;

const mockFaro = http.createServer((req, res) => {
  let body = "";
  req.on("data", (d) => { body += d; });
  req.on("end", () => {
    let json = null;
    try { json = body ? JSON.parse(body) : null; } catch { json = body; }
    chamadasFaro.push({ method: req.method, path: req.url, body: json });

    res.writeHead(200, { "content-type": "application/json" });
    if (req.method === "POST" && /\/api\/v1\/negocios\/[^/]+\/etapa$/.test(req.url)) {
      res.end(JSON.stringify({ ok: true, mudou: true, negocio: { id: "teste", etapa: json?.etapa ?? "RESPONDEU" } }));
      return;
    }
    if (req.method === "PATCH" && /\/api\/v1\/negocios\/[^/]+$/.test(req.url)) {
      res.end(JSON.stringify({ ok: true, negocio: { id: "teste", ...(json ?? {}) } }));
      return;
    }
    if (req.method === "POST" && req.url === "/api/v1/lista-negra/checar") {
      res.end(JSON.stringify({ ok: true, limpo: true, achados: [] }));
      return;
    }
    if (req.method === "POST" && req.url === "/api/v1/conversas/enviar") {
      res.end(JSON.stringify({ ok: true, enviada: true }));
      return;
    }
    if (req.method === "POST" && req.url === "/api/v1/fila-instagram") {
      res.end(JSON.stringify({ ok: true, item: { id: "item-teste" } }));
      return;
    }
    res.end(JSON.stringify({ ok: true }));
  });
});

await new Promise((resolve) => mockFaro.listen(0, "127.0.0.1", resolve));
const mockPort = mockFaro.address().port;

// Ambiente de teste da Fase 6: mock Faro, sem LLM (usa fallback de copy),
// sem caixas reais, Telegram capturado por fetch interceptado.
process.env.FARO_URL = `http://127.0.0.1:${mockPort}`;
process.env.FARO_API_KEY = "chave-teste";
process.env.SIDECAR_DRY_RUN = "0";
process.env.OPENROUTER_API_KEY = "";
process.env.OPENCODE_API_KEY = "";
process.env.EMAIL_BOXES = "";
process.env.APP_SECRET = "segredo-teste-fase6";
process.env.PREVIEWS_COM_APROVACAO = "0";
process.env.EMAIL_JANELA_INICIO = "0";
process.env.EMAIL_JANELA_FIM = "23";
process.env.EMAIL_DIAS_UTEIS = "0";
process.env.TELEGRAM_BOT_TOKEN = "token-teste-fase6";
process.env.TELEGRAM_CHAT_ID = "12345";
process.env.ALERTA_TELEGRAM = "1";
process.env.RETENCAO_DIAS = "90";

const { query, fecharBanco } = await import("./dist/lib/db.js");
const { emailEngine } = await import("./dist/mail/smtp-imap.js");
const { runCadence } = await import("./dist/workers/cadence.js");
const { alertar, resolverAlerta } = await import("./dist/lib/telegram.js");

// Intercepta só o Telegram; o resto do fetch (mock Faro em loopback) segue normal.
fetchOriginal = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input.url;
  if (url.startsWith("https://api.telegram.org/")) {
    let body = null;
    try { body = init?.body ? JSON.parse(String(init.body)) : null; } catch { body = init?.body ?? null; }
    telegramCalls.push({ url, body });
    return new Response(JSON.stringify({ ok: true, result: { message_id: telegramCalls.length } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }
  return fetchOriginal(input, init);
};

// Mocka a caixa de entrada: o handler de resposta/bounce é exercitado sem IMAP real.
const mensagensSimuladas = [];
Object.defineProperty(emailEngine, "configurado", { get: () => true, configurable: true });
emailEngine.lerTodas = async () => mensagensSimuladas;
emailEngine.escolherCaixa = async () => null;
emailEngine.enviar = async () => {
  throw new Error("envio de e-mail não deveria ocorrer no teste de respostas");
};

async function inserirNegocio(dados) {
  const colunas = await query(
    `select column_name, data_type from information_schema.columns
     where table_schema = 'public' and table_name = 'Negocio'
       and is_nullable = 'NO' and column_default is null`,
  );
  const valores = { id: randomUUID(), nome: "Teste Fase 6" };
  Object.assign(valores, dados);
  for (const col of colunas) {
    const nome = col.column_name;
    if (Object.prototype.hasOwnProperty.call(valores, nome)) continue;
    const tipo = String(col.data_type ?? "").toLowerCase();
    if (/Em$|At$/.test(nome) || tipo.includes("timestamp")) valores[nome] = new Date();
    else if (tipo.includes("bool")) valores[nome] = false;
    else if (tipo.includes("int") || tipo.includes("numeric") || tipo.includes("double")) valores[nome] = 0;
    else valores[nome] = "";
  }
  const nomes = Object.keys(valores);
  const sql = `insert into "Negocio" (${nomes.map((n) => `"${n.replace(/"/g, '""')}"`).join(",")})
               values (${nomes.map((_, i) => `$${i + 1}`).join(",")})`;
  await query(sql, nomes.map((n) => valores[n]));
  return valores.id;
}

async function inserirTouchEmail(negocioId, externoId) {
  await query(
    `insert into outreach_touches
      (id, negocio_id, canal, tentativa_tipo, enviado_em, dia_semana_envio, hora_envio,
       status, externo_id, caixa, assunto, corpo, criado_em)
     values ($1, $2, 'email', 'D0', now(), 1, '10:00', 'enviado', $3, 'caixa-teste', 'Assunto teste', 'Corpo teste', now())`,
    [randomUUID(), negocioId, externoId],
  );
}

try {
  const agora = new Date();
  const idResp = await inserirNegocio({
    nome: "Teste Fase 6 Resposta",
    etapa: "CONTATADO",
    subestado: "email_d0",
    email: "resp-fase6@example.com",
    conversaPausada: false,
  });
  const idAuto = await inserirNegocio({
    nome: "Teste Fase 6 Auto Resposta",
    etapa: "CONTATADO",
    subestado: "email_d0",
    email: "auto-fase6@example.com",
    conversaPausada: false,
  });
  const idBounce = await inserirNegocio({
    nome: "Teste Fase 6 Bounce",
    etapa: "CONTATADO",
    subestado: "email_d0",
    email: "bounce-fase6@example.com",
    whatsapp: "5544999998888",
    conversaPausada: false,
  });
  await inserirTouchEmail(idResp, "msg-original-resp-fase6");
  await inserirTouchEmail(idAuto, "msg-original-auto-fase6");
  await inserirTouchEmail(idBounce, "msg-original-bounce-fase6");

  mensagensSimuladas.push(
    {
      caixa: "caixa-1", uid: 1, providerId: "p1", de: "resp-fase6@example.com",
      para: "contato@vektor.local", assunto: "Re: Uma ideia", texto: "Tenho interesse, pode me mandar mais detalhes?",
      data: agora, messageId: "<reply-resp@example.com>", inReplyTo: "msg-original-resp-fase6",
      tipo: "resposta", bounceDuro: false,
    },
    {
      caixa: "caixa-1", uid: 2, providerId: "p2", de: "auto-fase6@example.com",
      para: "contato@vektor.local", assunto: "Automatic reply: fora do escritório",
      texto: "Estou fora do escritório.", data: agora, messageId: "<reply-auto@example.com>",
      inReplyTo: "msg-original-auto-fase6", tipo: "auto_resposta", bounceDuro: false,
    },
    {
      caixa: "caixa-1", uid: 3, providerId: "p3", de: "mailer-daemon@example.com",
      para: "contato@vektor.local", assunto: "Delivery Status Notification (Failure)",
      texto: "550 5.1.1 User unknown", data: agora, messageId: "<bounce@example.com>",
      inReplyTo: "msg-original-bounce-fase6", tipo: "bounce", bounceDuro: true,
    },
  );

  const resultado = await runCadence();
  assert.equal(resultado.entrada?.respostas, 1, `respostas classificadas: ${JSON.stringify(resultado.entrada)}`);
  assert.equal(resultado.entrada?.bounces, 1, `bounces classificados: ${JSON.stringify(resultado.entrada)}`);

  // Resposta humana: touch respondido e Faro chamado para RESPONDEU + pausa.
  const [touchResp] = await query(
    `select status, respondeu_em as "respondeuEm" from outreach_touches where externo_id = $1`,
    ["msg-original-resp-fase6"],
  );
  assert.equal(touchResp?.status, "respondeu", "resposta humana deveria marcar status=respondeu");
  assert.ok(touchResp?.respondeuEm, "resposta humana deveria preencher respondeu_em");
  assert.ok(
    chamadasFaro.some((c) => c.method === "POST" && c.path === `/api/v1/negocios/${idResp}/etapa` && c.body?.etapa === "RESPONDEU"),
    "Faro não recebeu POST etapa=RESPONDEU para a resposta",
  );
  assert.ok(
    chamadasFaro.some((c) => c.method === "PATCH" && c.path === `/api/v1/negocios/${idResp}` && c.body?.subestado === "respondeu" && c.body?.conversaPausada === true),
    "Faro não recebeu PATCH subestado=respondeu/conversaPausada=true",
  );

  // Auto-resposta não conta como resposta nem pausa a cadência.
  const [touchAuto] = await query(
    `select status, respondeu_em as "respondeuEm" from outreach_touches where externo_id = $1`,
    ["msg-original-auto-fase6"],
  );
  assert.equal(touchAuto?.status, "enviado", "auto-resposta não pode mudar o status do toque");
  assert.equal(touchAuto?.respondeuEm, null, "auto-resposta não pode preencher respondeu_em");
  assert.ok(
    !chamadasFaro.some((c) => c.path === `/api/v1/negocios/${idAuto}/etapa`),
    "auto-resposta não pode mover o lead para RESPONDEU",
  );

  // Hard bounce: marca bounce_hard e escala imediatamente para WhatsApp (mock).
  const [touchBounce] = await query(
    `select status, motivo from outreach_touches where externo_id = $1`,
    ["msg-original-bounce-fase6"],
  );
  assert.equal(touchBounce?.status, "bounce_hard", "hard bounce deveria marcar bounce_hard");
  assert.ok(
    chamadasFaro.some((c) => c.method === "POST" && c.path === "/api/v1/conversas/enviar" && c.body?.negocioId === idBounce && c.body?.texto?.length > 0),
    "hard bounce não escalou para POST /api/v1/conversas/enviar (mock)",
  );
  const [touchZap] = await query(
    `select count(*)::int as total from outreach_touches where negocio_id = $1 and canal = 'whatsapp'`,
    [idBounce],
  );
  assert.ok(touchZap.total >= 1, "escalada por hard bounce deveria gravar toque de WhatsApp");

  // Notificação (Telegram) com captura por fetch: envia, deduplica e resolve.
  telegramCalls = [];
  await alertar("teste:fase6:resposta", "Lead respondeu no e-mail", "P2");
  assert.equal(telegramCalls.length, 1, "alerta novo deveria enviar uma mensagem");
  assert.match(telegramCalls[0].url, /api\.telegram\.org\/bottoken-teste-fase6\/sendMessage$/);
  assert.equal(telegramCalls[0].body.chat_id, "12345");
  assert.ok(String(telegramCalls[0].body.text).includes("[P2]") && String(telegramCalls[0].body.text).includes("Lead respondeu"), "texto do alerta inesperado");
  const [aberto] = await query(`select chave from alert_state where chave = $1`, ["teste:fase6:resposta"]);
  assert.equal(aberto?.chave, "teste:fase6:resposta", "alert_state deveria registrar o alerta aberto");

  await alertar("teste:fase6:resposta", "Repetição dentro de 30 min", "P2");
  assert.equal(telegramCalls.length, 1, "alerta repetido em <30 min deve ser deduplicado");

  await resolverAlerta("teste:fase6:resposta", "Teste resolvido");
  assert.equal(telegramCalls.length, 2, "resolverAlerta deveria notificar a resolução");
  const restantes = await query(`select chave from alert_state where chave = $1`, ["teste:fase6:resposta"]);
  assert.equal(restantes.length, 0, "resolverAlerta deveria remover alert_state");

  console.log("OK");
} finally {
  globalThis.fetch = fetchOriginal;
  await fecharBanco().catch(() => undefined);
  await new Promise((resolve) => {
    mockFaro.close(resolve);
    mockFaro.closeAllConnections?.();
  });
}
