import net from "node:net";
import { promises as dns } from "node:dns";

import { env } from "../env.js";
import { log } from "../logger.js";

export type ResultadoSmtp = "valido" | "invalido" | "indeterminado";

type RespostaSmtp = { codigo: number; linhas: string[] };

class SessaoSmtp {
  private buffer = "";
  private pendentes: Array<(valor: RespostaSmtp) => void> = [];
  private acumuladas: string[] = [];
  private codigo = 0;

  constructor(private readonly socket: net.Socket) {
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => this.receber(chunk));
    socket.on("error", () => this.falhar());
    socket.on("close", () => this.falhar());
  }

  private receber(chunk: string): void {
    this.buffer += chunk;
    for (;;) {
      const fim = this.buffer.indexOf("\r\n");
      if (fim < 0) return;
      const linha = this.buffer.slice(0, fim).trim();
      this.buffer = this.buffer.slice(fim + 2);
      if (!linha) continue;
      if (!this.acumuladas.length) this.codigo = Number(linha.slice(0, 3));
      this.acumuladas.push(linha);
      if (/^\d{3} /.test(linha)) {
        const resposta = { codigo: this.codigo, linhas: this.acumuladas };
        this.acumuladas = [];
        this.pendentes.shift()?.(resposta);
      }
    }
  }

  private falhar(): void {
    this.pendentes.splice(0).forEach((cb) => cb({ codigo: 0, linhas: [] }));
  }

  ler(timeoutMs: number): Promise<RespostaSmtp> {
    return new Promise<RespostaSmtp>((resolve) => {
      let resolvido = false;
      let timer: NodeJS.Timeout;
      const concluir = (valor: RespostaSmtp) => {
        if (resolvido) return;
        resolvido = true;
        clearTimeout(timer);
        resolve(valor);
      };
      timer = setTimeout(() => {
        const indice = this.pendentes.indexOf(concluir);
        if (indice >= 0) this.pendentes.splice(indice, 1);
        concluir({ codigo: 0, linhas: [] });
      }, timeoutMs);
      this.pendentes.push(concluir);
    });
  }

  async enviar(linha: string, timeoutMs: number): Promise<RespostaSmtp> {
    const resposta = this.ler(timeoutMs);
    this.socket.write(`${linha}\r\n`);
    return resposta;
  }

  fechar(): void {
    this.socket.end();
    this.socket.destroy();
  }
}

async function conectar(host: string, timeoutMs: number): Promise<SessaoSmtp | null> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port: 25 });
    socket.setTimeout(timeoutMs);
    const sessao = new SessaoSmtp(socket);
    const encerrar = (resultado: SessaoSmtp | null) => {
      socket.removeAllListeners("connect");
      socket.removeAllListeners("timeout");
      resolve(resultado);
    };
    socket.once("connect", () => encerrar(sessao));
    socket.once("timeout", () => {
      socket.destroy();
      encerrar(null);
    });
    socket.once("error", () => encerrar(null));
  });
}

/** Sonda SMTP sem enviar mensagem: EHLO → MAIL FROM → RCPT TO → QUIT. */
export async function sondarEmail(email: string): Promise<ResultadoSmtp> {
  if (!env.smtpProbe) return "indeterminado";
  const [local, dominio] = email.trim().toLowerCase().split("@");
  if (!local || !dominio) return "invalido";

  const timeout = env.smtpProbeTimeoutMs;
  let sessao: SessaoSmtp | null = null;
  try {
    const mxs = await dns.resolveMx(dominio);
    if (!mxs.length) return "invalido";
    const ordenados = mxs.sort((a, b) => a.priority - b.priority);
    for (const mx of ordenados.slice(0, 2)) {
      sessao = await conectar(mx.exchange, timeout);
      if (sessao) break;
    }
    if (!sessao) return "indeterminado";

    const saudacao = await sessao.ler(timeout);
    if (saudacao.codigo !== 220) return "indeterminado";

    const ehlo = await sessao.enviar("EHLO vektor.local", timeout);
    if (ehlo.codigo !== 250) return "indeterminado";

    const mail = await sessao.enviar(`MAIL FROM:<${env.smtpProbeFrom}>`, timeout);
    if (mail.codigo !== 250) return "indeterminado";

    const rcpt = await sessao.enviar(`RCPT TO:<${email}>`, timeout);
    await sessao.enviar("QUIT", Math.min(timeout, 2_000)).catch(() => undefined);

    if ([250, 251, 252].includes(rcpt.codigo)) return "valido";
    if (rcpt.codigo >= 550 && rcpt.codigo <= 553) return "invalido";
    return "indeterminado";
  } catch (erro) {
    log.debug("smtp.probe_falhou", { email: email.replace(/^(.{2}).*(@.*)$/, "$1***$2"), erro: erro instanceof Error ? erro.message : String(erro) });
    return "indeterminado";
  } finally {
    sessao?.fechar();
  }
}
