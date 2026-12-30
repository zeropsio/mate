/**
 * The model picker's list area for an agent whose models cannot be shown: that it needs signing
 * in (`ZeropsAgentPickerPanel`), that its models are still loading, or that the Mate could not read
 * them and Try again, which has the Mate read them now (it also reads them again on its own).
 * Rendered through `ModelPickerContent`'s `agentPanels`, which makes the agent's row selectable. The composer's picker and a crewmate's draw the same panel from the same answer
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
import { useAgentLoginCancel } from "~/zerops/useAgentLoginCancel";
import type { OpenZeropsAgentSignIn } from "../zerops/useZeropsAgentSignInDialog";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { ZeropsAgentPickerPanel } from "../zerops/ZeropsAgentPickerPanel";
import { useZeropsAgentSignInDialog } from "../zerops/useZeropsAgentSignInDialog";
import { AgentPanelGround } from "./AgentPanelGround";
import { agentPanel, modelListState, useRetryModelList } from "./modelListState";

/** What an agent that has no models to pick from shows, and the press that signs it in. */
export interface ModelPickerAgentPanels {
  /**
   * What stands in place of `entry`'s models (its sign-in, a list that could not be read), `null`
   * where they are listed. `requestClose` lets the panel's own press close the picker before it
   * opens anything on top of it.
   */
  readonly render: (entry: ProviderInstanceEntry, requestClose: () => void) => ReactNode | null;
  /** Signs the agent in, where that is all it needs: its row starts it, with no page between. */
  readonly signIn: (entry: ProviderInstanceEntry) => (() => void) | null;
  /** The Mate these agents run on: the open picker reads its accounts there. */
  readonly environmentId: EnvironmentId;
  /** Opens the sign-in of `agentId`, of its login `loginId` where it is not the agent's own. */
  readonly openSignIn: (agentId: ZeropsAgentId, loginId?: string) => void;
  /** Whether this viewer can run `entry` now, as the composer's gate reads it. */
  readonly availability: (entry: ProviderInstanceEntry) => ZeropsAgentAvailability | undefined;
}

/**
 * A picker's `agentPanels` for the agents of one Mate: an agent's sign-in while it cannot run, else
 * the panel for an agent whose models cannot be shown, with its Try again; `null` for one whose
 * models are listed. One that only needs signing in says so by `signIn`, the press itself: a login
 * beyond the agent's own signs that login in.
 */
export function useAgentPickerPanel({
  environmentId,
  availability,
  onSignIn,
  continues,
}: {
  readonly environmentId: EnvironmentId;
  /** Each agent's sign-in, as `resolveZeropsProviderAvailability` reads it; none on a Mate it does not read. */
  readonly availability: ReadonlyMap<ProviderInstanceId, ZeropsAgentAvailability> | undefined;
  /** Opens the sign-in dialog, which its caller draws outside the picker. */
  readonly onSignIn: OpenZeropsAgentSignIn;
  /** Whether another agent runs the conversation now, so this one would continue it. */
  readonly continues?: ((entry: ProviderInstanceEntry) => boolean) | undefined;
}): ModelPickerAgentPanels {
  const retry = useRetryModelList(environmentId);
  const cancel = useAgentLoginCancel(environmentId);
  const signIn = useCallback(
    (entry: ProviderInstanceEntry) => {
      const panel = agentPanel(entry, availability?.get(entry.instanceId));
      return panel?.kind === "sign-in" &&
        panel.availability.kind === "needs-sign-in" &&
        panel.availability.ended === undefined
        ? () => onSignIn(panel.agentId, entry.isDefault ? undefined : entry.instanceId)
        : null;
    },
    [availability, onSignIn],
  );
  const render = useCallback(
    (entry: ProviderInstanceEntry, requestClosePicker: () => void) => {
      const panel = agentPanel(entry, availability?.get(entry.instanceId));
      if (panel === null) return null;
      if (panel.kind === "sign-in") {
        const loginId = entry.isDefault ? undefined : entry.instanceId;
        return (
          <ZeropsAgentPickerPanel
            agentId={panel.agentId}
            availability={panel.availability}
            continues={continues?.(entry) ?? false}
            onCancel={(agentId) => cancel(agentId, loginId)}
            onOpenDialog={(agentId) => onSignIn(agentId, loginId)}
            requestClosePicker={requestClosePicker}
          />
        );
      }
      return <ModelListPanel status={entry.snapshot} onRetry={() => retry(entry.instanceId)} />;
    },
    [availability, cancel, continues, onSignIn, retry],
  );
  const availabilityOf = useCallback(
    (entry: ProviderInstanceEntry) => availability?.get(entry.instanceId),
    [availability],
  );
  return useMemo(
    () => ({ render, signIn, environmentId, openSignIn: onSignIn, availability: availabilityOf }),
    [availabilityOf, environmentId, onSignIn, render, signIn],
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
): { readonly panel: ModelPickerAgentPanels; readonly dialog: ReactNode } {
  const agentAuth = useZeropsAgentAuth(environmentId);
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
  const availability = useMemo(
    () =>
      resolveZeropsProviderAvailability({
        entries: (providers ?? []).map((provider) => ({
          instanceId: provider.instanceId,
          driverKind: provider.driver,
        })),
        agentAuth,
        viewerSubject,
      }),
    [agentAuth, providers, viewerSubject],
  );
  const signIn = useZeropsAgentSignInDialog(environmentId);
  const panel = useAgentPickerPanel({ environmentId, availability, onSignIn: signIn.openFor });
  return { panel, dialog: signIn.dialog };
}

export function ModelListPanel({
  status,
  onRetry,
}: {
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
    <AgentPanelGround
      data-model-list-state={state}
      words={
        state === "loading"
          ? "Loading its models…"
          : state === "updating"
            ? "Updating…"
            : state === "none"
              ? "Signed in, but it lists no models"
              : "Couldn't read its models"
      }
    >
      {state === "unreachable" || state === "none" ? (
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
      ) : null}
    </AgentPanelGround>
  );
}
