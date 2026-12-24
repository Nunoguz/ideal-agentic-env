import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { componentsOf, inventory, jobOf, merge, missingIn, run } from "./inventory.mjs";

function project(files) {
  const root = mkdtempSync(join(tmpdir(), "iae-inventory-"));
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  return root;
}
const one = (file, source) => componentsOf(file, source)[0];

test("React: functions, arrows, memo, forwardRef and classes, with props and variants", () => {
  const source = `
import { memo, forwardRef } from "react";
export interface ButtonProps { kind?: "primary" | "ghost" | 'danger'; size: "s" | "m"; onClick(): void }
export function Button({ kind = "primary", size, children, ...rest }: ButtonProps) {
  return <button className="btn">{children}</button>;
}
export const Card = memo(({ title }: { title: string }) => <section><h2>{title}</h2></section>);
const Field = forwardRef<HTMLInputElement, { label: string }>(function Field({ label }, ref) { return <label>{label}<input ref={ref} /></label>; });
export class Boundary extends Component<Props> { render() { return <div />; } }
export { Field };
// export function Old() { return <p />; }
export const Colors = ["red"];
export const LIMIT = 5;
export function useThing() { return 1; }
export const Schema = z.object({ a: z.string() });
export function Total(a: number, b: number) { return a + b; }
`;
  const found = componentsOf("src/ui.tsx", source);
  assert.deepEqual(found.map((c) => [c.name, c.exported]), [["Button", true], ["Card", true], ["Field", true], ["Boundary", true]]);
  assert.deepEqual(found[0].props, ["kind", "size", "children", "onClick"]);
  assert.deepEqual(found[0].variants, { kind: ["primary", "ghost", "danger"], size: ["s", "m"] });
  assert.deepEqual(found[1].props, ["title"]);
});

test("a component without destructured props, and a default export by name", () => {
  const [c] = componentsOf("a.tsx", "function Page(props: Props) {\n  return <List items={[{ a: 1 }]} />;\n}\nexport default Page;\n");
  assert.deepEqual([c.name, c.exported, c.props], ["Page", true, []]);
});

test("Vue and Svelte: the file is the component", () => {
  assert.deepEqual(one("src/components/base-button.vue", `<script setup lang="ts">\ndefineProps<{ kind: "a" | "b"; busy?: boolean }>()\n</script>\n<template><button /></template>`), { name: "BaseButton", exported: true, props: ["kind", "busy"], variants: { kind: ["a", "b"] }, body: "\n<template><button /></template>" });
  assert.deepEqual(one("src/Tag/index.vue", `<script setup>const p = defineProps({ text: String, tone: { type: String, default: "x" } })</script><template><i/></template>`).props, ["text", "tone"]);
  assert.deepEqual(one("Chip.vue", `<script setup>defineProps(["a", "b"])</script>`).props, ["a", "b"]);
  assert.deepEqual(one("Row.svelte", `<script>\n  export let id;\n</script><li/>`).props, ["id"]);
  assert.deepEqual(one("Row.svelte", `<script>\n  let { id, open = false, ...rest } = $props();\n</script><li/>`).props, ["id", "open"]);
});

test("a name tells the job; words that only contain one do not", () => {
  assert.deepEqual(["PrimaryBtn", "CardButton", "ConfirmModal", "TextField", "StatusPill", "Tabs", "Order", "Tablet", "Discard"].map(jobOf), ["button", "button", "dialog", "input", "badge", "tabs", null, null, null]);
});

