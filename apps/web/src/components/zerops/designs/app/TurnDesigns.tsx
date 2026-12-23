/**
 * What a turn drew, under its reply: for each of the Mate's designs it wrote or looked at, one quiet
 * row of its screens as they stand now, with the design's name. A press opens the Design tab on that
 * design with its first screen in view. Only for a person who draws designs (the Labs switch).
 */
import type { DesignText } from "@t3tools/shared/design/model";
import { screenWords } from "@t3tools/client-runtime/zerops/designLooks";
import { designFileKind } from "@t3tools/shared/design/format";
import { readMateFace } from "@t3tools/shared/mateFaces";
import {
  ChevronRightIcon,
  ComponentIcon,
  CopyPlusIcon,
  HammerIcon,
  SmartphoneIcon,
  TabletIcon,
} from "lucide-react";
import {
  createContext,
  memo,
  use,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";

import { DesignIcon } from "~/components/Icons";
import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { watchPainted } from "~/components/chat/wordsLanding";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";
import { useRightPanelStore } from "~/rightPanelStore";

import { useDesignList, useDesignSource } from "../panel/designData";
import { assetUrlOf, composeLibraryOf, designScreens } from "../panel/designFiles";
import type { DesignLibrary } from "../source";
import { useDesignReveal } from "../panel/designReveal";
import { useDesignOn } from "../panel/useDesignOn";
import { ScreenPicture } from "../panel/ScreenPicture";
import { touchesDesigns, type DrawnFile } from "./drawnFiles.logic";
import {
  SHEET_LINE_GAP,
  SHEET_GAP,
  designFolderOf,
  hasDrawing,
  laySheets,
  sheetsOf,
  turnDesigns,
  writtenSoFar,
  type DesignSheets,
  type TurnDesign,
} from "./turnDesigns.logic";
import { namedHover } from "../versions/namedInReply";
import { useDesignDoor } from "../people/useDesignDoor";
import { TurnAppServiceContext, useTurnThread, type TurnThread } from "./turnThread";
import { followUpsOf, type FollowUp } from "./turnFollowUps.logic";
import { tellShownPages } from "./shownPages";
import { pointingContext } from "../panel/designPointing";
import { useComposerHandleContext } from "~/composerHandleContext";

/**
 * The Mate's designs and their files as a flow gives them, where they are not read from the Mate
 * (a harness), as `TurnReport`'s `facts` and `files` are.
 */
export interface GivenDesigns {
  readonly designs: ReadonlyArray<{ readonly path: string; readonly name: string }>;
  readonly files: Readonly<Record<string, ReadonlyMap<string, DesignText>>>;
  /** Who is on which of a design's files now, by design. */
  readonly hands?: Readonly<Record<string, ReadonlyArray<SheetHand>>>;
}
const GivenDesignsContext = createContext<GivenDesigns | null>(null);

/** The Mate's designs as a flow gives them, else null: read them from the Mate. */
export const useGivenDesigns = () => use(GivenDesignsContext);

export function GivenDesignsProvider(props: {
  readonly value: GivenDesigns;
  readonly children: ReactNode;
}) {
  return <GivenDesignsContext value={props.value}>{props.children}</GivenDesignsContext>;
}

export function TurnDesigns(props: {
  readonly threadRef: TurnThread;
  readonly wrote: ReadonlyArray<string>;
  readonly looked: ReadonlyArray<string>;
  /** The paths a call is writing this moment: their screens are marked as being written. */
  readonly writing?: ReadonlyArray<string>;
  /** What the server saw the turn's agent draw, however it wrote it (`OutcomeModel.drew`). */
  readonly drew?: ReadonlyArray<DrawnFile>;
  /**
   * Its reply: each design's line offers what comes next (`followUpsOf`), but for the designs a
   * later turn drew in, by folder name, whose newest reply offers it.
   */
  readonly followUps?: ReadonlyArray<string>;
  /** Its turn: its line says as many pages as its sheets show (`shownPages`). */
  readonly turnKey?: string;
}) {
  if (!useDesignOn() || !touchesDesigns(props.wrote, props.looked, props.drew)) return null;
  return <TurnDesignRows {...props} />;
}

/** A step of the working card, as `writtenSoFar` reads it. */
type WorkingStep = Parameters<typeof writtenSoFar>[0][number];

/**
 * The working card's one row of screens: every screen the turn has written so far, each once in
 * the order first written, the one being written now marked. It stands at the card's foot, where
 * the reply's row takes its place as the turn ends; a write adds a tile to it, never a row.
 */
export const WorkingDesigns = memo(function WorkingDesigns(props: {
  readonly steps: ReadonlyArray<WorkingStep>;
  /** What the server saw the run's agent draw so far, however it wrote it. */
  readonly drew?: ReadonlyArray<DrawnFile>;
}) {
  const thread = useTurnThread();
  const on = useDesignOn();
  // Its steps are built anew on every event of the run: the row draws again only when what it
  // shows changed.
  const so = writtenSoFar(props.steps);
  const [shown, setShown] = useState(so);
  if (!samePaths(shown.wrote, so.wrote) || !samePaths(shown.writing, so.writing)) setShown(so);
  const drawn = on && thread !== null && touchesDesigns(shown.wrote, NO_PATHS, props.drew);
  if (!drawn || thread === null) return null;
  return (
    <div className="pt-3 pb-1 empty:hidden" data-working-designs="">
      <TurnDesigns
        looked={NO_PATHS}
        threadRef={thread}
        writing={shown.writing}
        wrote={shown.wrote}
        {...(props.drew === undefined ? {} : { drew: props.drew })}
      />
    </div>
  );
});

const NO_PATHS: ReadonlyArray<string> = [];

const samePaths = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) =>
  left.length === right.length && left.every((path, index) => path === right[index]);

