/**
 * The boxes the Mate makes a picture or film into, drawn over each box itself: a veil with a
 * spinner and how long it has taken, the face of whoever asked in its corner.
 * One that failed keeps the veil with the Mate's words and its two presses until somebody reads
 * it. Nothing here is the tab's own: the Mate says what is being made (`DesignSource.making`), so
 * every canvas on the design shows the same, and a closed page loses nothing.
 */
import { elapsedWords } from "@t3tools/shared/timeWords";
import { CircleAlertIcon, XIcon } from "lucide-react";

import type { NodeId } from "@t3tools/shared/design/model";
import { Button } from "~/components/ui/button";
import { Overlay } from "~/components/ui/overlay";
import { Spinner } from "~/components/ui/spinner";
import { PersonAvatar } from "~/components/zerops/primitives";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { worldBox } from "../canvas/geometry";
import { OnCanvas, useElementBox } from "../canvas/OnCanvas";
import { useDesignSession } from "../designSession";
import { elementOfId } from "../elementIds";
import type { DesignMaking } from "../source";

export interface MakingPresses {
  /** The failure is read: it leaves the box. */
  readonly read?: ((making: DesignMaking) => void) | undefined;
  /** Opens the card again with the same words, its price on its press. */
  readonly again?: ((making: DesignMaking) => void) | undefined;
}

export function MakingBoxes({ presses = {} }: { readonly presses?: MakingPresses }) {
  const making = useDesignSession((s) => s.making);
  if (making.length === 0) return null;
  return (
    <OnCanvas>
      {making.map((each) => (
        <MakingBox key={each.id} making={each} presses={presses} />
      ))}
    </OnCanvas>
  );
}

function MakingBox({
  making,
  presses,
}: {
  readonly making: DesignMaking;
  readonly presses: MakingPresses;
}) {
  const node = useDesignSession((s) => elementOfId(s, making.screen, making.element));
  return node === null ? null : <MakingOver making={making} node={node} presses={presses} />;
}

function MakingOver({
  making,
  node,
  presses,
}: {
  readonly making: DesignMaking;
  readonly node: NodeId;
  readonly presses: MakingPresses;
}) {
  const box = useElementBox(making.screen, node);
  const failed = making.failed;
  const now = useSecondsNowMs(failed === undefined);
  if (box === null) return null;
  const took = now - making.since;
  return (
    <div
      className="@container absolute top-0 left-0"
      data-canvas-chrome="design"
      data-making={failed === undefined ? "making" : "failed"}
      style={worldBox(box)}
    >
      <Overlay
        icon={failed === undefined ? <Spinner size="md" /> : <CircleAlertIcon aria-hidden />}
        kind="veil"
        shown
      >
        {failed ?? elapsedWords(Math.max(0, took), { style: "clock" })}
      </Overlay>
      {making.by.kind === "person" ? (
        <PersonAvatar
          className="absolute top-2.5 left-2.5 z-10"
          name={making.by.name}
          picture={making.by.picture}
          size={20}
        />
      ) : null}
      {failed === undefined ? null : (
        // Under the words, where the box has room for them: read, or open the card again.
        <span className="pointer-events-auto absolute inset-x-0 top-1/2 z-20 mt-9 flex justify-center gap-1.5 @max-[13rem]:hidden">
          <Button
            aria-label="Close"
            onClick={() => presses.read?.(making)}
            size="sm"
            variant="ghost"
          >
            <XIcon aria-hidden />
          </Button>
          <Button onClick={() => presses.again?.(making)} size="sm" variant="secondary">
            Try again…
          </Button>
        </span>
      )}
    </div>
  );
}
