import { contadorAdicionar, contadorLer } from "../db.js";
import { env } from "../env.js";
import { log } from "../logger.js";
import { hostname } from "./site-probe.js";

const BASE = "https://api.apollo.io/api/v1";

export type ApolloResultado = { email: string | null; status: string | null; fonte: "apollo" };

function chaveDoMes(): string {
  return `apollo:${new Date().toISOString().slice(0, 7)}`;
}

export async function creditosApolloUsados(): Promise<number> {
  return contadorLer(chaveDoMes());
}

export async function buscarEmailApollo(dados: {
  nome: string;
  empresa: string;
  site: string | null;
  cidade: string | null;
}): Promise<ApolloResultado | null> {
  if (!env.apolloApiKey) return null;

  const chave = chaveDoMes();
  if ((await creditosApolloUsados()) >= env.apolloLimiteMes) {
    log.warn("apollo.limite_mensal", { limite: env.apolloLimiteMes });
    return null;
  }
  const usado = await contadorAdicionar(chave, 1);
  if (usado > env.apolloLimiteMes) return null;

  const dominio = hostname(dados.site);
  const [primeiro, ...resto] = dados.nome.split(/\s+/);
  try {
    const resposta = await fetch(`${BASE}/people/match`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": env.apolloApiKey,
        "cache-control": "no-cache",
      },
      body: JSON.stringify({
        name: dados.nome,
        first_name: primeiro,
        last_name: resto.join(" ") || undefined,
        organization_name: dados.empresa,
        domain: dominio ?? undefined,
        reveal_personal_emails: false,
        reveal_phone_number: false,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!resposta.ok) {
      log.warn("apollo.http", { status: resposta.status });
      return null;
    }
    const json = (await resposta.json()) as {
      person?: { email?: string | null; email_status?: string | null };
      contact?: { email?: string | null; email_status?: string | null };
    };
    const pessoa = json.person ?? json.contact;
    const email = pessoa?.email?.trim().toLowerCase() || null;
    if (!email) return null;
    return { email, status: pessoa?.email_status ?? null, fonte: "apollo" };
  } catch (erro) {
    log.warn("apollo.falhou", { erro: erro instanceof Error ? erro.message : String(erro) });
    return null;
  }
}
