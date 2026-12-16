import { randomUUID } from "node:crypto";
import { Pool, type PoolClient, type QueryResultRow } from "pg";

import { env } from "./env.js";
import { log } from "./logger.js";

export type NegocioRow = {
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
  etapaEm: Date | null;
  criadoEm: Date;
  atualizadoEm: Date;
};

export type PreviaRow = {
  id: string;
  slug: string;
  negocioId: string;
  modeloId: string;
  status: string;
  linkPublico: string | null;
  expiraEm: Date;
  publicadaEm: Date | null;
};

export type TouchRow = {
  id: string;
  negocioId: string;
  canal: string;
  tentativaTipo: string;
  enviadoEm: Date | null;
  diaSemanaEnvio: number | null;
  horaEnvio: string | null;
  respondeuEm: Date | null;
  status: string;
  externoId: string | null;
  caixa: string | null;
  assunto: string | null;
  corpo: string | null;
  criadoEm: Date;
};

export type LeadMediaRow = {
  id: string;
  negocioId: string;
  origem: string;
  categoria: string;
  urlOriginal: string | null;
  svgOtimizado: string | null;
  identidade: string | null;
  confianca: number | null;
  aprovado: boolean;
};

export type CellRow = {
  id: string;
  nicho: string;
  regiao: string;
  alpha: number;
  beta: number;
  quarentenaAte: Date | null;
  ultimaColeta: Date | null;
};

export const pool = new Pool({
  connectionString: env.databaseUrl,
  max: 10,
  connectionTimeoutMillis: 5_000,
  idleTimeoutMillis: 30_000,
});

pool.on("error", (erro) => log.error("db.pool_error", { erro: erro.message }));

export async function query<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = [],
  client?: PoolClient,
): Promise<T[]> {
  const executor = client ?? pool;
  const resultado = await executor.query<T>(sql, params);
  return resultado.rows;
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = [],
  client?: PoolClient,
): Promise<T | null> {
  const rows = await query<T>(sql, params, client);
  return rows[0] ?? null;
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const resultado = await fn(client);
    await client.query("commit");
    return resultado;
  } catch (erro) {
    await client.query("rollback").catch(() => undefined);
    throw erro;
  } finally {
    client.release();
  }
}

export async function fecharBanco(): Promise<void> {
  await pool.end();
}

/** Enriquecimento: leads novos e os que voltaram para reavaliar há 30+ dias. */
export async function claimNovos(limite: number): Promise<NegocioRow[]> {
  return query<NegocioRow>(
    `with lote as (
       select id from "Negocio"
       where etapa = 'ENCONTRADO'
         and (subestado is null or subestado = 'novo'
              or (subestado = 'reavaliar' and "atualizadoEm" < now() - interval '30 days'))
       order by "atualizadoEm" asc
       limit $1
       for update skip locked
     )
     update "Negocio" n set subestado = 'enriquecendo', "atualizadoEm" = now()
     from lote where n.id = lote.id
     returning n.*`,
    [limite],
  );
}

export async function claimPorSubestado(subestado: string, novo: string, limite: number, etapas: string[] = []): Promise<NegocioRow[]> {
  const filtroEtapa = etapas.length ? `and etapa = any($4::text[])` : "";
  return query<NegocioRow>(
    `with lote as (
       select id from "Negocio"
       where subestado = $1 ${filtroEtapa}
       order by "atualizadoEm" asc
       limit $2
       for update skip locked
     )
     update "Negocio" n set subestado = $3, "atualizadoEm" = now()
     from lote where n.id = lote.id
     returning n.*`,
    etapas.length ? [subestado, limite, novo, etapas] : [subestado, limite, novo],
  );
}

export async function contarFila(): Promise<number> {
  const row = await queryOne<{ total: string }>(
    `select count(*)::text as total from "Negocio"
     where etapa in ('ENCONTRADO','PREVIA_PRONTA')
       and coalesce(subestado, 'novo') not in ('descartado','anonimizado','optout')`,
  );
  return Number(row?.total ?? 0);
}

export async function negociosPorIds(ids: string[]): Promise<NegocioRow[]> {
  if (!ids.length) return [];
  return query<NegocioRow>(`select * from "Negocio" where id = any($1::text[])`, [ids]);
}

export async function previaDoNegocio(negocioId: string): Promise<PreviaRow | null> {
  return queryOne<PreviaRow>(
    `select id, slug, "negocioId", "modeloId", status, "linkPublico", "expiraEm", "publicadaEm"
     from "Previa" where "negocioId" = $1 order by "criadoEm" desc limit 1`,
    [negocioId],
  );
}

export async function touchesDoNegocio(negocioId: string): Promise<TouchRow[]> {
  return query<TouchRow>(
    `select id, negocio_id as "negocioId", canal, tentativa_tipo as "tentativaTipo",
            enviado_em as "enviadoEm", dia_semana_envio as "diaSemanaEnvio", hora_envio as "horaEnvio",
            respondeu_em as "respondeuEm", status, externo_id as "externoId", caixa, assunto, corpo,
            criado_em as "criadoEm"
     from outreach_touches where negocio_id = $1 order by criado_em asc`,
    [negocioId],
  );
}

export async function touchPorExternoId(externoId: string): Promise<TouchRow | null> {
  return queryOne<TouchRow>(
    `select id, negocio_id as "negocioId", canal, tentativa_tipo as "tentativaTipo",
            enviado_em as "enviadoEm", dia_semana_envio as "diaSemanaEnvio", hora_envio as "horaEnvio",
            respondeu_em as "respondeuEm", status, externo_id as "externoId", caixa, assunto, corpo,
            criado_em as "criadoEm"
     from outreach_touches where externo_id = $1 limit 1`,
    [externoId],
  );
}

