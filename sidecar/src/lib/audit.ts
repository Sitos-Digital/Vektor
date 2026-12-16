import { chromium, type Page } from "playwright";
import sharp from "sharp";
import { z } from "zod";

import { adquirirLockChromium } from "./chromium-lock.js";
import { env } from "./env.js";
import { chamarJson } from "./llm.js";
import { log } from "./logger.js";

export type Auditoria = { aprovado: boolean; defeitos: string[] };

type CtaPagina = { texto: string; href: string | null };

type DadosPagina = {
  largura: number;
  lang: string;
  dataTheme: string | null;
  placeholders: string[];
  h1Count: number;
  saltosHeading: string[];
  landmarks: { header: boolean; main: boolean; footer: boolean; skipLink: boolean };
  imagensVazias: string[];
  imagensQuebradas: string[];
  imagensSemAlt: number;
  labelsFaltando: string[];
  controlesSemNome: string[];
  overflow: string[];
  textosCortados: string[];
  alvosPequenos: string[];
  contrasteBaixo: string[];
  placeholderContrasteBaixo: string[];
  scriptsExternos: string[];
  titulo: string;
  headings: string[];
  ctas: CtaPagina[];
  texto: string;
};

function viewport(tamanho: string): { width: number; height: number } {
  const [largura, altura] = tamanho.split("x").map(Number);
  return { width: largura || 1440, height: altura || 900 };
}

