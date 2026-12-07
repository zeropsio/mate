import type { EnvironmentId } from "@t3tools/contracts";
import {
  defaultOpenCodeInstance,
  OPENCODE_KEY_PROVIDERS,
  openCodeKeyIsSet,
} from "@t3tools/shared/openCodeKeyProviders";
import { useState, type ReactNode } from "react";

import { OpenCodeProviderKeys } from "~/components/settings/OpenCodeProviderKeys";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { useEnvironmentSettings } from "~/hooks/useSettings";
import { useEnvironment } from "~/state/environments";

import { AgentSettingsRow } from "./AgentSettingsRow";

/** OpenCode's agent row: the providers whose keys are set, and the verb that adds one. */
export function OpenCodeAgentRow({
  keyNames,
  manage,
}: {
  readonly keyNames: ReadonlyArray<string>;
  readonly manage?: ReactNode;
}) {
  return (
    <AgentSettingsRow agentId="opencode" line={keyNames.join(", ") || undefined} control={manage} />
  );
}

export function OpenCodeAgentKeys({
  environmentId,
  writable,
}: {
  readonly environmentId: EnvironmentId;
  readonly writable: boolean;
}) {
  const environment = useEnvironment(environmentId);
  const settings = useEnvironmentSettings(environmentId);
  const [managing, setManaging] = useState(false);
  const instance = defaultOpenCodeInstance(settings);
  const keys = OPENCODE_KEY_PROVIDERS.filter((provider) => openCodeKeyIsSet(instance, provider));
  const disabled = environment?.connection.phase !== "connected";
  return (
    <>
      <OpenCodeAgentRow
        keyNames={keys.map(({ name }) => name)}
        manage={
          writable && (
            <Button disabled={disabled} onClick={() => setManaging(true)} size="sm" variant="ghost">
              Add a key…
            </Button>
          )
        }
      />
      {keys.length > 0 && (
        <OpenCodeProviderKeys
          configuredRows
          disabled={disabled}
          environmentId={environmentId}
          readOnly={!writable}
        />
      )}
      {managing && writable && (
        <Dialog open onOpenChange={setManaging}>
          <DialogPopup>
            <DialogHeader>
              <DialogTitle>OpenCode keys</DialogTitle>
            </DialogHeader>
            <DialogPanel>
              <OpenCodeProviderKeys environmentId={environmentId} readOnly={disabled} />
            </DialogPanel>
          </DialogPopup>
        </Dialog>
      )}
    </>
  );
}
