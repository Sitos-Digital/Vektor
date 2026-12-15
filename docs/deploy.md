# Deploy na VPS

Passo a passo para sair de uma VPS limpa (**Contabo, 6 vCPU, 12 GB RAM,
Rocky Linux 10, 200 GB NVMe**) até o painel do Faro no ar, com Postgres,
sidecar, backups e observabilidade. A stack é um único `docker-compose.yml` que **estende** o
compose do Faro em `vendor/faro`; os forks são clonados por `make setup`.

> O código existe, mas ainda **não foi homologado** com Postgres, SMTP/IMAP,
> Playwright e APIs externas reais. Este documento cobre a infraestrutura; o
> funil completo está em `docs/tasks/`.

## 0. Antes do clone

O clone só funciona quando o código já estiver em um repositório Git remoto.
**Este diretório de trabalho não tem `.git`**: antes de clonar na VPS, crie o
repositório `vektor` no GitHub/GitLab, faça o commit e o push.

- [ ] Repositório `vektor` remoto criado e com o commit atual.
- [ ] Fork `vektor-faro` criado; `FARO_REF` apontando para o commit do fork
  (ou para o upstream `33ecb43` enquanto o fork for espelho).
- [ ] Fork `vektor-sellbird` criado, se for usar; ele fica fora do compose da v1.
- [ ] Acesso Git da VPS ao `Vektor` privado (PAT fine-grained somente leitura; **deploy keys estão desabilitadas na organização**).
- [ ] VPS Rocky Linux 10 com 6 vCPU, 12 GB, 200 GB NVMe e pelo menos 40 GB
  livres em `/var/lib/docker`.
- [ ] Usuário `vektor`, SSH por chave e `sudo` funcionando.
- [ ] `git`, `make`, `openssl`, `curl`, `tar`, `unzip` instalados.
- [ ] Docker Engine + Compose **v2.24+** instalados; `docker run hello-world` ok.
- [ ] `firewalld` com 22/80/443 e SELinux em `Enforcing` com `container-selinux`.
- [ ] Swap de 4 GB ativo.
- [ ] DNS do painel (`painel.seudominio.com`) apontando para a VPS (pode
  propagar depois do clone, mas antes do Caddy).
- [ ] Valores de `APP_URL`, `PAINEL_DOMINIO` e `ACME_EMAIL` definidos.
- [ ] Contas/chaves prontas: Cloudflare Pages, Mercado Pago, LLM, OpenSERP,
  Apollo, Places, 3 caixas Hostinger, R2 e Telegram.

Não copie o `.env` local: ele não existe no repositório e será gerado por
`make setup`. `vendor/` e `sidecar/node_modules/` também são gerados.

## 1. Topologia

| Serviço | Imagem/build | Porta | RAM (limite) |
| :--- | :--- | :--- | ---: |
| `postgres` | `postgres:16-alpine` | interna 5432 | 1024 MB |
| `sistema` | build `vendor/faro` | `127.0.0.1:3000` | 1536 MB |
| `rastro` | build `vendor/faro/servicos/rastro` | interna 4310 | 2048 MB |
| `whatsapp` | build `vendor/faro/servicos/whatsapp` | interna 4320 | 512 MB |
| `voz` | build `vendor/faro/servicos/voz` | interna 4330 | 256 MB |
| `faro-monitor` | `node:22-alpine` (bind de `servicos/monitor`) | interna | 64 MB |
| `sidecar` | build `./sidecar` | interna 4400 | 2048 MB |
| `beszel` | `henrygd/beszel:0.21.2` | `127.0.0.1:8090` | 128 MB |
| `beszel-agent` *(profile monitoring)* | `henrygd/beszel-agent:0.21.2` | host 45876 | 128 MB |
| `uptime-kuma` *(profile monitoring)* | `louislam/uptime-kuma:2.5.13` | `127.0.0.1:3001` | 256 MB |
| `caddy` *(profile proxy)* | `caddy:2.11.9-alpine` | 80/443 | 128 MB |

Soma dos limites da stack base: **7,4 GB**. Com monitoring + proxy: **7,9 GB**.
Os limites são teto, não reserva: o alvo é **< 1,8 GB em repouso** e
**< 3,5 GB no pico de um Chromium**, medidos no Beszel.

### Hardware recomendado após o sidecar com Playwright

