// Executa um worker do sidecar sob demanda (uso de teste/homologacao).
// Uso no Windows (PowerShell, a partir da raiz):
//   cmd /c "docker compose exec -T -e WORKER=expansion sidecar node --input-type=module < scripts\test-apoio\executar-worker.mjs"
const mapa = {
  expansion: "runExpansion",
  enrichment: "runEnrichment",
  media: "runMediaSvg",
  "site-builder": "runSiteBuilder",
  cadence: "runCadence",
  maintenance: "runMaintenance",
};

const worker = process.env.WORKER || "expansion";
const exportName = mapa[worker];
if (!exportName) {
  console.error(`Worker desconhecido: ${worker}. Use um de: ${Object.keys(mapa).join(", ")}`);
  process.exit(1);
}

const { fecharBanco } = await import("./dist/lib/db.js");
try {
  const modulo = await import(`./dist/workers/${worker}.js`);
  const fn = modulo[exportName];
  if (typeof fn !== "function") throw new Error(`Export ${exportName} nao encontrado em dist/workers/${worker}.js`);
  const resultado = await fn();
  console.log(JSON.stringify(resultado, null, 2));
} finally {
  await fecharBanco().catch(() => undefined);
}
