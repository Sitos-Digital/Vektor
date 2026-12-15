import { assinarOptOut } from "../lib/optout.js";
import { env, type CaixaEmail } from "../lib/env.js";
import { faro } from "../lib/faro-client.js";
import { log } from "../lib/logger.js";
import {
  previaDoNegocio,
  query,
  touchPorExternoId,
  touchesDoNegocio,
  atualizarTouch,
  inserirTouch,
  type NegocioRow,
  type PreviaRow,
  type TouchRow,
} from "../lib/db.js";
import { estaSuprimido } from "../lib/supressao.js";
import { gerarCopyEmail, gerarCopyInstagram, gerarCopyWhatsApp, TextoBloqueado } from "../lib/copy.js";
import { emailEngine } from "../mail/smtp-imap.js";
import { diaDaSemana, horaHHMM } from "../lib/util.js";

const DIA = 86_400_000;

function podeEnviarAgora(data = new Date()): boolean {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: env.tz,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    hourCycle: "h23",
  }).formatToParts(data);
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "";
  const semana = valor("weekday");
  const hora = Number(valor("hour"));
  if (env.emailDiasUteis && ["Sat", "Sun"].includes(semana)) return false;
  return hora >= env.emailJanelaInicio && hora < env.emailJanelaFim;
}

function diasDesde(data: Date | null | undefined): number {
  return data ? (Date.now() - data.getTime()) / DIA : 0;
}

function tentativasEmail(touches: TouchRow[]): TouchRow[] {
  return touches.filter((t) => t.canal === "email" && ["D0", "F1", "F2"].includes(t.tentativaTipo));
}

function proximoToque(touches: TouchRow[]): { tipo: "D0" | "F1" | "F2" | null; motivo: string } {
  const emails = tentativasEmail(touches);
  const d0 = emails.find((t) => t.tentativaTipo === "D0");
  const f1 = emails.find((t) => t.tentativaTipo === "F1");
  const f2 = emails.find((t) => t.tentativaTipo === "F2");
  if (!d0) return { tipo: "D0", motivo: "sem_D0" };
  if (!f1 && diasDesde(d0.enviadoEm) >= env.cadenceDiasF1) return { tipo: "F1", motivo: "D+3" };
  if (!f2 && diasDesde(d0.enviadoEm) >= env.cadenceDiasF2) return { tipo: "F2", motivo: "D+6" };
  if (f2 && diasDesde(f2.enviadoEm) >= env.cadenceDiasEscalada) return { tipo: null, motivo: "D+9" };
  return { tipo: null, motivo: "aguardando" };
}

async function jaEnviouCaixaHoje(caixa: CaixaEmail): Promise<boolean> {
  return (await emailEngine.enviadosHoje(caixa.id)) >= (caixa.limiteDiario || env.emailLimiteDiarioPadrao);
}

function rodapeComOptOut(negocioId: string): { rodape: string; token: string } {
  const token = assinarOptOut(negocioId);
  const link = `${env.appUrl.replace(/\/+$/, "")}/o/${encodeURIComponent(token)}`;
  return {
    token,
    rodape: `\n\n--\n${env.emailRodape}\nDescadastrar: ${link}`,
  };
}

async function podeDispararD0(negocio: NegocioRow, previa: PreviaRow | null): Promise<boolean> {
  if (!previa) return false;
  const row = await query<{ total: string }>(
    `select count(*)::text as total from outreach_touches where canal = 'email' and tentativa_tipo = 'D0'`,
  );
  const enviados = Number(row[0]?.total ?? 0);
  if (enviados >= env.previewsComAprovacao) return true;
  return previa.status === "APROVADA";
}

