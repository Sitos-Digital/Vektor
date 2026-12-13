type Nivel = "debug" | "info" | "warn" | "error";

export type ContextoLog = Record<string, unknown> & { leadId?: string | null; worker?: string };

function escrever(nivel: Nivel, evento: string, contexto: ContextoLog = {}): void {
  const linha = {
    ts: new Date().toISOString(),
    nivel,
    evento,
    ...contexto,
  };
  const texto = JSON.stringify(linha);
  if (nivel === "error") console.error(texto);
  else if (nivel === "warn") console.error(texto);
  else console.log(texto);
}

export const log = {
  debug: (evento: string, contexto?: ContextoLog) => escrever("debug", evento, contexto),
  info: (evento: string, contexto?: ContextoLog) => escrever("info", evento, contexto),
  warn: (evento: string, contexto?: ContextoLog) => escrever("warn", evento, contexto),
  error: (evento: string, contexto?: ContextoLog) => escrever("error", evento, contexto),
};

export function erroResumido(erro: unknown): string {
  if (erro instanceof Error) return `${erro.name}: ${erro.message}`;
  return String(erro);
}
