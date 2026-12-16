const path = process.env.SIDECAR_HTTP_PATH || "/health";
const port = process.env.SIDECAR_PORT || 4400;

fetch(`http://127.0.0.1:${port}${path}`)
  .then(async (r) => {
    const texto = await r.text();
    process.stdout.write(texto);
    process.exit(r.ok ? 0 : 1);
  })
  .catch((e) => {
    process.stderr.write(String(e));
    process.exit(1);
  });
