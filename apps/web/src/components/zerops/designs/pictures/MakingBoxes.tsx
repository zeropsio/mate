/**
 * The boxes the Mate makes a picture or film into, drawn over each box itself: a veil with a
 * spinner, the face of whoever asked in its corner, and from ten seconds how long it has taken.
 * One that failed keeps the veil with the Mate's words and its two presses until somebody reads
 * it. Nothing here is the tab's own: the Mate says what is being made (`DesignSource.making`), so
 * every canvas on the design shows the same, and a closed page loses nothing.
 */
import { elapsedWords } from "@t3tools/shared/timeWords";
import { XIcon } from "lucide-react";

import type { NodeId } from "@t3tools/shared/design/model";
import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { PersonAvatar } from "~/components/zerops/primitives";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { worldBox } from "../canvas/geometry";
import { OnCanvas, useElementBox } from "../canvas/OnCanvas";
import { useDesignSession } from "../designSession";
import { elementOfId } from "../elementIds";
import type { DesignMaking } from "../source";

/** From here on the wait is real: the box says how long it has taken. */
const SAYS_TIME_MS = 10_000;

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
      aria-label={failed === undefined ? `Making a ${making.kind}` : failed}
      className="absolute top-0 left-0 grid place-items-center overflow-hidden rounded-card bg-background/60 backdrop-blur-[2px]"
      data-canvas-chrome="design"
      data-making={failed === undefined ? "making" : "failed"}
      role="status"
      style={worldBox(box)}
    >
      {making.by.kind === "person" ? (
        <PersonAvatar
          className="absolute top-2.5 left-2.5"
          name={making.by.name}
          picture={making.by.picture}
          size={20}
        />
      ) : null}
      {failed === undefined ? (
        <span className="flex flex-col items-center gap-1.5">
          <Spinner size="lg" tone="busy" />
          <Text className={took < SAYS_TIME_MS ? "invisible" : undefined} variant="meta">
            {elapsedWords(Math.max(0, took), { style: "clock" })}
          </Text>
        </span>
      ) : (
        <div className="pointer-events-auto flex max-w-[min(18rem,calc(100%-1.5rem))] flex-col items-center gap-2.5 text-center">
          <Failure cause={failed} size="line" />
          <span className="flex gap-1.5">
            <Button
              onClick={() => presses.read?.(making)}
              size="sm"
              variant="ghost"
              aria-label="Close"
            >
              <XIcon aria-hidden />
            </Button>
            <Button onClick={() => presses.again?.(making)} size="sm" variant="secondary">
              Try again…
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}
