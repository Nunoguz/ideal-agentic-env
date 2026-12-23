---
name: backup-restore
description: Plan, automate and test backups and restores for self-hosted data (PostgreSQL, SQL Server, volumes) - schedule, encryption, off-site copies, retention aligned with the data inventory, and a timed restore test with the result recorded. Use when setting up or reviewing backups, before a risky migration or deployment, or when asked whether data can be restored.
---

# Backup and restore

A backup that was never restored is a hope, not a control.

## Plan

- **Targets:** state RPO (data you may lose) and RTO (time to restore) per database with the user. They drive the schedule.
- **A database in a Docker container:** use the script below. PostgreSQL gets `pg_dump --format=custom`, SQL Server a checked full backup. For point-in-time recovery, WAL archiving with pgBackRest or WAL-G. **SQL Server:** full plus differential and log backups.
- **Volumes and files:** restic (or the platform's snapshots) with encryption.
- **Where:** encrypted, off the host, in another account or provider (the 3-2-1 rule). The backup credentials cannot delete backups (immutability or object lock where available).
- **Retention:** follows `docs/compliance/retention-policy.md`. Personal data deleted on request also expires from backups within the stated period; record that period in the retention policy.

## The script

`${CLAUDE_SKILL_DIR}/scripts/db-backup.sh` backs up PostgreSQL and SQL Server containers with restic (free, encrypted, off-site
over SFTP or S3) and tests the restore. It reads the live database and writes nothing to it. A nightly dump loses up to a
day: when the RPO is shorter, use WAL or log backups instead.

1. On the server: `apt-get install restic`, copy the script to `/usr/local/sbin/`, and `assets/backup.env.example` to
   `/etc/db-backup/<name>.env` (root, `chmod 600`). The user fills in passwords; never ask for them in the chat.
2. `restic init` once. **The restic password also belongs in the team's password manager:** without it nobody can restore.
3. Run `db-backup.sh run <config>` and `db-backup.sh test-restore <config>` by hand, and read the output. Set `CHECK_SQL` to a
   question whose answer shows that the data is recent.
4. Schedule both with the units in `assets/db-backup.systemd`. Set `HEARTBEAT_URL`: a backup that silently stops is the usual
   way to lose data.
5. Files and volumes (uploads) go into the same repository with `restic backup <folder>`. They need their own restore test.

The restore test starts a container without a way out of its network from the same image, so the server needs free memory and disk for a second
copy. On another machine set `RESTORE_IMAGE`; that also proves that the backup does not depend on this server.

## Test the restore

`test-restore` does steps 1 to 3 and appends the result to `/var/lib/db-backup/restore-tests.jsonl`.


1. Restore the latest backup into a separate, isolated environment, never over production. core's shell guard asks before `pg_restore --clean`.
2. Check it: row counts of the main tables, the latest record's timestamp, and that the application starts against it.
3. Time it and compare it with the RTO.
4. Record the date, the backup used, the duration and the result (in the control map, governance `control-map`). That is the evidence for SOC 2 and ISO 27001 (A.8.13).

Do this at least quarterly, and before a migration that changes or drops data.
