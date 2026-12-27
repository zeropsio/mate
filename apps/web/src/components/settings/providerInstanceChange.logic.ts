import type { ProviderInstanceChange } from "@t3tools/contracts";
import { type CustomModelDefinition, toCustomModelSetting } from "@t3tools/shared/model";
import * as Equal from "effect/Equal";

const fieldsOf = (config: unknown): Readonly<Record<string, unknown>> =>
  typeof config === "object" && config !== null ? { ...config } : {};

/** The driver settings a form changed, against the ones it was given. Custom models go apart. */
export function configChange(
  shown: unknown,
  next: Readonly<Record<string, unknown>> | undefined,
): NonNullable<ProviderInstanceChange["config"]> {
  const before = fieldsOf(shown);
  const after = next ?? {};
  return Object.fromEntries(
    [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((key) => key !== "customModels" && !Equal.equals(before[key], after[key]))
      .map((key) => [key, after[key] ?? null]),
  );
}

/** The models added, edited or removed, against the list the editor was given. */
export function customModelsChange(
  shown: ReadonlyArray<CustomModelDefinition>,
  next: ReadonlyArray<CustomModelDefinition>,
): NonNullable<ProviderInstanceChange["customModels"]> {
  const before = new Map(shown.map((model) => [model.slug, toCustomModelSetting(model)]));
  const kept = new Set(next.map((model) => model.slug));
  return [
    ...shown.flatMap(({ slug }) => (kept.has(slug) ? [] : [{ slug, model: null }])),
    ...next.flatMap((entry) => {
      const model = toCustomModelSetting(entry);
      return Equal.equals(before.get(entry.slug), model) ? [] : [{ slug: entry.slug, model }];
    }),
  ];
}
