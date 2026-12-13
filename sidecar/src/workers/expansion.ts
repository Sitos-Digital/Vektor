import { atualizarCelula, celulas, contarFila, contadorAdicionar, contadorDefinir, criarCelula } from "../lib/db.js";
import { env } from "../lib/env.js";
import { faro } from "../lib/faro-client.js";
import { log } from "../lib/logger.js";
import { escolherCelula } from "../lib/thompson.js";

type SementeCelula = { nicho: string; regiao: string; cidade?: string; lat: number; lng: number; raioKm: number };

function sementes(): SementeCelula[] {
  if (env.expansionCells) {
    try {
      const lista = JSON.parse(env.expansionCells) as SementeCelula[];
      if (Array.isArray(lista) && lista.length) return lista;
    } catch {
      log.warn("expansion.cells_json_invalido");
    }
  }
  return [{
    nicho: env.expansionNicho,
    regiao: env.expansionRegiao,
    lat: env.expansionLat,
    lng: env.expansionLng,
    raioKm: env.expansionRaioKm,
  }];
}

async function garantirCelulas(): Promise<void> {
  const atuais = await celulas();
  if (atuais.length) return;
  for (const s of sementes()) await criarCelula(s.nicho, s.regiao);
}

/**
 * Expansão: mantém 5–7 dias de fila. Com fila baixa, sorteia uma célula por
 * Thompson sampling e pede coleta ao Rastro do Faro. Coleta vazia não é erro:
 * conta a tentativa e coloca a célula em quarentena após 2 vazios seguidos.
 */
export async function runExpansion(): Promise<Record<string, unknown>> {
  if (env.dryRun) return { worker: "expansion", modo: "dry-run" };

  const fila = await contarFila();
  const alvo = env.expansionTarget > 0 ? env.expansionTarget : 85;
  if (fila >= alvo) return { worker: "expansion", pulou: "fila_cheia", fila, alvo };

  await garantirCelulas();
  const cell = escolherCelula(await celulas());
  if (!cell) return { worker: "expansion", pulou: "sem_celula" };

  const semente = sementes().find((s) => s.nicho === cell.nicho && s.regiao === cell.regiao);
  const perto = semente
    ? { lat: semente.lat, lng: semente.lng, raioKm: semente.raioKm }
    : { lat: env.expansionLat, lng: env.expansionLng, raioKm: env.expansionRaioKm };

  log.info("expansion.coletando", { celula: cell.id, nicho: cell.nicho, regiao: cell.regiao, fila, alvo });
  const resposta = await faro.rastro({
    tipo: cell.nicho,
    cidade: semente?.cidade ?? env.expansionCidade,
    perto,
    limite: Math.min(20, env.expansionLimite),
    semSite: true,
    adicionar: true,
  });

  const encontrados = resposta.lugares?.length ?? 0;
  const novos = resposta.lugares?.filter((l) => l.novo === true).length ?? 0;
  const adicionados = Array.isArray(resposta.adicionados) ? resposta.adicionados.length : novos || encontrados;
  await atualizarCelula(cell.id, { ultimaColeta: new Date() });

  if (encontrados === 0 && adicionados === 0) {
    const tentativas = await contadorAdicionar(`expansion:vazio:${cell.id}`, 1);
    if (tentativas >= 2) {
      await atualizarCelula(cell.id, { quarentenaAte: new Date(Date.now() + 90 * 86_400_000) });
      log.warn("expansion.quarentena", { celula: cell.id, tentativas });
    }
    return { worker: "expansion", celula: cell.id, encontrados: 0, adicionados: 0, tentativas };
  }

  await contadorDefinir(`expansion:vazio:${cell.id}`, 0);
  log.info("expansion.coletado", { celula: cell.id, encontrados, adicionados });
  return { worker: "expansion", celula: cell.id, encontrados, adicionados, parcial: resposta.parcial ?? false };
}
