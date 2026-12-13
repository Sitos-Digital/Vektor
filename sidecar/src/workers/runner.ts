import { env } from "../lib/env.js";
import { log } from "../lib/logger.js";
import { sondaLlm } from "../lib/llm.js";
import { sincronizarSkills } from "../lib/skills.js";
import { runCadence } from "./cadence.js";
import { runEnrichment } from "./enrichment.js";
import { runExpansion } from "./expansion.js";
import { runMaintenance } from "./maintenance.js";
import { runMediaSvg } from "./media-svg.js";
import { runSiteBuilder } from "./site-builder.js";

type Trabalhador = {
  nome: string;
  intervaloMs: number;
  executar: () => Promise<unknown>;
  rodando: boolean;
  ultimaExecucao: Date | null;
  ultimoResultado: string | null;
  timer?: NodeJS.Timeout | undefined;
  inicial?: NodeJS.Timeout | undefined;
};

const trabalhadores: Trabalhador[] = [
  { nome: "expansion", intervaloMs: env.expansionIntervaloMs, executar: runExpansion, rodando: false, ultimaExecucao: null, ultimoResultado: null },
  { nome: "enrichment", intervaloMs: env.workerEnrichmentIntervaloMs, executar: runEnrichment, rodando: false, ultimaExecucao: null, ultimoResultado: null },
  { nome: "media", intervaloMs: env.workerMediaIntervaloMs, executar: runMediaSvg, rodando: false, ultimaExecucao: null, ultimoResultado: null },
  { nome: "site-builder", intervaloMs: env.siteBuilderIntervaloMs, executar: runSiteBuilder, rodando: false, ultimaExecucao: null, ultimoResultado: null },
  { nome: "cadence", intervaloMs: env.cadenceIntervaloMs, executar: runCadence, rodando: false, ultimaExecucao: null, ultimoResultado: null },
  { nome: "maintenance", intervaloMs: env.maintenanceIntervaloMs, executar: runMaintenance, rodando: false, ultimaExecucao: null, ultimoResultado: null },
  {
    nome: "llm-probe",
    intervaloMs: env.llmProbeIntervaloMs,
    executar: async () => {
      if (env.dryRun) return { pulou: "dry-run" };
      return sondaLlm();
    },
    rodando: false,
    ultimaExecucao: null,
    ultimoResultado: null,
  },
];

async function executar(t: Trabalhador): Promise<void> {
  if (t.rodando) {
    log.warn("worker.pulou_sobreposicao", { worker: t.nome });
    return;
  }
  t.rodando = true;
  const inicio = Date.now();
  try {
    const resultado = await t.executar();
    t.ultimoResultado = JSON.stringify(resultado).slice(0, 1_000);
    log.info("worker.fim", { worker: t.nome, ms: Date.now() - inicio, resultado });
  } catch (erro) {
    t.ultimoResultado = erro instanceof Error ? erro.message : String(erro);
    log.error("worker.erro", { worker: t.nome, ms: Date.now() - inicio, erro: t.ultimoResultado });
  } finally {
    t.rodando = false;
    t.ultimaExecucao = new Date();
  }
}

export async function iniciarWorkers(): Promise<void> {
  if (!env.workersEnabled) {
    log.warn("workers.desligados", { WORKERS_ENABLED: process.env.WORKERS_ENABLED ?? "0" });
    return;
  }
  if (!env.faroApiKey) log.warn("workers.sem_faro_api_key", { aviso: "FARO_API_KEY vazia; chamadas ao Faro vão falhar." });

  if (env.dryRun) {
    log.info("skills.sync_pulado", { motivo: "SIDECAR_DRY_RUN=1" });
  } else {
    await sincronizarSkills().catch((erro) => log.warn("skills.sync_falhou", { erro: erro instanceof Error ? erro.message : String(erro) }));
  }

  trabalhadores.forEach((t, i) => {
    const atraso = env.workerRunOnStart ? 10_000 + i * 5_000 : t.intervaloMs;
    t.inicial = setTimeout(() => {
      void executar(t);
      t.timer = setInterval(() => void executar(t), t.intervaloMs);
      t.timer.unref?.();
    }, atraso);
    t.inicial.unref?.();
  });
  log.info("workers.iniciados", { total: trabalhadores.length, dryRun: env.dryRun, runOnStart: env.workerRunOnStart });
}

export function pararWorkers(): void {
  for (const t of trabalhadores) {
    if (t.timer) clearInterval(t.timer);
    if (t.inicial) clearTimeout(t.inicial);
    t.timer = undefined;
    t.inicial = undefined;
  }
  log.info("workers.parados");
}

export function statusWorkers(): Array<Record<string, unknown>> {
  return trabalhadores.map((t) => ({
    nome: t.nome,
    rodando: t.rodando,
    ultimaExecucao: t.ultimaExecucao?.toISOString() ?? null,
    ultimoResultado: t.ultimoResultado,
    intervaloMs: t.intervaloMs,
  }));
}
