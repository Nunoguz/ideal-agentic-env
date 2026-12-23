#!/usr/bin/env node
// Confirms on a real MySQL what data-sql's mysql.md rule and migration-check say about schema changes. CI runs it
// in fixtures.yml. It uses the mysql client inside the container, and only its own tables in the database `app`.
//
//   MYSQL_CONTAINER=<container id> node scripts/mysql-ddl-check.mjs
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CASES, SETUP, stated } from "./mysql-ddl-cases.mjs";

const NOT_ONLINE = /ERROR 184[56]\b/; // ER_ALTER_OPERATION_NOT_SUPPORTED(_REASON)

function client(container) {
  return (statements, force = false) => {
    const r = spawnSync("docker", ["exec", "-i", container, "mysql", "-uroot", "-N", "-B", ...(force ? ["--force"] : []), "app"], { input: `${statements.join(";\n")};\n`, encoding: "utf8", timeout: 60000 });
    if (r.error) throw r.error;
    return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr.trim() };
  };
}

export function check(sql) {
  const failures = [];
  const report = (ok, text) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${text}`);
    if (!ok) failures.push(text);
  };
  const must = (statements) => {
    const r = sql(statements);
    if (!r.ok) throw new Error(`${statements.join("; ")}\n${r.err}`);
    return r.out;
  };
  console.log(`MySQL ${must(["select version()"])}`);

  for (const c of CASES) {
    must([...SETUP, ...(c.before ?? [])]);
    const r = sql([...(c.session ? [c.session] : []), stated(c.sql)]);
    const online = r.ok ? true : NOT_ONLINE.test(r.err) ? false : null;
    report(online === c.online, `${c.online ? "online " : "refused"}  ${c.sql}${online === c.online ? "" : `  -> ${r.err || "accepted"}`}`);
    // The statement itself must be valid, or the refusal would prove nothing.
    if (!c.online) report(sql([c.sql]).ok, `valid    ${c.sql}`);
  }

  must(SETUP);
  must(["alter table loans add column b int not null"]);
  report(must(["select b from loans"]) === "0", "ADD COLUMN NOT NULL without a DEFAULT gives existing rows 0");
  report(!sql(["alter table loans add column d datetime not null"]).ok, "the same with a datetime fails in strict mode");

  must(SETUP);
  sql(["start transaction", "insert into parent values (2)", "alter table loans add column b int", "alter table loans add column b int", "rollback"], true);
  report(must(["select count(*) from parent where id = 2"]) === "1", "a schema statement commits the open transaction");
  report(must(["select count(*) from information_schema.columns where table_schema = 'app' and table_name = 'loans' and column_name = 'b'"]) === "1", "the first ALTER stays after the second one fails");

  must(SETUP);
  must(["set foreign_key_checks = 0", "update loans set pid = 99", "alter table loans add constraint fk foreign key (pid) references parent (id)"]);
  report(must(["select count(*) from loans l left join parent p on p.id = l.pid where p.id is null"]) === "1", "a foreign key added with foreign_key_checks off leaves orphans unchecked");

  report(must(["select @@global.lock_wait_timeout"]) === "31536000", "lock_wait_timeout defaults to a year");
  report(must(["select @@global.transaction_isolation"]) === "REPEATABLE-READ", "the default isolation is REPEATABLE READ");
  report(/STRICT_TRANS_TABLES/.test(must(["select @@global.sql_mode"])), "strict mode is the default");
  must(SETUP);
  must(["create table child (email varchar(50) unique) character set utf8mb4"]);
  // "José" as bytes, so the client's character set does not matter.
  must(["insert into child values (_utf8mb4 0x4A6F73C3A9)"]);
  report(must(["select char_length(email) from child"]) === "4", "the accented value is stored as four characters");
  report(!sql(["insert into child values ('JOSE')"]).ok, "the default collation ignores case and accents in a unique key");
  must(["drop table child, loans, parent"]);
  return failures;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const container = process.env.MYSQL_CONTAINER;
  if (!container) {
    console.error("mysql-ddl-check: set MYSQL_CONTAINER to a throwaway MySQL container");
    process.exit(2);
  }
  const failures = check(client(container));
  console.log(failures.length ? `\n${failures.length} claim(s) of data-sql are wrong for this server` : "\nevery claim holds");
  process.exit(failures.length ? 1 : 0);
}
