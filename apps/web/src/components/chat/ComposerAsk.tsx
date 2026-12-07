/**
 * Who waits on the person at the composer's top: the asking Mate's face in its needs pose, or a
 * plain agent's mark, and its name. The ask itself is the kit's compact density (`AskDock`).
 */
import type { EnvironmentId } from "@t3tools/contracts";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { useKnownMate } from "~/zerops/useZeropsMates";

import { Badge } from "../ui/badge";
import { MateFace } from "../zerops/primitives";

/** A plain agent's mark where no Mate lives: the amber of who is next. */
export function ComposerAskMark() {
  return (
    <Badge
      aria-hidden="true"
      aria-label="Waits on you"
      className="justify-self-center"
      dot
      tone="warning"
    />
  );
}

/** The asking Mate's face, waiting on the person; a plain agent's mark where no Mate lives here. */
export function ComposerAskFace({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const mate = useKnownMate(environmentId);
  return mate === undefined ? (
    <ComposerAskMark />
  ) : (
    <MateFace shape={mate.shape} size={24} state="needs" tint={mate.tint} />
  );
}

/** Who asks, by name: the Mate living here, else the agent. */
export function useComposerAskName(environmentId: EnvironmentId): string {
  return useKnownMate(environmentId)?.name ?? "The agent";
}

/**
 * The ask the Mate's turn stopped on in the composer's top. Arriving while the conversation is
 * shown, it grows out of the composer's top edge, the stack over it rising with it, and the
 * conversation's end is carried up by its room frame by frame (`roomOverEnd`), so it never stands
 * on the conversation's last card; standing when the conversation opens, or with reduced motion,
 * it is placed. It goes at once, the conversation easing down after it.
 */
export function ComposerAskArrival({
  arrives,
  children,
}: {
  readonly arrives: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid grid-rows-[1fr] transition-[grid-template-rows] duration-200 ease-out-strong motion-reduce:transition-none",
        arrives && "starting:grid-rows-[0fr]",
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}
