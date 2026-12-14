# Docker no Rocky Linux 10 — `xt_addrtype` ausente

Sintoma observado na VPS Contabo com **Rocky Linux 10.3**, kernel
`6.12.0-264.16.1.el10_3.x86_64`:

```text
docker.service: Main process exited, code=exited, status=1/FAILURE
...
failed to start daemon: Error initializing network controller:
error obtaining controller instance: failed to register "bridge" driver:
failed to add jump rules to ipv4 NAT table: failed to append jump rules to nat-PREROUTING:
(COMMAND_FAILED: '/usr/sbin/iptables -w10 -t nat -A PREROUTING -m addrtype --dst-type LOCAL -j DOCKER'
failed: Warning: Extension addrtype revision 0 not supported, missing kernel module?
iptables v1.8.11 (nf_tables): RULE_APPEND failed (No such file or directory): rule in chain PREROUTING)
```

As mensagens abaixo também aparecem, mas são **limpeza inofensiva** de regras
antigas e não são a causa da falha:

```text
Deleting nftables IPv4 rules ... delete table ip docker-bridges ... No such file or directory
Deleting nftables IPv6 rules ... delete table ip6 docker-bridges ... No such file or directory
```

## Causa

O Docker está tentando criar as regras NAT com `iptables-nft` e o kernel em
execução não tem o módulo `xt_addrtype` carregado/disponível. O `containerd`
sobe normalmente; a falha é na inicialização do driver de rede `bridge` do
Docker.

O Rocky Linux 10 usa nftables nativamente e o Docker 29+ tem um backend
nftables experimental (`firewall-backend: nftables`) que evita essa dependência
do `xt_addrtype`.

## Diagnóstico

```bash
docker --version
uname -r
sudo modprobe xt_addrtype
lsmod | grep xt_addrtype

ls -l /lib/modules/$(uname -r)/kernel/net/netfilter/xt_addrtype.ko* 2>/dev/null
rpm -qa | grep -E '^kernel-(core|modules|modules-extra)'
sudo dnf provides '*/xt_addrtype.ko*'
```

## Solução A — carregar/instalar o módulo `xt_addrtype`

### 1. Se o módulo já existir no kernel

```bash
sudo modprobe xt_addrtype
lsmod | grep xt_addrtype

sudo systemctl reset-failed docker.service
sudo systemctl start docker
sudo systemctl status docker --no-pager
sudo docker run --rm hello-world
```

### 2. Se `modprobe` disser que o módulo não existe

Use o pacote indicado por `dnf provides '*/xt_addrtype.ko*'` — normalmente
`kernel-modules-extra` na versão exata do kernel em execução:

```bash
sudo dnf -y install "kernel-modules-extra-$(uname -r)"
sudo modprobe xt_addrtype
lsmod | grep xt_addrtype

sudo systemctl reset-failed docker.service
sudo systemctl start docker
sudo docker run --rm hello-world
```

Se o pacote exato não estiver disponível no repositório:

```bash
sudo dnf -y install kernel-modules-extra
sudo reboot
```

Depois do boot:

```bash
uname -r
sudo modprobe xt_addrtype
sudo systemctl start docker
sudo docker run --rm hello-world
```

> Se o `dnf provides` retornar `kernel-modules` em vez de
> `kernel-modules-extra`, instale o pacote retornado com a versão
> `$(uname -r)`.

## Solução B — backend nftables do Docker 29+

Confirme a versão do Docker:

```bash
docker --version
```

Se for **29.x ou superior**, habilite o backend nftables:

```bash
echo 'net.ipv4.ip_forward=1' | sudo tee /etc/sysctl.d/99-docker.conf
sudo sysctl --system

sudo mkdir -p /etc/docker
cat /etc/docker/daemon.json 2>/dev/null || echo '{}'
```

Se o `daemon.json` não existir ou estiver vazio:

```bash
cat <<'EOF' | sudo tee /etc/docker/daemon.json
{
  "firewall-backend": "nftables"
}
EOF
```

Se já existir conteúdo, **não sobrescreva**: acrescente apenas a chave
`"firewall-backend": "nftables"` mantendo as demais configurações.

Reinicie e valide:

```bash
sudo systemctl reset-failed docker.service
sudo systemctl start docker
sudo systemctl status docker --no-pager

sudo docker run --rm hello-world
docker compose version

nft list tables | grep docker
```

O esperado é ver tabelas como `table ip docker-bridges` e
`table ip6 docker-bridges`.

> O backend nftables é experimental no Docker 29. Se ocorrer algum problema,
> remova a chave `firewall-backend` do `daemon.json` e use a Solução A.

## Verificação final

```bash
sudo systemctl status docker --no-pager
sudo docker info --format '{{.ServerVersion}}'
sudo docker run --rm hello-world
docker compose version
```

O Compose precisa ser **≥ 2.24** por causa do `!override` usado no
`docker-compose.yml`.

## O que não fazer

- Não apague `/var/lib/docker` nem `/var/lib/containerd` antes de confirmar que
  o problema é armazenamento; aqui a falha é na criação das regras NAT.
- Não desligue o SELinux como solução permanente.
- Não instale Docker do repositório `centos` no Rocky 10 se puder usar o
  repositório RHEL:

  ```bash
  sudo dnf config-manager addrepo \
    --from-repofile=https://download.docker.com/linux/rhel/docker-ce.repo
  ```

  Em Rocky 10 (DNF5), o comando antigo `dnf config-manager --add-repo` pode não
  existir.
