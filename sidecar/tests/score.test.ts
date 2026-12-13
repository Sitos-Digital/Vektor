import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { calcularScore } from "../src/lib/score.js";

describe("score_v1 — casos de docs/score.md", () => {
  it("sem site, WhatsApp + e-mail verificado, nota 4,8, 120 avaliações, completo = 100", () => {
    const r = calcularScore({
      statusSite: "nenhum",
      whatsapp: "5544999998888",
      emailVerificado: true,
      nota: 4.8,
      avaliacoes: 120,
      endereco: "Rua A",
      categoria: "Estética",
      linkMaps: "https://maps.google.com/x",
      foto: "https://foto",
      instagram: "@x",
    });
    assert.equal(r.score, 100);
    assert.equal(r.faixa, "qualificado");
  });

  it("sem site, WhatsApp, sem e-mail, nota 4,2, 40 avaliações, endereço+categoria+foto = 75", () => {
    const r = calcularScore({
      statusSite: "nenhum",
      whatsapp: "5544999998888",
      nota: 4.2,
      avaliacoes: 40,
      endereco: "Rua A",
      categoria: "Estética",
      foto: "https://foto",
    });
    assert.equal(r.score, 75);
  });

  it("só Instagram, WhatsApp + e-mail verificado, nota 4,9, 60 avaliações, completo = 90 (teto)", () => {
    const r = calcularScore({
      statusSite: "social",
      whatsapp: "5544999998888",
      emailVerificado: true,
      nota: 4.9,
      avaliacoes: 60,
      endereco: "Rua A",
      categoria: "Estética",
      linkMaps: "https://maps.google.com/x",
      foto: "https://foto",
      instagram: "@x",
    });
    assert.equal(r.score, 90);
    assert.equal(r.tetoSite, 90);
  });

  it("domínio só com MX, WhatsApp, sem e-mail, nota 4,0, 20 avaliações = 81", () => {
    const r = calcularScore({
      statusSite: "nenhum",
      dominioProprio: true,
      temMx: true,
      whatsapp: "5544999998888",
      nota: 4,
      avaliacoes: 20,
    });
    assert.equal(r.score, 81);
  });

  it("domínio parqueado, fixo + e-mail verificado, nota 3,8, 12 avaliações, endereço+categoria = 64", () => {
    const r = calcularScore({
      statusSite: "parqueado",
      telefone: "4433334444",
      emailVerificado: true,
      nota: 3.8,
      avaliacoes: 12,
      endereco: "Rua A",
      categoria: "Estética",
    });
    assert.equal(r.score, 64);
  });

  it("domínio fora do ar, WhatsApp + e-mail verificado, nota 4,5, 80 avaliações = 55 (teto)", () => {
    const r = calcularScore({
      statusSite: "fora_do_ar",
      whatsapp: "5544999998888",
      emailVerificado: true,
      nota: 4.5,
      avaliacoes: 80,
    });
    assert.equal(r.score, 55);
    assert.equal(r.faixa, "reavaliar");
  });

  it("sem site, só fixo, sem nota/avaliações = 58 (reavaliar)", () => {
    const r = calcularScore({ statusSite: "nenhum", telefone: "4433334444" });
    assert.equal(r.score, 58);
    assert.equal(r.faixa, "reavaliar");
  });

  it("sem site, sem contato, empresa completa = 65, mas sem canal → reavaliar", () => {
    const r = calcularScore({
      statusSite: "nenhum",
      nota: 4.8,
      avaliacoes: 120,
      endereco: "Rua A",
      categoria: "Estética",
      linkMaps: "https://maps.google.com/x",
      foto: "https://foto",
      instagram: "@x",
    });
    assert.equal(r.score, 65);
    assert.equal(r.faixa, "reavaliar");
    assert.equal(r.motivo, "sem_contato");
  });

  it("site próprio ativo = hard-stop", () => {
    const r = calcularScore({ statusSite: "proprio_ativo", nota: 5, avaliacoes: 300 });
    assert.equal(r.hardStop, true);
    assert.equal(r.score, 0);
    assert.equal(r.faixa, "descartado");
    assert.equal(r.motivo, "site_ativo");
  });
});
