import { env } from "./env.js";

export type TarefaLlm = "midia" | "decisao" | "geracao" | "auditoria" | "copy" | "probe" | "expansao";
export type ProvedorLlm = "zen" | "openrouter";

export type ModeloLlm = {
  provedor: ProvedorLlm;
  id: string;
  /** USD por 1M de tokens. 0 quando o provedor não tem preço fixo (OpenRouter). */
  precoEntrada: number;
  precoSaida: number;
};

const zen = (id: string, entrada: number, saida: number): ModeloLlm => ({
  provedor: "zen",
  id,
  precoEntrada: entrada,
  precoSaida: saida,
});
const openrouter = (id: string): ModeloLlm => ({
  provedor: "openrouter",
  id,
  precoEntrada: 0,
  precoSaida: 0,
});

/**
 * Cadeia de fallback por tarefa (docs/models.md). O OpenRouter é sempre o
 * último recurso; IDs de modelo só existem aqui.
 */
export const CADEIAS: Record<TarefaLlm, ModeloLlm[]> = {
  midia: [
    zen("qwen3.8-omni-flash", 0.113, 0.382),
    zen("gpt-6-luna", 0.1, 0.5),
    openrouter(env.openrouterModel),
  ],
  decisao: [
    zen("jev-1.14", 0.042, 0),
    zen("gpt-6-luna", 0.1, 0.5),
    openrouter(env.openrouterModel),
  ],
  geracao: [
    zen("deepseek-v4.1-flash", 0.12, 0.48),
    zen("glm-5.3-flash", 0.15, 0.5),
    openrouter(env.openrouterModel),
  ],
  auditoria: [
    zen("gpt-6-luna", 0.1, 0.5),
    zen("gemini-3.5-flash-lite", 0.3, 2.5),
    openrouter(env.openrouterModel),
  ],
  copy: [
    zen("deepseek-v4.1-flash", 0.12, 0.48),
    zen("qwen3.8-flash", 0.15, 0.47),
    openrouter(env.openrouterModel),
  ],
  probe: [zen("jev-1.14", 0.042, 0)],
  expansao: [zen("jev-1.14", 0.042, 0)],
};

/** Todos os IDs permitidos. Startup falha se aparecer um ID fora daqui. */
export const MODELOS_PERMITIDOS = new Set(
  Object.values(CADEIAS).flatMap((cadeia) => cadeia.map((m) => `${m.provedor}:${m.id}`)),
);

export function modelosDaTarefa(tarefa: TarefaLlm): ModeloLlm[] {
  return CADEIAS[tarefa] ?? CADEIAS.copy;
}

export function custoUsd(modelo: ModeloLlm, tokensIn: number, tokensOut: number): { custo: number; semPreco: boolean } {
  if (!modelo.precoEntrada && !modelo.precoSaida) return { custo: 0, semPreco: true };
  const custo = (tokensIn / 1_000_000) * modelo.precoEntrada + (tokensOut / 1_000_000) * modelo.precoSaida;
  return { custo, semPreco: false };
}
