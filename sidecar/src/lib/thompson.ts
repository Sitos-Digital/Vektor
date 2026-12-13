import type { CellRow } from "./db.js";

/** Amostra Beta(alpha, beta) via duas Gamas (Marsaglia-Tsang). */
function amostrarGama(k: number): number {
  if (k < 1) return amostrarGama(k + 1) * Math.pow(Math.random(), 1 / k);
  const d = k - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = gaussiana();
    const v = Math.pow(1 + c * x, 3);
    if (v <= 0) continue;
    const u = Math.random();
    if (u < 1 - 0.0331 * x ** 4) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

function gaussiana(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function amostrarBeta(alpha: number, beta: number): number {
  const a = amostrarGama(Math.max(0.01, alpha));
  const b = amostrarGama(Math.max(0.01, beta));
  return a / (a + b);
}

/** Célula com maior amostra Beta(alpha, beta); empate pela menos coletada. */
export function escolherCelula(celulas: CellRow[]): CellRow | null {
  if (!celulas.length) return null;
  return [...celulas].sort((a, b) => {
    const diff = amostrarBeta(b.alpha, b.beta) - amostrarBeta(a.alpha, a.beta);
    if (Math.abs(diff) > 1e-9) return diff;
    return (a.ultimaColeta?.getTime() ?? 0) - (b.ultimaColeta?.getTime() ?? 0);
  })[0] ?? null;
}
