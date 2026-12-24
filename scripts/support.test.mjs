// shared/support.mjs: what a project declares, and the notes setup prints about ended support.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { contextFor, notes } from "../shared/stack-lib.mjs";
import { CHECKED, PRODUCTS, supportNotes } from "../shared/support.mjs";

function ctx(files) {
  const root = mkdtempSync(join(tmpdir(), "iae-support-"));
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  return contextFor(root);
}
const DAY = "2026-12-22";
const tfm = (v) => `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup>${v}</PropertyGroup></Project>`;
const pom = (version, extra = "") => `<project><parent><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-parent</artifactId><version>${version}</version></parent>${extra}</project>`;

test(".NET: an ended target is named with its files; the newest target of a library counts", () => {
  const c = ctx({
    "src/Api/Api.csproj": tfm("<TargetFramework>net8.0</TargetFramework>"),
    "src/Job/Job.csproj": tfm("<TargetFramework>net8.0-windows</TargetFramework>"),
    "src/Lib/Lib.csproj": tfm("<TargetFrameworks>netstandard2.0;net8.0;net10.0</TargetFrameworks>"),
    "src/Old/Old.csproj": tfm("<!-- <TargetFramework>net6.0</TargetFramework> --><TargetFramework>net10.0</TargetFramework>"),
  });
  const out = supportNotes(c, ["dotnet"], DAY);
  assert.equal(out.length, 1);
  assert.match(out[0], /^\.NET 8 \(src\/Api\/Api\.csproj, src\/Job\/Job\.csproj\) has had no free security fixes since 2026-11-10; plan the move to \.NET 10 or newer/);
});

test("Spring Boot: parent, property, BOM, Gradle plugin and version catalog; a line that ends soon is announced", () => {
  const first = (files, day = DAY) => supportNotes(ctx(files), ["spring-boot"], day)[0] ?? null;
  assert.match(first({ "pom.xml": pom("4.0.11") }), /^Spring Boot 4\.0 \(pom\.xml\) stops getting free security fixes on 2026-12-31/);
  assert.match(first({ "pom.xml": pom("4.0.11") }, "2027-01-01"), /has had no free security fixes since 2026-12-31/);
  assert.equal(first({ "pom.xml": pom("4.0.11") }, "2026-09-01"), null, "more than 90 days away");
  assert.equal(first({ "pom.xml": pom("4.1.4") }), null);
  const bom = "<project><properties><boot.version>3.5.9</boot.version></properties><dependencyManagement><dependencies><dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-dependencies</artifactId><version>${boot.version}</version></dependency></dependencies></dependencyManagement></project>";
  assert.match(first({ "pom.xml": bom }), /^Spring Boot 3\.5 /);
  assert.match(first({ "build.gradle.kts": 'plugins { id("org.springframework.boot") version "3.4.1" }' }), /^Spring Boot 3\.4 /);
  assert.match(first({ "build.gradle": "plugins { id 'org.springframework.boot' version '3.3.0' }" }), /^Spring Boot 3\.3 /);
  assert.match(first({ "gradle/libs.versions.toml": '[versions]\nspring-boot = "3.2.0"\n' }), /^Spring Boot 3\.2 /);
  assert.equal(first({ "pom.xml": "<project/>" }), null);
});

test("Node: version files and Dockerfile bases; lts names and other images say nothing", () => {
  const all = (files) => supportNotes(ctx(files), ["node"], DAY);
  assert.match(all({ ".nvmrc": "v20.11.0\n", Dockerfile: "FROM node:20-alpine AS build\nFROM nginx:1\n" })[0], /^Node\.js 20 \(.*\) has had no free security fixes since 2026-04-30/);
  assert.match(all({ "api/Dockerfile": "FROM --platform=linux/amd64 node:18.20\nFROM node:24\n" })[0], /^Node\.js 18 \(api\/Dockerfile\)/);
  assert.deepEqual(all({ ".nvmrc": "lts/*\n", ".node-version": "24\n", Dockerfile: "FROM node:lts\nFROM mynode:18\n" }), []);
});

test("setup's notes carry them only for the products a contract lists, and every target is supported", () => {
  const c = ctx({ ".nvmrc": "18\n" });
  assert.match(notes({ support: ["node"] }, [], c, { format: [] })[0], /^Node\.js 18 /);
  assert.deepEqual(notes({}, [], c, { format: [] }), []);
  for (const p of Object.values(PRODUCTS)) assert.ok(p.ends[p.target] > CHECKED, `${p.label} ${p.target}`);
});
