import { mateMovedAwayWords } from "@t3tools/client-runtime/zerops/movedAway";
import type { ComponentProps } from "react";

import { Button } from "~/components/ui/button";
import { MateEmptyStateView } from "./ZeropsMateEmptyState";

/** A Mate's page while another organization has its project: what went, what stayed, who removes it. */
export function MateMovedAwayView({
  deletes,
  mate,
  name,
  onDelete,
  since,
}: {
  /** Whether the reader may delete it here. */
  readonly deletes: boolean;
  readonly mate: ComponentProps<typeof MateEmptyStateView>["mate"];
  readonly name: string;
  /** Opens the delete dialog; undefined until the Mate's row is known. */
  readonly onDelete: (() => void) | undefined;
  /** When HQ first heard so. */
  readonly since: string;
}) {
  const { headline, sentence } = mateMovedAwayWords({ mate: name, since, deletes });
  return (
    <MateEmptyStateView
      mate={mate}
      phase={null}
      signIn={null}
      signInStanding={null}
      unknown={null}
      coming={{
        kind: "unreachable",
        face: "sleep",
        severity: "info",
        headline,
        sentence,
        below: deletes ? (
          <Button
            disabled={onDelete === undefined}
            onClick={onDelete}
            size="md"
            variant="secondary"
          >
            Delete Mate
          </Button>
        ) : null,
      }}
    />
  );
}