async function coletarDadosDaPagina(pagina: Page): Promise<DadosPagina> {
  const bruto = await pagina.evaluate(`(() => {
    const visivel = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 2 && r.height > 2 && cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0 && r.bottom > 0 && r.top < 100000;
    };
    const rgb = (s) => {
      const m = String(s || "").match(/rgba?\\(([^)]+)\\)/);
      if (!m) return null;
      const a = m[1].split(",").map((x) => parseFloat(x));
      return { r: a[0], g: a[1], b: a[2], a: a[3] === undefined ? 1 : a[3] };
    };
    const lum = (c) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const bgDe = (el) => {
      let e = el;
      while (e) {
        const c = rgb(getComputedStyle(e).backgroundColor);
        if (c && c.a > 0.95) return c;
        e = e.parentElement;
      }
      return { r: 255, g: 255, b: 255, a: 1 };
    };
    const contraste = (a, b) => {
      const l1 = lum(a), l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const textoLimpo = (el) => (el.innerText || el.getAttribute("aria-label") || el.getAttribute("title") || "").trim().replace(/\\s+/g, " ");

    const html = document.documentElement;
    const placeholders = [...new Set((html.outerHTML.match(/\\{\\{[^{}]+\\}\\}/g) || []).slice(0, 8))];
    const headings = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].map((h) => ({ nivel: Number(h.tagName[1]), texto: (h.textContent || "").trim().slice(0, 120), tag: h.tagName }));
    const saltosHeading = [];
    let anterior = 0;
    for (const h of headings) {
      if (!anterior && h.nivel !== 1) saltosHeading.push("primeiro heading é " + h.tag + " (esperado H1)");
      else if (anterior && h.nivel > anterior + 1) saltosHeading.push("salto de H" + anterior + " para H" + h.nivel);
      anterior = h.nivel;
    }

    const imagens = [...document.images];
    const imagensVazias = [];
    const imagensQuebradas = [];
    let imagensSemAlt = 0;
    for (const img of imagens) {
      const src = (img.getAttribute("src") || "").trim();
      if (!src) imagensVazias.push((img.getAttribute("alt") || "imagem sem alt").slice(0, 80));
      else if (img.complete && img.naturalWidth === 0) imagensQuebradas.push(src.slice(0, 80));
      if (!img.hasAttribute("alt")) imagensSemAlt += 1;
    }

    const labels = [...document.querySelectorAll("label")];
    const labelsFaltando = [];
    for (const el of document.querySelectorAll("input,select,textarea")) {
      if (el.type === "hidden") continue;
      if (!visivel(el)) continue;
      const id = el.id || "";
      const temLabel = (id && labels.some((l) => l.htmlFor === id)) || el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.closest("label");
      if (!temLabel) labelsFaltando.push(id || el.name || el.tagName);
    }

    const controlesSemNome = [];
    for (const el of document.querySelectorAll("a,button")) {
      if (!visivel(el)) continue;
      if (!textoLimpo(el) && !el.querySelector("img[alt]")) controlesSemNome.push(el.tagName.toLowerCase() + (el.id ? "#" + el.id : ""));
    }

    const overflow = [];
    if (document.documentElement.scrollWidth > window.innerWidth + 2 || document.body.scrollWidth > window.innerWidth + 2) {
      overflow.push("documento com " + Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) + "px em viewport de " + window.innerWidth + "px");
    }
    for (const el of document.querySelectorAll("body *")) {
      const cs = getComputedStyle(el);
      if (cs.overflowX === "visible" && el.scrollWidth > el.clientWidth + 3 && el.clientWidth > 0 && visivel(el)) {
        overflow.push((el.tagName.toLowerCase() + "." + String(el.className || "").slice(0, 40)).slice(0, 70) + " excede " + (el.scrollWidth - el.clientWidth) + "px");
        if (overflow.length >= 6) break;
      }
    }

    const textosCortados = [];
    for (const el of document.querySelectorAll("body *")) {
      if (el.children.length || !visivel(el)) continue;
      const texto = (el.textContent || "").trim();
      if (!texto) continue;
      const cs = getComputedStyle(el);
      if ((cs.overflow === "hidden" || cs.overflowY === "hidden" || cs.textOverflow === "ellipsis") && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2)) {
        textosCortados.push(texto.slice(0, 60));
        if (textosCortados.length >= 6) break;
      }
    }

    const alvosPequenos = [];
    for (const el of document.querySelectorAll("a,button,input,select,textarea")) {
      if (!visivel(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 44 || r.height < 44) {
        alvosPequenos.push((textoLimpo(el) || el.tagName.toLowerCase()).slice(0, 40) + " (" + Math.round(r.width) + "x" + Math.round(r.height) + ")");
        if (alvosPequenos.length >= 10) break;
      }
    }

    const contrasteBaixo = [];
    for (const el of document.querySelectorAll("body *")) {
      if (el.children.length || !visivel(el) || el.closest("[aria-hidden=true]")) continue;
      if (!(el.textContent || "").trim()) continue;
      const cs = getComputedStyle(el);
      const cor = rgb(cs.color);
      if (!cor) continue;
      const fundo = bgDe(el);
      const fs = parseFloat(cs.fontSize) || 16;
      const bold = parseInt(cs.fontWeight, 10) >= 700;
      const grande = fs >= 24 || (fs >= 18.66 && bold);
      const minimo = grande ? 3 : 4.5;
      const ratio = contraste(cor, fundo);
      if (ratio < minimo) {
        contrasteBaixo.push((el.textContent || "").trim().slice(0, 45) + " (" + ratio.toFixed(2) + ":1, mínimo " + minimo + ")");
        if (contrasteBaixo.length >= 8) break;
      }
    }

    const placeholderContrasteBaixo = [];
    for (const el of document.querySelectorAll("input,textarea")) {
      if (!visivel(el) || !el.getAttribute("placeholder")) continue;
      const cs = getComputedStyle(el, "::placeholder");
      const cor = rgb(cs.color);
      if (!cor) continue;
      const fundo = bgDe(el);
      const ratio = contraste(cor, fundo);
      if (ratio < 4.5) placeholderContrasteBaixo.push((el.getAttribute("placeholder") || "").slice(0, 35) + " (" + ratio.toFixed(2) + ":1)");
    }

    const scriptsExternos = [...document.querySelectorAll("script[src], link[rel=stylesheet][href]")]
      .map((el) => el.getAttribute("src") || el.getAttribute("href") || "")
      .filter((url) => /^https?:/i.test(url))
      .slice(0, 8);

    const ctas = [...document.querySelectorAll("a,button")]
      .filter((el) => visivel(el))
      .map((el) => ({ texto: textoLimpo(el).slice(0, 90), href: el.getAttribute("href") }))
      .filter((x) => x.texto)
      .slice(0, 60);

    return {
      largura: window.innerWidth,
      lang: document.documentElement.lang || "",
      dataTheme: document.documentElement.getAttribute("data-theme"),
      placeholders,
      h1Count: document.querySelectorAll("h1").length,
      saltosHeading,
      landmarks: {
        header: !!document.querySelector("header"),
        main: !!document.querySelector("main"),
        footer: !!document.querySelector("footer"),
        skipLink: !!document.querySelector("a[href='#conteudo'], a[href='#main'], a[href^='#conteudo']"),
      },
      imagensVazias,
      imagensQuebradas,
      imagensSemAlt,
      labelsFaltando,
      controlesSemNome,
      overflow,
      textosCortados,
      alvosPequenos,
      contrasteBaixo,
      placeholderContrasteBaixo,
      scriptsExternos,
      titulo: document.title || "",
      headings: headings.map((h) => h.tag + ": " + h.texto),
      ctas,
      texto: (document.body.innerText || "").replace(/\\s+/g, " ").trim().slice(0, 9000),
    };
  })()`);
  return bruto as DadosPagina;
}

