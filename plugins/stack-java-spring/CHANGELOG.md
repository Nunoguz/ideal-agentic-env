# Changelog — stack-java-spring

## 1.0.2

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).

- The CI fragments (`ci/setup-java-maven.yml`, `ci/setup-java-gradle.yml`) pin `actions/setup-java` v6.3.0. Run `/stack-java-spring:setup --refresh` to update the block in your `ci.yml`.
## 1.0.1

- Needs Claude Code 2.1.323 or newer (`engines` in `plugin.json`). Older versions ignore the field and still load the plugin.
- Depends on `core` (`dependencies`): installing this plugin also installs core, and Claude Code refuses to disable core while this plugin is enabled ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)). No behavior change.

## 1.0.0

- İlk sürüm (Faz 5). Stack sözleşmesi v2'ye JVM manifestleri eklendi: `pom.xml`, `build.gradle(.kts)` ve `gradle/libs.versions.toml`. Bağımlılıklar `groupId:artifactId` olarak okunuyor ve yeni `dependencyPrefixes` koşuluyla algılanıyor.
- Kurallar: `java.md`, `spring-boot.md`, `modulith.md`, `testing.md`.
- `setup`: wrapper'la verify adımları (platforma göre `posix`/`win32`), Spotless varsa format kontrolü, `ci.yml`'e build'in Java sürümüyle `setup-java` adımı, `maven` ya da `gradle` Dependabot girdisi, `jdtls` kontrolü.
- Skill'ler: `scaffold`, `test`, `new-module`, `upgrade-deps` (Maven Central'a karşı 14 günlük cooldown).
- README: Spring Boot projelerinde lisans kapısında duran Logback ve Jakarta Annotations için proje başına istisna örneği.
- Kanıt: `fixtures/spring-postgres` (Spring Boot 4.1, Spring Modulith 2.1, Flyway, Testcontainers PostgreSQL). Gradle deneysel.

## 0.0.1

- İskelet oluşturuldu (Faz 0).