| Perfil | vCPU | RAM | NVMe | Swap | Observação |
| :--- | ---: | ---: | ---: | ---: | :--- |
| **Sua VPS (recomendada)** | **6** | **12 GB** | **200 GB** | **4 GB** | Folga boa para build, auditoria, Kuma/Caddy e picos; é o alvo deste guia. |
| **Piloto mínimo** | 4 | 8 GB | 100 GB | 2 GB | Funciona, mas com menos folga; evite Kuma/Caddy se apertar. |
| **Confortável** | 6 | 16 GB | 200 GB | 4 GB | Sobra para concorrência, builds e crescimento. |
| **Não recomendado** | 4 | 6 GB | 80 GB | 4 GB | Só com stack reduzida; risco real de OOM no build ou Chromium. |

Estimativa de consumo real (não limite): **1,5–2,2 GB** em repouso,
**2,8–4,0 GB** durante um Chromium e **3,5–4,8 GB** no pico de auditoria com
Faro/Postgres/WhatsApp ativos. Com 12 GB, os tetos de 7,9 GB + build ainda
deixam cerca de 2–3 GB livres. Builds de imagem (Next + Playwright) pedem mais
1,5–2,5 GB; faça build com a stack parada ou com swap.

Disco: as imagens Docker do Rastro e do sidecar usam Playwright/Chromium e
ocupam **~8 GB**; com 200 GB NVMe há folga para volumes, cache de build,
uploads e 14 dias de backup local. Os sites entregues ficam no Cloudflare
Pages; o disco da VPS não hospeda os sites.

Rede: `vektor_net`. Volumes: `vektor_postgres_data`, `vektor_dados`,
`vektor_rastro`, `vektor_sessao`, `vektor_vozes`, `vektor_beszel_data`,
`vektor_beszel_agent_data`, `vektor_kuma_data`, `vektor_caddy_data`,
`vektor_caddy_config`.

## 2. Pré-requisitos

- VPS com **Rocky Linux 10** (RHEL-compatible), 6 vCPU, 12 GB RAM, 200 GB NVMe e acesso SSH por chave.
- Domínio no Cloudflare (o painel usa um subdomínio, ex. `painel.seudominio.com`).
- Contas/chaves que ficam **no painel do Faro**, não no `.env`:
  Cloudflare Pages (`faro-previas`), Mercado Pago, provedor de LLM,
  Serper/Google Places, Apollo.
- 3 caixas de e-mail aquecidas em domínio separado (Hostinger) para o motor
  SMTP/IMAP do sidecar (D14/D30).
- Projeto R2 (ou outro S3) para backup.
- Bot do Telegram para alertas.

## 3. Preparar a VPS

```bash
# como root, uma vez (Rocky Linux 10)
useradd -m -G wheel -s /bin/bash vektor
passwd vektor          # senha forte só para o sudo; o login continua por chave
mkdir -p /home/vektor/.ssh
cp /root/.ssh/authorized_keys /home/vektor/.ssh/authorized_keys
chown -R vektor:vektor /home/vektor/.ssh
chmod 700 /home/vektor/.ssh
chmod 600 /home/vektor/.ssh/authorized_keys
```

No seu micro, copie a chave e desabilite senha:

```bash
ssh-copy-id vektor@IP_DA_VPS
ssh vektor@IP_DA_VPS
sudo sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
sudo systemctl reload sshd
```

Pacotes base, SELinux, firewall, fuso, atualizações e swap:

```bash
sudo dnf -y update
sudo dnf -y install epel-release
sudo dnf -y install make git curl ca-certificates nano tar unzip \
  firewalld fail2ban chrony dnf-automatic policycoreutils-python-utils libselinux-utils
sudo systemctl enable --now firewalld chronyd fail2ban dnf-automatic.timer
sudo timedatectl set-timezone America/Sao_Paulo   # o app grava datas em UTC

# Rocky/RHEL: firewalld, não ufw. Docker publica 80/443; o painel fica em loopback.
sudo firewall-cmd --permanent --add-service=ssh
sudo firewall-cmd --permanent --add-service=http
sudo firewall-cmd --permanent --add-service=https
sudo firewall-cmd --permanent --add-port=443/udp
sudo firewall-cmd --reload
sudo firewall-cmd --list-all

# SELinux fica Enforcing. O compose usa :z nos bind mounts (skills, Caddyfile,
# monitor) para o container acessar os arquivos. Se houver bloqueio:
getenforce
sudo ausearch -m avc -ts recent

# swap de 4 GB (build do Next/Playwright e pico do Chromium)
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-vektor.conf
sudo sysctl --system
```

Docker Engine + Compose v2 (≥ 2.24; o compose usa `!override`):