function auditarCodigoDaPagina(dados: DadosPagina, viewportNome: string): string[] {
  const defeitos: string[] = [];
  if (dados.lang && !/^pt-BR/i.test(dados.lang)) defeitos.push(`Código (${viewportNome}): html lang deveria ser pt-BR (veio "${dados.lang}").`);
  if (!dados.dataTheme) defeitos.push(`Código (${viewportNome}): data-theme ausente no html (tema não declarado).`);
  if (dados.placeholders.length) defeitos.push(`Código (${viewportNome}): placeholders não substituídos: ${dados.placeholders.join(", ")}.`);
  if (dados.h1Count !== 1) defeitos.push(`Código (${viewportNome}): esperado exatamente 1 h1, encontrado ${dados.h1Count}.`);
  if (dados.saltosHeading.length) defeitos.push(`Código (${viewportNome}): hierarquia de headings inválida (${dados.saltosHeading.join("; ")}).`);
  const landmarksFaltando = Object.entries(dados.landmarks).filter(([, ok]) => !ok).map(([nome]) => nome);
  if (landmarksFaltando.length) defeitos.push(`Código (${viewportNome}): landmarks ausentes: ${landmarksFaltando.join(", ")}.`);
  if (dados.imagensVazias.length) defeitos.push(`Código (${viewportNome}): imagens com src vazio: ${dados.imagensVazias.join(", ")}.`);
  if (dados.imagensQuebradas.length) defeitos.push(`Código (${viewportNome}): imagens quebradas: ${dados.imagensQuebradas.join(", ")}.`);
  if (dados.imagensSemAlt > 0) defeitos.push(`Código (${viewportNome}): ${dados.imagensSemAlt} imagem(ns) sem atributo alt.`);
  if (dados.labelsFaltando.length) defeitos.push(`Código (${viewportNome}): campos sem label acessível: ${dados.labelsFaltando.join(", ")}.`);
  if (dados.controlesSemNome.length) defeitos.push(`Código (${viewportNome}): controles sem nome acessível: ${dados.controlesSemNome.join(", ")}.`);
  if (dados.overflow.length) defeitos.push(`Código (${viewportNome}): overflow horizontal (${dados.overflow.slice(0, 3).join("; ")}).`);
  if (dados.textosCortados.length) defeitos.push(`Código (${viewportNome}): texto cortado/oculto (${dados.textosCortados.slice(0, 4).join("; ")}).`);
  if (dados.alvosPequenos.length && dados.largura <= 480) defeitos.push(`Código (${viewportNome}): alvos de toque abaixo de 44px (${dados.alvosPequenos.slice(0, 5).join("; ")}).`);
  if (dados.contrasteBaixo.length) defeitos.push(`Código (${viewportNome}): contraste insuficiente (${dados.contrasteBaixo.slice(0, 4).join("; ")}).`);
  if (dados.placeholderContrasteBaixo.length) defeitos.push(`Código (${viewportNome}): placeholder com contraste insuficiente (${dados.placeholderContrasteBaixo.slice(0, 3).join("; ")}).`);
  if (dados.scriptsExternos.length) defeitos.push(`Código (${viewportNome}): scripts/estilos externos proibidos: ${dados.scriptsExternos.join(", ")}.`);
  return defeitos;
}

