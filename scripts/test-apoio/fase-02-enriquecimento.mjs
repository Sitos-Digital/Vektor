import assert from "node:assert/strict";

import { calcularScore, SCORE_VERSAO } from "./dist/lib/score.js";
import { env } from "./dist/lib/env.js";
import { sondarEmail } from "./dist/lib/clients/smtp-probe.js";

// docs/score.md — todos os casos da tabela.
let r = calcularScore({
  statusSite: "nenhum",
  whatsapp: "5544999998888",
  emailVerificado: true,
  nota: 4.8, avaliacoes: 120, endereco: "Rua A", categoria: "Estética",
  linkMaps: "https://maps.google.com/x", foto: "https://foto", instagram: "@x",
});
assert.ok(r.score === 100 && r.faixa === "qualificado" && r.versao === SCORE_VERSAO, "caso 100");

r = calcularScore({
  statusSite: "nenhum", whatsapp: "5544999998888", nota: 4.2, avaliacoes: 40,
  endereco: "Rua A", categoria: "Estética", foto: "https://foto",
});
assert.equal(r.score, 75, "caso 75");

r = calcularScore({
  statusSite: "social", whatsapp: "5544999998888", emailVerificado: true,
  nota: 4.9, avaliacoes: 60, endereco: "Rua A", categoria: "Estética",
  linkMaps: "https://maps.google.com/x", foto: "https://foto", instagram: "@x",
});
assert.ok(r.score === 90 && r.tetoSite === 90, "caso 90 social");

r = calcularScore({
  statusSite: "nenhum", dominioProprio: true, temMx: true, whatsapp: "5544999998888",
  nota: 4, avaliacoes: 20,
});
assert.equal(r.score, 81, "caso bônus MX 81");
assert.equal(r.detalhe.bonusMx, 10, "bônus MX deve ser +10");

r = calcularScore({
  statusSite: "parqueado", telefone: "4433334444", emailVerificado: true,
  nota: 3.8, avaliacoes: 12, endereco: "Rua A", categoria: "Estética",
});
assert.equal(r.score, 64, "caso parqueado 64");

r = calcularScore({
  statusSite: "fora_do_ar", whatsapp: "5544999998888", emailVerificado: true,
  nota: 4.5, avaliacoes: 80,
});
assert.ok(r.score === 55 && r.faixa === "reavaliar", "caso fora do ar 55");

r = calcularScore({ statusSite: "nenhum", telefone: "4433334444" });
assert.ok(r.score === 58 && r.faixa === "reavaliar", "caso só fixo 58");

r = calcularScore({
  statusSite: "nenhum", nota: 4.8, avaliacoes: 120, endereco: "Rua A",
  categoria: "Estética", linkMaps: "https://maps.google.com/x", foto: "https://foto", instagram: "@x",
});
assert.ok(r.score === 65 && r.faixa === "reavaliar" && r.motivo === "sem_contato", "caso sem canal");

r = calcularScore({ statusSite: "proprio_ativo", nota: 5, avaliacoes: 300 });
assert.ok(r.hardStop === true && r.score === 0 && r.faixa === "descartado" && r.motivo === "site_ativo", "hard-stop site ativo");

r = calcularScore({ statusSite: "parqueado" });
assert.ok(r.score === 30 && r.faixa === "descartado", "caso score baixo descartado");

// Sonda SMTP: entrada inválida nem tenta rede.
assert.equal(await sondarEmail("endereco-invalido"), "invalido", "sondarEmail sem @ deve ser invalido");

// Configuração mínima do enriquecimento no ambiente do sidecar.
assert.equal(env.dryRun, false, "sidecar em dry-run não enriquece");
assert.ok(env.openserpUrl.length > 0, "OPENSERP_URL ausente");
assert.ok(env.apolloApiKey.length > 0, "APOLLO_API_KEY ausente");
assert.ok(env.apolloLimiteMes > 0 && env.apolloLimiteMes <= 75, `APOLLO_LIMITE_MES inválido: ${env.apolloLimiteMes}`);
assert.equal(env.smtpProbe, true, "SMTP_PROBE_ENABLED deve estar ligado");

console.log("OK");
