#!/usr/bin/env node
// Runs the SQL files that data-sql ships against a real server, in a container of its own that it removes again. CI runs it in fixtures.yml.
//
//   node scripts/data-sql-check.mjs postgres|mysql|sqlserver [image]
//
// The image is the pinned one of plugins/data-sql/ci/<database>.yml. Outside CI nothing is downloaded.
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "../plugins/data-sql");
const sql = (path) => readFileSync(join(PLUGIN, "skills", path), "utf8");
const name = process.argv[2];
const password = `Ci-${randomBytes(12).toString("hex")}-Pw!`;

function docker(args, input) {
  const r = spawnSync("docker", args, { input, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  if (r.error) throw r.error;
  return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr.trim() };
}

const DATABASES = {
  postgres: {
    env: ["POSTGRES_HOST_AUTH_METHOD=trust"],
    command: ["postgres", "-c", "shared_preload_libraries=pg_stat_statements"],
    client: (db) => ["psql", "-h", "127.0.0.1", "-U", "postgres", "-d", db, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-A", "-t", "-F", "|"],
    system: "postgres",
    bad: `
      create table parent (id serial primary key, doc json, price double precision, at timestamp);
      create table child (id bigint primary key, parent_id int references parent, other_id int, a int, b int);
      create table keyless (x int);
      create index child_a on child (a); create index child_ab on child (a, b); create index child_partial on child (a) where b > 0;
      alter table child add constraint a_positive check (a > 0) not valid;`,
    rules: ["foreign-key-without-index", "id-without-foreign-key", "inexact-money", "json-as-text", "no-primary-key", "not-validated", "redundant-index", "small-primary-key", "timestamp-without-zone"],
    now: "now()",
    allowed: ["insert into bookings (room, customer_id, during) values (1, 1, '[2026-01-01 10:00Z, 2026-01-01 11:00Z)')", "insert into bookings (room, customer_id, during) values (1, 1, '[2026-01-01 11:00Z, 2026-01-01 12:00Z)')"],
    refused: ["insert into bookings (room, customer_id, during) values (1, 1, '[2026-01-01 10:30Z, 2026-01-01 10:40Z)')", "insert into bookings (room, customer_id, during) values (2, 1, 'empty')"],
  },
  mysql: {
    env: ["MYSQL_ALLOW_EMPTY_PASSWORD=yes"],
    command: [],
    client: (db) => ["mysql", "-h", "127.0.0.1", "-u", "root", "-N", "-B", db],
    system: "mysql",
    bad: `
      create table parent (id int auto_increment primary key, price double, at timestamp, name varchar(10) character set latin1);
      create table child (id bigint primary key, parent_id int, other_id int, a int, b int, foreign key (parent_id) references parent (id), key child_a (a), key child_ab (a, b));
      create table keyless (x int) engine = MyISAM;`,
    rules: ["id-without-foreign-key", "inexact-money", "no-primary-key", "not-innodb", "redundant-index", "small-primary-key", "three-byte-text", "timestamp-2038"],
    now: "utc_timestamp(6)",
  },
  sqlserver: {
    env: ["ACCEPT_EULA=Y", "MSSQL_PID=Developer", `MSSQL_SA_PASSWORD=${password}`],
    command: [],
    client: (db) => ["bash", "-c", `cat > /tmp/in.sql && /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P "$MSSQL_SA_PASSWORD" -d ${db} -I -b -h -1 -W -s "|" -i /tmp/in.sql`],
    system: "master",
    bad: `
      CREATE TABLE parent (id int IDENTITY PRIMARY KEY, price float, at datetime, doc ntext);
      CREATE TABLE child (id bigint PRIMARY KEY, parentId int REFERENCES parent, otherId int, a int, b int, INDEX child_a (a), INDEX child_ab (a, b));
      CREATE TABLE keyless (x int);
      ALTER TABLE child WITH NOCHECK ADD CONSTRAINT a_positive CHECK (a > 0);`,
    rules: ["foreign-key-without-index", "id-without-foreign-key", "inexact-money", "no-primary-key", "not-validated", "old-date-type", "old-text-type", "redundant-index", "small-primary-key"],
    now: "SYSUTCDATETIME()",
  },
};

const d = DATABASES[name];
if (!d) throw new Error("usage: data-sql-check.mjs postgres|mysql|sqlserver [image]");
const image = process.argv[3] ?? /^\s*image:\s*(\S+)/m.exec(readFileSync(join(PLUGIN, `ci/${name}.yml`), "utf8"))[1];
const started = docker(["run", "-d", "--rm", ...(process.env.CI ? [] : ["--pull", "never"]), ...d.env.flatMap((e) => ["-e", e]), image, ...d.command]);
if (!started.ok) throw new Error(started.err);
const container = started.out;

const query = (db, text) => docker(["exec", "-i", container, ...d.client(db)], text);
const must = (db, text) => {
  const r = query(db, text);
  assert.ok(r.ok, `${text.slice(0, 200)}\n${r.err}\n${r.out}`);
  return r.out;
};
const rows = (text) => text.split("\n").filter(Boolean).map((l) => l.split(name === "mysql" ? "\t" : "|"));
const step = (text) => console.log(`ok  ${text}`);

try {
  const end = Date.now() + 120_000;
  while (!query(d.system, "select 1;").ok) {
    if (Date.now() > end) throw new Error(`${name} did not start\n${docker(["logs", "--tail", "50", container]).out}`);
    spawnSync("sleep", ["1"]);
  }
  for (const db of ["app", "bad"]) must(d.system, `create database ${db};`);

  // schema-design: the example keeps its rules.
  must("app", sql(`schema-design/sql/${name}-example.sql`));
  const customer = (email, more = ["", ""]) => `insert into customers (email, name${more[0]}) values ('${email}', 'x'${more[1]})`;
  const order = (columns, values) => `insert into orders (${columns}) values (${values})`;
  const allowed = [
    customer("a@example.com"),
    customer("b@example.com", [", deleted_at", `, ${d.now}`]),
    customer("b@example.com"),
    "insert into products (sku, name, price, currency) values ('A', 'x', 1.10, 'EUR')",
    order("customer_id", "1"),
    order("customer_id, status, cancelled_at", `1, 'cancelled', ${d.now}`),
    "insert into order_lines (order_id, line_no, product_id, quantity, unit_price) values (1, 1, 1, 1, 1.10)",
    ...(d.allowed ?? []),
  ];
  const refused = [
    customer("A@example.com"),
    customer("nobody"),
    "insert into products (sku, name, price, currency) values ('A', 'x', 1, 'EUR')",
    "insert into products (sku, name, price, currency) values ('B', 'x', -1, 'EUR')",
    "insert into products (sku, name, price, currency) values ('C', 'x', 1, 'eur')",
    "insert into products (sku, name, price, currency, attributes) values ('D', 'x', 1, 'EUR', '[]')",
    order("customer_id", "999"),
    order("customer_id, status", "1, 'lost'"),
    order("customer_id, status", "1, 'cancelled'"),
    order("customer_id, cancelled_at", `1, ${d.now}`),
    "insert into order_lines (order_id, line_no, product_id, quantity, unit_price) values (1, 1, 1, 1, 1)",
    "insert into order_lines (order_id, line_no, product_id, quantity, unit_price) values (1, 2, 1, 0, 1)",
    "delete from customers where id = 1",
    ...(d.refused ?? []),
  ];
  for (const s of allowed) must("app", `${s};`);
  for (const s of refused) {
    const r = query("app", `${s};`);
    assert.ok(!r.ok && /constraint|check|duplicate|foreign key|overlap/i.test(r.err + r.out), `not refused by a rule: ${s}\n${r.err}${r.out}`);
  }
  step(`the example schema takes ${allowed.length} good statements and refuses ${refused.length} bad ones`);

  assert.equal(must("app", sql(`schema-design/sql/${name}-lint.sql`)), "", "the example schema has no findings");
  must("bad", d.bad);
  const found = rows(must("bad", sql(`schema-design/sql/${name}-lint.sql`)));
  assert.deepEqual([...new Set(found.map((r) => r[0]))].sort(), d.rules, JSON.stringify(found, null, 1));
  assert.ok(found.every((r) => r.length === 3 && r[2]), "three columns");
  assert.equal(found.filter((r) => r[0] === "redundant-index").length, 1);
  step(`the lint has no finding for the example and ${d.rules.length} rules for a bad schema`);

  // seed-data: many rows, the same every time.
  must("app", `${name === "postgres" ? "delete from bookings; " : ""}delete from orders; delete from products; delete from customers;`);
  must("app", sql(`seed-data/sql/${name}-volume.sql`));
  const count = (text) => Number(must("app", text));
  const none = name === "sqlserver" ? "SET NOCOUNT ON; " : "";
  assert.deepEqual(["customers", "products", "orders", "order_lines"].map((t) => count(`${none}select count(*) from ${t};`)), [20000, 1000, 200000, 400000]);
  const largest = count(`${none}select max(c) from (select count(*) as c from orders group by customer_id) x;`);
  assert.ok(largest > 1000, `an uneven distribution, the largest customer has ${largest}`);
  assert.equal(count(`${none}select count(*) from customers where email not like '%@example.com';`), 0);
  step(`the volume data: 200000 orders, ${largest} of them of one customer`);
} finally {
  docker(["rm", "-f", container]);
}