async function auditarCopyDaPagina(dados: DadosPagina, leadId: string | null): Promise<string[]> {
  const schema = z.object({
    aprovado: z.boolean(),
    aida: z.object({
      atencao: z.boolean(),
      interesse: z.boolean(),
      desejo: z.boolean(),
      acao: z.boolean(),
    }),
    defeitos: z.array(z.string().max(300)).max(20).default([]),
  });
  const prompt = `Audite a COPY desta landing page em pt-BR. Verifique obrigatoriamente:
1) METODOLOGIA AIDA: Atenção (hero/eyebrow/headline/subheadline/CTA), Interesse (seção "O que é" + benefícios ligados à dor), Desejo (prova social real, responsável, diferenciais e FAQ), Ação (CTA claro de WhatsApp/formulário no topo/meio e bloco final). Marque cada etapa em aida.
2) ESTRATÉGIAS DE COPYWRITING: promessa única e verificável; sem adjetivos vazios ou superlativos; clareza para leitor de 12 anos; subheadline com ICP + como em até 20 palavras; benefícios (não características) traduzidos em ganho/dor; especificidade e números com fonte real; prova social real e específica; CTAs com verbo de ação e baixo atrito; objeções quebradas no FAQ; escaneabilidade; consistência de tom; sem clichês proibidos ("Por que escolher", "Revolucione", "Eleve", "Desbloqueie", "Potencialize", "Transforme", "soluções inovadoras"); sem inventar dados, depoimentos, promessas, prêmios ou números.
Reprove se faltar alguma etapa AIDA, se o texto for genérico/vago, tiver promessa não verificável, adjetivos vazios, benefícios como características, CTA fraco/ausente, clichês ou invenção. Cite o trecho problemático e a correção objetiva em defeitos. Não invente defeitos.
Responda SOMENTE JSON: {"aprovado":true|false,"aida":{"atencao":true|false,"interesse":true|false,"desejo":true|false,"acao":true|false},"defeitos":["..."]}.
Título: ${dados.titulo}
Headings: ${dados.headings.join(" | ")}
CTAs: ${dados.ctas.map((c) => `${c.texto}${c.href ? ` -> ${c.href}` : ""}`).join(" | ")}
Texto visível da página: ${dados.texto}`;
  const resultado = await chamarJson("auditoria", schema, prompt, {
    leadId,
    sistema: "Você é auditor sênior de copy e conversão. Avalie apenas o que está na página, sem inventar defeitos. Responda SOMENTE JSON válido.",
    maxTokens: 1_200,
  });
  const etapasFaltando = Object.entries(resultado.aida).filter(([, ok]) => !ok).map(([etapa]) => etapa);
  const aprovado = resultado.aprovado === true && resultado.defeitos.length === 0 && etapasFaltando.length === 0;
  log.info("auditoria.copy", { leadId, aprovado, aida: resultado.aida, defeitos: resultado.defeitos.slice(0, 5) });
  if (aprovado) return [];
  const defeitos = [...resultado.defeitos];
  if (etapasFaltando.length) defeitos.unshift(`Copy fora da metodologia AIDA: falta ${etapasFaltando.join(", ")}.`);
  return defeitos.length ? defeitos : ["Auditoria de copy não aprovou a página."];
}

/**
 * Auditoria obrigatória em qualquer ambiente (dev/local e produção):
 * 1) código/DOM/UX (headings, labels, imagens, overflow, contraste, alvos, JS);
 * 2) copy (metodologia AIDA + estratégias de copywriting);
 * 3) visual (screenshots desktop/mobile).
 */