function TurnDesignRows(props: {
  readonly threadRef: TurnThread;
  readonly wrote: ReadonlyArray<string>;
  readonly looked: ReadonlyArray<string>;
  readonly writing?: ReadonlyArray<string>;
  readonly drew?: ReadonlyArray<DrawnFile>;
  readonly followUps?: ReadonlyArray<string>;
  readonly turnKey?: string;
}) {
  const given = use(GivenDesignsContext);
  const list = useDesignList(props.threadRef.environmentId);
  const known = given?.designs ?? (list.state === "known" ? list.designs : null);
  const designs = useMemo(
    () =>
      known === null
        ? []
        : turnDesigns({
            designs: known,
            wrote: props.wrote,
            looked: props.looked,
            ...(props.writing === undefined ? {} : { writing: props.writing }),
            ...(props.drew === undefined ? {} : { drew: props.drew }),
          }),
    [known, props.looked, props.wrote, props.writing, props.drew],
  );
  if (designs.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-5" data-turn-designs>
      {designs.map((design) => (
        <DesignRow
          design={design}
          followUps={
            props.followUps !== undefined && !props.followUps.includes(designFolderOf(design.path))
          }
          guide={list.state === "known" ? list.guide : null}
          key={design.path}
          threadRef={props.threadRef}
          turnKey={props.turnKey}
          working={props.writing !== undefined}
        />
      ))}
    </div>
  );
}

