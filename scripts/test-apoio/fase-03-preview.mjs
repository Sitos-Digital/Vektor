import { chromium } from "playwright";

import { adquirirLockChromium } from "./dist/lib/chromium-lock.js";

let url = process.env.PREVIEW_URL;
try {
  const u = new URL(url);
  if (["127.0.0.1", "localhost"].includes(u.hostname) && process.env.FARO_URL) {
    const f = new URL(process.env.FARO_URL);
    if (f.hostname !== u.hostname) {
      u.protocol = f.protocol;
      u.host = f.host;
      url = u.toString();
    }
  }
} catch {
  /* deixa falhar na navegação */
}
const lock = await adquirirLockChromium(process.env.DATABASE_URL, 60_000);
let browser;

try {
  const opcoes = { headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] };
  if (process.env.CHROMIUM_EXECUTABLE_PATH) opcoes.executablePath = process.env.CHROMIUM_EXECUTABLE_PATH;
  browser = await chromium.launch(opcoes);

  for (const [nome, viewport] of [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 375, height: 812 }]]) {
    const contexto = await browser.newContext({ viewport, locale: "pt-BR" });
    const pagina = await contexto.newPage();
    const resposta = await pagina.goto(url, { waitUntil: "networkidle", timeout: 45_000 });
    if (!resposta || resposta.status() >= 400) throw new Error(`${nome}: HTTP ${resposta?.status()}`);

    const medidas = await pagina.evaluate(() => ({
      doc: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      inner: window.innerWidth,
    }));
    const maior = Math.max(medidas.doc, medidas.body);
    if (maior > medidas.inner + 2) throw new Error(`${nome}: overflow horizontal ${maior} > ${medidas.inner}`);

    if (nome === "desktop") {
      await pagina.evaluate(() => {
        const alvo = document.querySelector("a[href]") || document.body;
        const caixa = alvo.getBoundingClientRect();
        alvo.addEventListener("click", (evento) => evento.preventDefault(), { capture: true, once: true });
        alvo.dispatchEvent(new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          clientX: caixa.left + Math.min(caixa.width / 2, 20),
          clientY: caixa.top + Math.min(caixa.height / 2, 12),
        }));
      });
      await pagina.waitForTimeout(700);
    }
    await contexto.close();
  }

  console.log("ok");
} finally {
  await browser?.close().catch(() => undefined);
  await lock.release();
}
