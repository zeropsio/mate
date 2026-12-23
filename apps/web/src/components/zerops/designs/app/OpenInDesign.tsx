/**
 * The Files tab's way to a design: a file of one of the Mate's designs (a screen, a component, the
 * design's own files) opens on its canvas, the screen in view: to use on the person's own Mate, to
 * look at on a colleague's (`designDoor`). Any other file has none.
 */
import { useMemo } from "react";

import { DesignIcon } from "~/components/Icons";
import { Button } from "~/components/ui/button";
import { useDesignList } from "../panel/designData";
import { useDesignReveal } from "../panel/designReveal";
import { useDesignOn } from "../panel/useDesignOn";
import { designFileNamed } from "./turnDesigns.logic";
import type { TurnThread } from "./turnThread";

export function OpenInDesign(props: {
  /** The file as the tab reads it: absolute. */
  readonly path: string;
  readonly threadRef: TurnThread;
}) {
  const opens = useDesignOn();
  if (!opens || !/(?:^|\/)design\//u.test(props.path)) return null;
  return <OpenNamedDesign {...props} />;
}

function OpenNamedDesign(props: { readonly path: string; readonly threadRef: TurnThread }) {
  const list = useDesignList(props.threadRef.environmentId);
  const named = useMemo(
    () => (list.state === "known" ? designFileNamed(list.designs, props.path) : null),
    [list, props.path],
  );
  if (named === null) return null;
  return (
    <Button
      // The conversation's door opens the tab where the design opens (`useDesignTabs`).
      onClick={() => {
        useDesignReveal.getState().show({
          design: named.design,
          file: named.file?.endsWith(".html") === true ? named.file : null,
          lines: null,
        });
      }}
      size="sm"
      variant="ghost"
    >
      <DesignIcon aria-hidden="true" />
      Open in Design
    </Button>
  );
}
