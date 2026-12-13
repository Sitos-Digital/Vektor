import sharp from "sharp";

/** Baixa e reduz a imagem no nosso processo; o LLM recebe data URL, sem a URL original nem chaves. */
export async function imagemParaLlm(url: string): Promise<string> {
  const resposta = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!resposta.ok) throw new Error(`imagem HTTP ${resposta.status}`);
  const buffer = Buffer.from(await resposta.arrayBuffer());
  const reduzida = await sharp(buffer)
    .resize({ width: 1_024, height: 1_024, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 75 })
    .toBuffer();
  return `data:image/jpeg;base64,${reduzida.toString("base64")}`;
}
