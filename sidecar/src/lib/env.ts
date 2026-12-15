/**
 * Configuração do sidecar. Nada de segredo em código: tudo vem do .env.
 * Valores obrigatórios são validados quando o worker que precisa deles roda.
 */
const texto = (nome: string, padrao = ""): string => {
  const bruto = (process.env[nome] ?? padrao).trim();
  if (bruto.length >= 2 && ((bruto.startsWith('"') && bruto.endsWith('"')) || (bruto.startsWith("'") && bruto.endsWith("'")))) {
    return bruto.slice(1, -1);
  }
  return bruto;
};
const numero = (nome: string, padrao: number): number => {
  const bruto = texto(nome);
  if (!bruto) return padrao;
  const n = Number(bruto);
  return Number.isFinite(n) ? n : padrao;
};
const booleano = (nome: string, padrao: boolean): boolean => {
  const v = texto(nome).toLowerCase();
  if (!v) return padrao;
  return ["1", "true", "sim", "yes", "on"].includes(v);
};

export type CaixaEmail = {
  id: string;
  fromNome: string;
  fromEmail: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  imapUser: string;
  imapPass: string;
  limiteDiario: number;
  ativa: boolean;
};

function caixasDoAmbiente(): CaixaEmail[] {
  const bruto = texto("EMAIL_BOXES").replace(/^['"]|['"]$/g, "").trim();
  if (!bruto) return [];
  try {
    const lista = JSON.parse(bruto) as Array<Record<string, unknown>>;
    if (!Array.isArray(lista)) return [];
    return lista
      .map((c, i) => ({
        id: String(c.id ?? `caixa-${i + 1}`),
        fromNome: String(c.fromNome ?? c.from_nome ?? "Vektor"),
        fromEmail: String(c.fromEmail ?? c.from_email ?? c.smtpUser ?? ""),
        smtpHost: String(c.smtpHost ?? c.smtp_host ?? ""),
        smtpPort: Number(c.smtpPort ?? c.smtp_port ?? 587),
        smtpSecure: Boolean(c.smtpSecure ?? c.smtp_secure ?? false),
        smtpUser: String(c.smtpUser ?? c.smtp_user ?? ""),
        smtpPass: String(c.smtpPass ?? c.smtp_pass ?? ""),
        imapHost: String(c.imapHost ?? c.imap_host ?? ""),
        imapPort: Number(c.imapPort ?? c.imap_port ?? 993),
        imapSecure: Boolean(c.imapSecure ?? c.imap_secure ?? true),
        imapUser: String(c.imapUser ?? c.imap_user ?? c.smtpUser ?? ""),
        imapPass: String(c.imapPass ?? c.imap_pass ?? c.smtpPass ?? ""),
        limiteDiario: Number(c.limiteDiario ?? c.limite_diario ?? 24),
        ativa: Boolean(c.ativa ?? true),
      }))
      .filter((c) => c.ativa && c.smtpHost && c.smtpUser && c.smtpPass);
  } catch {
    return [];
  }
}

export const env = {
  nodeEnv: texto("NODE_ENV", "development"),
  dryRun: booleano("SIDECAR_DRY_RUN", true),
  databaseUrl: texto("DATABASE_URL"),
  appSecret: texto("APP_SECRET"),
  appUrl: texto("APP_URL", "http://localhost:3000"),
  faroUrl: texto("FARO_URL", "http://sistema:3000").replace(/\/+$/, ""),
  faroApiKey: texto("FARO_API_KEY"),
  sidecarPort: numero("SIDECAR_PORT", 4400),
  tz: texto("TZ", "America/Sao_Paulo"),

  // Expansão
  expansionCells: texto("EXPANSION_CELLS"),
  expansionTarget: numero("EXPANSION_TARGET", 0),
  expansionIntervaloMs: numero("EXPANSION_INTERVALO_MS", 6 * 60 * 60_000),
  expansionLimite: numero("EXPANSION_LIMITE", 20),
  expansionCidade: texto("EXPANSION_CIDADE", "Campo Mourão"),
  expansionNicho: texto("EXPANSION_NICHO", "estetica"),
  expansionRegiao: texto("EXPANSION_REGIAO", "campo-mourao-pr"),
  expansionLat: numero("EXPANSION_LAT", -24.043),
  expansionLng: numero("EXPANSION_LNG", -52.378),
  expansionRaioKm: numero("EXPANSION_RAIO_KM", 50),

  // Enriquecimento
  openserpUrl: texto("OPENSERP_URL").replace(/\/+$/, ""),
  openserpApiKey: texto("OPENSERP_API_KEY"),
  apolloApiKey: texto("APOLLO_API_KEY"),
  apolloLimiteMes: numero("APOLLO_LIMITE_MES", 75),
  smtpProbe: booleano("SMTP_PROBE_ENABLED", true),
  smtpProbeTimeoutMs: numero("SMTP_PROBE_TIMEOUT_MS", 10_000),
  smtpProbeFrom: texto("SMTP_PROBE_FROM", "contato@vektor.local"),

  // Mídia
  placesApiKey: texto("GOOGLE_PLACES_API_KEY"),
  instagramAtivo: booleano("INSTAGRAM_COLETAR", true),
  midiaMaxImagens: numero("MIDIA_MAX_IMAGENS", 12),
  vectorizeAtivo: booleano("VECTORIZE_ENABLED", false),
  potraceBin: texto("POTRACE_BIN", "potrace"),
  svgoBin: texto("SVGO_BIN", "svgo"),

  // LLM
  opencodeApiKey: texto("OPENCODE_API_KEY"),
  opencodeBaseUrl: texto("OPENCODE_BASE_URL", "https://opencode.ai/inference/openai/v1").replace(/\/+$/, ""),
  openrouterApiKey: texto("OPENROUTER_API_KEY"),
  openrouterBaseUrl: texto("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1").replace(/\/+$/, ""),
  openrouterModel: texto("OPENROUTER_MODEL", "tencent/hy4-flash"),
  llmLeadBudgetBrl: numero("LLM_LEAD_BUDGET_BRL", 2),
  llmMonthlyBudgetBrl: numero("LLM_MONTHLY_BUDGET_BRL", 150),
  usdBrlRate: numero("USD_BRL_RATE", 5.5),
  llmProbeIntervaloMs: numero("LLM_PROBE_INTERVALO_MS", 5 * 60_000),

  // Site
  siteTema: texto("SITE_TEMA", "Corporate / Enterprise Clean"),
  siteAuditTentativas: numero("SITE_AUDIT_TENTATIVAS", 2),
  siteAuditDesktop: texto("SITE_AUDIT_DESKTOP", "1440x900"),
  siteAuditMobile: texto("SITE_AUDIT_MOBILE", "390x844"),
  chromiumLockTimeoutMs: numero("CHROMIUM_LOCK_TIMEOUT_MS", 15 * 60_000),
  chromiumExecutablePath: texto("CHROMIUM_EXECUTABLE_PATH"),
  siteBuilderIntervaloMs: numero("SITE_BUILDER_INTERVALO_MS", 2 * 60_000),
  siteBuilderStaleMs: numero("SITE_BUILDER_STALE_MS", 10 * 60_000),
  geminiApiKey: texto("GEMINI_API_KEY"),

  // E-mail / cadência
  emailBoxes: caixasDoAmbiente(),
  emailRemetente: texto("EMAIL_REMETENTE", ""),
  emailJanelaInicio: numero("EMAIL_JANELA_INICIO", 9),
  emailJanelaFim: numero("EMAIL_JANELA_FIM", 17),
  emailDiasUteis: booleano("EMAIL_DIAS_UTEIS", true),
  emailLimiteDiarioPadrao: numero("EMAIL_LIMITE_DIARIO", 24),
  emailRemetenteNome: texto("EMAIL_REMETENTE_NOME", "Vektor"),
  emailRodape: texto("EMAIL_RODAPE", "Você recebeu este contato porque seu negócio apareceu publicamente no Google Maps. Responda SAIR para não receber mais."),
  cadenceIntervaloMs: numero("CADENCE_INTERVALO_MS", 60_000),
  cadenceDiasF1: numero("CADENCE_DIAS_F1", 3),
  cadenceDiasF2: numero("CADENCE_DIAS_F2", 6),
  cadenceDiasEscalada: numero("CADENCE_DIAS_ESCALADA", 9),
  previewsComAprovacao: numero("PREVIEWS_COM_APROVACAO", 20),

  // Manutenção
  maintenanceIntervaloMs: numero("MAINTENANCE_INTERVALO_MS", 24 * 60 * 60_000),
  retencaoDias: numero("RETENCAO_DIAS", 90),

  // Alertas
  telegramToken: texto("TELEGRAM_BOT_TOKEN"),
  telegramChatId: texto("TELEGRAM_CHAT_ID"),
  alertaTelegram: booleano("ALERTA_TELEGRAM", true),

  // Workers / runtime
  workerEnrichmentIntervaloMs: numero("ENRICHMENT_INTERVALO_MS", 5 * 60_000),
  workerMediaIntervaloMs: numero("MEDIA_INTERVALO_MS", 60_000),
  workerConcorrencia: numero("WORKER_CONCORRENCIA", 2),
  workersEnabled: booleano("WORKERS_ENABLED", true),
  workerRunOnStart: booleano("WORKER_RUN_ON_START", false),
} as const;

export function exigir(valor: string, nome: string): string {
  if (!valor) throw new Error(`Variável obrigatória ausente: ${nome}`);
  return valor;
}
