#!/usr/bin/env bash
# Prepara e endurece a VPS Rocky Linux 10 para o deploy do vektor.
# Executar como root, de dentro do clone:
#   sudo bash scripts/hardening-rocky10.sh
#
# Idempotente. Move o clone para /opt/vektor, revisa SSH, firewalld,
# fail2ban, sysctl, SELinux, atualizações automáticas, journald e instala
# o AWS CLI v2 para o backup no R2.
set -Eeuo pipefail

log() { printf '\033[1;34m[hardening]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[hardening]\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31m[hardening]\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "rode com sudo (root)."

DEPLOY_USER="${DEPLOY_USER:-lucas}"
DEPLOY_DIR="${DEPLOY_DIR:-/opt/vektor}"
DISABLE_COCKPIT="${DISABLE_COCKPIT:-1}"
DISABLE_PASSWORD_AUTH="${DISABLE_PASSWORD_AUTH:-1}"
SRC_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"

# --- 1. move o clone para /opt/vektor ---------------------------------------
mkdir -p "$(dirname "$DEPLOY_DIR")"
if [ "$SRC_DIR" = "$DEPLOY_DIR" ]; then
  log "deploy já está em $DEPLOY_DIR"
elif [ -d "$SRC_DIR/.git" ] && [ ! -e "$DEPLOY_DIR" ]; then
  log "movendo $SRC_DIR -> $DEPLOY_DIR"
  mv "$SRC_DIR" "$DEPLOY_DIR"
else
  die "não movi: origem $SRC_DIR ou destino $DEPLOY_DIR em estado inesperado."
fi
cd "$DEPLOY_DIR"

if id "$DEPLOY_USER" >/dev/null 2>&1; then
  if getent group docker >/dev/null 2>&1 && ! id -nG "$DEPLOY_USER" | grep -qw docker; then
    usermod -aG docker "$DEPLOY_USER"
    log "usuário $DEPLOY_USER adicionado ao grupo docker"
  fi
else
  warn "usuário $DEPLOY_USER não existe; verifique o dono dos arquivos."
fi
[ -f .env ] && chmod 600 .env
[ -d backups ] && chmod 700 backups

# --- 2. SSH -----------------------------------------------------------------
mkdir -p /etc/ssh/sshd_config.d
SSHD_CONFIG=/etc/ssh/sshd_config
SSHD_DROPIN=/etc/ssh/sshd_config.d/00-vektor-hardening.conf
SSHD_BACKUP="/root/sshd_config.vektor.$(date +%Y%m%d%H%M%S).bak"
cp -a "$SSHD_CONFIG" "$SSHD_BACKUP"

AUTH_KEYS=""
if id "$DEPLOY_USER" >/dev/null 2>&1; then
  AUTH_KEYS="$(getent passwd "$DEPLOY_USER" | cut -d: -f6)/.ssh/authorized_keys"
fi
CAN_DISABLE_PASS=0
if [ "$DISABLE_PASSWORD_AUTH" = "1" ]; then
  if [ -n "$AUTH_KEYS" ] && [ -s "$AUTH_KEYS" ]; then
    CAN_DISABLE_PASS=1
  else
    warn "sem authorized_keys para $DEPLOY_USER; mantendo PasswordAuthentication como está."
    warn "adicione sua chave pública em $AUTH_KEYS e rode este script de novo."
  fi
fi

if ! grep -qE '^[[:space:]]*Include[[:space:]]+/etc/ssh/sshd_config\.d/\*\.conf' "$SSHD_CONFIG"; then
  sed -i '1i Include /etc/ssh/sshd_config.d/*.conf' "$SSHD_CONFIG"
fi

cat > "$SSHD_DROPIN" <<'EOF'
# vektor hardening — gerado por scripts/hardening-rocky10.sh
PermitRootLogin no
PubkeyAuthentication yes
MaxAuthTries 4
LoginGraceTime 30
X11Forwarding no
AllowAgentForwarding no
EOF
if [ "$CAN_DISABLE_PASS" = "1" ]; then
  cat >> "$SSHD_DROPIN" <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
EOF
fi

if ! sshd -t; then
  cp -a "$SSHD_BACKUP" "$SSHD_CONFIG"
  rm -f "$SSHD_DROPIN"
  die "sshd -t falhou; configuração anterior restaurada."
fi
systemctl reload sshd
log "SSH revisado (drop-in $SSHD_DROPIN)"

# --- 3. firewalld e Cockpit -------------------------------------------------
if ! systemctl is-active --quiet firewalld; then
  die "firewalld não está ativo."
fi
firewall-cmd --permanent --add-service=ssh >/dev/null
firewall-cmd --permanent --add-service=http >/dev/null
firewall-cmd --permanent --add-service=https >/dev/null
firewall-cmd --permanent --add-port=443/udp >/dev/null 2>&1 || true
if firewall-cmd --permanent --query-service=cockpit >/dev/null 2>&1; then
  firewall-cmd --permanent --remove-service=cockpit >/dev/null
  log "serviço cockpit removido do firewalld"
fi
firewall-cmd --reload >/dev/null
log "firewalld: $(firewall-cmd --list-all | tr '\n' ' ')"

if [ "$DISABLE_COCKPIT" = "1" ] && systemctl list-unit-files 2>/dev/null | grep -q '^cockpit\.socket'; then
  systemctl disable --now cockpit.socket cockpit.service >/dev/null 2>&1 || true
  log "cockpit.socket desabilitado (use DISABLE_COCKPIT=0 para manter)"
fi

# --- 4. fail2ban ------------------------------------------------------------
mkdir -p /etc/fail2ban/jail.d
cat > /etc/fail2ban/jail.d/10-vektor-sshd.local <<'EOF'
# vektor hardening — proteção do SSH
[sshd]
enabled = true
backend = systemd
maxretry = 5
findtime = 10m
bantime = 1h
EOF
fail2ban-client -t >/dev/null
systemctl enable --now fail2ban
systemctl restart fail2ban
sleep 1
if fail2ban-client status sshd >/dev/null 2>&1; then
  log "fail2ban ativo no jail sshd"
else
  warn "fail2ban subiu, mas o jail sshd não apareceu; confira 'fail2ban-client status'."
fi

# --- 5. sysctl --------------------------------------------------------------
cat > /etc/sysctl.d/99-vektor-security.conf <<'EOF'
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.default.send_redirects = 0
net.ipv6.conf.all.accept_redirects = 0
net.ipv6.conf.default.accept_redirects = 0
kernel.dmesg_restrict = 1
kernel.kptr_restrict = 2
fs.protected_hardlinks = 1
fs.protected_symlinks = 1
fs.protected_fifos = 2
fs.protected_regular = 2
EOF
sysctl --system >/dev/null
log "sysctl de segurança aplicado"

# --- 6. SELinux -------------------------------------------------------------
if command -v getenforce >/dev/null 2>&1; then
  case "$(getenforce)" in
    Enforcing) log "SELinux em Enforcing" ;;
    Permissive) warn "SELinux em Permissive; mantenha Enforcing após validar 'ausearch -m avc -ts recent'." ;;
    *) warn "SELinux desabilitado; reative em /etc/selinux/config antes da produção." ;;
  esac
