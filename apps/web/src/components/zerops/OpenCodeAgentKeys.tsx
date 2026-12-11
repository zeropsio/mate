import type { EnvironmentId } from "@t3tools/contracts";
import {
  defaultOpenCodeInstance,
  OPENCODE_KEY_PROVIDERS,
  openCodeKeyIsSet,
} from "@t3tools/shared/openCodeKeyProviders";
import { useState, type ReactNode } from "react";

import { modelListState, useRetryModelList } from "~/components/chat/modelListState";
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

/**
 * OpenCode's agent row: the providers whose keys are set, and the verb that adds one; while the Mate
 * cannot read OpenCode's models, that it could not reach it, and the verb that tries again.
 */
export function OpenCodeAgentRow({
  keyNames,
  manage,
  unreachable = false,
}: {
  readonly keyNames: ReadonlyArray<string>;
  readonly manage?: ReactNode;
  readonly unreachable?: boolean;
}) {
  return (
    <AgentSettingsRow
      agentId="opencode"
      line={unreachable ? "Couldn't reach OpenCode" : keyNames.join(", ") || undefined}
      tone={unreachable ? "danger" : undefined}
      control={manage}
    />
  );
}

function TryAgainButton({
  disabled,
  onRetry,
}: {
  readonly disabled: boolean;
  readonly onRetry: () => Promise<unknown>;
}) {
  const [trying, setTrying] = useState(false);
  return (
    <Button
      disabled={disabled || trying}
      onClick={() => {
        setTrying(true);
        void onRetry().finally(() => setTrying(false));
      }}
      size="sm"
      variant="ghost"
    >
      {trying ? "Trying…" : "Try again"}
    </Button>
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
  const retryModelList = useRetryModelList(environmentId);
  const snapshot = environment?.serverConfig?.providers.find(
    (provider) => provider.driver === "opencode",
  );
  // The instance whose models could not be read, which Try again probes.
  const unreached =
    snapshot !== undefined && modelListState(snapshot) === "unreachable"
      ? snapshot.instanceId
      : null;
  return (
    <>
      <OpenCodeAgentRow
        keyNames={keys.map(({ name }) => name)}
        unreachable={unreached !== null}
        manage={
          writable &&
          (unreached !== null ? (
            <TryAgainButton disabled={disabled} onRetry={() => retryModelList(unreached)} />
          ) : (
            <Button disabled={disabled} onClick={() => setManaging(true)} size="sm" variant="ghost">
              Add a key…
            </Button>
          ))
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
