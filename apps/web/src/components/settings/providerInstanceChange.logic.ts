import type {
  ProviderInstanceChange,
  ProviderInstanceEnvironmentVariable,
} from "@t3tools/contracts";
import { type CustomModelDefinition, toCustomModelSetting } from "@t3tools/shared/model";
import { isStoredSecret } from "@t3tools/shared/serverSettingsEdits";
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

type Variable = ProviderInstanceEnvironmentVariable;
type EnvironmentChange = Required<Pick<AgentChange, "environment" | "environmentKept">>;

const secretNames = (stored: ReadonlyArray<Variable>) =>
  stored.filter(isStoredSecret).map(({ name }) => name);

/**
 * What the plain variables and new names change on the stored ones. Every stored secret is said as
 * kept, by its name. `null` where nothing changed.
 */
export function environmentChange(
  published: ReadonlyArray<Variable>,
  stored: ReadonlyArray<Variable>,
): EnvironmentChange | null {
  const kept = secretNames(stored);
  const plain = stored.filter((variable) => !isStoredSecret(variable));
  const names = new Set(published.map(({ name }) => name));
  const removed = [...new Set(plain.map(({ name }) => name))].filter((name) => !names.has(name));
  const unchanged = ({ name, value, sensitive }: Variable) => {
    const known = plain.filter((variable) => variable.name === name);
    return known.length === 1 && known[0]!.value === value && known[0]!.sensitive === sensitive;
  };
  const environment = [
    ...removed
      .filter((name) => !kept.includes(name))
      .map((name) => ({ name, remove: true as const })),
    ...published.filter((variable) => !unchanged(variable)),
  ];
  // Keeping a secret removes a plain variable of its name.
  if (environment.length === 0 && !removed.some((name) => kept.includes(name))) return null;
  return { environment, environmentKept: kept };
}

/** What a person's press on the row of a stored `secret` does to it: `typed` over it, or removed. */
export function secretChange(
  secret: string,
  typed: Variable | null,
  stored: ReadonlyArray<Variable>,
): EnvironmentChange {
  const twin = stored.find((variable) => variable.name === secret && !isStoredSecret(variable));
  const plain = new Set(stored.filter((one) => !isStoredSecret(one)).map(({ name }) => name));
  const replaces = true as const;
  const gone =
    twin === undefined
      ? { name: secret, remove: true as const, replaces }
      : { name: secret, value: twin.value, sensitive: twin.sensitive, replaces };
  const value = typed && {
    name: typed.name.trim(),
    value: typed.value,
    sensitive: typed.sensitive,
  };
  return {
    environment:
      value === null ? [gone] : value.name === secret ? [{ ...value, replaces }] : [gone, value],
    // Keeping a secret removes a plain variable of its name, which this press does not ask.
    environmentKept: secretNames(stored).filter((name) => name !== secret && !plain.has(name)),
  };
}
