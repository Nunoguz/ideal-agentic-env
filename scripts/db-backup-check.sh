#!/usr/bin/env bash
# Proves devops-selfhosted's db-backup.sh against throwaway databases: a backup that restores, and each way it must fail.
#   scripts/db-backup-check.sh postgres|sqlserver     (needs Docker and restic; everything it creates it removes)
set -euo pipefail
kind="${1:?postgres or sqlserver}"
repo="$(cd "$(dirname "$0")/.." && pwd)"
script="$repo/plugins/devops-selfhosted/skills/backup-restore/scripts/db-backup.sh"
pin() { awk -v image="$1" 'index($0, "image: " image) { print $2; exit }' "$repo/$2"; }
work="$(mktemp -d)"
db="db-backup-check-$$"
password="Aa1-$(od -An -N 12 -tx1 /dev/urandom | tr -d ' \n')"
trap 'docker rm -f -v "$db" > /dev/null 2>&1 || true; rm -rf "${work:?}"' EXIT

if [ "$kind" = postgres ]; then
  image="${IMAGE:-$(pin postgres plugins/data-sql/ci/postgres.yml)}"
  POSTGRES_PASSWORD="$password" docker run -d --name "$db" -e POSTGRES_PASSWORD "$image" > /dev/null
  until docker exec "$db" pg_isready -q -h 127.0.0.1; do sleep 1; done
  query() { docker exec "$db" psql -q -U postgres -d "${2:-shop}" -v ON_ERROR_STOP=1 -c "$1"; }
  query 'CREATE DATABASE shop' postgres
  query 'CREATE DATABASE empty' postgres
  query "CREATE ROLE shop_app; CREATE TABLE \"Order Lines\" (id bigint PRIMARY KEY, note text); INSERT INTO \"Order Lines\" SELECT n, 'ş' FROM generate_series(1, 1000) n; GRANT SELECT ON \"Order Lines\" TO shop_app"
  check='SELECT max(id) FROM "Order Lines"'
else
  image="${IMAGE:-$(pin mcr.microsoft.com/mssql/server .github/workflows/fixtures.yml)}"
  MSSQL_SA_PASSWORD="$password" docker run -d --name "$db" -e ACCEPT_EULA=Y -e MSSQL_PID=Developer -e MSSQL_SA_PASSWORD "$image" > /dev/null
  query() { SQLCMDPASSWORD="$password" docker exec -e SQLCMDPASSWORD "$db" /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -d "${2:-shop}" -b -Q "$1"; }
  until query 'SELECT 1' master > /dev/null 2>&1; do sleep 2; done
  query 'CREATE DATABASE shop' master
  query 'CREATE DATABASE empty' master
  query "CREATE TABLE [Order Lines] (id bigint PRIMARY KEY, note nvarchar(10)); INSERT INTO [Order Lines] SELECT value, N'ş' FROM GENERATE_SERIES(1, 1000)"
  check='SELECT max(id) FROM [Order Lines]'
fi

config() { # config <file> <database> [extra lines...]
  { printf '%s\n' "DB_KIND=$kind" "DB_CONTAINER=$db" "DB_NAME=$2" "DB_PASSWORD='$password'" "RESTIC_REPOSITORY='$work/repo'" "RESTIC_PASSWORD=synthetic" "STATE_DIR='$work/state'" "${@:3}"; } > "$work/$1"
  chmod 600 "$work/$1"
}
expect() { # expect <status> <text> <command> <config>
  local got=0
  bash "$script" "$3" "$work/$4" > "$work/out" 2>&1 || got=$?
  sed 's/^/  /' "$work/out"
  if [ "$got" != "$1" ] || ! grep -qF -- "$2" "$work/out"; then echo "::error::$3 $4 ended with $got; expected $1 and \"$2\""; exit 1; fi
}
snapshots() { RESTIC_PASSWORD=synthetic restic -r "$work/repo" snapshots --json | tr -d '\n ' | grep -o '"short_id"' | wc -l | tr -d ' '; }

echo "== refused before anything runs"
config good.env shop "CHECK_SQL='$check'" RTO_SECONDS=600
chmod 644 "$work/good.env"; expect 2 "chmod 600" run good.env; chmod 600 "$work/good.env"
config name.env 'shop];DROP'; sed -i.bak "s/^DB_NAME=.*/DB_NAME='x];DROP'/" "$work/name.env"; expect 2 "DB_NAME may hold" run name.env
expect 1 "restic init" run good.env

echo "== a backup that restores"
RESTIC_PASSWORD=synthetic restic -r "$work/repo" init --quiet
expect 0 "stored shop" run good.env
expect 0 '"tables":1,"rows":1000,"result":"restored"' test-restore good.env
grep -qF 'CHECK_SQL: 1000' "$work/out"
grep -q '"rows":1000' "$work/state/restore-tests.jsonl"

echo "== it reads only, and leaves nothing behind"
query "SELECT 1" > /dev/null
[ -z "$(find "$work/state" -name 'work.*')" ]
[ -z "$(docker ps -aq --filter name=restore-test-)$(docker network ls -q --filter name=restore-test-)" ]
[ -z "$(docker exec "$db" sh -c 'ls /var/opt/mssql/data/*.bak 2> /dev/null' || true)" ]
if grep -rqF "$password" "$work/repo" "$work/state"; then echo "::error::the password is in the output"; exit 1; fi

echo "== it does not call a bad backup good"
config empty.env empty
expect 0 "stored empty" run empty.env
expect 1 "there are 0 tables" test-restore empty.env
config old.env shop MAX_AGE_HOURS=0; sleep 1
expect 1 "the backups stopped" test-restore old.env
config slow.env shop RTO_SECONDS=0
expect 1 "more than RTO_SECONDS" test-restore slow.env
config wrong.env shop "CHECK_SQL='SELECT max(id) FROM missing'"
expect 1 "CHECK_SQL failed" test-restore wrong.env
config never.env never
before="$(snapshots)"
expect 1 "db-backup:" run never.env
expect 1 "no backup of never" test-restore never.env
docker stop "$db" > /dev/null
expect 1 "db-backup:" run good.env
[ "$(snapshots)" = "$before" ]

echo "== old backups go only when asked"
docker start "$db" > /dev/null
for _ in $(seq 90); do query 'SELECT 1' > /dev/null 2>&1 && break; sleep 1; done
config prune.env shop PRUNE=yes KEEP_DAILY=1 KEEP_WEEKLY=1 KEEP_MONTHLY=1
expect 0 "stored shop" run prune.env
[ "$(snapshots)" = 2 ] # the newest of shop, and the one of empty
expect 0 '"rows":1000' test-restore good.env
echo "db-backup-check ($kind): proven"
