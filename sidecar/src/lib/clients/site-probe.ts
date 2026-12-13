import { promises as dns } from "node:dns";

import { log } from "../logger.js";

export type StatusSiteProbe = "nenhum" | "social" | "parqueado" | "fora_do_ar" | "proprio_ativo";

const REDES_SOCIAIS = /(^|\.)(instagram\.com|facebook\.com|fb\.com|fb\.me|wa\.me|whatsapp\.com|linktr\.ee|linktree\.com|bio\.link|beacons\.ai|carrd\.co|taplink\.cc|lnk\.bio|tiktok\.com|youtube\.com|youtu\.be|ifood\.com\.br|anota\.ai|goomer\.app|booksy\.com|trinks\.com|canva\.site|sites\.google\.com|business\.site|wixsite\.com)$/i;
const PARQUEADO = /(domain|domínio).*(for sale|à venda)|sedo\.com|godaddy|parking|estacionado|this domain is parked|buy this domain/i;

export function hostname(url: string | null | undefined): string | null {
  if (!url?.trim()) return null;
  try {
    return new URL(/^[a-z]+:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return null;
  }
}

export function ehRedeSocial(url: string | null | undefined): boolean {
  const host = hostname(url);
  return Boolean(host && REDES_SOCIAIS.test(host));
}

export async function resolverMx(dominio: string): Promise<boolean> {
  try {
    const registros = await dns.resolveMx(dominio);
    return registros.length > 0;
  } catch {
    return false;
  }
}

export async function sondarSite(url: string, timeoutMs = 8_000): Promise<{ status: Exclude<StatusSiteProbe, "nenhum" | "social">; http: number | null; finalUrl: string | null }> {
  try {
    const resposta = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "user-agent": "Mozilla/5.0 (compatible; vektor/0.2)" },
    });
    const corpo = await resposta.text().catch(() => "");
    if (PARQUEADO.test(corpo.slice(0, 20_000))) {
      return { status: "parqueado", http: resposta.status, finalUrl: resposta.url };
    }
    if (resposta.status >= 400) {
      return { status: "fora_do_ar", http: resposta.status, finalUrl: resposta.url };
    }
    if (resposta.ok) {
      return { status: "proprio_ativo", http: resposta.status, finalUrl: resposta.url };
    }
    return { status: "fora_do_ar", http: resposta.status, finalUrl: resposta.url };
  } catch (erro) {
    log.debug("site.probe_falhou", { url, erro: erro instanceof Error ? erro.message : String(erro) });
    return { status: "fora_do_ar", http: null, finalUrl: null };
  }
}

export async function classificarSite(url: string | null | undefined): Promise<{ status: StatusSiteProbe; dominio: string | null; dominioProprio: boolean; temMx: boolean }> {
  const host = hostname(url);
  if (!host) return { status: "nenhum", dominio: null, dominioProprio: false, temMx: false };
  if (ehRedeSocial(url)) return { status: "social", dominio: host, dominioProprio: false, temMx: await resolverMx(host) };

  const probe = await sondarSite(`https://${host}`);
  return {
    status: probe.status,
    dominio: host,
    dominioProprio: true,
    temMx: await resolverMx(host),
  };
}
