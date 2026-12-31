/**
 * A design drawn on an endless canvas: every screen in its own frame, placed as `design.json` says,
 * with its two cards under its two bars (the layers at the left, the properties a host hands in at
 * the right) and the tools at the bottom. The canvas
 * holds no copy of the files: its session (`designSession.ts`) shows the source's, with the
 * person's own edits laid over until they are written.
 */
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ComponentIcon,
  EllipsisIcon,
  HistoryIcon,
  LayersIcon,
  PanelRightIcon,
  PlayIcon,
  PresentationIcon,
  VariableIcon,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "~/lib/utils";
import { memo, use, useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";

import { DesignIcon } from "~/components/Icons";
import { takeKeys } from "~/lib/surfaceKeys";
import { useShallow } from "zustand/react/shallow";

import type { ComposeTailwind } from "@t3tools/shared/design/compose";
import { elementOrder } from "@t3tools/shared/design/tree";
import { designFileKind, nextPageName } from "@t3tools/shared/design/format";

import { Button } from "~/components/ui/button";
import { Kbd } from "~/components/ui/kbd";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useTheme } from "~/hooks/useTheme";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { KeptPicture, useKeepPicture, type KeptState } from "./KeptPicture";
import { MOTION } from "@t3tools/shared/brand";

import {
  type CanvasSelection,
  type LookedView,
  type DesignSession,
  createDesignSession,
  DesignSessionContext,
  SheetReading,
  NOTHING_SELECTED,
  lookedFor,
  screenBox,
  screenInView,
  useDesignSession,
  useDesignSessionStore,
  type DesignSessionStore,
  type FramePort,
  heldPageBox,
} from "../designSession";
import {
  composeFrame,
  shownAsOf,
  useComposeInputs,
  type ComposeInputs,
  type ShownAs,
} from "../frame/composeFrame";
import { HandedFrames, ScreenFrame } from "../frame/ScreenFrame";
import { usePaintBudget } from "../paint/usePaintBudget";
import type { PointedDesign } from "../pointed";
import type { DesignHandStop, DesignSource } from "../source";
import {
  BAR_FOLDED,
  BarGiveWay,
  BARS_APART,
  BARS_STACKED,
  useBarsGiveWay,
  ZOOM_BEHIND,
} from "./barGiveWay";
import { useStartsFromFile } from "../io/fileIn";
import { CanvasOverlay } from "./CanvasOverlay";
import { SHEET_GLIDE, SHEET_LINE, SHEET_RISE } from "./CanvasSheet";
import {
  CARD_EDGE,
  CARD_STANDS_FROM,
  CARD_TOP,
  TOOLS_STAY_FROM,
  canvasCardStanding,
  canvasSheet,
  cardMost,
  toolsBetween,
} from "./cards";
import { firstSheetPlace, nothingDrawn } from "./firstSheet";
import { slideWith, useSlide } from "./useSlide";
import { CanvasToolbar, RedoItem, UndoPresses, ZoomGroup, ZoomMenu } from "./CanvasToolbar";
import { Tip } from "./Tip";
import { beginElse } from "./TextEditor";
import { play, playFrom, present } from "../io/playing";
import { selectedWays } from "./presses";
import { useCanvasHands } from "./useCanvasHands";
import { zoomStill } from "./zoomStill";
import type { DesignRoom } from "~/zerops/designs/designRoom";
import { Player } from "../io/Player";
import { setPlaying, type Playing } from "../io/playing";
import { FollowingLabel, HandMarks } from "../versions/HandMarks";
import { RoomPeopleContext, useMatesDrawing, useRoomPeople } from "../people/RoomMarks";
import { NamedMark } from "../versions/NamedMark";
import { useVersionSteps, useVersionsSelected } from "../versions/KeepVersion";
import { JoinedShapes } from "../paint/JoinedShapes";
import { LibraryGone } from "../libraries/LibraryPress";
import { libraryStanding } from "../libraries/library.logic";
import { leftView, pagesMovePreference, useKeptView } from "../designPreferences";
import { pagesMoving } from "../stage/pageMoves";
import { designNameOf } from "../panel/designPointing";
import { designTailwind } from "../panel/designTailwind";
import { CanvasAskContext, CanvasMateContext } from "./canvasAsk";
import type { CanvasActHost } from "./canvasActs";
import { CanvasHandContext, NO_HAND, type CanvasHand } from "./canvasHand";
import { actIn } from "./viewActs";
import { elementOfId } from "../elementIds";
import type { DesignAgent } from "../agent";
import { FIRST_SCREENS, type PreparedAsk } from "../asks";
import { StageCanvas } from "../stage/StageCanvas";
import { PageStillsContext } from "../stage/stillsContext";
import { useLiveScreens } from "../stage/useLiveScreens";
import { sayingTakesPresses } from "./sayingLayers";
import { writtenGivesWay } from "./writtenInSight";

export interface DesignCanvasProps {
  readonly source: DesignSource;
  /**
   * Tailwind's browser build as the pages carry it: the web client's own script by default (the
   * version the Mate's server carries, so a screen looks as an agent's picture of it does), a
   * folder's own file for a design handed on.
   */
  readonly tailwind?: ComposeTailwind;
  /** The card at the right: the inspector, reading the same session. */
  readonly inspector?: ReactNode;
  /**
   * ⌘K: ask the Mate about what is selected. With `words`, they follow the chip in the composer,
   * for the person to read and send; `send` sends them, for a press that said it asks. With
   * `about`, the chip is that instead of the selection (a note and what it is pinned to), and
   * `picture` goes beside it (what somebody drew over a screen).
   */
  readonly onAsk?: (
    ask?: PreparedAsk,
    about?: PointedDesign,
    how?: { readonly send?: true; readonly picture?: File },
  ) => void;
  /** Stops a hand's turn (its subagents with it); what it wrote stays. */
  readonly onStopHand?: ((stop: DesignHandStop) => void) | undefined;
  /** The person at the canvas by name: the notes they write are signed with it. */
  readonly person?: string | null | undefined;
  /** The same person by their Zerops user id: their own notes and replies say You. */
  readonly personId?: string | null | undefined;
  /** The Mate the canvas asks, by name, for its presses ("Ask Juno"). */
  readonly mate?: string | undefined;
  /** What the coding agent behind the composer can do: picture asks, a version's model. */
  readonly agent?: DesignAgent | undefined;
  /** Leaves this design for the list of them. */
  readonly onBack?: () => void;
  /** A press among the drawing tools that puts a page of the app on the canvas. */
  readonly pageTool?: ReactNode;
  /** The design's public link (`SharePress`), first in the view's corner: the host knows whose Mate holds it. */
  readonly share?: ReactNode;
  /** The design's name and where it stands, in the corner bar. */
  readonly sign?: ReactNode;
  /** Over the canvas in place of what it says of itself: a design shown as it was. */
  readonly past?: ReactNode;
  /** Where it opens, the person's own: an earlier state where they look at now. */
  readonly opensAt?: LookedView;
  /** The name where the person leaves the design is kept under (its Mate's and its path): it opens there again. */
  readonly keeps?: string | undefined;
  /** Build this: asks the Mate for what is selected as a page of the app. Absent: nothing builds. */
  readonly onBuild?: (() => void) | undefined;
  /** Everyone else who has the design open, each through their own Mate; absent: nobody is met. */
  readonly room?: DesignRoom | undefined;
  /** Hands the host the session, for what it shows beside the canvas (the composer's chip). */
  readonly onSession?: (session: DesignSessionStore) => void;
  /**
   * The session this design's canvas had when it was last here: it goes on in it, its view, what
   * is selected and its undo as they were.
   */
  readonly session?: DesignSessionStore | undefined;
  /** What its screens were last seen to measure, so its first view is its last. */
  readonly heights?: ReadonlyMap<string, number> | undefined;
  /** Told once, as the canvas stands: its screens in view drawn, at the view they stay at. */
  readonly onStands?: (() => void) | undefined;
  /**
   * Opens the design played (`io/playing.ts`): a link to a prototype or a deck lands in it, at the
   * screen or slide it names.
   */
  readonly playing?: Playing | undefined;
  /** Drawn in the canvas's world beside the screens, reading the same session: the app's pages. */
  readonly beside?: ReactNode;
  /**
   * What the app around the canvas does for its menus: a screen's file opened in the Files tab, a
   * link to it copied, and the design itself renamed, duplicated or deleted.
   */
  readonly hostActs?: Pick<CanvasActHost, "openFile" | "copyLink" | "designAct"> | undefined;
  /** While nothing is drawn yet and the Mate is at work on it: "Juno is starting". */
  readonly starting?: string | undefined;
  /**
   * A colleague's design, opened to look (`designDoor`): the head's one line says whose it is and
   * the way on ("Ana's design · Edit in Mira"), or "View only". Absent on the person's own Mate.
   */
  readonly look?: VisitorHead | undefined;
  /**
   * A design handed on (`designViewer.tsx`): a press on a screen, and Play, open the screen's own
   * page in place of selecting and playing here.
   */
  readonly onOpen?: ((screen: string) => void) | undefined;
  /** The hand that draws (`hand.tsx`), where the person may change the design; absent, the view alone. */
  readonly hand?: CanvasHand | undefined;
}

/** The head's line for a design opened to look: its words and the one press that goes on, if any. */
export interface VisitorHead {
  readonly words: string;
  readonly press: {
    readonly label: string;
    readonly onPress: () => void;
    /** What it does, said under the pointer before it is pressed. */
    readonly does?: string;
    /** It brings the Mate back (Start, Restart, Try now): done here, not a way on elsewhere. */
    readonly wakes?: true;
    /** Its ask is under way. */
    readonly busy?: boolean;
  } | null;
  /** In place of `press`: presses of their own (the Mate's stage's line). */
  readonly control?: ReactNode;
}

/** ⇧⌘E, Export's key. */
const isExportKey = (event: KeyboardEvent) =>
  event.code === "KeyE" && event.shiftKey && (event.metaKey || event.ctrlKey) && !event.altKey;

