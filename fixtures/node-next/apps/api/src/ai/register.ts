import { readFileSync } from "node:fs";

export interface ToolRule { effect: "read" | "write"; approval?: "user" | "none" }
export interface Feature {
  name: string;
  model: { provider: string; id: string; usdPerMillionInput: number; usdPerMillionOutput: number };
  maxInputBytes: number;
  maxOutputTokens: number;
  timeoutMs: number;
  maxCalls: number;
  dailyUsd: number;
  dailyUsdPerUser: number;
  tools: Record<string, ToolRule>;
}

const LIMITS = ["maxInputBytes", "maxOutputTokens", "timeoutMs", "maxCalls", "dailyUsd", "dailyUsdPerUser"] as const;

/** Reads one feature of ai-features.json when the service starts. A missing limit stops the start: it would be no limit at all. */
export function readFeature(file: string | URL, name: string): Feature {
  const register = JSON.parse(readFileSync(file, "utf8")) as { models: Record<string, Feature["model"]>; features: Record<string, Omit<Feature, "model"> & { model: string }> };
  const entry = register.features[name];
  const model = register.models[entry?.model ?? ""];
  if (!entry || !model) throw new Error(`ai-features.json has no feature "${name}" with a model`);
  for (const key of LIMITS) if (!(Number.isFinite(entry[key]) && entry[key] > 0)) throw new Error(`ai-features.json: ${name}.${key} is not set`);
  for (const key of ["usdPerMillionInput", "usdPerMillionOutput"] as const) if (!(Number.isFinite(model[key]) && model[key] >= 0)) throw new Error(`ai-features.json: ${entry.model}.${key} is not set`);
  return { ...entry, name, model, tools: entry.tools ?? {} };
}

/** Millionths of a dollar, rounded up: whole numbers add up exactly. */
export const microUsd = (model: Feature["model"], inputTokens: number, outputTokens: number) =>
  Math.ceil(inputTokens * model.usdPerMillionInput + outputTokens * model.usdPerMillionOutput);
