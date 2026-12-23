/**
 * A file of one of the Mate's designs where a run card or a list names a file: the screen's or the
 * component's name with the design's sign, which opens it on the canvas; the folder opens the
 * design. Any other file, or Design off, stays as the host draws it.
 */
import { ShapesIcon } from "lucide-react";
import { useMemo, type ReactNode } from "react";

import { InlineButton } from "~/components/ui/button";

import { useDesignList } from "../panel/designData";
import { useDesignReveal } from "../panel/designReveal";
import { useDesignOn } from "../panel/useDesignOn";
import { designFileNamed } from "./turnDesigns.logic";
import { useTurnThread, type TurnThread } from "./turnThread";

export function DesignFileLink(props: {
  /** The file as it was written or listed: from the workspace's root or absolute. */
  readonly path: string;
  /** What stands for any other file. */
  readonly children: ReactNode;
}) {
  const thread = useTurnThread();
  if (!useDesignOn() || thread === null || !/(?:^|\/)design\//u.test(props.path)) {
    return props.children;
  }
  return <NamedDesignFile {...props} thread={thread} />;
}

function NamedDesignFile(props: {
  readonly thread: TurnThread;
  readonly path: string;
  readonly children: ReactNode;
}) {
  const list = useDesignList(props.thread.environmentId);
  const named = useMemo(
    () => (list.state === "known" ? designFileNamed(list.designs, props.path) : null),
    [list, props.path],
  );
  if (named === null) return props.children;
  return (
    <InlineButton
      onClick={(event) => {
        event.stopPropagation();
        useDesignReveal.getState().show({ design: named.design, file: named.file, lines: null });
      }}
      title={
        named.file === null
          ? `Open ${named.designName} in the Design tab`
          : `${named.name} in ${named.designName}: show it on the canvas`
      }
      tone="token"
    >
      <ShapesIcon aria-hidden="true" />
      {named.name}
    </InlineButton>
  );
}
