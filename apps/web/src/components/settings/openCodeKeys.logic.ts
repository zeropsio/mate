import {
  defaultInstanceIdForDriver,
  ProviderDriverKind,
  type ProviderInstanceConfig,
  type ProviderInstanceEnvironmentVariable,
  type ProviderInstanceId,
} from "@t3tools/contracts";
import { OPENCODE_KEY_PROVIDERS } from "@t3tools/shared/openCodeKeyProviders";

const OPENCODE = ProviderDriverKind.make("opencode");

const KEY_VARIABLES = new Set(OPENCODE_KEY_PROVIDERS.map((provider) => provider.variable));

/**
 * The variables the instance's own editor lists, and the names it leaves out: the default
 * OpenCode instance's provider keys are shown once, on their key line, never again as a row of the
 * editor. No other instance has key lines, so there a key is a row like any other.
 * A name with no value yet is no key, so its row stays until the value is typed.
 */
export function environmentBesideKeys(
  instanceId: ProviderInstanceId,
  instance: ProviderInstanceConfig,
): {
  readonly shown: ReadonlyArray<ProviderInstanceEnvironmentVariable>;
  readonly keyNames: ReadonlyArray<string>;
} {
  const environment = instance.environment ?? [];
  const hasKeyLines = instanceId === defaultInstanceIdForDriver(OPENCODE);
  const keyNames = new Set(
    environment
      .filter(
        (variable) =>
          hasKeyLines &&
          KEY_VARIABLES.has(variable.name) &&
          (variable.valueRedacted === true || variable.value.trim() !== ""),
      )
      .map((variable) => variable.name),
  );
  return {
    shown: environment.filter((variable) => !keyNames.has(variable.name)),
    keyNames: [...keyNames],
  };
}