```bash
sudo dnf -y install dnf-plugins-core container-selinux
# Rocky 10 usa DNF5; se o comando antigo --add-repo não existir:
sudo dnf config-manager addrepo --from-repofile=https://download.docker.com/linux/rhel/docker-ce.repo
sudo dnf -y install --allowerasing docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo usermod -aG docker vektor
newgrp docker
docker compose version
```

Se `docker.service` falhar no Rocky 10 com erro de `addrtype` / `NAT chain DOCKER`,
o kernel não tem o módulo `xt_addrtype` carregado. Tente primeiro:

```bash
sudo modprobe xt_addrtype
sudo systemctl reset-failed docker.service
sudo systemctl start docker
```

Se o módulo não existir no kernel, use o backend nftables do Docker 29+ (o
Rocky 10 já usa nftables):

```bash
echo 'net.ipv4.ip_forward=1' | sudo tee /etc/sysctl.d/99-docker.conf
sudo sysctl --system

sudo mkdir -p /etc/docker
cat <<'EOF' | sudo tee /etc/docker/daemon.json
{
  "firewall-backend": "nftables"
}
EOF

sudo systemctl reset-failed docker.service
sudo systemctl start docker
sudo docker run --rm hello-world
```

> `newgrp` abre um shell novo; se preferir, saia e entre de novo por SSH.
> No Rocky, mantenha o SELinux em `Enforcing`; não desligue por conveniência.
> O Docker publica portas via iptables/nftables, então confirme com
> `sudo ss -lntp` que só 22/80/443 estão expostos.

### 3.1 Acesso ao `Vektor` privado (sem deploy key)

Deploy keys estão desabilitadas na organização `Sitos-Digital`. Use um
**fine-grained PAT somente leitura**:

1. GitHub → Settings → Developer settings → Fine-grained tokens → Generate new.
2. Resource owner: `Sitos-Digital`.
3. Repository access: **Only select repositories** → `Sitos-Digital/Vektor`.
4. Permissions: **Contents: Read-only** (Metadata é automático).
5. Expiração curta (30–90 dias) e gere o token.

Na VPS, como `vektor`, guarde o token sem colocá-lo no histórico:

```bash
mkdir -p ~/.config/vektor && chmod 700 ~/.config/vektor
read -rsp 'GitHub PAT: ' GH_PAT && echo
printf '%s' "$GH_PAT" > ~/.config/vektor/github_token
chmod 600 ~/.config/vektor/github_token
unset GH_PAT

git config --global credential.helper \
  '!f() { echo "username=x-access-token"; echo "password=$(cat $HOME/.config/vektor/github_token)"; }; f'
```

Teste:

```bash
git ls-remote https://github.com/Sitos-Digital/Vektor.git HEAD
```

O token nunca vai para a URL do `origin`; o credential helper lê o arquivo
`github_token` com permissão `600`. Os forks `vektor-faro` e `vektor-sellbird`
são públicos e continuam por HTTPS sem autenticação. Para não usar PAT, a
alternativa é uma GitHub App instalada na organização com permissão
`Contents: Read`; o fluxo é mais burocrático e não é necessário para o piloto.

## 4. Clonar o vektor e usar os forks da org

```bash
sudo mkdir -p /opt/vektor
sudo chown vektor:vektor /opt/vektor
git clone https://github.com/Sitos-Digital/Vektor.git /opt/vektor
cd /opt/vektor
```

Os dois forks já estão na organização **Sitos-Digital** (D17/D42). A branch
`vektor` de cada um contém o commit pinado com os patches já commitados:

