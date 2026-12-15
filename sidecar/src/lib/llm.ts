import { randomUUID } from "node:crypto";
import { z } from "zod";

import { query, queryOne } from "./db.js";
import { env, exigir } from "./env.js";
import { log } from "./logger.js";
import { custoUsd, modelosDaTarefa, type ModeloLlm, type ProvedorLlm, type TarefaLlm } from "./models.js";

export type MensagemLlm =
  | { role: "system" | "user" | "assistant"; content: string }
  | {
      role: "user";
      content: Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
    };

export type ResultadoLlm = {
  texto: string;
  provedor: ProvedorLlm;
  modelo: string;
  tokensIn: number;
  tokensOut: number;
  custo: number;
  latenciaMs: number;
  fallbackDe: string | null;
};

export class LlmCredencialError extends Error {}
export class LlmOrcamentoError extends Error {}
export class LlmIndisponivelError extends Error {}
export class LlmParseError extends Error {}

type EstadoProvedor = {
  falhas: number;
  abertoAte: number;
  credencialInvalida: boolean;
  ultimoErro: string | null;
};

const estado: Record<ProvedorLlm, EstadoProvedor> = {
  zen: { falhas: 0, abertoAte: 0, credencialInvalida: false, ultimoErro: null },
  openrouter: { falhas: 0, abertoAte: 0, credencialInvalida: false, ultimoErro: null },
};

function baseDoProvedor(provedor: ProvedorLlm): { url: string; chave: string } {
  if (provedor === "zen") {
    return { url: env.opencodeBaseUrl, chave: env.opencodeApiKey };
  }
  return { url: env.openrouterBaseUrl, chave: env.openrouterApiKey };
}

function provedorDisponivel(provedor: ProvedorLlm): boolean {
  const e = estado[provedor];
  if (e.credencialInvalida) return false;
  if (e.abertoAte > Date.now()) return false;
  return Boolean(baseDoProvedor(provedor).chave);
}

function registrarFalha(provedor: ProvedorLlm, status: number | null, mensagem: string): void {
  const e = estado[provedor];
  e.falhas += 1;
  e.ultimoErro = mensagem;
  if (status === 401 || status === 403) {
    e.credencialInvalida = true;
    e.abertoAte = Date.now() + 365 * 86_400_000;
    log.error("llm.credencial_invalida", { provedor, status });
    return;
  }
  if (status === 402) {
    e.abertoAte = Date.now() + 30 * 86_400_000;
    return;
  }
  if (e.falhas >= 5) e.abertoAte = Date.now() + 10 * 60_000;
}

function registrarSucesso(provedor: ProvedorLlm): void {
  stateSuccess(provedor);
}

function stateSuccess(provedor: ProvedorLlm): void {
  const e = estado[provedor];
  e.falhas = 0;
  e.abertoAte = 0;
  e.ultimoErro = null;
}

export async function totalDoLeadUsd(leadId: string): Promise<number> {
  const row = await queryOne<{ total: string | null }>(
    `select coalesce(sum(custo_usd), 0)::text as total from llm_calls where lead_id = $1`,
    [leadId],
  );
  return Number(row?.total ?? 0);
}

export async function totalDoMesUsd(): Promise<number> {
  const row = await queryOne<{ total: string | null }>(
    `select coalesce(sum(custo_usd), 0)::text as total from llm_calls where criado_em >= date_trunc('month', now())`,
  );
  return Number(row?.total ?? 0);
}

export async function custoDoLeadBrl(leadId: string): Promise<number> {
  return (await totalDoLeadUsd(leadId)) * env.usdBrlRate;
}

export async function custoDoMesBrl(): Promise<number> {
  return (await totalDoMesUsd()) * env.usdBrlRate;
}

export async function assertOrcamento(leadId: string | null): Promise<void> {
  if (env.llmMonthlyBudgetBrl > 0 && (await custoDoMesBrl()) >= env.llmMonthlyBudgetBrl) {
    throw new LlmOrcamentoError("Teto mensal de LLM atingido.");
  }
  if (leadId && env.llmLeadBudgetBrl > 0 && (await custoDoLeadBrl(leadId)) >= env.llmLeadBudgetBrl) {
    throw new LlmOrcamentoError(`Lead ${leadId} estourou o teto de R$ ${env.llmLeadBudgetBrl.toFixed(2)} de LLM.`);
  }
}

