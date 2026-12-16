import { env } from "./dist/lib/env.js";
import { CHROMIUM_LOCK_KEY } from "./dist/lib/chromium-lock.js";

console.log(JSON.stringify({
  dryRun: env.dryRun,
  hasLlmKey: Boolean(env.openrouterApiKey || env.opencodeApiKey),
  chromiumLockKey: CHROMIUM_LOCK_KEY,
  expansionLimite: env.expansionLimite,
  expansionTarget: env.expansionTarget,
  expansionCells: env.expansionCells,
  expansionLat: env.expansionLat,
  expansionLng: env.expansionLng,
  expansionRaioKm: env.expansionRaioKm,
  openserpUrl: Boolean(env.openserpUrl),
  apolloApiKey: Boolean(env.apolloApiKey),
  apolloLimiteMes: env.apolloLimiteMes,
  smtpProbe: env.smtpProbe,
  emailBoxes: env.emailBoxes.map((c) => ({
    id: c.id,
    limiteDiario: c.limiteDiario,
    smtp: Boolean(c.smtpHost && c.smtpUser && c.smtpPass),
    imap: Boolean(c.imapHost && c.imapUser && c.imapPass),
  })),
  emailLimiteDiarioPadrao: env.emailLimiteDiarioPadrao,
  emailJanelaInicio: env.emailJanelaInicio,
  emailJanelaFim: env.emailJanelaFim,
  previewsComAprovacao: env.previewsComAprovacao,
  cadenceDiasF1: env.cadenceDiasF1,
  cadenceDiasF2: env.cadenceDiasF2,
  cadenceDiasEscalada: env.cadenceDiasEscalada,
  retencaoDias: env.retencaoDias,
  llmLeadBudgetBrl: env.llmLeadBudgetBrl,
  usdBrlRate: env.usdBrlRate,
}));