const BUTTON = `export function Button({ kind }: { kind: "a" | "b" }) { return <button className="x" />; }`;
test("uses, sharing, duplicates, native elements, class lists and unused components", () => {
  const long = 'className="flex items-center gap-2 rounded border p-4"';
  const card = (name, extra = "") => `export const ${name} = () => (<article className="card shadow"><header><h3 /></header><p /><footer ${extra}/></article>);`;
  const files = [
    { file: "src/ui/Button.tsx", source: BUTTON },
    { file: "src/legacy/PrimaryButton.tsx", source: `export const PrimaryButton = () => <button className="y" />;` },
    { file: "src/a.tsx", source: `export const A = () => <div ${long}><Button kind="a" /><Button kind="b"/><Buttons /></div>;` },
    { file: "src/b.tsx", source: `export const B = () => <div ${long}><Button kind="a" /><button>raw</button></div>;` },
    { file: "src/c.tsx", source: `export const C = () => <><div ${long} /><A /><B /><UserCard /><ItemCard /></>;` },
    { file: "src/UserCard.tsx", source: card("UserCard") },
    { file: "src/ItemCard.tsx", source: card("ItemCard", 'className="muted"') },
    { file: "src/app/page.tsx", source: "export default function Page() { return <C />; }" },
  ];
  const r = inventory(files);
  const button = r.shared.find((c) => c.name === "Button");
  assert.deepEqual([button.total, button.uses.length], [3, 2], "<Buttons /> is another component");
  assert.ok(r.twice.some((t) => /"button"/.test(t.why) && t.components.length === 2));
  assert.ok(r.twice.some((t) => /% the same/.test(t.why) && t.components.map((c) => c.name).sort().join() === "ItemCard,UserCard"));
  assert.deepEqual(r.native, [{ tag: "button", components: ["Button", "PrimaryButton"], places: [{ file: "src/b.tsx", n: 1 }] }]);
  assert.deepEqual([r.repeated.length, r.repeated[0].n], [1, 3]);
  assert.deepEqual(r.unused.map((c) => c.name), ["PrimaryButton"], "a page is not unused");
});

test("Vue templates may write the name with dashes", () => {
  const r = inventory([{ file: "components/BaseCard.vue", source: "<template><div/></template>" }, { file: "pages/a.vue", source: "<template><base-card/><BaseCard/></template>" }]);
  assert.equal(r.shared[0].total, 2);
});

test("the document is written again between its markers only, and tests and stories are not read", () => {
  const root = project({ "src/ui/Button.tsx": BUTTON, "src/ui/Button.test.tsx": "export const Fake = () => <i />;", "src/ui/Button.stories.tsx": "export const Story = () => <i />;" });
  assert.equal(run([root]).code, 0);
  const file = join(root, "docs/design/components.md");
  const first = readFileSync(file, "utf8");
  assert.match(first, /`Button` \| src\/ui\/Button\.tsx \| kind \| kind: a \/ b/);
  assert.doesNotMatch(first, /Fake|Story/);
  writeFileSync(file, first.replace("| --- | --- | --- | --- |\n\n## Inv", "| --- | --- | --- | --- |\n| save | Button | - | 2026-12-24 |\n\n## Inv") + "\nMy note\n");
  run([root]);
  run([root]);
  const second = readFileSync(file, "utf8");
  assert.match(second, /\| save \| Button/);
  assert.match(second, /My note/);
  assert.equal(second.split("inventory:start").length, 2);
  assert.match(merge("# Old notes", "X"), /^# Old notes\n\nX\n$/);
});

test("--gallery fails while a shared component is missing on the page", () => {
  const root = project({ "src/ui/Button.tsx": BUTTON, "src/ui/Card.tsx": "export const Card = () => <article />;", "src/ui/Portal.tsx": "export const Portal = () => <div />;", "src/gallery.tsx": "// <Card />\n// gallery: skip Portal needs a host element\nconst G = () => <Button kind='a' />;" });
  const missing = run([root, "--gallery", "src/gallery.tsx"]);
  assert.equal(missing.code, 1);
  assert.match(missing.lines.join("\n"), /1 of 3[\s\S]*Card \(src\/ui\/Card\.tsx\)/);
  writeFileSync(join(root, "src/gallery.tsx"), "const G = () => <><Button /><Card /><Portal /></>;");
  assert.equal(run([root, "--gallery", "src/gallery.tsx"]).code, 0);
  assert.equal(missingIn("<base-card/>", { shared: [{ name: "BaseCard" }] }).length, 0);
});

test("Expo Router screens are pages; wrong use exits 2", () => {
  const root = project({ "package.json": '{"dependencies":{"expo-router":"7"}}', "src/app/settings.tsx": "export default function Settings() { return <View />; }", "src/ui/Row.tsx": "export const Row = () => <View />;" });
  const r = JSON.parse(run([root, "--json"]).lines[0]);
  assert.deepEqual(r.unused.map((c) => c.name), ["Row"]);
  assert.equal(run([project({ "a.txt": "" })]).code, 2);
  assert.equal(run(["nowhere"]).code, 2);
  assert.equal(run(["--gallery", "none.tsx", root]).code, 2);
  assert.equal(run(["--what"]).code, 2);
});
