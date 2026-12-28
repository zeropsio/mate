import {
  defaultProviderInstanceConfig,
  type ProjectScript,
  type ProjectScriptEdit,
  providerDriverSettingsSchema,
  type ProviderInstanceChange,
  type ProviderInstanceConfig,
  type ProviderInstanceEdit,
  type ServerSettings,
  ServerSettingsEditRefused,
  type ServerSettingsWrite,
} from "@t3tools/contracts";
import * as Result from "effect/Result";

import { readCustomModelEntries, toCustomModelSetting } from "./model.ts";
import { resolveProjectScripts } from "./projectScripts.ts";
import { applyServerSettingsPatch } from "./serverSettings.ts";

type Edited<Value> = Result.Result<Value, ServerSettingsEditRefused>;

const refused = (detail: string) => Result.fail(new ServerSettingsEditRefused({ detail }));

/** Whether the ID is the default one of a built-in driver other than `driver`. */
export const isOtherDriversDefaultId = (instanceId: string, driver: string): boolean =>
  instanceId !== driver && providerDriverSettingsSchema(instanceId) !== undefined;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

type EnvironmentChange = NonNullable<ProviderInstanceChange["environment"]>;
type Environment = NonNullable<ProviderInstanceConfig["environment"]>;

/** A variable whose value is a secret, also where the settings hide it. */
export const isStoredSecret = (variable: Environment[number]) =>
  variable.sensitive && (variable.valueRedacted === true || variable.value !== "");

const variableOf = ({
  replaces: _replaces,
  ...variable
}: Environment[number] & { readonly replaces?: true }): Environment[number] => variable;

/**
 * A variable added in the same change as one removed takes its place, so a renamed one stays put.
 * A name changed or `kept` ends with one variable, for a `kept` one its stored secret.
 */
export function changedEnvironment(
  current: Environment,
  changes: EnvironmentChange,
  kept: ReadonlySet<string>,
): Environment {
  const byName = new Map(changes.map((change) => [change.name, change] as const));
  const known = new Set(current.map((variable) => variable.name));
  const added = [...byName.values()].flatMap((change) =>
    "remove" in change || known.has(change.name) ? [] : [variableOf(change)],
  );
  const secrets = new Map(
    current.flatMap((variable) =>
      kept.has(variable.name) && isStoredSecret(variable) ? [[variable.name, variable]] : [],
    ),
  );
  const placed = new Set<string>();
  const standing = current.flatMap((variable) => {
    const change = byName.get(variable.name) ?? secrets.get(variable.name);
    if (change === undefined) return [variable];
    if (placed.has(variable.name)) return [];
    placed.add(variable.name);
    if ("remove" in change) return added.splice(0, 1);
    return [variableOf(change)];
  });
  return [...standing, ...added];
}

function changedConfig(current: unknown, change: ProviderInstanceChange): Record<string, unknown> {
  const config = new Map(Object.entries(isRecord(current) ? current : {}));
  for (const [key, value] of Object.entries(change.config ?? {})) {
    if (value === null) config.delete(key);
    else config.set(key, value);
  }
  if (change.customModels !== undefined) {
    const models = new Map(
      readCustomModelEntries(config.get("customModels")).map((entry) => [
        entry.slug,
        toCustomModelSetting(entry),
      ]),
    );
    for (const { slug, model } of change.customModels) {
      if (model === null) models.delete(slug);
      else models.set(slug, model);
    }
    config.set("customModels", [...models.values()]);
  }
  return Object.fromEntries(config);
}

/**
 * The change without what would take a stored secret its person did not see: refused, or left out
 * where the editor cannot say what it saw and sends no value, as one does for a new name.
 */
function withoutUnseenSecrets(
  current: Environment,
  change: ProviderInstanceChange,
): Edited<ProviderInstanceChange> {
  const { environment, environmentKept } = change;
  if (environment === undefined) return Result.succeed(change);
  const kept = new Set(environmentKept);
  const secrets = new Set(current.filter(isStoredSecret).map((variable) => variable.name));
  const unseen = (entry: EnvironmentChange[number]) =>
    entry.replaces !== true && secrets.has(entry.name);
  if (environmentKept === undefined) {
    return Result.succeed({
      ...change,
      environment: environment.filter(
        (entry) => "remove" in entry || !entry.sensitive || entry.value !== "" || !unseen(entry),
      ),
    });
  }
  const taken = environment.find((entry) => kept.has(entry.name) || unseen(entry));
  if (taken === undefined) return Result.succeed(change);
  return "remove" in taken && !kept.has(taken.name)
    ? refused(`${taken.name} was stored as a secret meanwhile, so it was not removed.`)
    : refused(`${taken.name} is already stored as a secret. Use another name.`);
}

