import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import sharp from "sharp";

import { env } from "../env.js";
import { log } from "../logger.js";

const executar = promisify(execFile);

async function baixarImagem(url: string): Promise<Buffer> {
  const resposta = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
  return Buffer.from(await resposta.arrayBuffer());
}

/**
 * Vetoriza logo/símbolo: imagem → PGM → potrace → svgo (opcional).
 * Desligado por padrão (VECTORIZE_ENABLED=0); falha vira null e o layout usa
 * o monograma, nunca um placeholder quebrado.
 */
export async function vetorizarImagem(url: string): Promise<string | null> {
  if (!env.vectorizeAtivo) return null;
  const pasta = await fs.mkdtemp(path.join(os.tmpdir(), "vektor-svg-"));
  const pgm = path.join(pasta, "entrada.pgm");
  const svg = path.join(pasta, "saida.svg");
  try {
    const buffer = await baixarImagem(url);
    const { data, info } = await sharp(buffer)
      .flatten({ background: "#ffffff" })
      .grayscale()
      .normalize()
      .threshold(180)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const cabecalho = Buffer.from(`P5\n${info.width} ${info.height}\n255\n`, "ascii");
    await fs.writeFile(pgm, Buffer.concat([cabecalho, data]));
    await executar(env.potraceBin, ["--svg", "--output", svg, pgm], { timeout: 30_000 });
    let conteudo = await fs.readFile(svg, "utf8");

    try {
      const otimizado = await executar(env.svgoBin, ["--input", "-", "--output", "-"], {
        timeout: 20_000,
        maxBuffer: 5 * 1024 * 1024,
      });
      if (otimizado.stdout.trim()) conteudo = otimizado.stdout;
    } catch {
      log.debug("svg.svgo_indisponivel", { bin: env.svgoBin });
    }

    return conteudo.slice(0, 2_000_000);
  } catch (erro) {
    log.warn("svg.vectorize_falhou", { erro: erro instanceof Error ? erro.message : String(erro) });
    return null;
  } finally {
    await fs.rm(pasta, { recursive: true, force: true }).catch(() => undefined);
  }
}