export function DesignCanvas({
  source,
  tailwind: given,
  inspector,
  onAsk,
  onBack,
  pageTool,
  share,
  sign,
  past,
  onBuild,
  onSession,
  beside,
  mate,
  person,
  personId,
  onStopHand,
  playing,
  room,
  agent,
  hostActs,
  session,
  heights,
  onStands,
  starting,
  look,
  onOpen,
  opensAt,
  keeps,
  hand = NO_HAND,
}: DesignCanvasProps) {
  // The canvas waits for Tailwind's script as it waits for its own code (the panel's Suspense).
  const tailwind = given ?? use(designTailwind());
  // Asking the Mate, stopping it and what acts on the selection are its user's alone: to one who
  // looks they are not there.
  const uses = source.mayEdit;
  const asks = uses ? onAsk : undefined;
  const stops = uses ? onStopHand : undefined;
  // A state of the past is looked at as a whole; the design itself opens where the work is, or
  // where the person left it.
  const [store] = useState(() => {
    if (session) return session;
    const seen = opensAt ?? (keeps === undefined ? undefined : leftView(keeps));
    return createDesignSession(source, {
      whole: past !== undefined,
      ...(heights === undefined ? {} : { heights }),
      ...(seen === undefined ? {} : { seen }),
    });
  });
  useKeptView(keeps, store);
  // A canvas that made its own session lets its seat go as it goes.
  useEffect(() => (session ? undefined : () => store.getState().leave()), [session, store]);
  const [opening] = useState(playing);
  useEffect(() => {
    if (opening) setPlaying(opening);
    return () => setPlaying(null);
  }, [opening]);
  useEffect(() => {
    store.getState().setPerson(person ?? null, personId ?? null);
  }, [person, personId, store]);
  useEffect(() => {
    store.getState().sync(source);
  }, [source, store]);
  // The other Mates' hands, as each Mate tells the design's room.
  const matesDrawing = useMatesDrawing(room);
  useEffect(() => {
    store.getState().hearMates(matesDrawing);
  }, [matesDrawing, store]);
  useEffect(() => {
    onSession?.(store);
  }, [onSession, store]);
  const people = useRoomPeople(room, store);
  // ⇧⌘E exports wherever the keyboard is in the canvas (its panel, after a press on Export): the
  // stage answers it itself; anywhere else it is the canvas's here, never the app's own shortcut.
  const root = useRef<HTMLDivElement>(null);
  const exportByKey = useEffectEvent((event: KeyboardEvent) => {
    if (!isExportKey(event) || event.defaultPrevented) return;
    const act = actIn(hand.acts, "export");
    if (!act) return;
    event.preventDefault();
    if (act.can(store.getState())) act.run(store, {});
  });
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const giveBack = takeKeys(element, isExportKey);
    const onKey = (event: KeyboardEvent) => exportByKey(event);
    element.addEventListener("keydown", onKey);
    return () => {
      giveBack();
      element.removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <DesignSessionContext value={store}>
      <CanvasHandContext value={hand}>
        <WithStills source={source} tailwind={tailwind}>
          <CanvasAskContext value={asks && ((ask, how) => asks(ask, undefined, how))}>
            <CanvasMateContext value={mate}>
              <RoomPeopleContext value={people}>
                <div
                  className="relative flex size-full min-h-0 min-w-0 bg-background"
                  // The whole design: its canvas, panel, toolbar and column (`designOf`).
                  data-design-canvas=""
                  ref={root}
                >
                  <CanvasStage
                    wholePast={past !== undefined && opensAt === undefined}
                    onBuild={uses ? onBuild : undefined}
                    beside={beside}
                    pageTool={pageTool}
                    share={share}
                    sign={sign}
                    past={past}
                    inspector={inspector}
                    mate={mate}
                    onAsk={asks}
                    onBack={onBack}
                    onStopHand={stops}
                    room={room}
                    look={look}
                    onOpen={onOpen}
                    agent={agent}
                    hostActs={hostActs}
                    source={source}
                    starting={starting}
                    tailwind={tailwind}
                    viewed={session !== undefined}
                    onStands={onStands}
                    keeps={past === undefined ? keeps : undefined}
                  />
                  <Player
                    ask={
                      asks && mate !== undefined
                        ? {
                            mate,
                            about: (file, title) =>
                              asks(undefined, {
                                design: source.path,
                                at: [{ kind: "screen", file, title }],
                              }),
                          }
                        : undefined
                    }
                  />
                  <hand.Pickers />
                </div>
              </RoomPeopleContext>
            </CanvasMateContext>
          </CanvasAskContext>
        </WithStills>
      </CanvasHandContext>
    </DesignSessionContext>
  );
}

/**
 * Every page's picture of itself: the ones its host hands (a design handed on, whose folder holds
 * them), else made while this canvas stands and kept with its session (`stage/stills.ts`). The
 * stage draws them, and Layers.
 */
function WithStills({
  source,
  tailwind,
  children,
}: {
  readonly source: DesignSource;
  readonly tailwind: ComposeTailwind;
  readonly children: ReactNode;
}) {
  const given = use(PageStillsContext);
  const hand = use(CanvasHandContext);
  if (given) return children;
  return (
    <hand.Stills source={source} tailwind={tailwind}>
      {children}
    </hand.Stills>
  );
}

/** How long a canvas that takes another's place is waited for: then it shows as far as it has drawn. */
const STANDS_WITHIN_MS = 4000;
/**
 * How long a canvas opening waits for the pages in its view to draw and measure their height, so
 * they stand at their true heights from the first moment: then it shows as far as it has, and what
 * measures later moves nothing in view: the view holds the page in its middle (`viewHolding`).
 */
const OPENS_WITHIN_MS = 600;

/**
 * What stands on the canvas's world (its screens, their marks, the notes) until it is shown:
 * there, drawing and measuring, unseen; shown, it all comes in together in one short fade, over
 * the ground and the chrome that stood from the first frame.
 */
const arrives = (shown: boolean): CSSProperties =>
  shown
    ? prefersReducedMotion()
      ? {}
      : { transition: `opacity ${String(MOTION.duration.quick)}ms ${MOTION.easing.out}` }
    : { opacity: 0 };

// ── The stage ──────────────────────────────────────────────────────────────────────────────────

const CURSORS: Readonly<Record<string, string>> = {
  hand: "cursor-grab active:cursor-grabbing",
  rectangle: "cursor-crosshair",
  ellipse: "cursor-crosshair",
  polygon: "cursor-crosshair",
  star: "cursor-crosshair",
  frame: "cursor-crosshair",
  text: "cursor-text",
  note: "cursor-copy",
  pen: "cursor-crosshair",
  marker: "cursor-crosshair",
  zoom: "cursor-zoom-in",
};

