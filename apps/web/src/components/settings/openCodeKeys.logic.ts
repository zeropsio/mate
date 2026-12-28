import {
  ProviderDriverKind,
  type ProviderInstanceConfig,
  type ProviderInstanceEnvironmentVariable,
} from "@t3tools/contracts";
import { OPENCODE_KEY_PROVIDERS } from "@t3tools/shared/openCodeKeyProviders";

const OPENCODE = ProviderDriverKind.make("opencode");

const KEY_VARIABLES = new Set(OPENCODE_KEY_PROVIDERS.map((provider) => provider.variable));

const isProviderKey = (
  instance: ProviderInstanceConfig,
  variable: ProviderInstanceEnvironmentVariable,
): boolean => instance.driver === OPENCODE && KEY_VARIABLES.has(variable.name);

/**
 * The variables the instance's own editor lists, and the names it leaves out: an OpenCode
 * instance's provider keys are shown once, on their key line, never again as a row of the editor.
 * A name with no value yet is no key, so its row stays until the value is typed.
 */
export function environmentBesideKeys(instance: ProviderInstanceConfig): {
  readonly shown: ReadonlyArray<ProviderInstanceEnvironmentVariable>;
  readonly keyNames: ReadonlyArray<string>;
} {
  const environment = instance.environment ?? [];
  const keyNames = new Set(
    environment
      .filter(
        (variable) =>
          isProviderKey(instance, variable) &&
          (variable.valueRedacted === true || variable.value.trim() !== ""),
      )
      .map((variable) => variable.name),
  );
  return {
    shown: environment.filter((variable) => !keyNames.has(variable.name)),
    keyNames: [...keyNames],
  };
}
