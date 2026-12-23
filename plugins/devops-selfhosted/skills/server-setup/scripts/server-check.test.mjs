// The logic of server-check.sh with stand-ins for the system's commands. scripts/server-setup-check.sh runs it for real in CI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "server-check.sh");
const skip = process.platform === "win32" ? "needs a POSIX shell" : false;
const GOOD = {
  id: "0",
  sshd: "permitrootlogin no\npasswordauthentication no\nkbdinteractiveauthentication no",
  ufw: "Status: active\nDefault: deny (incoming), allow (outgoing)",
  ss: "LISTEN 0 4096 0.0.0.0:22 0.0.0.0:*\nLISTEN 0 4096 [::]:443 [::]:*\nLISTEN 0 4096 127.0.0.1:5432 0.0.0.0:*\nLISTEN 0 4096 127.0.0.53%lo:53 0.0.0.0:*\nLISTEN 0 4096 [::1]:6010 [::]:*",
  "apt-config": 'APT::Periodic::Unattended-Upgrade "1";',
  "unattended-upgrade": "",
  "apt-get": "",
  timedatectl: "yes",
  docker: "proxy 0.0.0.0:80->80/tcp, [::]:80->80/tcp, 0.0.0.0:443->443/tcp\ndb 5432/tcp\ncache 127.0.0.1:6379->6379/tcp",
};
function run(change = {}, env = {}) {
  const bin = mkdtempSync(join(tmpdir(), "iae-server-"));
  for (const [name, output] of Object.entries({ ...GOOD, ...change })) {
    const body = output === null ? "exit 1" : name === "docker" ? `case "$1 $2" in "ps -q"|inspect*) ;; *) cat <<'X'\n${output}\nX\n;; esac` : `cat <<'X'\n${output}\nX`;
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  }
  const r = spawnSync("sh", ["-s"], { input: readFileSync(SCRIPT), encoding: "utf8", env: { PATH: `${bin}:/usr/bin:/bin`, ...env } });
  return { ...r, lines: r.stdout.split("\n") };
}
const line = (r, start) => r.lines.find((l) => l.replace(/ +/, " ").startsWith(start));

test("good settings pass", { skip }, () => {
  const r = run();
  for (const topic of ["ssh: no sign-in with a password", "ssh: no keyboard", "ssh: no sign-in as root", "firewall:", "ports:", "updates: security updates", "updates: no security", "time:", "docker: containers publish", "docker: no privileged"])
    assert.ok(line(r, `PASS ${topic}`), `${topic}\n${r.stdout}${r.stderr}`);
});

test("each weakness fails", { skip }, () => {
  const fails = (change, start) => {
    const r = run(change);
    assert.equal(r.status, 1, start);
    assert.ok(line(r, start), `${start}\n${r.stdout}`);
    return line(r, start);
  };
  fails({ sshd: "permitrootlogin yes\npasswordauthentication yes\nkbdinteractiveauthentication yes" }, "FAIL ssh: sign-in with a password");
  fails({ sshd: "permitrootlogin yes" }, "FAIL ssh: root can sign in");
  fails({ sshd: null }, "UNKNOWN ssh:");
  fails({ ufw: "Status: inactive" }, "FAIL firewall: ufw is installed but not active");
  fails({ ufw: "Status: active\nDefault: allow (incoming)" }, "FAIL firewall: ufw is active but lets");
  assert.match(fails({ ss: `${GOOD.ss}\nLISTEN 0 1 *:6379 *:*` }, "FAIL ports:"), /everybody: \*:6379$/);
  fails({ ss: null }, "UNKNOWN ports:");
  fails({ "apt-config": 'APT::Periodic::Unattended-Upgrade "0";' }, "FAIL updates:");
  assert.match(fails({ docker: `${GOOD.docker}\ndb2 0.0.0.0:5432->5432/tcp, [::]:5432->5432/tcp` }, "FAIL docker:"), /ufw: db2:5432$/);
  fails({ docker: null }, "UNKNOWN docker:");
});

test("warnings do not fail, ALLOWED_PORTS adds a port, and it needs root", { skip }, () => {
  assert.ok(line(run({ sshd: GOOD.sshd.replace("permitrootlogin no", "permitrootlogin prohibit-password") }), "WARN ssh: root"));
  assert.ok(line(run({ "apt-get": "Inst openssl [3.0] (3.1 Ubuntu:24.04/noble-security [amd64])" }), "WARN updates: 1 security"));
  assert.ok(line(run({ ss: `${GOOD.ss}\nLISTEN 0 1 0.0.0.0:2222 *:*` }, { ALLOWED_PORTS: "22 80 443 2222" }), "PASS ports:"));
  assert.equal(run({ id: "1000" }).status, 2);
});

test("it only reads", () => {
  const text = readFileSync(SCRIPT, "utf8").replace(/^\s*#.*$/gm, "").replace(/\b(pass|warn|fail|unknown|echo) "[^"\n]*"/g, "");
  assert.doesNotMatch(text, /\b(rm|mv|tee|install|reload|restart|enable|chmod|chown|sed -i)\b\s/);
  const targets = [...text.matchAll(/(?<!-)>\s*([/$~.a-z][^\s);|]*)/gi)].map((m) => m[1].replace(/"$/, ""));
  assert.deepEqual(targets.filter((t) => t !== "/dev/null"), [], "no output file");
});
