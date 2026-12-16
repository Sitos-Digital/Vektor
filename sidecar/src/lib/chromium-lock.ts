import { Client } from "pg";

/**
 * Semáforo global do Chromium (D19/D37), igual ao do rastro.
 * O rastro mantém a chave enquanto o browser dele estiver aberto; ele fecha
 * após RASTRO_IDLE_CLOSE_MS ocioso. Toda auditoria Playwright do sidecar
 * precisa adquirir esta chave antes de abrir o Chromium.
 */
export const CHROMIUM_LOCK_KEY = 0x56454b54; // "VEKT" — 1447381844

export type LockChromium = {
  release: () => Promise<void>;
};

export async function adquirirLockChromium(
  connectionString: string,
  timeoutMs = 15 * 60_000,
): Promise<LockChromium> {
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 5_000,
    application_name: "vektor-sidecar-chromium-lock",
  });
  await client.connect();

  const limite = Date.now() + Math.max(1_000, timeoutMs);
  try {
    for (;;) {
      const { rows } = await client.query<{ ok: boolean }>(
        "select pg_try_advisory_lock($1::bigint) as ok",
        [CHROMIUM_LOCK_KEY],
      );
      if (rows[0]?.ok) break;
      if (Date.now() >= limite) throw new Error("timeout aguardando o lock global do Chromium");
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  } catch (erro) {
    await client.end().catch(() => undefined);
    throw erro;
  }

  let liberado = false;
  return {
    release: async () => {
      if (liberado) return;
      liberado = true;
      await client.query("select pg_advisory_unlock($1::bigint)", [CHROMIUM_LOCK_KEY]).catch(() => undefined);
      await client.end().catch(() => undefined);
    },
  };
}
