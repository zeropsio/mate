/**
 * The boxes the Mate makes a picture or video into, drawn over each box itself: a veil with a
 * spinner and how long it has taken, the face of whoever asked in its corner.
 * One that failed keeps the veil with the Mate's words and its two presses until somebody reads
 * it. Nothing here is the tab's own: the Mate says what is being made (`DesignSource.making`), so
 * every canvas on the design shows the same, and a closed page loses nothing.
 */
import { elapsedWords } from "@t3tools/shared/timeWords";
import { preferredMateTint, readMateFace } from "@t3tools/shared/mateFaces";
import { XIcon } from "lucide-react";

import type { NodeId } from "@t3tools/shared/design/model";
import { Button } from "~/components/ui/button";
import { MakingOver } from "~/components/ui/making-over";
import { MateFace, PersonAvatar } from "~/components/zerops/primitives";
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
  return node === null ? null : <OverBox making={making} node={node} presses={presses} />;
}

function OverBox({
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
      className="absolute top-0 left-0 overflow-hidden rounded-card"
      data-canvas-chrome="design"
      data-making={failed === undefined ? "making" : "failed"}
      style={worldBox(box)}
    >
      <MakingOver
        action={
          <>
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
          </>
        }
        face={<AskerFace by={making.by} />}
        state={failed === undefined ? "making" : "failed"}
        words={failed ?? elapsedWords(Math.max(0, took), { style: "clock" })}
      />
    </div>
  );
}

/** Who asked: the person who pressed, or the Mate whose agent asked in a turn. */
function AskerFace({ by }: { readonly by: DesignMaking["by"] }) {
  if (by.kind === "person") return <PersonAvatar name={by.name} picture={by.picture} size={20} />;
  const face = by.face === undefined ? undefined : readMateFace(by.face);
  return (
    <MateFace
      shape={face?.shape}
      size={20}
      state="working"
      tint={face?.tint ?? preferredMateTint(by.name)}
    />
  );
}
