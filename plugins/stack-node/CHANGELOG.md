# Changelog — stack-node

## 1.3.1

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).

## 1.3.0

- New rule `api-contract.md` for Node server packages ([ADR-0019](../../docs/adr/0019-read-only-database-access-and-confirmation.md)): the OpenAPI document is generated from the route schemas (or written first), committed, and checked; clients are generated from it, never hand-written; breaking changes are versioned; one error shape. Run `/stack-node:setup --refresh` to install it.
- Verify step `contract` in `verify.full` when the root `package.json` has a `contract:check` script (regenerate the document, fail on drift, compare with the base branch, for example with `oasdiff breaking`).

## 1.2.0

- New rule `billing.md` in a new profile `billing` ([ADR-0022](../../docs/adr/0022-growth-plugin.md)): one entitlement state per user as the single source of truth, webhook signatures verified on the raw body, events processed idempotently and never ordered by arrival (the current state is fetched from the provider), a queue with retries and a dead-letter path, server-side validation of receipts and purchase tokens, prices from configuration, an audit log without card data, refunds that move the entitlement, replay tests. Detected in a package that uses `stripe`, `@paddle/paddle-node-sdk` or `@lemonsqueezy/lemonsqueezy.js` (not in React Native or Expo apps); a RevenueCat backend opts in with `/stack-node:setup --profiles billing`.

## 1.1.0

- New rule `game-server.md` in a new profile `game-server` ([ADR-0018](../../docs/adr/0018-turn-based-games.md)): the server validates every move with the engine package the client uses, sends each player only their filtered view, takes the player id from the authenticated connection, ignores duplicate sequence numbers and rejects out-of-order ones, runs turn timers and reconnects on the server, rate-limits moves and chat, and keeps an audit log when results are worth something. It is detected in a package that uses `ws`, `socket.io`, `@fastify/websocket` or `@nestjs/websockets` in a repository with a shared game engine; opt in by hand with `/stack-node:setup --profiles game-server`.
- README translated to English.

Re-run `/stack-node:setup` in a game project to add the rule. Nothing changes for other projects.

## 1.0.1

- Needs Claude Code 2.1.323 or newer (`engines` in `plugin.json`). Older versions ignore the field and still load the plugin.
- Depends on `core` (`dependencies`): installing this plugin also installs core, and Claude Code refuses to disable core while this plugin is enabled ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)). No behavior change.

## 1.0.0

- Stabil: 1.x içinde kırıcı değişiklik yok; kırıcı her değişiklik major sürüm ve göç notuyla gelir ([ADR-0012](../../docs/adr/0012-v1-surum-sozu.md)). 0.1.2'ın üzerine yalnız bu bölümdeki maddeleri getirir.
- Ortak setup kütüphanesi (`stack-lib.mjs`) güncellendi: Maven/Gradle manifestleri, `dependencyPrefixes` koşulu, platforma göre verify komutu, koşullu Dependabot girdisi. LSP kontrolü binary'yi artık çalıştırmıyor, PATH'te arıyor. Bu plugin'in davranışı değişmedi.

## 0.1.2

- `npm-dependencies.md`: kırmızı bir bulguyu düzelten aynı hat güvenlik yaması cooldown beklemez (ADR-0009 eki).
- `npm-dependencies.md`: TypeScript 6 `@types/*` paketlerini artık kendiliğinden yüklemiyor; `compilerOptions.types` gerekiyor (örnek repoda bulundu).
- Yeni `npm-dependencies.md` kuralı (`shared/rules/`): `package.json` ya da `.npmrc` düzenlenince yüklenir. 14 günlük cooldown'u, lockfile'ı ve npm 11'in `allowScripts` davranışını anlatır. npm 11.17'de bu alan yalnız uyarı veriyor; incelenmemiş install script'leri yine çalışıyor. Paket `npm approve-scripts`/`deny-scripts` ile incelenir. Aynı kural başka bir npm plugin'i tarafından kurulmuşsa ikinci kez kurulmaz.
- `setup`: Kurduğu CI script'leri artık yönetilen dosya ([ADR-0008](../../docs/adr/0008-yonetilen-dosyalar-ve-refresh.md)). `--refresh` onları elle değiştirilmemişlerse günceller; `--print <yol>` yazılacak içeriği gösterir; `--adopt <yol>` işaretsiz ya da elle değiştirilmiş bir kopyayı kullanıcı onayıyla değiştirir.
- `setup`: Kural dosyasında yalnız işaretteki sürüm değiştiyse dosya "outdated" sayılmıyor; `--refresh` gereksiz bir değişiklik üretmiyor.
- Ortak setup kodu stack sözleşmesi v2'ye geçti ([ADR-0010](../../docs/adr/0010-stack-sozlesmesi-v2.md)): `.csproj` manifestleri, `sdk`/`fileContains` koşulları, `{solution}` yer tutucusu ve `ci.yml` blokları.

## 0.1.1

- Setup, aynı formatter'ı başka bir plugin'in zaten çalıştırdığı dosyalar için tekrar eklemiyor; yalnız kapsanmayan uzantıları ekliyor. Önceden stack-node ve stack-web birlikte kurulunca prettier `.ts` dosyalarında iki kez çalışıyordu (ortak `stack-lib.mjs`).

## 0.1.0

- Stack sözleşmesinin ([ADR-0006](../../docs/adr/0006-stack-sozlesmesi.md)) ilk uygulaması.
- `stack.json`: `node`, `fastify` ve `nest` profilleri paket başına algılanır. Kurallar yalnız backend paketlerinin yollarına yüklenir; frontend paketleri ve workspace kökü hariç tutulur.
- Kurallar: `node.md`, `fastify.md`, `nest.md`.
- Formatter kaydı (prettier ya da biome), verify adımları (`typecheck`, `lint`, `test:unit`, `test`, `build`), 14 gün cooldown'lu `npm` Dependabot girdisi, `typescript-language-server` LSP'si.
- Skill'ler: `setup`, `scaffold` (Fastify referans servisiyle), `upgrade-deps` (`npm-cooldown.mjs` ile), `test`, `api-endpoint`.

## 0.0.1

- İskelet oluşturuldu (Faz 0).