export async function auditarPrevia(url: string, leadId: string | null): Promise<Auditoria> {
  if (!env.databaseUrl) throw new Error("DATABASE_URL ausente para o lock do Chromium.");
  // Prévia local publicada pelo próprio Faro: dentro do container o endereço é o do serviço "sistema".
  let alvo = url;
  try {
    const u = new URL(url);
    const f = new URL(env.faroUrl);
    if (["127.0.0.1", "localhost"].includes(u.hostname) && f.hostname !== u.hostname) {
      u.protocol = f.protocol;
      u.host = f.host;
      alvo = u.toString();
    }
  } catch {
    /* URL inválida segue como veio para falhar na navegação */
  }
  const lock = await adquirirLockChromium(env.databaseUrl, env.chromiumLockTimeoutMs);
  let navegador: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  try {
    navegador = await chromium.launch({
      headless: true,
      ...(env.chromiumExecutablePath ? { executablePath: env.chromiumExecutablePath } : {}),
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });

    const capturas: string[] = [];
    const errosJs: string[] = [];
    const errosConsole: string[] = [];
    const dadosPorViewport: Array<{ nome: string; dados: DadosPagina }> = [];
    for (const tamanho of [env.siteAuditDesktop, env.siteAuditMobile]) {
      const contexto = await navegador.newContext({ viewport: viewport(tamanho), locale: "pt-BR" });
      const pagina = await contexto.newPage();
      const erros: string[] = [];
      pagina.on("pageerror", (e) => erros.push(e.message));
      pagina.on("console", (msg) => {
        if (msg.type() !== "error") return;
        const local = msg.location().url || "";
        if (/favicon\.ico/i.test(local)) return;
        errosConsole.push(msg.text().slice(0, 300));
      });
      await pagina.goto(alvo, { waitUntil: "networkidle", timeout: 45_000 });
      const altura = Number(await pagina.evaluate("document.body.scrollHeight")) || 0;
      for (let y = 0; y < altura; y += 600) {
        await pagina.mouse.wheel(0, 600);
        await pagina.waitForTimeout(80);
      }
      await pagina.waitForTimeout(300);
      await pagina.evaluate("window.scrollTo(0, 0)");
      await pagina.waitForTimeout(400);
      dadosPorViewport.push({ nome: tamanho, dados: await coletarDadosDaPagina(pagina) });
      const png = await pagina.screenshot({ fullPage: true, type: "png" });
      const reduzida = await sharp(png).resize({ width: 1_200, withoutEnlargement: true }).jpeg({ quality: 72 }).toBuffer();
      capturas.push(`data:image/jpeg;base64,${reduzida.toString("base64")}`);
      if (erros.length) errosJs.push(`${tamanho}: ${erros.join(" | ").slice(0, 500)}`);
      await contexto.close();
    }
    if (errosJs.length) {
      return { aprovado: false, defeitos: errosJs.map((e) => `Erro de JavaScript: ${e}`).slice(0, 5) };
    }
    if (errosConsole.length) {
      return { aprovado: false, defeitos: [...new Set(errosConsole)].map((e) => `Erro de console: ${e}`).slice(0, 5) };
    }

    const defeitosCodigo = [...new Set(dadosPorViewport.flatMap(({ nome, dados }) => auditarCodigoDaPagina(dados, nome)))];
    if (defeitosCodigo.length) {
      log.warn("auditoria.codigo_reprovou", { leadId, defeitos: defeitosCodigo.slice(0, 8) });
      return { aprovado: false, defeitos: defeitosCodigo.slice(0, 20) };
    }

    const dadosPrincipais = dadosPorViewport[0]?.dados;
    if (!dadosPrincipais) return { aprovado: false, defeitos: ["Auditoria não coletou dados da página."] };
    const defeitosCopy = await auditarCopyDaPagina(dadosPrincipais, leadId);
    if (defeitosCopy.length) {
      log.warn("auditoria.copy_reprovou", { leadId, defeitos: defeitosCopy.slice(0, 8) });
      return { aprovado: false, defeitos: defeitosCopy.slice(0, 20) };
    }

    const schema = z.object({
      aprovado: z.boolean(),
      defeitos: z.array(z.string().max(300)).max(20).default([]),
    });
    const resultado = await chamarJson(
      "auditoria",
      schema,
      `Audite as duas capturas desta prévia (desktop e mobile). Reprova se houver texto cortado, overflow horizontal, contraste insuficiente, imagem quebrada, sobreposição, seção vazia ou CTA invisível. Não invente defeitos. Responda {"aprovado":true|false,"defeitos":["..."]}.`,
      { leadId, imagens: capturas.filter((c) => c.startsWith("data:image/")), maxTokens: 500 },
    );
    // Aprovação só é válida sem nenhum defeito e com as duas capturas geradas.
    const aprovado = resultado.aprovado === true && resultado.defeitos.length === 0 && capturas.length >= 2;
    return {
      aprovado,
      defeitos: aprovado ? [] : (resultado.defeitos.length ? resultado.defeitos : ["auditoria sem aprovação explícita"]),
    };
  } catch (erro) {
    log.error("auditoria.falhou", { leadId, erro: erro instanceof Error ? erro.message : String(erro) });
    throw erro;
  } finally {
    await navegador?.close().catch(() => undefined);
    await lock.release();
  }
}
