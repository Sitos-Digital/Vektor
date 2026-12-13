import { query, claimNovos, type NegocioRow } from "../lib/db.js";
import { env } from "../lib/env.js";
import { faro } from "../lib/faro-client.js";
import { log } from "../lib/logger.js";
import { calcularScore, SCORE_VERSAO, type StatusSite } from "../lib/score.js";
import { buscarEmailApollo, type ApolloResultado } from "../lib/clients/apollo.js";
import { presencaDigital } from "../lib/clients/openserp.js";
import { sondarEmail } from "../lib/clients/smtp-probe.js";

async function enriquecer(negocio: NegocioRow): Promise<Record<string, unknown>> {
  const presenca = await presencaDigital({ nome: negocio.nome, cidade: negocio.cidade, site: negocio.site });

  if (presenca.statusSite === "proprio_ativo") {
    const score = calcularScore({ statusSite: "proprio_ativo" });
    await faro.patchNegocio(negocio.id, {
      subestado: "descartado",
      score: 0,
      scoreVersao: SCORE_VERSAO,
      scoreDetalhe: JSON.stringify({ ...score, presenca }),
    });
    await faro.moverEtapa(negocio.id, "DESCARTADO", "fora_do_perfil");
    log.info("enrichment.hard_stop", { leadId: negocio.id, site: presenca.siteUrl });
    return { leadId: negocio.id, resultado: "descartado", motivo: "site_ativo" };
  }

  const emailOriginal = negocio.email?.trim().toLowerCase() || null;
  let email = emailOriginal;
  let emailVerificado = false;
  let emailInferido = Boolean(email);
  let emailLimpar = false;

  const provisorio = calcularScore({
    statusSite: presenca.statusSite,
    dominioProprio: presenca.dominioProprio,
    temMx: presenca.temMx,
    whatsapp: negocio.whatsapp,
    telefone: negocio.telefone,
    emailVerificado: false,
    emailInferido,
    instagram: negocio.instagram,
    nota: negocio.nota,
    avaliacoes: negocio.avaliacoes,
    endereco: negocio.endereco,
    categoria: negocio.categoria,
    linkMaps: negocio.linkMaps,
    foto: negocio.foto,
  });

  const semSite = presenca.statusSite === "nenhum" || presenca.statusSite === "social";
  const podeApollo = !email && (provisorio.score >= 60 || (semSite && provisorio.score >= 55));
  let apollo: ApolloResultado | null = null;
  if (podeApollo) {
    apollo = await buscarEmailApollo({
      nome: negocio.nome,
      empresa: negocio.nome,
      site: presenca.siteUrl ?? negocio.site,
      cidade: negocio.cidade,
    });
    if (apollo?.email) {
      email = apollo.email;
      emailInferido = true;
    }
  }

  if (email) {
    const probe = await sondarEmail(email);
    emailVerificado = probe === "valido";
    if (probe === "invalido") {
      log.warn("enrichment.email_invalido", { leadId: negocio.id, email: email.replace(/^(.{2}).*(@.*)$/, "$1***$2") });
      email = null;
      emailLimpar = Boolean(emailOriginal || apollo?.email);
      emailVerificado = false;
      emailInferido = false;
    } else if (probe === "indeterminado") {
      emailInferido = true;
    }
  }

  const score = calcularScore({
    statusSite: presenca.statusSite,
    dominioProprio: presenca.dominioProprio,
    temMx: presenca.temMx,
    whatsapp: negocio.whatsapp,
    telefone: negocio.telefone,
    emailVerificado,
    emailInferido,
    instagram: negocio.instagram,
    nota: negocio.nota,
    avaliacoes: negocio.avaliacoes,
    endereco: negocio.endereco,
    categoria: negocio.categoria,
    linkMaps: negocio.linkMaps,
    foto: negocio.foto,
  });

  const detalhe = JSON.stringify({
    ...score,
    presenca: { fonte: presenca.fonte, status: presenca.statusSite, dominioProprio: presenca.dominioProprio, temMx: presenca.temMx, site: presenca.siteUrl },
    apollo: apollo ? { usado: true, status: apollo.status } : { usado: false },
    emailVerificado,
  });

  await faro.patchNegocio(negocio.id, {
    ...(email ? { email } : emailLimpar ? { email: null } : {}),
    subestado: score.faixa === "qualificado" ? "qualificado" : score.faixa === "reavaliar" ? "reavaliar" : "descartado",
    score: score.score,
    scoreVersao: SCORE_VERSAO,
    scoreDetalhe: detalhe,
  });

  if (score.faixa === "descartado") {
    await faro.moverEtapa(negocio.id, "DESCARTADO", "fora_do_perfil");
  }

  log.info("enrichment.lead", {
    leadId: negocio.id,
    score: score.score,
    faixa: score.faixa,
    motivo: score.motivo ?? null,
    site: presenca.statusSite,
    email: emailVerificado ? "verificado" : email ? "inferido" : "nenhum",
    apollo: Boolean(apollo),
  });

  return { leadId: negocio.id, score: score.score, faixa: score.faixa, motivo: score.motivo ?? null };
}

export async function runEnrichment(): Promise<Record<string, unknown>> {
  if (env.dryRun) return { worker: "enrichment", modo: "dry-run" };
  await query(`update "Negocio" set subestado = 'novo' where subestado = 'enriquecendo' and "atualizadoEm" < now() - interval '1 hour'`);

  const leads = await claimNovos(5);
  const resultados: Record<string, unknown>[] = [];
  for (const lead of leads) {
    try {
      resultados.push(await enriquecer(lead));
    } catch (erro) {
      log.error("enrichment.falhou", { leadId: lead.id, erro: erro instanceof Error ? erro.message : String(erro) });
      await faro.patchNegocio(lead.id, { subestado: "reavaliar" }).catch(() => undefined);
      resultados.push({ leadId: lead.id, erro: erro instanceof Error ? erro.message : String(erro) });
    }
  }
  return { worker: "enrichment", processados: leads.length, resultados };
}
