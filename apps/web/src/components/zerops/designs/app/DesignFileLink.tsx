/**
 * A file of one of the Mate's designs where a run card, a reply's words or a list names a file: the
 * screen's or the component's name with the design's sign, which opens it on the canvas; the folder
 * opens the design. Where the words before it end on that name, the quiet sign alone. Any other file, or
 * Design off, stays as the host draws it.
 */
import { designFileKind } from "@t3tools/shared/design/format";
import { ShapesIcon } from "lucide-react";
import { useMemo, type ReactNode } from "react";

import { InlineButton } from "~/components/ui/button";

import { useDesignFiles, useDesignList } from "../panel/designData";
import { useDesignReveal } from "../panel/designReveal";
import { useDesignOpens } from "../people/useDesignDoor";
import { useGivenDesigns } from "./TurnDesigns";
import { designFileNamed, endsOnName, screenTitleOf } from "./turnDesigns.logic";
import { useTurnThread, type TurnThread } from "./turnThread";

export function DesignFileLink(props: {
  /** The file as it was written or listed: from the workspace's root or absolute. */
  readonly path: string;
  /** What stands for any other file. */
  readonly children: ReactNode;
  /** The words it follows in its sentence: where they end on its name, it is the sign alone. */
  readonly saidBefore?: string;
}) {
  const thread = useTurnThread();
  const opens = useDesignOpens(thread?.environmentId ?? null);
  if (!opens || thread === null || !/(?:^|\/)design\//u.test(props.path)) {
    return props.children;
  }
  return <NamedDesignFile {...props} thread={thread} />;
}

function NamedDesignFile(props: {
  readonly thread: TurnThread;
  readonly path: string;
  readonly children: ReactNode;
  readonly saidBefore?: string;
}) {
  const given = useGivenDesigns();
  const list = useDesignList(props.thread.environmentId);
  const known = given?.designs ?? (list.state === "known" ? list.designs : null);
  const named = useMemo(
    () => (known === null ? null : designFileNamed(known, props.path)),
    [known, props.path],
  );
  // A screen says its own title, as the design's row and the canvas do.
  const read = useDesignFiles(
    props.thread.environmentId,
    given === null ? (named?.design ?? null) : null,
  );
  const files = (named === null ? undefined : given?.files[named.design]) ?? read;
  if (named === null) return props.children;
  const name =
    named.file !== null && designFileKind(named.file) === "screen"
      ? screenTitleOf(files, named.file)
      : named.name;
  const said = props.saidBefore !== undefined && endsOnName(props.saidBefore, name);
  return (
    <InlineButton
      {...(said ? { "aria-label": `Show ${name} on the canvas` } : {})}
      onClick={(event) => {
        event.stopPropagation();
        useDesignReveal.getState().show({ design: named.design, file: named.file, lines: null });
      }}
      title={
        named.file === null
          ? `Open ${named.designName} in the Design tab`
          : `${name} in ${named.designName}: show it on the canvas`
      }
      tone={said ? "muted" : "token"}
    >
      {/* Apart from its name as a file chip's sign stands (0.33em). */}
      <ShapesIcon
        aria-hidden="true"
        className={said ? "inline size-[1em] align-[-0.14em]" : "me-[0.33em]"}
      />
      {said ? null : name}
    </InlineButton>
  );
}
