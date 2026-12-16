import sharp from "sharp";
import { z } from "zod";

import { chamarJson } from "../llm.js";
import { log } from "../logger.js";

export type IdentidadeVisual = {
  origem: "logo" | "simbolo";
  cores: {
    paleta: string[];
    primaria: string;
    secundaria: string | null;
    acento: string | null;
    neutra: string | null;
  };
  formas: {
    orientacao: "horizontal" | "vertical" | "quadrada";
    proporcao: number;
    cantos: "retos" | "arredondados";
    estilo: string;
    descricao: string;
  };
  tipografia: {
    estilo: string;
    descricao: string;
    sugestao: string;
  };
  resumo: string;
  temSvg: boolean;
  extraidoEm: string;
};

type CorBucket = { r: number; g: number; b: number; n: number };

function hexDe(c: { r: number; g: number; b: number }): string {
  const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`.toUpperCase();
}

function hsv(c: { r: number; g: number; b: number }): { h: number; s: number; v: number } {
  const r = c.r / 255, g = c.g / 255, b = c.b / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

function distancia(a: CorBucket, b: CorBucket): number {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}



async function bufferDaFonte(fonte: string): Promise<Buffer> {
  if (/^data:/i.test(fonte)) {
    const m = fonte.match(/^data:[^;]+;base64,(.+)$/s);
    if (!m?.[1]) throw new Error("data URL de imagem inválida");
    return Buffer.from(m[1], "base64");
  }
  const resposta = await fetch(fonte, { signal: AbortSignal.timeout(20_000) });
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
  return Buffer.from(await resposta.arrayBuffer());
}

function extrairCores(data: Buffer, info: { width: number; height: number }): {
  paleta: string[];
  primaria: string;
  secundaria: string | null;
  acento: string | null;
  neutra: string | null;
} {
  const buckets = new Map<string, CorBucket>();
  for (let i = 0; i + 3 < data.length; i += 4) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const a = data[i + 3] ?? 0;
    if (a < 80) continue;
    // Ignora fundo branco/near-white (logos recortados em JPEG/PNG).
    if (r > 245 && g > 245 && b > 245) continue;
    const key = `${r >> 4},${g >> 4},${b >> 4}`;
    const atual = buckets.get(key);
    if (atual) {
      atual.r += r;
      atual.g += g;
      atual.b += b;
      atual.n += 1;
    } else {
      buckets.set(key, { r, g, b, n: 1 });
    }
  }
  const candidatos = [...buckets.values()]
    .map((c) => ({ r: c.r / c.n, g: c.g / c.n, b: c.b / c.n, n: c.n }))
    .sort((a, b) => b.n - a.n);
  const selecionadas: CorBucket[] = [];
  for (const c of candidatos) {
    if (!selecionadas.some((s) => distancia(s, c) < 42)) selecionadas.push(c);
    if (selecionadas.length >= 5) break;
  }
  if (!selecionadas.length) selecionadas.push({ r: 17, g: 24, b: 39, n: 1 });

  const paleta = selecionadas.map(hexDe);
  const comSaturacao = selecionadas
    .map((c) => ({ c, n: c.n, ...hsv(c) }))
    .filter((x) => x.s >= 0.16)
    .sort((a, b) => b.n * (0.5 + b.s) - a.n * (0.5 + a.s));
  const primariaBucket = comSaturacao[0]?.c ?? selecionadas[0]!;
  const primaria = hexDe(primariaBucket);
  const acentoBucket = comSaturacao
    .map((x) => x.c)
    .find((c) => distancia(c, primariaBucket) > 55 && hsv(c).s >= 0.25) ?? null;
  const secundariaBucket = selecionadas.find(
    (c) => distancia(c, primariaBucket) > 55 && (!acentoBucket || distancia(c, acentoBucket) > 40),
  ) ?? null;
  const neutraBucket = selecionadas
    .map((c) => ({ c, n: c.n, ...hsv(c) }))
    .filter((x) => x.s < 0.16 && distancia(x.c, primariaBucket) > 40)
    .sort((a, b) => b.n - a.n)[0]?.c ?? null;
  return {
    paleta,
    primaria,
    secundaria: secundariaBucket ? hexDe(secundariaBucket) : null,
    acento: acentoBucket ? hexDe(acentoBucket) : null,
    neutra: neutraBucket ? hexDe(neutraBucket) : null,
  };
}

function analisarFormas(data: Buffer, info: { width: number; height: number }): {
  orientacao: "horizontal" | "vertical" | "quadrada";
  proporcao: number;
  cantos: "retos" | "arredondados";
} {
  const proporcao = info.height > 0 ? info.width / info.height : 1;
  const orientacao = proporcao > 1.6 ? "horizontal" : proporcao < 0.65 ? "vertical" : "quadrada";
  // Estima cantos pelo fundo do canto superior esquerdo vs. bounding box dos pixels diferentes do fundo.
  const w = info.width, h = info.height;
  const pixel = (x: number, y: number) => {
    const i = (Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))) * 4;
    return { r: data[i] ?? 0, g: data[i + 1] ?? 0, b: data[i + 2] ?? 0, a: data[i + 3] ?? 0 };
  };
  const fundo = pixel(0, 0);
  const ehFundo = (p: { r: number; g: number; b: number; a: number }) =>
    (fundo.a < 40 && p.a < 40) || (p.a > 40 && Math.hypot(p.r - fundo.r, p.g - fundo.g, p.b - fundo.b) < 34);
  let minX = w, minY = h, maxX = 0, maxY = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (ehFundo(pixel(x, y))) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (minX > maxX || minY > maxY) return { orientacao, proporcao: Number(proporcao.toFixed(2)), cantos: "retos" };
  let cantosFundo = 0;
  const cantos: Array<[number, number]> = [[minX, minY], [maxX, minY], [minX, maxY], [maxX, maxY]];
  for (const [x, y] of cantos) {
    if (ehFundo(pixel(x, y))) cantosFundo += 1;
  }
  return {
    orientacao,
    proporcao: Number(proporcao.toFixed(2)),
    cantos: cantosFundo >= 3 ? "arredondados" : "retos",
  };
}

async function analisarEstiloVisual(
  dataUrl: string,
  contexto: string,
  leadId: string | null,
): Promise<{ tipografia: string; tipografiaDescricao: string; formas: string; formasDescricao: string; resumo: string } | null> {
  try {
    const schema = z.object({
      tipografia: z.string().max(80),
      tipografiaDescricao: z.string().max(240),
      formas: z.string().max(80),
      formasDescricao: z.string().max(240),
      resumo: z.string().max(320),
    });
    return await chamarJson(
      "midia",
      schema,
      `Analise a identidade visual deste logo/símbolo do negócio "${contexto}". Descreva sem inventar cores:
- tipografia: estilo predominante (ex.: sans-serif geométrica, serifada editorial, display/manuscrita, mista) e descrição curta;
- formas: geometria predominante (ex.: geométrica, orgânica, arredondada, retangular, minimalista) e descrição curta;
- resumo: 1 frase objetiva sobre a personalidade visual.
Responda SOMENTE JSON: {"tipografia":"...","tipografiaDescricao":"...","formas":"...","formasDescricao":"...","resumo":"..."}.`,
      { leadId, imagemUrl: dataUrl, maxTokens: 400 },
    );
  } catch (erro) {
    log.warn("media.identidade_visao_falhou", { leadId, erro: erro instanceof Error ? erro.message : String(erro) });
    return null;
  }
}

/**
 * Extrai a identidade visual de um logo/símbolo: paleta dominante (sharp),
 * proporção/cantos e tipografia/forma (visão + fallback determinístico).
 * Retorna null quando a fonte não pode ser lida.
 */
export async function extrairIdentidadeVisual(
  fonte: string,
  contexto: string,
  leadId: string | null,
  svg: string | null = null,
  origem: "logo" | "simbolo" = "logo",
): Promise<IdentidadeVisual | null> {
  try {
    const buffer = await bufferDaFonte(fonte);
    const { data, info } = await sharp(buffer)
      .rotate()
      .resize({ width: 96, height: 96, fit: "inside", withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const cores = extrairCores(data, info);
    const formasBase = analisarFormas(data, info);
    const dataUrl = /^data:/i.test(fonte)
      ? fonte
      : `data:image/jpeg;base64,${(await sharp(buffer).resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 75 }).toBuffer()).toString("base64")}`;
    const visao = await analisarEstiloVisual(dataUrl, contexto, leadId);
    const fallbackTipografia = cores.paleta.length <= 2 ? "sans-serif limpa" : "sans-serif expressiva";
    const fallbackFormas = formasBase.cantos === "arredondados" ? "arredondada/orgânica" : "geométrica/retangular";
    return {
      origem,
      cores: {
        paleta: cores.paleta,
        primaria: cores.primaria,
        secundaria: cores.secundaria,
        acento: cores.acento,
        neutra: cores.neutra,
      },
      formas: {
        orientacao: formasBase.orientacao,
        proporcao: formasBase.proporcao,
        cantos: formasBase.cantos,
        estilo: visao?.formas?.trim() || fallbackFormas,
        descricao: visao?.formasDescricao?.trim() || `Marca ${formasBase.orientacao} com cantos ${formasBase.cantos}.`,
      },
      tipografia: {
        estilo: visao?.tipografia?.trim() || fallbackTipografia,
        descricao: visao?.tipografiaDescricao?.trim() || "Estilo tipográfico inferido das formas do logo.",
        sugestao: /serif/i.test(`${visao?.tipografia ?? ""} ${visao?.tipografiaDescricao ?? ""}`)
          ? "Georgia, 'Times New Roman', serif"
          : /manuscrit|script/i.test(`${visao?.tipografia ?? ""} ${visao?.tipografiaDescricao ?? ""}`)
            ? "system-ui, 'Segoe UI', sans-serif com destaque manuscrito apenas em detalhes"
            : "system-ui, 'Segoe UI', Arial, sans-serif",
      },
      resumo: visao?.resumo?.trim() || `Logo ${formasBase.orientacao} com cores ${cores.paleta.slice(0, 3).join(", ")}.`,
      temSvg: Boolean(svg),
      extraidoEm: new Date().toISOString(),
    };
  } catch (erro) {
    log.warn("media.identidade_falhou", { leadId, erro: erro instanceof Error ? erro.message : String(erro) });
    return null;
  }
}