function DesignRow({
  design,
  threadRef,
  followUps,
  guide,
  working,
  turnKey,
}: {
  readonly design: TurnDesign;
  readonly threadRef: TurnThread;
  readonly followUps: boolean;
  readonly guide: string | null;
  /** Its turn is still at work: the hands on its pages show, and nothing is offered next. */
  readonly working: boolean;
  readonly turnKey: string | undefined;
}) {
  const given = use(GivenDesignsContext);
  const source = useDesignSource(threadRef.environmentId, design.path);
  // On a colleague's Mate the design opens right there to look at; asking it for more is its own.
  const door = useDesignDoor(threadRef.environmentId);
  const composer = useComposerHandleContext();
  const service = use(TurnAppServiceContext);
  const files = given?.files[design.path] ?? source?.files ?? NO_FILES;
  const sheets = useMemo(() => sheetsOf(design, files), [design, files]);
  // Its turn's line says the pages these sheets show, once the design is read.
  const shown = files.size === 0 ? null : sheets.sheets.length;
  useEffect(() => {
    if (turnKey !== undefined && shown !== null) tellShownPages(turnKey, design.path, shown);
  }, [design.path, shown, turnKey]);
  const live = given?.hands?.[design.path] ?? source?.hands;
  const hands = useMemo(
    () =>
      !working || live === undefined
        ? NO_HANDS
        : live.flatMap((hand) =>
            hand.screen === null
              ? []
              : [{ id: hand.id, name: hand.name, face: hand.face, screen: hand.screen }],
          ),
    [live, working],
  );
  // Only the person using this Mate asks it for more, from the composer they send it with.
  const next =
    !followUps || working || door.kind !== "use"
      ? NO_FOLLOW_UPS
      : followUpsOf({ design, files, service }).map((follow) => ({
          kind: follow.kind,
          label: follow.label,
          onPress: () => {
            const handle = composer?.current ?? null;
            if (handle === null) return;
            handle.pointDesign(
              pointingContext({ ...follow.pointed, forMate: follow.ask.forMate }, guide),
              {},
            );
            handle.insertTextAtEnd(follow.ask.words, { ensureLeadingBoundary: true });
            handle.focusAtEnd();
          },
        }));
  return (
    <DesignSheetsView
      assets={source?.assets ?? NO_ASSETS}
      files={files}
      followUps={next}
      hands={hands}
      library={source?.library}
      name={design.name}
      path={design.path}
      pages={working ? undefined : design.screens.length}
      working={working}
      onMark={(file) =>
        namedHover
          .getState()
          .hover(file === null ? null : { design: design.path, file, lines: null })
      }
      onOpen={(file) => {
        useRightPanelStore.getState().openDesign(threadRef, design.path, design.name);
        useDesignReveal.getState().show({ design: design.path, file, lines: null });
      }}
      sheets={sheets}
      writing={design.writing}
    />
  );
}

const NO_FILES: ReadonlyMap<string, DesignText> = new Map();
/** What comes next as the line shows it: its sign, its words, and its press. */
type ShownFollowUp = Pick<FollowUp, "kind" | "label"> & { readonly onPress: () => void };
const NO_FOLLOW_UPS: ReadonlyArray<ShownFollowUp> = [];
const NO_ASSETS: ReadonlyMap<string, { readonly url: string }> = new Map();
const NO_HANDS: ReadonlyArray<SheetHand> = [];
const NONE_DRAWN: ReadonlySet<string> = new Set();
/** Where a design's working row stood as last painted, by design: its top in its list, and its sheets. */
const stoodAt = new Map<string, Stood>();
/** When a design's working row went, by design: its reply's row takes its place if it follows at once. */
const wentAt = new Map<string, number>();
/** A reply's row takes a working row's place only when it follows it at once, in ms. */
const HANDED_OVER_MS = 400;
/** The longest a reply's row is on its way to its place, whatever the card does, in ms. */
const HAND_OVER_MOST_MS = 1200;
/** How long a reply's row eases the rest of its way, in ms. */
const HAND_OVER_EASE_MS = 240;

interface Stood {
  /** Its top in its list's own terms (`listOf`), px. */
  readonly top: number;
  /** The pages it showed as sheets. */
  readonly files: ReadonlySet<string>;
}

/** Where the working row of `path` stood, if it went just now: its reply takes its place. */
function handedOver(path: string): Stood | null {
  const went = wentAt.get(path);
  const stood = stoodAt.get(path);
  return went === undefined || stood === undefined || performance.now() - went > HANDED_OVER_MS
    ? null
    : stood;
}

