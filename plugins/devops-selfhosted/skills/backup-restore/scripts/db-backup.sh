#!/usr/bin/env bash
# Backs up one database that runs in a Docker container, and proves that the backup can be restored
# (ideal-agentic-env, devops-selfhosted:backup-restore).
#   db-backup.sh run          <config>   dump, verify, store encrypted with restic
#   db-backup.sh test-restore <config>   restore the newest backup into a throwaway container, count, time, record
# The config is a shell file that only its owner can read (chmod 600). See assets/backup.env.example.
# Exit: 0 done, 1 failed, 2 wrong use or config. The live database is only read.
set -euo pipefail
umask 077

usage() { echo "usage: db-backup.sh run|test-restore <config>" >&2; exit 2; }
wrong() { echo "db-backup: $*" >&2; exit 2; }
die() { echo "db-backup: $*" >&2; exit 1; }
say() { echo "db-backup: $*"; }

[ $# = 2 ] || usage
command=$1 config=$2
case "$command" in run | test-restore) ;; *) usage ;; esac
[ -f "$config" ] || wrong "no config file: $config"
[ -z "$(find "$config" -perm -0040 -o -perm -0004 -o -perm -0020 -o -perm -0002)" ] || wrong "$config can be read or changed by others: chmod 600"
set -a
# shellcheck disable=SC1090
. "$config"
set +a
for name in DB_KIND DB_NAME RESTIC_REPOSITORY; do [ -n "${!name:-}" ] || wrong "$name is not set in $config"; done
[ -n "${RESTIC_PASSWORD:-}${RESTIC_PASSWORD_FILE:-}${RESTIC_PASSWORD_COMMAND:-}" ] || wrong "the restic password is not set in $config"
case "$DB_KIND" in postgres | sqlserver) ;; *) wrong "DB_KIND is postgres or sqlserver" ;; esac
[[ "$DB_NAME" =~ ^[A-Za-z0-9_][A-Za-z0-9_-]*$ ]] || wrong "DB_NAME may hold only letters, digits, _ and -"
state="${STATE_DIR:-/var/lib/db-backup}"
tag="db-$DB_KIND-$DB_NAME"
mkdir -p "$state"
if command -v flock > /dev/null; then
  exec 9> "$state/$tag.lock"
  flock -n 9 || die "another run for $DB_NAME is not finished"
fi
work="$(mktemp -d "$state/work.XXXXXX")"
throwaway=""
cleanup() {
  if [ -n "$throwaway" ]; then
    docker rm -f -v "$throwaway" > /dev/null 2>&1 || true
    docker network rm "$throwaway" > /dev/null 2>&1 || true
  fi
  [ -z "${inside:-}" ] || docker exec "$DB_CONTAINER" rm -f "$inside" > /dev/null 2>&1 || true
  rm -rf "${work:?}"
}
trap cleanup EXIT

# Passwords travel in the environment, never as an argument that `ps` shows.
sql_in() { # sql_in <container> <user> <password> <database> <query>
  SQLCMDPASSWORD="$3" docker exec -e SQLCMDPASSWORD "$1" "${SQLCMD:-/opt/mssql-tools18/bin/sqlcmd}" -C -S localhost -U "$2" -d "$4" -b -h -1 -W -Q "SET NOCOUNT ON; $5"
}
wait_for() { # wait_for <seconds> <command...>
  local end=$((SECONDS + $1))
  shift
  until "$@" > /dev/null 2>&1; do
    [ $SECONDS -lt $end ] || return 1
    sleep 1
  done
}

