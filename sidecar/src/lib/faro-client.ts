import { env, exigir } from "./env.js";
import { log } from "./logger.js";

export class FaroError extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string,
    mensagem: string,
    readonly detalhe?: unknown,
  ) {
    super(mensagem);
  }
}

export type NegocioApi = {
  id: string;
  nome: string;
  whatsapp: string | null;
  telefone: string | null;
  email: string | null;
  cidade: string | null;
  categoria: string | null;
  endereco: string | null;
  site: string | null;
  instagram: string | null;
  nota: number | null;
  avaliacoes: number | null;
  linkMaps: string | null;
  placeId: string | null;
  foto: string | null;
  etapa: string;
  subestado: string | null;
  score: number | null;
  scoreVersao: string | null;
  scoreDetalhe: string | null;
  observacoes: string | null;
  conversaPausada: boolean;
};

export type PreviaApi = {
  id: string;
  slug: string;
  negocioId: string;
  modeloId: string;
  status: string;
  linkPublico: string | null;
  expiraEm: string;
};

export type ModeloApi = {
  id: string;
  nome: string;
  slug: string;
  ativo: boolean;
};

export type RastroApi = {
  lugares?: Array<{
    placeId: string | null;
    nome: string;
    endereco: string | null;
    nota: number | null;
    totalAvaliacoes: number | null;
    site: string | null;
    telefone: string | null;
    linkMaps: string | null;
    categoria: string | null;
    latitude: number | null;
    longitude: number | null;
    novo?: boolean;
    negocioId?: string | null;
  }>;
  parcial?: boolean;
  adicionados?: unknown[];
};

export type NegocioPatch = Partial<Pick<NegocioApi,
  "nome" | "whatsapp" | "telefone" | "email" | "cidade" | "categoria" | "endereco" |
  "site" | "instagram" | "subestado" | "score" | "scoreVersao" | "scoreDetalhe" | "observacoes" | "conversaPausada"
>>;

type Resposta<T> = { ok: true } & T;

export class FaroClient {
  constructor(
    private readonly baseUrl = env.faroUrl,
    private readonly apiKey = env.faroApiKey,
  ) {}

  private async request<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
    const chave = exigir(this.apiKey, "FARO_API_KEY");
    let ultimo: unknown;
    for (let tentativa = 0; tentativa < 2; tentativa += 1) {
      try {
        const resposta = await fetch(`${this.baseUrl}${caminho}`, {
          method: metodo,
          headers: {
            authorization: `Bearer ${chave}`,
            "content-type": "application/json",
          },
          ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
          signal: AbortSignal.timeout(90_000),
        });
        const json = (await resposta.json().catch(() => ({}))) as { ok?: boolean; erro?: string; mensagem?: string } & T;
        if (!resposta.ok) {
          throw new FaroError(resposta.status, json.erro ?? "erro_faro", json.mensagem ?? `HTTP ${resposta.status}`, json);
        }
        return json;
      } catch (erro) {
        ultimo = erro;
        if (erro instanceof FaroError) throw erro;
        if (tentativa === 0) {
          log.warn("faro.retry", { metodo, caminho, erro: erro instanceof Error ? erro.message : String(erro) });
          await new Promise((resolve) => setTimeout(resolve, 700));
        }
      }
    }
    throw new FaroError(0, "faro_indisponivel", `Faro não respondeu em ${caminho}`, ultimo);
  }

  health(): Promise<Resposta<Record<string, unknown>>> {
    return this.request("GET", "/api/v1");
  }

  listarNegocios(params: { etapa?: string; q?: string; limite?: number } = {}): Promise<Resposta<{ negocios: NegocioApi[] }>> {
    const query = new URLSearchParams();
    if (params.etapa) query.set("etapa", params.etapa);
    if (params.q) query.set("q", params.q);
    if (params.limite) query.set("limite", String(params.limite));
    const sufixo = query.toString() ? `?${query.toString()}` : "";
    return this.request("GET", `/api/v1/negocios${sufixo}`);
  }

  obterNegocio(id: string): Promise<Resposta<{ negocio: NegocioApi; previas: PreviaApi[] }>> {
    return this.request("GET", `/api/v1/negocios/${encodeURIComponent(id)}`);
  }

  patchNegocio(id: string, dados: NegocioPatch): Promise<Resposta<{ negocio: NegocioApi }>> {
    return this.request("PATCH", `/api/v1/negocios/${encodeURIComponent(id)}`, dados);
  }

  moverEtapa(id: string, etapa: string, motivo?: string): Promise<Resposta<{ mudou: boolean; negocio: NegocioApi }>> {
    return this.request("POST", `/api/v1/negocios/${encodeURIComponent(id)}/etapa`, { etapa, ...(motivo ? { motivo } : {}) });
  }

  rastro(dados: {
    tipo?: string;
    nome?: string;
    cidade?: string;
    perto?: { lat: number; lng: number; raioKm: number };
    limite?: number;
    semSite?: boolean;
    adicionar?: boolean;
  }): Promise<Resposta<RastroApi>> {
    return this.request("POST", "/api/v1/rastro", dados);
  }

  listarModelos(): Promise<Resposta<{ modelos: ModeloApi[] }>> {
    return this.request("GET", "/api/v1/modelos");
  }

  criarModelo(dados: { nome: string; html: string; trocas: Array<{ de: string; para: string }> }): Promise<Resposta<{ modelo: ModeloApi }>> {
    return this.request("POST", "/api/v1/modelos", dados);
  }

  criarPrevia(dados: { negocioId: string; modeloId: string; valores: Record<string, string> }): Promise<Resposta<{ previa: PreviaApi; link: string }>> {
    return this.request("POST", "/api/v1/previas", dados);
  }

  listarPrevias(negocioId: string): Promise<Resposta<{ previas: PreviaApi[] }>> {
    return this.request("GET", `/api/v1/previas?negocioId=${encodeURIComponent(negocioId)}`);
  }

  patchPrevia(id: string, dados: { status?: string; publicar?: boolean }): Promise<Resposta<{ previa: PreviaApi; link: string | null }>> {
    return this.request("PATCH", `/api/v1/previas/${encodeURIComponent(id)}`, dados);
  }

  checarListaNegra(texto: string): Promise<Resposta<{ limpo?: boolean; achados?: unknown[] }>> {
    return this.request("POST", "/api/v1/lista-negra/checar", { texto });
  }

  sincronizarSkill(dados: { slug: string; nome: string; descricao: string; conteudo: string; referencias?: Array<{ nome: string; conteudo: string }> }): Promise<Resposta<{ skill: unknown }>> {
    return this.request("POST", "/api/v1/skills", { ...dados, origem: "api" });
  }

  listarTravas(): Promise<Resposta<{ travas: unknown }>> {
    return this.request("GET", "/api/v1/conversas/travas");
  }

  enviarWhatsApp(negocioId: string, texto: string): Promise<Resposta<{ enviada?: boolean; motivo?: string }>> {
    return this.request("POST", "/api/v1/conversas/enviar", { negocioId, texto });
  }

  enfileirarInstagram(dados: { negocioId: string; texto: string; printUrl?: string | null }): Promise<Resposta<{ item: { id: string } }>> {
    return this.request("POST", "/api/v1/fila-instagram", dados);
  }

  criarCobranca(dados: { negocioId: string; titulo: string; valor: number; provedor?: string; email?: string | null }): Promise<Resposta<{ cobranca: { id: string; urlPagamento: string | null } }>> {
    return this.request("POST", "/api/v1/cobrancas", dados);
  }
}

export const faro = new FaroClient();
