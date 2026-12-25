/**
 * What a turn drew, under its reply: for each of the Mate's designs it wrote or looked at, one quiet
 * row of its screens as they stand now, with the design's name. A press opens the Design tab on that
 * design with its first screen in view.
 */
import type { DesignText } from "@t3tools/shared/design/model";
import { partWords } from "@t3tools/shared/design/naming";
import { THEME_FILE, versionOfFile } from "@t3tools/shared/design/format";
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
import { afterPaint } from "~/lib/afterPaint";
import { useRightPanelStore } from "~/rightPanelStore";

import { useDesignList, useDesignSource } from "../panel/designData";
import { assetUrlOf, composeLibraryOf, designScreens } from "../panel/designFiles";
import type { DesignLibrary } from "../source";
import { useDesignReveal } from "../panel/designReveal";
import { ScreenPicture } from "../panel/ScreenPicture";
import { touchesDesigns, type DrawnFile } from "./drawnFiles.logic";
import {
  SHEET_LINE_GAP,
  SHEET_GAP,
  designFolderOf,
  noLongerThere,
  partShownAt,
  hasDrawing,
  laySheets,
  sheetsGuessed,
  sheetsOf,
  turnDesignRows,
  type DesignSheets,
  type TurnDesign,
} from "./turnDesigns.logic";
import { namedHover } from "../versions/namedInReply";
import { useDesignDoor } from "../people/useDesignDoor";
import { TurnAppServiceContext, type TurnThread } from "./turnThread";
import { keptOf } from "./pagesThen.logic";
import { usePagesThen, type GivenHistory } from "./usePagesThen";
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
  /** Each design's saved history, where a flow plays one. */
  readonly history?: Readonly<Record<string, GivenHistory>>;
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
  /** What the server saw the turn's agent draw, however it wrote it (`OutcomeModel.drew`). */
  readonly drew?: ReadonlyArray<DrawnFile>;
  /**
   * Its reply: each design's line offers what comes next (`followUpsOf`), but for the designs a
   * later turn drew in, by folder name, whose newest reply offers it.
   */
  readonly followUps?: ReadonlyArray<string>;
  /** Its turn: its line says as many pages as its sheets show (`shownPages`). */
  readonly turnKey?: string;
  /** When its turn ended: the pages are shown as it left them (`usePagesThen`). */
  readonly endedAt?: string;
}) {
  if (!touchesDesigns(props.wrote, props.looked, props.drew)) return null;
  return <TurnDesignRows {...props} />;
}