/** The conversation's list a row of the turn stands in: what scrolls with every row in it. */
function listOf(element: HTMLElement): HTMLElement | null {
  return element.closest<HTMLElement>("[data-timeline-root]")?.parentElement?.parentElement ?? null;
}

/** A strong ease-out over `HAND_OVER_EASE_MS`, from 0 to 1, at `elapsed` ms. */
function handOverEase(elapsed: number): number {
  const t = Math.min(1, Math.max(0, elapsed / HAND_OVER_EASE_MS));
  return 1 - (1 - t) ** 3;
}

/** A hand on a page while its turn works: whose face stands by the page's name. */
export interface SheetHand {
  readonly id: string;
  readonly name: string;
  /** Its face as HQ records it (`readMateFace`). */
  readonly face: string;
  /** The file it is on. */
  readonly screen: string | null;
}

/**
 * What a reply shows of one design: the pages its turn touched as sheets on the reply's own
 * ground, as they stand, in the canvas's order and at one scale (`laySheets`), each under its
 * picture's name; a press shows the page on the canvas. Under them one quiet line: the design's
 * name, the components the turn wrote, what it wrote that is gone, and what comes next. The row is
 * as tall while it is read, drawn and done, with one page as with twenty.
 */
export function DesignSheetsView(props: {
  readonly name: string;
  /** The design's folder: what ties a turn's working row to its reply's as the turn ends. */
  readonly path?: string | undefined;
  readonly sheets: DesignSheets;
  /**
   * How many pages the ended turn touched, which its row's height is said by before the design is
   * read (`laySheets`); absent while the turn works, and where that is not known before.
   */
  readonly pages?: number | undefined;
  /** Its turn is still at work: a page stands once there is something of it to show. */
  readonly working?: boolean;
  /** The pages being written this moment: a light passes over them. */
  readonly writing?: ReadonlyArray<string>;
  /** Who is on which page while the turn works. */
  readonly hands?: ReadonlyArray<SheetHand>;
  /** The design's files as they stand; empty while they are read. */
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: ReadonlyMap<string, { readonly url: string }>;
  /** Its library, whose components its screens may use. */
  readonly library?: DesignLibrary | null | undefined;
  /**
   * Shows this file on the canvas; null, the design itself. Absent: the sheets stand as pictures.
   */
  readonly onOpen?: ((file: string | null) => void) | undefined;
  /** The pointer rests on this page's sheet, or left it: the canvas beside it marks the page. */
  readonly onMark?: ((file: string | null) => void) | undefined;
  /** What comes next, at the line's end: each puts its ask in the composer. */
  readonly followUps?: ReadonlyArray<ShownFollowUp>;
}) {
  const open = props.onOpen;
  const { files, sheets } = props;
  const inputs = useMemo(() => designScreens(files), [files]);
  const assetUrl = useMemo(() => assetUrlOf(props.assets), [props.assets]);
  const library = useMemo(() => composeLibraryOf(props.library), [props.library]);
  const stage = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = stage.current;
    if (element === null) return;
    const measure = () => setRoom(element.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // Before the design is read a reply holds the room its pages will take, were they desktop
  // pages: one come back to never grows under the reader for want of a picture.
  // While the turn works a page stands as a sheet only once there is something of it to show:
  // it has a first piece, and its picture has drawn. Until then its picture is drawn out of
  // sight, and the working card's own line says who is on which page.
  const working = props.working === true;
  const [drawn, setDrawn] = useState<ReadonlySet<string>>(NONE_DRAWN);
  // An ended turn's pages are there as its reply is drawn; one that reaches it later (a subagent
  // still drawing after its turn's words) comes as a page at work does, once it has drawn.
  const [first, setFirst] = useState<ReadonlySet<string> | null>(null);
  if (first === null && !working && files.size > 0)
    setFirst(new Set(sheets.sheets.map((sheet) => sheet.file)));
  const waiting = useMemo(
    () =>
      new Set(
        sheets.sheets
          .filter(
            (sheet) => !drawn.has(sheet.file) && (working || first?.has(sheet.file) === false),
          )
          .map((sheet) => sheet.file),
      ),
    [drawn, first, sheets.sheets, working],
  );
  const coming = useMemo(
    () =>
      sheets.sheets.filter(
        (sheet) => waiting.has(sheet.file) && hasDrawing(files.get(sheet.file)?.text ?? ""),
      ),
    [files, sheets.sheets, waiting],
  );
  const standing = useMemo(
    () => sheets.sheets.filter((sheet) => !waiting.has(sheet.file)),
    [sheets.sheets, waiting],
  );
  const laid = useMemo(
    () =>
      room === null ? null : laySheets(files.size === 0 ? (props.pages ?? 0) : standing, room),
    [files.size, props.pages, room, standing],
  );
  const onDrawn = (file: string) =>
    setDrawn((before) => (before.has(file) ? before : new Set([...before, file])));
  // Its height glides only once it has stood: a reply drawn for the first time is there at once.
  const [stood, setStood] = useState(false);
  const known = laid !== null;
  useEffect(() => {
    if (known) setStood(true);
  }, [known]);
  const height = laid?.height ?? 0;
  const [heightBefore, setHeightBefore] = useState(height);
  if (heightBefore !== height) setHeightBefore(height);
  // The turn's end: the pages that stood under the working card are the reply's. The working row
  // says where they stood as last painted and which; the reply's row, mounted the same moment with
  // the same pictures (`keptFrames`), starts there and goes once to its place, the words coming in
  // above it. Its sheets that stood are not drawn in again.
  const root = useRef<HTMLDivElement>(null);
  const { path } = props;
  const [handed] = useState(() => (working || path === undefined ? null : handedOver(path)));
  useLayoutEffect(() => {
    const element = root.current;
    if (element === null || path === undefined || !working) return;
    const undo = watchPainted(element, () => {
      const list = listOf(element);
      if (list === null) return;
      stoodAt.set(path, {
        top: element.getBoundingClientRect().top - list.getBoundingClientRect().top,
        files: new Set(
          [...element.querySelectorAll<HTMLElement>("[data-sheet]")].flatMap(
            (sheet) => sheet.dataset.sheet ?? [],
          ),
        ),
      });
    });
    return () => {
      undo();
      wentAt.set(path, performance.now());
    };
  }, [path, working]);
  useLayoutEffect(() => {
    const element = root.current;
    if (element === null || path === undefined || handed === null) return;
    wentAt.delete(path);
    stoodAt.delete(path);
    const list = listOf(element);
    if (
      list === null ||
      prefersReducedMotion() ||
      typeof requestAnimationFrame !== "function" ||
      typeof ResizeObserver === "undefined"
    )
      return;
    // Where its row stands, in the list's own terms: what scrolls moves both.
    const placeOf = () =>
      element.getBoundingClientRect().top - applied - list.getBoundingClientRect().top;
    const stood = handed.top;
    let applied = 0;
    // Its place over where they stood: they go up with it, the rest of the way eased.
    let rose: { readonly by: number; readonly at: number } | null = null;
    // Its place under where they stood once nothing over it moves: they go down to it, eased.
    let fell: number | null = null;
    let frame = 0;
    let tick = 0;
    const began = performance.now();
    const mark = document.createElement("span");
    mark.style.cssText = "position:absolute;width:0;height:1px;visibility:hidden";
    element.append(mark);
    // The answer's words over it in its card: they come in where they have room, over the sheets.
    const words =
      element
        .closest("[data-answer-report]")
        ?.parentElement?.querySelector<HTMLElement>(":scope > [data-answer-words]") ?? null;
    const stop = () => {
      cancelAnimationFrame(frame);
      laidOut.disconnect();
      mark.remove();
      element.style.translate = "";
      if (words !== null) words.style.clipPath = "";
    };
    const step = () => {
      const now = performance.now();
      const place = placeOf();
      let off: number;
      if (place <= stood) {
        // Its place rises as the card over it eases shut, at the card's own pace: never timed
        // against it (a glide of its own dipped 3 to 16 px, running ahead of the card or behind).
        rose ??= { by: stood - place, at: now };
        off = Math.min(rose.by * (1 - handOverEase(now - rose.at)), stood - place);
      } else if (
        fell === null &&
        list.querySelector("[data-folding], [data-room-easing]") !== null
      ) {
        // Held where they stood while what is over it still moves: it may yet rise past them.
        off = stood - place;
      } else {
        fell ??= now;
        off = (stood - place) * (1 - handOverEase(now - fell));
      }
      applied = Math.abs(off) < 0.5 ? 0 : off;
      if ((applied === 0 && (rose !== null || fell !== null)) || now - began > HAND_OVER_MOST_MS) {
        stop();
        return;
      }
      element.style.translate = `0 ${String(applied)}px`;
      // Held over their place while a long answer came at once under a long history, the sheets
      // would stand on its last lines: what of the words is under the sheets' top is not drawn
      // yet, and comes in as the room opens (kept, they lay across the pages for 7 frames).
      if (words === null) return;
      const under =
        words.getBoundingClientRect().bottom - list.getBoundingClientRect().top - (place + applied);
      words.style.clipPath = under > 0 ? `inset(0 0 ${String(under)}px 0)` : "";
    };
    // Its place is read once the frame is laid out, after the card's step: read before it, the row
    // ran a step ahead and fell back that step. A mark resized each frame brings that reading (a
    // `ResizeObserver` hears after every frame callback and before the paint).
    const laidOut = new ResizeObserver(step);
    laidOut.observe(mark);
    const next = () => {
      tick += 1;
      mark.style.height = tick % 2 === 0 ? "1px" : "2px";
      frame = requestAnimationFrame(next);
    };
    frame = requestAnimationFrame(next);
    return stop;
  }, [handed, path]);
  const follows = props.followUps ?? NO_FOLLOW_UPS;
  const last = laid?.lines.at(-1)?.sheets.at(-1)?.file;
  return (
    <div
      className="@container relative flex min-w-0 flex-col gap-2.5"
      data-turn-design=""
      ref={root}
    >
      {coming.map((sheet) => (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute start-0 top-0 flex h-36 w-60 opacity-0"
          key={sheet.file}
        >
          <SheetPicture
            assetUrl={assetUrl}
            cut={false}
            design={inputs.page}
            library={library}
            onDrawn={() => onDrawn(sheet.file)}
            rest={0}
            text={files.get(sheet.file)?.text}
            title=""
            writing={false}
          />
        </span>
      ))}
      {/* As high as its pages need: a page that joins, and the turn's end, glide it there. */}
      <div
        className={cn(
          "flex min-w-0 flex-col overflow-hidden",
          stood && "transition-[height] duration-300 ease-out-strong motion-reduce:transition-none",
        )}
        ref={stage}
        // Taller at once, shorter by a glide: a row that grows would cut its own names for as
        // long as it glided, one that draws in only gives room back.
        style={{
          gap: SHEET_LINE_GAP,
          height,
          ...(height > heightBefore ? { transitionDuration: "0s" } : {}),
        }}
      >
        {files.size === 0
          ? null
          : laid?.lines.map((line, index) => (
              // A line is a place, not a page: keyed by its first page, every sheet in it was drawn
              // anew, and faded in again, when a page came before it.
              <div className="flex flex-none items-end" key={index} style={{ gap: SHEET_GAP }}>
                {line.sheets.map((sheet) => {
                  const text = files.get(sheet.file)?.text;
                  const { title } = sheet;
                  const Device = sheet.pair === "tablet" ? TabletIcon : SmartphoneIcon;
                  const writing = props.writing?.includes(sheet.file) === true;
                  const hand = props.hands?.find((each) => each.screen === sheet.file);
                  const face = hand === undefined ? undefined : readMateFace(hand.face);
                  // Past two lines the last sheet stands for the rest: it opens the design.
                  const rest = sheet.file === last ? laid.more : 0;
                  const picture = (
                    <SheetPicture
                      assetUrl={assetUrl}
                      cut={sheet.cut}
                      design={inputs.page}
                      library={library}
                      onDrawn={() => onDrawn(sheet.file)}
                      rest={rest}
                      text={text}
                      title={title}
                      writing={writing}
                    />
                  );
                  return (
                    <span
                      className={cn(
                        "flex flex-none flex-col gap-1.5",
                        handed?.files.has(sheet.file) === true ? null : "animate-zerops-appear",
                      )}
                      data-sheet={sheet.file}
                      key={sheet.file}
                      style={{ width: sheet.room }}
                    >
                      <span
                        className="flex flex-none"
                        style={{ width: sheet.width, height: sheet.height }}
                      >
                        {open ? (
                          <Button
                            aria-label={
                              rest > 0
                                ? `${String(rest + 1)} more pages: open ${props.name}`
                                : `${title}${writing ? ", being drawn" : ""}: show it on the canvas`
                            }
                            className="min-w-0 flex-1"
                            onBlur={() => props.onMark?.(null)}
                            onClick={() => open(rest > 0 ? null : sheet.file)}
                            onFocus={() => props.onMark?.(sheet.file)}
                            onPointerEnter={() => props.onMark?.(sheet.file)}
                            onPointerLeave={() => props.onMark?.(null)}
                            variant="bare"
                          >
                            {picture}
                          </Button>
                        ) : (
                          picture
                        )}
                      </span>
                      <span className="flex h-5 min-w-0 items-center gap-1">
                        {hand === undefined ? null : (
                          <Tooltip>
                            <TooltipTrigger
                              render={<span className="flex flex-none animate-zerops-appear" />}
                            >
                              <MateFace
                                shape={face?.shape}
                                size={16}
                                state="working"
                                tint={face?.tint ?? "sky"}
                              />
                            </TooltipTrigger>
                            <TooltipPopup>{hand.name} is drawing it</TooltipPopup>
                          </Tooltip>
                        )}
                        {/* A desktop page's phone page is named as that page, under its device's sign:
                            the canvas's own words for the pair. */}
                        {sheet.pair === null || rest > 0 ? null : (
                          <Device
                            aria-label={sheet.pair === "tablet" ? "Tablet page" : "Phone page"}
                            className="size-3 flex-none text-muted-foreground"
                          />
                        )}
                        <Text className="min-w-0" truncate variant="meta">
                          {rest > 0 ? `${String(rest + 1)} more` : title}
                        </Text>
                        {/* What the turn did to it, where its run says: a new page in the ink of
                            news, a changed one in the same seat and size, quietly. */}
                        {rest > 0 || sheet.how === null ? null : sheet.how === "added" ? (
                          <Badge tone="info">New</Badge>
                        ) : (
                          <Text className="flex-none px-2" variant="label">
                            Changed
                          </Text>
                        )}
                      </span>
                    </span>
                  );
                })}
              </div>
            ))}
      </div>
      {/* What the turn drew that is no longer there stands with the pages, struck: never beside
          the design's name, where it read as a second design. */}
      {sheets.gone.length === 0 ? null : (
        <div className="flex min-w-0 flex-wrap gap-x-3">
          {sheets.gone.map((file) => (
            <Text key={file} variant="meta">
              <span className="sr-only">No longer there: </span>
              <s>{designFileKind(file) === "part" ? partName(file) : screenWords(file)}</s>
            </Text>
          ))}
        </div>
      )}
      {/* Beside each other where the column is wide; in a narrow one what comes next stands under
          the names, on their edge. */}
      <div className="flex min-w-0 flex-col gap-1 @lg:flex-row @lg:items-center @lg:gap-3">
        <div className="flex min-h-6 min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {open ? (
            <InlineButton
              className="min-w-0"
              onClick={() => open(null)}
              title={`Open ${props.name} in the Design tab`}
              tone="plain"
            >
              {/* Apart from the name as a file chip's sign stands: 0.33em with the press's own gap. */}
              <DesignIcon aria-hidden="true" className="me-[0.2em] shrink-0" />
              <span className="truncate">{props.name}</span>
              {/* A place: the text's own ink and the way in after it. What comes next is quieter. */}
              <ChevronRightIcon aria-hidden="true" className="shrink-0 text-muted-foreground" />
            </InlineButton>
          ) : (
            <Text className="min-w-0" truncate variant="meta">
              {props.name}
            </Text>
          )}
          {sheets.parts.map((file) => (
            <InlineButton
              disabled={open === undefined}
              key={file}
              onClick={() => open?.(file)}
              title={`${partName(file)}, a component of ${props.name}: show it on the canvas`}
              tone="muted"
            >
              <ComponentIcon aria-hidden="true" className="me-[0.2em] shrink-0" />
              {partName(file)}
            </InlineButton>
          ))}
        </div>
        {follows.length === 0 ? null : (
          <span
            className="-mx-2 flex min-w-0 flex-wrap items-center @lg:ms-auto @lg:flex-none"
            data-design-follow-ups=""
          >
            {follows.map((follow) => (
              <Button key={follow.label} onClick={follow.onPress} size="xs" variant="ghost-aside">
                {follow.kind === "versions" ? (
                  <CopyPlusIcon aria-hidden="true" />
                ) : follow.kind === "phone" ? (
                  <SmartphoneIcon aria-hidden="true" />
                ) : (
                  <HammerIcon aria-hidden="true" />
                )}
                {follow.label}
              </Button>
            ))}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * A sheet's picture in its frame: the page as it stands, the kit's waiting ground until it has
 * drawn (a picture on its way, never an empty page), a light passing over it while it is written,
 * and the count of the pages it stands for where it is the last of many.
 */
function SheetPicture(props: {
  readonly text: string | undefined;
  readonly title: string;
  readonly cut: boolean;
  readonly writing: boolean;
  readonly rest: number;
  readonly design: ComponentProps<typeof ScreenPicture>["design"];
  readonly library: ComponentProps<typeof ScreenPicture>["library"];
  readonly assetUrl: ComponentProps<typeof ScreenPicture>["assetUrl"];
  /** Its picture shows. */
  readonly onDrawn: () => void;
}) {
  const [drawn, setDrawn] = useState(false);
  return (
    <PictureFrame className="size-full" size="control" waiting={!drawn}>
      {props.text === undefined ? null : (
        <ScreenPicture
          assetUrl={props.assetUrl}
          className="size-full"
          design={props.design}
          eager
          fadesFoot
          fromTop
          library={props.library}
          onDrawn={() => {
            setDrawn(true);
            props.onDrawn();
          }}
          text={props.text}
          title={props.title}
        />
      )}
      {props.writing && drawn ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 animate-skeleton bg-linear-to-r from-transparent via-background/45 to-transparent motion-reduce:hidden"
        />
      ) : null}
      {props.rest === 0 ? null : (
        <span className="absolute inset-0 grid place-items-center bg-background/80">
          <Text variant="heading">+{props.rest + 1}</Text>
        </span>
      )}
    </PictureFrame>
  );
}

/** A component's name, by its file: `parts/button.html` is "button". */
const partName = (file: string): string => file.replace(/^parts\//u, "").replace(/\.html?$/u, "");
