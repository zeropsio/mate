import type { MateActionInput } from "@t3tools/client-runtime/data";
import type { EnvironmentId } from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import { AsyncResult } from "effect/reactivity";
import { useCallback } from "react";

import { useEnvironment } from "../state/environments";
import { serverEnvironment } from "../state/server";
import { useAtomCommand } from "../state/use-atom-command";

type SettingsEdit = Extract<
  MateActionInput<"updateSettings">,
  { readonly providerInstance: unknown } | { readonly projectScript: unknown }
>;

/**
 * Sends one coding agent's or one action's edit, which the Mate applies to the settings it holds.
 * The caller shows a failure.
 */
export function useSettingsEdit(environmentId: EnvironmentId) {
  const takesEdits =
    useEnvironment(environmentId)?.serverConfig?.environment?.capabilities?.settingsEdits === true;
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, {
    reportFailure: false,
    reportDefect: false,
  });
  return useCallback(
    async (input: SettingsEdit) =>
      takesEdits
        ? updateSettings({ environmentId, input })
        : AsyncResult.failure(
            Cause.fail(new Error("This Mate has to update first. Try again once it has.")),
          ),
    [environmentId, takesEdits, updateSettings],
  );
}
