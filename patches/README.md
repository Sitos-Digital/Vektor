# Patches

Mudanças aplicadas sobre os forks, versionadas como `git format-patch` ou
`git diff` (`*.patch`). O clone em `vendor/` é descartável; a fonte de verdade
da mudança é o fork + o patch aqui.

## Fluxo

1. Clone o fork (`vektor-faro`/`vektor-sellbird`) e trabalhe nele, **nunca** em
   `vendor/`.
2. Commit no fork com mensagem no padrão do upstream.
3. Gere o patch:
   ```bash
   git -C ../vektor-faro format-patch -1 --stdout > patches/faro/0001-slug.patch
   ```
4. Rode `make patch` (ou `make setup`) e confirme que aplica limpo no commit
   pinado em `forks.env`.
5. Atualize `forks.env` (`FARO_REF`/`SELLBIRD_REF`) quando o fork já contiver o
   patch; o `apply-patches.sh` ignora patch já aplicado.

## Regras

- Um patch = uma mudança coesa; numere na ordem (`0001-`, `0002-`...).
- Patch não pode reescrever código AGPL do Faro/Sellbird de forma
  incompatível; o fork continua AGPL-3.0 (D15).
- Se o upstream mudar e o patch não aplicar, **atualize o patch**, não force
  `git apply` com `--reject`.
- Patches de banco (`schema.base.prisma`) entram na fase correspondente e
  precisam de `make migrate` no deploy.

## Pastas

| Pasta | Fork | Estado |
| :--- | :--- | :--- |
| [`faro/`](./faro/) | `vektor-faro` (Faro v0.4.0, `33ecb43`) | `0001` dockerignore, `0002` schema, `0003` advisory lock, `0004` opt-out, `0005` Fila Instagram, `0006` build Postgres, `0007` lead reviews, `0008` Rastro `perto` com cidade, `0009` prévia local sem Cloudflare, `0010` identidade visual em `lead_media`. |
| [`sellbird/`](./sellbird/) | `vektor-sellbird` (v0.5.0) | `0001` eventos `email.sent`/`email.bounced`, `0002` `/healthz`; fora do compose da v1 (D14/D42). |