async function registrarChamada(dados: {
  leadId: string | null;
  tarefa: TarefaLlm;
  provedor: ProvedorLlm;
  modelo: string;
  tokensIn: number;
  tokensOut: number;
  custo: number;
  latenciaMs: number;
  status: "ok" | "erro" | "fallback" | "parse_falhou";
  fallbackDe?: string | null;
}): Promise<void> {
  try {
    await query(
      `insert into llm_calls (id, lead_id, tarefa, provedor, modelo, tokens_in, tokens_out,
        custo_usd, latencia_ms, status, fallback_de)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        randomUUID(), dados.leadId, dados.tarefa, dados.provedor, dados.modelo, dados.tokensIn, dados.tokensOut,
        dados.custo, dados.latenciaMs, dados.status, dados.fallbackDe ?? null,
      ],
    );
  } catch (erro) {
    log.warn("llm.registro_falhou", { erro: erro instanceof Error ? erro.message : String(erro), tarefa: dados.tarefa });
  }
}

type RespostaApi = {
  choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  error?: { message?: string; type?: string };
};

async function executarModelo(
  tarefa: TarefaLlm,
  modelo: ModeloLlm,
  mensagens: MensagemLlm[],
  opcoes: { leadId: string | null; maxTokens: number; temperature: number; fallbackDe: string | null },
): Promise<ResultadoLlm> {
  const { url, chave } = baseDoProvedor(modelo.provedor);
  if (!chave) throw new LlmIndisponivelError(`Sem chave para ${modelo.provedor}.`);
  if (!provedorDisponivel(modelo.provedor)) throw new LlmIndisponivelError(`Circuit breaker aberto para ${modelo.provedor}.`);

  const inicio = Date.now();
  let statusHttp = 0;
  try {
    const resposta = await fetch(`${url}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${chave}`,
        "content-type": "application/json",
        ...(modelo.provedor === "openrouter" ? { "HTTP-Referer": env.appUrl, "X-Title": "vektor" } : {}),
      },
      body: JSON.stringify({
        model: modelo.id,
        messages: mensagens,
        temperature: opcoes.temperature,
        max_tokens: opcoes.maxTokens,
        stream: false,
        ...(modelo.provedor === "openrouter" && /hy4/i.test(modelo.id) ? { reasoning: { enabled: false } } : {}),
      }),
      signal: AbortSignal.timeout(90_000),
    });
    statusHttp = resposta.status;
    const corpo = (await resposta.json().catch(() => ({}))) as RespostaApi;
    if (!resposta.ok) {
      const detalhe = corpo.error?.message ?? `HTTP ${resposta.status}`;
      registrarFalha(modelo.provedor, resposta.status, detalhe);
      await registrarChamada({
        leadId: opcoes.leadId, tarefa, provedor: modelo.provedor, modelo: modelo.id,
        tokensIn: 0, tokensOut: 0, custo: 0, latenciaMs: Date.now() - inicio,
        status: "erro", fallbackDe: opcoes.fallbackDe,
      });
      if (resposta.status === 401 || resposta.status === 403) {
        throw new LlmCredencialError(`Credencial inválida em ${modelo.provedor}: ${detalhe}`);
      }
      if (resposta.status === 402) throw new LlmOrcamentoError(`Saldo esgotado em ${modelo.provedor}.`);
      throw new LlmIndisponivelError(`${modelo.provedor}/${modelo.id}: ${detalhe}`);
    }

    const finishReason = corpo.choices?.[0]?.finish_reason;
    const texto = corpo.choices?.[0]?.message?.content ?? "";
    const tokensIn = corpo.usage?.prompt_tokens ?? 0;
    const tokensOut = corpo.usage?.completion_tokens ?? 0;
    const custo = modelo.provedor === "openrouter"
      ? Number(corpo.usage?.cost ?? 0)
      : custoUsd(modelo, tokensIn, tokensOut).custo;
    const latenciaMs = Date.now() - inicio;
    if (finishReason === "length" || !texto.trim()) {
      await registrarChamada({
        leadId: opcoes.leadId, tarefa, provedor: modelo.provedor, modelo: modelo.id,
        tokensIn, tokensOut, custo, latenciaMs, status: "erro", fallbackDe: opcoes.fallbackDe,
      });
      throw new LlmIndisponivelError(
        `${modelo.provedor}/${modelo.id}: ${finishReason === "length" ? "resposta truncada por limite de tokens" : "resposta vazia"}`,
      );
    }
    registrarSucesso(modelo.provedor);
    await registrarChamada({
      leadId: opcoes.leadId, tarefa, provedor: modelo.provedor, modelo: modelo.id,
      tokensIn, tokensOut, custo, latenciaMs,
      status: opcoes.fallbackDe ? "fallback" : "ok", fallbackDe: opcoes.fallbackDe,
    });
    return {
      texto, provedor: modelo.provedor, modelo: modelo.id,
      tokensIn, tokensOut, custo, latenciaMs, fallbackDe: opcoes.fallbackDe,
    };
  } catch (erro) {
    if (erro instanceof LlmCredencialError || erro instanceof LlmOrcamentoError) throw erro;
    if (statusHttp === 0) {
      registrarFalha(modelo.provedor, null, erro instanceof Error ? erro.message : String(erro));
      await registrarChamada({
        leadId: opcoes.leadId, tarefa, provedor: modelo.provedor, modelo: modelo.id,
        tokensIn: 0, tokensOut: 0, custo: 0, latenciaMs: Date.now() - inicio,
        status: "erro", fallbackDe: opcoes.fallbackDe,
      });
    }
    throw erro instanceof LlmIndisponivelError ? erro : new LlmIndisponivelError(erro instanceof Error ? erro.message : String(erro));
  }
}

export async function chamarTexto(
  tarefa: TarefaLlm,
  mensagens: MensagemLlm[],
  opcoes: { leadId?: string | null | undefined; maxTokens?: number; temperature?: number } = {},
): Promise<ResultadoLlm> {
  const leadId = opcoes.leadId ?? null;
  await assertOrcamento(leadId);
  if (env.dryRun) {
    throw new LlmIndisponivelError("SIDECAR_DRY_RUN=1: chamada de LLM bloqueada.");
  }

  let fallbackDe: string | null = null;
  let ultimoErro: unknown;
  for (const modelo of modelosDaTarefa(tarefa)) {
    if (!provedorDisponivel(modelo.provedor)) {
      fallbackDe ??= `${modelo.provedor}:${modelo.id}`;
      continue;
    }
    for (let tentativa = 1; tentativa <= 2; tentativa += 1) {
      try {
        return await executarModelo(tarefa, modelo, mensagens, {
          leadId,
          maxTokens: opcoes.maxTokens ?? 2_000,
          temperature: opcoes.temperature ?? 0.2,
          fallbackDe,
        });
      } catch (erro) {
        if (erro instanceof LlmCredencialError || erro instanceof LlmOrcamentoError) throw erro;
        ultimoErro = erro;
        if (tentativa < 2) {
          await new Promise((resolve) => setTimeout(resolve, 1_500));
          continue;
        }
        fallbackDe ??= `${modelo.provedor}:${modelo.id}`;
      }
    }
  }
  throw new LlmIndisponivelError(
    `Todos os modelos de ${tarefa} falharam: ${ultimoErro instanceof Error ? ultimoErro.message : String(ultimoErro ?? "sem provedor")}`,
  );
}

function extrairJson(texto: string): string {
  const semFence = texto.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  const inicio = semFence.indexOf("{");
  const fim = semFence.lastIndexOf("}");
  return inicio >= 0 && fim > inicio ? semFence.slice(inicio, fim + 1) : semFence;
}

export async function chamarJson<T>(
  tarefa: TarefaLlm,
  schema: z.ZodType<T>,
  prompt: string,
  opcoes: { leadId?: string | null | undefined; sistema?: string; imagemUrl?: string; imagens?: string[]; maxTokens?: number } = {},
): Promise<T> {
  const sistema = opcoes.sistema ?? "Você é um assistente operacional. Responda SOMENTE com JSON válido, sem markdown.";
  const imagens = opcoes.imagens ?? (opcoes.imagemUrl ? [opcoes.imagemUrl] : []);
  const mensagemUsuario: MensagemLlm = imagens.length
    ? {
        role: "user",
        content: [
          { type: "text", text: prompt },
          ...imagens.map((url) => ({ type: "image_url" as const, image_url: { url } })),
        ],
      }
    : { role: "user", content: prompt };
  const mensagens: MensagemLlm[] = [
    { role: "system", content: sistema },
    mensagemUsuario,
  ];

  const resultado = await chamarTexto(tarefa, mensagens, { leadId: opcoes.leadId, maxTokens: opcoes.maxTokens ?? 1_200 });
  try {
    return schema.parse(JSON.parse(extrairJson(resultado.texto)));
  } catch (erro) {
    await registrarChamada({
      leadId: opcoes.leadId ?? null, tarefa, provedor: resultado.provedor, modelo: resultado.modelo,
      tokensIn: resultado.tokensIn, tokensOut: resultado.tokensOut, custo: resultado.custo,
      latenciaMs: resultado.latenciaMs, status: "parse_falhou", fallbackDe: resultado.fallbackDe,
    });
    throw new LlmParseError(`Resposta de ${resultado.modelo} não é JSON válido: ${erro instanceof Error ? erro.message : String(erro)}`);
  }
}

export async function classificarImagem(
  imagemUrl: string,
  contexto: string,
  leadId: string | null,
): Promise<{ categoria: "logo" | "simbolo" | "pessoas" | "local" | "produto_ou_servico"; confianca: number; motivo: string }> {
  const schema = z.object({
    categoria: z.enum(["logo", "simbolo", "pessoas", "local", "produto_ou_servico"]),
    confianca: z.number().min(0).max(1),
    motivo: z.string().max(300).default(""),
  });
  return chamarJson(
    "midia",
    schema,
    `Classifique esta imagem de um negócio local em exatamente uma categoria:
- logo: logotipo/marca com texto;
- simbolo: símbolo/ícone sem texto;
- pessoas: rosto ou corpo de pessoa;
- local: fachada, interior ou ambiente;
- produto_ou_servico: produto, prato, procedimento ou serviço.
Contexto do negócio: ${contexto}
Responda {"categoria":"...","confianca":0.0,"motivo":"..."}.`,
    { leadId, imagemUrl, maxTokens: 300 },
  );
}

export async function gerarTexto(tarefa: TarefaLlm, prompt: string, opcoes: { leadId?: string | null; sistema?: string; maxTokens?: number } = {}): Promise<string> {
  const resultado = await chamarTexto(
    tarefa,
    [
      { role: "system", content: opcoes.sistema ?? "Você escreve em português do Brasil, de forma objetiva e humana." },
      { role: "user", content: prompt },
    ],
    { leadId: opcoes.leadId, maxTokens: opcoes.maxTokens ?? 2_500 },
  );
  return resultado.texto.trim();
}

export async function sondaLlm(): Promise<{ ok: boolean; detalhe: string }> {
  try {
    const r = await chamarTexto("probe", [{ role: "user", content: "Responda apenas: ok" }], { maxTokens: 5, temperature: 0 });
    return { ok: r.texto.toLowerCase().includes("ok"), detalhe: `${r.provedor}/${r.modelo} em ${r.latenciaMs}ms` };
  } catch (erro) {
    return { ok: false, detalhe: erro instanceof Error ? erro.message : String(erro) };
  }
}

export function estadoLlm(): Array<{ provedor: ProvedorLlm; disponivel: boolean; falhas: number; abertoAte: string | null; erro: string | null }> {
  return (Object.keys(estado) as ProvedorLlm[]).map((provedor) => ({
    provedor,
    disponivel: provedorDisponivel(provedor),
    falhas: estado[provedor].falhas,
    abertoAte: estado[provedor].abertoAte ? new Date(estado[provedor].abertoAte).toISOString() : null,
    erro: estado[provedor].ultimoErro,
  }));
}

export function exigirChaveLlm(): void {
  exigir(env.opencodeApiKey || env.openrouterApiKey, "OPENCODE_API_KEY ou OPENROUTER_API_KEY");
}
