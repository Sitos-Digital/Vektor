import { claimPorSubestado, mediaDoNegocio, type NegocioRow } from "../lib/db.js";
import { env } from "../lib/env.js";
import { faro } from "../lib/faro-client.js";
import { auditarPrevia } from "../lib/audit.js";
import { custoDoLeadBrl, gerarTexto, LlmIndisponivelError, LlmOrcamentoError } from "../lib/llm.js";
import { log } from "../lib/logger.js";
import { lerContrato, lerSkill } from "../lib/skills.js";

function nichoDe(negocio: NegocioRow): string {
  const categoria = (negocio.categoria ?? "").toLowerCase();
  if (/odonto|dent/.test(categoria)) return "odontologia";
  if (/advog|jurid/.test(categoria)) return "advocacia";
  return env.expansionNicho;
}

function extrairHtml(texto: string): string {
  const fence = texto.match(/```(?:html)?\s*([\s\S]*?)```/i);
  return (fence?.[1] ?? texto).trim();
}

function iniciais(nome: string): string {
  return nome
    .split(/\s+/)
    .filter((p) => p.length > 2)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || nome.slice(0, 2).toUpperCase();
}

function linkAbsoluto(link: string): string {
  if (/^https?:\/\//i.test(link)) return link;
  return `${env.appUrl.replace(/\/+$/, "")}/${link.replace(/^\/+/, "")}`;
}

async function gerarHtml(negocio: NegocioRow, nicho: string): Promise<{ html: string; valores: Record<string, string> }> {
  const [skill, contrato, media] = await Promise.all([
    lerSkill("vektor-gerador-site"),
    lerContrato(nicho),
    mediaDoNegocio(negocio.id),
  ]);

  const publicaveis = media.filter((m) => m.aprovado && ["logo", "simbolo", "local", "produto_ou_servico"].includes(m.categoria));
  const svgBruto = publicaveis.find((m) => m.svgOtimizado != null)?.svgOtimizado ?? "";
  // `valores` do Faro aceita no máximo 2.000 caracteres por campo: SVG grande
  // vira monograma em vez de estourar o POST /previas.
  const svg = svgBruto.length <= 1_800 ? svgBruto : "";
  // Só fotos classificadas como local/produto e com URL pública; nunca
  // `pessoas`, nem a capa bruta do Maps sem classificação (D34).
  const fotos = publicaveis
    .filter((m) => m.urlOriginal && /^https?:\/\//i.test(m.urlOriginal) && ["local", "produto_ou_servico"].includes(m.categoria))
    .map((m) => m.urlOriginal!)
    .filter((url, indice, lista) => url && url.length <= 2_000 && lista.indexOf(url) === indice)
    .slice(0, 4);

  const prompt = `Gere um HTML completo e autocontido (CSS dentro do arquivo) para a prévia do site de um negócio local.
Regras: responsivo a partir de 375px, sem requests externos fora das imagens permitidas, sem depoimentos/prêmios/registros inventados, sem fotos de pessoas, contraste AA, foco em WhatsApp.
Use as marcações {{nome}}, {{cidade}}, {{categoria}}, {{whatsapp}}, {{instagram}}, {{endereco}}, {{iniciais}}, {{logo_svg}}, {{foto_1}}, {{foto_2}}, {{foto_3}}, {{foto_4}} e seções condicionais simples (se vazio, a seção some com CSS/JS inline).
Nicho: ${nicho}.
Negócio: ${JSON.stringify({ nome: negocio.nome, cidade: negocio.cidade, categoria: negocio.categoria, whatsapp: negocio.whatsapp, instagram: negocio.instagram, endereco: negocio.endereco, nota: negocio.nota })}
Contrato do nicho: ${JSON.stringify(contrato ?? {})}
${skill ? `Skill:\n${skill.conteudo.slice(0, 12_000)}` : ""}
Mídia aprovada: ${JSON.stringify(publicaveis.map((m) => ({ categoria: m.categoria, temSvg: Boolean(m.svgOtimizado), temFoto: Boolean(m.urlOriginal) })))}
Responda apenas o HTML.`;

  const html = extrairHtml(await gerarTexto("geracao", prompt, {
    leadId: negocio.id,
    sistema: "Você é um designer/front-end sênior. Gere apenas HTML/CSS/JS inline, sem explicar.",
    maxTokens: 6_000,
  }));
  if (!html || html.length < 200) throw new Error("HTML gerado vazio ou curto demais.");
  if (html.length > 2_000_000) throw new Error("HTML passou do limite de 2 MB do Faro.");

  const valores: Record<string, string> = {
    nome: negocio.nome,
    cidade: negocio.cidade ?? "",
    categoria: negocio.categoria ?? "",
    whatsapp: negocio.whatsapp ?? "",
    instagram: negocio.instagram ?? "",
    endereco: negocio.endereco ?? "",
    iniciais: iniciais(negocio.nome),
    logo_svg: svg,
    foto_1: fotos[0] ?? "",
    foto_2: fotos[1] ?? "",
    foto_3: fotos[2] ?? "",
    foto_4: fotos[3] ?? "",
  };
  return { html, valores };
}

async function modeloDoNicho(nicho: string, html: string, tentativa: number): Promise<string> {
  const nome = tentativa <= 1 ? `vektor-${nicho}` : `vektor-${nicho}-t${tentativa}`;
  const modelos = await faro.listarModelos();
  if (tentativa <= 1) {
    const existente = modelos.modelos.find((m) => m.nome === nome && m.ativo);
    if (existente) return existente.id;
  }
  const criado = await faro.criarModelo({ nome, html, trocas: [] });
  return criado.modelo.id;
}

async function construir(negocio: NegocioRow): Promise<Record<string, unknown>> {
  const nicho = nichoDe(negocio);
  let ultimoErro: unknown = null;

  for (let tentativa = 1; tentativa <= Math.max(1, env.siteAuditTentativas); tentativa += 1) {
    try {
      const { html, valores } = await gerarHtml(negocio, nicho);
      const modeloId = await modeloDoNicho(nicho, html, tentativa);
      const previa = await faro.criarPrevia({ negocioId: negocio.id, modeloId, valores });
      const link = linkAbsoluto(previa.link);
      const auditoria = await auditarPrevia(link, negocio.id);
      if (!auditoria.aprovado) {
        ultimoErro = new Error(`Auditoria reprovou: ${auditoria.defeitos.join("; ") || "sem detalhe"}`);
        log.warn("site-builder.auditoria_reprovou", { leadId: negocio.id, tentativa, defeitos: auditoria.defeitos });
        continue;
      }

      await faro.patchPrevia(previa.previa.id, { publicar: true });
      await faro.moverEtapa(negocio.id, "PREVIA_PRONTA");
      await faro.patchNegocio(negocio.id, { subestado: "previa_pronta" });
      const custo = await custoDoLeadBrl(negocio.id).catch(() => 0);
      log.info("site-builder.publicada", { leadId: negocio.id, previaId: previa.previa.id, link, tentativa, custoBrl: custo });
      return { leadId: negocio.id, previaId: previa.previa.id, link, tentativa, custoBrl: custo };
    } catch (erro) {
      ultimoErro = erro;
      if (erro instanceof LlmOrcamentoError) {
        await faro.patchNegocio(negocio.id, { subestado: "reavaliar", observacoes: "LLM: teto de R$ 2,00 por lead atingido." });
        log.warn("site-builder.orcamento", { leadId: negocio.id });
        return { leadId: negocio.id, resultado: "reavaliar", motivo: "orcamento_llm" };
      }
      if (erro instanceof LlmIndisponivelError) {
        await faro.patchNegocio(negocio.id, { subestado: "reavaliar", observacoes: "LLM indisponível durante a geração." });
        log.error("site-builder.llm_indisponivel", { leadId: negocio.id, erro: erro.message });
        return { leadId: negocio.id, resultado: "reavaliar", motivo: "llm_indisponivel" };
      }
      log.warn("site-builder.tentativa_falhou", { leadId: negocio.id, tentativa, erro: erro instanceof Error ? erro.message : String(erro) });
    }
  }

  await faro.patchNegocio(negocio.id, {
    subestado: "reavaliar",
    observacoes: `Falha na geração/auditoria: ${ultimoErro instanceof Error ? ultimoErro.message : String(ultimoErro)}`.slice(0, 4_000),
  });
  return { leadId: negocio.id, resultado: "reavaliar", motivo: "auditoria" };
}

export async function runSiteBuilder(): Promise<Record<string, unknown>> {
  if (env.dryRun) return { worker: "site-builder", modo: "dry-run" };
  const leads = await claimPorSubestado("midia_pronta", "gerando_site", 1, ["ENCONTRADO"]);
  const resultados: Record<string, unknown>[] = [];
  for (const lead of leads) {
    try {
      resultados.push(await construir(lead));
    } catch (erro) {
      log.error("site-builder.falhou", { leadId: lead.id, erro: erro instanceof Error ? erro.message : String(erro) });
      await faro.patchNegocio(lead.id, { subestado: "reavaliar" }).catch(() => undefined);
    }
  }
  return { worker: "site-builder", processados: leads.length, resultados };
}
