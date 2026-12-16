import { atualizarIdentidadeMedia, claimPorSubestado, mediaDoNegocio, query, type NegocioRow } from "../lib/db.js";
import { env } from "../lib/env.js";
import { faro } from "../lib/faro-client.js";
import { auditarPrevia } from "../lib/audit.js";
import { custoDoLeadBrl, gerarTexto, LlmIndisponivelError, LlmOrcamentoError } from "../lib/llm.js";
import { log } from "../lib/logger.js";
import { lerSkill, type SkillLocal } from "../lib/skills.js";
import { reviewsDoNegocio } from "../lib/reviews.js";
import { extrairIdentidadeVisual, type IdentidadeVisual } from "../lib/clients/visual-identity.js";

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

function normalizarTexto(valor: string | null | undefined): string {
  return (valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * Seleção de tema antes da geração, sempre baseada nos dados do lead.
 * Retorna um tema válido de ui-craft/references/themes.md e o motivo da escolha.
 */
export function selecionarTemaDoLead(
  negocio: Pick<NegocioRow, "nome" | "categoria" | "nota" | "avaliacoes" | "score">,
  identidade: IdentidadeVisual | null = null,
): { tema: string; motivo: string } {
  const contexto = normalizarTexto(`${negocio.nome} ${negocio.categoria ?? ""}`);
  const regras: Array<{ padrao: RegExp; tema: string; motivo: string }> = [
    { padrao: /(infantil|crianc|kids|escola|educacao|pedagog|brinquedo|pet shop|petshop|veterin|curso livre|recreacao)/, tema: "Playful / Rounded / Organic", motivo: "público infantil/lúdico, pet ou educação acolhedora" },
    { padrao: /(advog|juridic|contab|contabil|auditor|consultoria|financeir|seguro|logistica|industria|b2b|corporativ|escritorio)/, tema: "Corporate / Enterprise Clean", motivo: "negócio tradicional/B2B que pede confiança e sobriedade" },
    { padrao: /(arquitet|design de interiores|agencia|publicidade|marketing|estudio de design|fotografia autoral|moda autoral|startup criativa)/, tema: "Swiss / International Typographic Style", motivo: "estúdio criativo/projeto autoral com precisão visual" },
    { padrao: /(luxo|luxury|joalher|alta costura|moda|gastronomia|restaurante autoral|alto padrao|hotel|pousada|spa|vinho|estetica avancada|harmonizacao facial)/, tema: "Editorial / Luxury Serif", motivo: "posicionamento sofisticado, estético ou de alto padrão" },
    { padrao: /(fotograf|galeria|arte|museu|moda conceitual|portfolio)/, tema: "Monochrome / High-Contrast Editorial", motivo: "foco em imagem, arte e sofisticação tipográfica" },
    { padrao: /(barbearia|tattoo|tatuagem|academia|crossfit|fitness|luta|arte marcial|skate|streetwear|criador independente|games|e-sports|esports)/, tema: "Neubrutalism / Neo-Brutalism", motivo: "público jovem/ousado e energia contemporânea" },
    { padrao: /(software|desenvolvedor|desenvolvimento|tecnologia|analise de dados|inteligencia artificial|cyber|seguranca da informacao|infraestrutura de ti)/, tema: "Dark Mode / High-Contrast Tech", motivo: "produto técnico/tecnológico com foco em dados" },
    { padrao: /(estetica|beleza|salao|cabelereir|massoter|nutri|fisioter|odont|dentist|medic|saude|clinic|psicolog|terap|wellness|yoga|pilates|acupuntura)/, tema: "Minimalista / Flat UI", motivo: "saúde, estética ou bem-estar com clareza e confiança" },
    { padrao: /(cafe|cafeteria|padaria|doceria|confeitaria|artesan|papelaria|presente|flor|evento|feira|cultura|musica)/, tema: "Playful / Rounded / Organic", motivo: "negócio acolhedor, artesanal ou cultural" },
    { padrao: /(engenharia|construcao|moveis|marcenaria|imoveis|imobiliari|decoracao)/, tema: "Bento Grid", motivo: "catálogo visual de serviços/produtos com escaneabilidade modular" },
  ];
  const regra = regras.find((r) => r.padrao.test(contexto));
  let base: { tema: string; motivo: string };
  if (regra) base = { tema: regra.tema, motivo: regra.motivo };
  else if ((negocio.nota ?? 0) >= 4.8 && (negocio.avaliacoes ?? 0) >= 50) {
    base = { tema: "Editorial / Luxury Serif", motivo: "reputação elevada no Google pede apresentação sofisticada" };
  } else {
    const fallback = String(env.siteTema ?? "").trim();
    base = fallback
      ? { tema: fallback, motivo: "tema padrão configurado em SITE_TEMA (sem regra específica para a categoria)" }
      : { tema: "Minimalista / Flat UI", motivo: "fallback neutro para negócio local sem categoria identificada" };
  }
  if (!identidade) return base;
  const estilo = normalizarTexto(`${identidade.tipografia.estilo} ${identidade.tipografia.descricao} ${identidade.formas.estilo} ${identidade.formas.descricao}`);
  const sufixo = `identidade visual do logo/símbolo (${identidade.tipografia.estilo}; ${identidade.formas.estilo}; paleta ${identidade.cores.paleta.slice(0, 3).join(", ")})`;
  if (/(serif|editorial|luxo|elegante|classic)/.test(estilo)) {
    return { tema: "Editorial / Luxury Serif", motivo: `${base.motivo}; ${sufixo}` };
  }
  if (/(manuscrit|script|arredond|organic|amigavel|divertid|ludic|suave|curv)/.test(estilo)) {
    return { tema: "Playful / Rounded / Organic", motivo: `${base.motivo}; ${sufixo}` };
  }
  if (/(tecnolog|cyber|futur|neon|digital|tech|terminal)/.test(estilo)) {
    return { tema: "Dark Mode / High-Contrast Tech", motivo: `${base.motivo}; ${sufixo}` };
  }
  if (/(brutal|impact|ousad|street|agressiv|expressiv|vibrant)/.test(estilo)) {
    return { tema: "Neubrutalism / Neo-Brutalism", motivo: `${base.motivo}; ${sufixo}` };
  }
  if (/(minimal|monocrom|geometric|retangular|limpo|sobrio|linhas retas)/.test(estilo)) {
    return { tema: "Swiss / International Typographic Style", motivo: `${base.motivo}; ${sufixo}` };
  }
  return { tema: base.tema, motivo: `${base.motivo}; ${sufixo}` };
}

async function carregarIdentidadeVisual(
  negocio: NegocioRow,
  publicaveis: Awaited<ReturnType<typeof mediaDoNegocio>>,
): Promise<IdentidadeVisual | null> {
  const logoMedia = publicaveis.find((m) => ["logo", "simbolo"].includes(m.categoria) && (m.svgOtimizado || m.urlOriginal));
  if (!logoMedia) return null;
  if (logoMedia.identidade) {
    try {
      return JSON.parse(logoMedia.identidade) as IdentidadeVisual;
    } catch {
      /* JSON inválido: reextrai abaixo */
    }
  }
  if (!logoMedia.urlOriginal) return null;
  const identidade = await extrairIdentidadeVisual(
    logoMedia.urlOriginal,
    `${negocio.nome}, ${negocio.categoria ?? "negócio local"}`,
    negocio.id,
    logoMedia.svgOtimizado,
    logoMedia.categoria === "simbolo" ? "simbolo" : "logo",
  );
  if (!identidade) return null;
  await atualizarIdentidadeMedia(logoMedia.id, JSON.stringify(identidade)).catch(() => undefined);
  log.info("site-builder.identidade_visual", {
    leadId: negocio.id,
    mediaId: logoMedia.id,
    cores: identidade.cores.paleta,
    formas: identidade.formas.estilo,
    tipografia: identidade.tipografia.estilo,
  });
  return identidade;
}

async function gerarHtml(negocio: NegocioRow, nicho: string): Promise<{ html: string; valores: Record<string, string> }> {
  const [media, aida, ui, reviews] = await Promise.all([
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
  const identidade = await carregarIdentidadeVisual(negocio, publicaveis);
  const selecaoTema = selecionarTemaDoLead(negocio, identidade);
  const tema = selecaoTema.tema;
  log.info("site-builder.tema_selecionado", { leadId: negocio.id, tema, motivo: selecaoTema.motivo, temIdentidadeVisual: Boolean(identidade) });
  const notaTema = /corporate/i.test(tema) && !identidade
    ? "- Para Corporate / Enterprise Clean: paleta institucional azul/ardósia (não use teal/roxo/neon), sem gradientes decorativos, sem bordas grossas, sem animações saltitantes; transições de 100–150ms apenas em cor/borda/opacidade."
    : "";
  const identidadePrompt = identidade
    ? `IDENTIDADE VISUAL EXTRAÍDA DO LOGO/SÍMBOLO (obrigatória na definição do tema e dos tokens):
- Cores extraídas: primária ${identidade.cores.primaria}${identidade.cores.secundaria ? `, secundária ${identidade.cores.secundaria}` : ""}${identidade.cores.acento ? `, acento ${identidade.cores.acento}` : ""}${identidade.cores.neutra ? `, neutra ${identidade.cores.neutra}` : ""}; paleta: ${identidade.cores.paleta.join(", ")}.
- Formas: ${identidade.formas.estilo} — ${identidade.formas.descricao} (orientação ${identidade.formas.orientacao}, cantos ${identidade.formas.cantos}, proporção ${identidade.formas.proporcao}).
- Tipografia: ${identidade.tipografia.estilo} — ${identidade.tipografia.descricao}; sugestão local: ${identidade.tipografia.sugestao}.
- Resumo: ${identidade.resumo}.
Use as cores extraídas como base dos tokens semânticos (--primary/--accent, superfícies e neutros derivados), garantindo contraste AA; respeite a tipografia e as formas extraídas junto com o tema "${tema}". Não invente outra identidade visual. Use o logo {{logo_svg}} quando disponível ou o monograma {{iniciais}} como fallback.`
    : `Não há logo/símbolo com identidade visual extraída; materialize a proposta neutra do tema "${tema}" com os 10 parâmetros de tokens em :root; use o logo {{logo_svg}} ou o monograma {{iniciais}} e nunca invente logo, cores de marca, depoimentos, equipe, prêmios, registros ou fotos de pessoas.`;
  const prompt = `Gere um HTML completo e autocontido (CSS/JS inline dentro do arquivo) para a landing page de um negócio local.
A prévia é um HTML único, sem build e sem requests externos (exceto as URLs permitidas em {{foto_1}}..{{foto_4}}). Onde as skills abaixo citarem React/Vite/Tailwind/shadcn/Lenis/GSAP/Motion, adapte os princípios (tema, tokens, estados, acessibilidade, anti-slop, animação) para HTML/CSS/JS vanilla inline, sem imports nem CDNs externos.
${identidadePrompt}
Siga somente as skills ui-craft (tema, anti-slop, componentes, acessibilidade, responsividade e ux-checklist) e lp-aida-high-conversion (estrutura, copy, prova social e conversão). AIDA prevalece em estrutura, copy, prova social e dados; o tema visual e o anti-slop vêm de ui-craft e suas referências, incluindo references/ux-checklist.md.
COPY OBRIGATÓRIA (será auditada automaticamente): siga a metodologia AIDA (Atenção → Interesse → Desejo → Ação, com as seções e a ordem definidas abaixo) e estratégias de copywriting — promessa única e verificável, clareza para leitor de 12 anos, benefícios (não características) ligados à dor/ganho, especificidade com dados e prova social reais com fonte, CTAs com verbo de ação e baixo atrito, objeções quebradas no FAQ, escaneabilidade, tom consistente, sem clichês, adjetivos vazios, superlativos, promessas ou números inventados.
REGRA DE SELEÇÃO DE TEMA ANTES DA GERAÇÃO:
- O tema já foi selecionado para este lead com base nos dados do lead (nome, categoria, posicionamento e reputação/avaliações): "${tema}" (motivo: ${selecaoTema.motivo}). Use exatamente esse tema; não troque por outro durante a geração.
CONTRATO VINCULANTE DE TEMA E ANTI-SLOP (prioridade máxima na aparência):
- Tema escolhido: "${tema}". Antes do HTML, materialize os 10 parâmetros em :root: assinatura visual, --shadow-*, --border-*, --radius-*, --space-*, cores semânticas (--background, --card, --foreground, --muted-foreground, --primary/--accent, --border, --ring), --font-display e --font-body (stacks locais, sem CDN), formas, alinhamento e --motion-duration/--motion-ease. Declare data-theme="${tema}" no elemento html.
- Use SOMENTE os tokens em todo o CSS (nenhuma cor/raio/sombra hardcoded fora dos tokens; sem classes utilitárias genéricas de CDN). Respeite a descrição do tema "${tema}" em references/themes.md e o contrato de 10 parâmetros; não misture tokens de outro tema.
${notaTema}
- Anti-slop obrigatório (references/anti-slop.md): sem box-shadow difusa em cards estáticos (use borda 1px + espaçamento, salvo se o tema pedir sombra dura/outra); sem rounded-2xl/shadow-xl genéricos; hero assimétrico com texto à esquerda e imagem real à direita (proibido hero centralizado com badge + título + 2 botões + mockup); sem gradientes decorativos, blobs, glow, glassmorphism em tudo ou texto com gradiente; varie os layouts (não use 3 cards idênticos para tudo; alterne imagem/texto, listas editoriais, bento com hierarquia); sem emojis como ícones (use poucos SVGs inline consistentes ou nenhum); todos os botões/inputs com repouso, hover, focus-visible, active, disabled e carregando; feedback do formulário inline (nunca alert/modal); leitura 60–75 caracteres; alterne densidade e respiro; proibidos os títulos "Por que escolher...", "Tudo o que você precisa" e as palavras "Revolucione, Eleve, Desbloqueie, Potencialize, Transforme, soluções inovadoras"; movimento só com transform/opacity na duração do tema e com prefers-reduced-motion.
Estrutura obrigatória (AIDA):
- Header enxuto (marca + CTA, sem menu amplo/redes/blog) e Hero ocupando no máximo ~90vh junto com o header: eyebrow (o que é), headline com UMA promessa sem adjetivos, subheadline com ICP + como (até 20 palavras, leitura de 12 anos), CTA principal para https://wa.me/{{whatsapp}}?text=... A seção Hero DEVE conter uma imagem visual real (foto aprovada do profissional/produto/local ou logo/símbolo {{logo_svg}}; se não houver foto real, use o monograma {{iniciais}} em bloco visual/SVG em destaque) — nunca Hero só com texto, placeholder ou imagem quebrada.
- Logo abaixo do hero, faixa de 3 provas com números comprovadamente verdadeiros e fonte em letra pequena (use apenas nota/avaliações do Google, endereço/categoria ou dados reais; se não houver 3 dados verificáveis, mostre só os comprováveis).
- Seção "O que é", seção "Benefícios" (3 ou 4 benefícios, não características) e diferenciais comprováveis, com CTA contextual. Na seção Benefícios, se existirem fotos reais aprovadas, cada bloco/card deve ter uma dessas fotos; se NÃO existirem fotos reais, NÃO adicione nenhuma imagem na seção Benefícios (nenhuma tag img, ícone ilustrativo, logo ou SVG decorativo nessa seção; use apenas tipografia, bordas e espaçamento). Nunca use fotos de pessoas (categoria pessoas proibida).
- Seção "Quem entrega / Responsável" apenas com dados reais disponíveis (se não houver nome/equipe real, não invente: omita a seção ou mostre apenas o negócio).
- Seção "Avaliações do Google": exiba a nota média (${negocio.nota ?? "n/d"}), o total de avaliações (${negocio.avaliacoes ?? "n/d"}), os trechos REAIS de clientes fornecidos abaixo (nome, nota, data relativa e texto, sem alterar o sentido nem inventar), e um link discreto para o perfil no Google (${negocio.linkMaps ?? ""}). Se a lista de avaliações abaixo estiver vazia, não invente estrelas/ depoimentos.
- FAQ para quebra de objeções, bloco final de conversão com CTA de WhatsApp e formulário enxuto (até 4 campos com feedback visual) e rodapé útil com dados reais. Se houver botão de WhatsApp flutuante, ele não pode sobrepor textos, cards ou outros botões em 375px; no mobile, prefira CTA no header/hero/bloco final e evite botão fixo sobre o conteúdo.
Regras técnicas: responsivo a partir de 375px, contraste AA (texto normal ≥ 4.5:1; texto de apoio, legendas, labels, placeholders e estados de erro também ≥ 4.5:1 — nunca use cinza claro sobre branco nem opacity < 1; defina ::placeholder { color: var(--muted-foreground); opacity: 1; } com token escuro o suficiente), foco visível, prefers-reduced-motion, sem requests externos fora das imagens permitidas, sem fotos de pessoas, sem seções vazias. No mobile, a ordem visual do topo é header enxuto → H1/hero/CTA principal; nunca coloque cartão auxiliar/resumo/passos antes do título principal. Endereços e textos longos no rodapé devem quebrar linha sem corte nem overflow horizontal (overflow-wrap:anywhere).
Garanta que o header fique inteiro na viewport (sem cortar CTA no topo em 1440x900 nem 390x844: padding/altura adequados, sem overflow/posicionamento que corte). No mobile, nunca use text-overflow: ellipsis, nowrap com corte ou line-clamp em nome/subtítulo do header; permita quebra de linha ou empilhe marca e CTA sem sobreposição. Alvos de toque (links, botões, campos e selects) com altura mínima de 44px, inclusive links de cards, rodapé e voltar ao topo; espaçamento mínimo de 8px entre alvos. Títulos de cards/seções devem quebrar em linhas inteiras, sem cortar nem sobrepor conteúdo. NÃO crie bloco/contêiner de mapa vazio, imagem cinza/placeholder ou iframe: na seção de localização mostre apenas endereço real, horário e link para o Google Maps.
NÃO esconda conteúdo para revelar no scroll: nada de opacity:0 padrão, visibility:hidden, IntersectionObserver ou scroll-reveal que deixe seções/rodapé invisíveis antes de rolar. Todo o conteúdo deve aparecer imediatamente sem JS e sem scroll; animações são só realces discretos de hover/focus e transições de cor/borda/opacidade em elementos visíveis.
As marcações {{nome}}, {{foto_1}} etc. são substituídas pelo Faro no servidor. NÃO crie JavaScript próprio de template/substituição de valores (nada de data-slot, values, textContent=val, innerHTML=val). Use os placeholders diretamente no HTML ou as URLs literais das fotos diretamente no atributo src das <img>; nunca sobrescreva o conteúdo de um contêiner de imagem com a URL em texto.
NÃO use Tailwind CDN, React/Vite CDN, Google Fonts, Font Awesome nem qualquer <script src> ou <link href> externo: escreva todo o CSS em <style> e todo o JS em <script> inline, sem classes utilitárias que dependam de CDN (CSS próprio, fonte system-ui/serif local).
Use SOMENTE as marcações {{nome}}, {{cidade}}, {{categoria}}, {{whatsapp}}, {{instagram}}, {{endereco}}, {{iniciais}}, {{logo_svg}}, {{foto_1}}, {{foto_2}}, {{foto_3}}, {{foto_4}}, exatamente com essas chaves e SEM filtros/pipes (nunca escreva {{iniciais|json}}, {{logo_svg|json}} ou similar; o Faro só substitui o texto literal {{chave}}). Não coloque marcações |json dentro de <script>: para valores em JS use apenas variáveis seguras ou evite JS desnecessário; para logo/monograma use HTML/CSS com {{iniciais}} e {{logo_svg}}. Faça a seção correspondente sumir quando o valor vier vazio (CSS/JS inline), nunca renderizando imagem quebrada.
FOTOS REAIS DISPONÍVEIS (${fotos.length}): ${JSON.stringify(fotos)}
${fotos.length > 0 ? `É OBRIGATÓRIO renderizar pelo menos a primeira foto com <img src="<URL exata da lista acima>" alt="descrição objetiva" loading="lazy" style="width:100%;height:100%;object-fit:cover">, por exemplo em uma galeria/ambiente ou nas seções "O que é"/"Quem entrega". Use as URLs exatas fornecidas acima sem repetir a mesma URL mais de uma vez (nunca invente, substitua por outra URL ou deixe src vazio); pode usar {{foto_1}}..{{foto_4}} apenas enquanto houver valor real correspondente.` : "Não há fotos reais disponíveis: NÃO emita nenhuma tag <img>, <picture>, <figure> vazia ou bloco de placeholder/imagem cinza. Use apenas tipografia, bordas, listas e SVG inline simples."}
Nunca use src vazio, src="{{foto_N}}" sem URL real correspondente ou imagem quebrada; tag img sem src real é proibida.
Nicho: ${nicho}.
Negócio: ${JSON.stringify({ nome: negocio.nome, cidade: negocio.cidade, categoria: negocio.categoria, whatsapp: negocio.whatsapp, instagram: negocio.instagram, endereco: negocio.endereco, nota: negocio.nota, avaliacoes: negocio.avaliacoes, linkMaps: negocio.linkMaps })}
Avaliações reais do Google (usar somente estas): ${JSON.stringify(reviewsPublicas)}
Mídia aprovada: ${JSON.stringify(publicaveis.map((m) => ({ categoria: m.categoria, temSvg: Boolean(m.svgOtimizado), temFoto: Boolean(m.urlOriginal) })))}
Skills e referências:
${[aida, ui].map(blocoSkill).filter(Boolean).join("\n\n---\n\n")}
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
  if (fotos.length === 0 && /<img\b/i.test(html)) {
    throw new Error("HTML incluiu tag <img> sem foto real disponível (imagem quebrada/placeholder).");
  }
  if (/<img\b[^>]*\bsrc\s*=\s*["']\s*["']/i.test(html)) {
    throw new Error("HTML incluiu <img> com src vazio.");
  }
  const placeholdersFoto = [...html.matchAll(/\{\{foto_(\d+)\}\}/g)].map((m) => Number(m[1]));
  if (placeholdersFoto.some((n) => n < 1 || n > fotos.length)) {
    throw new Error("HTML usou {{foto_N}} sem foto real correspondente.");
  }
  const placeholdersPermitidos = new Set([
    "nome", "cidade", "categoria", "whatsapp", "instagram", "endereco",
    "iniciais", "logo_svg", "foto_1", "foto_2", "foto_3", "foto_4",
  ]);
  const placeholdersInvalidos = [...html.matchAll(/\{\{([^{}]+)\}\}/g)]
    .map((m) => (m[1] ?? "").trim())
    .filter((chave) => !placeholdersPermitidos.has(chave));
  if (placeholdersInvalidos.length) {
    throw new Error(`HTML usou placeholders inválidos (use apenas {{chave}} sem filtros): ${[...new Set(placeholdersInvalidos)].slice(0, 8).join(", ")}`);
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
      // Auditoria obrigatória em qualquer ambiente (dev/local e produção):
      // nenhuma prévia é publicada sem aprovação explícita do auditor visual.
      const auditoria = await auditarPrevia(link, negocio.id);
      if (!auditoria || auditoria.aprovado !== true || auditoria.defeitos.length > 0) {
        const defeitos = auditoria?.defeitos?.length ? auditoria.defeitos : ["auditoria não aprovou a prévia"];
        ultimoErro = new Error(`Auditoria reprovou: ${defeitos.join("; ")}`);
        log.warn("site-builder.auditoria_reprovou", { leadId: negocio.id, previaId: previa.previa.id, tentativa, defeitos });
        continue;
      }
      log.info("site-builder.auditoria_aprovada", { leadId: negocio.id, previaId: previa.previa.id, tentativa });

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
