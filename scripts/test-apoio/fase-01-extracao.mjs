import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { amostrarBeta, escolherCelula } from "./dist/lib/thompson.js";
import { criarCelula, celulas, fecharBanco, query } from "./dist/lib/db.js";
import { hashSupressao, normalizarSupressao } from "./dist/lib/supressao.js";
import { env } from "./dist/lib/env.js";

const sufixo = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
let celulaId = null;

try {
  // Configuração da extração no sidecar.
  assert.equal(env.dryRun, false, "sidecar em dry-run não expande/coleta");
  assert.ok(env.expansionLimite > 0 && env.expansionLimite <= 20, `EXPANSION_LIMITE inválido: ${env.expansionLimite} (máx 20)`);
  assert.ok(env.expansionTarget > 0, "EXPANSION_TARGET deve ser positivo");
  assert.ok(env.expansionLat >= -90 && env.expansionLat <= 90 && env.expansionLng >= -180 && env.expansionLng <= 180, "coordenadas da célula inválidas");
  assert.ok(env.expansionRaioKm > 0, "EXPANSION_RAIO_KM inválido");
  if (env.expansionCells) {
    const lista = JSON.parse(env.expansionCells);
    assert.ok(Array.isArray(lista) && lista.length > 0, "EXPANSION_CELLS deve ser um array JSON não vazio");
  }

  // Thompson: Beta(alpha,beta) sempre em [0,1]; escolha determinística com uma célula.
  for (const [a, b] of [[1, 1], [1, 30], [15, 2], [0.5, 0.5]]) {
    const v = amostrarBeta(a, b);
    assert.ok(Number.isFinite(v) && v >= 0 && v <= 1, `beta(${a},${b}) fora de [0,1]: ${v}`);
  }
  assert.equal(escolherCelula([]), null, "escolherCelula([]) deve ser null");
  const unica = {
    id: "c1", nicho: "estetica", regiao: "campo-mourao-pr",
    alpha: 1, beta: 1, quarentenaAte: null, ultimaColeta: null,
  };
  assert.equal(escolherCelula([unica])?.id, "c1", "escolherCelula com célula única");

  // Supressão: normalização e hash estáveis (mesmas regras do Faro).
  assert.equal(normalizarSupressao("  Contato@Exemplo.COM ", "email"), "contato@exemplo.com");
  assert.equal(normalizarSupressao("(44) 99999-8888", "telefone"), "5544999998888");
  assert.equal(normalizarSupressao("https://www.Exemplo.com.br/path", "dominio"), "exemplo.com.br");
  const h1 = hashSupressao("Contato@Exemplo.com", "email");
  const h2 = hashSupressao(" contato@exemplo.com ", "email");
  assert.ok(/^[a-f0-9]{64}$/.test(h1) && h1 === h2, "hash de supressão determinístico");
  assert.equal(hashSupressao("", "email"), null);

  // Célula: upsert idempotente por (nicho, regiao).
  const nicho = `teste-fase1-${sufixo}`;
  const regiao = "campo-mourao-pr";
  const primeira = await criarCelula(nicho, regiao);
  const segunda = await criarCelula(nicho, regiao);
  celulaId = primeira.id;
  assert.equal(segunda.id, primeira.id, "criarCelula deveria ser idempotente por nicho×região");

  // Quarentena: célula com quarentena futura não entra em celulas() (fonte do sorteio).
  const quarentenaAte = new Date(Date.now() + 90 * 86_400_000);
  await query("update thompson_cells set quarentena_ate = $2 where id = $1", [celulaId, quarentenaAte]);
  const ativasComQuarentena = await celulas();
  assert.ok(!ativasComQuarentena.some((c) => c.id === celulaId), "célula em quarentena não pode ser sorteada");

  await query("update thompson_cells set quarentena_ate = null where id = $1", [celulaId]);
  const ativasDepois = await celulas();
  assert.ok(ativasDepois.some((c) => c.id === celulaId), "célula deveria voltar após fim da quarentena");

  console.log("OK");
} finally {
  if (celulaId) {
    await query("delete from thompson_cells where id = $1", [celulaId]).catch(() => undefined);
  }
  await fecharBanco().catch(() => undefined);
}
