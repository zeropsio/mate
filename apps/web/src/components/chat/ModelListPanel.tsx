/**
 * The model picker's list area for an agent whose models cannot be shown: that they are still
 * loading, or that the Mate could not read them and Try again, which has the Mate read them now (it
 * also reads them again on its own). Rendered through `ModelPickerContent`'s `renderInstancePanel`,
 * which makes the agent's rail icon selectable.
 */
import { type ReactNode, useState } from "react";

import { Button } from "~/components/ui/button";
import { LogoTile } from "~/components/ui/logo-tile";
import type { ModelListState } from "./modelListState";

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
        {state === "loading" ? `Loading ${name}'s models…` : `Couldn't reach ${name}`}
      </p>
      {state === "unreachable" && (
        <Button
          disabled={trying}
          onClick={() => {
            setTrying(true);
            void onRetry().finally(() => setTrying(false));
          }}
          size="sm"
          variant="primary"
        >
          {trying ? "Trying…" : "Try again"}
        </Button>
      )}
    </div>
  );
}
