#!/bin/sh
# Read-only check of an Ubuntu or Debian server (ideal-agentic-env, devops-selfhosted:server-setup).
#   ssh <user>@<host> 'sudo sh -s' < server-check.sh
# It changes nothing. ALLOWED_PORTS adds ports that may be open to everybody (default: "22 80 443").
# Exit: 0 nothing failed, 1 a FAIL or an UNKNOWN, 2 not run as root.
set -u
LC_ALL=C
export LC_ALL
PATH="$PATH:/usr/sbin:/sbin"
allowed="${ALLOWED_PORTS:-22 80 443}"
bad=0
pass() { echo "PASS     $1"; }
warn() { echo "WARN     $1"; }
fail() { echo "FAIL     $1"; bad=$((bad + 1)); }
unknown() { echo "UNKNOWN  $1"; bad=$((bad + 1)); }
has() { command -v "$1" > /dev/null 2>&1; }

if [ "$(id -u)" != 0 ]; then
  echo "Run it as root (sudo): the SSH and firewall settings are not readable otherwise." >&2
  exit 2
fi
if [ -r /etc/os-release ]; then echo "INFO     $(. /etc/os-release && echo "$PRETTY_NAME"), kernel $(uname -r)"; fi

# SSH: the settings in effect, not the text of one file.
if ssh_config=$(sshd -T 2> /dev/null) && [ -n "$ssh_config" ]; then
  setting() { echo "$ssh_config" | awk -v k="$1" 'tolower($1) == k { print tolower($2); exit }'; }
  if [ "$(setting passwordauthentication)" = no ]; then pass "ssh: no sign-in with a password"; else fail "ssh: sign-in with a password is possible (PasswordAuthentication no)"; fi
  if [ "$(setting kbdinteractiveauthentication)" = no ]; then pass "ssh: no keyboard-interactive sign-in"; else fail "ssh: keyboard-interactive sign-in is possible (KbdInteractiveAuthentication no)"; fi
  case "$(setting permitrootlogin)" in
    no) pass "ssh: no sign-in as root" ;;
    prohibit-password | without-password | forced-commands-only) warn "ssh: root can sign in with a key; use named accounts (PermitRootLogin no)" ;;
    *) fail "ssh: root can sign in (PermitRootLogin no)" ;;
  esac
else
  unknown "ssh: 'sshd -T' gave no answer"
fi

# Accounts
if roots=$(awk -F: '$3 == 0 && $1 != "root" { print $1 }' /etc/passwd); then
  if [ -z "$roots" ]; then pass "accounts: only root has user id 0"; else fail "accounts: these also have user id 0: $(echo $roots)"; fi
fi
if empty=$(awk -F: '$2 == "" { print $1 }' /etc/shadow 2> /dev/null); then
  if [ -z "$empty" ]; then pass "accounts: none with an empty password"; else fail "accounts: an empty password: $(echo $empty)"; fi
else
  unknown "accounts: /etc/shadow is not readable"
fi

# Firewall
if has ufw; then
  status=$(ufw status verbose 2> /dev/null)
  case "$status" in
    *"Status: active"*)
      case "$status" in
        *"deny (incoming)"* | *"reject (incoming)"*) pass "firewall: ufw is active and refuses incoming connections by default" ;;
        *) fail "firewall: ufw is active but lets incoming connections in by default" ;;
      esac ;;
    *) fail "firewall: ufw is installed but not active" ;;
  esac
elif has nft && nft list ruleset 2> /dev/null | grep -Eq 'hook input .*policy drop'; then
  pass "firewall: nftables drops incoming connections by default"
else
  fail "firewall: none found (ufw, or nftables with an input policy of drop)"
fi

# What listens for everybody. This also shows ports Docker opened past the firewall.
is_allowed() { for p in $allowed; do [ "$p" = "$1" ] && return 0; done; return 1; }
if listening=$(ss -H -tln 2> /dev/null); then
  open=""
  for address in $(echo "$listening" | awk '{ print $4 }' | sort -u); do
    port=${address##*:}
    case "${address%:*}" in 127.* | "[::1]" | "[::ffff:127."*) continue ;; esac
    is_allowed "$port" || open="$open $address"
  done
  if [ -z "$open" ]; then pass "ports: only the allowed ones listen for everybody ($allowed)"; else fail "ports: these listen for everybody:$open"; fi
else
  unknown "ports: 'ss' gave no answer"
fi

# Updates
if has apt-config; then
  if apt-config dump APT::Periodic::Unattended-Upgrade 2> /dev/null | grep -q '"[1-9]' && has unattended-upgrade; then
    pass "updates: security updates install themselves"
  else
    fail "updates: unattended-upgrades is not active"
  fi
  waiting=$(apt-get -s -o Debug::NoLocking=true upgrade 2> /dev/null | grep -c '^Inst .*[Ss]ecurity')
  if [ "$waiting" = 0 ]; then pass "updates: no security update is waiting (as of the last 'apt-get update')"; else warn "updates: $waiting security update(s) waiting"; fi
else
  unknown "updates: not a system with apt"
fi
if [ -e /var/run/reboot-required ]; then warn "updates: the server needs a restart"; fi

# Time: certificates, sign-in codes and logs depend on it.
if has timedatectl && [ "$(timedatectl show -p NTPSynchronized --value 2> /dev/null)" = yes ]; then pass "time: synchronized"; else warn "time: not synchronized (or not known)"; fi

# Docker
if has docker; then
  if containers=$(docker ps --format '{{.Names}} {{.Ports}}' 2> /dev/null); then
    published=$(echo "$containers" | grep -oE '^[^ ]+|(0\.0\.0\.0|\[::\]|::):[0-9]+(-[0-9]+)?->' | awk '
      /->$/ { sub(/->$/, ""); n = split($0, a, ":"); print name ":" a[n]; next } { name = $0 }' | sort -u)
    open=""
    for entry in $published; do is_allowed "${entry##*:}" || open="$open $entry"; done
    if [ -z "$open" ]; then pass "docker: containers publish only allowed ports"; else fail "docker: published to everybody, past ufw:$open"; fi
    privileged=$(for id in $(docker ps -q); do docker inspect --format '{{if .HostConfig.Privileged}}{{.Name}}{{end}}' "$id"; done | tr '\n' ' ')
    if [ -z "$(echo "$privileged" | tr -d ' ')" ]; then pass "docker: no privileged container"; else warn "docker: privileged containers: $privileged"; fi
  else
    unknown "docker: 'docker ps' gave no answer"
  fi
  if grep -q '"max-size"' /etc/docker/daemon.json 2> /dev/null; then pass "docker: container logs have a size limit"; else warn "docker: container logs can fill the disk (log-opts max-size in daemon.json)"; fi
fi

# Disk
full=$(df -P -x tmpfs -x devtmpfs -x squashfs -x overlay 2> /dev/null | awk 'NR > 1 { use = $5; sub("%", "", use); if (use + 0 >= 85) print $6 " " $5 }' | tr '\n' ' ')
if [ -z "$full" ]; then pass "disk: every file system is below 85%"; else warn "disk: almost full: $full"; fi

echo
if [ "$bad" = 0 ]; then echo "server-check: nothing failed"; exit 0; fi
echo "server-check: $bad FAIL or UNKNOWN"
exit 1
