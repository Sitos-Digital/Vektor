import { query } from "../lib/db.js";
import { env } from "../lib/env.js";
import { faro } from "../lib/faro-client.js";
import { log } from "../lib/logger.js";

/** Job diário: tira prévias vencidas do Cloudflare e anonimiza contatos após 90 dias. */
export async function runMaintenance(): Promise<Record<string, unknown>> {
  if (env.dryRun) return { worker: "maintenance", modo: "dry-run" };

  const vencidas = await query<{ id: string; negocioId: string; etapa: string }>(
    `select p.id, p."negocioId", n.etapa
     from "Previa" p
     join "Negocio" n on n.id = p."negocioId"
     where p."expiraEm" < now() and p."linkPublico" is not null and p.status <> 'DESCARTADA'
     order by p."expiraEm" asc limit 50`,
  );
  for (const previa of vencidas) {
    try {
      await faro.patchPrevia(previa.id, { publicar: false, status: "DESCARTADA" });
      if (!["RESPONDEU", "FECHADO"].includes(previa.etapa)) {
        await faro.moverEtapa(previa.negocioId, "DESCARTADO", "outro").catch((erro) => {
          log.warn("maintenance.descarte_falhou", { leadId: previa.negocioId, erro: erro instanceof Error ? erro.message : String(erro) });
        });
      }
      log.info("maintenance.previa_expirada", { previaId: previa.id, leadId: previa.negocioId });
    } catch (erro) {
      log.warn("maintenance.previa_falhou", { previaId: previa.id, erro: erro instanceof Error ? erro.message : String(erro) });
    }
  }

  const antigos = await query<{ id: string; nome: string }>(
    `select n.id, n.nome from "Negocio" n
     where n.etapa in ('CONTATADO','RESPONDEU')
       and coalesce(n.subestado, '') not in ('optout','anonimizado')
       and coalesce(
         (select max(t.enviado_em) from outreach_touches t where t.negocio_id = n.id),
         n."atualizadoEm"
       ) < now() - make_interval(days => $1::int)
     limit 50`,
    [env.retencaoDias],
  );

  let anonimizados = 0;
  for (const lead of antigos) {
    try {
      await faro.patchNegocio(lead.id, {
        nome: `Contato removido (${lead.id.slice(-6)})`,
        email: null,
        whatsapp: null,
        telefone: null,
        instagram: null,
        observacoes: `Anonimizado após ${env.retencaoDias} dias sem resposta (LGPD).`,
        subestado: "anonimizado",
      });
      await faro.moverEtapa(lead.id, "DESCARTADO", "nao_respondeu").catch(() => undefined);
      anonimizados += 1;
    } catch (erro) {
      log.warn("maintenance.anonimizar_falhou", { leadId: lead.id, erro: erro instanceof Error ? erro.message : String(erro) });
    }
  }

  log.info("maintenance.fim", { previas: vencidas.length, anonimizados });
  return { worker: "maintenance", previasExpiradas: vencidas.length, anonimizados };
}