function changedInstance(
  current: ProviderInstanceConfig,
  change: ProviderInstanceChange,
): ProviderInstanceConfig {
  const { displayName, accentColor, environment, config, ...rest } = current;
  const nextName = change.displayName === undefined ? displayName : change.displayName;
  const nextColor = change.accentColor === undefined ? accentColor : change.accentColor;
  const nextEnvironment =
    change.environment === undefined && change.environmentKept === undefined
      ? environment
      : changedEnvironment(
          environment ?? [],
          change.environment ?? [],
          new Set(change.environmentKept),
        );
  const nextConfig =
    change.config === undefined && change.customModels === undefined
      ? config
      : changedConfig(config, change);
  return {
    ...rest,
    ...(change.enabled === undefined ? {} : { enabled: change.enabled }),
    ...(nextName == null ? {} : { displayName: nextName }),
    ...(nextColor == null ? {} : { accentColor: nextColor }),
    ...(nextEnvironment === undefined || nextEnvironment.length === 0
      ? {}
      : { environment: nextEnvironment }),
    ...(nextConfig === undefined || (isRecord(nextConfig) && Object.keys(nextConfig).length === 0)
      ? {}
      : { config: nextConfig }),
  };
}

/** The coding agents after one edit, or why it does not fit them. */
export function applyProviderInstanceEdit(
  instances: ServerSettings["providerInstances"],
  edit: ProviderInstanceEdit,
): Edited<ServerSettings["providerInstances"]> {
  const { instanceId } = edit;
  const current = instances[instanceId];
  if (edit.kind === "add") {
    if (current !== undefined)
      return refused(`A coding agent with the ID '${instanceId}' already exists.`);
    if (isOtherDriversDefaultId(instanceId, edit.instance.driver))
      return refused(`The ID '${instanceId}' belongs to another coding agent.`);
    return Result.succeed({ ...instances, [instanceId]: edit.instance });
  }
  if (current !== undefined && current.driver !== edit.driver)
    return refused(`Another coding agent has the ID '${instanceId}' now.`);
  if (edit.kind === "remove") {
    const { [instanceId]: _removed, ...rest } = instances;
    return Result.succeed(rest);
  }
  // Only a built-in driver's default agent runs without an entry of its own.
  const standing =
    current ??
    (instanceId === String(edit.driver) && providerDriverSettingsSchema(edit.driver) !== undefined
      ? defaultProviderInstanceConfig(edit.driver)
      : undefined);
  return standing === undefined
    ? refused("This coding agent was removed.")
    : Result.map(withoutUnseenSecrets(standing.environment ?? [], edit.change), (change) => ({
        ...instances,
        [instanceId]: changedInstance(standing, change),
      }));
}

/** The project's actions after one edit, or why it does not fit them. */
function applyProjectScriptEdit(
  settings: Pick<ServerSettings, "defaultProjectScripts" | "projectScriptOverrides">,
  { projectId, projectScripts, edit }: ProjectScriptEdit,
): Edited<ReadonlyArray<ProjectScript>> {
  const scripts = resolveProjectScripts(settings, { id: projectId, scripts: projectScripts });
  if (edit.kind === "remove")
    return Result.succeed(scripts.filter((script) => script.id !== edit.scriptId));
  const { script } = edit;
  const stands = scripts.some((entry) => entry.id === script.id);
  if (edit.kind === "add")
    return stands
      ? refused("An action with this name was just added. Save again to add another one.")
      : Result.succeed([...scripts, script]);
  return stands
    ? Result.succeed(scripts.map((entry) => (entry.id === script.id ? script : entry)))
    : refused("This action was deleted.");
}

/** The settings after one write, or why it does not fit them. */
export function applyServerSettingsWrite(
  current: ServerSettings,
  write: ServerSettingsWrite,
): Edited<ServerSettings> {
  if ("patch" in write) return Result.succeed(applyServerSettingsPatch(current, write.patch));
  if ("providerInstance" in write)
    return Result.map(
      applyProviderInstanceEdit(current.providerInstances, write.providerInstance),
      (providerInstances) => ({ ...current, providerInstances }),
    );
  const { projectScript } = write;
  return Result.map(applyProjectScriptEdit(current, projectScript), (scripts) => ({
    ...current,
    projectScriptOverrides: {
      ...current.projectScriptOverrides,
      [projectScript.projectId]: scripts,
    },
  }));
}