function CanvasStage({
  source,
  tailwind,
  inspector,
  onAsk,
  beside,
  mate,
  onBack,
  pageTool,
  share,
  sign,
  past,
  wholePast,
  onBuild,
  onStopHand,
  room,
  agent,
  hostActs,
  starting,
  viewed,
  onStands,
  look,
  onOpen,
  keeps,
}: {
  /** Its session has a view of its own already. */
  readonly viewed: boolean;
  /** What the canvas last showed is kept under this name (`KeptPicture`); none for a state of the past. */
  readonly keeps: string | undefined;
  readonly look: DesignCanvasProps["look"];
  readonly onOpen: DesignCanvasProps["onOpen"];
  readonly onStands: DesignCanvasProps["onStands"];
  readonly starting: string | undefined;
  readonly onStopHand: DesignCanvasProps["onStopHand"];
  readonly room: DesignCanvasProps["room"];
  readonly agent: DesignCanvasProps["agent"];
  readonly hostActs: DesignCanvasProps["hostActs"];
  readonly source: DesignSource;
  readonly tailwind: ComposeTailwind;
  readonly inspector: ReactNode;
  readonly onAsk: DesignCanvasProps["onAsk"];
  readonly mate: string | undefined;
  readonly beside: ReactNode;
  readonly onBack: (() => void) | undefined;
  readonly pageTool: ReactNode;
  readonly share: ReactNode;
  readonly sign: ReactNode;
  readonly past: ReactNode;
  /** An earlier state shown whole, every page drawn first; one opened at the person's view waits only for those in it. */
  readonly wholePast: boolean;
  readonly onBuild: DesignCanvasProps["onBuild"];
}) {
  const store = useDesignSessionStore();
  const hand = use(CanvasHandContext);
  const assets = useDesignSession((s) => s.assets);
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  // What was seen last stands over the canvas while the design is read (`KeptPicture`).
  const [kept, setKept] = useState<KeptState>(keeps === undefined ? "none" : "asking");
  // Read where the canvas decides it stands, as it is then.
  const keptNow = useEffectEvent(() => kept);
  useKeepPicture(keeps, stage);
  const world = useRef<HTMLDivElement>(null);
  /** The layer the world stands in, under the names and the chrome: a zoom's picture is its own. */
  const worldLayer = useRef<HTMLDivElement>(null);
  const viewLayer = useRef<HTMLDivElement>(null);
  const tool = useDesignSession((s) => s.heldTool ?? s.tool);
  // A drag, a wire or a placing under way: nothing that only says something takes the pointer.
  const busy = useDesignSession((s) => s.drag !== null);
  const sourceState = useDesignSession((s) => s.sourceState);
  const hasScreens = useDesignSession((s) => s.screens.length > 0);
  // A new design's one page, nothing on it yet: what its Mate starts says it there.
  const blank = useDesignSession(nothingDrawn);
  // Anybody at work on the design, with a page or none yet (the corner's faces): an empty design
  // says its Mate starts.
  const atWork = useDesignSession((s) => s.hands.length > 0 || s.unplacedHands.length > 0);
  const startingWords =
    starting ?? (atWork && mate !== undefined ? `${mate} is starting` : undefined);
  // First pages are coming (a file brought in, its Mate starting): the page they come on says so;
  // for a new design the panel names (`starting`), from the first moment, while it is still read.
  const coming =
    blank && startingWords !== undefined && (sourceState !== "reading" || starting !== undefined);
  // A file coming into it says how far it is on that page, on a line kept from the first moment.
  const designPath = useDesignSession((s) => s.path);
  const fileComing = useStartsFromFile((state) => state.pending.has(designPath));
  const howFar = useStartsFromFile((state) => state.howFar.get(designPath));
  const setLayersOpen = useDesignSession((s) => s.setLayersOpen);
  const layersOpen = useDesignSession((s) => s.layersOpen);
  const columnPage = useDesignSession((s) => s.columnPage);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  // A design handed on: what leads nowhere with nothing to select is not there.
  const handed = onOpen !== undefined;
  // Too narrow for the list and the inspector with a canvas between them, one stands at a time:
  // a selection brings the inspector, the list's press the list; both again once there is room.
  const [stageWidth, setStageWidth] = useState(Number.POSITIVE_INFINITY);
  useEffect(() => {
    if (!stage) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setStageWidth(entry.contentRect.width);
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [stage]);
  // How wide the tools stand: their Mate's name is in them.
  const [tools, setTools] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!tools) return;
    const { setToolsWidth } = store.getState();
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setToolsWidth(entry.contentRect.width);
    });
    observer.observe(tools);
    return () => {
      observer.disconnect();
      setToolsWidth(0);
    };
  }, [store, tools]);
  // Wide enough for a card beside the screens, the one in use stands over the canvas; for two,
  // both do. Narrower, the one in use is a sheet at the foot (`cards.ts`).
  const roomForOne = stageWidth >= CARD_STANDS_FROM;
  const selection = useDesignSession((s) => s.selection);
  const selected = selection.kind !== "none";
  // The properties are the person's: open, a choice shows its own in them; closed by the bar's
  // press, they stay closed whatever is chosen or pointed at to ask about, until the person opens
  // them again (the press, ⌥8). That is remembered.
  const [propertiesKept, keepProperties] = hand.usePropertiesShown();
  const [wantsProperties, setWantsProperties] = useState(propertiesKept);
  const chosen = selectionKey(selection);
  // A drag, a marquee or a tool's drawing under way opens nothing: the card comes once it is let go.
  const handBusy = useDesignSession((s) => s.drag !== null);
  const [propertiesOpen, setPropertiesOpenNow] = useState(wantsProperties);
  if (propertiesOpen && !wantsProperties) setPropertiesOpenNow(false);
  if (!propertiesOpen && wantsProperties && !handBusy) setPropertiesOpenNow(true);
  const setPropertiesOpen = (shown: boolean) => {
    if (shown) store.getState().setCardFront("right");
    setWantsProperties(shown);
    keepProperties(shown);
  };
  // The left column: as the person left it; until they choose, closed beside the conversation
  // and open where the panel fills the window. It is remembered where storage answers; the choice holds where it does not.
  const [layersKept, keepLayers] = hand.useLayersShown();
  const [layersChosen, setLayersChosen] = useState(layersKept);
  const filling = stage?.closest('[data-preview-panel-maximized="true"]') != null && roomForOne;
  const layersByItself = useRef(false);
  useEffect(() => {
    const wanted = layersChosen ?? filling;
    // The history open over this canvas stays: coming back to now from a state looked at draws
    // the canvas anew, and nothing closes by itself.
    if (store.getState().layersOpen === wanted || store.getState().columnPage === "history") return;
    layersByItself.current = true;
    store.getState().setLayersOpen(wanted);
    layersByItself.current = false;
  }, [filling, layersChosen, store]);
  useEffect(
    () =>
      store.subscribe((now, before) => {
        if (now.layersOpen === before.layersOpen || layersByItself.current) return;
        setLayersChosen(now.layersOpen);
        keepLayers(now.layersOpen);
      }),
    [keepLayers, store],
  );
  const insetLeft = useDesignSession((s) => s.insetLeft);
  const insetRight = useDesignSession((s) => s.insetRight);
  const setFront = (side: "list" | "inspector") =>
    store.getState().setCardFront(side === "list" ? "left" : "right");
  // A press in the list pulled up in the sheet selects with the list still in hand.
  const listUp = useRef(false);
  useEffect(
    () =>
      store.subscribe((now, before) => {
        // A pick on the canvas brings the inspector; one made in the list, or while the list stands
        // up as the sheet, leaves the list in use. A choice followed into files that changed (an
        // edit, an undo, a step brought back) is no pick.
        const inList = document.activeElement?.closest("[data-layers]") != null;
        if (
          now.selection !== before.selection &&
          now.files === before.files &&
          now.selection.kind !== "none" &&
          !inList &&
          !listUp.current
        ) {
          now.setCardFront("right");
        }
      }),
    [store],
  );
  // The history is its own card over every state the canvas shows; the rest is this canvas's.
  const historyShown = layersOpen && columnPage === "history";
  // A design that is gone or refused keeps only the way back: nothing on it can be used.
  const open = sourceState !== "gone" && sourceState !== "refused";
  const propertiesWanted = Boolean(inspector) && propertiesOpen && open;
  const wanted = { left: layersOpen, right: propertiesWanted };
  const cardFront = useDesignSession((s) => s.cardFront);
  const leftStands = canvasCardStanding("left", stageWidth, wanted, cardFront);
  const rightStands = canvasCardStanding("right", stageWidth, wanted, cardFront);
  // A card closed gives the front back: the left one, where it is open, stands again.
  const hadProperties = useRef(propertiesWanted);
  useEffect(() => {
    if (hadProperties.current && !propertiesWanted) store.getState().setCardFront("left");
    hadProperties.current = propertiesWanted;
  }, [propertiesWanted, store]);
  const listShown = leftStands === "card" && !historyShown;
  // The properties say the read design: while it is read, or its first pages are still coming (a
  // file brought in, its Mate starting), their room is held, and they come with its pages, never
  // as a card that grows, nor a tool bar that moves sideways for them.
  const propertiesRoom = rightStands === "card";
  // The design system it stands on is part of what they say (its colours, its faces): they come
  // once it is read too, whole, never growing a section as it arrives.
  const libraryReading = useDesignSession((s) => s.library?.state === "reading");
  const propertiesShown = propertiesRoom && sourceState !== "reading" && !coming && !libraryReading;
  const sheet = canvasSheet({
    roomForOne,
    open,
    historyShown,
    layersOpen,
    front: cardFront,
    selected,
    inspector: Boolean(inspector),
  });
  // The sheet comes pulled up as it is asked for, and again with each new choice: never a bare
  // folded strip where the person chose something to see it. The inspector's folded by the person
  // stays folded through the next choices, and the tools riding on it stay down, until they pull it
  // up again.
  const [sheetUp, setSheetUp] = useState(false);
  const [inspectorFolded, setInspectorFolded] = useState(false);
  const [sheetOf, setSheetOf] = useState(sheet);
  const [sheetFor, setSheetFor] = useState(chosen);
  if (sheetOf !== sheet || (sheet === "inspector" && sheetFor !== chosen)) {
    setSheetOf(sheet);
    setSheetFor(chosen);
    setSheetUp(sheet !== null && !(sheet === "inspector" && inspectorFolded));
  }
  const pullInspector = (up: boolean) => {
    setSheetUp(up);
    setInspectorFolded(!up);
  };
  useEffect(() => {
    listUp.current = sheet === "list" && sheetUp;
  }, [sheet, sheetUp]);
  // What the cards took before this render: more now means one comes, less that one goes.
  const footInsets = useRef(0);
  useEffect(() => {
    footInsets.current = insetLeft + insetRight;
  }, [insetLeft, insetRight]);

  // The two corner bars, and whether the zoom's number still has room between them.
  const [leftBar, setLeftBar] = useState<HTMLElement | null>(null);
  const [rightBar, setRightBar] = useState<HTMLElement | null>(null);
  const [rightSeat, setRightSeat] = useState<HTMLElement | null>(null);
  // The bars over the stage, its corners' and its tools': a pointer under one is out of sight
  // (`placePlates`).
  const bars = useMemo(() => [leftBar, rightBar, tools], [leftBar, rightBar, tools]);
  const [noticeSlot, setNoticeSlot] = useState<HTMLElement | null>(null);
  // The notice of new pages has a place of its own in the top edge, decided with the bars.
  const stageRoom = useMemo(
    () => ({
      left: insetLeft,
      right: Number.isFinite(stageWidth) ? stageWidth - insetRight : insetLeft,
    }),
    [insetLeft, insetRight, stageWidth],
  );
  const { level: giveWay, notice: noticeSpot } = useBarsGiveWay(
    stage,
    leftBar,
    rightBar,
    noticeSlot,
    stageRoom,
  );
  const zoomBehind = giveWay >= ZOOM_BEHIND;
  // Short of room still, the left bar folds as on a narrow canvas: its pages but Layers, and
  // forward, behind its More.
  const barFolded = giveWay >= BAR_FOLDED;
  const leftRoom = useLeftRoom(stage, rightBar);

  useCanvasHands(stage, store, {
    onAsk,
    onFind: () => hand.findLayer(store),
    onOpen,
  });

  // The view moves the world (`zoomStill`) and the overlay's variables directly, in one task: a pan
  // renders nothing.
  const stillName = useId();
  useEffect(() => {
    if (!stage || !world.current || !worldLayer.current) return;
    const still = zoomStill(worldLayer.current, world.current, stillName, (held) =>
      store.getState().setZoomHeld(held),
    );
    const apply = () => {
      const { view, shown, following, viewOwner } = store.getState();
      // Only the person's own zoom is held: a view that follows the design, or the opening's aim,
      // shows the pages as they are drawn.
      still.write(view, shown && following === null && viewOwner === "person");
      // Only on what follows the view: set on the stage, every element under it (the cards, the
      // bars) had its style worked out again at each view step.
      for (const layer of [worldLayer.current, viewLayer.current]) {
        layer?.style.setProperty("--vx", `${view.x}`);
        layer?.style.setProperty("--vy", `${view.y}`);
        layer?.style.setProperty("--vz", `${view.zoom}`);
      }
    };
    apply();
    let last = store.getState().view;
    const unsubscribe = store.subscribe((state) => {
      if (state.view === last) return;
      last = state.view;
      apply();
    });
    return () => {
      unsubscribe();
      still.stop();
    };
  }, [stage, stillName, store]);

  // The stage's size, for fitting; the first time there are screens, they fit. The conversation
  // beside it going, coming or dragged wider uncovers or covers the canvas: its pages stand still,
  // and a view nobody has moved fits the new room. A stage of no size (on its way out, under Play)
  // is no room. A tablet or a phone turned keeps what was looked at, though the canvas may stand in
  // another place of the app then and measure more than once on the way: what of the design stood
  // in sight as the turn began stands whole in the new room, never nearer than it was; turned back
  // before the person took the view, the view is the one it was.
  useEffect(() => {
    if (!stage) return;
    let left = leftOf(stage);
    const landscape = matchMedia("(orientation: landscape)");
    const observer = new ResizeObserver(([entry]) => {
      if (!entry || entry.contentRect.width === 0 || entry.contentRect.height === 0) return;
      const before = left;
      left = leftOf(stage);
      const size = { width: entry.contentRect.width, height: entry.contentRect.height };
      const state = store.getState();
      const last = measured.get(store);
      const on = landscape.matches;
      let turn = turns.get(store);
      if (turn === undefined && last !== undefined && last.landscape !== on) {
        turn = { landscape: last.landscape, view: state.view, viewport: state.viewport };
        turns.set(store, turn);
      }
      state.setViewport(size, left - before);
      if (turn !== undefined) {
        const back =
          on === turn.landscape &&
          size.width === turn.viewport.width &&
          size.height === turn.viewport.height;
        const { view, viewport } = turn;
        if (back) {
          state.setView(view);
          turns.delete(store);
        } else {
          // What of the design stood in sight as the turn began, whole in the new room, never
          // nearer than it was looked at.
          const seen = {
            x: -view.x / view.zoom,
            y: -view.y / view.zoom,
            width: viewport.width / view.zoom,
            height: viewport.height / view.zoom,
          };
          const inSight = state.screens.flatMap((screen) => {
            const box = screenBox(state, screen);
            if (!box) return [];
            const x = Math.max(box.x, seen.x);
            const y = Math.max(box.y, seen.y);
            const right = Math.min(box.x + box.width, seen.x + seen.width);
            const bottom = Math.min(box.y + box.height, seen.y + seen.height);
            return right > x && bottom > y ? [{ x, y, width: right - x, height: bottom - y }] : [];
          });
          // Fitted to the new room itself: the cards beside it change with the turn, a frame later.
          const boxes = inSight.length > 0 ? inSight : [seen];
          const x = Math.min(...boxes.map((box) => box.x));
          const y = Math.min(...boxes.map((box) => box.y));
          const width = Math.max(...boxes.map((box) => box.x + box.width)) - x;
          const height = Math.max(...boxes.map((box) => box.y + box.height)) - y;
          const zoom = Math.min(
            view.zoom,
            (size.width - TURN_MARGIN * 2) / width,
            (size.height - TURN_MARGIN_TOP * 2) / height,
          );
          state.setView({
            zoom,
            x: size.width / 2 - (x + width / 2) * zoom,
            y: size.height / 2 - (y + height / 2) * zoom,
          });
        }
      } else if (left !== before) state.refit(true);
      measured.set(store, { landscape: on });
      // The panel maximized or restored by its own press: the keys come back to the canvas, never
      // left on that press (R drew nothing until the canvas was pressed).
      if (document.activeElement?.closest("[data-panel-layout]"))
        stage.focus({ preventScroll: true });
    });
    // The person taking the view ends a turn: what they look at from then on is theirs.
    const took = () => turns.delete(store);
    stage.addEventListener("pointerdown", took);
    stage.addEventListener("wheel", took, { passive: true });
    observer.observe(stage);
    return () => {
      observer.disconnect();
      stage.removeEventListener("pointerdown", took);
      stage.removeEventListener("wheel", took);
    };
  }, [stage, store]);
  // The canvas comes in once, whole: out of sight its view is aimed where it will stay (a new
  // session's opening view, the screen asked for), again as its screens measure, until what stands
  // in that view has drawn; then all of it comes in together. A session that stood before (a tab
  // come back to) keeps its view and waits only for its frames. A state of the past is viewed
  // whole, every screen drawn, since it takes the place of what stands. Read as the canvas mounts:
  // its host hands the session it made back to it at once.
  const [hadView] = useState(viewed);
  const whole = wholePast && !hadView;
  const stills = use(PageStillsContext);
  const [shown, setShown] = useState(false);
  const tellStands = useEffectEvent(() => onStands?.());
  const waitsLong = whole || onStands !== undefined;
  // Aimed once: the effect runs again when an earlier state is looked at over this canvas, and
  // aiming again then threw the person's view to the whole design (2.18).
  const aimed = useRef(false);
  useEffect(() => {
    if (!stage) return;
    const aims = !hadView && !aimed.current;
    // What stands in the view has drawn: each live page in its frame, each other as its picture.
    // Opened anew with no kept picture over it, each page in view needs only its height: the
    // boxes stand at their true sizes and each fills as its picture comes. Under a kept picture
    // (`KeptPicture`), or taking another canvas's place, every one waits for its picture, so
    // nothing stands emptier than what stood before.
    const drawn = (s: DesignSession) =>
      s.screens.every((f) =>
        !whole && !screenInView(s, f)
          ? true
          : s.heights.has(f) &&
            ((!waitsLong && keptNow() === "none") ||
              stills?.now(f) !== undefined ||
              (s.live.includes(f) ? s.painted.has(f) : stills === null)),
      );
    const read = (s: DesignSession) => s.files.size > 0 || s.sourceState !== "reading";
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stood = false;
    const stand = () => {
      if (stood) return;
      stood = true;
      aimed.current = true;
      unsubscribe();
      clearTimeout(timer);
      if (aims) store.getState().openView();
      store.getState().showCanvas(true);
      setShown(true);
      tellStands();
    };
    const look = (s: DesignSession) => {
      if (!read(s)) return;
      if (drawn(s)) {
        stand();
        return;
      }
      timer ??= setTimeout(stand, waitsLong ? STANDS_WITHIN_MS : OPENS_WITHIN_MS);
    };
    const unsubscribe = store.subscribe((s, before) => {
      if (
        aims &&
        (s.places !== before.places ||
          s.viewport !== before.viewport ||
          s.openAt !== before.openAt ||
          s.insetLeft !== before.insetLeft ||
          s.insetRight !== before.insetRight ||
          s.insetBottom !== before.insetBottom)
      ) {
        store.getState().openView();
        return;
      }
      look(s);
    });
    // A picture that comes may be the last the view waited for.
    const stopStills = stills?.subscribe(() => {
      if (!stood) look(store.getState());
    });
    if (aims) store.getState().openView();
    look(store.getState());
    return () => {
      unsubscribe();
      stopStills?.();
      clearTimeout(timer);
      store.getState().showCanvas(false);
    };
  }, [hadView, stage, stills, store, waitsLong, whole]);

  // A photo's editor stands in words beside the picture press, wherever that press stands.
  const picture = (
    <>
      <hand.EditPhoto />
      {onAsk ? <hand.MakePicture host={{ ask: onAsk, agent }} /> : null}
    </>
  );
  const phone = hand.usePhonePage(onAsk && ((ask) => onAsk(ask)));

  // A screen's versions are chosen first: in hand, their bar is Keep this one, no page controls.
  const versions = useVersionsSelected();
  const page = useDesignSession(
    (s) => s.selection.kind === "screens" && s.selection.screens.length === 1,
  );
  useVersionSteps(store, stage);

  useLiveScreens(store);
  useFrameWatching(store);
  // The canvas's ground as this person sees it: a loose text's paper asks it (`paperShown`).
  const { resolvedTheme } = useTheme();
  useEffect(() => store.getState().setGroundScheme(resolvedTheme), [store, resolvedTheme]);
  useFollowingFit(store);
  useGiveWay(store, stage);
  useWritingHoldsView(store, stage);
  useFrameMotion(store);
  usePaintBudget(store);
  useSelectionLooks(store);

  return (
    <div
      aria-label="Design canvas"
      // What only says something (a Mate's plate, a note's mark) lets a press through to the page
      // under it where it takes none (`sayingTakesPresses`).
      data-through-note={sayingTakesPresses("note", tool, busy) ? undefined : ""}
      data-through-plate={sayingTakesPresses("plate", tool, busy) ? undefined : ""}
      // The canvas's own chrome draws its icons at a thinner stroke than the app's, as a design
      // tool's panels do: at 12–16 px a stroke of 2 reads bolder than the words beside it.
      // Clipped, never scrolled: a focus or a scrollIntoView inside would slide the whole stage out
      // of its frame (4.8), where the view moves only by its transform.
      className={`@container relative min-w-0 flex-1 touch-none overflow-clip contain-strict bg-muted outline-ring select-none data-tabbed:outline-2 data-tabbed:-outline-offset-2 not-data-tabbed:outline-none [&_[data-canvas-chrome]_svg.lucide]:[stroke-width:1.5] data-through-note:[&_[data-says=note],&_[data-says=note]_*]:pointer-events-none data-through-plate:[&_[data-says=plate],&_[data-says=plate]_*]:pointer-events-none ${CURSORS[tool] ?? "cursor-default"}`}
      ref={setStage}
      role="application"
      tabIndex={0}
    >
      <BarGiveWay value={giveWay}>
        {/* The keys walk the canvas as the eye does: the corner bar, the view's bar (drawn by
          `HandMarks` into its seat here), what stands on the canvas, then the tool bar. Both bars
          stand over what the canvas draws. */}
        <div
          className="absolute top-3 z-1 empty:hidden"
          ref={setLeftBar}
          // With the view's bar under it, the row is its own.
          style={{ left: BAR_EDGE, maxWidth: giveWay >= BARS_STACKED ? undefined : leftRoom }}
        >
          {past ? (
            // An earlier state looked at: the corner is its own bar, back to now first.
            past
          ) : handed ? null : onBack || open || sign ? (
            <Toolbar aria-label="Design" data-canvas-chrome size="stage">
              {onBack ? (
                <Tip label="All designs" side="bottom">
                  <Button aria-label="All designs" onClick={onBack} size="icon-sm" variant="ghost">
                    <ChevronLeftIcon aria-hidden />
                  </Button>
                </Tip>
              ) : null}
              {/* Each of the left card's pages has its own press: it opens that page, and closes it
                again. No press ever opens another page than the one it names. */}
              {open
                ? columnPagesOf(sourceState).map((each) => {
                    const shown =
                      each.page === "history"
                        ? historyShown
                        : listShown && columnPage === each.page;
                    const press = () => {
                      if (shown) {
                        setLayersOpen(false);
                        return;
                      }
                      store.getState().setColumnPage(each.page);
                      setFront("list");
                    };
                    return (
                      <span
                        // Layers stays at every width; the other two go behind the bar's dots.
                        className={
                          each.page === "layers"
                            ? "contents"
                            : barFolded
                              ? "hidden"
                              : "contents @max-lg:hidden"
                        }
                        key={each.page}
                      >
                        <Tip
                          keys={
                            each.page === "layers" ? actIn(hand.acts, "layers")?.keys : undefined
                          }
                          label={each.name}
                          side="bottom"
                        >
                          <Button
                            aria-label={each.name}
                            aria-pressed={shown}
                            data-pressed={shown || undefined}
                            onClick={press}
                            size="icon-sm"
                            variant="ghost"
                          >
                            <each.Icon aria-hidden />
                          </Button>
                        </Tip>
                      </span>
                    );
                  })
                : null}
              {open && mayEdit ? <UndoPresses folded={barFolded} /> : null}
              {open ? (
                <span className={barFolded ? "contents" : "contents @lg:hidden"}>
                  <BarMore
                    zoom={zoomBehind}
                    onPage={(page) => {
                      store.getState().setColumnPage(page);
                      setFront("list");
                    }}
                  />
                </span>
              ) : null}
              {sign}
              {open ? <LookingLine look={look} /> : null}
            </Toolbar>
          ) : null}
        </div>
        <div className="contents" ref={setRightSeat} />
        <div className="pointer-events-none absolute inset-0 overflow-clip" ref={worldLayer}>
          <div
            className={`absolute top-0 left-0 origin-top-left will-change-transform ${shown ? "pointer-events-auto" : ""}`}
            ref={world}
            style={arrives(shown)}
          >
            <ScreenFrames source={source} tailwind={tailwind} />
            {beside}
          </div>
        </div>
        {/* Over the frames: a page coming live draws under its picture, and is shown whole by the
          picture going, in one frame. */}
        <div className="pointer-events-none absolute inset-0" style={arrives(shown)}>
          <StageCanvas />
        </div>
        {/* What was seen last, while the design is read: the canvas takes over once it stands. */}
        <KeptPicture keeps={keeps} onKept={setKept} />
        {/* What follows the view on the stage: names, marks, notes, pointers, the words written. */}
        <div className="contents" ref={viewLayer}>
          <div className="pointer-events-none absolute inset-0" style={arrives(shown)}>
            {shown ? <hand.PageAids /> : null}
            {shown ? <CanvasOverlay /> : null}
          </div>
          {/* Under the pointers: the page who is about to draw will draw on. */}
          {sourceState === "gone" ||
          sourceState === "refused" ||
          (sourceState === "reading" && !coming) ? null : coming ? (
            // The page the Mate is about to draw stands there already, and says who is coming;
            // their faces stand in the corner bar until their calls name a page.
            <FirstSheet starting title={startingWords}>
              <Spinner aria-label={startingWords} size="md" />
              {fileComing ? (
                <span className="min-h-5">
                  <Text variant="note">{howFar ?? "Reading the file"}</Text>
                </span>
              ) : null}
            </FirstSheet>
          ) : !hasScreens ? (
            <FirstSheet
              title={
                mayEdit
                  ? onAsk && mate !== undefined
                    ? `Tell ${mate} what to draw`
                    : "Nothing is drawn here yet"
                  : "Nothing is drawn here yet"
              }
            >
              {onAsk && mayEdit ? (
                <div
                  className="pointer-events-auto flex flex-wrap justify-center gap-2"
                  data-canvas-chrome
                >
                  {FIRST_SCREENS.map((first) => (
                    <Button
                      key={first.label}
                      onClick={() => onAsk(first.ask)}
                      size="sm"
                      variant="secondary"
                    >
                      {first.label}
                    </Button>
                  ))}
                </div>
              ) : null}
              {mayEdit ? (
                // One line of words that wraps as words do, the key among them.
                <Text variant="note">
                  or press <Kbd>F</Kbd> and draw a frame yourself
                </Text>
              ) : null}
            </FirstSheet>
          ) : null}
          {shown ? <hand.Rulers /> : null}
          <HandMarks
            barRef={setRightBar}
            barSeat={rightSeat}
            bars={bars}
            onStop={onStopHand}
            room={room}
            stage={stage}
            view={
              open ? (
                <>
                  {/* Who else may see it stands next to who is here; then the view's own presses. */}
                  {share}
                  {/* Held while the design is read, so the bar never widens under the hand. */}
                  {hasScreens || sourceState === "reading" ? (
                    <PlayPresses
                      onOpen={onOpen}
                      reading={sourceState === "reading"}
                      visitor={handed && !mayEdit}
                    />
                  ) : null}
                  <PageChooser />
                  {zoomBehind ? null : <ZoomMenu />}
                  {inspector && roomForOne ? (
                    <Tip label="Properties" side="bottom">
                      <Button
                        aria-label="Properties"
                        aria-pressed={propertiesOpen}
                        data-pressed={propertiesOpen || undefined}
                        onClick={() => {
                          if (propertiesOpen) beginElse(store, "panel");
                          setPropertiesOpen(!propertiesOpen);
                        }}
                        size="icon-sm"
                        variant="ghost"
                      >
                        <PanelRightIcon aria-hidden />
                      </Button>
                    </Tip>
                  ) : null}
                </>
              ) : null
            }
          />
          <NamedMark />
          <div
            className="pointer-events-none absolute inset-0 overflow-hidden *:pointer-events-auto"
            style={arrives(shown)}
          >
            <hand.Notes assets={assets} mate={mate} onAsk={onAsk} room={room} />
          </div>
          <JoinedShapes />
          <hand.OnStage onAsk={onAsk} />
        </div>
        <hand.Menus
          host={{
            ask: onAsk,
            find: () => hand.findLayer(store),
            agent,
            ...hostActs,
          }}
          stage={stage}
        />
        {sourceState === "reading" && !coming && kept === "none" ? (
          <div className="absolute inset-0 grid place-items-center">
            <Spinner aria-label="Reading the design" size="md" />
          </div>
        ) : sourceState === "gone" ? (
          <Standing title="This design is gone">
            Its files are no longer in this Mate's code: they were deleted, or another branch is
            open.
          </Standing>
        ) : sourceState === "refused" ? (
          <Standing title="This design cannot be opened">
            You may not see this Mate's files.
          </Standing>
        ) : null}
        {/* The notice of new pages out of view, and whom the view follows: between the bars where
          they have room, else under them
          (`useBarsGiveWay`); unseen until it is placed, then it fades in there and glides to each
          new place. */}
        <div
          className={cn(
            "absolute top-0 left-0 flex w-max items-center gap-2 duration-200 ease-out empty:hidden motion-reduce:transition-none",
            noticeSpot?.glides === true ? "transition-[transform,opacity]" : "transition-opacity",
          )}
          ref={setNoticeSlot}
          style={{
            transform: `translate(${String(noticeSpot?.x ?? 0)}px, ${String(noticeSpot?.y ?? 0)}px)`,
            opacity: noticeSpot === null ? 0 : 1,
          }}
        >
          {open && !past && !handed ? <hand.NewPages /> : null}
          {open && !past ? <FollowingLabel /> : null}
        </div>
        {open && !handed ? <hand.LayersFloat folded={!listShown} /> : null}
        {!past && open ? <StandingLine /> : null}
        {inspector ? (
          <SheetReading>
            <PropertiesColumn
              acts={<hand.HeadActs />}
              // A picture's presses (Edit photo, as a page's Build, and its sign) stand on the name's
              // line, so an element's head is as tall as any other's and nothing under it moves
              // from one selection to the next.
              more={
                <>
                  {picture}
                  <hand.PhoneSign phone={phone} />
                  <hand.HeadBuild onBuild={onBuild} />
                  <hand.HeadMore designAct={hostActs?.designAct} onBuild={onBuild} />
                </>
              }
              room={propertiesRoom}
              shown={propertiesShown}
            >
              {inspector}
            </PropertiesColumn>
          </SheetReading>
        ) : null}
        {sheet === "list" ? (
          <hand.CanvasSheet
            closeLabel="Close the column"
            key="list"
            label={COLUMN_PAGES.find((each) => each.page === columnPage)?.name ?? "Layers"}
            layers
            line={
              <>
                <Text variant="heading">
                  {COLUMN_PAGES.find((each) => each.page === columnPage)?.name}
                </Text>
                {/* The chosen thing's name turns the sheet to its properties; Layers stays open
                  behind its press in the bar. */}
                {selected ? <hand.SelectionName onOpen={() => setFront("inspector")} /> : null}
              </>
            }
            onClose={() => setLayersOpen(false)}
            onUp={setSheetUp}
            up={sheetUp}
          >
            <hand.SystemColumn />
          </hand.CanvasSheet>
        ) : sheet === "inspector" ? (
          <hand.CanvasSheet
            closeLabel="Select nothing"
            key="inspector"
            label="Inspector"
            line={
              <SheetReading>
                {/* The same head as the column's: where the thing stands, over its name. */}
                <span className="flex min-w-0 flex-1 flex-col justify-center">
                  {/* Folded, the line is one press that opens the sheet: its parts are words. */}
                  <span className="flex min-w-0" inert={!sheetUp}>
                    <hand.WhereIAm />
                  </span>
                  <span className="flex min-w-0">
                    <hand.SelectionName />
                  </span>
                </span>
                {versions ? (
                  <hand.KeepVersion />
                ) : (
                  <>
                    {/* Open, the sheet's own fields say the values: a page's seat is its act's. */}
                    {sheetUp && page ? null : <hand.SheetValues onUp={() => pullInspector(true)} />}
                    {sheetUp ? <hand.HeadBuild onBuild={onBuild} /> : null}
                  </>
                )}
                <hand.PhoneSign phone={phone} />
              </SheetReading>
            }
            onClose={() => store.getState().select(NOTHING_SELECTED)}
            onUp={pullInspector}
            up={sheetUp}
          >
            <SheetReading>
              {/* What can be done with it, as under the column's name; nothing where there is none. */}
              <div className="flex shrink-0 border-b border-rule px-3 py-2 has-[>:empty]:hidden">
                <hand.HeadActs picture={picture} />
              </div>
              <hand.InspectorInSheet value>{inspector}</hand.InspectorInSheet>
            </SheetReading>
          </hand.CanvasSheet>
        ) : null}
        <div
          className="pointer-events-none absolute bottom-3 flex flex-col items-center gap-2"
          style={{
            // In the canvas's middle, where they never move; on a narrow one between the cards.
            ...toolsBetween(stageWidth, insetLeft, insetRight),
            // The tools stand in the middle of the room the columns leave, and go there with them.
            ...slideWith(insetLeft + insetRight > footInsets.current, [
              "translate",
              "left",
              "right",
            ]),
            // On a sheet they ride on it, under a finger too (`SHEET_RISE`, the sheet's own glide).
            // Where the properties come as a sheet they stand over its folded line, a sheet there or
            // not: a pick and an unpick never move them under a thumb, and the phone's home bar
            // never has them.
            ...(roomForOne || !open
              ? {}
              : {
                  translate: `0 calc(max(var(${SHEET_RISE}, 0px), ${String(SHEET_LINE)}px + env(safe-area-inset-bottom)) * -1)`,
                  transition: prefersReducedMotion()
                    ? "none"
                    : `translate var(${SHEET_GLIDE}, 200ms) ${MOTION.easing.out}`,
                }),
          }}
        >
          {/* In the middle of a wide canvas it keeps clear of the cards on either side. */}
          <hand.BringBackOffers
            room={
              stageWidth >= TOOLS_STAY_FROM && Number.isFinite(stageWidth)
                ? stageWidth - 2 * (Math.max(insetLeft, insetRight) + 12)
                : undefined
            }
          />
          <Brought />
          <Notice />
          {open ? (
            <div className="pointer-events-auto" data-canvas-tools ref={setTools}>
              {handed && !mayEdit ? (
                <VisitorPlay onOpen={onOpen} />
              ) : (
                <CanvasToolbar
                  ask={
                    onAsk && mate !== undefined ? (
                      <hand.AskPress
                        mate={mate}
                        models={agent?.subagentModels ?? null}
                        onAsk={onAsk}
                        phone={phone}
                      />
                    ) : null
                  }
                  pageTool={pageTool}
                />
              )}
            </div>
          ) : null}
        </div>
      </BarGiveWay>
    </div>
  );
}