fi

# --- 7. atualizações automáticas e journald ---------------------------------
if [ -f /etc/dnf/automatic.conf ]; then
  sed -i -E \
    -e 's/^[[:space:]]*upgrade_type[[:space:]]*=.*/upgrade_type = security/' \
    -e 's/^[[:space:]]*download_updates[[:space:]]*=.*/download_updates = yes/' \
    -e 's/^[[:space:]]*apply_updates[[:space:]]*=.*/apply_updates = yes/' \
    -e 's/^[[:space:]]*reboot[[:space:]]*=.*/reboot = never/' \
    /etc/dnf/automatic.conf
  systemctl enable --now dnf-automatic.timer >/dev/null 2>&1 || true
  log "dnf-automatic: atualizações de segurança aplicadas automaticamente"
fi

mkdir -p /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/10-vektor.conf <<'EOF'
[Journal]
SystemMaxUse=500M
EOF
systemctl restart systemd-journald

if systemctl list-unit-files 2>/dev/null | grep -q '^crond\.service'; then
  systemctl enable --now crond >/dev/null 2>&1 || true
fi

# --- 8. logs do host --------------------------------------------------------
cat > /etc/logrotate.d/vektor <<EOF
$DEPLOY_DIR/logs/*.log {
  weekly
  rotate 8
  compress
  missingok
  notifempty
  copytruncate
}
EOF

# --- 9. AWS CLI v2 (backup no R2) -------------------------------------------
export PATH="/usr/local/sbin:/usr/local/bin:$PATH"
AWS_BIN=/usr/local/bin/aws
if ! command -v aws >/dev/null 2>&1 && [ ! -x "$AWS_BIN" ]; then
  command -v unzip >/dev/null 2>&1 || dnf -y install unzip >/dev/null
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  log "instalando AWS CLI v2"
  curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "$tmp/awscli.zip"
  unzip -q "$tmp/awscli.zip" -d "$tmp"
  "$tmp/aws/install" --update >/dev/null
  rm -rf "$tmp"
  trap - EXIT
  hash -r
fi
if command -v aws >/dev/null 2>&1; then
  log "AWS CLI: $(aws --version 2>&1)"
elif [ -x "$AWS_BIN" ]; then
  log "AWS CLI: $("$AWS_BIN" --version 2>&1)"
else
  warn "AWS CLI não encontrado; backup-r2.sh falhará até instalar o awscli v2."
fi

cat <<FIM

[hardening] concluído. Deploy em $DEPLOY_DIR.

Próximos passos:
  cd $DEPLOY_DIR
  make setup && make up && make migrate && make health
  make install-cron

Se alterou o grupo docker, saia e entre de novo no SSH antes de usar docker
sem sudo.
FIM
