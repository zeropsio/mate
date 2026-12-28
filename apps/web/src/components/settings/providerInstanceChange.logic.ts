import type {
  ProviderInstanceChange,
  ProviderInstanceEnvironmentVariable,
} from "@t3tools/contracts";
import { type CustomModelDefinition, toCustomModelSetting } from "@t3tools/shared/model";
import * as Equal from "effect/Equal";

/** One coding agent's edit: only what the person changed on it. */
export type AgentChange = ProviderInstanceChange;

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

/**
 * What the editor's variables change on the stored ones it was given. `sent` are those of an
 * earlier edit the settings do not show yet. A secret still hidden is said as kept, by its name.
 * `null` where nothing changed.
 */
export function environmentChange(
  published: ReadonlyArray<ProviderInstanceEnvironmentVariable>,
  stored: ReadonlyArray<ProviderInstanceEnvironmentVariable>,
  sent: ReadonlyArray<ProviderInstanceEnvironmentVariable> = [],
): Pick<AgentChange, "environment" | "environmentKept"> | null {
  const names = new Set(published.map((variable) => variable.name));
  const removed = new Set(
    [...stored, ...sent].map((variable) => variable.name).filter((name) => !names.has(name)),
  );
  const storedNames = stored.map((variable) => variable.name);
  const sharedNames = new Set(
    storedNames.filter((name, index) => storedNames.indexOf(name) !== index),
  );
  // Secrets the person had before them: an edit of one of these names is meant for the secret.
  const secrets = new Set(
    [...stored, ...sent]
      .filter(
        (variable) =>
          variable.sensitive && (variable.valueRedacted === true || variable.value !== ""),
      )
      .map((variable) => variable.name),
  );
  const replacing = (name: string) => (secrets.has(name) ? { replaces: true as const } : {});
  const unchanged = ({ name, value, sensitive }: ProviderInstanceEnvironmentVariable) => {
    const same = (known: ProviderInstanceEnvironmentVariable) =>
      known.valueRedacted !== true && known.value === value && known.sensitive === sensitive;
    return (
      !sharedNames.has(name) &&
      stored.some((known) => known.name === name && same(known)) &&
      sent.every((known) => known.name !== name || same(known))
    );
  };
  const environment = [
    ...[...removed].map((name) => ({ name, remove: true as const, ...replacing(name) })),
    ...published
      .filter((variable) => variable.valueRedacted !== true && !unchanged(variable))
      .map(({ name, value, sensitive }) => ({
        name,
        value,
        sensitive,
        ...replacing(name),
      })),
  ];
  const kept = published.flatMap(({ name, valueRedacted }) =>
    valueRedacted === true ? [name] : [],
  );
  if (environment.length === 0 && !kept.some((name) => sharedNames.has(name))) return null;
  return { environment, environmentKept: kept };
}
