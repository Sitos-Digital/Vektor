/**
 * Score de qualificação (docs/score.md), versão score_v1.
 * A ordem site → contato → empresa é garantida por tetos, não só por pesos.
 */
export const SCORE_VERSAO = "score_v1";

export type StatusSite = "nenhum" | "social" | "parqueado" | "fora_do_ar" | "proprio_ativo";

export type ScoreInput = {
  statusSite: StatusSite;
  dominioProprio?: boolean;
  temMx?: boolean;
  whatsapp?: string | null;
  telefone?: string | null;
  emailVerificado?: boolean;
  emailInferido?: boolean;
  instagram?: string | null;
  nota?: number | null;
  avaliacoes?: number | null;
  endereco?: string | null;
  categoria?: string | null;
  linkMaps?: string | null;
  foto?: string | null;
};

export type ScoreResult = {
  versao: typeof SCORE_VERSAO;
  score: number;
  tetoSite: number;
  faixa: "qualificado" | "reavaliar" | "descartado";
  hardStop: boolean;
  motivo?: "site_ativo" | "sem_contato" | "score_baixo";
  canais: string[];
  detalhe: {
    site: { status: StatusSite; pontos: number; teto: number };
    bonusMx: number;
    contato: { whatsapp: number; telefone: number; emailVerificado: number; emailInferido: number; instagram: number; total: number };
    empresa: { nota: number; avaliacoes: number; endereco: number; categoria: number; linkMaps: number; foto: number; instagram: number; total: number };
    soma: number;
    score: number;
  };
};

const PONTOS_SITE: Record<Exclude<StatusSite, "proprio_ativo">, { pontos: number; teto: number }> = {
  nenhum: { pontos: 50, teto: 100 },
  social: { pontos: 45, teto: 90 },
  parqueado: { pontos: 30, teto: 65 },
  fora_do_ar: { pontos: 20, teto: 55 },
};

const digitos = (valor: string | null | undefined) => (valor ?? "").replace(/\D/g, "");
const temWhatsapp = (valor: string | null | undefined) => digitos(valor).length >= 10;
const temTelefone = (valor: string | null | undefined) => digitos(valor).length >= 8;

function pontosNota(nota?: number | null): number {
  if (nota === null || nota === undefined) return 0;
  if (nota >= 4.5) return 6;
  if (nota >= 4) return 4;
  if (nota >= 3) return 2;
  return 0;
}

function pontosAvaliacoes(avaliacoes?: number | null): number {
  if (avaliacoes === null || avaliacoes === undefined) return 0;
  if (avaliacoes >= 100) return 4;
  if (avaliacoes >= 30) return 3;
  if (avaliacoes >= 10) return 2;
  if (avaliacoes >= 3) return 1;
  return 0;
}

export function calcularScore(input: ScoreInput): ScoreResult {
  const site = PONTOS_SITE[input.statusSite as Exclude<StatusSite, "proprio_ativo">] ?? PONTOS_SITE.nenhum;
  const hardStop = input.statusSite === "proprio_ativo";
  const tetoSite = hardStop ? 0 : site.teto;

  const whatsapp = temWhatsapp(input.whatsapp) ? 15 : 0;
  const telefone = temTelefone(input.telefone) && digitos(input.telefone) !== digitos(input.whatsapp) ? 8 : 0;
  const emailVerificado = input.emailVerificado ? 20 : 0;
  const emailInferido = !input.emailVerificado && input.emailInferido ? 10 : 0;
  const temContatoDireto = Boolean(whatsapp || telefone || emailVerificado || emailInferido);
  // Instagram preenche o que falta do contato, mas sozinho não qualifica:
  // o canal 3 só entra depois da escalada (docs/score.md, caso 8).
  const instagramContato = temContatoDireto && input.instagram?.trim() ? 5 : 0;
  const totalContatoBruto = whatsapp + telefone + emailVerificado + emailInferido + instagramContato;
  const totalContato = Math.min(35, totalContatoBruto);

  const nota = pontosNota(input.nota);
  const avaliacoes = pontosAvaliacoes(input.avaliacoes);
  const endereco = input.endereco?.trim() ? 1 : 0;
  const categoria = input.categoria?.trim() ? 1 : 0;
  const linkMaps = input.linkMaps?.trim() ? 1 : 0;
  const foto = input.foto?.trim() ? 1 : 0;
  const instagramEmpresa = input.instagram?.trim() ? 1 : 0;
  const totalEmpresaBruto = nota + avaliacoes + endereco + categoria + linkMaps + foto + instagramEmpresa;
  const totalEmpresa = Math.min(15, totalEmpresaBruto);

  const bonusMx = input.dominioProprio && input.temMx && !hardStop ? 10 : 0;
  const soma = hardStop ? 0 : site.pontos + bonusMx + totalContato + totalEmpresa;
  const score = hardStop ? 0 : Math.min(soma, tetoSite);

  const canais = [
    temWhatsapp(input.whatsapp) ? "whatsapp" : "",
    temTelefone(input.telefone) ? "telefone" : "",
    input.emailVerificado || input.emailInferido ? "email" : "",
  ].filter(Boolean);

  let faixa: ScoreResult["faixa"];
  let motivo: ScoreResult["motivo"];
  if (hardStop) {
    faixa = "descartado";
    motivo = "site_ativo";
  } else if (score >= 60) {
    if (canais.length) faixa = "qualificado";
    else {
      faixa = "reavaliar";
      motivo = "sem_contato";
    }
  } else if (score >= 45) {
    faixa = "reavaliar";
  } else {
    faixa = "descartado";
    motivo = "score_baixo";
  }

  return {
    versao: SCORE_VERSAO,
    score,
    tetoSite,
    faixa,
    hardStop,
    ...(motivo ? { motivo } : {}),
    canais,
    detalhe: {
      site: { status: input.statusSite, pontos: hardStop ? 0 : site.pontos, teto: tetoSite },
      bonusMx,
      contato: {
        whatsapp, telefone, emailVerificado, emailInferido, instagram: instagramContato,
        total: totalContato,
      },
      empresa: {
        nota, avaliacoes, endereco, categoria, linkMaps, foto, instagram: instagramEmpresa,
        total: totalEmpresa,
      },
      soma,
      score,
    },
  };
}
