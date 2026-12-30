import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import type { CrewRunsOn } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  defaultOpenCodeInstance,
  OPENCODE_KEY_PROVIDERS,
  openCodeKeyIsSet,
} from "@t3tools/shared/openCodeKeyProviders";
import { useState, type ReactNode } from "react";

import { type AgentModels, agentModels, useRetryModelList } from "~/components/chat/modelListState";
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
import { serverEnvironment } from "~/state/server";

import { AgentSettingsRow } from "./AgentSettingsRow";
import { openCodeRowLine } from "./ZeropsAgentAuthCard.logic";

/**
 * OpenCode's agent row: what its models are as the pickers read them (`agentModels`) and the verb
 * that moves it. Usable: the providers whose keys are set, else how many models it offers without
 * one; unusable: that it has none, beside Add a key; unreachable: that the Mate could not reach it,
 * beside Try again.
 */
function OpenCodeAgentRow({
  keyNames,
  models,
  modelCount,
  runs,
  manage,
}: {
  readonly keyNames: ReadonlyArray<string>;
  readonly models: AgentModels | null;
  readonly modelCount: number;
  /** Who of the Mate's crews runs on it. */
  readonly runs: CrewRunsOn | undefined;
  readonly manage?: ReactNode;
}) {
  return (
    <AgentSettingsRow
      agentId="opencode"
      line={openCodeRowLine({ keyNames, models, modelCount, runs })}
      tone={
        models === "unreachable"
          ? "danger"
          : models === "unusable" || models === "none"
            ? "warning"
            : undefined
      }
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
      variant="secondary"
    >
      {trying ? "Trying…" : "Try again"}
    </Button>
  );
}

/** Whether a key is set on the Mate's OpenCode: its row then stands with the agents signed in. */
export function useOpenCodeKeyed(environmentId: EnvironmentId | null): boolean {
  const settings = useAtomValue(
    environmentId === null ? NO_SETTINGS : serverEnvironment.settingsValueAtom(environmentId),
  );
  if (settings === null) return false;
  const instance = defaultOpenCodeInstance(settings);
  return OPENCODE_KEY_PROVIDERS.some((provider) => openCodeKeyIsSet(instance, provider));
}

const NO_SETTINGS = Atom.make(null);

export function OpenCodeAgentKeys({
  environmentId,
  writable,
  runsOn,
}: {
  readonly environmentId: EnvironmentId;
  readonly writable: boolean;
  /** Who runs on an agent's instance, the Mate and its crewmates (`runsOnLogin`). */
  readonly runsOn: (instanceId: string) => CrewRunsOn;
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
  const models = snapshot === undefined ? null : agentModels(snapshot);
  // The instance whose models could not be read, which Try again probes.
  const unreached = snapshot !== undefined && models === "unreachable" ? snapshot.instanceId : null;
  return (
    <>
      <OpenCodeAgentRow
        keyNames={keys.map(({ name }) => name)}
        models={models}
        modelCount={snapshot?.models.length ?? 0}
        runs={snapshot === undefined ? undefined : runsOn(snapshot.instanceId)}
        manage={
          writable &&
          (unreached !== null ? (
            <TryAgainButton disabled={disabled} onRetry={() => retryModelList(unreached)} />
          ) : (
            <Button
              disabled={disabled}
              onClick={() => setManaging(true)}
              size="sm"
              variant="secondary"
            >
              Add a key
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
