import {
  claimPorSubestado,
  inserirMedia,
  mediaDoNegocio,
  type NegocioRow,
} from "../lib/db.js";
import { env } from "../lib/env.js";
import { faro } from "../lib/faro-client.js";
import { log } from "../lib/logger.js";
import { classificarImagem } from "../lib/llm.js";
import { fotosDoInstagram } from "../lib/clients/instagram.js";
import { imagemParaLlm } from "../lib/clients/image.js";
import { fotosDoPlaces } from "../lib/clients/places.js";
import { vetorizarImagem } from "../lib/clients/vectorize.js";

async function coletar(negocio: NegocioRow): Promise<Record<string, unknown>> {
  const existentes = await mediaDoNegocio(negocio.id);
  if (existentes.length) {
    await faro.patchNegocio(negocio.id, { subestado: "midia_pronta" });
    return { leadId: negocio.id, pulou: "midia_ja_coletada", total: existentes.length };
  }
  const urlsExistentes = new Set(existentes.map((m) => m.urlOriginal).filter(Boolean));

  const urls = new Set<string>();
  if (negocio.foto) urls.add(negocio.foto);
  for (const url of await fotosDoPlaces(negocio.placeId, 8)) urls.add(url);
  for (const url of await fotosDoInstagram(negocio.instagram, 6)) urls.add(url);

  let inseridas = 0;
  let vetorizadas = 0;
  for (const url of [...urls].filter((u) => !urlsExistentes.has(u)).slice(0, env.midiaMaxImagens)) {
    try {
      // A imagem vira data URL: a prévia não depende de URL externa nem expõe
      // a chave do Places no HTML público.
      const dataUrl = await imagemParaLlm(url);
      const classificacao = await classificarImagem(dataUrl, `${negocio.nome}, ${negocio.categoria ?? "negócio local"}`, negocio.id);
      let svg: string | null = null;
      if (classificacao.categoria === "logo" || classificacao.categoria === "simbolo") {
        svg = await vetorizarImagem(url);
        if (svg) vetorizadas += 1;
      }
      const origem = url.includes("instagram") ? "instagram" : "places";
      // Places exige key na URL; guardamos a versão local (data URL) e o site
      // builder não a usa. Instagram é URL pública e pode ir para a prévia.
      const urlParaSalvar = origem === "instagram" && /^https?:\/\//i.test(url) ? url : dataUrl;
      await inserirMedia({
        negocioId: negocio.id,
        origem,
        categoria: classificacao.categoria,
        urlOriginal: urlParaSalvar,
        svgOtimizado: svg,
        confianca: classificacao.confianca,
        aprovado: classificacao.categoria !== "pessoas",
      });
      inseridas += 1;
    } catch (erro) {
      log.warn("media.classificacao_falhou", { leadId: negocio.id, erro: erro instanceof Error ? erro.message : String(erro) });
    }
  }

  await faro.patchNegocio(negocio.id, { subestado: "midia_pronta" });
  log.info("media.pronta", { leadId: negocio.id, inseridas, vetorizadas, total: existentes.length + inseridas });
  return { leadId: negocio.id, inseridas, vetorizadas };
}

export async function runMediaSvg(): Promise<Record<string, unknown>> {
  if (env.dryRun) return { worker: "media", modo: "dry-run" };
  const leads = await claimPorSubestado("qualificado", "midia", env.workerConcorrencia, ["ENCONTRADO"]);
  const resultados: Record<string, unknown>[] = [];
  for (const lead of leads) {
    try {
      resultados.push(await coletar(lead));
    } catch (erro) {
      log.error("media.falhou", { leadId: lead.id, erro: erro instanceof Error ? erro.message : String(erro) });
      await faro.patchNegocio(lead.id, { subestado: "reavaliar" }).catch(() => undefined);
    }
  }
  return { worker: "media", processados: leads.length, resultados };
}
