import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import http from "node:http";
import net from "node:net";

import { EmailEngine, emailEngine } from "./dist/mail/smtp-imap.js";
import { FaroClient } from "./dist/lib/faro-client.js";
import { env } from "./dist/lib/env.js";
import { fecharBanco, query } from "./dist/lib/db.js";
import { estaSuprimido, hashSupressao } from "./dist/lib/supressao.js";

/**
 * Catcher SMTP mínimo em memória: aceita EHLO/AUTH/MAIL/RCPT/DATA e guarda a
 * mensagem bruta, o suficiente para o nodemailer do EmailEngine entregar.
 */
function iniciarCatcherSmtp() {
  return new Promise((resolve, reject) => {
    const mensagens = [];

    const server = net.createServer((socket) => {
      let buffer = "";
      let estado = "cmd"; // cmd | auth-user | auth-pass | auth-plain | data | fim
      let atual = { from: "", to: [], data: "" };
      const responder = (linha) => socket.write(`${linha}\r\n`);

      const pump = () => {
        for (;;) {
          if (estado === "data") {
            const fim = buffer.indexOf("\r\n.\r\n");
            if (fim < 0) return;
            atual.data += buffer.slice(0, fim);
            buffer = buffer.slice(fim + 5);
            mensagens.push(atual);
            atual = { from: "", to: [], data: "" };
            estado = "cmd";
            responder("250 2.0.0 OK queued");
            continue;
          }
          if (estado === "auth-user") {
            const fim = buffer.indexOf("\r\n");
            if (fim < 0) return;
            buffer = buffer.slice(fim + 2);
            estado = "auth-pass";
            responder("334 UGFzc3dvcmQ6");
            continue;
          }
          if (estado === "auth-pass" || estado === "auth-plain") {
            const fim = buffer.indexOf("\r\n");
            if (fim < 0) return;
            buffer = buffer.slice(fim + 2);
            estado = "cmd";
            responder("235 2.7.0 Authentication successful");
            continue;
          }
          if (estado === "fim") return;
          const fim = buffer.indexOf("\r\n");
          if (fim < 0) return;
          const linha = buffer.slice(0, fim);
          buffer = buffer.slice(fim + 2);
          const upper = linha.toUpperCase();
          if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
            socket.write("250-catcher\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE 10485760\r\n");
          } else if (upper === "AUTH PLAIN") {
            estado = "auth-plain";
            responder("334 ");
          } else if (upper.startsWith("AUTH PLAIN ")) {
            responder("235 2.7.0 Authentication successful");
          } else if (upper === "AUTH LOGIN") {
            estado = "auth-user";
            responder("334 VXNlcm5hbWU6");
          } else if (upper.startsWith("MAIL FROM:")) {
            atual.from = linha.slice(10).trim();
            responder("250 2.1.0 OK");
          } else if (upper.startsWith("RCPT TO:")) {
            atual.to.push(linha.slice(8).trim());
            responder("250 2.1.5 OK");
          } else if (upper === "DATA") {
            estado = "data";
            responder("354 End data with <CR><LF>.<CR><LF>");
          } else if (upper === "RSET") {
            atual = { from: "", to: [], data: "" };
            responder("250 OK");
          } else if (upper === "NOOP") {
            responder("250 OK");
          } else if (upper === "QUIT") {
            estado = "fim";
            responder("221 2.0.0 Bye");
            socket.end();
          } else {
            responder("250 OK");
          }
        }
      };

      socket.setEncoding("utf8");
      socket.on("data", (chunk) => {
        buffer += chunk;
        pump();
      });
      socket.on("error", () => undefined);
      responder("220 catcher ESMTP");
    });

    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, mensagens, port: server.address().port });
    });
  });
}

