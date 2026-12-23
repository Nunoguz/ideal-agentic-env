---
name: server-setup
description: Prepare and check a Linux server (VPS) before the first deployment - SSH access, firewall, automatic updates, Docker settings, and a Caddy reverse proxy with TLS - with read-only checks from inside and outside. Use when setting up, hardening or reviewing a server, when a site needs HTTPS or a domain, or when asked whether a server is secure.
---

# Prepare a server

For Ubuntu and Debian with Docker. Every command on the server needs the user's yes; core's shell guard asks for `ssh` and
`scp`. Coolify brings its own proxy and certificates: skip step 3 there and run the checks.

## 1. Look first (read-only)

```bash
ssh <user>@<host> 'sudo sh -s' < ${CLAUDE_SKILL_DIR}/scripts/server-check.sh
node ${CLAUDE_SKILL_DIR}/scripts/outside-check.mjs <domain>
```

The first one reads the settings on the server, the second one looks from outside as a visitor. Run the second one only
against servers the user owns. Show the `FAIL` and `UNKNOWN` lines, and agree on what to change and in which order.

## 2. The base

Follow `references/ubuntu-debian.md`: a named user with a key, SSH without passwords, firewall, updates, Docker log limits.
**Keep the open SSH session until a second one works.** A wrong SSH or firewall setting locks everybody out; ask whether
the provider has a console before changing either.

## 3. Proxy and TLS

1. The domain's `A` and `AAAA` records point at the server. A wrong `AAAA` record breaks the certificate.
2. Copy `assets/Caddyfile` and `assets/compose.proxy.yaml` into the project (for example `deploy/`). Set the domain, the service
   name and the health path. Caddy gets and renews the certificate.
3. Only the proxy publishes ports. **Docker opens published ports past ufw**, so a database with `"5432:5432"` is on the
   internet even when ufw says no. Services talk over the `proxy` network and publish nothing.
4. Tell the application that it is behind a proxy, and trust only that proxy's address.
5. Leave `Strict-Transport-Security` at a day until HTTPS works everywhere, then raise it. Browsers remember it.

## 4. Prove and record

Run both checks again. Zero `FAIL` and `UNKNOWN` is the goal; write down who accepted what remains, and why. Record the server,
date and result in the control map (governance `control-map`). Repeat the checks monthly and after every change.

Next: backups (`backup-restore`), monitoring (`observability`), then `/devops-selfhosted:deploy`.
