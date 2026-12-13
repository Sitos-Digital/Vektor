import { queryOne } from "./db.js";
import { env } from "./env.js";
import { log } from "./logger.js";

type AlertaRow = { chave: string; abertoDesde: Date | null; ultimoEnvio: Date | null };

async function enviarTelegram(texto: string): Promise<boolean> {
  if (!env.telegramToken || !env.telegramChatId) return false;
  try {
    const resposta = await fetch(`https://api.telegram.org/bot${env.telegramToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: env.telegramChatId,
        text: texto.slice(0, 3900),
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    return resposta.ok;
  } catch (erro) {
    log.warn("telegram.falhou", { erro: erro instanceof Error ? erro.message : String(erro) });
    return false;
  }
}

/** Abre/atualiza um alerta; repete no máximo a cada 30 min para a mesma chave. */
export async function alertar(chave: string, mensagem: string, severidade: "P1" | "P2" | "P3" = "P2"): Promise<void> {
  const agora = new Date();
  const atual = await queryOne<AlertaRow>(`select chave, aberto_desde as "abertoDesde", ultimo_envio as "ultimoEnvio" from alert_state where chave = $1`, [chave]);
  if (atual?.ultimoEnvio && agora.getTime() - atual.ultimoEnvio.getTime() < 30 * 60_000) return;

  const texto = `[${severidade}] ${chave}\n${mensagem}`;
  if (env.dryRun || !env.alertaTelegram) {
    log.warn("alerta.suprimido", { chave, severidade, mensagem });
    return;
  }
  const enviado = await enviarTelegram(texto);
  if (enviado) {
    await queryOne(
      `insert into alert_state (chave, aberto_desde, ultimo_envio, atualizado_em) values ($1, now(), now(), now())
       on conflict (chave) do update set ultimo_envio = now(), atualizado_em = now(),
         aberto_desde = coalesce(alert_state.aberto_desde, now())`,
      [chave],
    );
  }
}

export async function resolverAlerta(chave: string, mensagem = "Resolvido."): Promise<void> {
  const atual = await queryOne<AlertaRow>(`select chave, aberto_desde as "abertoDesde", ultimo_envio as "ultimoEnvio" from alert_state where chave = $1`, [chave]);
  if (!atual?.abertoDesde) return;
  if (!env.dryRun && env.alertaTelegram) await enviarTelegram(`[ok] ${chave}\n${mensagem}`);
  await queryOne(`delete from alert_state where chave = $1`, [chave]);
}