run_backup() {
  [ -n "${DB_CONTAINER:-}" ] || wrong "DB_CONTAINER is not set in $config"
  local folder="$work/$tag" user
  mkdir "$folder"
  if [ "$DB_KIND" = postgres ]; then
    user="${DB_USER:-postgres}"
    export PGPASSWORD="${DB_PASSWORD:-}"
    docker exec -e PGPASSWORD "$DB_CONTAINER" pg_dump -U "$user" --format=custom --dbname="$DB_NAME" > "$folder/database" || die "pg_dump failed"
    # Roles are not part of a database dump. Their passwords stay out of the backup.
    docker exec -e PGPASSWORD "$DB_CONTAINER" pg_dumpall -U "$user" --globals-only --no-role-passwords > "$folder/roles.sql" || die "pg_dumpall failed"
    docker exec -i "$DB_CONTAINER" pg_restore --list < "$folder/database" > /dev/null || die "the dump is not readable"
  else
    user="${DB_USER:-sa}"
    local model
    model="$(sql_in "$DB_CONTAINER" "$user" "${DB_PASSWORD:-}" master "SELECT CASE WHEN d.recovery_model_desc <> 'SIMPLE' AND NOT EXISTS (SELECT 1 FROM msdb.dbo.backupset b WHERE b.database_name = d.name AND b.type = 'L' AND b.backup_finish_date > DATEADD(day, -1, GETDATE())) THEN 'log' ELSE 'ok' END FROM sys.databases d WHERE d.name = '$DB_NAME'")" || die "the server does not answer"
    [ -n "$model" ] || die "no database named $DB_NAME"
    [ "$model" = ok ] || say "WARNING: the recovery model is not SIMPLE and there is no log backup of the last day. The log file grows until the disk is full."
    inside="/var/opt/mssql/data/$tag-$$.bak"
    # COPY_ONLY: does not disturb another tool's chain of differential backups.
    sql_in "$DB_CONTAINER" "$user" "${DB_PASSWORD:-}" master "BACKUP DATABASE [$DB_NAME] TO DISK = '$inside' WITH COPY_ONLY, COMPRESSION, CHECKSUM, INIT; RESTORE VERIFYONLY FROM DISK = '$inside' WITH CHECKSUM;" > /dev/null || die "BACKUP DATABASE failed"
    docker cp -q "$DB_CONTAINER:$inside" "$folder/database" || die "could not copy the backup out of the container"
    docker exec "$DB_CONTAINER" rm -f "$inside"
    inside=""
  fi
  [ -s "$folder/database" ] || die "the backup is empty"
  { date +%s; docker inspect --format '{{.Config.Image}}' "$DB_CONTAINER"; } > "$folder/meta"
  restic cat config > /dev/null 2>&1 || die "the restic repository does not answer. The first time: restic init"
  (cd "$work" && restic backup --quiet --tag "$tag" "$tag") || die "restic backup failed"
  say "stored $DB_NAME, $(du -h "$folder/database" | cut -f1)"
  if [ "${PRUNE:-no}" = yes ]; then
    restic forget --quiet --tag "$tag" --group-by tags --keep-daily "${KEEP_DAILY:-14}" --keep-weekly "${KEEP_WEEKLY:-8}" --keep-monthly "${KEEP_MONTHLY:-6}" --prune || die "restic forget failed"
  fi
  # A push monitor (for example Uptime Kuma on another server) that raises an alarm when this call does not come.
  if [ -n "${HEARTBEAT_URL:-}" ]; then curl -fsS -m 10 -o /dev/null "$HEARTBEAT_URL" || say "WARNING: the heartbeat was not accepted"; fi
}

