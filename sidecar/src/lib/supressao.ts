import { createHash } from "node:crypto";

import { queryOne } from "./db.js";

/** Mesmas regras do Faro (`src/lib/supressao.ts`). */
export type TipoSupressao = "email" | "telefone" | "dominio";

export function normalizarNumero(bruto: string | null | undefined): string | null {
  let digitos = (bruto ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (/^\d{10,11}$/.test(digitos)) digitos = `55${digitos}`;
  return /^\d{11,15}$/.test(digitos) ? digitos : null;
}

export function normalizarSupressao(valor: string | null | undefined, tipo: TipoSupressao): string | null {
  const bruto = (valor ?? "").trim();
  if (!bruto) return null;
  if (tipo === "email") return bruto.toLowerCase();
  if (tipo === "telefone") return normalizarNumero(bruto);
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(bruto) ? bruto : `https://${bruto}`);
    return url.hostname.replace(/^www\./i, "").toLowerCase() || null;
  } catch {
    return null;
  }
}

export function hashSupressao(valor: string | null | undefined, tipo: TipoSupressao): string | null {
  const normalizado = normalizarSupressao(valor, tipo);
  return normalizado ? createHash("sha256").update(normalizado).digest("hex") : null;
}

/** Consulta `suppression_hashes` antes de qualquer toque (D23). */
export async function estaSuprimido(valores: Array<{ valor: string | null | undefined; tipo: TipoSupressao }>): Promise<boolean> {
  const hashes = valores.map((v) => hashSupressao(v.valor, v.tipo)).filter((h): h is string => Boolean(h));
  if (!hashes.length) return false;
  const row = await queryOne<{ existe: number }>(
    `select 1 as existe from suppression_hashes where hash_sha256 = any($1::text[]) limit 1`,
    [hashes],
  );
  return Boolean(row);
}
