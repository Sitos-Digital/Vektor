import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import { fecharBanco, pool } from "./lib/db.js";
import { env } from "./lib/env.js";
import { estadoLlm } from "./lib/llm.js";
import { log } from "./lib/logger.js";
import { iniciarWorkers, pararWorkers, statusWorkers } from "./workers/runner.js";

if (!env.databaseUrl) {
  console.error("[sidecar] DATABASE_URL não definido.");
  process.exit(1);
}

const iniciadoEm = new Date();

function json(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? "/", "http://sidecar");

  if (req.method === "GET" && url.pathname === "/") {
    json(res, 200, {
      servico: "vektor-sidecar",
      versao: process.env.npm_package_version ?? "0.2.0",
      desde: iniciadoEm.toISOString(),
      dryRun: env.dryRun,
      rotas: ["/health", "/workers"],
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/workers") {
    json(res, 200, { workers: statusWorkers() });
    return;
  }

  if (req.method === "GET" && url.pathname === "/health") {
    try {
      await pool.query("select 1");
      json(res, 200, {
        ok: true,
        db: "ok",
        desde: iniciadoEm.toISOString(),
        dryRun: env.dryRun,
        workers: statusWorkers(),
        llm: estadoLlm(),
      });
    } catch (erro) {
      log.error("health.db", { erro: erro instanceof Error ? erro.message : String(erro) });
      json(res, 503, { ok: false, db: "indisponivel" });
    }
    return;
  }

  json(res, 404, { erro: "rota_nao_encontrada" });
}

const server = createServer((req, res) => {
  void handle(req, res).catch((erro: unknown) => {
    log.error("http.erro", { erro: erro instanceof Error ? erro.message : String(erro) });
    if (!res.headersSent) json(res, 500, { erro: "erro_interno" });
    else res.end();
  });
});

async function aguardarBanco(): Promise<void> {
  let tentativa = 0;
  for (;;) {
    try {
      await pool.query("select 1");
      log.info("sidecar.db_ok");
      return;
    } catch (erro) {
      tentativa += 1;
      const espera = Math.min(30_000, 1_000 * 2 ** Math.min(tentativa, 5));
      log.error("sidecar.db_indisponivel", {
        tentativa,
        esperaSegundos: espera / 1000,
        erro: erro instanceof Error ? erro.message : String(erro),
      });
      await new Promise((resolve) => setTimeout(resolve, espera));
    }
  }
}

async function iniciar(): Promise<void> {
  await aguardarBanco();
  await iniciarWorkers();
}

let encerrando = false;
function encerrar(sinal: string): void {
  if (encerrando) return;
  encerrando = true;
  log.info("sidecar.encerrando", { sinal });
  pararWorkers();
  server.close(() => {
    void fecharBanco().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 15_000).unref();
}

process.on("SIGTERM", () => encerrar("SIGTERM"));
process.on("SIGINT", () => encerrar("SIGINT"));

server.listen(env.sidecarPort, "0.0.0.0", () => {
  log.info("sidecar.http", { porta: env.sidecarPort, dryRun: env.dryRun });
  void iniciar();
});