async function enviarToque(negocio: NegocioRow, toque: "D0" | "F1" | "F2"): Promise<Record<string, unknown>> {
  const previa = await previaDoNegocio(negocio.id);
  if (toque === "D0" && !(await podeDispararD0(negocio, previa))) {
    log.info("cadence.d0_aguardando_aprovacao", { leadId: negocio.id, statusPrevia: previa?.status ?? "sem_previa" });
    return { leadId: negocio.id, pulou: "previa_sem_aprovacao" };
  }

  const suprimido = await estaSuprimido([
    { valor: negocio.email, tipo: "email" },
    { valor: negocio.whatsapp, tipo: "telefone" },
    { valor: negocio.telefone, tipo: "telefone" },
    { valor: negocio.site, tipo: "dominio" },
  ]);
  if (suprimido) {
    await faro.patchNegocio(negocio.id, { subestado: "optout", conversaPausada: true });
    log.warn("cadence.suprimido", { leadId: negocio.id });
    return { leadId: negocio.id, pulou: "suprimido" };
  }

  if (!negocio.email) return { leadId: negocio.id, pulou: "sem_email" };
  if (!podeEnviarAgora()) return { leadId: negocio.id, pulou: "fora_da_janela" };

  const caixa = await emailEngine.escolherCaixa(negocio.id);
  if (!caixa || (await jaEnviouCaixaHoje(caixa))) return { leadId: negocio.id, pulou: "sem_caixa" };

  const touches = await touchesDoNegocio(negocio.id);
  const link = previa?.linkPublico ?? (previa ? `${env.appUrl.replace(/\/+$/, "")}/p/${previa.slug}` : null);
  let copy: { assunto: string; texto: string };
  try {
    copy = await gerarCopyEmail({ negocio, previa, link, toque, touches });
  } catch (erro) {
    if (erro instanceof TextoBloqueado) {
      log.warn("cadence.texto_bloqueado", { leadId: negocio.id });
      return { leadId: negocio.id, pulou: "lista_negra" };
    }
    throw erro;
  }

  const { rodape, token } = rodapeComOptOut(negocio.id);
  const optoutUrl = `${env.appUrl.replace(/\/+$/, "")}/o/${encodeURIComponent(token)}`;
  const texto = `${copy.texto}${rodape}`;
  const envio = await emailEngine.enviar({
    caixa,
    para: negocio.email,
    assunto: copy.assunto,
    texto,
    headers: {
      "List-Unsubscribe": `<${optoutUrl}>, <mailto:${env.emailRemetente || caixa.fromEmail}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  });

  const externoId = envio.messageId.replace(/^<|>$/g, "");
  await inserirTouch({
    negocioId: negocio.id,
    canal: "email",
    tentativaTipo: toque,
    enviadoEm: new Date(),
    diaSemanaEnvio: diaDaSemana(),
    horaEnvio: horaHHMM(),
    status: "enviado",
    externoId,
    caixa: caixa.id,
    assunto: copy.assunto,
    corpo: texto,
  });

  await faro.patchNegocio(negocio.id, { subestado: `email_${toque.toLowerCase()}` });
  try {
    await faro.moverEtapa(negocio.id, "CONTATADO");
  } catch {
    // já pode estar em CONTATADO; avançar etapa ignora retrocesso.
  }

  log.info("cadence.email_enviado", { leadId: negocio.id, toque, caixa: caixa.id, messageId: externoId });
  return { leadId: negocio.id, toque, caixa: caixa.id, messageId: externoId };
}

async function escalarWhatsApp(negocio: NegocioRow): Promise<Record<string, unknown>> {
  if (negocio.conversaPausada) return { leadId: negocio.id, pulou: "conversa_pausada" };
  const suprimido = await estaSuprimido([
    { valor: negocio.email, tipo: "email" },
    { valor: negocio.whatsapp, tipo: "telefone" },
    { valor: negocio.telefone, tipo: "telefone" },
    { valor: negocio.site, tipo: "dominio" },
  ]);
  if (suprimido) {
    await faro.patchNegocio(negocio.id, { subestado: "optout", conversaPausada: true });
    return { leadId: negocio.id, pulou: "suprimido" };
  }
  const previa = await previaDoNegocio(negocio.id);
  const link = previa?.linkPublico ?? (previa ? `${env.appUrl.replace(/\/+$/, "")}/p/${previa.slug}` : null);
  const touches = await touchesDoNegocio(negocio.id);

  if (negocio.whatsapp) {
    try {
      const texto = await gerarCopyWhatsApp({ negocio, link, touches });
      const envio = await faro.enviarWhatsApp(negocio.id, texto);
      if (envio.enviada !== false) {
        await inserirTouch({
          negocioId: negocio.id,
          canal: "whatsapp",
          tentativaTipo: "MANUAL",
          enviadoEm: new Date(),
          diaSemanaEnvio: diaDaSemana(),
          horaEnvio: horaHHMM(),
          status: "enviado",
          corpo: texto,
        });
        await faro.patchNegocio(negocio.id, { subestado: "whatsapp" });
        return { leadId: negocio.id, canal: "whatsapp" };
      }
    } catch (erro) {
      log.warn("cadence.whatsapp_falhou", { leadId: negocio.id, erro: erro instanceof Error ? erro.message : String(erro) });
    }
  }

  const texto = await gerarCopyInstagram({ negocio, link });
  await faro.enfileirarInstagram({ negocioId: negocio.id, texto, printUrl: link });
  await faro.patchNegocio(negocio.id, { subestado: "fila_instagram" });
  log.info("cadence.instagram_enfileirado", { leadId: negocio.id });
  return { leadId: negocio.id, canal: "instagram" };
}

async function processarEntrada(): Promise<Record<string, unknown>> {
  if (!emailEngine.configurado) return { worker: "cadence", entrada: "email_nao_configurado" };
  const mensagens = await emailEngine.lerTodas();
  let respostas = 0;
  let bounces = 0;
  for (const msg of mensagens) {
    if (!msg.inReplyTo) continue;
    const touch = await touchPorExternoId(msg.inReplyTo);
    if (!touch) continue;
    if (msg.tipo === "auto_resposta") continue;
    if (msg.tipo === "bounce") {
      await atualizarTouch(touch.id, { status: msg.bounceDuro ? "bounce_hard" : "bounce_soft", motivo: msg.assunto.slice(0, 300) });
      bounces += 1;
      if (msg.bounceDuro) {
        const lead = await query<NegocioRow>(`select * from "Negocio" where id = $1`, [touch.negocioId]).then((r) => r[0]);
        if (lead) await escalarWhatsApp(lead).catch((erro) => log.warn("cadence.escalada_bounce_falhou", { leadId: lead.id, erro: String(erro) }));
      }
      continue;
    }
    if (msg.tipo === "resposta") {
      await atualizarTouch(touch.id, { status: "respondeu", respondeuEm: msg.data });
      await faro.moverEtapa(touch.negocioId, "RESPONDEU");
      await faro.patchNegocio(touch.negocioId, { subestado: "respondeu", conversaPausada: true });
      respostas += 1;
      log.info("cadence.resposta", { leadId: touch.negocioId, de: msg.de });
    }
  }
  return { worker: "cadence", mensagens: mensagens.length, respostas, bounces };
}

export async function runCadence(): Promise<Record<string, unknown>> {
  if (env.dryRun) return { worker: "cadence", modo: "dry-run" };
  const entrada = await processarEntrada();

  const leads = await query<NegocioRow>(
    `select * from "Negocio"
     where etapa in ('PREVIA_PRONTA','CONTATADO')
       and coalesce(subestado, '') not in ('whatsapp','fila_instagram','sem_resposta','optout','descartado','anonimizado')
       and coalesce("conversaPausada", false) = false
     order by "atualizadoEm" asc limit 20`,
  );

  const resultados: Record<string, unknown>[] = [];
  for (const lead of leads) {
    try {
      const touches = await touchesDoNegocio(lead.id);
      if (touches.some((t) => ["respondeu", "bounce_hard", "optout"].includes(t.status))) continue;
      if (touches.some((t) => t.canal === "whatsapp" || t.canal === "instagram")) continue;
      const proximo = proximoToque(touches);
      if (proximo.tipo) {
        resultados.push(await enviarToque(lead, proximo.tipo));
      } else if (proximo.motivo === "D+9") {
        resultados.push(await escalarWhatsApp(lead));
      }
    } catch (erro) {
      log.error("cadence.lead_falhou", { leadId: lead.id, erro: erro instanceof Error ? erro.message : String(erro) });
    }
  }
  return { worker: "cadence", entrada, processados: leads.length, resultados };
}
