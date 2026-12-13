import { z } from "zod";

import type { NegocioRow, PreviaRow, TouchRow } from "./db.js";
import { faro } from "./faro-client.js";
import { chamarJson } from "./llm.js";
import { lerSkill } from "./skills.js";

export class TextoBloqueado extends Error {}

function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome;
}

function historico(touches: TouchRow[]): string {
  if (!touches.length) return "Nenhum toque anterior.";
  return touches
    .slice(-8)
    .map((t) => `${t.canal}/${t.tentativaTipo} em ${t.enviadoEm?.toISOString().slice(0, 10) ?? "?"} (${t.status})`)
    .join("; ");
}

function fallbackEmail(negocio: NegocioRow, toque: string, link: string | null): { assunto: string; texto: string } {
  const nome = primeiroNome(negocio.nome);
  const cidade = negocio.cidade ? ` em ${negocio.cidade}` : "";
  const previa = link ? `\n\nDeixei uma prévia no ar: ${link}` : "";
  if (toque === "D0") {
    return {
      assunto: `Uma ideia para o ${negocio.nome}`,
      texto: `Olá, ${nome}. Encontrei o ${negocio.nome}${cidade} no Google Maps e percebi que ainda não há um site próprio.${previa}\n\nSe fizer sentido, respondo com os próximos passos.`,
    };
  }
  if (toque === "F1") {
    return {
      assunto: `Re: Uma ideia para o ${negocio.nome}`,
      texto: `Oi, ${nome}, só retomando o contato. A prévia continua disponível${link ? ` em ${link}` : ""}. Quer que eu ajuste alguma coisa?`,
    };
  }
  return {
    assunto: `Re: Uma ideia para o ${negocio.nome}`,
    texto: `Oi, ${nome}, último lembrete por aqui. Se não for o momento, sem problema: responda SAIR e eu não escrevo mais.`,
  };
}

async function checarListaNegra(texto: string): Promise<void> {
  const resposta = await faro.checarListaNegra(texto);
  if (resposta.limpo === false) {
    throw new TextoBloqueado("Texto bloqueado pela lista negra do Faro.");
  }
}

export async function gerarCopyEmail(dados: {
  negocio: NegocioRow;
  previa: PreviaRow | null;
  link: string | null;
  toque: "D0" | "F1" | "F2";
  touches: TouchRow[];
}): Promise<{ assunto: string; texto: string }> {
  const skill = await lerSkill("vektor-copy-multicanal");
  const prompt = `Escreva o e-mail ${dados.toque} de uma cadência B2B em português do Brasil.
Regras: AIDA curta; sem promessas inventadas; sem depoimentos; no máximo 120 palavras; assunto sem clickbait.
Negócio: ${dados.negocio.nome}; cidade: ${dados.negocio.cidade ?? "não informada"}; categoria: ${dados.negocio.categoria ?? "não informada"}.
Prévia: ${dados.link ?? "sem link"}.
Histórico: ${historico(dados.touches)}.
${skill ? `Skill:\n${skill.conteudo.slice(0, 8_000)}` : ""}
Responda JSON: {"assunto":"...","texto":"..."}.`;

  try {
    const schema = z.object({ assunto: z.string().min(3).max(140), texto: z.string().min(20).max(4_000) });
    const copy = await chamarJson("copy", schema, prompt, { leadId: dados.negocio.id, maxTokens: 700 });
    await checarListaNegra(`${copy.assunto}\n${copy.texto}`);
    return copy;
  } catch (erro) {
    if (erro instanceof TextoBloqueado) throw erro;
    const fallback = fallbackEmail(dados.negocio, dados.toque, dados.link);
    await checarListaNegra(`${fallback.assunto}\n${fallback.texto}`);
    return fallback;
  }
}

export async function gerarCopyWhatsApp(dados: {
  negocio: NegocioRow;
  link: string | null;
  touches: TouchRow[];
}): Promise<string> {
  const prompt = `Escreva uma mensagem curta de WhatsApp (máximo 350 caracteres) para ${dados.negocio.nome}, retomando o contato por e-mail sem repetir o texto. Tom humano, sem pressão, com uma pergunta simples. Link da prévia: ${dados.link ?? "sem link"}. Histórico: ${historico(dados.touches)}. Responda apenas o texto.`;
  try {
    const schema = z.object({ texto: z.string().min(10).max(350) });
    const r = await chamarJson("copy", schema, prompt, { leadId: dados.negocio.id, maxTokens: 250 });
    await checarListaNegra(r.texto);
    return r.texto;
  } catch (erro) {
    if (erro instanceof TextoBloqueado) throw erro;
    const nome = primeiroNome(dados.negocio.nome);
    const texto = `Oi, ${nome}! Te mandei um e-mail com uma prévia do site. Posso te mostrar por aqui também?${dados.link ? ` ${dados.link}` : ""}`;
    await checarListaNegra(texto);
    return texto;
  }
}

export async function gerarCopyInstagram(dados: {
  negocio: NegocioRow;
  link: string | null;
}): Promise<string> {
  const nome = primeiroNome(dados.negocio.nome);
  const texto = `Oi, ${nome}! Vi o perfil de vocês e montei uma prévia de site para o negócio. Posso mandar o link?${dados.link ? ` ${dados.link}` : ""}`;
  await checarListaNegra(texto);
  return texto;
}
