import { chromium } from "playwright";

import { adquirirLockChromium } from "../chromium-lock.js";
import { env } from "../env.js";

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export type ReviewExtraida = {
  autor: string;
  nota: number | null;
  texto: string;
  dataRelativa: string | null;
};

export type MapsExtraido = {
  fotos: string[];
  reviews: ReviewExtraida[];
};

function urlsDeFotos(valor: unknown, destino: Set<string>): void {
  if (typeof valor === "string") {
    if (!/^https:\/\/lh\d+\.googleusercontent\.com\//i.test(valor)) return;
    if (/\/a-?\//i.test(valor) || /=w\d{2,3}-h\d{2,3}-p-/.test(valor)) return;
    const base = valor.replace(/=[^=]*$/, "");
    destino.add(`${base}=w1200-h900-k-no`);
    return;
  }
  if (Array.isArray(valor)) {
    for (const item of valor) urlsDeFotos(item, destino);
    return;
  }
  if (valor && typeof valor === "object") {
    for (const item of Object.values(valor as Record<string, unknown>)) urlsDeFotos(item, destino);
  }
}

/**
 * Abre o perfil do Google Maps com Playwright e extrai avaliações reais e
 * fotos públicas do negócio. Usa o mesmo lock global de Chromium do rastro.
 */
export async function extrairDoGoogleMaps(linkMaps: string): Promise<MapsExtraido> {
  if (!env.databaseUrl) return { fotos: [], reviews: [] };
  const lock = await adquirirLockChromium(env.databaseUrl, env.chromiumLockTimeoutMs);
  let navegador: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  try {
    navegador = await chromium.launch({
      headless: true,
      ...(env.chromiumExecutablePath ? { executablePath: env.chromiumExecutablePath } : {}),
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-blink-features=AutomationControlled"],
    });
    const contexto = await navegador.newContext({
      viewport: { width: 1400, height: 1000 },
      locale: "pt-BR",
      userAgent: UA,
    });
    const pagina = await contexto.newPage();

    let placeJson: unknown = null;
    pagina.on("response", (resposta) => {
      if (placeJson) return;
      if (!/\/maps\/preview\/place/i.test(resposta.url())) return;
      void resposta.text().then((texto) => {
        try {
          placeJson = JSON.parse(texto.replace(/^\)\]\}'?\n?/, ""));
        } catch {
          /* resposta não-JSON */
        }
      }).catch(() => undefined);
    });

    const url = new URL(linkMaps);
    url.searchParams.set("hl", "pt-BR");
    url.searchParams.set("gl", "BR");
    await pagina.goto(url.toString(), { waitUntil: "domcontentloaded", timeout: 60_000 });
    await pagina.waitForTimeout(1_500);

    const aceitar = pagina.locator("button", { hasText: /Aceitar tudo|Accept all|Alle akzeptieren/i }).first();
    if (await aceitar.count()) {
      await aceitar.click().catch(() => undefined);
      await pagina.waitForTimeout(4_000);
    }
    await pagina.waitForTimeout(2_500);

    const cards = pagina.locator("div.jftiEf");
    const totalCards = Math.min(await cards.count(), 8);
    for (let i = 0; i < totalCards; i += 1) {
      const mais = cards.nth(i).locator("button").filter({ hasText: /^Mais$/ }).first();
      if (await mais.count()) await mais.click({ timeout: 1_000 }).catch(() => undefined);
    }
    if (totalCards) await pagina.waitForTimeout(500);

    const reviews = await pagina.$$eval("div.jftiEf", (els) =>
      els.slice(0, 8).map((el) => {
        const q = (sel: string) => el.querySelector(sel)?.textContent?.trim() ?? "";
        const rating = el.querySelector("[role=img][aria-label]")?.getAttribute("aria-label") ?? "";
        const numero = rating.match(/(\d+(?:[.,]\d+)?)/)?.[1]?.replace(",", ".");
        const texto = (q(".MyEned") || q(".wiI7pd")).replace(/\s*…\s*Mais\s*$/i, "").trim();
        return {
          autor: q(".d4r55"),
          nota: numero ? Number(numero) : null,
          texto,
          dataRelativa: q(".rsqaWe") || q(".xR8aMb") || null,
        };
      }),
    );

    const fotos = new Set<string>();
    urlsDeFotos(placeJson, fotos);
    const domImgs = await pagina.$$eval("img", (els) => els.map((e) => e.src).filter(Boolean));
    for (const src of domImgs) urlsDeFotos(src, fotos);

    const ordenadas = [...fotos].sort((a, b) => Number(/grass-cs/.test(a)) - Number(/grass-cs/.test(b)));
    return {
      fotos: ordenadas.slice(0, env.midiaMaxImagens),
      reviews: reviews.filter((r) => r.autor && r.texto.length >= 10),
    };
  } finally {
    await navegador?.close().catch(() => undefined);
    await lock.release();
  }
}