| Fork | Upstream | Branch/ref |
| :--- | :--- | :--- |
| [`Sitos-Digital/vektor-faro`](https://github.com/Sitos-Digital/vektor-faro) | `joaovitormarquesdev/faro` (AGPL-3.0) | `vektor` — `2c86dad224c4d1d017ce72e253b889795c0f8954` |
| [`Sitos-Digital/vektor-sellbird`](https://github.com/Sitos-Digital/vektor-sellbird) | `ethanplusai/sellbird` (AGPL-3.0) | `vektor` — `19fe456c38bebef34deaa1495cb1c5e6976b3f72` |

O [`forks.env`](../forks.env) já aponta para os dois. Só altere se for usar
outra organização:

```bash
FARO_REPO="https://github.com/Sitos-Digital/vektor-faro.git"
FARO_REF="2c86dad224c4d1d017ce72e253b889795c0f8954"
SELLBIRD_REPO="https://github.com/Sitos-Digital/vektor-sellbird.git"
SELLBIRD_REF="19fe456c38bebef34deaa1495cb1c5e6976b3f72"
```

O `make setup` clona o fork no ref pinado e confirma que os patches já estão
aplicados. O Sellbird fica fora do compose da v1; `CLONE_SELLBIRD=1` só é
necessário para preparar o fork.

Patches futuros: commit no fork, `git format-patch -1 --stdout > patches/faro/000N-slug.patch`,
atualize `FARO_REF` e rode `make update-forks && make build`.

> `vendor/` é descartável e está no `.gitignore`. Nunca edite `vendor/faro`
> para valer; a mudança some no próximo `make update-forks`.
>
> O patch `0001-dockerignore.patch` já entra no primeiro `make setup`. Ele
> impede que `.env`, `.git`, `dados/` e `node_modules` vão para a imagem do
> Faro — o upstream não tem `.dockerignore`.

## 5. Configurar o `.env`

```bash
cp .env.example .env
# ou deixe o make setup criar
nano .env
```

Obrigatório revisar:

| Variável | Valor |
| :--- | :--- |
| `APP_URL` | URL pública do painel, ex. `https://painel.seudominio.com` |
| `PAINEL_DOMINIO` | mesmo host, sem esquema |
| `ACME_EMAIL` | e-mail para o Let's Encrypt (Caddy) |
| `POSTGRES_PASSWORD` | `__GERAR__` → gerado pelo `make setup` |
| `APP_SECRET` | `__GERAR__` → gerado; **nunca troque depois de cadastrar chaves no painel** |
| `RASTRO_TOKEN`, `WHATSAPP_TOKEN`, `VOZ_TOKEN` | `__GERAR__` |
| `R2_*`, `AWS_*` | backup (opcional no primeiro boot) |
| `TELEGRAM_*` | alertas (opcional) |

O `DATABASE_URL` é derivado de `POSTGRES_*` por `make setup`
(`postgresql://vektor:<senha>@postgres:5432/faro`). As chaves de Cloudflare,
Mercado Pago, LLM e Apollo **não entram no `.env`**: são cadastradas no painel
e cifradas no banco com `APP_SECRET` (AES-256).

Depois de mudar `APP_URL`, tokens ou qualquer valor do `.env`, rode
`make setup` (regenera `vendor/faro/.env`) e `make recreate` — senão o painel
continua com o ambiente antigo.

## 6. Subir

```bash
make setup     # .env, forks em vendor/, patches, vendor/faro/.env mínimo
make up        # build do Faro + sidecar, Postgres, Beszel hub
make health    # API, Postgres, sidecar, RAM, disco
```

O primeiro build baixa o Chromium do rastro e pode levar alguns minutos. Se a
VPS tiver pouca RAM livre, construa um por vez:

```bash
docker compose build sistema
docker compose build rastro
docker compose build sidecar
make up
```

Acompanhe:

```bash
make logs-faro
make logs-sidecar
docker stats --no-stream
```

## 6.1 Sidecar (workers, LLM e e-mail)

O sidecar sobe junto com a stack, mas começa em **`SIDECAR_DRY_RUN=1`**: ele
conecta no Postgres e expõe `/health`, porém não coleta, não chama LLM e não
envia e-mail. Depois de validar o painel:

1. Crie uma chave em **API e chaves** e preencha `FARO_API_KEY`.
2. Preencha `OPENCODE_API_KEY` (Zen), `OPENSERP_URL/API_KEY`,
   `APOLLO_API_KEY` e, se for coletar fotos, `GOOGLE_PLACES_API_KEY`.
3. Configure `EMAIL_BOXES` (JSON entre aspas simples) com as 3 caixas.
4. Confira `EXPANSION_*`, `RETENCAO_DIAS` e `LLM_*_BUDGET_BRL`.
5. Troque `SIDECAR_DRY_RUN=0` e rode `make recreate`.
6. Acompanhe `make logs-sidecar`, `curl http://127.0.0.1:.../health` via
   `docker compose exec sidecar` ou `GET /workers`.

O sidecar usa o mesmo advisory lock do rastro antes de abrir o Chromium. Se
o rastro estiver com o browser aberto, a auditoria espera o lock; o rastro
fecha o browser ocioso após `RASTRO_IDLE_CLOSE_MS`.

## 7. Primeiro acesso ao painel

Sem Caddy, use um túnel SSH (a porta 3000 está em loopback):

```bash
ssh -L 3000:127.0.0.1:3000 vektor@IP_DA_VPS
# abra http://localhost:3000
```

Com TLS automático:

```bash
# DNS: painel.seudominio.com → IP da VPS
# Cloudflare: deixe DNS-only (nuvem cinza) na primeira emissão
make up-proxy
# depois de emitir o certificado, pode ligar o proxy laranja com Full (strict)
```

No painel:

1. Crie a conta do operador.
2. **Conexões**: cadastre Cloudflare Pages (`faro-previas`), Mercado Pago,
   LLM, Serper/Places e Apollo.
3. **Chaves de API**: crie uma chave Bearer para o sidecar.
4. **WhatsApp**: escaneie o QR (a sessão fica em `vektor_sessao`).
5. **Rastro**: confirme `GOOGLE_MAPS_HEADLESS=1` e o limite horário.
6. Rode `GET /api/v1` com a chave para confirmar o mapa da API.
7. O `faro-monitor` chama `POST /api/v1/sites/checar` a cada 5 minutos
   (`MONITOR_MINUTOS`), sem Uptime Kuma no caminho dos sites de clientes.

```bash
CHAVE="cole-a-chave"
curl -s https://painel.seudominio.com/api/v1 \
  -H "Authorization: Bearer $CHAVE" | head
```

> A sessão do WhatsApp e o `APP_SECRET` são segredos. Se perder o
> `APP_SECRET`, as chaves cifradas no banco não podem ser lidas e precisam ser
> cadastradas de novo.

## 8. Beszel, Telegram e Uptime Kuma

O hub sobe com a stack base. O Caddy (profile `proxy`) publica o Beszel em
`beszel.getsitos.digital` (`BESZEL_DOMINIO`, padrão) atrás do TLS automático,
então crie o registro DNS `A` apontando para a VPS antes de subir o proxy.
Também é possível acessar por túnel SSH:

```bash
ssh -L 8090:127.0.0.1:8090 vektor@IP_DA_VPS
# http://localhost:8090 ou https://beszel.getsitos.digital → criar admin → Add system
```

Defina `BESZEL_APP_URL=https://beszel.getsitos.digital` no `.env` (usado nos
links de notificação do Beszel); `BESZEL_HUB_URL` continua interno
(`http://127.0.0.1:8090`) para o agent.

Copie a **chave pública** do sistema criado para `BESZEL_KEY` no `.env`
(o `BESZEL_TOKEN` é opcional; use um token de `/settings/tokens` se o hub
exigir registro). Depois:

```bash
make up-monitoring   # beszel-agent + uptime-kuma
```

- Beszel → **Settings → Notifications**:
  `telegram://<bot_token>@telegram?chats=<chat_id>` (formato Shoutrrr).
- Alertas: RAM > 80%, disco > 85%, load alto, containers.
- Teste do canal do vektor: `make notify TEXTO="teste do vektor"`.
- Uptime Kuma (`127.0.0.1:3001`) é só para serviços **internos**; o
  monitoramento dos sites dos clientes é o `Site` do Faro. A v2 não tem API
  REST estável — use `/metrics` ou monitores push.

O Beszel monta `/var/run/docker.sock:ro`. `:ro` no socket **não** impede
chamadas de escrita na API do Docker; em produção mais exposta, coloque um
socket proxy (`tecnativa/docker-socket-proxy` com `CONTAINERS=1`, `POST=0`) e
aponte `DOCKER_HOST` do agent para ele.

## 9. Backup, R2 e teste de restore

Crie um bucket R2 e um **API token** com `Object Read & Write` apenas nesse
bucket. Preencha:

```dotenv
R2_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
R2_BUCKET=vektor-backups
R2_PREFIX=vektor
AWS_ACCESS_KEY_ID=<access_key_do_token>
AWS_SECRET_ACCESS_KEY=<secret_do_token>
BACKUP_RETENCAO_DIAS=14
```

Instale o AWS CLI v2:

```bash
sudo dnf -y install unzip
curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o /tmp/awscli.zip
unzip -q /tmp/awscli.zip -d /tmp
sudo /tmp/aws/install
aws --version
```

Rode e valide:

```bash
make backup        # dump custom + sha256 + globals + volumes dados/sessao/vozes
make test-restore  # restaura o último dump em faro_restore_test e valida
make install-cron  # 03:17 diário no crontab do usuário vektor
```

O script:

- faz `pg_dump -Fc -Z 6`, valida o TOC e a leitura completa do arquivo;
- grava `sha256`, `globals` e tar.gz dos volumes;
- envia ao R2 e confere o tamanho remoto;
- mantém 14 dias locais (ajuste `BACKUP_RETENCAO_DIAS`).

No R2, configure **Object Lifecycle** para expirar `${R2_PREFIX}/` em 90 dias.
O dump contém PII (LGPD): `backups/` é `0700`, e o ideal é cifrar com `age`
antes de subir. Teste o restore **fora** da produção pelo menos uma vez por
semana/mês.

## 10. Atualizar o Faro e os patches

O fluxo é sempre **fork → patch → vendor**:

```bash
# 1. no seu clone do fork
git checkout -b fix/rastro-lock
# ... edita, testa, commita ...
git push origin fix/rastro-lock
# 2. gera o patch no repo vektor
git -C ../vektor-faro format-patch -1 --stdout > patches/faro/0001-rastro-advisory-lock.patch
git add patches/faro/0001-rastro-advisory-lock.patch
git commit -m "patches(faro): advisory lock do rastro (D37)"
# 3. na VPS
make update-forks   # checkout do FARO_REF + reaplica patches
make build
make up
make migrate        # se o patch mexeu no schema
make health
```

Se o upstream mudar e o patch não aplicar, atualize o patch no fork; não use
`git apply --reject`. O commit pinado em `forks.env` é a garantia de que um
`make setup` em VPS limpa reproduz o mesmo estado.

Patches já prontos:

| Fork | Patches |
| :--- | :--- |
| Faro | `.dockerignore`, schema (`thompson_cells`, `lead_media`, `outreach_touches`, `suppression_hashes`, `instagram_queue`), advisory lock do Chromium, opt-out `/o/:token`, Fila Instagram |
| Sellbird | `email.sent`/`email.bounced` nos webhooks e `/healthz` |

O compose da v1 não sobe o Sellbird. Para preparar o fork e aplicar os patches
dele sem subir nada: `make fork-sellbird`.

## 11. Verificação final

```bash
make health
docker compose ps
curl -s -o /dev/null -w '%{http_code}\n' https://painel.seudominio.com/api/v1
free -m
df -h /
docker stats --no-stream
```

Checklist:

- [ ] `GET /api/v1` responde com Bearer.
- [ ] Painel abre em HTTPS (Caddy) ou por túnel SSH.
- [ ] RAM em repouso < 1,8 GB no Beszel.
- [ ] `make backup` gera dump válido e sobe ao R2.
- [ ] `make test-restore` restaura e conta tabelas.
- [ ] `make down && make up` preserva banco, sessão e `dados/`.
- [ ] Alerta de teste do Beszel chega no Telegram.
- [ ] Nenhuma porta além de 22/80/443 exposta (`firewall-cmd --list-all` e `ss -lntp`).

## 12. Problemas comuns

| Sintoma | Causa provável | Ação |
| :--- | :--- | :--- |
| `!override` / `!reset` inválido | Compose < 2.24 | atualize Docker Compose |
| `extends ... no such file` | `vendor/faro` ausente | `make setup` |
| build do Next morre por OOM | 6 GB + build paralelo | swap, `docker compose build sistema` isolado |
| `docker.service` falha no Rocky 10 com `Extension addrtype ... missing kernel module` | `xt_addrtype` ausente no kernel 6.12 / Docker usando iptables-nft | [`docker-rocky10.md`](./docker-rocky10.md): carregar o módulo ou usar `firewall-backend: nftables` |
| `DATABASE_URL` inválida | senha com caractere especial | use a senha hex gerada; não edite à mão |
| schema não criado | `node scripts/db.mjs` falhou | `make logs-faro`; confira Postgres e `make migrate` |
| Caddy não emite cert | DNS ou porta 80 fechada | DNS-only na Cloudflare; `firewall-cmd --add-service=http`; logs do Caddy |
| Beszel sem métricas | `BESZEL_KEY` vazio ou `HUB_URL` errado | recrie o agent com a chave do hub |
| WhatsApp pede QR de novo | volume `sessao` recriado | escaneie; restaure `sessao` do backup se preciso |
| upload R2 falha por checksum | AWS CLI ≥ 2.23 | `AWS_REQUEST_CHECKSUM_CALCULATION=when_required` no ambiente |
| API 401 | chave Bearer errada/revogada | crie outra no painel |

Para operação do dia a dia (parar, restaurar, trocar número, expirar prévia,
responder a alerta de RAM), veja [`runbook.md`](./runbook.md).
