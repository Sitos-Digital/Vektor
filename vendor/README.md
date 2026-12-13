# vendor

Clones dos forks usados pelo deploy. **Não comite nada aqui** (exceto este
README); o conteúdo é gerado por `make setup` e descartável.

| Caminho | Origem | Ref |
| :--- | :--- | :--- |
| `vendor/faro` | `FARO_REPO` em [`forks.env`](../forks.env) | `FARO_REF`, pinado em `33ecb43` (Faro v0.4.0) |
| `vendor/sellbird` | `SELLBIRD_REPO` (opcional, `CLONE_SELLBIRD=1`) | `SELLBIRD_REF` (`v0.5.0`) |

- O compose estende `vendor/faro/docker-compose.yml`.
- Patches ficam em [`patches/`](../patches/) e são aplicados por
  `make setup`/`make patch`.
- Para atualizar: edite `forks.env`, rode `make update-forks` e `make build`.
- Não edite `vendor/` para valer: a mudança some no próximo `update-forks`.
  Edite o fork `vektor-faro`/`vektor-sellbird` e gere o patch.
