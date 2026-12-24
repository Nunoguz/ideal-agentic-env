# Reports for the quality check

Tried on 2026-12-24 with the fixtures of the marketplace, where not marked otherwise.

## Coverage

| Stack | Test command | `quality.coverage.reports` |
| --- | --- | --- |
| Node, `node --test` on TypeScript that Node runs itself | `node --test --experimental-test-coverage --test-reporter=spec --test-reporter-destination=stdout --test-reporter=lcov --test-reporter-destination=coverage/lcov.info` | `coverage/lcov.info` |
| Node, `node --test` on compiled TypeScript | the same with `--enable-source-maps`, and `"sourceMap": true` in `tsconfig.json`. Without the maps the report names `dist/` and the check says that it knows no file | `coverage/lcov.info` |
| Vitest (documentation) | `vitest run --coverage --coverage.reporter=lcov`, with `@vitest/coverage-v8` | `coverage/lcov.info` |
| Jest (documentation) | `jest --coverage --coverageReporters=lcov` | `coverage/lcov.info` |
| .NET | `dotnet test --collect "Code Coverage;Format=cobertura" --results-directory TestResults`. `Microsoft.NET.Test.Sdk` brings the collector, no further package | `TestResults/**/*.cobertura.xml` |
| Spring with Maven | `jacoco-maven-plugin` with the goals `prepare-agent` and `report` | `target/site/jacoco/jacoco.xml` |

Node's lcov reporter does not create its folder: `mkdir -p coverage` first, or write to a folder that exists.
In a monorepo name the report of each package. Paths inside a report may be absolute or relative to its package.

## Complexity

| Tool | How | `rules` |
| --- | --- | --- |
| ESLint | rule `complexity: ["warn", 15]`, then `eslint . --format json --output-file reports/eslint.json`. As a warning, old code does not fail the lint step | `["complexity"]` |
| .NET (documentation) | analyzer `CA1502` as a suggestion or warning, `<ErrorLog>reports/build.sarif,version=2.1</ErrorLog>` | `["CA1502"]` |
| PMD (documentation) | `category/java/design.xml/CyclomaticComplexity`, format `sarif` | `["CyclomaticComplexity"]` |

A finding counts only when the change adds a branch inside that function. A one-line fix in an old, complex function passes.
