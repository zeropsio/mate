/**
 * What a turn drew, under its reply: for each of the Mate's designs it wrote or looked at, one quiet
 * row of its screens as they stand now, with the design's name. A press opens the Design tab on that
 * design with its first screen in view. Only for a person who draws designs (the Labs switch).
 */
import type { DesignText } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";
import { EllipsisIcon, ShapesIcon } from "lucide-react";
import {
  createContext,
  memo,
  use,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { PictureFrame } from "~/components/ui/picture-frame";
import { ScrollArea } from "~/components/ui/scroll-area";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { useRightPanelStore } from "~/rightPanelStore";

import { useDesignList, useDesignSource } from "../panel/designData";
import { assetUrlOf, composeLibraryOf, designScreens } from "../panel/designFiles";
import type { DesignLibrary } from "../source";
import { useDesignReveal } from "../panel/designReveal";
import { useDesignOn } from "../panel/useDesignOn";
import { ScreenPicture } from "../panel/ScreenPicture";
import {
  designFolderOf,
  screenTitleOf,
  touchesDesigns,
  turnDesigns,
  writtenSoFar,
  type DrawnFile,
  type TurnDesign,
} from "./turnDesigns.logic";
import { noDoorWords } from "../people/designDoor";
import { useDesignDoor } from "../people/useDesignDoor";
import { TurnAppServiceContext, useTurnThread, type TurnThread } from "./turnThread";
import { placeSlot } from "../../../chat/runSlotGeometry";
import { followUpsOf } from "./turnFollowUps.logic";
import { pointingContext } from "../panel/designPointing";
import { useComposerHandleContext } from "~/composerHandleContext";

/** At most this many screens stand in a row; then how many more. */
const ROW_SCREENS = 4;
/**
 * A screen's tile: the reply's main thing, a desktop's up to 256 wide and never wider than the row's
 * room (its container's width, `cqw`), a phone's in its own shape.
 */
const TILE_HEIGHT = 160;
const TILE_WIDE = "min(256px, 100cqw)";
const TILE_PHONE = Math.round((TILE_HEIGHT * 9) / 19);

/**
 * The Mate's designs and their files as a flow gives them, where they are not read from the Mate
 * (a harness), as `TurnReport`'s `facts` and `files` are.
 */
export interface GivenDesigns {
  readonly designs: ReadonlyArray<{ readonly path: string; readonly name: string }>;
  readonly files: Readonly<Record<string, ReadonlyMap<string, DesignText>>>;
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
  // Its height is the card's room to hold (`placeSlot`): measured again as it comes or grows.
  const foot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = foot.current;
    if (element === null || typeof ResizeObserver === "undefined") return;
    const place = () =>
      placeSlot(
        element.parentElement?.querySelector<HTMLOListElement>(":scope > [data-run-slot] ol") ??
          null,
      );
    const observer = new ResizeObserver(place);
    observer.observe(element);
    return () => {
      observer.disconnect();
      // Gone, the card's room is the working row's alone again.
      place();
    };
  }, [drawn]);
  if (!drawn || thread === null) return null;
  return (
    <div className="flex-none pt-3 pb-1 empty:hidden" data-working-designs="" ref={foot}>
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
    <div className="flex min-w-0 flex-col gap-4" data-turn-designs>
      {designs.map((design) => (
        <DesignRow
          design={design}
          followUps={
            props.followUps !== undefined && !props.followUps.includes(designFolderOf(design.path))
          }
          guide={list.state === "known" ? list.guide : null}
          key={design.path}
          threadRef={props.threadRef}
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
}: {
  readonly design: TurnDesign;
  readonly threadRef: TurnThread;
  readonly followUps: boolean;
  readonly guide: string | null;
}) {
  const given = use(GivenDesignsContext);
  const source = useDesignSource(threadRef.environmentId, design.path);
  // On a colleague's Mate the design opens in the person's own Mate, or nowhere.
  const door = useDesignDoor(threadRef.environmentId);
  const composer = useComposerHandleContext();
  const service = use(TurnAppServiceContext);
  const files = given?.files[design.path] ?? source?.files ?? NO_FILES;
  // Only the person using this Mate asks it for more, from the composer they send it with.
  const next =
    !followUps || door.kind !== "here"
      ? NO_FOLLOW_UPS
      : followUpsOf({ design, files, service }).map((follow) => ({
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
    <TurnDesignRow
      followUps={next}
      assets={source?.assets ?? NO_ASSETS}
      files={files}
      library={source?.library}
      name={design.name}
      closed={door.kind === "none" ? noDoorWords(door) : undefined}
      onOpen={
        door.kind === "none"
          ? undefined
          : (screen) => {
              if (door.kind === "here") {
                useRightPanelStore.getState().openDesign(threadRef, design.path, design.name);
              }
              useDesignReveal.getState().show({ design: design.path, file: screen, lines: null });
            }
      }
      screens={design.screens}
      writing={design.writing}
    />
  );
}

const NO_FILES: ReadonlyMap<string, DesignText> = new Map();
const NO_FOLLOW_UPS: ReadonlyArray<{ readonly label: string; readonly onPress: () => void }> = [];
const NO_ASSETS: ReadonlyMap<string, { readonly url: string }> = new Map();

/**
 * One design's row as a reply shows it: its name, then its screens as they stand, at most four, the
 * last saying how many more. One press opens the design on its first screen.
 */
export function TurnDesignRow(props: {
  readonly name: string;
  readonly screens: ReadonlyArray<string>;
  /** Those of them being written this moment: a spinner before the name says so. */
  readonly writing?: ReadonlyArray<string>;
  /** The design's files as they stand; empty while they are read. */
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: ReadonlyMap<string, { readonly url: string }>;
  /** Its library, whose components its screens may use. */
  readonly library?: DesignLibrary | null | undefined;
  /**
   * Opens the design with this screen in view; the design's own name opens it on the first.
   * Absent where it opens nowhere (`designDoor`): the screens stand as pictures, `closed` says why.
   */
  readonly onOpen?: ((screen: string) => void) | undefined;
  readonly closed?: string | undefined;
  /** What comes next, at the end of the design's line: each puts its ask in the composer. */
  readonly followUps?: ReadonlyArray<{ readonly label: string; readonly onPress: () => void }>;
}) {
  const open = props.onOpen;
  const { files } = props;
  const inputs = useMemo(() => designScreens(files), [files]);
  const assetUrl = useMemo(() => assetUrlOf(props.assets), [props.assets]);
  const library = useMemo(() => composeLibraryOf(props.library), [props.library]);
  // While the design is read, every screen holds its tile: the row never changes height.
  const shown = props.screens.filter((screen) => files.size === 0 || files.has(screen));
  const tiles = shown.slice(0, ROW_SCREENS);
  const more = shown.length - tiles.length;
  if (shown.length === 0) return null;
  return (
    <div className="@container flex min-w-0 flex-col gap-2">
      {open ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1">
          <InlineButton
            onClick={() => open(shown[0]!)}
            title={`Open ${props.name} in the Design tab`}
            tone="plain"
          >
            {/* Apart from the name as a file chip's sign stands: 0.33em with the press's own gap. */}
            <ShapesIcon aria-hidden="true" className="me-[0.2em]" />
            {props.name}
          </InlineButton>
          {props.followUps === undefined || props.followUps.length === 0 ? null : (
            <FollowUps followUps={props.followUps} name={props.name} />
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-0.5">
          <Text variant="label">{props.name}</Text>
          {props.closed ? <Text variant="meta">{props.closed}</Text> : null}
        </div>
      )}
      {/* Past its room the row scrolls sideways, a tile at its edge dissolving there. */}
      <ScrollArea scrollFade>
        <div className="flex w-max gap-3 pb-1">
          {tiles.map((screen) => {
            const text = files.get(screen)?.text;
            const head = text === undefined ? null : readScreen(text).head;
            const phone = (head?.width ?? 1440) < 900;
            const width = phone ? TILE_PHONE : TILE_WIDE;
            const title = screenTitleOf(files, screen);
            const writing = props.writing?.includes(screen) === true;
            const tile = (
              <span className="flex flex-col items-start gap-1.5" style={{ width }}>
                <PictureFrame size="control" style={{ height: TILE_HEIGHT, width }}>
                  {text === undefined ? null : (
                    <ScreenPicture
                      assetUrl={assetUrl}
                      className="size-full"
                      library={library}
                      design={inputs.page}
                      text={text}
                      title={title}
                    />
                  )}
                </PictureFrame>
                <span className="flex max-w-full min-w-0 items-center gap-1">
                  {writing ? (
                    <Spinner aria-hidden="true" role="presentation" size="xs" tone="muted" />
                  ) : null}
                  <Text className="min-w-0" truncate variant="meta">
                    {title}
                  </Text>
                </span>
              </span>
            );
            return open ? (
              <Button
                aria-label={`${title}${writing ? ", being written" : ""}: show it on the canvas`}
                className="flex-none"
                key={screen}
                onClick={() => open(screen)}
                variant="bare"
              >
                {tile}
              </Button>
            ) : (
              <span className="flex-none" key={screen}>
                {tile}
              </span>
            );
          })}
          {more > 0 && open ? (
            <Button
              aria-label={`${props.name}: ${String(more)} more screens`}
              className="flex-none"
              onClick={() => open(shown[ROW_SCREENS]!)}
              variant="bare"
            >
              <PictureFrame size="control" style={{ height: TILE_HEIGHT, width: 72 }}>
                <span className="flex size-full items-center justify-center text-body font-medium tabular-nums text-muted-foreground">
                  +{more}
                </span>
              </PictureFrame>
            </Button>
          ) : null}
        </div>
      </ScrollArea>
    </div>
  );
}

/**
 * What comes next, at the end of the design's line: every press where they fit on it (the row's
 * own width, `@xl`), else the first and the rest under the kit's ⋯, so the line never wraps.
 */
function FollowUps(props: {
  readonly name: string;
  readonly followUps: ReadonlyArray<{ readonly label: string; readonly onPress: () => void }>;
}) {
  const [first, ...rest] = props.followUps;
  if (first === undefined) return null;
  const press = (follow: { readonly label: string; readonly onPress: () => void }) => (
    <Button key={follow.label} onClick={follow.onPress} size="xs" variant="ghost-muted">
      {follow.label}
    </Button>
  );
  return (
    <div className="ms-auto flex items-center gap-1" data-design-follow-ups="">
      <span className="hidden items-center gap-1 @xl:flex">{props.followUps.map(press)}</span>
      <span className="flex items-center gap-1 @xl:hidden">
        {press(first)}
        {rest.length === 0 ? null : (
          <Menu>
            <MenuTrigger
              render={
                <Button
                  aria-label={`More for ${props.name}`}
                  size="icon-xs"
                  variant="ghost-muted"
                />
              }
            >
              <EllipsisIcon />
            </MenuTrigger>
            <MenuPopup align="end">
              {rest.map((follow) => (
                <MenuItem key={follow.label} onClick={follow.onPress}>
                  {follow.label}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
        )}
      </span>
    </div>
  );
}
