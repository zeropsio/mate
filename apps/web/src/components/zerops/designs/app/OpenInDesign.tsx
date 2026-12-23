/**
 * The Files tab's way to a design: a file of one of the Mate's designs (a screen, a component, the
 * design's own files) opens on its canvas, the screen in view, where the design opens for the
 * person (`useDesignOpens`: here, or in their own Mate of the project). Any other file has none.
 */
import { ShapesIcon } from "lucide-react";
import { useMemo } from "react";

import { Button } from "~/components/ui/button";
import { useDesignList } from "../panel/designData";
import { useDesignReveal } from "../panel/designReveal";
import { useDesignOpens } from "../people/useDesignDoor";
import { designFileNamed } from "./turnDesigns.logic";
import type { TurnThread } from "./turnThread";

export function OpenInDesign(props: {
  /** The file as the tab reads it: absolute. */
  readonly path: string;
  readonly threadRef: TurnThread;
}) {
  const opens = useDesignOpens(props.threadRef.environmentId);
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
      <ShapesIcon aria-hidden="true" />
      Open in Design
    </Button>
  );
}
