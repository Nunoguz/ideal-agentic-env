// What data-sql says about MySQL schema changes, as cases that a real server can confirm (mysql-ddl-check.mjs).
// `online`: whether MySQL accepts the statement with ALGORITHM=INPLACE, LOCK=NONE. migration-check must have a finding
// exactly when it does not. `rule` is that finding, or, for an online statement, a finding given for another reason
// (`strict` for a statement migration-check cannot tell from an offline one, so it asks for the explicit clause).
export const SETUP = [
  "drop table if exists child, loans, parent",
  "create table parent (id bigint primary key)",
  "create table loans (id bigint not null auto_increment primary key, pid bigint, a int, title varchar(50), body text, pt point not null srid 4326)",
  "insert into parent values (1)",
  "insert into loans (pid, a, title, body, pt) values (1, 5, 'x', 'y', st_srid(point(1, 1), 4326))",
];

export const CASES = [
  { sql: "alter table loans add column b int", online: true },
  { sql: "alter table loans add column b int not null default 0", online: true },
  { sql: "alter table loans add column b int not null", online: true, rule: "add-column-not-null" },
  { sql: "alter table loans add index loans_a (a)", online: true },
  { sql: "create index loans_a on loans (a)", online: true },
  { sql: "create unique index loans_a on loans (a)", online: true },
  { sql: "alter table loans add column g int as (a + 1) virtual", online: true },
  { sql: "alter table loans modify title varchar(60)", online: true, rule: "alter-column-type", strict: true },
  { sql: "alter table loans modify a int not null", online: true, rule: "alter-column-type", strict: true },
  { sql: "alter table loans change a amount int", online: true, rule: "drop-or-rename" },
  { sql: "alter table loans rename column a to amount", online: true, rule: "drop-or-rename" },
  { sql: "alter table loans modify id bigint not null, drop primary key, add primary key (id, a)", online: true, before: ["alter table loans modify a int not null", "alter table loans modify id bigint not null"], rule: "alter-column-type", strict: true },
  { sql: "alter table loans modify a bigint", online: false, rule: "alter-column-type" },
  { sql: "alter table loans add constraint fk foreign key (pid) references parent (id)", online: false, rule: "table-copy" },
  { sql: "alter table loans add foreign key (pid) references parent (id)", online: true, session: "set foreign_key_checks = 0", rule: "table-copy", strict: true },
  { sql: "alter table loans add constraint c check (a > 0)", online: false, rule: "table-copy" },
  { sql: "alter table loans drop primary key", online: false, before: ["alter table loans modify id bigint not null"], rule: "table-copy" },
  { sql: "alter table loans convert to character set latin1", online: false, rule: "table-copy" },
  { sql: "alter table loans add column g int as (a + 1) stored", online: false, rule: "table-copy" },
  { sql: "alter table loans add fulltext index ft (title)", online: false, rule: "table-copy" },
  { sql: "create fulltext index ft on loans (title)", online: false, rule: "table-copy" },
  { sql: "create spatial index sp on loans (pt)", online: false, rule: "table-copy" },
];

/** The statement with the clause that makes MySQL refuse to copy the table. */
export const stated = (sql) => (/^create\b/.test(sql) ? `${sql} algorithm=inplace lock=none` : `${sql}, algorithm=inplace, lock=none`);
