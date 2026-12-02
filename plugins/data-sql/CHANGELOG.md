# Changelog — data-sql

## 1.1.1

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).

## 1.1.0

- New skill `db-explore`: looks at real data only through a read-only role (`DATABASE_URL_READONLY`, named in `dataSql.readonlyUrlEnv`), prefers a branch or staging copy, aggregates or masks personal data, explains slow queries. Without read-only access it gives the SQL to create a role (PostgreSQL, MySQL, SQL Server; `references/readonly-roles.md`) and stops ([ADR-0019](../../docs/adr/0019-read-only-database-access-and-confirmation.md)).
- Guarded commands, written by `/data-sql:setup`: SQL clients changing data, schema or permissions and migration tools (`prisma migrate deploy|reset`, `prisma db push`, `drizzle-kit push`, `flyway`, `liquibase`, `dotnet ef database update|drop`) ask first. Against a production-looking target, those SQL commands, SQL script files and the commands that wipe a database need the user's typed confirmation (core 1.4.0). Re-run `/data-sql:setup` to add them to an existing project.
- The README is now in English.

## 1.0.1

- Needs Claude Code 2.1.323 or newer (`engines` in `plugin.json`). Older versions ignore the field and still load the plugin.
- Depends on `core` (`dependencies`): installing this plugin also installs core, and Claude Code refuses to disable core while this plugin is enabled ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)). No behavior change.

## 1.0.0

- Stabil: 1.x içinde kırıcı değişiklik yok; kırıcı her değişiklik major sürüm ve göç notuyla gelir ([ADR-0012](../../docs/adr/0012-v1-surum-sozu.md)). 0.2.0'ın üzerine yalnız bu bölümdeki maddeleri getirir.
- **Flyway:** yeni `flyway` profili ve `flyway.md` kuralı (forward-only, numaralandırma, `clean` yasağı, `ddl-auto=validate`, veritabanı modülü). JVM sürücüleri (`org.postgresql:postgresql`, `mssql-jdbc`, `mysql-connector-j`, MariaDB) ve Spring Boot JDBC/JPA starter'ları `sql`, `postgres`, `sqlserver` ve `mysql` profillerini algılıyor. JVM projesinde CI'a veritabanı servisi eklenmez (testler Testcontainers kullanır); setup bunu, Testcontainers yoksa da eksikliği not olarak söyler.
- README: SQL Server native istemci paketleri varsayılan lisans allowlist'ine girmedi (repo sahibi kararı); proje başına, bitiş tarihli `[[PackageOverrides]]` örneği.
- Ortak setup kütüphanesi (`stack-lib.mjs`) güncellendi: Maven/Gradle manifestleri, `dependencyPrefixes` koşulu, platforma göre verify komutu, koşullu Dependabot girdisi. LSP kontrolü binary'yi artık çalıştırmıyor, PATH'te arıyor. Bu plugin'in davranışı değişmedi.

## 0.2.0

- **EF Core:** yeni `efcore` profili ve `efcore.md` kuralı (migration'ların gözden geçirilmesi ve deploy adımında uygulanması, `EnsureCreated` yasağı, `AsNoTracking`, N+1, `FromSqlRaw` enjeksiyonu, `ExecuteUpdate`/`ExecuteDelete`'in interceptor'ları atlaması, concurrency token'ları). `migration-check` EF Core migration'larını `MigrationBuilder` çağrıları üzerinden denetler ve `Sql("...")` içindeki SQL'i SQL kurallarından geçirir.
- **SQL Server:** `sqlserver` profili artık `sqlserver.md` kuralını kurar ve `Microsoft.EntityFrameworkCore.SqlServer`/`Microsoft.Data.SqlClient` ile de algılanır. `migration-check`, `ONLINE = ON` olmadan kurulan index için uyarı verir. `ci.yml`'e SQL Server 2025 (Developer) job service'i.
- **PostgreSQL:** Npgsql ve `Npgsql.EntityFrameworkCore.PostgreSQL` ile de algılanır.
- `setup`: Kurduğu CI script'leri artık yönetilen dosya ([ADR-0008](../../docs/adr/0008-yonetilen-dosyalar-ve-refresh.md)). `--refresh` onları elle değiştirilmemişlerse günceller; `--print <yol>` yazılacak içeriği gösterir; `--adopt <yol>` işaretsiz ya da elle değiştirilmiş bir kopyayı kullanıcı onayıyla değiştirir.
- `setup`: Kural dosyasında yalnız işaretteki sürüm değiştiyse dosya "outdated" sayılmıyor; `--refresh` gereksiz bir değişiklik üretmiyor.
- Ortak setup kodu stack sözleşmesi v2'ye geçti ([ADR-0010](../../docs/adr/0010-stack-sozlesmesi-v2.md)): `.csproj` manifestleri, `sdk`/`fileContains` koşulları, `{solution}` yer tutucusu ve `ci.yml` blokları.
- `setup`: PostgreSQL sürücüsü (pg, postgres, Npgsql) olan bir projede `ci.yml`'e digest'e pinli bir PostgreSQL job service'i ekler ve bağlantı ayarını not olarak söyler.

## 0.1.1

- Setup, aynı formatter'ı başka bir plugin'in zaten çalıştırdığı dosyalar için tekrar eklemiyor; yalnız kapsanmayan uzantıları ekliyor. Önceden stack-node ve stack-web birlikte kurulunca prettier `.ts` dosyalarında iki kez çalışıyordu (ortak `stack-lib.mjs`).
- `migration-check`: `lock_timeout` uyarısı artık yalnız var olan bir tabloyu değiştiren migration'larda çıkıyor. Önceden Drizzle'ın ürettiği ilk migration'da (aynı dosyada yaratılan tabloya FK ekleme) da çıkıyordu.

## 0.1.0

- `migration-check.mjs` (projeye `.github/scripts/` altında kurulur, `verify.fast` adımı):
  - Merge edilmiş migration'ların değişmezliğini CI'da da zorlar.
  - Yeni migration'larda kilit ve veri kaybı riski için lint yapar. Bulgu yalnız gerekçeli bir `allow` notuyla kabul edilir ([ADR-0007](../../docs/adr/0007-migration-guvenligi.md)).
- `stack.json` profilleri:
  - `sql`, `postgres`, `mysql`, `sqlserver`, `drizzle`, `prisma`.
  - Veritabanı türü `dataSql.dialect`'e yazılır.
  - Drizzle'ın migration klasörü korunan yollara eklenir.
- Kurallar: `sql.md`, `migrations.md`, `postgres.md`, `drizzle.md`, `prisma.md`.
- Skill'ler: `setup`, `migration`, `query-review`, `rls`.
- Agent: `db-reviewer` (salt okunur).

## 0.0.1

- İskelet oluşturuldu (Faz 0).
