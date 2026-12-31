/**
 * The boxes the Mate makes a picture or video into, drawn over each box itself: a veil with a
 * spinner and how long it has taken, the face of whoever asked in its corner.
 * One that failed keeps the veil with the Mate's words and its two presses until somebody reads
 * it. Nothing here is the tab's own: the Mate says what is being made (`DesignSource.making`), so
 * every canvas on the design shows the same, and a closed page loses nothing.
 */
import { boxFitEdits, newPictureEdits, newVideoEdits } from "@t3tools/shared/design/pictures";
import { elapsedWords } from "@t3tools/shared/timeWords";
import { useEffect, useRef } from "react";
import { preferredMateTint, readMateFace } from "@t3tools/shared/mateFaces";
import { XIcon } from "lucide-react";

import type { NodeId } from "@t3tools/shared/design/model";
import { Button } from "~/components/ui/button";
import { MakingOver } from "~/components/ui/making-over";
import { MateFace, PersonAvatar } from "~/components/zerops/primitives";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { worldBox } from "../canvas/geometry";
import { OnCanvas, useElementBox } from "../canvas/OnCanvas";
import { type DesignSessionStore, useDesignSession, useDesignSessionStore } from "../designSession";
import { elementOfId } from "../elementIds";
import type { MakingBox } from "~/zerops/made/madeStanding";

/** The card the Picture press opens next, asked by a failed box's Try again (`MakePicture`). */
let again: { readonly store: DesignSessionStore; readonly kind: MakingBox["kind"] } | null = null;
const againHeard = new Set<() => void>();
export const madeAgain = {
  hear: (heard: () => void) => {
    againHeard.add(heard);
    return () => void againHeard.delete(heard);
  },
  take: (store: DesignSessionStore) => {
    if (again?.store !== store) return null;
    const kind = again.kind;
    again = null;
    return kind;
  },
};

export function MakingBoxes() {
  const making = useDesignSession((s) => s.making);
  usePutsInOwn(making);
  if (making.length === 0) return null;
  return (
    <OnCanvas>
      {making.map((each) => (
        <BoxBeingMade key={each.id} making={each} />
      ))}
    </OnCanvas>
  );
}

/**
 * A file made for this person stands in the design: their own canvas puts it in its box, as their
 * own change, so their undo takes it out like any other; then the Mate lets it go. Once per make.
 * A wider picture's box takes its shape in the same change (`boxFitEdits`): one undo gives both back.
 */
function usePutsInOwn(making: ReadonlyArray<MakingBox>) {
  const store = useDesignSessionStore();
  const done = useRef(new Set<string>());
  useEffect(() => {
    const session = store.getState();
    if (!session.mayEdit || session.personId === null) return;
    for (const each of making) {
      if (each.file === undefined || done.current.has(each.id)) continue;
      if (each.by.kind !== "person" || each.by.id !== session.personId) continue;
      const node = elementOfId(session, each.screen, each.element);
      const tree = session.tree(each.screen);
      const element = node === null ? undefined : tree?.nodes.get(node);
      if (tree === null || tree === undefined || element === undefined) continue;
      done.current.add(each.id);
      const edits =
        each.kind === "picture"
          ? [
              ...newPictureEdits([element], each.file),
              ...(each.fit === undefined ? [] : boxFitEdits(element, each.fit)),
            ]
          : newVideoEdits(tree, element, each.file);
      if (edits.length > 0) session.edit(each.screen, edits);
      session.madeDone(each.id, "placed");
    }
  }, [making, store]);
}

function BoxBeingMade({ making }: { readonly making: MakingBox }) {
  const node = useDesignSession((s) => elementOfId(s, making.screen, making.element));
  return node === null ? null : <OverBox making={making} node={node} />;
}

function OverBox({ making, node }: { readonly making: MakingBox; readonly node: NodeId }) {
  const store = useDesignSessionStore();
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
              onClick={() => store.getState().madeDone(making.id, "read")}
              size="sm"
              variant="ghost"
            >
              <XIcon aria-hidden />
            </Button>
            <Button
              onClick={() => {
                // The failure is read, the box chosen, and its card opens under the Picture press.
                const session = store.getState();
                session.madeDone(making.id, "read");
                session.select({ kind: "nodes", screen: making.screen, nodes: [node] });
                again = { store, kind: making.kind };
                for (const heard of againHeard) heard();
              }}
              size="sm"
              variant="secondary"
            >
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
function AskerFace({ by }: { readonly by: MakingBox["by"] }) {
  if (by.kind === "person") return <PersonAvatar name={by.name} picture={null} size={20} />;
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
