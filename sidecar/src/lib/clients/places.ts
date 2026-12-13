import { env } from "../env.js";
import { log } from "../logger.js";

type PlacesDetalhe = {
  result?: {
    photos?: Array<{ photo_reference: string }>;
  };
  status?: string;
  error_message?: string;
};

export async function fotosDoPlaces(placeId: string | null, limite = 8): Promise<string[]> {
  if (!env.placesApiKey || !placeId) return [];
  try {
    const url = new URL("https://maps.googleapis.com/maps/api/place/details/json");
    url.searchParams.set("place_id", placeId);
    url.searchParams.set("fields", "photos");
    url.searchParams.set("key", env.placesApiKey);
    const resposta = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    const json = (await resposta.json()) as PlacesDetalhe;
    if (!resposta.ok || json.status !== "OK") {
      if (json.error_message) log.warn("places.detalhe", { status: json.status, erro: json.error_message });
      return [];
    }
    return (json.result?.photos ?? []).slice(0, limite).map((foto) => {
      const imagem = new URL("https://maps.googleapis.com/maps/api/place/photo");
      imagem.searchParams.set("maxwidth", "1600");
      imagem.searchParams.set("photo_reference", foto.photo_reference);
      imagem.searchParams.set("key", env.placesApiKey);
      return imagem.toString();
    });
  } catch (erro) {
    log.warn("places.falhou", { erro: erro instanceof Error ? erro.message : String(erro) });
    return [];
  }
}
