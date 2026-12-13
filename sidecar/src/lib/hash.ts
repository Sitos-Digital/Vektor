import { createHash } from "node:crypto";

export function criarHash(valor: string): string {
  return createHash("sha256").update(valor).digest("hex");
}
