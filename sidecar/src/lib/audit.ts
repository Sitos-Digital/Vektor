import { chromium } from "playwright";
import sharp from "sharp";
import { z } from "zod";

import { adquirirLockChromium } from "./chromium-lock.js";
import { env } from "./env.js";
import { chamarJson } from "./llm.js";
import { log } from "./logger.js";

export type Auditoria = { aprovado: boolean; defeitos: string[] };

function viewport(tamanho: string): { width: number; height: number } {
  const [largura, altura] = tamanho.split("x").map(Number);
  return { width: largura || 1440, height: altura || 900 };
}

/**
 * Auditoria visual com um único Chromium na VPS: adquire o advisory lock
 * compartilhado com o rastro, tira screenshots desktop/mobile e pede a
 * decisão ao Vision (GPT 6 Luna → Gemini).
 */
export async function auditarPrevia(url: string, leadId: string | null): Promise<Auditoria> {
  if (!env.databaseUrl) throw new Error("DATABASE_URL ausente para o lock do Chromium.");
  const lock = await adquirirLockChromium(env.databaseUrl, env.chromiumLockTimeoutMs);
  let navegador: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  try {
    navegador = await chromium.launch({
      headless: true,
      ...(env.chromiumExecutablePath ? { executablePath: env.chromiumExecutablePath } : {}),
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });

    const capturas: string[] = [];
    for (const tamanho of [env.siteAuditDesktop, env.siteAuditMobile]) {
      const contexto = await navegador.newContext({ viewport: viewport(tamanho), locale: "pt-BR" });
      const pagina = await contexto.newPage();
      const erros: string[] = [];
      pagina.on("pageerror", (e) => erros.push(e.message));
      await pagina.goto(url, { waitUntil: "networkidle", timeout: 45_000 });
      const altura = Number(await pagina.evaluate("document.body.scrollHeight")) || 0;
      for (let y = 0; y < altura; y += 600) {
        await pagina.mouse.wheel(0, 600);
        await pagina.waitForTimeout(60);
      }
      await pagina.evaluate("window.scrollTo(0, 0)");
      await pagina.waitForTimeout(400);
      const png = await pagina.screenshot({ fullPage: true, type: "png" });
      const reduzida = await sharp(png).resize({ width: 1_200, withoutEnlargement: true }).jpeg({ quality: 72 }).toBuffer();
      capturas.push(`data:image/jpeg;base64,${reduzida.toString("base64")}`);
      if (erros.length) capturas.push(`ERROS_JS:${erros.join(" | ")}`);
      await contexto.close();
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
    return resultado;
  } catch (erro) {
    log.error("auditoria.falhou", { leadId, erro: erro instanceof Error ? erro.message : String(erro) });
    throw erro;
  } finally {
    await navegador?.close().catch(() => undefined);
    await lock.release();
  }
}
