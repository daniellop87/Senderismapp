#!/usr/bin/env bash
# Instala la app en un servidor Ubuntu.
#   sudo bash install.sh tudominio.com tu@correo.com [rama]
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Ejecútalo con sudo"; exit 1; }
DOMAIN="${1:?Falta el dominio}"
EMAIL="${2:?Falta un correo para el certificado HTTPS}"
BRANCH="${3:-main}"
[[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+$ ]] || { echo "Dominio no válido"; exit 1; }
REPO="${REPO:-https://github.com/daniellop87/Senderismapp.git}"
APP=/opt/senderal

apt-get update -q
apt-get install -y -q nginx git rsync snapd certbot python3-certbot-nginx
export PATH="$PATH:/snap/bin"
command -v node >/dev/null && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || snap install node --classic --channel=24/stable

[ -d "$APP/.git" ] || git clone -q "$REPO" "$APP"
mkdir -p /var/www/senderal /etc/senderal
id senderal >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin senderal
BRANCH="$BRANCH" bash "$APP/server/ubuntu/update.sh" --force

sed "s/DOMINIO/$DOMAIN/g" "$APP/server/ubuntu/nginx.conf" > /etc/nginx/sites-available/senderal
ln -sf /etc/nginx/sites-available/senderal /etc/nginx/sites-enabled/senderal
nginx -t
systemctl reload nginx

if [ ! -f /etc/senderal/api.env ]; then
  sed "s/DOMINIO/$DOMAIN/g" "$APP/server/ubuntu/api.env.example" > /etc/senderal/api.env
  chmod 600 /etc/senderal/api.env
fi
install -m 644 "$APP"/server/ubuntu/senderal-*.{service,timer} /etc/systemd/system/
printf 'BRANCH=%s\n' "$BRANCH" > /etc/senderal/update.env
systemctl daemon-reload
systemctl enable -q --now senderal-update.timer

certbot --nginx -d "$DOMAIN" -m "$EMAIL" --agree-tos --non-interactive --redirect
echo "Listo: https://$DOMAIN"
echo "El servidor de licencias queda apagado hasta que rellenes /etc/senderal/api.env (ver server/README.md)."
