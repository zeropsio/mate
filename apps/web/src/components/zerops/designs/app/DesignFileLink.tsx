/**
 * A file of one of the Mate's designs where a reply's words, a run card or a list names it: the
 * page's or the component's name is the press, the design's sign before it, on the quiet ground a
 * name in a sentence stands on. Pressed, it shows on the canvas (the element on its line, where the
 * link names one); under the pointer the canvas beside marks it. The Mate's own words for it (a
 * link's label) stand as the name; where the words before it end on its name already, the sign
 * alone. The folder opens the design. Any other file stays as the host draws it.
 */
import { designFileKind } from "@t3tools/shared/design/format";
import { useLayoutEffect, useMemo, type ReactNode } from "react";

import { DesignIcon } from "~/components/Icons";
import { InlineButton } from "~/components/ui/button";

import { useDesignFiles, useDesignList } from "../panel/designData";
import { useDesignReveal } from "../panel/designReveal";
import { namedHover } from "../versions/namedInReply";
import { useSaidFold } from "./saidFold";
import { useGivenDesigns } from "./TurnDesigns";
import { designFileNamed, endsOnName, saidCut, screenTitleOf } from "./turnDesigns.logic";
import { useTurnThread, type TurnThread } from "./turnThread";

export function DesignFileLink(props: {
  /** The file as it was written or listed: from the workspace's root or absolute. */
  readonly path: string;
  /** What stands for any other file. */
  readonly children: ReactNode;
  /** The words it follows in its sentence: where they end on its name, it is the sign alone. */
  readonly saidBefore?: string;
  /** The Mate's own words for it, a link's label: they stand as its name. */
  readonly words?: ReactNode;
  /** The line of the file the link names: the element that starts there shows. */
  readonly line?: number | undefined;
  /**
   * What stands while its design is read and where the design no longer holds the file, in place
   * of `words`: a path in code after the page's name says nothing then (`null`), never the file's
   * name, which stood for a second on a reload and went. Absent: `words`, else `children`.
   */
  readonly unknown?: ReactNode;
}) {
  const thread = useTurnThread();
  if (thread === null || !/(?:^|\/)design\//u.test(props.path)) {
    return props.children;
  }
  return <NamedDesignFile {...props} thread={thread} />;
}

function NamedDesignFile(props: {
  readonly thread: TurnThread;
  readonly path: string;
  readonly children: ReactNode;
  readonly saidBefore?: string;
  readonly words?: ReactNode;
  readonly line?: number | undefined;
  readonly unknown?: ReactNode;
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
  const quiet = "unknown" in props ? props.unknown : (props.words ?? props.children);
  // Not known yet whether it names a page that stands: nothing that will go again.
  if (known === null) return quiet;
  if (named === null) return props.children;
  if (named.file !== null && files.size === 0) return quiet;
  // A file the design no longer holds (a version that was not kept) is its words, no press: a
  // chip that looked pressable and did nothing said the page was still there.
  if (named.file !== null && !files.has(named.file)) return quiet;
  return <DesignChip files={files} link={props} named={named} />;
}

/** The chip of a file known to be a design's: its hooks stand only once the design is known. */
function DesignChip({
  files,
  link,
  named,
}: {
  readonly files: Parameters<typeof screenTitleOf>[0];
  readonly link: Omit<Parameters<typeof DesignFileLink>[0], "children">;
  readonly named: NonNullable<ReturnType<typeof designFileNamed>>;
}) {
  const name =
    named.file !== null && designFileKind(named.file) === "screen"
      ? screenTitleOf(files, named.file)
      : named.name;
  // The words before it in its sentence: handed over by its paragraph (`saidFold`), which then
  // lets the chip take the name out of them, or read from the source where it stands elsewhere.
  const fold = useSaidFold();
  const before = fold?.before ?? link.saidBefore;
  const ends = link.words === undefined && before !== undefined && endsOnName(before, name);
  const cut = ends && fold !== null ? saidCut(fold.before, name) : null;
  useLayoutEffect(() => {
    fold?.keep(cut ?? fold.before.length);
  }, [cut, fold]);
  // Said and not folded (no paragraph handed the words over, or the name is said another way):
  // the sign alone follows the name.
  const said = ends && cut === null;
  const place = {
    design: named.design,
    file: named.file,
    lines:
      link.line === undefined || named.file === null ? null : ([link.line, link.line] as const),
  };
  return (
    <InlineButton
      {...(said ? { "aria-label": `Show ${name} on the canvas`, className: "align-middle" } : {})}
      onBlur={() => namedHover.getState().hover(null)}
      onClick={(event) => {
        event.stopPropagation();
        useDesignReveal.getState().show(place);
      }}
      onFocus={() => namedHover.getState().hover(place)}
      onPointerEnter={() => namedHover.getState().hover(place)}
      onPointerLeave={() => namedHover.getState().hover(null)}
      title={
        named.file === null
          ? `Open ${named.designName} in the Design tab`
          : `${name} in ${named.designName}: show it on the canvas`
      }
      // After its name said in plain words the sign stands alone, on no ground: a sign in a box
      // read as a picture that did not load.
      tone={said ? "muted" : "token"}
    >
      {/* Apart from its name as a file chip's sign stands (0.33em). The sign and its name are one
          word: no line breaks between them (U+2060). */}
      <DesignIcon aria-hidden="true" className={said ? "size-[1em]" : "me-[0.33em]"} />
      {said ? null : "\u2060"}
      {said ? null : (link.words ?? name)}
    </InlineButton>
  );
}
