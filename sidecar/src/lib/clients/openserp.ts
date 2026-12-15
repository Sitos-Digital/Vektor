import { env } from "../env.js";
import { log } from "../logger.js";
import { classificarSite, ehRedeSocial, hostname, type StatusSiteProbe } from "./site-probe.js";

type ResultadoBusca = { url?: string; link?: string; href?: string };

function urlsDaResposta(json: unknown): string[] {
  const obj = json as Record<string, unknown>;
  const listas = [obj.results, obj.organic_results, obj.organic, obj.data].filter(Array.isArray) as ResultadoBusca[][];
  return listas.flat().map((r) => r.url ?? r.link ?? r.href ?? "").filter(Boolean);
}

export async function presencaDigital(dados: {
  nome: string;
  cidade: string | null;
  site: string | null;
}): Promise<{
  statusSite: StatusSiteProbe;
  dominioProprio: boolean;
  temMx: boolean;
  siteUrl: string | null;
  fonte: "lead" | "openserp" | "nenhuma";
}> {
  if (dados.site?.trim()) {
    const site = await classificarSite(dados.site);
    return { statusSite: site.status, dominioProprio: site.dominioProprio, temMx: site.temMx, siteUrl: dados.site, fonte: "lead" };
  }

  if (!env.openserpUrl) {
    return { statusSite: "nenhum", dominioProprio: false, temMx: false, siteUrl: null, fonte: "nenhuma" };
  }

  try {
    const url = new URL(env.openserpUrl);
    if (!/\/search\/?$/.test(url.pathname)) {
      url.pathname = `${url.pathname.replace(/\/+$/, "")}/search`;
    }
    url.searchParams.set("q", `${dados.nome} ${dados.cidade ?? ""}`.trim());
    url.searchParams.set("engine", "google");
    const headers: Record<string, string> = { accept: "application/json" };
    if (env.openserpApiKey) {
      headers["x-api-key"] = env.openserpApiKey;
      headers.authorization = `Bearer ${env.openserpApiKey}`;
    }
    const resposta = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
    if (!resposta.ok) throw new Error(`OpenSERP HTTP ${resposta.status}`);
    const urls = urlsDaResposta(await resposta.json());
    const candidato = urls.find((u) => {
      const host = hostname(u);
      return Boolean(host && !ehRedeSocial(u) && !/google\.|bing\.|duckduckgo\./i.test(host));
    });
    if (!candidato) {
      return { statusSite: "nenhum", dominioProprio: false, temMx: false, siteUrl: null, fonte: "openserp" };
    }
    const site = await classificarSite(candidato);
    return {
      statusSite: site.status,
      dominioProprio: site.dominioProprio,
      temMx: site.temMx,
      siteUrl: candidato,
      fonte: "openserp",
    };
  } catch (erro) {
    log.warn("openserp.falhou", { erro: erro instanceof Error ? erro.message : String(erro), nome: dados.nome });
    return { statusSite: "nenhum", dominioProprio: false, temMx: false, siteUrl: null, fonte: "nenhuma" };
  }
}
