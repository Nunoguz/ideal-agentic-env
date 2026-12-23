export type Messages = Record<string, string>;

interface Argument { type: string; branches: string[] }

/** The arguments of an ICU message: `{name}`, and `{n, plural, one {…} other {…}}` with its branches. */
export function argumentsOf(message: string): Map<string, Argument> {
  const found = new Map<string, Argument>();
  const read = (from: number): number => {
    let i = from;
    while (i < message.length && message[i] !== "}") {
      if (message[i] === "'" && /['{}#]/.test(message[i + 1] ?? "")) {
        const end = message[i + 1] === "'" ? i + 1 : message.indexOf("'", i + 2);
        if (end < 0) return message.length; // an open quote runs to the end
        i = end + 1;
      } else if (message[i] === "{") i = argument(i + 1);
      else i++;
    }
    return i;
  };
  const argument = (from: number): number => {
    const [head, name = "", type = ""] = /^\s*([\w.]+)\s*(?:,\s*(\w+)\s*,?)?/.exec(message.slice(from)) ?? [""];
    if (!name) throw new Error(`argument without a name in "${message}"`);
    let i = from + head.length;
    const branches: string[] = [];
    while (i < message.length && message[i] !== "}") {
      if (message[i] === "{") {
        branches.push(/(=?[\w-]+)\s*$/.exec(message.slice(from, i))?.[1] ?? "");
        i = read(i + 1) + 1;
      } else i++;
    }
    if (i >= message.length) throw new Error(`a bracket is not closed in "${message}"`);
    if (branches.length || !found.has(name)) found.set(name, { type, branches });
    return i + 1;
  };
  if (read(0) < message.length) throw new Error(`a bracket too many in "${message}"`);
  return found;
}

/** What is wrong in a translation, compared with the source language. A test expects an empty list for every locale. */
export function checkMessages(source: Messages, translation: Messages, locale: string): string[] {
  const problems: string[] = [];
  const needed = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
  for (const [key, text] of Object.entries(source)) {
    const translated = translation[key];
    if (!translated?.trim()) problems.push(`${key}: missing`);
    else {
      try {
        const [expected, actual] = [argumentsOf(text), argumentsOf(translated)];
        for (const name of expected.keys()) if (!actual.has(name)) problems.push(`${key}: {${name}} is missing`);
        for (const [name, { type, branches }] of actual) {
          if (!expected.has(name)) problems.push(`${key}: {${name}} is unknown`);
          const wanted = type === "plural" ? needed : branches.length ? ["other"] : [];
          for (const branch of wanted) if (!branches.includes(branch)) problems.push(`${key}: {${name}} has no "${branch}"`);
        }
      } catch (error) {
        problems.push(`${key}: ${(error as Error).message}`);
      }
    }
  }
  for (const key of Object.keys(translation)) if (!(key in source)) problems.push(`${key}: not used any more`);
  return problems;
}
