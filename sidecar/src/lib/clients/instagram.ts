import { env } from "../env.js";
import { log } from "../logger.js";

type InstagramNode = { display_url?: string; thumbnail_src?: string };
type InstagramResposta = {
  graphql?: { user?: { edge_owner_to_timeline_media?: { edges?: Array<{ node?: InstagramNode }> } } };
  data?: { user?: { edge_owner_to_timeline_media?: { edges?: Array<{ node?: InstagramNode }> } } };
};

function perfil(handle: string): string {
  return handle.replace(/^@/, "").replace(/\/+$/, "").trim();
}

export async function fotosDoInstagram(handle: string | null, limite = 6): Promise<string[]> {
  if (!env.instagramAtivo || !handle?.trim()) return [];
  const usuario = perfil(handle);
  if (!usuario) return [];

  try {
    const resposta = await fetch(`https://www.instagram.com/${encodeURIComponent(usuario)}/?__a=1&__d=dis`, {
      headers: {
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36",
        accept: "application/json,text/plain,*/*",
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!resposta.ok) {
      log.debug("instagram.http", { usuario, status: resposta.status });
      return [];
    }
    const json = (await resposta.json()) as InstagramResposta;
    const edges = json.graphql?.user?.edge_owner_to_timeline_media?.edges
      ?? json.data?.user?.edge_owner_to_timeline_media?.edges
      ?? [];
    return edges
      .map((e) => e.node?.display_url ?? e.node?.thumbnail_src ?? "")
      .filter(Boolean)
      .slice(0, limite);
  } catch (erro) {
    log.debug("instagram.falhou", { usuario, erro: erro instanceof Error ? erro.message : String(erro) });
    return [];
  }
}
