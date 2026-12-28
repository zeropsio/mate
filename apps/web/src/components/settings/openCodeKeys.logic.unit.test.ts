import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts";
import { OPENCODE_KEY_PROVIDERS } from "@t3tools/shared/openCodeKeyProviders";
import { expect, it } from "vite-plus/test";

import { environmentBesideKeys } from "./openCodeKeys.logic";

// witness: apps/web/src/components/settings/openCodeKeys.logic.ts | (variable.valueRedacted === true || variable.value.trim() !== ""), → true,
it("TI-KEYLINES: The variables editor leaves out the default OpenCode's set provider keys and names them, and shows one with no value yet and those of another OpenCode; breaks: another OpenCode's key can be neither replaced nor removed, the row disappears before its value is typed, or a second row of the name replaces the key", () => {
  const unset = { name: OPENCODE_KEY_PROVIDERS[0]!.variable, value: "", sensitive: true };
  const set = { ...unset, valueRedacted: true };
  const beside = (driver: string, variable: typeof unset, id = driver) =>
    environmentBesideKeys(ProviderInstanceId.make(id), {
      driver: ProviderDriverKind.make(driver),
      environment: [variable],
    });
  expect(beside("opencode", set)).toEqual({ shown: [], keyNames: [set.name] });
  expect(beside("opencode", unset)).toEqual({ shown: [unset], keyNames: [] });
  expect(beside("opencode", set, "opencode_work")).toEqual({ shown: [set], keyNames: [] });
  expect(beside("claudeAgent", set)).toEqual({ shown: [set], keyNames: [] });
});
