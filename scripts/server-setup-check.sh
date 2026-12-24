#!/usr/bin/env bash
# Proves devops-selfhosted's server-setup on a throwaway Ubuntu machine: applies the settings of the reference, starts the
# Caddy proxy, and runs both checks before, after, and with a port published past the firewall.
# It changes SSH, the firewall and Docker of the machine it runs on, so it runs only on a GitHub-hosted runner.
set -euo pipefail
if [ "${RUNNER_ENVIRONMENT:-}" != github-hosted ]; then
  echo "server-setup-check changes the machine it runs on. It runs only on a GitHub-hosted runner." >&2
  exit 2
fi
skill="$(cd "$(dirname "$0")/.." && pwd)/plugins/devops-selfhosted/skills/server-setup"
work="$(mktemp -d)"
# A block of the reference: ```text file=<name>
block() { awk -v start="file=$1\$" '$0 ~ start { on = 1; next } /^```/ { on = 0 } on' "$skill/references/ubuntu-debian.md"; }
inside() { sudo sh -s < "$skill/scripts/server-check.sh"; }
expect() { # expect <status> <command...>
  local wanted=$1 got=0
  shift
  "$@" | tee "$work/out" || got=${PIPESTATUS[0]}
  if [ "$got" != "$wanted" ]; then echo "::error::$* ended with $got, expected $wanted"; exit 1; fi
}

echo "== before"
expect 1 inside

echo "== the settings of the reference"
block sshd | sudo tee /etc/ssh/sshd_config.d/00-hardening.conf
sudo mkdir -p /run/sshd
sudo sshd -t
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443
sudo ufw --force enable
sudo apt-get update -qq
sudo apt-get install -y -qq unattended-upgrades > /dev/null
block apt | sudo tee /etc/apt/apt.conf.d/20auto-upgrades
block docker > "$work/daemon.json"
[ -s /etc/docker/daemon.json ] || echo '{}' | sudo tee /etc/docker/daemon.json > /dev/null
sudo jq -s '.[0] * .[1]' /etc/docker/daemon.json "$work/daemon.json" > "$work/merged.json"
sudo cp "$work/merged.json" /etc/docker/daemon.json
sudo systemctl restart docker

echo "== the proxy"
cp "$skill/assets/Caddyfile" "$skill/assets/compose.proxy.yaml" "$work/"
image="$(awk '$1 == "image:" { print $2 }' "$work/compose.proxy.yaml")"
cat > "$work/compose.yaml" << YAML
name: server-setup-check
services:
  app:
    image: $image
    command: caddy respond --listen :8080 "hello"
    networks: [proxy]
YAML
cd "$work"
export SITE_DOMAIN=localhost ACME_EMAIL=ops@example.com HEALTH_PATH=/
files=(-f compose.yaml -f compose.proxy.yaml)
# Some GitHub runners run a proxy of their own on 127.0.0.2:443. Docker then cannot publish 443 on every address ("address already in
# use"), so there it is published on the two addresses this check and a visitor use.
if sudo ss -Hltn 'sport = :443' | grep -q .; then
  echo "port 443 is taken on this runner:"
  sudo ss -Hltnp 'sport = :443'
  address="$(ip -4 route get 1.1.1.1 | awk '{ for (i = 1; i < NF; i++) if ($i == "src") print $(i + 1) }')"
  cat > ports.yaml << YAML
services:
  proxy:
    ports: !override ["80:80", "127.0.0.1:443:443", "$address:443:443"]
YAML
  files+=(-f ports.yaml)
fi
compose() { docker compose "${files[@]}" "$@"; }
compose up -d --wait --wait-timeout 60 || { compose logs; sudo ss -tanp '( sport = :443 or sport = :80 )'; docker ps -a; exit 1; }
for _ in $(seq 30); do compose cp proxy:/data/caddy/pki/authorities/local/root.crt root.crt 2> /dev/null && break; sleep 1; done
export NODE_EXTRA_CA_CERTS="$work/root.crt"
for _ in $(seq 30); do [ "$(curl -s --cacert root.crt https://localhost/ || true)" = hello ] && break; sleep 1; done
headers="$(curl -sSi --cacert root.crt https://localhost/)"
echo "$headers"
grep -qi '^strict-transport-security: max-age=86400' <<< "$headers"
grep -qi '^x-content-type-options: nosniff' <<< "$headers"
grep -q 'hello' <<< "$headers"
if grep -qiE '^(server|via):' <<< "$headers"; then echo "::error::the Server or Via header is still there"; exit 1; fi
[ "$(head -c 26000000 /dev/zero | curl -s -o /dev/null -w '%{http_code}' --cacert root.crt --data-binary @- https://localhost/)" = 413 ] || echo "::warning::a body over the limit was not answered with 413"

echo "== after"
expect 0 inside
expect 0 node "$skill/scripts/outside-check.mjs" localhost

echo "== a database port published past ufw"
docker run -d --rm --name leak -p 5432:8080 "$image" caddy respond --listen :8080 leak > /dev/null
expect 1 inside
grep -q '^FAIL     docker: published to everybody, past ufw: leak:5432' out
expect 1 node "$skill/scripts/outside-check.mjs" localhost
grep -q '5432 (PostgreSQL)' out
echo "server-setup-check: proven"
