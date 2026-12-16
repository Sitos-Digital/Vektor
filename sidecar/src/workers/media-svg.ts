import {
  atualizarIdentidadeMedia,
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
import { extrairDoGoogleMaps } from "../lib/clients/google-maps-playwright.js";
import { extrairIdentidadeVisual } from "../lib/clients/visual-identity.js";
import { reviewsDoNegocio, salvarReviews } from "../lib/reviews.js";

async function coletar(negocio: NegocioRow): Promise<Record<string, unknown>> {
  const existentes = await mediaDoNegocio(negocio.id);
  const reviewsExistentes = await reviewsDoNegocio(negocio.id);

  let fotosMaps: string[] = [];
  if (negocio.linkMaps && (existentes.length === 0 || reviewsExistentes.length === 0)) {
    try {
      const extraido = await extrairDoGoogleMaps(negocio.linkMaps);
      const salvas = extraido.reviews.length ? await salvarReviews(negocio.id, extraido.reviews) : 0;
      fotosMaps = extraido.fotos;
      log.info("maps.extraido", {
        leadId: negocio.id,
        avaliacoes: extraido.reviews.length,
        salvas,
        fotos: fotosMaps.length,
      });
    } catch (erro) {
      log.warn("maps.extraido_falhou", { leadId: negocio.id, erro: erro instanceof Error ? erro.message : String(erro) });
    }
  }

  if (existentes.length) {
    // Backfill: logos/símbolos antigos ainda sem identidade visual extraída.
    for (const m of existentes) {
      if (!["logo", "simbolo"].includes(m.categoria) || !m.aprovado || m.identidade || !m.urlOriginal) continue;
      const idv = await extrairIdentidadeVisual(
        m.urlOriginal,
        `${negocio.nome}, ${negocio.categoria ?? "negócio local"}`,
        negocio.id,
        m.svgOtimizado,
        m.categoria === "simbolo" ? "simbolo" : "logo",
      );
      if (!idv) continue;
      await atualizarIdentidadeMedia(m.id, JSON.stringify(idv)).catch(() => undefined);
      log.info("media.identidade_visual", { leadId: negocio.id, mediaId: m.id, cores: idv.cores.paleta, formas: idv.formas.estilo, tipografia: idv.tipografia.estilo });
    }
    await faro.patchNegocio(negocio.id, { subestado: "midia_pronta" });
    return { leadId: negocio.id, pulou: "midia_ja_coletada", total: existentes.length, fotosMaps: fotosMaps.length };
  }
  const urlsExistentes = new Set(existentes.map((m) => m.urlOriginal).filter(Boolean));

  const urls: Array<{ url: string; origem: "places" | "instagram" | "google_maps" }> = [];
  const adicionar = (url: string | null | undefined, origem: "places" | "instagram" | "google_maps") => {
    if (!url?.trim()) return;
    if (urls.some((u) => u.url === url)) return;
    urls.push({ url, origem });
  };
  adicionar(negocio.foto, "places");
  for (const url of await fotosDoPlaces(negocio.placeId, 8)) adicionar(url, "places");
  for (const url of fotosMaps) adicionar(url, "google_maps");
  for (const url of await fotosDoInstagram(negocio.instagram, 6)) adicionar(url, "instagram");

  let inseridas = 0;
  let vetorizadas = 0;
  for (const { url, origem } of urls.filter((u) => !urlsExistentes.has(u.url)).slice(0, env.midiaMaxImagens)) {
    try {
      // A imagem vira data URL para a classificação visual; URLs públicas
      // (Instagram e Google Maps via Playwright) podem ir direto para a prévia.
      const dataUrl = await imagemParaLlm(url);
      const classificacao = await classificarImagem(dataUrl, `${negocio.nome}, ${negocio.categoria ?? "negócio local"}`, negocio.id);
      let svg: string | null = null;
      let identidade: string | null = null;
      if (classificacao.categoria === "logo" || classificacao.categoria === "simbolo") {
        svg = await vetorizarImagem(url);
        if (svg) vetorizadas += 1;
        const idv = await extrairIdentidadeVisual(
          dataUrl,
          `${negocio.nome}, ${negocio.categoria ?? "negócio local"}`,
          negocio.id,
          svg,
          classificacao.categoria === "simbolo" ? "simbolo" : "logo",
        );
        if (idv) {
          identidade = JSON.stringify(idv);
          log.info("media.identidade_visual", { leadId: negocio.id, cores: idv.cores.paleta, formas: idv.formas.estilo, tipografia: idv.tipografia.estilo });
        }
      }
      const urlParaSalvar = (origem === "instagram" || origem === "google_maps") && /^https?:\/\//i.test(url) ? url : dataUrl;
      await inserirMedia({
        negocioId: negocio.id,
        origem,
        categoria: classificacao.categoria,
        urlOriginal: urlParaSalvar,
        svgOtimizado: svg,
        identidade,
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