async function iniciarMockFaro() {
  const chamadas = [];
  let modoEnvio = "ok";
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => { body += d; });
    req.on("end", () => {
      chamadas.push({
        method: req.method,
        path: req.url,
        headers: req.headers,
        body: body ? JSON.parse(body) : null,
      });
      res.writeHead(200, { "content-type": "application/json" });
      if (req.url === "/api/v1/conversas/enviar") {
        if (modoEnvio === "ok") res.end(JSON.stringify({ ok: true, enviada: true }));
        else res.end(JSON.stringify({ ok: true, enviada: false, motivo: "fora_da_janela" }));
        return;
      }
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    chamadas,
    port: server.address().port,
    definirModoEnvio: (modo) => { modoEnvio = modo; },
  };
}

const catcher = await iniciarCatcherSmtp();
const mockFaro = await iniciarMockFaro();
const sufixo = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
let hashTeste = null;

try {
  // Configuração do motor real (caixas do .env) e limite diário nunca excedido.
  assert.equal(env.dryRun, false, "sidecar em dry-run: envio de e-mail bloqueado");
  assert.ok(env.emailBoxes.length >= 3, `caixas ativas=${env.emailBoxes.length} (esperado >= 3)`);
  for (const caixa of env.emailBoxes) {
    assert.ok(caixa.smtpHost && caixa.smtpUser && caixa.smtpPass, `caixa ${caixa.id} sem SMTP completo`);
    assert.ok(caixa.limiteDiario > 0 && caixa.limiteDiario <= 24, `caixa ${caixa.id} com limiteDiario=${caixa.limiteDiario} (máx 24)`);
  }
  assert.ok(env.emailLimiteDiarioPadrao > 0 && env.emailLimiteDiarioPadrao <= 24, "EMAIL_LIMITE_DIARIO acima de 24");
  assert.ok(env.emailJanelaInicio < env.emailJanelaFim, "janela de envio inválida");
  assert.ok(env.previewsComAprovacao >= 20, "PREVIEWS_COM_APROVACAO deve cobrir as 20 primeiras prévias");
  assert.ok(env.cadenceDiasF1 < env.cadenceDiasF2 && env.cadenceDiasF2 < env.cadenceDiasEscalada, "prazos da cadência fora de ordem");

  const usadosPorCaixa = new Map();
  for (const caixa of env.emailBoxes) {
    const usados = await emailEngine.enviadosHoje(caixa.id);
    usadosPorCaixa.set(caixa.id, usados);
    const limite = caixa.limiteDiario || env.emailLimiteDiarioPadrao;
    assert.ok(usados <= limite, `caixa ${caixa.id} já enviou ${usados}/${limite} hoje (limite excedido)`);
  }
  const escolhida = await emailEngine.escolherCaixa("teste-fase5-seed");
  if (escolhida) {
    const limite = escolhida.limiteDiario || env.emailLimiteDiarioPadrao;
    assert.ok((usadosPorCaixa.get(escolhida.id) ?? 0) < limite, "escolherCaixa devolveu caixa no limite");
  } else {
    for (const caixa of env.emailBoxes) {
      const limite = caixa.limiteDiario || env.emailLimiteDiarioPadrao;
      assert.ok((usadosPorCaixa.get(caixa.id) ?? 0) >= limite, "escolherCaixa retornou null mas há caixa disponível");
    }
  }

  // Supressão permanente bloqueia envio (consulta real em suppression_hashes).
  const emailSuprimido = `teste.supressao.${sufixo}@example.com`;
  hashTeste = hashSupressao(emailSuprimido, "email");
  await query(
    `insert into suppression_hashes (id, hash_sha256, motivo) values ($1, $2, 'teste_fase5')`,
    [randomUUID(), hashTeste],
  );
  assert.equal(await estaSuprimido([{ valor: emailSuprimido.toUpperCase(), tipo: "email" }]), true, "e-mail suprimido não foi bloqueado");
  await query(`delete from suppression_hashes where hash_sha256 = $1`, [hashTeste]);
  hashTeste = null;
  assert.equal(await estaSuprimido([{ valor: emailSuprimido, tipo: "email" }]), false, "hash de teste não foi removido");

  // Catcher SMTP: EmailEngine.enviar entrega de verdade pelo protocolo SMTP.
  const caixaTeste = {
    id: "caixa-catcher",
    fromNome: "Vektor Teste",
    fromEmail: "teste@vektor.local",
    smtpHost: "127.0.0.1",
    smtpPort: catcher.port,
    smtpSecure: false,
    smtpUser: "teste@vektor.local",
    smtpPass: "segredo-teste",
    imapHost: "",
    imapPort: 993,
    imapSecure: true,
    imapUser: "",
    imapPass: "",
    limiteDiario: 24,
    ativa: true,
  };
  const motorTeste = new EmailEngine([caixaTeste]);
  assert.equal(motorTeste.configurado, true, "EmailEngine com caixa de teste deveria estar configurado");
  const escolhidaTeste = await motorTeste.escolherCaixa("seed-catcher");
  assert.equal(escolhidaTeste?.id, "caixa-catcher", "escolherCaixa deveria devolver a única caixa de teste");

  const tokenCorpo = `corpo-${sufixo}`;
  const optoutUrl = `https://painel.example/o/negocio.${sufixo}`;
  const envio = await motorTeste.enviar({
    caixa: caixaTeste,
    para: "lead@example.com",
    assunto: `Teste Fase 5 ${sufixo}`,
    texto: `Olá,\n\n${tokenCorpo}\n`,
    headers: {
      "List-Unsubscribe": `<${optoutUrl}>, <mailto:unsubscribe@vektor.local>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  });
  assert.ok(envio.messageId, "enviar deveria retornar messageId");

  for (let i = 0; i < 50 && catcher.mensagens.length === 0; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const recebida = catcher.mensagens.at(-1);
  assert.ok(recebida, "o email catcher não recebeu a mensagem");
  assert.ok(recebida.to.some((t) => t.includes("lead@example.com")), `RCPT TO inesperado: ${recebida.to.join(",")}`);
  assert.ok(recebida.from.includes("teste@vektor.local"), `MAIL FROM inesperado: ${recebida.from}`);
  assert.match(recebida.data, /List-Unsubscribe:/i, "mensagem sem header List-Unsubscribe");
  assert.ok(recebida.data.includes(optoutUrl), "header List-Unsubscribe sem URL de opt-out");
  assert.match(recebida.data, /List-Unsubscribe-Post:\s*List-Unsubscribe=One-Click/i, "mensagem sem List-Unsubscribe-Post");
  assert.ok(recebida.data.includes(tokenCorpo), "corpo da mensagem não chegou ao catcher");

  // WhatsApp: FaroClient fala com um mock HTTP do Faro e envia POST /conversas/enviar.
  const clienteMock = new FaroClient(`http://127.0.0.1:${mockFaro.port}`, "chave-teste");
  const textoWhats = "Olá! Teste de mensagem WhatsApp com dados do lead.";
  const respostaOk = await clienteMock.enviarWhatsApp("negocio-teste", textoWhats);
  assert.equal(respostaOk.enviada, true, "mock deveria confirmar envio");
  const reqEnvio = mockFaro.chamadas.find((c) => c.method === "POST" && c.path === "/api/v1/conversas/enviar");
  assert.ok(reqEnvio, "POST /api/v1/conversas/enviar não foi chamado");
  assert.equal(reqEnvio.headers.authorization, "Bearer chave-teste");
  assert.equal(reqEnvio.body.negocioId, "negocio-teste");
  assert.equal(reqEnvio.body.texto, textoWhats);

  mockFaro.definirModoEnvio("bloqueado");
  const respostaBloqueada = await clienteMock.enviarWhatsApp("negocio-teste", textoWhats);
  assert.equal(respostaBloqueada.enviada, false, "mock deveria devolver enviada=false");
  assert.equal(respostaBloqueada.motivo, "fora_da_janela");

  console.log("OK");
} finally {
  if (hashTeste) {
    await query(`delete from suppression_hashes where hash_sha256 = $1`, [hashTeste]).catch(() => undefined);
  }
  await fecharBanco().catch(() => undefined);
  await new Promise((resolve) => {
    catcher.server.close(resolve);
    catcher.server.closeAllConnections?.();
  });
  await new Promise((resolve) => {
    mockFaro.server.close(resolve);
    mockFaro.server.closeAllConnections?.();
  });
}
