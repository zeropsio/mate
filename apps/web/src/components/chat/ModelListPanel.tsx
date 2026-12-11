/**
 * The model picker's list area for an agent whose models cannot be shown: that they are still
 * loading, or that the Mate could not read them and Try again, which has the Mate read them now (it
 * also reads them again on its own). Rendered through `ModelPickerContent`'s `renderInstancePanel`,
 * which makes the agent's rail icon selectable.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import { type ReactNode, useCallback, useState } from "react";

import { Button } from "~/components/ui/button";
import { LogoTile } from "~/components/ui/logo-tile";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { type ModelListState, modelListState, useRetryModelList } from "./modelListState";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";

/**
 * A picker's `renderInstancePanel` for the agents of one Mate: the panel for an agent whose models
 * cannot be shown, with its Try again; `null` for one whose models are listed or marked.
 */
export function useModelListPanel(
  environmentId: EnvironmentId,
): (entry: ProviderInstanceEntry) => ReactNode | null {
  const retry = useRetryModelList(environmentId);
  return useCallback(
    (entry: ProviderInstanceEntry) => {
      const state = modelListState(entry.snapshot);
      return state === null ? null : (
        <ModelListPanel
          name={entry.displayName}
          icon={
            <ProviderInstanceIcon
              driverKind={entry.driverKind}
              displayName={entry.displayName}
              accentColor={entry.accentColor}
            />
          }
          state={state}
          onRetry={() => retry(entry.instanceId)}
        />
      );
    },
    [retry],
  );
}

export function ModelListPanel({
  name,
  icon,
  state,
  onRetry,
}: {
  readonly name: string;
  readonly icon: ReactNode;
  readonly state: ModelListState;
  readonly onRetry: () => Promise<unknown>;
}) {
  const [trying, setTrying] = useState(false);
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