/**
 * What the canvas says in place of a design: nothing drawn yet, gone, refused. A card on the
 * ground, so the words stand on something.
 */
function Standing({
  title,
  action,
  children,
}: {
  readonly title: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
      <div className="pointer-events-auto w-90 max-w-full" data-canvas-chrome>
        <Card size="md">
          <EmptyState action={action} size="list" title={title}>
            {children}
          </EmptyState>
        </Card>
      </div>
    </div>
  );
}

/** The properties card's width. */
const INSPECTOR_ROOM = 264;
/** What the column is wider by under a finger (its fields type at 16 px there). */
const INSPECTOR_FINGER_MORE = 44;

/** The left card's pages, as their presses and the sheet's head name them. */
const COLUMN_PAGES = [
  { page: "layers", name: "Layers", Icon: LayersIcon },
  { page: "components", name: "Components", Icon: ComponentIcon },
  { page: "variables", name: "Variables", Icon: VariableIcon },
  { page: "history", name: "History", Icon: HistoryIcon },
] as const;

/**
 * The pages a design offers as it stands: drawn as the project saved it while its Mate is away, it
 * has no history to read (the Mate reads it), so no press opens one.
 */
const columnPagesOf = (state: DesignSource["state"]) =>
  state === "saved" ? COLUMN_PAGES.filter((each) => each.page !== "history") : COLUMN_PAGES;