test_restore() {
  local started=$SECONDS folder created image age tables rows answer="" seconds
  mkdir "$work/restored"
  restic restore latest --quiet --tag "$tag" --target "$work/restored" || die "no backup of $DB_NAME could be read"
  folder="$(dirname "$(find "$work/restored" -type f -name meta -path "*/$tag/*" | head -n 1)")"
  [ -s "$folder/database" ] || die "the newest backup holds no database"
  created="$(sed -n 1p "$folder/meta")"
  image="${RESTORE_IMAGE:-$(sed -n 2p "$folder/meta")}"
  age=$(($(date +%s) - created))
  [ "$age" -le $((${MAX_AGE_HOURS:-26} * 3600)) ] || die "the newest backup is $((age / 3600)) hours old (limit ${MAX_AGE_HOURS:-26}): the backups stopped"

  local name="restore-test-$$" password
  password="Aa1-$(od -An -N 18 -tx1 /dev/urandom | tr -d ' \n')"
  throwaway="$name"
  # An internal network: the copy of the data cannot reach anything, and nothing outside reaches it.
  docker network create --internal "$name" > /dev/null || die "could not create a network"
  not_started() { docker logs --tail 25 "$name" >&2 || true; die "the throwaway server did not start"; }
  if [ "$DB_KIND" = postgres ]; then
    POSTGRES_PASSWORD="$password" docker run -d --name "$name" --network "$name" -e POSTGRES_PASSWORD "$image" > /dev/null || die "could not start $image"
    # Over TCP: during its first start the image runs a temporary server that listens only on the socket.
    wait_for 120 docker exec "$name" pg_isready -q -h 127.0.0.1 -U postgres || not_started
    docker exec "$name" createdb -U postgres restored
    docker exec -i "$name" pg_restore -U postgres --no-owner --no-acl --exit-on-error -d restored < "$folder/database" || die "pg_restore failed"
    ask() { docker exec "$name" psql -U postgres -d restored -X -At -v ON_ERROR_STOP=1 -c "$1"; }
    local list="FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind = 'r' AND n.nspname NOT IN ('pg_catalog', 'information_schema')"
    tables="$(ask "SELECT count(*) $list")"
    rows="$(ask "SELECT coalesce(sum((xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint), 0) $list")"
  else
    MSSQL_SA_PASSWORD="$password" docker run -d --name "$name" --network "$name" -e ACCEPT_EULA=Y -e MSSQL_PID="${MSSQL_PID:-Developer}" -e MSSQL_SA_PASSWORD "$image" > /dev/null || die "could not start $image"
    wait_for 180 sql_in "$name" sa "$password" master "SELECT 1" || not_started
    docker cp -q "$folder/database" "$name:/var/opt/mssql/data/restore-test.bak"
    docker exec -u 0 "$name" chmod 644 /var/opt/mssql/data/restore-test.bak
    sql_in "$name" sa "$password" master "RESTORE DATABASE [$DB_NAME] FROM DISK = '/var/opt/mssql/data/restore-test.bak' WITH CHECKSUM; DBCC CHECKDB ([$DB_NAME]) WITH NO_INFOMSGS;" || die "RESTORE DATABASE failed"
    ask() { sql_in "$name" sa "$password" "$DB_NAME" "$1"; }
    tables="$(ask "SELECT count(*) FROM sys.tables WHERE is_ms_shipped = 0")"
    rows="$(ask "SELECT coalesce(sum(p.rows), 0) FROM sys.partitions p JOIN sys.tables t ON t.object_id = p.object_id WHERE p.index_id IN (0, 1) AND t.is_ms_shipped = 0")"
  fi
  tables="${tables//[[:space:]]/}" rows="${rows//[[:space:]]/}"
  [ "$tables" -gt 0 ] && [ "$rows" -gt 0 ] || die "restored, but there are $tables tables with $rows rows"
  if [ -n "${CHECK_SQL:-}" ]; then
    answer="$(ask "$CHECK_SQL")" || die "CHECK_SQL failed"
    [ -n "${answer//[[:space:]]/}" ] && [ "$answer" != NULL ] || die "CHECK_SQL gave no answer"
    say "CHECK_SQL: $answer"
  fi
  seconds=$((SECONDS - started))
  [ -z "${RTO_SECONDS:-}" ] || [ "$seconds" -le "$RTO_SECONDS" ] || die "the restore took $seconds seconds, more than RTO_SECONDS=$RTO_SECONDS"
  printf '{"date":"%s","database":"%s","backup_age_hours":%d,"restore_seconds":%d,"tables":%d,"rows":%d,"result":"restored"}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$DB_NAME" $((age / 3600)) "$seconds" "$tables" "$rows" | tee -a "$state/restore-tests.jsonl"
}

if [ "$command" = run ]; then run_backup; else test_restore; fi
