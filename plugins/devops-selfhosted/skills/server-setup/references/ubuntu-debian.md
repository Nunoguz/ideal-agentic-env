# The base of an Ubuntu or Debian server

Run each block on its own and read the output before the next one. Replace `<...>`.

## A named user with a key

```bash
sudo adduser --disabled-password --gecos "" <name>
sudo usermod -aG sudo <name>
sudo install -d -m 700 -o <name> -g <name> /home/<name>/.ssh
sudo install -m 600 -o <name> -g <name> <public key file> /home/<name>/.ssh/authorized_keys
```

- One account per person, so that a leaving person loses one account. No shared key.
- Without a password `sudo` cannot ask for one: the owner sets it with `sudo passwd <name>`, or allows `NOPASSWD` knowingly.
- Membership in the `docker` group equals root. Give it only to people who may have root.

## SSH

`/etc/ssh/sshd_config.d/00-hardening.conf` (the first value wins, so the name starts with `00`):

```text file=sshd
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
X11Forwarding no
MaxAuthTries 4
```

```bash
sudo sshd -t && sudo systemctl reload ssh
```

Now sign in from a **second** terminal. Only when that works, close the first one.

## Firewall

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443
sudo ufw enable
```

`443` without `/tcp` also allows HTTP/3. Use the provider's firewall as well when there is one: Docker cannot open that one.

## Updates

```bash
sudo apt-get update && sudo apt-get install -y unattended-upgrades
```

`/etc/apt/apt.conf.d/20auto-upgrades`:

```text file=apt
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
```

Security updates then install themselves. A new kernel works only after a restart: set
`Unattended-Upgrade::Automatic-Reboot "true";` and a time in `52unattended-upgrades-local`, or plan the restart.
Docker's packages come from Docker's own source and are not included; update them by hand, monthly.

## Docker

`/etc/docker/daemon.json` (merge it with what is there; it applies to new containers after a restart of Docker):

```json file=docker
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "5" },
  "live-restore": true
}
```

Without the limit the logs fill the disk one day. Never open the Docker API on a TCP port: it gives root to whoever reaches
it.

## Not needed at first

`fail2ban` lowers the noise in the logs; with keys only it does not add much. Another SSH port does not add security.
