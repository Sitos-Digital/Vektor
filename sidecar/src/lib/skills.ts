import { promises as fs } from "node:fs";
import path from "node:path";

import { faro } from "./faro-client.js";
import { log } from "./logger.js";

const DIR_SKILLS = process.env.SKILLS_DIR?.trim() || path.resolve(process.cwd(), "skills");

export type SkillLocal = {
  slug: string;
  nome: string;
  descricao: string;
  conteudo: string;
  referencias: Array<{ nome: string; conteudo: string }>;
};

async function listarArquivos(dir: string): Promise<string[]> {
  try {
    const entradas = await fs.readdir(dir, { withFileTypes: true });
    return entradas.flatMap((e) => (e.isDirectory() ? [] : [path.join(dir, e.name)]));
  } catch {
    return [];
  }
}

async function lerSkillDaPasta(pasta: string): Promise<SkillLocal | null> {
  const arquivo = path.join(pasta, "SKILL.md");
  try {
    const conteudo = await fs.readFile(arquivo, "utf8");
    const slug = path.basename(pasta);
    const titulo = conteudo.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? slug;
    const descricao = conteudo
      .split(/\r?\n/)
      .find((l) => l.trim() && !l.startsWith("#"))
      ?.trim()
      .slice(0, 400) ?? titulo;
    const contratos = await listarArquivos(path.join(pasta, "contracts"));
    const referencias = await Promise.all(
      contratos.map(async (arquivoContrato) => ({
        nome: path.basename(arquivoContrato),
        conteudo: await fs.readFile(arquivoContrato, "utf8"),
      })),
    );
    return { slug, nome: titulo, descricao, conteudo, referencias };
  } catch {
    return null;
  }
}

export async function lerSkillsLocais(): Promise<SkillLocal[]> {
  try {
    const entradas = await fs.readdir(DIR_SKILLS, { withFileTypes: true });
    const pastas = entradas.filter((e) => e.isDirectory()).map((e) => path.join(DIR_SKILLS, e.name));
    const skills = await Promise.all(pastas.map(lerSkillDaPasta));
    return skills.filter((s): s is SkillLocal => Boolean(s));
  } catch {
    return [];
  }
}

export async function sincronizarSkills(): Promise<void> {
  const skills = await lerSkillsLocais();
  if (!skills.length) {
    log.warn("skills.vazio", { dir: DIR_SKILLS });
    return;
  }
  for (const skill of skills) {
    try {
      await faro.sincronizarSkill(skill);
      log.info("skills.sincronizada", { slug: skill.slug, referencias: skill.referencias.length });
    } catch (erro) {
      log.warn("skills.falhou", { slug: skill.slug, erro: erro instanceof Error ? erro.message : String(erro) });
    }
  }
}

export async function lerSkill(slug: string): Promise<SkillLocal | null> {
  return lerSkillDaPasta(path.join(DIR_SKILLS, slug));
}

export async function lerContrato(nicho: string): Promise<Record<string, unknown> | null> {
  try {
    const bruto = await fs.readFile(path.join(DIR_SKILLS, "vektor-gerador-site", "contracts", `${nicho}.json`), "utf8");
    return JSON.parse(bruto) as Record<string, unknown>;
  } catch {
    return null;
  }
}