/**
 * What the corner bar has no room for on a narrow canvas, behind one press and named in full: the
 * left card's other pages, forward in the person's own changes, and the zoom where its number has
 * no room beside who is at work (`useBarsGiveWay`). Undo and Stop never go behind it.
 */
function BarMore({
  onPage,
  zoom,
}: {
  readonly onPage: (page: Exclude<(typeof COLUMN_PAGES)[number]["page"], "layers">) => void;
  readonly zoom: boolean;
}) {
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const state = useDesignSession((s) => s.sourceState);
  return (
    <Menu>
      <MenuTrigger render={<Button aria-label="More" size="icon-sm" variant="ghost" />}>
        <EllipsisIcon aria-hidden />
      </MenuTrigger>
      <MenuPopup align="start" side="bottom">
        {columnPagesOf(state).map((each) =>
          each.page === "layers" ? null : (
            <MenuItem key={each.page} onClick={() => onPage(each.page)}>
              <each.Icon aria-hidden />
              {each.name}
            </MenuItem>
          ),
        )}
        {mayEdit ? (
          <>
            <MenuSeparator />
            <RedoItem />
          </>
        ) : null}
        {zoom ? (
          <>
            <MenuSeparator />
            <ZoomGroup />
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

/** From the stage's edge to its corner bar. */
const BAR_EDGE = 12;

/**
 * How wide the corner bar may be: up to the view's bar and apart from it, so that it never lies on
 * it at any width (its words give way first).
 */
function useLeftRoom(stage: HTMLElement | null, right: HTMLElement | null): number | undefined {
  const [room, setRoom] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (!stage || !right) return;
    const read = () =>
      setRoom(
        Math.max(
          0,
          Math.floor(
            right.getBoundingClientRect().left -
              stage.getBoundingClientRect().left -
              BAR_EDGE -
              BARS_APART,
          ),
        ),
      );
    const observer = new ResizeObserver(read);
    for (const each of [stage, right]) observer.observe(each);
    return () => observer.disconnect();
  }, [stage, right]);
  return room;
}

/** Where an element stands from the window's left, no glide it is in counted. */
const leftOf = (element: HTMLElement): number =>
  element.offsetLeft +
  (element.offsetParent instanceof HTMLElement ? leftOf(element.offsetParent) : 0);

/**
 * Everything about what is selected, docked at the canvas's right edge while the person has it
 * open. The pages stand still as it comes and goes: it takes the room at the edge, the view keeps
 * what was chosen wholly under it gives way (`useGiveWay`) and a fit keeps to the room left.
 */
function PropertiesColumn({
  children,
  acts,
  more,
  room,
  shown,
}: {
  readonly children: ReactNode;
  /** What can be done with the thing in hand, under its name. */
  readonly acts: ReactNode;
  /** The rest of it, behind one press at the name's end. */
  readonly more: ReactNode;
  /** Its room is kept at the canvas's edge, shown or still to come. */
  readonly room: boolean;
  readonly shown: boolean;
}) {
  const hand = use(CanvasHandContext);
  const setInsetRight = useDesignSession((s) => s.setInsetRight);
  const selected = useDesignSession((s) => s.selection.kind !== "none");
  // Under a finger its fields type at 16 px (the kit's, so a browser never zooms into one): it is
  // wider by as much, or "1D1713" reads "1D171".
  const coarse = useMediaQuery("(pointer: coarse)");
  useEffect(() => {
    setInsetRight(room ? INSPECTOR_ROOM + CARD_EDGE + (coarse ? INSPECTOR_FINGER_MORE : 0) : 0);
  }, [coarse, room, setInsetRight]);
  useEffect(() => () => setInsetRight(0), [setInsetRight]);
  const most = useDesignSession(cardMost);
  const slide = useSlide(shown, "right");
  if (!slide.mounted) return null;
  return (
    <div
      className="absolute flex w-66 flex-col pointer-coarse:w-77"
      data-canvas-chrome
      inert={!shown}
      ref={slide.ref}
      style={{
        top: CARD_TOP,
        right: CARD_EDGE,
        maxHeight: most,
        ...slide.style,
      }}
      onKeyDown={(event) => {
        const target = event.target as HTMLElement;
        // A popover's own Escape (a colour's, a shader's picker) bubbles here through React from
        // its portal: it closes that popover and leaves the keys where the popover gives them.
        if (
          event.key !== "Escape" ||
          event.defaultPrevented ||
          !event.currentTarget.contains(target) ||
          target.isContentEditable ||
          target.matches("input, textarea, select")
        ) {
          return;
        }
        // Escape out of its fields gives the keys back to the canvas; the card stays: only the
        // person's press on the bar closes it.
        event.stopPropagation();
        event.currentTarget
          .closest<HTMLElement>('[role="application"]')
          ?.focus({ preventScroll: true });
      }}
      // A field left by Enter or Escape gives the keys back to the canvas: the next arrow nudges.
      onBlur={(event) => {
        if (event.relatedTarget !== null) return;
        event.currentTarget
          .closest<HTMLElement>('[role="application"]')
          ?.focus({ preventScroll: true });
      }}
    >
      <Card className="min-h-0" variant="float">
        {/* Its head: where the thing stands, its name, whole, and under it what can be done with
          it. */}
        <header className="flex shrink-0 flex-col gap-1 border-b border-rule px-3 py-2.5">
          {selected ? <hand.WhereIAm /> : null}
          <div className="flex h-7 items-center gap-1">
            {selected ? <hand.SelectionName /> : <DesignName />}
            {/* Its sign ends on the line every field under it ends on. */}
            <span className="-me-1.25 flex shrink-0 empty:hidden">{more}</span>
          </div>
          {selected ? acts : null}
        </header>
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </Card>
    </div>
  );
}

/** One choice, whatever object holds it: a choice made again is the same one. */
const selectionKey = (selection: CanvasSelection): string =>
  selection.kind === "none"
    ? ""
    : selection.kind === "screens"
      ? `s ${selection.screens.join(" ")}`
      : `n ${selection.screen} ${selection.nodes.join(" ")}`;

/** The column's head with nothing in hand: the design itself, by its name. */
function DesignName() {
  const name = useDesignSession(designNameOf);
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <DesignIcon
        aria-hidden
        className="size-3.5 shrink-0 text-muted-foreground [stroke-width:1.5]"
      />
      <span className="min-w-0 truncate font-semibold text-foreground text-line">{name}</span>
    </span>
  );
}

/**
 * A design opened to look, said where the corner says where one is: whose it is, and the one way
 * on ("Ana's design · Edit in Mira"), or "View only". Nothing on a design the person may edit.
 */
function LookingLine({ look }: { readonly look: DesignCanvasProps["look"] }) {
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const reading = useDesignSession((s) => s.sourceState === "reading");
  const editAsked = useDesignSession((s) => s.editAsked);
  const press = useRef<HTMLButtonElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  // A double press to change what one may only look at: the way to edit lights up, no words; with
  // none (its Mate's read on its way, editing begins with it), the line that says why.
  const seen = useRef(editAsked);
  useEffect(() => {
    if (editAsked === seen.current) return;
    seen.current = editAsked;
    (press.current ?? line.current)?.animate(
      [
        {
          boxShadow: "0 0 0 0 var(--color-info)",
          backgroundColor: "color-mix(in oklab, var(--color-info) 18%, transparent)",
        },
        { boxShadow: "0 0 0 6px transparent", backgroundColor: "transparent" },
      ],
      { duration: 700, easing: "ease-out" },
    );
  }, [editAsked]);
  // Nothing is said before the design is read: who may change it is not known yet, and a word
  // said then would give way to another a moment later.
  if (mayEdit || (look === undefined && reading)) return null;
  const looking = look ?? { words: "View only", press: null };
  return (
    <>
      <Separator className="mx-1 h-4" orientation="vertical" />
      <span className="flex h-7 min-w-0 items-center rounded-control px-2" ref={line}>
        <Text truncate variant="remark">
          {looking.words}
        </Text>
      </span>
      {looking.control ?? null}
      {looking.press?.wakes ? (
        <Button
          aria-busy={looking.press.busy || undefined}
          disabled={looking.press.busy}
          onClick={looking.press.onPress}
          size="xs"
          variant="ghost"
        >
          {looking.press.busy ? <Spinner aria-hidden /> : null}
          {looking.press.label}
        </Button>
      ) : looking.press ? (
        <Tip label={looking.press.does ?? looking.press.label} side="bottom">
          <Button onClick={looking.press.onPress} ref={press} size="xs" variant="ghost">
            {looking.press.label}
            <ChevronRightIcon aria-hidden />
          </Button>
        </Tip>
      ) : null}
    </>
  );
}

/**
 * Where the first screen will stand: a blank page on the canvas, at a page's shape, holding what
 * is said while there is none (what to do first, or who is about to draw).
 */
function FirstSheet({
  starting = false,
  title,
  children,
}: {
  /** Somebody is about to draw: the words stand higher, their pointers wait under them. */
  readonly starting?: boolean;
  readonly title: string;
  readonly children: ReactNode;
}) {
  const place = useDesignSession(useShallow(firstSheetPlace));
  const beside = useDesignSession((s) => s.insetLeft + s.insetRight > 0);
  // On a page of the design's own the words go with the view, at once.
  const onPage = useDesignSession((s) => s.places.size > 0);
  return (
    // The canvas's own hands reach through the page: a frame is drawn on it as beside it.
    <div
      className={`pointer-events-none absolute flex flex-col items-center gap-4 bg-background px-6 text-center ring-1 ring-foreground/10 ${starting ? "" : "justify-center py-6"}`}
      style={{
        left: place.left,
        top: place.top,
        width: place.width,
        minHeight: place.height,
        ...(starting ? { paddingTop: place.words } : {}),
        ...(onPage ? {} : slideWith(beside, ["left", "width"])),
      }}
    >
      <Text variant="headline">{title}</Text>
      {children}
    </div>
  );
}

/**
 * What stands true of the whole design right now: a library gone (whom the view follows is said on
 * the top edge, `FollowingLabel`). That its Mate
 * is away is said by the design's sign in the bar, where its saving is said.
 */
function StandingLine() {
  const libraryGone = useDesignSession((s) => libraryStanding(s).kind === "gone");
  // Edits waiting for the Mate are kept in the browser; only where it could not keep them does
  // leaving the page ask first, as the browser does.
  const held = useDesignSession((s) => s.heldForMate);
  const unkept = useDesignSession((s) => s.unkept);
  useEffect(() => {
    if (!held || !unkept) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [held, unkept]);
  if (!libraryGone) return null;
  return (
    <div
      className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2"
      data-canvas-chrome
    >
      <LibraryGone />
    </div>
  );
}

const NOTICE_MS = 6000;
const UNDO_NOTICE_MS = 10000;

function Notice() {
  const notice = useDesignSession((s) => s.notice);
  const dismiss = useDesignSession((s) => s.dismissNotice);
  return notice === null ? null : (
    <NoticeCard
      key={notice.id}
      // One that carries an Undo stands long enough to be reached; a line of something taken
      // until its way back comes (`toldOnce`).
      lasts={notice.lasts ?? (notice.takesBack === undefined ? NOTICE_MS : UNDO_NOTICE_MS)}
      onRead={notice.working ? null : dismiss}
      working={notice.working}
    >
      {notice.text}
      {notice.takesBack === undefined ? null : <NoticeUndo change={notice.takesBack} />}
    </NoticeCard>
  );
}

/** A notice's Undo: takes back the change it told of, while that change can still be taken back. */
function NoticeUndo({ change }: { readonly change: number }) {
  const there = useDesignSession((s) => s.undo.some((each) => each.id === change));
  const takeBack = useDesignSession((s) => s.takeBackChange);
  const dismiss = useDesignSession((s) => s.dismissNotice);
  if (!there) return null;
  return (
    <Button
      onClick={() => {
        takeBack(change);
        dismiss();
      }}
      size="xs"
      variant="ghost"
    >
      Undo
    </Button>
  );
}

/** Somebody brought the design back; over what of the person's went with it, `BringBackOffers` says it. */
function Brought() {
  const brought = useDesignSession((s) => (s.offers.length === 0 ? s.brought : null));
  const writing = useDesignSession((s) => s.editingText !== null);
  const dismiss = useDesignSession((s) => s.dismissBrought);
  return brought === null ? null : (
    <NoticeCard key={brought} onRead={writing ? null : dismiss}>
      {brought} What stood until now is in its history.
    </NoticeCard>
  );
}

function NoticeCard(props: {
  /** Takes it away once it was up long enough to read; null: it stands. */
  readonly onRead: (() => void) | null;
  /** How long it is up before it is taken away. */
  readonly lasts?: number;
  readonly working?: boolean | undefined;
  readonly children: ReactNode;
}) {
  const { onRead, lasts = NOTICE_MS } = props;
  useEffect(() => {
    if (onRead === null) return;
    const timer = setTimeout(onRead, lasts);
    return () => clearTimeout(timer);
  }, [lasts, onRead]);
  return (
    <div
      className="pointer-events-auto max-w-120 animate-arrive motion-reduce:animate-none"
      data-canvas-chrome
      role="status"
    >
      <Card variant="float">
        <span className="flex min-h-9 items-center gap-2 px-3 py-1 text-caption whitespace-pre-line text-foreground has-[button]:pe-1">
          {props.working ? <Spinner /> : null}
          {props.children}
        </span>
      </Card>
    </div>
  );
}

// ── Screens ────────────────────────────────────────────────────────────────────────────────────

function ScreenFrames({
  source,
  tailwind,
}: {
  readonly source: DesignSource;
  readonly tailwind: ComposeTailwind;
}) {
  const inputs = useComposeInputs(source);
  // Only live pages are frames (`stage/liveScreens.ts`), and those no longer live until the
  // stage holds their picture; every other page is its picture on the stage under them.
  const framed = useDesignSession(
    useShallow((s) => s.screens.filter((screen) => s.framed.includes(screen))),
  );
  return (
    <>
      {framed.map((screen) => (
        <CanvasScreen inputs={inputs} key={screen} screen={screen} tailwind={tailwind} />
      ))}
    </>
  );
}

/** The canvas shown, chosen from the design's canvases (its manifest's `pages`); only once there are two. */
function PageChooser() {
  const store = useDesignSessionStore();
  const pages = useDesignSession(useShallow((s) => s.manifest.pages.map((page) => page.name)));
  const page = useDesignSession((s) => s.page);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  if (pages.length < 2) return null;
  const shown = page !== null && pages.includes(page) ? page : pages[0]!;
  return (
    <Menu>
      <MenuTrigger
        render={<Button aria-label={`Canvas: ${shown}. Change it`} size="sm" variant="ghost" />}
      >
        <span className="max-w-40 truncate">{shown}</span>
        <ChevronDownIcon aria-hidden />
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuRadioGroup
          onValueChange={(value) => {
            if (typeof value === "string") store.getState().setPage(value);
          }}
          value={shown}
        >
          {pages.map((name) => (
            <MenuRadioItem closeOnClick key={name} value={name}>
              {name}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        {mayEdit ? (
          <>
            <MenuSeparator />
            <MenuItem
              onClick={() => {
                const state = store.getState();
                state.moveToPage([], nextPageName(state.manifest.pages));
              }}
            >
              New canvas
            </MenuItem>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

/** Play from where the canvas stands: the folder's page at a link, else the player. */
function startPlay(store: DesignSessionStore, onOpen: DesignCanvasProps["onOpen"]) {
  const from = playFrom(store.getState());
  if (onOpen && from !== null) onOpen(from);
  else play(store.getState());
}

/** A design has something to play: more than one page, or a press that leads somewhere. */
const designPlays = (s: DesignSession) =>
  s.screens.filter((screen) => designFileKind(screen) === "screen").length > 1 ||
  s.screens.some((screen) =>
    /\b(?:data-go|data-open)=|\bhref="[^"#]+\.html?"/u.test(s.files.get(screen)?.text ?? ""),
  );

/**
 * For one who only looks at a design handed on, under a finger: no tools (a finger moves the
 * canvas), Play as the one big press where they stood, when the design has something to play.
 */
function VisitorPlay({ onOpen }: { readonly onOpen: DesignCanvasProps["onOpen"] }) {
  const store = useDesignSessionStore();
  const playable = useDesignSession(designPlays);
  if (!playable) return null;
  return (
    <div className="hidden pointer-coarse:flex">
      <Button onClick={() => startPlay(store, onOpen)} size="lg" variant="primary">
        <PlayIcon aria-hidden />
        Play
      </Button>
    </div>
  );
}

/**
 * Play, and Present for a design that has slides: the canvas's own acts, as ⌘P and the right
 * press run them.
 */
function PlayPresses({
  onOpen,
  reading,
  visitor,
}: {
  readonly onOpen: DesignCanvasProps["onOpen"];
  /** The design is still read: Play stands, not yet pressable. */
  readonly reading: boolean;
  /** One who only looks at a design handed on: under a finger Play is the big press below. */
  readonly visitor: boolean;
}) {
  const store = useDesignSessionStore();
  const slides = useDesignSession((s) => s.manifest.slides.length > 0);
  const playable = useDesignSession(designPlays);
  const start = () => startPlay(store, onOpen);
  return (
    <>
      <span className={visitor && playable ? "contents pointer-coarse:hidden" : "contents"}>
        <Tip keys="⌥⌘↵" label="Play" side="bottom">
          <Button aria-label="Play" disabled={reading} onClick={start} size="xs" variant="ghost">
            <PlayIcon aria-hidden />
            <span className="@max-md:hidden">Play</span>
          </Button>
        </Tip>
      </span>
      {slides ? (
        <Tip label="Present" side="bottom">
          <Button
            aria-label="Present"
            onClick={() => present(store.getState())}
            size="icon-sm"
            variant="ghost"
          >
            <PresentationIcon aria-hidden />
          </Button>
        </Tip>
      ) : null}
    </>
  );
}

const CanvasScreen = memo(function CanvasScreen({
  screen,
  inputs,
  tailwind,
}: {
  readonly screen: string;
  readonly inputs: ComposeInputs;
  readonly tailwind: ComposeTailwind;
}) {
  const store = useDesignSessionStore();
  // A page a hand wrote before it had a frame opens on what it showed, and the write reaches the
  // frame drawn in, its writer's pointer walking it.
  const [from, setFrom] = useState(() => store.getState().drawnFrom(screen));
  useEffect(() => {
    store.getState().openedOn(screen);
    setFrom(null);
  }, [screen, store]);
  const now = useDesignSession((s) => s.files.get(screen)?.text ?? "");
  const text = from ?? now;
  // Drawn at once on every page a hand's step touches (a component's or the theme's too), as at
  // its maker's; a text written with no hand known walks in.
  const own = useDesignSession((s) => s.drawnBy === "hand");
  const place = useDesignSession((s) => s.places.get(screen));
  // Where it stands in hand (`heldPageBox`): pulled, sized, or a loose text being written.
  const at = useDesignSession(
    useShallow((s) => {
      const box = s.places.get(screen);
      return box && heldPageBox(s, screen, { ...box, height: s.heights.get(screen) ?? box.height });
    }),
  );
  // A component's card wears the page it is used on: its ground, ink, font, theme and width.
  const shownKey = useDesignSession((s) => JSON.stringify(shownAsOf(s, screen)));
  const shown = useMemo(() => JSON.parse(shownKey) as ShownAs, [shownKey]);
  const title = useDesignSession((s) => s.screenName(screen));
  const glide = useDesignSession((s) => s.gliding);
  const built = use(HandedFrames)?.rules.get(screen);
  // The frame keeps the page it first loaded; each later one (a theme shown too: a variant can
  // follow it) reaches it as a morph, never a reload.
  // Each element's design id, for the text they belong to: the frame pairs elements by them.
  const ids = useDesignSession((s) => (from === null ? s.files.get(screen)?.ids : undefined));
  const named = useMemo(() => {
    const tree = ids === undefined ? null : store.getState().tree(screen);
    if (ids === undefined || tree === null) return undefined;
    const order = elementOrder(tree);
    return order.length === ids.length
      ? new Map(order.map((node, at) => [node, ids[at]!] as const))
      : undefined;
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the tree is the text's, read by it
  }, [ids, text, screen, store]);
  const composed = useMemo(
    () => composeFrame(text, inputs, tailwind, built, shown, undefined, named),
    [text, inputs, tailwind, built, shown, named],
  );
  if (!place || !at) return null;
  return (
    <ScreenFrame
      animate={!own && !prefersReducedMotion()}
      marked={!own}
      composed={composed}
      glide={glide}
      height={at.height}
      place={at}
      screen={screen}
      text={text}
      ids={ids}
      title={title}
    />
  );
});

// ── Talking to the frames ──────────────────────────────────────────────────────────────────────

/** Each frame measures the elements the canvas draws over: selected, hovered, typed in, dragged. */
function useFrameWatching(store: DesignSessionStore) {
  useEffect(() => {
    const sent = new Map<string, string>();
    // Each text of a screen by a number of its own, for the key of what was told.
    const texts = new WeakMap<object, number>();
    let lastText = 0;
    const textId = (state: ReturnType<typeof store.getState>, screen: string) => {
      const file = state.files.get(screen);
      if (file === undefined) return 0;
      let id = texts.get(file);
      if (id === undefined) texts.set(file, (id = ++lastText));
      return id;
    };
    const update = () => {
      const state = store.getState();
      const wanted = new Map<string, Set<string>>();
      const add = (screen: string, node: string | null | undefined) => {
        if (!node) return;
        const set = wanted.get(screen) ?? new Set();
        set.add(node);
        wanted.set(screen, set);
      };
      if (state.selection.kind === "nodes") {
        for (const node of state.selection.nodes) add(state.selection.screen, node);
        for (const page of state.selection.also ?? [])
          for (const node of page.nodes) add(page.screen, node);
      }
      if (state.hover?.node) add(state.hover.screen, state.hover.node);
      if (state.editingText && !state.editingText.gone)
        add(state.editingText.screen, state.editingText.node);
      if (state.drag?.kind === "move" || state.drag?.kind === "resize") {
        for (const node of state.drag.nodes) add(state.drag.screen, node);
      }
      // The boxes the Mate makes a picture or video into: the canvas draws over them.
      for (const making of state.making)
        add(making.screen, elementOfId(state, making.screen, making.element));
      // The elements the selection's prototype lines start from.
      for (const way of selectedWays(state.selection, state.tree, state.screens)) {
        add(way.screen, way.node);
      }
      for (const screen of new Set([...sent.keys(), ...wanted.keys()])) {
        const nodes = [...(wanted.get(screen) ?? [])].toSorted();
        // A name means an element of one text: in the next one the same name may be another (a
        // wrap's new frame takes its child's), so a changed text is told again.
        const key = nodes.length === 0 ? "" : `${nodes.join(",")}@${textId(state, screen)}`;
        if ((sent.get(screen) ?? "") === key) continue;
        const port = state.frame(screen);
        if (!port) continue;
        port.post({ kind: "watch", nodes });
        if (key === "") sent.delete(screen);
        else sent.set(screen, key);
      }
    };
    update();
    return store.subscribe((state, previous) => {
      if (
        state.selection !== previous.selection ||
        state.hover !== previous.hover ||
        state.editingText !== previous.editingText ||
        state.drag !== previous.drag ||
        state.heights !== previous.heights ||
        state.files !== previous.files ||
        state.making !== previous.making
      ) {
        update();
      }
    });
  }, [store]);
}

/**
 * Each frame told whether its page moves (`pagesMoving`): every frame runs in from its load and then
 * stands, and the page in hand, or every page near the view while "Let pages move" is on, moves.
 */
function useFrameMotion(store: DesignSessionStore) {
  useEffect(() => {
    /** What each frame was last told, by its port: a frame made anew is told at once. */
    const told = new WeakMap<FramePort, boolean>();
    let queued = false;
    const update = () => {
      queued = false;
      const state = store.getState();
      const moving = pagesMoving(state, pagesMovePreference.read());
      for (const screen of state.screens) {
        const port = state.frame(screen);
        if (!port) continue;
        const asleep = !moving.has(screen);
        if (told.get(port) === asleep) continue;
        port.post({ kind: "sleep", asleep });
        told.set(port, asleep);
      }
    };
    const queue = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    };
    queue();
    const stopPreference = pagesMovePreference.subscribe(queue);
    const stop = store.subscribe((state, previous) => {
      if (
        state.view !== previous.view ||
        state.places !== previous.places ||
        state.viewport !== previous.viewport ||
        state.selection !== previous.selection ||
        state.hover?.screen !== previous.hover?.screen ||
        state.editingText !== previous.editingText ||
        state.drag !== previous.drag ||
        state.framed !== previous.framed ||
        state.painted !== previous.painted
      )
        queue();
    });
    return () => {
      stop();
      stopPreference();
    };
  }, [store]);
}

/**
 * The selected elements' looks, for the inspector; a screen alone selected answers its body's.
 * Asked again when the selection, its screen's words or its boxes change.
 */
/** How long the design must hold still before a following view refits it. */
/** How soon after a change the following view moves: changes meanwhile join that one move. */
const REFIT_AFTER_MS = 150;

/**
 * While the view is the canvas's own (`viewOwner.ts`), screens that come, go or grow, the hands
 * drawing or ending, pages of the app placed beside them and the stage settling its size ask it to
 * follow: a short while after the first change, so a stream of an agent's writes moves it in steps,
 * never on each write and never not at all. Never while the person types in a text or drags: it
 * follows once they let go. What floats over the stage's edges (the inspector, the list) never
 * moves it: it opens on a press, and nothing moves under the pointer.
 */
/** Room kept around what a turn keeps in sight: at the sides, and over and under it for the bars. */
const TURN_MARGIN = 24;
const TURN_MARGIN_TOP = 64;

/** Whether the window was on its side when a session's canvas last measured its room. */
const measured = new WeakMap<DesignSessionStore, { readonly landscape: boolean }>();
/** A turn of the window under way: the view and the room it began from, on the side it left. */
const turns = new WeakMap<
  DesignSessionStore,
  {
    readonly landscape: boolean;
    readonly view: DesignSession["view"];
    readonly viewport: DesignSession["viewport"];
  }
>();

function useFollowingFit(store: DesignSessionStore) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.viewOwner !== "canvas") return;
      const handLetGo =
        (previous.drag !== null && state.drag === null) ||
        (previous.editingText !== null && state.editingText === null) ||
        (previous.keysHeld && !state.keysHeld);
      if (
        !handLetGo &&
        state.screens === previous.screens &&
        state.places === previous.places &&
        state.heights === previous.heights &&
        state.manifest.live === previous.manifest.live &&
        state.hands === previous.hands &&
        state.viewport === previous.viewport
      ) {
        return;
      }
      // An empty design's first page: the view stands before it is ever painted.
      if (previous.places.size === 0 && state.places.size > 0) {
        state.refit();
        return;
      }
      if (timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        store.getState().refit();
      }, REFIT_AFTER_MS);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [store]);
}

/**
 * A card comes over the pages without moving the view. One exception: what was chosen, lying
 * under the card that its choice brought (the properties at the right, the sheet at the foot), and
 * the view gives way by the least it takes, in the card's own glide, once the press is over. Under
 * a mouse that is when it lies wholly under, and its edge comes in sight. Under a finger, which
 * covers what it taps, the tapped thing stands clear of the card: all of it where it fits beside
 * it, else the place tapped and a finger's reach around it. A text opened to be written in stands
 * clear of the foot, the sheet's and the keys' on the glass. The left card, opened by its own press, never
 * moves anything.
 */
function useGiveWay(store: DesignSessionStore, stage: HTMLElement | null) {
  useEffect(() => {
    if (!stage) return;
    let pending = false;
    let pressed = false;
    /** Where the last finger tapped on the pages, in the world; null for a mouse's press. */
    let tapped: { readonly x: number; readonly y: number } | null = null;
    const settle = () => {
      const state = store.getState();
      if (!pending || pressed || state.drag !== null) return;
      const { selection, view, viewport, insetLeft, insetRight, insetBottom } = state;
      const place = selection.kind === "nodes" ? screenBox(state, selection.screen) : null;
      const measured = selection.kind === "nodes" ? state.boxes.get(selection.screen) : undefined;
      const boxes =
        selection.kind === "nodes"
          ? selection.nodes.flatMap((node) => {
              const box = measured?.[node];
              return box && place ? [{ ...box, x: box.x + place.x, y: box.y + place.y }] : [];
            })
          : selection.kind === "screens"
            ? selection.screens.flatMap((screen) => screenBox(state, screen) ?? [])
            : [];
      // Not measured yet: the boxes' coming tries again.
      if (selection.kind === "nodes" && boxes.length < selection.nodes.length) return;
      pending = false;
      if (boxes.length === 0) return;
      const left = Math.min(...boxes.map((box) => view.x + box.x * view.zoom));
      const right = Math.max(...boxes.map((box) => view.x + (box.x + box.width) * view.zoom));
      const top = Math.min(...boxes.map((box) => view.y + box.y * view.zoom));
      const bottom = Math.max(...boxes.map((box) => view.y + (box.y + box.height) * view.zoom));
      const cardEdge = viewport.width - insetRight;
      // The tools ride on the sheet, over its edge.
      const tools = stage.querySelector<HTMLElement>("[data-canvas-tools]")?.offsetHeight ?? 0;
      const foot =
        viewport.height - insetBottom - (tools > 0 ? tools + TOOLS_OFF_FOOT : 0) - FLOAT_CLEAR;
      const finger = tapped && {
        x: view.x + tapped.x * view.zoom,
        y: view.y + tapped.y * view.zoom,
      };
      let by = 0;
      let down = 0;
      if (finger) {
        // What the finger tapped, all of it where it fits in the room the cards leave, else the
        // place tapped with a finger's reach around it, inside the box.
        const clear = (from: number, to: number, at: number, start: number, end: number) => {
          const [a, b] =
            to - from <= end - start
              ? [from, to]
              : [Math.max(from, at - FINGER_CLEAR), Math.min(to, at + FINGER_CLEAR)];
          return b > end ? Math.max(end - b, start - a) : a < start ? start - a : 0;
        };
        if (insetRight > 0 && right > cardEdge) {
          by = clear(left, right, finger.x, insetLeft + FLOAT_CLEAR, cardEdge - FLOAT_CLEAR);
        }
        if (insetBottom > 0 && bottom > foot) {
          down = clear(top, bottom, finger.y, CORNER_CLEAR, foot);
        }
      } else if (insetRight > 0 && left > cardEdge - EDGE_IN_SIGHT) {
        by = cardEdge - EDGE_IN_SIGHT - left;
      }
      if (state.keysHeld || state.editingText !== null) {
        // Written where the sheet, the keys or the tools cover it, by their own rectangles: the
        // line being written stands above them (`writtenGivesWay`).
        const stageBox = stage.getBoundingClientRect();
        const toolsBox = stage
          .querySelector<HTMLElement>("[data-canvas-tools]")
          ?.getBoundingClientRect();
        const covers = [
          ...(insetBottom > 0
            ? [
                {
                  left: 0,
                  right: viewport.width,
                  top: viewport.height - insetBottom,
                  bottom: viewport.height,
                },
              ]
            : []),
          ...(toolsBox && toolsBox.width > 0
            ? [
                {
                  left: toolsBox.left - stageBox.left,
                  right: toolsBox.right - stageBox.left,
                  top: toolsBox.top - stageBox.top,
                  bottom: toolsBox.bottom - stageBox.top,
                },
              ]
            : []),
        ];
        const clear = writtenGivesWay({ left, right, top, bottom }, covers, CORNER_CLEAR);
        if (clear !== 0) down = clear;
      } else if (!finger && insetBottom > 0 && top > foot - EDGE_IN_SIGHT) {
        down = foot - EDGE_IN_SIGHT - top;
      }
      if (Math.abs(by) >= 1 || Math.abs(down) >= 1) {
        state.glideView({ ...view, x: view.x + by, y: view.y + down }, CARD_GLIDE_MS, true);
      }
    };
    const down = (event: PointerEvent) => {
      pressed = true;
      const onPages =
        event.pointerType === "touch" &&
        event.target instanceof Element &&
        stage.contains(event.target) &&
        event.target.closest("[data-canvas-chrome]") === null;
      const { view } = store.getState();
      const rect = stage.getBoundingClientRect();
      tapped = onPages
        ? {
            x: (event.clientX - rect.left - view.x) / view.zoom,
            y: (event.clientY - rect.top - view.y) / view.zoom,
          }
        : null;
    };
    const up = () => {
      pressed = false;
      settle();
    };
    window.addEventListener("pointerdown", down, { capture: true });
    window.addEventListener("pointerup", up, { capture: true });
    window.addEventListener("pointercancel", up, { capture: true });
    const unsubscribe = store.subscribe((state, previous) => {
      // Only a card or a sheet coming, or growing, over the selection: nothing else moves the view.
      if (
        (state.insetRight > previous.insetRight || state.insetBottom > previous.insetBottom) &&
        state.selection.kind !== "none"
      ) {
        pending = true;
      }
      if (state.selection !== previous.selection && state.insetRight === previous.insetRight) {
        pending = pending && state.insetBottom > previous.insetBottom;
      }
      // A text opened to be written in stands clear of the foot whatever brought the sheet: the
      // second press of a double click stopped the glide the first one began.
      if (state.editingText !== null && previous.editingText === null) pending = true;
      if (pending && (state.boxes !== previous.boxes || state.drag !== previous.drag || !pressed)) {
        settle();
      }
    });
    return () => {
      unsubscribe();
      window.removeEventListener("pointerdown", down, { capture: true });
      window.removeEventListener("pointerup", up, { capture: true });
      window.removeEventListener("pointercancel", up, { capture: true });
    };
  }, [stage, store]);
}

/**
 * Whether a field on the stage holds the person's keys (a note being written, the inspector's
 * fields): while one does, nothing moves the view by itself (`glideView`).
 */
function useWritingHoldsView(store: DesignSessionStore, stage: HTMLElement | null) {
  useEffect(() => {
    if (!stage) return;
    const check = () => {
      const active = document.activeElement;
      const field =
        active instanceof HTMLElement &&
        stage.contains(active) &&
        // A screen's frame takes the keys only while words are written in it, in place.
        (active.isContentEditable || active.matches("input, textarea, select, iframe"));
      store.getState().setKeysHeld(field);
    };
    // Focus moves on after focusout: what holds the keys is read once it has.
    const left = () => queueMicrotask(check);
    stage.addEventListener("focusin", check);
    stage.addEventListener("focusout", left);
    return () => {
      stage.removeEventListener("focusin", check);
      stage.removeEventListener("focusout", left);
      store.getState().setKeysHeld(false);
    };
  }, [stage, store]);
}

/** The room kept between a line being written and the keys over it. */
const FLOAT_CLEAR = 16;
/** The corner bar and a screen's name over its top edge. */
const CORNER_CLEAR = 88;
/** Of what was chosen under a card, this much of its edge comes in sight. */
const EDGE_IN_SIGHT = 48;
/** Around the place a finger tapped, this much stands clear of a card it brought, every way. */
const FINGER_CLEAR = 48;
/** The tools stand this far over the canvas's foot, or the sheet's edge they ride on. */
const TOOLS_OFF_FOOT = 12;
/** A card's own glide in (`useSlide`). */
const CARD_GLIDE_MS = 180;

/** How often, and how long apart, looks that missed part of the selection are asked again. */
const LOOKS_RETRIES = 20;
const LOOKS_RETRY_MS = 150;

function useSelectionLooks(store: DesignSessionStore) {
  useEffect(() => {
    let asked = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = () => {
      const state = store.getState();
      const token = ++asked;
      const wanted = lookedFor(state);
      if (!wanted) {
        if (state.looks.length > 0) state.setLooks([]);
        return;
      }
      // A selection on a page that is its picture wakes it (it is in hand: `liveScreens`).
      void state
        .wake(wanted.screen)
        .then((port) => {
          if (port === null && token === asked) again();
          return port?.looks(wanted.nodes) ?? null;
        })
        .then((looks) => {
          if (looks === null || token !== asked) return;
          // Looks that miss an element of the selection are never final: the frame has not drawn
          // today's text yet (a drop just landed). The ones shown stay; it asks again.
          if (looks.length < wanted.nodes.length) {
            again();
            return;
          }
          retries = 0;
          store.getState().setLooks(looks);
        });
    };
    let retries = 0;
    const again = () => {
      if (retries >= LOOKS_RETRIES) return;
      retries += 1;
      clearTimeout(timer);
      timer = setTimeout(ask, LOOKS_RETRY_MS);
    };
    ask();
    return store.subscribe((state, previous) => {
      const screen = lookedFor(state)?.screen ?? null;
      // A change its frame has drawn is measured at once: the looks are the new text's.
      if (screen !== null && state.drawn.get(screen) !== previous.drawn.get(screen)) {
        retries = 0;
        clearTimeout(timer);
        ask();
        return;
      }
      // A thing carried by the hand wears the drag's look (its see-through copy): its values are
      // read again once it is let go, never the drag's into the numbers.
      if (state.drag?.kind === "move") return;
      const changed =
        state.selection !== previous.selection ||
        previous.drag?.kind === "move" ||
        (screen !== null && state.files.get(screen) !== previous.files.get(screen)) ||
        (screen !== null && state.boxes.get(screen) !== previous.boxes.get(screen));
      if (!changed) return;
      retries = 0;
      clearTimeout(timer);
      // Boxes move each frame while something eases: the looks wait for it to settle. A turn or a
      // corner pulled by hand is read as it goes: the panel's Rotation and Radius count along.
      const along = state.drag?.kind === "turn" || state.drag?.kind === "corner";
      timer = setTimeout(ask, state.selection !== previous.selection || along ? 0 : 120);
    });
  }, [store]);
}
