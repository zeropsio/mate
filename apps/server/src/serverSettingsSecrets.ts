/**
 * Credentials in server settings, found by the settings schema's `secret`
 * mark: masked in the copy every client receives, and kept when a client
 * saves the mask back.
 *
 * @module serverSettingsSecrets
 */
import {
  type ProviderInstanceConfig,
  ProviderInstanceId,
  ServerSettings,
} from "@t3tools/contracts";
import type * as SchemaAST from "effect/SchemaAST";

/**
 * What a client receives for a set secret. A client that saves it back means
 * "keep what you have". Also the on-disk marker of a usage-hub key whose value
 * lives in the secret store.
 */
export const SECRET_SETTING_MASK = "••••••";

/** Rewrites one marked value; `previous` is the value at the same path in the other settings. */
type SecretRewrite = (value: string, previous: unknown) => string;

const isPlainObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isSecretField = (ast: SchemaAST.AST): boolean => ast.context?.annotations?.secret === true;

function rewriteField(
  ast: SchemaAST.AST,
  value: unknown,
  previous: unknown,
  rewrite: SecretRewrite,
): unknown {
  return isSecretField(ast) && typeof value === "string"
    ? rewrite(value, previous)
    : rewriteSecrets(ast, value, previous, rewrite);
}

function rewriteSecrets(
  ast: SchemaAST.AST,
  value: unknown,
  previous: unknown,
  rewrite: SecretRewrite,
): unknown {
  switch (ast._tag) {
    case "Suspend":
      return rewriteSecrets(ast.thunk(), value, previous, rewrite);
    case "Union":
      return ast.types.reduce<unknown>(
        (current, member) => rewriteSecrets(member, current, previous, rewrite),
        value,
      );
    case "Arrays": {
      if (!Array.isArray(value)) return value;
      const previousItems = Array.isArray(previous) ? previous : [];
      let next: unknown[] | undefined;
      value.forEach((item: unknown, index) => {
        const itemAst = ast.elements[index] ?? ast.rest[0];
        if (itemAst === undefined) return;
        const rewritten = rewriteField(itemAst, item, previousItems[index], rewrite);
        if (rewritten === item) return;
        next ??= [...value];
        next[index] = rewritten;
      });
      return next ?? value;
    }
    case "Objects": {
      if (!isPlainObject(value)) return value;
      const previousObject = isPlainObject(previous) ? previous : {};
      let next: Record<string, unknown> | undefined;
      const rewriteKey = (key: string, fieldAst: SchemaAST.AST) => {
        const field = value[key];
        const rewritten = rewriteField(fieldAst, field, previousObject[key], rewrite);
        if (rewritten === field) return;
        next ??= { ...value };
        next[key] = rewritten;
      };
      const declared = new Set<string>();
      for (const property of ast.propertySignatures) {
        if (typeof property.name !== "string") continue;
        declared.add(property.name);
        if (Object.hasOwn(value, property.name)) rewriteKey(property.name, property.type);
      }
      for (const index of ast.indexSignatures) {
        for (const key of Object.keys(value)) {
          if (!declared.has(key)) rewriteKey(key, index.type);
        }
      }
      return next ?? value;
    }
    default:
      return value;
  }
}

/**
 * A provider instance's driver config is `Unknown` in `ServerSettings`; its
 * schema is the driver's entry in the legacy `providers` struct, which uses
 * the driver kind as its key. A driver this build does not know has no schema.
 */
function driverConfigAst(driver: string): SchemaAST.AST | undefined {
  const providers: SchemaAST.AST = ServerSettings.fields.providers.ast;
  if (providers._tag !== "Objects") return undefined;
  return providers.propertySignatures.find((property) => property.name === driver)?.type;
}

function rewriteServerSettingsSecrets(
  settings: ServerSettings,
  previous: ServerSettings | undefined,
  rewrite: SecretRewrite,
): ServerSettings {
  const rewritten = rewriteSecrets(
    ServerSettings.ast,
    settings,
    previous,
    rewrite,
  ) as ServerSettings;
  let providerInstances: Record<string, ProviderInstanceConfig> | undefined;
  for (const [instanceId, instance] of Object.entries(rewritten.providerInstances)) {
    const configAst = driverConfigAst(instance.driver);
    if (configAst === undefined || instance.config === undefined) continue;
    const previousInstance = previous?.providerInstances[ProviderInstanceId.make(instanceId)];
    const config = rewriteSecrets(
      configAst,
      instance.config,
      previousInstance?.driver === instance.driver ? previousInstance.config : undefined,
      rewrite,
    );
    if (config === instance.config) continue;
    providerInstances ??= { ...rewritten.providerInstances };
    providerInstances[instanceId] = { ...instance, config };
  }
  return providerInstances === undefined
    ? rewritten
    : {
        ...rewritten,
        providerInstances: providerInstances as ServerSettings["providerInstances"],
      };
}

/**
 * Every marked secret that is set becomes the mask; an unset one stays empty. A driver this build
 * does not know has no schema to say which of its fields are secret, so its config is not sent.
 */
export function maskSecretSettings(settings: ServerSettings): ServerSettings {
  const masked = rewriteServerSettingsSecrets(settings, undefined, (value) =>
    value.length > 0 ? SECRET_SETTING_MASK : "",
  );
  let providerInstances: Record<string, ProviderInstanceConfig> | undefined;
  for (const [instanceId, instance] of Object.entries(masked.providerInstances)) {
    if (instance.config === undefined || driverConfigAst(instance.driver) !== undefined) continue;
    const { config: _withheld, ...rest } = instance;
    providerInstances ??= { ...masked.providerInstances };
    providerInstances[instanceId] = rest;
  }
  return providerInstances === undefined
    ? masked
    : { ...masked, providerInstances: providerInstances as ServerSettings["providerInstances"] };
}

/** Every marked secret a client sent back as the mask takes its value in `current`. */
export function restoreSecretSettings(
  next: ServerSettings,
  current: ServerSettings,
): ServerSettings {
  const restored = rewriteServerSettingsSecrets(next, current, (value, previous) =>
    value !== SECRET_SETTING_MASK ? value : typeof previous === "string" ? previous : "",
  );
  // A client never saw an unknown driver's config, so a save without one keeps the stored config.
  let providerInstances: Record<string, ProviderInstanceConfig> | undefined;
  for (const [instanceId, instance] of Object.entries(restored.providerInstances)) {
    if (instance.config !== undefined || driverConfigAst(instance.driver) !== undefined) continue;
    const stored = current.providerInstances[ProviderInstanceId.make(instanceId)];
    if (stored?.driver !== instance.driver || stored.config === undefined) continue;
    providerInstances ??= { ...restored.providerInstances };
    providerInstances[instanceId] = { ...instance, config: stored.config };
  }
  return providerInstances === undefined
    ? restored
    : { ...restored, providerInstances: providerInstances as ServerSettings["providerInstances"] };
}
