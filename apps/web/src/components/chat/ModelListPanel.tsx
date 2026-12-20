/**
 * The model picker's list area for an agent whose models cannot be shown: that it needs signing
 * in (`ZeropsAgentPickerPanel`), that its models are still loading, or that the Mate could not read
 * them and Try again, which has the Mate read them now (it also reads them again on its own).
 * Rendered through `ModelPickerContent`'s `renderInstancePanel`, which makes the agent's rail icon
 * selectable. The composer's picker and a crewmate's draw the same panel from the same answer
 * (`agentPanel`).
 */
import { resolveZeropsProviderAvailability } from "@t3tools/client-runtime/data";
import type { ZeropsAgentAvailability } from "@t3tools/client-runtime/zerops/agentAvailability";
import type {
  EnvironmentId,
  ProviderInstanceId,
  ServerProvider,
  ZeropsAgentId,
} from "@t3tools/contracts";
import { type ReactNode, useCallback, useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import { LogoTile } from "~/components/ui/logo-tile";
import { useAgentLoginCancel } from "~/zerops/useAgentLoginCancel";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { ZeropsAgentPickerPanel } from "../zerops/ZeropsAgentPickerPanel";
import { useZeropsAgentSignInDialog } from "../zerops/useZeropsAgentSignInDialog";
import { agentPanel, modelListState, useRetryModelList } from "./modelListState";
import type { ModelPickerRenderInstancePanel } from "./ModelPickerContent";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";

/**
 * A picker's `renderInstancePanel` for the agents of one Mate: an agent's sign-in while it cannot
 * run, else the panel for an agent whose models cannot be shown, with its Try again; `null` for
 * one whose models are listed.
 */
export function useAgentPickerPanel({
  environmentId,
  availability,
  onSignIn,
  runsOn,
}: {
  readonly environmentId: EnvironmentId;
  /** Each agent's sign-in, as `resolveZeropsProviderAvailability` reads it; none on a Mate it does not read. */
  readonly availability: ReadonlyMap<ProviderInstanceId, ZeropsAgentAvailability> | undefined;
  /** Opens the sign-in dialog, which its caller draws outside the picker. */
  readonly onSignIn: (agentId: ZeropsAgentId) => void;
  /** The other agent a started conversation runs on now, for an agent's sign-in to name. */
  readonly runsOn?: ((entry: ProviderInstanceEntry) => string | undefined) | undefined;
}): ModelPickerRenderInstancePanel {
  const retry = useRetryModelList(environmentId);
  const cancel = useAgentLoginCancel(environmentId);
  return useCallback(
    (entry: ProviderInstanceEntry, requestClosePicker: () => void) => {
      const panel = agentPanel(entry, availability?.get(entry.instanceId));
      if (panel === null) return null;
      if (panel.kind === "sign-in")
        return (
          <ZeropsAgentPickerPanel
            agentId={panel.agentId}
            availability={panel.availability}
            runsOnAgentName={runsOn?.(entry)}
            onCancel={cancel}
            onOpenDialog={onSignIn}
            requestClosePicker={requestClosePicker}
          />
        );
      return (
        <ModelListPanel
          name={entry.displayName}
          icon={
            <ProviderInstanceIcon
              driverKind={entry.driverKind}
              displayName={entry.displayName}
              accentColor={entry.accentColor}
            />
          }
          status={entry.snapshot}
          onRetry={() => retry(entry.instanceId)}
        />
      );
    },
    [availability, cancel, onSignIn, retry, runsOn],
  );
}

/**
 * The same panel for a picker outside the composer (a crewmate's): it reads each agent's sign-in
 * itself, as the composer's availability does, and hands back the sign-in dialog for its caller
 * to draw outside the picker, which closes as the dialog opens.
 */
export function useMateAgentPicker(
  environmentId: EnvironmentId,
  providers: ReadonlyArray<ServerProvider> | undefined,
): { readonly panel: ModelPickerRenderInstancePanel; readonly dialog: ReactNode } {
  const agentAuth = useZeropsAgentAuth(environmentId);
  const availability = useMemo(
    () =>
      resolveZeropsProviderAvailability({
        entries: (providers ?? []).map((provider) => ({
          instanceId: provider.instanceId,
          driverKind: provider.driver,
        })),
        agentAuth,
      }),
    [agentAuth, providers],
  );
  const signIn = useZeropsAgentSignInDialog(environmentId);
  const panel = useAgentPickerPanel({ environmentId, availability, onSignIn: signIn.openFor });
  return { panel, dialog: signIn.dialog };
}

export function ModelListPanel({
  name,
  icon,
  status,
  onRetry,
}: {
  readonly name: string;
  readonly icon: ReactNode;
  /** The agent as the Mate last read it. */
  readonly status: ServerProvider;
  readonly onRetry: () => Promise<unknown>;
}) {
  const [trying, setTrying] = useState(false);
  // While its first read is unanswered the clock follows, so loading ends at its bound.
  const nowMs = useSecondsNowMs(modelListState(status) === "loading");
  const state = modelListState(status, nowMs);
  if (state === null) return null;
  return (
    <div
      className="flex h-full flex-col items-center justify-center gap-3 px-6 py-8 text-center"
      data-model-list-state={state}
    >
      <LogoTile size="lg">{icon}</LogoTile>
      <p className="text-body font-medium leading-snug text-foreground">
        {state === "loading"
          ? `Loading ${name}'s models…`
          : state === "updating"
            ? `Updating ${name}…`
            : state === "none"
              ? `${name} is signed in, but lists no models`
              : `Couldn't reach ${name}`}
      </p>
      {(state === "unreachable" || state === "none") && (
        <Button
          disabled={trying}
          onClick={() => {
            setTrying(true);
            void onRetry().finally(() => setTrying(false));
          }}
          size="sm"
          variant="primary"
        >
          {trying ? "Checking…" : state === "none" ? "Check again" : "Try again"}
        </Button>
      )}
    </div>
  );
}