export async function inserirTouch(dados: {
  negocioId: string;
  canal: string;
  tentativaTipo: string;
  enviadoEm?: Date | null;
  diaSemanaEnvio?: number | null;
  horaEnvio?: string | null;
  respondeuEm?: Date | null;
  status?: string;
  externoId?: string | null;
  caixa?: string | null;
  assunto?: string | null;
  corpo?: string | null;
}): Promise<TouchRow | null> {
  return queryOne<TouchRow>(
    `insert into outreach_touches
      (id, negocio_id, canal, tentativa_tipo, enviado_em, dia_semana_envio, hora_envio,
       respondeu_em, status, externo_id, caixa, assunto, corpo)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     on conflict (externo_id) do nothing
     returning id, negocio_id as "negocioId", canal, tentativa_tipo as "tentativaTipo",
               enviado_em as "enviadoEm", dia_semana_envio as "diaSemanaEnvio", hora_envio as "horaEnvio",
               respondeu_em as "respondeuEm", status, externo_id as "externoId", caixa, assunto, corpo,
               criado_em as "criadoEm"`,
    [
      randomUUID(), dados.negocioId, dados.canal, dados.tentativaTipo, dados.enviadoEm ?? null,
      dados.diaSemanaEnvio ?? null, dados.horaEnvio ?? null, dados.respondeuEm ?? null,
      dados.status ?? "enviado", dados.externoId ?? null, dados.caixa ?? null,
      dados.assunto ?? null, dados.corpo ?? null,
    ],
  );
}

export async function atualizarTouch(
  id: string,
  dados: { status?: string; respondeuEm?: Date | null; motivo?: string | null },
): Promise<void> {
  await query(
    `update outreach_touches set status = coalesce($2, status),
       respondeu_em = coalesce($3, respondeu_em), motivo = coalesce($4, motivo)
     where id = $1`,
    [id, dados.status ?? null, dados.respondeuEm ?? null, dados.motivo ?? null],
  );
}

export async function mediaDoNegocio(negocioId: string): Promise<LeadMediaRow[]> {
  return query<LeadMediaRow>(
    `select id, negocio_id as "negocioId", origem, categoria, url_original as "urlOriginal",
            svg_otimizado as "svgOtimizado", identidade, confianca, aprovado
     from lead_media where negocio_id = $1 order by criado_em asc`,
    [negocioId],
  );
}

export async function atualizarIdentidadeMedia(id: string, identidade: string): Promise<void> {
  await query(`update lead_media set identidade = $2 where id = $1`, [id, identidade]);
}

export async function inserirMedia(dados: {
  negocioId: string;
  origem: string;
  categoria: string;
  urlOriginal: string;
  svgOtimizado?: string | null;
  identidade?: string | null;
  confianca?: number | null;
  aprovado?: boolean;
}): Promise<void> {
  await query(
    `insert into lead_media (id, negocio_id, origem, categoria, url_original, svg_otimizado, identidade, confianca, aprovado)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [randomUUID(), dados.negocioId, dados.origem, dados.categoria, dados.urlOriginal, dados.svgOtimizado ?? null, dados.identidade ?? null, dados.confianca ?? null, dados.aprovado ?? true],
  );
}

export async function celulas(): Promise<CellRow[]> {
  return query<CellRow>(
    `select id, nicho, regiao, alpha, beta, quarentena_ate as "quarentenaAte", ultima_coleta as "ultimaColeta"
     from thompson_cells where quarentena_ate is null or quarentena_ate <= now()`,
  );
}

export async function criarCelula(nicho: string, regiao: string): Promise<CellRow> {
  const row = await queryOne<CellRow>(
    `insert into thompson_cells (id, nicho, regiao, atualizado_em) values ($1,$2,$3,now())
     on conflict (nicho, regiao) do update set nicho = excluded.nicho, atualizado_em = now()
     returning id, nicho, regiao, alpha, beta, quarentena_ate as "quarentenaAte", ultima_coleta as "ultimaColeta"`,
    [randomUUID(), nicho, regiao],
  );
  if (!row) throw new Error("Não foi possível criar a célula Thompson.");
  return row;
}

export async function atualizarCelula(id: string, dados: { quarentenaAte?: Date | null; ultimaColeta?: Date | null; alpha?: number; beta?: number }): Promise<void> {
  await query(
    `update thompson_cells set
       quarentena_ate = coalesce($2, quarentena_ate),
       ultima_coleta = coalesce($3, ultima_coleta),
       alpha = coalesce($4, alpha), beta = coalesce($5, beta),
       atualizado_em = now()
     where id = $1`,
    [id, dados.quarentenaAte ?? null, dados.ultimaColeta ?? null, dados.alpha ?? null, dados.beta ?? null],
  );
}

export async function contadorAdicionar(chave: string, delta = 1): Promise<number> {
  const row = await queryOne<{ valor: number }>(
    `insert into sidecar_counters (chave, valor, atualizado_em) values ($1, $2, now())
     on conflict (chave) do update set valor = sidecar_counters.valor + $2, atualizado_em = now()
     returning valor`,
    [chave, delta],
  );
  return row?.valor ?? 0;
}

export async function contadorDefinir(chave: string, valor: number): Promise<void> {
  await query(
    `insert into sidecar_counters (chave, valor, atualizado_em) values ($1, $2, now())
     on conflict (chave) do update set valor = $2, atualizado_em = now()`,
    [chave, valor],
  );
}

export async function contadorLer(chave: string): Promise<number> {
  const row = await queryOne<{ valor: number }>(`select valor from sidecar_counters where chave = $1`, [chave]);
  return row?.valor ?? 0;
}
