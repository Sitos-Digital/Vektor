import { ImapFlow } from "imapflow";
import { simpleParser, type ParsedMail } from "mailparser";
import nodemailer from "nodemailer";

import { queryOne } from "../lib/db.js";
import { env, type CaixaEmail } from "../lib/env.js";
import { log } from "../lib/logger.js";
import { criarHash } from "../lib/hash.js";

export type EnvioEmail = {
  caixa: string;
  messageId: string;
  aceitos: string[];
  recusados: string[];
  resposta: string;
};

export type MensagemRecebida = {
  caixa: string;
  uid: number;
  providerId: string;
  de: string;
  para: string;
  assunto: string;
  texto: string;
  data: Date;
  messageId: string | null;
  inReplyTo: string | null;
  tipo: "resposta" | "bounce" | "auto_resposta" | "outro";
  bounceDuro: boolean;
};

export class EmailNaoConfigurado extends Error {}

export class EmailEngine {
  readonly caixas: CaixaEmail[];

  constructor(caixas: CaixaEmail[] = env.emailBoxes) {
    this.caixas = caixas.filter((c) => c.ativa);
  }

  get configurado(): boolean {
    return this.caixas.length > 0;
  }

  async escolherCaixa(seed: string): Promise<CaixaEmail | null> {
    if (!this.caixas.length) return null;
    const inicio = Number.parseInt(criarHash(seed).slice(0, 8), 16) % this.caixas.length;
    for (let i = 0; i < this.caixas.length; i += 1) {
      const caixa = this.caixas[(inicio + i) % this.caixas.length];
      if (!caixa) continue;
      const usados = await this.enviadosHoje(caixa.id);
      if (usados < (caixa.limiteDiario || env.emailLimiteDiarioPadrao)) return caixa;
    }
    return null;
  }

  async enviadosHoje(caixaId: string): Promise<number> {
    const row = await queryOne<{ total: string }>(
      `select count(*)::text as total from outreach_touches
       where caixa = $1 and canal = 'email' and enviado_em >= date_trunc('day', now())`,
      [caixaId],
    );
    return Number(row?.total ?? 0);
  }

  async enviar(dados: {
    caixa: CaixaEmail;
    para: string;
    assunto: string;
    texto: string;
    headers?: Record<string, string>;
  }): Promise<EnvioEmail> {
    if (env.dryRun) {
      const messageId = `<dry-${Date.now()}@vektor.local>`;
      log.warn("email.dry_run", { caixa: dados.caixa.id, para: dados.para, assunto: dados.assunto });
      return { caixa: dados.caixa.id, messageId, aceitos: [dados.para], recusados: [], resposta: "dry-run" };
    }

    const transportador = nodemailer.createTransport({
      host: dados.caixa.smtpHost,
      port: dados.caixa.smtpPort,
      secure: dados.caixa.smtpSecure,
      auth: { user: dados.caixa.smtpUser, pass: dados.caixa.smtpPass },
      connectionTimeout: 20_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    });

    try {
      const resultado = await transportador.sendMail({
        from: { name: dados.caixa.fromNome, address: dados.caixa.fromEmail },
        to: dados.para,
        subject: dados.assunto,
        text: dados.texto,
        headers: dados.headers,
      });
      return {
        caixa: dados.caixa.id,
        messageId: resultado.messageId,
        aceitos: resultado.accepted.map(String),
        recusados: resultado.rejected.map(String),
        resposta: resultado.response,
      };
    } finally {
      transportador.close();
    }
  }

  async lerCaixa(caixa: CaixaEmail): Promise<MensagemRecebida[]> {
    if (!caixa.imapHost || !caixa.imapUser || !caixa.imapPass) return [];
    const cliente = new ImapFlow({
      host: caixa.imapHost,
      port: caixa.imapPort,
      secure: caixa.imapSecure,
      auth: { user: caixa.imapUser, pass: caixa.imapPass },
      logger: false,
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    });

    const mensagens: MensagemRecebida[] = [];
    const lidos: number[] = [];
    await cliente.connect();
    const lock = await cliente.getMailboxLock("INBOX");
    try {
      for await (const item of cliente.fetch({ seen: false }, { source: true, uid: true })) {
        if (!item.source) continue;
        const parsed = await simpleParser(item.source);
        mensagens.push(this.converter(caixa.id, item.uid, parsed));
        lidos.push(item.uid);
      }
      // Marcar como lido só depois de fechar o stream do FETCH: STORE durante o
      // loop faz o ImapFlow esperar o próprio FETCH (deadlock no cadence).
      if (lidos.length) {
        await cliente.messageFlagsAdd(lidos.join(","), ["\\Seen"], { uid: true }).catch(() => undefined);
      }
    } finally {
      lock.release();
      await cliente.logout().catch(() => undefined);
    }
    return mensagens;
  }

  async lerTodas(): Promise<MensagemRecebida[]> {
    const todas: MensagemRecebida[] = [];
    for (const caixa of this.caixas) {
      try {
        todas.push(...(await this.lerCaixa(caixa)));
      } catch (erro) {
        log.warn("imap.falhou", { caixa: caixa.id, erro: erro instanceof Error ? erro.message : String(erro) });
      }
    }
    return todas;
  }

  private converter(caixa: string, uid: number, parsed: ParsedMail): MensagemRecebida {
    const de = parsed.from?.value?.[0]?.address ?? "";
    const assunto = parsed.subject ?? "";
    const texto = parsed.text ?? (typeof parsed.html === "string" ? parsed.html.replace(/<[^>]+>/g, " ") : "");
    const provedorId = parsed.messageId ?? `${caixa}:${uid}`;
    const inReplyToHeader = parsed.headers.get("in-reply-to");
    const inReplyTo = typeof inReplyToHeader === "string" ? inReplyToHeader.replace(/^<|>$/g, "") : null;
    const tipo = this.classificar(de, assunto, texto);
    return {
      caixa,
      uid,
      providerId: provedorId,
      de,
      para: parsed.to && !Array.isArray(parsed.to) ? parsed.to.text : "",
      assunto,
      texto,
      data: parsed.date ?? new Date(),
      messageId: parsed.messageId ?? null,
      inReplyTo,
      tipo,
      bounceDuro: tipo === "bounce" && /permanent|user unknown|does not exist|5\.1\.1|550/i.test(`${assunto} ${texto}`),
    };
  }

  private classificar(de: string, assunto: string, texto: string): MensagemRecebida["tipo"] {
    if (/mailer-daemon|postmaster|delivery status|undelivered|failure notice/i.test(`${de} ${assunto}`)) return "bounce";
    if (/auto(matic)?[- ]?reply|out of office|fora do escrit|ausência|ausencia/i.test(`${assunto} ${texto.slice(0, 500)}`)) return "auto_resposta";
    if (de) return "resposta";
    return "outro";
  }
}

export const emailEngine = new EmailEngine();
