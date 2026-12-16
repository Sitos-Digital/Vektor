import assert from "node:assert/strict";
import http from "node:http";

const chamadas = [];
let bloquearTexto = false;

const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (d) => { body += d; });
  req.on("end", () => {
    chamadas.push({ method: req.method, path: req.url, body });
    if (req.method === "POST" && req.url === "/api/v1/lista-negra/checar") {
      let texto = "";
      try { texto = String(JSON.parse(body).texto ?? ""); } catch { /* corpo inválido vira bloqueio */ }
      const limpo = !bloquearTexto && !texto.includes("BLOQUEADO");
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, limpo }));
      return;
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: false, erro: "nao_encontrado" }));
  });
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;

// Define o ambiente ANTES de importar os módulos (env.ts lê tudo no import).
process.env.FARO_URL = `http://127.0.0.1:${port}`;
process.env.FARO_API_KEY = "chave-teste";
process.env.SIDECAR_DRY_RUN = "0";
process.env.OPENROUTER_API_KEY = "";
process.env.OPENCODE_API_KEY = "";
process.env.LLM_LEAD_BUDGET_BRL = "2";

const { gerarCopyEmail, gerarCopyWhatsApp, gerarCopyInstagram, TextoBloqueado } = await import("./dist/lib/copy.js");
const { fecharBanco } = await import("./dist/lib/db.js");

const agora = new Date();
const negocioBase = {
  id: "negocio-teste-copy",
  nome: "Studio Bella",
  whatsapp: "5544999998888",
  telefone: null,
  email: "contato@studiobella.example",
  cidade: "Campo Mourão",
  categoria: "Estética",
  endereco: "Rua A, 100",
  site: null,
  instagram: "@studiobella",
  nota: 4.8,
  avaliacoes: 120,
  linkMaps: "https://maps.google.com/x",
  placeId: "place-teste",
  foto: null,
  etapa: "PREVIA_PRONTA",
  subestado: "previa_pronta",
  score: 90,
  scoreVersao: "score_v1",
  scoreDetalhe: "{}",
  observacoes: null,
  conversaPausada: false,
  etapaEm: agora,
  criadoEm: agora,
  atualizadoEm: agora,
};
const previa = {
  id: "previa-teste",
  slug: "studio-bella",
  negocioId: negocioBase.id,
  modeloId: "modelo-teste",
  status: "APROVADA",
  linkPublico: "https://previa.example/studio-bella",
  expiraEm: new Date(Date.now() + 30 * 86_400_000),
  publicadaEm: agora,
};

try {
  // Canal e-mail: D0/F1/F2 usam dados do lead, link da prévia e fallback sem LLM.
  const d0 = await gerarCopyEmail({ negocio: negocioBase, previa, link: previa.linkPublico, toque: "D0", touches: [] });
  const f1 = await gerarCopyEmail({ negocio: negocioBase, previa, link: previa.linkPublico, toque: "F1", touches: [] });
  const f2 = await gerarCopyEmail({ negocio: negocioBase, previa, link: previa.linkPublico, toque: "F2", touches: [] });
  assert.ok(d0.assunto.includes("Studio Bella"), "D0 deve citar o negócio");
  assert.ok(d0.texto.includes("Studio Bella") && d0.texto.includes("Campo Mourão"), "D0 deve usar dados do lead");
  assert.ok(d0.texto.includes("Google Maps"), "D0 deve trazer aviso de origem");
  assert.ok(d0.texto.includes(previa.linkPublico), "D0 deve incluir o link da prévia");
  assert.ok(f2.texto.includes("SAIR"), "F2 deve conter o pedido de opt-out (SAIR)");
  assert.notEqual(d0.texto, f1.texto, "F1 deve ter texto diferente de D0");
  assert.notEqual(f1.texto, f2.texto, "F2 deve ter texto diferente de F1");
  assert.ok(f2.texto.length <= 4000, "corpo de e-mail acima do limite");

  // Canal WhatsApp: texto curto, com dados do lead e diferente do e-mail.
  const zap = await gerarCopyWhatsApp({ negocio: negocioBase, link: previa.linkPublico, touches: [] });
  assert.ok(zap.includes("Studio"), "WhatsApp deve citar o nome do lead");
  assert.ok(zap.length <= 350, `WhatsApp passou de 350 caracteres: ${zap.length}`);
  assert.ok(zap.includes(previa.linkPublico), "WhatsApp deve incluir a prévia");
  assert.notEqual(zap, d0.texto, "WhatsApp não pode repetir o texto do e-mail");

  // Canal Instagram: fallback curto com dados do lead.
  const insta = await gerarCopyInstagram({ negocio: negocioBase, link: previa.linkPublico });
  assert.ok(insta.includes("Studio") && insta.includes("perfil"), "Instagram deve usar dados do lead");
  assert.ok(insta.length <= 350, `Instagram passou de 350 caracteres: ${insta.length}`);

  // Lista negra: toda geração consultou POST /api/v1/lista-negra/checar.
  const consultas = chamadas.filter((c) => c.method === "POST" && c.path === "/api/v1/lista-negra/checar");
  assert.ok(consultas.length >= 5, `esperado >= 5 consultas à lista negra, obtido ${consultas.length}`);

  // Texto bloqueado pela lista negra interrompe a geração.
  const negocioBloqueado = { ...negocioBase, nome: "BLOQUEADO Studio" };
  await assert.rejects(
    () => gerarCopyEmail({ negocio: negocioBloqueado, previa, link: previa.linkPublico, toque: "D0", touches: [] }),
    (erro) => erro instanceof TextoBloqueado,
    "texto na lista negra deveria lançar TextoBloqueado",
  );

  console.log("OK");
} finally {
  await fecharBanco().catch(() => undefined);
  await new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections?.();
  });
}
