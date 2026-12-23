/**
 * The pages of the Mate's designs a step of a working card drew, under its line: small sheets at
 * the size a step's picture has, each a press that shows its page on the canvas. A page stands
 * with one step of the card at a time (`stepPages`), and a light passes over it while it is
 * written. Once the turn has ended the reply has the pages, and its steps are their lines alone.
 */
import { createContext, use, useMemo, useState } from "react";

import { InSlotContext } from "~/components/chat/runCardContext";
import { Button } from "~/components/ui/button";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";
import { useRightPanelStore } from "~/rightPanelStore";

import { useDesignList, useDesignSource } from "../panel/designData";
import { assetUrlOf, composeLibraryOf, designScreens } from "../panel/designFiles";
import { useDesignReveal } from "../panel/designReveal";
import { namedHover } from "../versions/namedInReply";
import { SheetPicture, useGivenDesigns } from "./TurnDesigns";
import { DesignBesideContext } from "./designBeside";
import { NO_STEP_PAGES, type StepPages } from "./stepPages.logic";
import { designFileNamed, hasDrawing, screenTitleOf, sheetShapeOf } from "./turnDesigns.logic";
import { useTurnThread, type TurnThread } from "./turnThread";

/** Which steps of the card around hold which pages now; none in a card whose turn has ended. */
export const StepPagesContext = createContext<StepPages>(NO_STEP_PAGES);

/** The most pages one line shows as sheets. */
const MOST_SHEETS = 4;
/** A step's picture is this high, as the kit's other step pictures are. */
const STEP_SHEET_HEIGHT = 80;

export function StepDrawn({
  step,
}: {
  readonly step: { readonly entries: ReadonlyArray<{ readonly id: string }> };
}) {
  const pages = use(StepPagesContext);
  const paths = useMemo(
    () => step.entries.flatMap((entry) => pages.holds.get(entry.id) ?? []),
    [pages, step.entries],
  );
  const thread = useTurnThread();
  if (thread === null || paths.length === 0) return null;
  return <StepSheets over={pages.over} paths={paths} thread={thread} writing={pages.writing} />;
}

function StepSheets(props: {
  readonly paths: ReadonlyArray<string>;
  readonly thread: TurnThread;
  readonly writing: ReadonlySet<string>;
  readonly over: boolean;
}) {
  const given = useGivenDesigns();
  const list = useDesignList(props.thread.environmentId);
  const known = given?.designs ?? (list.state === "known" ? list.designs : null);
  const named = useMemo(
    () =>
      known === null
        ? []
        : props.paths.flatMap((path) => {
            const file = designFileNamed(known, path);
            return file === null || file.file === null ? [] : [{ path, ...file, file: file.file }];
          }),
    [known, props.paths],
  );
  // A line that folds many writes shows its newest pages and says how many more it holds: a
  // step's pictures are one line of the log, never a wall of them.
  const shown = named.slice(-MOST_SHEETS);
  const designs = [...new Set(shown.map((each) => each.design))];
  if (designs.length === 0) return null;
  return (
    <span className="flex min-w-0 flex-wrap items-end gap-1.5 empty:hidden" data-step-drawn="">
      {designs.map((design) => (
        <DesignStepSheets
          design={design}
          key={design}
          over={props.over}
          pages={shown.filter((each) => each.design === design)}
          thread={props.thread}
          writing={props.writing}
        />
      ))}
      {named.length > shown.length ? (
        <Text className="ps-1" variant="meta">
          and {named.length - shown.length} more
        </Text>
      ) : null}
    </span>
  );
}

function DesignStepSheets(props: {
  readonly design: string;
  readonly pages: ReadonlyArray<{
    readonly path: string;
    readonly file: string;
    readonly designName: string;
  }>;
  readonly thread: TurnThread;
  readonly writing: ReadonlySet<string>;
  /** Its turn has ended: the sheets keep their room, their pictures are the reply's. */
  readonly over: boolean;
}) {
  const given = useGivenDesigns();
  const source = useDesignSource(props.thread.environmentId, props.design);
  const files = given?.files[props.design] ?? source?.files;
  const inputs = useMemo(() => (files === undefined ? null : designScreens(files)), [files]);
  const assetUrl = useMemo(() => assetUrlOf(source?.assets ?? new Map()), [source?.assets]);
  const library = useMemo(() => composeLibraryOf(source?.library), [source?.library]);
  // Who is on which page now, as the canvas's cursors say: a helper's write names no file.
  const hands = given?.hands?.[props.design] ?? source?.hands;
  // Open beside the conversation, the canvas is where the drawing is watched: the step's line
  // names the page, and its picture would be the same page a second time.
  const beside = use(DesignBesideContext) === props.design;
  // In the working row a sheet is there from its line's first moment or not at all: what the Mate
  // does now never grows under the eye. A new page's first write shows as it lands in the log.
  const inSlot = use(InSlotContext);
  const drawn = (file: string) => hasDrawing(files?.get(file)?.text ?? "");
  const [atFirst] = useState(() => props.pages.flatMap(({ file }) => (drawn(file) ? [file] : [])));
  if (files === undefined || inputs === null || beside) return null;
  return props.pages.map((page) => {
    const text = files.get(page.file)?.text;
    // A page with nothing in it yet is no picture: its step's line says it is being written.
    if (text === undefined || !drawn(page.file)) return null;
    if (inSlot && !atFirst.includes(page.file)) return null;
    const shape = sheetShapeOf(text, page.file);
    const title = screenTitleOf(files, page.file);
    const place = { design: props.design, file: page.file, lines: null };
    const size = {
      height: STEP_SHEET_HEIGHT,
      width: Math.round((STEP_SHEET_HEIGHT * shape.width) / shape.height),
    };
    if (props.over)
      return (
        <span aria-hidden="true" className="mt-2 flex flex-none" key={page.file} style={size}>
          <PictureFrame className="size-full" size="control" waiting />
        </span>
      );
    return (
      <Button
        aria-label={`${title}: show it on the canvas`}
        className="mt-2 flex flex-none"
        data-step-sheet={page.file}
        key={page.file}
        onBlur={() => namedHover.getState().hover(null)}
        onClick={(event) => {
          event.stopPropagation();
          useRightPanelStore.getState().openDesign(props.thread, props.design, page.designName);
          useDesignReveal.getState().show(place);
        }}
        onFocus={() => namedHover.getState().hover(place)}
        onPointerEnter={() => namedHover.getState().hover(place)}
        onPointerLeave={() => namedHover.getState().hover(null)}
        style={size}
        variant="bare"
      >
        <SheetPicture
          assetUrl={assetUrl}
          cut={shape.cut}
          design={inputs.page}
          library={library}
          onDrawn={noop}
          rest={0}
          text={text}
          title={title}
          writing={
            props.writing.has(page.path) ||
            hands?.some((hand) => hand.screen === page.file) === true
          }
        />
      </Button>
    );
  });
}

const noop = () => undefined;
