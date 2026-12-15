import { randomUUID } from "node:crypto";

import { query } from "./db.js";

export type ReviewRow = {
  id: string;
  negocioId: string;
  autor: string;
  nota: number | null;
  texto: string;
  dataRelativa: string | null;
  criadoEm: Date;
};

let tabelaGarantida: Promise<void> | null = null;

function garantirTabela(): Promise<void> {
  tabelaGarantida ??= query(
    `create table if not exists lead_reviews (
       id text primary key,
       negocio_id text not null references "Negocio"(id) on delete cascade,
       autor text not null,
       nota int,
       texto text not null,
       data_relativa text,
       criado_em timestamptz not null default now(),
       unique (negocio_id, autor, texto)
     )`,
  ).then(() => undefined).catch((erro) => {
    tabelaGarantida = null;
    throw erro;
  });
  return tabelaGarantida;
}

export async function salvarReviews(
  negocioId: string,
  reviews: Array<{ autor: string; nota: number | null; texto: string; dataRelativa: string | null }>,
): Promise<number> {
  await garantirTabela();
  let salvas = 0;
  for (const r of reviews) {
    const autor = r.autor.trim().slice(0, 200);
    const texto = r.texto.trim().slice(0, 4_000);
    if (!autor || texto.length < 10) continue;
    const row = await query<{ id: string }>(
      `insert into lead_reviews (id, negocio_id, autor, nota, texto, data_relativa)
       values ($1,$2,$3,$4,$5,$6)
       on conflict (negocio_id, autor, texto) do nothing
       returning id`,
      [randomUUID(), negocioId, autor, r.nota, texto, r.dataRelativa?.trim().slice(0, 80) ?? null],
    );
    if (row.length) salvas += 1;
  }
  return salvas;
}

export async function reviewsDoNegocio(negocioId: string): Promise<ReviewRow[]> {
  try {
    await garantirTabela();
    return await query<ReviewRow>(
      `select id, negocio_id as "negocioId", autor, nota, texto,
              data_relativa as "dataRelativa", criado_em as "criadoEm"
       from lead_reviews
       where negocio_id = $1
       order by coalesce(nota, 0) desc, criado_em asc
       limit 8`,
      [negocioId],
    );
  } catch {
    return [];
  }
}
