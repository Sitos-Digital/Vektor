import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Token do link público de opt-out (D40), igual ao do Faro
 * (`src/lib/optout.ts`): `<negocioId>.<hmac>` com APP_SECRET.
 */
export function assinarOptOut(negocioId: string, appSecret = process.env.APP_SECRET?.trim() ?? ""): string {
  if (!appSecret) throw new Error("APP_SECRET ausente: não é possível assinar o opt-out.");
  const assinatura = createHmac("sha256", appSecret).update(`optout:${negocioId}`).digest("base64url").slice(0, 32);
  return `${negocioId}.${assinatura}`;
}

export function verificarOptOut(token: string, appSecret = process.env.APP_SECRET?.trim() ?? ""): string | null {
  if (!appSecret) return null;
  const corte = token.lastIndexOf(".");
  if (corte <= 0 || corte === token.length - 1) return null;
  const negocioId = token.slice(0, corte);
  const recebida = token.slice(corte + 1);
  if (!/^[a-z0-9]{1,64}$/i.test(negocioId)) return null;
  const esperada = createHmac("sha256", appSecret).update(`optout:${negocioId}`).digest("base64url").slice(0, 32);
  if (recebida.length !== esperada.length) return null;
  return timingSafeEqual(Buffer.from(recebida), Buffer.from(esperada)) ? negocioId : null;
}