function TurnDesignRows(props: {
  readonly threadRef: TurnThread;
  readonly wrote: ReadonlyArray<string>;
  readonly looked: ReadonlyArray<string>;
  readonly drew?: ReadonlyArray<DrawnFile>;
  readonly followUps?: ReadonlyArray<string>;
  readonly turnKey?: string;
  readonly endedAt?: string;
}) {
  const given = use(GivenDesignsContext);
  const list = useDesignList(props.threadRef.environmentId);
  // Before the Mate's designs are read, each holds the room its pages will take, by what the
  // outcome says it drew: the reply never grows under its reader when the list comes.
  const { designs, ahead } = useMemo(
    () =>
      turnDesignRows({
        list:
          given !== null
            ? { state: "known", designs: given.designs }
            : list.state === "known"
              ? { state: "known", designs: list.designs }
              : // A Mate away whose designs HQ holds none of will not list them soon.
                { state: list.state === "reading" && list.saved !== "none" ? "reading" : "failed" },
        wrote: props.wrote,
        looked: props.looked,
        ...(props.drew === undefined ? {} : { drew: props.drew }),
      }),
    [given, list, props.looked, props.wrote, props.drew],
  );
  if (designs.length === 0 && ahead.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-5" data-turn-designs>
      {ahead.map((design) => (
        <DesignSheetsView
          assets={NO_ASSETS}
          files={NO_FILES}
          key={design.folder}
          name=""
          pages={design.pages}
          sheets={NO_SHEETS}
        />
      ))}
      {designs.map((design) => (
        <DesignRow
          design={design}
          followUps={
            props.followUps !== undefined && !props.followUps.includes(designFolderOf(design.path))
          }
          guide={list.state === "known" ? list.guide : null}
          // By folder, as the room held before the list came: the same row, unless two share it.
          key={
            designs.some(
              (other) =>
                other !== design && designFolderOf(other.path) === designFolderOf(design.path),
            )
              ? design.path
              : designFolderOf(design.path)
          }
          threadRef={props.threadRef}
          turnKey={props.turnKey}
          endedAt={props.endedAt}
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
  turnKey,
  endedAt,
}: {
  readonly design: TurnDesign;
  readonly threadRef: TurnThread;
  readonly followUps: boolean;
  readonly guide: string | null;
  readonly turnKey: string | undefined;
  readonly endedAt: string | undefined;
}) {
  const given = use(GivenDesignsContext);
  const source = useDesignSource(threadRef.environmentId, design.path);
  // On a colleague's Mate the design opens right there to look at; asking it for more is its own.
  const door = useDesignDoor(threadRef.environmentId);
  const composer = useComposerHandleContext();
  const service = use(TurnAppServiceContext);
  const files = given?.files[design.path] ?? source?.files ?? NO_FILES;
  // The pages as the turn left them, where something saved since changed them: from the design's
  // history, never today's page under the words of then.
  const drawn = useMemo(
    () => [...design.screens, ...design.parts, ...(design.theme ? [THEME_FILE] : [])],
    [design],
  );
  // The pages its sheets will show, before its files are read: those the turn did not take away.
  // A design its Mate sends in a form not read here (`behind`) does not come before the Mate is
  // updated: like a list that never comes, it holds no room, its name alone.
  const behind = source?.state === "behind";
  const standingPages = useMemo(
    () => (behind ? NO_PAGES : design.screens.filter((file) => !design.removed.includes(file))),
    [behind, design],
  );
  const { pages, names } = usePagesThen({
    environmentId: threadRef.environmentId,
    path: design.path,
    endedAt,
    files: drawn,
    stand: files,
    savedAt:
      given === null && source?.lastSave === undefined ? undefined : (source?.lastSave?.at ?? null),
    given: given?.history?.[design.path],
  });
  const showing =
    files.size === 0 || pages.kind === "reading"
      ? NO_FILES
      : pages.kind === "then"
        ? pages.files
        : files;
  const sheets = useMemo(() => sheetsOf(design, showing), [design, showing]);
  // A version of then that is the page today was kept: keeping one makes it the page.
  const kept = useMemo(() => {
    if (pages.kind !== "then") return null;
    const versions = sheets.sheets.flatMap(({ file }) => {
      const base = versionOfFile(file)?.base;
      return base === undefined ? [] : [{ file, base, text: showing.get(file)?.text ?? "" }];
    });
    const base = versions[0]?.base;
    if (base === undefined || versions.some((each) => each.base !== base)) return null;
    return keptOf({
      versions: new Map(versions.map(({ file, text }) => [file, text])),
      page: files.get(base)?.text ?? null,
    });
  }, [files, pages.kind, sheets.sheets, showing]);
  const goneSaid = useMemo(
    () => noLongerThere({ gone: sheets.gone, nameOf: (file) => names.get(file) }),
    [names, sheets.gone],
  );
  // Where a sheet's press goes: its page as it stands, the page a kept version became, nowhere
  // for one that is gone.
  const goesTo = (file: string): string | null =>
    files.has(file) ? file : file === kept ? (versionOfFile(file)?.base ?? null) : null;
  // Its turn's line says the pages these sheets show, once the design is read.
  const shown = showing.size === 0 ? null : sheets.sheets.length;
  useEffect(() => {
    if (turnKey !== undefined && shown !== null) tellShownPages(turnKey, design.path, shown);
  }, [design.path, shown, turnKey]);
  // Only the person using this Mate asks it for more, from the composer they send it with.
  const next =
    !followUps || door.kind !== "use"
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
      assets={(pages.kind === "then" ? pages.assets : null) ?? source?.assets ?? NO_ASSETS}
      files={showing}
      followUps={next}
      gone={goneSaid}
      kept={kept}
      // Changed since with no saved state of then: the pages are today's, and nothing says New.
      saysHow={pages.kind !== "lost"}
      goesTo={goesTo}
      library={source?.library}
      name={design.name}
      pages={standingPages}
      onMark={(file) =>
        namedHover
          .getState()
          .hover(file === null ? null : { design: design.path, file, lines: null })
      }
      onOpen={(file) => {
        useRightPanelStore.getState().openDesign(threadRef, design.path, design.name);
        // A component the turn wrote shows where its page uses it, with the words it has there.
        const use =
          file === null || !design.parts.includes(file)
            ? null
            : partShownAt({ part: file, screens: design.screens, files });
        useDesignReveal
          .getState()
          .show(
            use === null
              ? { design: design.path, file, lines: null }
              : { design: design.path, file: use.file, lines: [use.line, use.line] },
          );
      }}
      sheets={sheets}
    />
  );
}

const NO_FILES: ReadonlyMap<string, DesignText> = new Map();
const NO_PAGES: ReadonlyArray<string> = [];
const NO_SHEETS: DesignSheets = { sheets: [], parts: [], gone: [] };
/** What comes next as the line shows it: its sign, its words, and its press. */
type ShownFollowUp = Pick<FollowUp, "kind" | "label"> & { readonly onPress: () => void };
const NO_FOLLOW_UPS: ReadonlyArray<ShownFollowUp> = [];
const NO_ASSETS: ReadonlyMap<string, { readonly url: string }> = new Map();
const NONE_DRAWN: ReadonlySet<string> = new Set();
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
 * name, the components the turn wrote, what it wrote that is gone, and what comes next. They are
 * as large as the window lets them be with the answer's first line and this line in it together.
 */
export function DesignSheetsView(props: {
  readonly name: string;
  readonly sheets: DesignSheets;
  /**
   * The pages the turn touched, by file, which its row's height is said by before the design is
   * read (`sheetsGuessed`); absent where that is not known before.
   */
  readonly pages?: ReadonlyArray<string> | undefined;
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
  /** What the turn drew that no longer stands and is not shown, in words (`noLongerThere`). */
  readonly gone?: string | null;
  /** The version among the sheets that was kept since, by file. */
  readonly kept?: string | null;
  /** Whether a sheet says what the turn did to its page (New, Changed); it does by default. */
  readonly saysHow?: boolean;
  /**
   * The file a sheet's press shows, where its page is shown as it was: its own where it stands,
   * another's where it became that page, null where it is gone (its sheet is a picture, no press,
   * and says nothing of today). Absent: every sheet is its own page.
   */
  readonly goesTo?: (file: string) => string | null;
}) {
  const open = props.onOpen;
  const { files, sheets } = props;
  const inputs = useMemo(() => designScreens(files), [files]);
  const assetUrl = useMemo(() => assetUrlOf(props.assets), [props.assets]);
  const library = useMemo(() => composeLibraryOf(props.library), [props.library]);
  const stage = useRef<HTMLDivElement>(null);
  // The room its sheets have: the column's width, and of the window's height what the answer's
  // words over them and its own line under them leave (`roomUnderWords`), read as it is first laid.
  const [room, setRoom] = useState<{ readonly width: number; readonly height: number } | null>(
    null,
  );
  useLayoutEffect(() => {
    const element = stage.current;
    if (element === null) return;
    const measure = () =>
      setRoom((before) => {
        const width = element.clientWidth;
        return before?.width === width
          ? before
          : { width, height: before?.height ?? roomUnderWords(element) };
      });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // Before the design is read a reply holds the room its pages will take, were they desktop
  // pages: one come back to never grows under the reader for want of a picture.
  const [drawn, setDrawn] = useState<ReadonlySet<string>>(NONE_DRAWN);
  // A turn's pages are there as its reply is drawn; one that reaches it later (a subagent still
  // drawing after its turn's words) stands once it has a first piece and its picture has drawn,
  // drawn out of sight until then.
  // Its first pages are the first it lays from files: files that show none of them yet (the
  // pages of then still on their way) say nothing of which came later.
  const [first, setFirst] = useState<ReadonlySet<string> | null>(null);
  if (first === null && sheets.sheets.length > 0)
    setFirst(new Set(sheets.sheets.map((sheet) => sheet.file)));
  const waiting = useMemo(
    () =>
      new Set(
        sheets.sheets
          .filter((sheet) => !drawn.has(sheet.file) && first?.has(sheet.file) === false)
          .map((sheet) => sheet.file),
      ),
    [drawn, first, sheets.sheets],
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
  const guessed = useMemo(() => sheetsGuessed(props.pages ?? []), [props.pages]);
  const laid = useMemo(
    () =>
      room === null
        ? null
        : laySheets(files.size === 0 ? guessed : standing, room.width, room.height),
    [files.size, guessed, room, standing],
  );
  const onDrawn = (file: string) =>
    setDrawn((before) => (before.has(file) ? before : new Set([...before, file])));
  const height = laid?.height ?? 0;
  // The height a painted frame last showed it at; null before the first. It glides only from
  // there, and only shorter: taller, and a reply drawn for the first time, it is there at once.
  // Taken after the paint, not in an effect: React may run that before the browser has drawn
  // anything, which then glided the room open from the 0 px it was measured at (a reply's 180 px
  // fell to 34 as the Mate's designs came).
  const [stoodAt, setStoodAt] = useState<number | null>(null);
  const known = laid !== null;
  useEffect(() => {
    if (!known) return;
    let gone = false;
    afterPaint(() => {
      if (!gone) setStoodAt(height);
    });
    return () => {
      gone = true;
    };
  }, [height, known]);
  const follows = props.followUps ?? NO_FOLLOW_UPS;
  const last = laid?.lines.at(-1)?.sheets.at(-1)?.file;
  // Never "1 more": one past the named ones is named itself.
  const beyond = sheets.parts.length - PARTS_NAMED;
  const moreParts = beyond > 1 ? beyond : 0;
  return (
    <div className="@container relative flex min-w-0 flex-col gap-2.5" data-turn-design="">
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
        className="flex min-w-0 flex-col overflow-hidden transition-[height] duration-300 ease-out-strong motion-reduce:transition-none"
        ref={stage}
        // Taller at once, shorter by a glide: a row that grows would cut its own names for as
        // long as it glided, one that draws in only gives room back.
        style={{
          gap: SHEET_LINE_GAP,
          height,
          ...(stoodAt === null || height > stoodAt ? { transitionDuration: "0s" } : {}),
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
                  // Past two lines the last sheet stands for the rest: it opens the design.
                  const rest = sheet.file === last ? laid.more : 0;
                  const goes = props.goesTo === undefined ? sheet.file : props.goesTo(sheet.file);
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
                      writing={false}
                    />
                  );
                  return (
                    <span
                      className="flex flex-none flex-col gap-1.5"
                      data-sheet={sheet.file}
                      key={sheet.file}
                      style={{ width: sheet.room }}
                    >
                      <span
                        className="flex flex-none"
                        style={{ width: sheet.width, height: sheet.height }}
                      >
                        {open && (rest > 0 || goes !== null) ? (
                          <Button
                            aria-label={
                              rest > 0
                                ? `${String(rest + 1)} more pages: open ${props.name}`
                                : `${title}: show it on the canvas`
                            }
                            className="min-w-0 flex-1"
                            onBlur={() => props.onMark?.(null)}
                            onClick={() => open(rest > 0 ? null : goes)}
                            onFocus={() => props.onMark?.(goes)}
                            onPointerEnter={() => props.onMark?.(goes)}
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
                        {rest > 0 ? null : props.kept === sheet.file ? (
                          <Text className="flex-none px-2" variant="label">
                            Kept
                          </Text>
                        ) : sheet.how === null ||
                          props.saysHow === false ||
                          goes !== sheet.file ? null : sheet.how === "added" ? (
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
      {/* What the turn drew that no longer stands, in the names it had: quiet words, never a
          struck name, which read as "all of it is deleted" over a version that was kept. */}
      {props.gone === undefined || props.gone === null ? null : (
        <Text variant="meta">{props.gone}</Text>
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
          {sheets.parts.slice(0, moreParts > 0 ? PARTS_NAMED : undefined).map((file) => (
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
          {moreParts === 0 ? null : (
            <InlineButton
              disabled={open === undefined}
              onClick={() => open?.(null)}
              title={`${String(moreParts)} more components: open ${props.name}`}
              tone="muted"
            >
              {moreParts} more
            </InlineButton>
          )}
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
 * What stands in the window with a reply's sheets besides its answer's words, in px: the person's
 * message and the card's head over them (114), the words' own edges (22), the sheets' names (26),
 * the design's line with its gap (34), the card's foot and the list's (30), and the list's fade at
 * the top and some air (64).
 */
const AROUND_SHEETS = 290;

/**
 * How high a reply's sheets may stand so that the person's message, the card's head, the answer's
 * words and the reply's last line are in the window together: the conversation's height down to
 * the composer, less the words over them and what stands around them (`AROUND_SHEETS`). Read once,
 * as the reply is first laid: a reply never changes shape under its reader because the window or
 * the composer did.
 */
function roomUnderWords(element: HTMLElement): number {
  let scroller: HTMLElement | null = element.parentElement;
  while (scroller !== null && !/auto|scroll/u.test(getComputedStyle(scroller).overflowY))
    scroller = scroller.parentElement;
  const words =
    element
      .closest("[data-answer-report]")
      ?.parentElement?.querySelector<HTMLElement>(":scope > [data-answer-words]") ?? null;
  const top = scroller?.getBoundingClientRect().top ?? 0;
  const composer = document.querySelector<HTMLElement>('[data-chat-composer-overlay="true"]');
  const bottom =
    composer?.getBoundingClientRect().top ??
    scroller?.getBoundingClientRect().bottom ??
    window.innerHeight;
  return bottom - top - (words?.getBoundingClientRect().height ?? 0) - AROUND_SHEETS;
}

/**
 * A sheet's picture in its frame: the page as it stands, the kit's waiting ground until it has
 * drawn (a picture on its way, never an empty page), a light passing over it while it is written,
 * and the count of the pages it stands for where it is the last of many.
 */
export function SheetPicture(props: {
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

/** How many of the components a turn wrote its reply names; the design shows the rest. */
const PARTS_NAMED = 6;

/** A component's name as the canvas says it: `parts/product-card.html` is "Product card". */
const partName = (file: string): string =>
  partWords(file.replace(/^parts\//u, "").replace(/\.html?$/u, ""));
