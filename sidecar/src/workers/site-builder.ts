import { claimPorSubestado, mediaDoNegocio, query, type NegocioRow } from "../lib/db.js";
import { env } from "../lib/env.js";
import { faro } from "../lib/faro-client.js";
import { auditarPrevia } from "../lib/audit.js";
import { custoDoLeadBrl, gerarTexto, LlmIndisponivelError, LlmOrcamentoError } from "../lib/llm.js";
import { log } from "../lib/logger.js";
import { lerContrato, lerSkill, type SkillLocal } from "../lib/skills.js";
import { reviewsDoNegocio } from "../lib/reviews.js";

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

function blocoSkill(skill: SkillLocal | null): string {
  if (!skill) return "";
  const referencias = skill.referencias.length
    ? `\n\n### Referências\n${skill.referencias.map((r) => `#### ${r.nome}\n${r.conteudo}`).join("\n\n")}`
    : "";
  return `## ${skill.slug}\n${skill.conteudo}${referencias}`;
}

async function gerarHtml(negocio: NegocioRow, nicho: string): Promise<{ html: string; valores: Record<string, string> }> {
  const [skill, contrato, media, aida, ui, reviews] = await Promise.all([
    lerSkill("vektor-gerador-site"),
    lerContrato(nicho),
    mediaDoNegocio(negocio.id),
    lerSkill("lp-aida-high-conversion"),
    lerSkill("ui-craft"),
    reviewsDoNegocio(negocio.id),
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

  const reviewsPublicas = reviews.map((r) => ({
    autor: r.autor,
    nota: r.nota,
    texto: r.texto,
    dataRelativa: r.dataRelativa,
  }));
  const tema = String(contrato?.tema ?? env.siteTema ?? "Corporate / Enterprise Clean").trim() || "Corporate / Enterprise Clean";
  const notaTema = /corporate/i.test(tema)
    ? "- Para Corporate / Enterprise Clean: paleta institucional azul/ardósia (não use teal/roxo/neon), sem gradientes decorativos, sem bordas grossas, sem animações saltitantes; transições de 100–150ms apenas em cor/borda/opacidade."
    : "";
  const prompt = `Gere um HTML completo e autocontido (CSS/JS inline dentro do arquivo) para a landing page de um negócio local.
A prévia é um HTML único, sem build e sem requests externos (exceto as URLs permitidas em {{foto_1}}..{{foto_4}}). Onde as skills abaixo citarem React/Vite/Tailwind/shadcn/Lenis/GSAP/Motion, adapte os princípios (tema, tokens, estados, acessibilidade, anti-slop, animação) para HTML/CSS/JS vanilla inline, sem imports nem CDNs externos.
Se o usuário não forneceu identidade visual, considere autorizada a proposta neutra do tema padrão "Corporate / Enterprise Clean" (saúde/confiança), materializando os 10 parâmetros de tokens em :root; use o logo {{logo_svg}} ou o monograma {{iniciais}} e nunca invente logo, cores de marca, depoimentos, equipe, prêmios, registros ou fotos de pessoas.
Siga a hierarquia das skills: AIDA prevalece em estrutura, copy, prova social e dados; o tema visual e o anti-slop vêm de ui-craft e suas referências; o contrato do nicho complementa dados e vocabulário, mas NÃO substitui as seções obrigatórias AIDA.
CONTRATO VINCULANTE DE TEMA E ANTI-SLOP (prioridade máxima na aparência):
- Tema escolhido: "${tema}". Antes do HTML, materialize os 10 parâmetros em :root: assinatura visual, --shadow-*, --border-*, --radius-*, --space-*, cores semânticas (--background, --card, --foreground, --muted-foreground, --primary/--accent, --border, --ring), --font-display e --font-body (stacks locais, sem CDN), formas, alinhamento e --motion-duration/--motion-ease.
- Use SOMENTE os tokens em todo o CSS (nenhuma cor/raio/sombra hardcoded fora dos tokens; sem classes utilitárias genéricas de CDN). Respeite a descrição do tema "${tema}" em references/themes.md e o contrato de 10 parâmetros; não misture tokens de outro tema.
${notaTema}
- Anti-slop obrigatório (references/anti-slop.md): sem box-shadow difusa em cards estáticos (use borda 1px + espaçamento, salvo se o tema pedir sombra dura/outra); sem rounded-2xl/shadow-xl genéricos; hero assimétrico com texto à esquerda e imagem real à direita (proibido hero centralizado com badge + título + 2 botões + mockup); sem gradientes decorativos, blobs, glow, glassmorphism em tudo ou texto com gradiente; varie os layouts (não use 3 cards idênticos para tudo; alterne imagem/texto, listas editoriais, bento com hierarquia); sem emojis como ícones (use poucos SVGs inline consistentes ou nenhum); todos os botões/inputs com repouso, hover, focus-visible, active, disabled e carregando; feedback do formulário inline (nunca alert/modal); leitura 60–75 caracteres; alterne densidade e respiro; proibidos os títulos "Por que escolher...", "Tudo o que você precisa" e as palavras "Revolucione, Eleve, Desbloqueie, Potencialize, Transforme, soluções inovadoras"; movimento só com transform/opacity na duração do tema e com prefers-reduced-motion.
Estrutura obrigatória (AIDA):
- Header enxuto (marca + CTA, sem menu amplo/redes/blog) e Hero ocupando no máximo ~90vh junto com o header: eyebrow (o que é), headline com UMA promessa sem adjetivos, subheadline com ICP + como (até 20 palavras, leitura de 12 anos), CTA principal para https://wa.me/{{whatsapp}}?text=...
- Logo abaixo do hero, faixa de 3 provas com números comprovadamente verdadeiros e fonte em letra pequena (use apenas nota/avaliações do Google, endereço/categoria ou dados reais; se não houver 3 dados verificáveis, mostre só os comprováveis).
- Seção "O que é", seção "Benefícios" (3 ou 4 benefícios, não características) e diferenciais comprováveis, com CTA contextual.
- Seção "Quem entrega / Responsável" apenas com dados reais disponíveis (se não houver nome/equipe real, não invente: omita a seção ou mostre apenas o negócio).
- Seção "Avaliações do Google": exiba a nota média (${negocio.nota ?? "n/d"}), o total de avaliações (${negocio.avaliacoes ?? "n/d"}), os trechos REAIS de clientes fornecidos abaixo (nome, nota, data relativa e texto, sem alterar o sentido nem inventar), e um link discreto para o perfil no Google (${negocio.linkMaps ?? ""}). Se a lista de avaliações abaixo estiver vazia, não invente estrelas/ depoimentos.
- FAQ para quebra de objeções, bloco final de conversão com CTA de WhatsApp e formulário enxuto (até 4 campos com feedback visual), botão flutuante de WhatsApp e rodapé com dados reais.
Regras técnicas: responsivo a partir de 375px, contraste AA, foco visível, prefers-reduced-motion, sem requests externos fora das imagens permitidas, sem fotos de pessoas, sem seções vazias.
Garanta que o header fique inteiro na viewport (sem cortar CTA no topo em 1440x900 nem 390x844: padding/altura adequados, sem overflow/posicionamento que corte). NÃO crie bloco/contêiner de mapa vazio nem iframe: na seção de localização mostre apenas endereço real, horário e link para o Google Maps.
NÃO esconda conteúdo para revelar no scroll: nada de opacity:0 padrão, visibility:hidden, IntersectionObserver ou scroll-reveal que deixe seções/rodapé invisíveis antes de rolar. Todo o conteúdo deve aparecer imediatamente sem JS e sem scroll; animações são só realces discretos de hover/focus e transições de cor/borda/opacidade em elementos visíveis.
As marcações {{nome}}, {{foto_1}} etc. são substituídas pelo Faro no servidor. NÃO crie JavaScript próprio de template/substituição de valores (nada de data-slot, values, textContent=val, innerHTML=val). Use os placeholders diretamente no HTML ou as URLs literais das fotos diretamente no atributo src das <img>; nunca sobrescreva o conteúdo de um contêiner de imagem com a URL em texto.
NÃO use Tailwind CDN, React/Vite CDN, Google Fonts, Font Awesome nem qualquer <script src> ou <link href> externo: escreva todo o CSS em <style> e todo o JS em <script> inline, sem classes utilitárias que dependam de CDN (CSS próprio, fonte system-ui/serif local).
Use as marcações {{nome}}, {{cidade}}, {{categoria}}, {{whatsapp}}, {{instagram}}, {{endereco}}, {{iniciais}}, {{logo_svg}}, {{foto_1}}, {{foto_2}}, {{foto_3}}, {{foto_4}} e faça a seção correspondente sumir quando o valor vier vazio (CSS/JS inline), nunca renderizando imagem quebrada.
FOTOS REAIS DISPONÍVEIS (${fotos.length}): ${JSON.stringify(fotos)}
${fotos.length > 0 ? `É OBRIGATÓRIO renderizar pelo menos a primeira foto com <img src="<URL exata da lista acima>" alt="descrição objetiva" loading="lazy" style="width:100%;height:100%;object-fit:cover">, por exemplo em uma galeria/ambiente ou nas seções "O que é"/"Quem entrega". Use as URLs exatas fornecidas acima (nunca invente ou substitua por outra URL); pode usar {{foto_1}}..{{foto_4}} como alternativa, mas as URLs reais acima são a fonte.` : "Não há fotos reais disponíveis; não invente imagens."}
Nicho: ${nicho}.
Negócio: ${JSON.stringify({ nome: negocio.nome, cidade: negocio.cidade, categoria: negocio.categoria, whatsapp: negocio.whatsapp, instagram: negocio.instagram, endereco: negocio.endereco, nota: negocio.nota, avaliacoes: negocio.avaliacoes, linkMaps: negocio.linkMaps })}
Contrato do nicho: ${JSON.stringify(contrato ?? {})}
Avaliações reais do Google (usar somente estas): ${JSON.stringify(reviewsPublicas)}
Mídia aprovada: ${JSON.stringify(publicaveis.map((m) => ({ categoria: m.categoria, temSvg: Boolean(m.svgOtimizado), temFoto: Boolean(m.urlOriginal) })))}
Skills e referências:
${[skill, aida, ui].map(blocoSkill).filter(Boolean).join("\n\n---\n\n")}
Responda apenas o HTML.`;

  const bruto = extrairHtml(await gerarTexto("geracao", prompt, {
    leadId: negocio.id,
    sistema: "Você é um designer/front-end sênior. Gere apenas HTML/CSS/JS inline, sem explicar.",
    maxTokens: 24_000,
  }));
  const html = bruto
    .replace(/<script\b[^>]*\bsrc\s*=\s*["'][^"']*["'][^>]*>\s*<\/script>/gi, "")
    .replace(/<link\b[^>]*\bhref\s*=\s*["']https?:\/\/[^"']*["'][^>]*>/gi, "");
  if (!html || html.length < 200) throw new Error("HTML gerado vazio ou curto demais.");
  if (!/<\/html>\s*$/i.test(html)) throw new Error("HTML gerado incompleto (sem </html>).");
  if (fotos.length > 0 && !fotos.some((url) => html.includes(url)) && !/\{\{foto_1\}\}/.test(html)) {
    throw new Error("HTML ignorou as fotos reais disponíveis.");
  }
  if (reviewsPublicas.length > 0 && !reviewsPublicas.some((r) => html.includes(r.autor))) {
    throw new Error("HTML não incluiu as avaliações reais do Google.");
  }
  const tokensObrigatorios = ["--background", "--foreground", "--card", "--primary", "--border", "--ring", "--radius", "--font-", "--motion-"];
  const faltando = tokensObrigatorios.filter((t) => !html.includes(t));
  if (faltando.length) throw new Error(`HTML não materializou os tokens do tema: ${faltando.join(", ")}`);
  const copyProibida = html.match(/Por que escolher|Revolucione|Desbloqueie|Potencialize|soluções inovadoras|Tudo o que você precisa/i);
  if (copyProibida) throw new Error(`HTML usa copy anti-slop proibida: "${copyProibida[0]}"`);
  if (/(textContent|innerHTML)\s*=\s*(val|valor|values\[)/i.test(html)) {
    throw new Error("HTML usa JS próprio de substituição de valores; use os placeholders {{...}} do Faro");
  }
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

async function modeloDoNicho(nicho: string, html: string, tentativa: number, leadId: string): Promise<string> {
  const sufixo = leadId.slice(-6);
  const nome = `vektor-${nicho}-${sufixo}${tentativa > 1 ? `-t${tentativa}` : ""}`;
  const criado = await faro.criarModelo({ nome, html, trocas: [] });
  return criado.modelo.id;
}

async function construir(negocio: NegocioRow): Promise<Record<string, unknown>> {
  const nicho = nichoDe(negocio);
  let ultimoErro: unknown = null;

  for (let tentativa = 1; tentativa <= Math.max(1, env.siteAuditTentativas); tentativa += 1) {
    try {
      const { html, valores } = await gerarHtml(negocio, nicho);
      const modeloId = await modeloDoNicho(nicho, html, tentativa, negocio.id);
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
  const recuperados = await query<{ id: string }>(
    `update "Negocio"
     set subestado = 'midia_pronta', "atualizadoEm" = now()
     where subestado = 'gerando_site'
       and "atualizadoEm" < now() - make_interval(secs => $1::int / 1000.0)
     returning id`,
    [env.siteBuilderStaleMs],
  );
  if (recuperados.length) log.warn("site-builder.recuperados", { total: recuperados.length });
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
