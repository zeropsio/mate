/**
 * A design drawn on an endless canvas: every screen in its own frame, placed as `design.json` says,
 * with its two cards under its two bars (the layers at the left, the properties a host hands in at
 * the right) and the tools at the bottom. The canvas
 * holds no copy of the files: its session (`designSession.ts`) shows the source's, with the
 * person's own edits laid over until they are written.
 */
import bundledTailwind from "@tailwindcss/browser?url";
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
import { memo, use, useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";

import { DesignIcon } from "~/components/Icons";
import { takeKeys } from "~/lib/surfaceKeys";
import { useShallow } from "zustand/react/shallow";

import { composeScreen } from "@t3tools/shared/design/compose";
import { designFileKind } from "@t3tools/shared/design/format";
import type { Box } from "@t3tools/shared/design/model";
import { codeKindOf } from "@t3tools/shared/design/shaders/code";

import { Button } from "~/components/ui/button";
import { Kbd } from "~/components/ui/kbd";
import { useMediaQuery } from "~/hooks/useMediaQuery";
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
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Toolbar } from "~/components/ui/toolbar";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { MOTION } from "@t3tools/shared/brand";

import {
  type CanvasSelection,
  type DesignSession,
  createDesignSession,
  DesignSessionContext,
  NOTHING_SELECTED,
  screenBox,
  screenInView,
  useDesignSession,
  useDesignSessionStore,
  type DesignSessionStore,
} from "../designSession";
import { FRAME_RUNTIME } from "../frame/runtime";
import { HandedFrames, ScreenFrame } from "../frame/ScreenFrame";
import { InspectorInSheet } from "../inspector/InspectorParts";
import { layersShownPreference, propertiesShownPreference } from "../designPreferences";
import { LayersFloat } from "../layers/LayersFloat";
import { findLayer } from "../layers/layersState";
import { SelectionName } from "../layers/SelectionName";
import { WhereIAm } from "../layers/WhereIAm";
import { BringBackOffers } from "../people/BringBackOffers";
import { SystemColumn } from "../system/SystemColumn";
import { usePaintBudget } from "../paint/usePaintBudget";
import type { PointedDesign } from "../pointed";
import type { DesignHandStop, DesignSource } from "../source";
import { CanvasNotes } from "./CanvasNotes";
import { CanvasMenus } from "./CanvasMenus";
import { CanvasOverlay } from "./CanvasOverlay";
import { CanvasSheet, SHEET_GLIDE, SHEET_LINE, SHEET_RISE, SheetValues } from "./CanvasSheet";
import { AskPress } from "./AskPress";
import { HeadActs, HeadMore, PhoneSign } from "./HeadActs";
import { CARD_EDGE, CARD_STANDS_FROM, CARD_TOP, canvasCardStanding } from "./cards";
import { firstSheetPlace, nothingDrawn } from "./firstSheet";
import { slideWith, useSlide } from "./useSlide";
import { CanvasToolbar, RedoItem, UndoPresses, ZoomGroup, ZoomMenu } from "./CanvasToolbar";
import { Tip } from "./Tip";
import { play, playFrom, present } from "../io/playing";
import { nextPageName } from "./canvasActs";
import { NewScreens } from "./NewScreens";
import { selectedWays } from "./presses";
import { TextEditor } from "./TextEditor";
import { useCanvasHands } from "./useCanvasHands";
import { zoomStill } from "./zoomStill";
import type { DesignRoom } from "~/zerops/designs/designRoom";
import { useBringIn } from "../io/bringIn";
import { BringPage } from "../io/BringPage";
import { PenPicker } from "../io/PenPicker";
import { Vectorise } from "../pictures/Vectorise";
import { Player } from "../io/Player";
import { setPlaying, type Playing } from "../io/playing";
import { HandMarks } from "../versions/HandMarks";
import { NamedMark } from "../versions/NamedMark";
import { KeepVersion, useVersionSteps, useVersionsSelected } from "../versions/KeepVersion";
import { useHoldAsked } from "../versions/holdAsked";
import { CodeLinks } from "../code/CodeLinks";
import { StartFromApp } from "../code/StartFromApp";
import { SystemPages } from "../system/SystemPages";
import { JoinedShapes } from "../paint/JoinedShapes";
import { SystemToCome } from "../system/SystemToCome";
import { AppThemeReader } from "../system/AppTheme";
import { LibraryGone } from "../libraries/LibraryPress";
import { libraryStanding } from "../libraries/library.logic";
import { cardGroundOf, partsKeyOf } from "../system/components.logic";
import { composeLibraryOf } from "../panel/designFiles";
import { designNameOf } from "../panel/designPointing";
import { MakePicture } from "../pictures/MakePicture";
import { CanvasAskContext, CanvasMateContext } from "./canvasAsk";
import { actById, type CanvasActHost } from "./canvasActs";
import type { DesignAgent } from "../agent";
import { FIRST_SCREENS, type PreparedAsk } from "../asks";
import { usePhonePage } from "../versions/usePhonePage";

export interface DesignCanvasProps {
  readonly source: DesignSource;
  /**
   * Tailwind's browser build as the frames load it; the web client's own copy by default, the
   * version the Mate's server carries, so a screen looks as an agent's picture of it does.
   */
  readonly tailwindUrl?: string;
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
  /** While nothing is drawn yet and the Mate is at work on it: "Opal is starting". */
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
}

/** The head's line for a design opened to look: its words and the one press that goes on, if any. */
export interface VisitorHead {
  readonly words: string;
  readonly press: {
    readonly label: string;
    readonly onPress: () => void;
    /** What it does, said under the pointer before it is pressed. */
    readonly does?: string;
  } | null;
}

/** ⇧⌘E, Export's key. */
const isExportKey = (event: KeyboardEvent) =>
  event.code === "KeyE" && event.shiftKey && (event.metaKey || event.ctrlKey) && !event.altKey;

export function DesignCanvas({
  source,
  tailwindUrl = bundledTailwind,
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
}: DesignCanvasProps) {
  // Asking the Mate, stopping it and what acts on the selection are its user's alone: to one who
  // looks they are not there.
  const uses = source.mayEdit;
  const asks = uses ? onAsk : undefined;
  const stops = uses ? onStopHand : undefined;
  // A state of the past is looked at as a whole; the design itself opens where the work is.
  const [store] = useState(
    () =>
      session ??
      createDesignSession(source, {
        whole: past !== undefined,
        ...(heights === undefined ? {} : { heights }),
      }),
  );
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
  useEffect(() => {
    onSession?.(store);
  }, [onSession, store]);
  // ⇧⌘E exports wherever the keyboard is in the canvas (its panel, after a press on Export): the
  // stage answers it itself; anywhere else it is the canvas's here, never the app's own shortcut.
  const root = useRef<HTMLDivElement>(null);
  const exportByKey = useEffectEvent((event: KeyboardEvent) => {
    if (!isExportKey(event) || event.defaultPrevented) return;
    const act = actById("export");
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
      <CanvasAskContext value={asks && ((ask, how) => asks(ask, undefined, how))}>
        <CanvasMateContext value={mate}>
          <div className="relative flex size-full min-h-0 min-w-0 bg-background" ref={root}>
            <CanvasStage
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
              tailwindUrl={tailwindUrl}
              viewed={session !== undefined}
              onStands={onStands}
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
            <BringPage />
            <PenPicker />
            <Vectorise />
          </div>
        </CanvasMateContext>
      </CanvasAskContext>
    </DesignSessionContext>
  );
}

/** How long a canvas that takes another's place is waited for: then it shows as far as it has drawn. */
const STANDS_WITHIN_MS = 4000;
/** How long a canvas opening in view waits for what stands in its view to draw: then it shows. */
const OPENS_WITHIN_MS = 500;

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
  tailwindUrl,
  inspector,
  onAsk,
  beside,
  mate,
  onBack,
  pageTool,
  share,
  sign,
  past,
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
}: {
  /** Its session has a view of its own already. */
  readonly viewed: boolean;
  readonly look: DesignCanvasProps["look"];
  readonly onOpen: DesignCanvasProps["onOpen"];
  readonly onStands: DesignCanvasProps["onStands"];
  readonly starting: string | undefined;
  readonly onStopHand: DesignCanvasProps["onStopHand"];
  readonly room: DesignCanvasProps["room"];
  readonly agent: DesignCanvasProps["agent"];
  readonly hostActs: DesignCanvasProps["hostActs"];
  readonly source: DesignSource;
  readonly tailwindUrl: string;
  readonly inspector: ReactNode;
  readonly onAsk: DesignCanvasProps["onAsk"];
  readonly mate: string | undefined;
  readonly beside: ReactNode;
  readonly onBack: (() => void) | undefined;
  readonly pageTool: ReactNode;
  readonly share: ReactNode;
  readonly sign: ReactNode;
  readonly past: ReactNode;
  readonly onBuild: DesignCanvasProps["onBuild"];
}) {
  const store = useDesignSessionStore();
  const assets = useDesignSession((s) => s.assets);
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const world = useRef<HTMLDivElement>(null);
  /** The layer the world stands in, under the names and the chrome: a zoom's picture is its own. */
  const worldLayer = useRef<HTMLDivElement>(null);
  const tool = useDesignSession((s) => s.heldTool ?? s.tool);
  const sourceState = useDesignSession((s) => s.sourceState);
  const hasScreens = useDesignSession((s) => s.screens.length > 0);
  // A new design's one page, nothing on it yet: what its Mate starts says it there.
  const blank = useDesignSession(nothingDrawn);
  // Anybody at work on the design, drawing or still waiting (the corner's faces): an empty design
  // says its Mate starts, the pointers waiting under the words.
  const atWork = useDesignSession((s) => s.hands.length > 0 || s.waitingHands.length > 0);
  const startingWords =
    starting ?? (atWork && mate !== undefined ? `${mate} is starting` : undefined);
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
  // Wide enough for a card beside the screens, the one in use stands over the canvas; for two,
  // both do. Narrower, the one in use is a sheet at the foot (`cards.ts`).
  const roomForOne = stageWidth >= CARD_STANDS_FROM;
  const selection = useDesignSession((s) => s.selection);
  const selected = selection.kind !== "none";
  // A choice always brings the properties; the bar's press decides only whether they stand while
  // nothing is chosen, and that is remembered. Closed while something is chosen, they stay closed
  // for that choice alone: the next one brings them again.
  const [propertiesKept, keepProperties] = propertiesShownPreference.useValue();
  const [propertiesBare, setPropertiesBare] = useState(propertiesKept);
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const chosen = selectionKey(selection);
  // A drag, a marquee or a tool's drawing under way opens nothing: the card comes once it is let go.
  const handBusy = useDesignSession((s) => s.drag !== null);
  const wantsProperties = selected ? closedFor !== chosen : propertiesBare;
  const [propertiesOpen, setPropertiesOpenNow] = useState(wantsProperties);
  if (propertiesOpen && !wantsProperties) setPropertiesOpenNow(false);
  if (!propertiesOpen && wantsProperties && !handBusy) setPropertiesOpenNow(true);
  const setPropertiesOpen = (shown: boolean) => {
    if (shown) store.getState().setCardFront("right");
    if (selected) {
      setClosedFor(shown ? null : chosen);
      return;
    }
    setPropertiesBare(shown);
    keepProperties(shown);
  };
  // The left column: as the person left it; until they choose, closed beside the conversation
  // and open where the panel fills the window. It is remembered where storage answers; the choice holds where it does not.
  const [layersKept, keepLayers] = layersShownPreference.useValue();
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
  const front = useDesignSession((s) => (s.cardFront === "left" ? "list" : "inspector"));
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
  const propertiesShown = rightStands === "card";
  const sheet =
    roomForOne || !open || historyShown
      ? null
      : layersOpen && (front === "list" || !selected)
        ? "list"
        : selected && inspector
          ? "inspector"
          : null;
  // The sheet comes pulled up as it is asked for, and again with each new choice: never a bare
  // folded strip where the person chose something to see it.
  const [sheetUp, setSheetUp] = useState(false);
  const [sheetOf, setSheetOf] = useState(sheet);
  const [sheetFor, setSheetFor] = useState(chosen);
  if (sheetOf !== sheet || (sheet === "inspector" && sheetFor !== chosen)) {
    setSheetOf(sheet);
    setSheetFor(chosen);
    setSheetUp(sheet !== null);
  }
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
  const zoomBehind = useZoomBehind(stage, leftBar, rightBar);

  useCanvasHands(stage, store, {
    onAsk,
    onFind: () => findLayer(store),
    onOpen,
  });
  useBringIn({ ask: onAsk });

  // The view moves the world (`zoomStill`) and the overlay's variables directly, in one task: a pan
  // renders nothing.
  const stillName = useId();
  useEffect(() => {
    if (!stage || !world.current || !worldLayer.current) return;
    const still = zoomStill(worldLayer.current, world.current, stillName);
    const apply = () => {
      const { view, shown, following, fitting } = store.getState();
      // Only the person's own zoom is held: a view that follows the design, or the opening's aim,
      // shows the pages as they are drawn.
      still.write(view, shown && following === null && !fitting);
      stage.style.setProperty("--vx", `${view.x}`);
      stage.style.setProperty("--vy", `${view.y}`);
      stage.style.setProperty("--vz", `${view.zoom}`);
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
  // and a view nobody has moved fits the new room.
  useEffect(() => {
    if (!stage) return;
    let left = leftOf(stage);
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const before = left;
      left = leftOf(stage);
      store
        .getState()
        .setViewport(
          { width: entry.contentRect.width, height: entry.contentRect.height },
          left - before,
        );
      if (left !== before) store.getState().refit(true);
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [stage, store]);
  // The canvas comes in once, whole: out of sight its view is aimed where it will stay (a new
  // session's opening view, the screen asked for), again as its screens measure, until what stands
  // in that view has drawn; then all of it comes in together. A session that stood before (a tab
  // come back to) keeps its view and waits only for its frames. A state of the past is viewed
  // whole, every screen drawn, since it takes the place of what stands. Read as the canvas mounts:
  // its host hands the session it made back to it at once.
  const [hadView] = useState(viewed);
  const whole = past !== undefined && !hadView;
  const mostAlive = useMostAlive();
  const [shown, setShown] = useState(false);
  const tellStands = useEffectEvent(() => onStands?.());
  const waitsLong = whole || onStands !== undefined;
  useEffect(() => {
    if (!stage) return;
    const aims = !hadView;
    // Where only a few pages are alive, the others stand as their pictures: drawn already.
    const drawn = (s: DesignSession) => {
      const alive =
        mostAlive === Infinity ? null : new Set(nearestFirst(s, s.screens).slice(0, mostAlive));
      return s.screens.every(
        (f) =>
          s.painted.has(f) || (!whole && !screenInView(s, f)) || (alive !== null && !alive.has(f)),
      );
    };
    const read = (s: DesignSession) => s.files.size > 0 || s.sourceState !== "reading";
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stood = false;
    const stand = () => {
      if (stood) return;
      stood = true;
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
    if (aims) store.getState().openView();
    look(store.getState());
    return () => {
      unsubscribe();
      clearTimeout(timer);
      store.getState().showCanvas(false);
    };
  }, [hadView, mostAlive, stage, store, waitsLong, whole]);

  const picture = onAsk ? <MakePicture host={{ ask: onAsk, agent }} /> : null;
  const phone = usePhonePage(onAsk && ((ask) => onAsk(ask)));

  // A screen's versions are chosen first: in hand, their bar is Keep this one, no page controls.
  const versions = useVersionsSelected();
  useVersionSteps(store, stage);
  useHoldAsked(store);

  useFrameWatching(store);
  useFollowingFit(store);
  useGiveWay(store);
  useWritingHoldsView(store, stage);
  useFrameSleep(store);
  usePaintBudget(store);
  useSelectionLooks(store);

  return (
    <div
      aria-label="Design canvas"
      // The canvas's own chrome draws its icons at a thinner stroke than the app's, as a design
      // tool's panels do: at 12–16 px a stroke of 2 reads bolder than the words beside it.
      // Clipped, never scrolled: a focus or a scrollIntoView inside would slide the whole stage out
      // of its frame (4.8), where the view moves only by its transform.
      className={`@container relative min-w-0 flex-1 touch-none overflow-clip contain-strict bg-muted outline-ring select-none data-tabbed:outline-2 data-tabbed:-outline-offset-2 not-data-tabbed:outline-none [&_[data-canvas-chrome]_svg.lucide]:[stroke-width:1.5] ${CURSORS[tool] ?? "cursor-default"}`}
      ref={setStage}
      role="application"
      tabIndex={0}
    >
      <div className="pointer-events-none absolute inset-0 overflow-clip" ref={worldLayer}>
        <div
          className={`absolute top-0 left-0 origin-top-left will-change-transform ${shown ? "pointer-events-auto" : ""}`}
          ref={world}
          style={arrives(shown)}
        >
          <ScreenFrames source={source} tailwindUrl={tailwindUrl} />
          {beside}
        </div>
      </div>
      <div className="pointer-events-none absolute inset-0" style={arrives(shown)}>
        {shown ? <CanvasOverlay /> : null}
      </div>
      {/* Under the pointers: who is about to draw waits on the page. */}
      {sourceState === "reading" ||
      sourceState === "gone" ||
      sourceState === "refused" ? null : blank && startingWords !== undefined ? (
        // The page the Mate is about to draw stands there already, and says who is coming.
        <FirstSheet starting title={startingWords}>
          <Spinner aria-label={startingWords} size="md" />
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
            <Text className="flex items-center gap-1.5" variant="note">
              or press <Kbd>F</Kbd> and draw a frame yourself
            </Text>
          ) : null}
        </FirstSheet>
      ) : null}
      <HandMarks
        barRef={setRightBar}
        onStop={onStopHand}
        room={room}
        view={
          open ? (
            <>
              {/* Who else may see it stands next to who is here; then the view's own presses. */}
              {share}
              {hasScreens ? <PlayPresses onOpen={onOpen} /> : null}
              <PageChooser />
              {zoomBehind ? null : <ZoomMenu />}
              {inspector && roomForOne ? (
                <Tip label="Properties" side="bottom">
                  <Button
                    aria-label="Properties"
                    aria-pressed={propertiesOpen}
                    data-pressed={propertiesOpen || undefined}
                    onClick={() => setPropertiesOpen(!propertiesOpen)}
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
        <CanvasNotes assets={assets} mate={mate} onAsk={onAsk} room={room} />
      </div>
      <CodeLinks />
      <StartFromApp />
      <AppThemeReader />
      <SystemPages />
      <JoinedShapes />
      <SystemToCome />
      <NewScreens />
      <TextEditor />
      <CanvasMenus
        host={{
          ask: onAsk,
          find: () => findLayer(store),
          agent,
          ...hostActs,
        }}
        stage={stage}
      />
      {sourceState === "reading" ? (
        <div className="absolute inset-0 grid place-items-center">
          <Spinner aria-label="Reading the design" size="md" />
        </div>
      ) : sourceState === "gone" ? (
        <Standing title="This design is gone">
          Its files are no longer in this Mate's code: they were deleted, or another branch is open.
        </Standing>
      ) : sourceState === "refused" ? (
        <Standing title="This design cannot be opened">You may not see this Mate's files.</Standing>
      ) : null}
      <div className="absolute top-3 empty:hidden" ref={setLeftBar} style={{ left: 12 }}>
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
              ? COLUMN_PAGES.map((each) => {
                  const shown =
                    each.page === "history" ? historyShown : listShown && columnPage === each.page;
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
                      className={each.page === "layers" ? "contents" : "contents @max-lg:hidden"}
                      key={each.page}
                    >
                      <Tip
                        keys={each.page === "layers" ? actById("layers")?.keys : undefined}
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
            {open && mayEdit ? <UndoPresses /> : null}
            {open ? (
              <span className="contents @lg:hidden">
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
      {open && !handed ? <LayersFloat folded={!listShown} /> : null}
      {!past && open ? <StandingLine mate={mate} /> : null}
      {inspector ? (
        <PropertiesColumn
          acts={<HeadActs onBuild={onBuild} />}
          // A picture's one press is a sign: it stands on the name's line, so an element's head
          // is as tall as any other's and nothing under it moves from one selection to the next.
          more={
            <>
              {picture}
              <PhoneSign phone={phone} />
              <HeadMore designAct={hostActs?.designAct} onBuild={onBuild} />
            </>
          }
          onClose={() => setPropertiesOpen(false)}
          shown={propertiesShown}
        >
          {inspector}
        </PropertiesColumn>
      ) : null}
      {sheet === "list" ? (
        <CanvasSheet
          closeLabel="Close the column"
          key="list"
          label={COLUMN_PAGES.find((each) => each.page === columnPage)?.name ?? "Layers"}
          layers
          line={
            <>
              <Text variant="heading">
                {COLUMN_PAGES.find((each) => each.page === columnPage)?.name}
              </Text>
              {selected ? <SelectionName /> : null}
            </>
          }
          onClose={() => setLayersOpen(false)}
          onUp={setSheetUp}
          up={sheetUp}
        >
          <SystemColumn />
        </CanvasSheet>
      ) : sheet === "inspector" ? (
        <CanvasSheet
          closeLabel="Select nothing"
          key="inspector"
          label="Inspector"
          line={
            <>
              {/* The same head as the column's: where the thing stands, over its name. */}
              <span className="flex min-w-0 flex-1 flex-col justify-center">
                {/* Folded, the line is one press that opens the sheet: its parts are words. */}
                <span className="flex min-w-0" inert={!sheetUp}>
                  <WhereIAm />
                </span>
                <span className="flex min-w-0">
                  <SelectionName />
                </span>
              </span>
              {versions ? <KeepVersion /> : <SheetValues onUp={() => setSheetUp(true)} />}
              <PhoneSign phone={phone} />
            </>
          }
          onClose={() => store.getState().select(NOTHING_SELECTED)}
          onUp={setSheetUp}
          up={sheetUp}
        >
          {/* What can be done with it, as under the column's name; nothing where there is none. */}
          <div className="flex shrink-0 border-b border-rule px-3 pb-2 has-[>:empty]:hidden">
            <HeadActs onBuild={onBuild} picture={picture} />
          </div>
          <InspectorInSheet value>{inspector}</InspectorInSheet>
        </CanvasSheet>
      ) : null}
      <div
        className="pointer-events-none absolute bottom-3 flex flex-col items-center gap-2"
        style={{
          // In the canvas's middle, where they never move; on a narrow one between the cards.
          left: stageWidth >= TOOLS_STAY_FROM ? 0 : insetLeft,
          right: stageWidth >= TOOLS_STAY_FROM ? 0 : insetRight,
          // The tools stand in the middle of the room the columns leave, and go there with them.
          ...slideWith(insetLeft + insetRight > footInsets.current, ["translate", "left", "right"]),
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
        <BringBackOffers
          room={
            stageWidth >= TOOLS_STAY_FROM && Number.isFinite(stageWidth)
              ? stageWidth - 2 * (Math.max(insetLeft, insetRight) + 12)
              : undefined
          }
        />
        <Brought />
        <Notice />
        {open ? (
          <div className="pointer-events-auto">
            <CanvasToolbar
              ask={
                onAsk && mate !== undefined ? (
                  <AskPress
                    mate={mate}
                    models={agent?.subagentModels ?? null}
                    onAsk={onAsk}
                    phone={phone}
                  />
                ) : null
              }
              pageTool={pageTool}
            />
          </div>
        ) : null}
      </div>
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
/** From this width of the canvas the tools stand clear of both cards in its middle. */
const TOOLS_STAY_FROM = 980;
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
 * What the corner bar has no room for on a narrow canvas, behind one press and named in full: the
 * left card's other pages, forward in the person's own changes, and the zoom where its number has
 * no room beside who is at work (`useZoomBehind`). Undo and Stop never go behind it.
 */
function BarMore({
  onPage,
  zoom,
}: {
  readonly onPage: (page: Exclude<(typeof COLUMN_PAGES)[number]["page"], "layers">) => void;
  readonly zoom: boolean;
}) {
  const mayEdit = useDesignSession((s) => s.mayEdit);
  return (
    <Menu>
      <MenuTrigger render={<Button aria-label="More" size="icon-sm" variant="ghost" />}>
        <EllipsisIcon aria-hidden />
      </MenuTrigger>
      <MenuPopup align="start" side="bottom">
        {COLUMN_PAGES.map((each) =>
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

/** Between the corner bars, as between a bar and its card. */
const BARS_APART = 8;
/** What the zoom's number takes in its bar: its press and the gap before it, under a finger. */
const ZOOM_ROOM = 72;

/**
 * Whether the zoom's number has left the view's bar for the corner bar's More: once the two bars
 * would touch, and until there is room for it again. Read where the bars' sizes change, never
 * guessed from who is here.
 */
function useZoomBehind(
  stage: HTMLElement | null,
  left: HTMLElement | null,
  right: HTMLElement | null,
): boolean {
  const [behind, setBehind] = useState(false);
  useEffect(() => {
    if (!stage || !left || !right) return;
    const read = () => {
      const free = right.getBoundingClientRect().left - left.getBoundingClientRect().right;
      setBehind((was) => free < BARS_APART + (was ? ZOOM_ROOM : 0));
    };
    const observer = new ResizeObserver(read);
    for (const each of [stage, left, right]) observer.observe(each);
    return () => observer.disconnect();
  }, [stage, left, right]);
  return behind;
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
  shown,
  onClose,
}: {
  readonly children: ReactNode;
  /** Escape on the card, out of its fields: it goes, for what is chosen now. */
  readonly onClose: () => void;
  /** What can be done with the thing in hand, under its name. */
  readonly acts: ReactNode;
  /** The rest of it, behind one press at the name's end. */
  readonly more: ReactNode;
  readonly shown: boolean;
}) {
  const setInsetRight = useDesignSession((s) => s.setInsetRight);
  const selected = useDesignSession((s) => s.selection.kind !== "none");
  // Under a finger its fields type at 16 px (the kit's, so a browser never zooms into one): it is
  // wider by as much, or "1D1713" reads "1D171".
  const coarse = useMediaQuery("(pointer: coarse)");
  useEffect(() => {
    setInsetRight(shown ? INSPECTOR_ROOM + CARD_EDGE + (coarse ? INSPECTOR_FINGER_MORE : 0) : 0);
  }, [coarse, shown, setInsetRight]);
  useEffect(() => () => setInsetRight(0), [setInsetRight]);
  const slide = useSlide(shown, "right");
  if (!slide.mounted) return null;
  return (
    <div
      className="absolute flex w-66 flex-col pointer-coarse:w-77"
      data-canvas-chrome
      inert={!shown}
      onTransitionEnd={slide.onTransitionEnd}
      ref={slide.ref}
      style={{
        top: CARD_TOP,
        right: CARD_EDGE,
        maxHeight: `calc(100% - ${String(CARD_TOP + CARD_EDGE)}px)`,
        ...slide.style,
      }}
      onKeyDown={(event) => {
        const target = event.target as HTMLElement;
        if (
          event.key !== "Escape" ||
          event.defaultPrevented ||
          target.isContentEditable ||
          target.matches("input, textarea, select")
        ) {
          return;
        }
        event.stopPropagation();
        onClose();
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
          {selected ? <WhereIAm /> : null}
          <div className="flex h-7 items-center gap-1">
            {selected ? <SelectionName /> : <DesignName />}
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
  if (mayEdit) return null;
  const looking = look ?? { words: "View only", press: null };
  return (
    <>
      <Separator className="mx-1 h-4" orientation="vertical" />
      <span className="flex h-7 items-center px-2 whitespace-nowrap">
        <Text variant="remark">{looking.words}</Text>
      </span>
      {looking.press ? (
        <Tip label={looking.press.does ?? looking.press.label} side="bottom">
          <Button onClick={looking.press.onPress} size="xs" variant="ghost">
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

/** What stands true of the whole design right now: away, following someone. */
function StandingLine({ mate }: { readonly mate: string | undefined }) {
  const state = useDesignSession((s) => s.sourceState);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const following = useDesignSession((s) => s.hands.find((h) => h.id === s.following) ?? null);
  const follow = useDesignSession((s) => s.follow);
  const libraryGone = useDesignSession((s) => libraryStanding(s).kind === "gone");
  // Edits waiting for the Mate: leaving the page asks first, as the browser does.
  const held = useDesignSession((s) => s.heldForMate);
  useEffect(() => {
    if (!held) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [held]);
  const standing =
    mayEdit && state === "away"
      ? {
          words: `Saves when ${mate ?? "the Mate"} is back`,
          more: `${mate ?? "The Mate"} restarts or cannot be reached: go on drawing, nothing is lost. Asking it, pictures and tracing wait for it.`,
        }
      : null;
  if (!standing && !following && !libraryGone) return null;
  return (
    <div
      className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2"
      data-canvas-chrome
    >
      {standing ? (
        // A state sign's why opens under a tap as under the pointer: one popover for both.
        <Popover>
          <PopoverTrigger
            delay={150}
            openOnHover
            render={<Toolbar aria-label="How this design stands" size="stage" />}
          >
            <span className="flex h-7 items-center px-2 whitespace-nowrap">
              <Text variant="note">{standing.words}</Text>
            </span>
          </PopoverTrigger>
          <PopoverPopup initialFocus={false} side="bottom" variant="tooltip">
            {standing.more}
          </PopoverPopup>
        </Popover>
      ) : null}
      <LibraryGone />
      {following ? (
        <Toolbar aria-label="Following" size="stage">
          <span className="ps-2 pe-1 text-caption whitespace-nowrap text-foreground">
            Following {following.name}
          </span>
          <Button onClick={() => follow(null)} size="sm" variant="ghost-muted">
            Stop
          </Button>
        </Toolbar>
      ) : null}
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
      // One that carries an Undo stands long enough to be reached.
      lasts={notice.takesBack === undefined ? NOTICE_MS : UNDO_NOTICE_MS}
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

/**
 * The design's shared inputs to every page: theme, parts and pictures. Each keeps its identity until
 * its own files change, so one screen's change recomposes that screen alone.
 */
function useComposeInputs(source: DesignSource) {
  const theme = useDesignSession((s) => s.files.get("theme.css")?.text ?? null);
  // By the parts as shown, the person's own edits too: an edit in a component's card reaches
  // every instance at once, not when the Mate's write comes back.
  const partsKey = useDesignSession(useShallow((s) => partsKeyOf(s.files.values())));
  const codeKey = useDesignSession((s) =>
    [...s.files.values()]
      .filter((f) => codeKindOf(f.file) !== null)
      .map((f) => `${f.file}@${f.revision}`)
      .join("\n"),
  );
  const store = useDesignSessionStore();
  const parts = useMemo(() => {
    const map = new Map<string, string>();
    for (const file of store.getState().files.values()) {
      if (file.file.startsWith("parts/")) map.set(file.file, file.text);
    }
    return map;
    // Rebuilt only when a part's text changes.
  }, [partsKey, store]); // eslint-disable-line react-hooks/exhaustive-deps
  // The design's shaders and scripts, which a page carries when it names them.
  const code = useMemo(() => {
    const map = new Map<string, string>();
    for (const file of store.getState().files.values()) {
      if (codeKindOf(file.file) !== null) map.set(file.file, file.text);
    }
    return map;
  }, [codeKey, store]); // eslint-disable-line react-hooks/exhaustive-deps
  // Its pictures and fonts as its session holds them, like its files: one put into the design is
  // drawn once the session knows it.
  const own = useKeptAssets(useDesignSession((s) => s.assets));
  const assetUrl = useMemo(() => {
    const assets = own.assets;
    return (reference: string) => assets.get(reference.replace(/^\.\//u, ""))?.url ?? null;
    // The addresses as kept when the revisions last changed.
  }, [own.key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Its library's components and variables, read as they stand: a change there redraws here.
  const libraryFiles = source.library?.files;
  const theirs = useKeptAssets(source.library?.assets ?? NO_ASSETS);
  const library = useMemo(
    () => (libraryFiles ? composeLibraryOf({ files: libraryFiles, assets: theirs.assets }) : null),
    [libraryFiles, theirs.key], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // One whole set of page files, rebuilt only when one of them changes.
  const design = useMemo(() => ({ theme, parts, code }), [theme, parts, code]);
  return { design, assetUrl, library };
}

const NO_ASSETS: DesignSource["assets"] = new Map();

/**
 * Pictures by the address each first loaded from, kept while its revision stands: the Mate renews
 * addresses, and a new one would load the picture again. `key` changes only with a revision.
 */
function useKeptAssets(assets: DesignSource["assets"]) {
  const kept = useRef(new Map<string, { readonly revision: string; readonly url: string }>());
  return useMemo(() => {
    const next = new Map<string, { readonly revision: string; readonly url: string }>();
    for (const [file, asset] of assets) {
      const before = kept.current.get(file);
      next.set(file, before && before.revision === asset.revision ? before : asset);
    }
    kept.current = next;
    return {
      assets: next as ReadonlyMap<string, { readonly url: string }>,
      key: [...next].map(([file, a]) => `${file}@${a.revision}`).join("\n"),
    };
  }, [assets]);
}

function ScreenFrames({
  source,
  tailwindUrl,
}: {
  readonly source: DesignSource;
  readonly tailwindUrl: string;
}) {
  const store = useDesignSessionStore();
  const screens = useDesignSession((s) => s.screens);
  const inputs = useComposeInputs(source);
  // Screens come in one a frame, nearest the view first, and none while the view moves fast: sixty
  // composed and loaded in one task held the page for a second, and a pan through a long design
  // stuttered as every screen it came near mounted under it. One waiting shows a blank page.
  const [mounted, setMounted] = useState<ReadonlySet<string>>(
    () => new Set(nearestFirst(store.getState(), screens).slice(0, SCREENS_AT_ONCE)),
  );
  // Where every screen has a picture to stand as (a design handed on) and the window is a phone's,
  // only the few nearest the view are alive: each page is a document of its own to keep, and a
  // phone keeps few. The others stand as their pictures; which ones is settled as the view rests.
  const most = useMostAlive();
  useEffect(() => {
    if (most === Infinity) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      const state = store.getState();
      const alive = new Set(nearestFirst(state, state.screens).slice(0, most));
      setMounted((before) =>
        before.size === alive.size && [...alive].every((screen) => before.has(screen))
          ? before
          : alive,
      );
    };
    settle();
    const stop = store.subscribe((state, before) => {
      if (state.view === before.view && state.places === before.places) return;
      clearTimeout(timer);
      timer = setTimeout(settle, CALM_MS);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [most, store]);
  const moving = useRef(0);
  useEffect(() => {
    let last = store.getState().view;
    return store.subscribe(({ view, shown }) => {
      if (view === last) return;
      const step = Math.hypot(view.x - last.x, view.y - last.y);
      // A view aimed again before the canvas is shown is no hand moving it: what stands in it
      // comes in meanwhile.
      if (shown && (step > FAST_STEP || view.zoom !== last.zoom))
        moving.current = performance.now();
      last = view;
    });
  }, [store]);
  useEffect(() => {
    const waiting = screens.filter((screen) => !mounted.has(screen));
    if (waiting.length === 0 || most !== Infinity) return;
    let frame = 0;
    const next = () => {
      if (performance.now() - moving.current < CALM_MS) {
        frame = requestAnimationFrame(next);
        return;
      }
      const nearest = nearestFirst(store.getState(), waiting)[0]!;
      setMounted((before) => new Set(before).add(nearest));
    };
    frame = requestAnimationFrame(next);
    return () => cancelAnimationFrame(frame);
  }, [screens, mounted, most, store]);
  return (
    <>
      {screens.map((screen) =>
        mounted.has(screen) ? (
          <CanvasScreen inputs={inputs} key={screen} screen={screen} tailwindUrl={tailwindUrl} />
        ) : (
          <WaitingScreen key={screen} screen={screen} />
        ),
      )}
    </>
  );
}

/**
 * A screen whose page is not alive: where it stands, as tall as it was last seen, its picture
 * where it has one (a design handed on), else a blank page until it loads.
 */
const WaitingScreen = memo(function WaitingScreen({ screen }: { readonly screen: string }) {
  const place = useDesignSession((s) => s.places.get(screen));
  const height = useDesignSession((s) => s.heights.get(screen));
  const picture = use(HandedFrames)?.pictures.get(screen);
  // Its picture is asked for once the screen comes into view, and stays.
  const inView = useDesignSession((s) => screenInView(s, screen));
  const [asked, setAsked] = useState(inView);
  useEffect(() => {
    if (inView) setAsked(true);
  }, [inView]);
  if (!place) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute top-0 left-0 bg-background"
      style={{
        width: place.width,
        height: height ?? place.height,
        transform: `translate(${place.x}px, ${place.y}px)`,
      }}
    >
      {picture === undefined || !asked ? null : (
        <img
          alt=""
          className="absolute inset-0 size-full"
          decoding="async"
          draggable={false}
          src={picture}
        />
      )}
    </div>
  );
});

/** The page shown, chosen from the design's pages; only once there are two. */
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
        render={<Button aria-label={`Page: ${shown}. Change it`} size="sm" variant="ghost" />}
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
              New page
            </MenuItem>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

/**
 * Play, and Present for a design that has slides: the canvas's own acts, as ⌘P and the right
 * press run them.
 */
function PlayPresses({ onOpen }: { readonly onOpen: DesignCanvasProps["onOpen"] }) {
  const store = useDesignSessionStore();
  const slides = useDesignSession((s) => s.manifest.slides.length > 0);
  const start = () => {
    const from = playFrom(store.getState());
    if (onOpen && from !== null) onOpen(from);
    else play(store.getState());
  };
  return (
    <>
      <Tip keys="⌥⌘↵" label="Play" side="bottom">
        <Button aria-label="Play" onClick={start} size="xs" variant="ghost">
          <PlayIcon aria-hidden />
          <span className="@max-md:hidden">Play</span>
        </Button>
      </Tip>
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

/** How many screens the canvas opens with at once, nearest the view; the rest come one a frame. */
const SCREENS_AT_ONCE = 3;
/** How many screens' pages are alive at once in a phone's window, where the others have pictures. */
const ALIVE_ON_A_PHONE = 4;

/**
 * The most screens whose pages are alive at once: a few in a phone's window where every screen
 * has a picture to stand as (a design handed on), else all of them.
 */
function useMostAlive(): number {
  const pictured = use(HandedFrames)?.pictures !== undefined;
  const [few] = useState(() => window.matchMedia("(max-width: 700px), (pointer: coarse)").matches);
  return pictured && few ? ALIVE_ON_A_PHONE : Infinity;
}
/** A view step longer than this, in the stage's pixels, is a fast move: no screen mounts under it. */
const FAST_STEP = 24;
/** How long after the last fast move a screen may mount again. */
const CALM_MS = 150;

/** The screens by how far they stand from the middle of the view, nearest first. */
function nearestFirst(
  state: ReturnType<DesignSessionStore["getState"]>,
  screens: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const { view, viewport } = state;
  const middle = {
    x: (viewport.width / 2 - view.x) / view.zoom,
    y: (viewport.height / 2 - view.y) / view.zoom,
  };
  const away = (screen: string) => {
    const place = state.places.get(screen);
    if (!place) return Infinity;
    return Math.hypot(
      place.x + place.width / 2 - middle.x,
      place.y + Math.min(place.height, viewport.height) / 2 - middle.y,
    );
  };
  return screens.toSorted((a, b) => away(a) - away(b));
}

const CanvasScreen = memo(function CanvasScreen({
  screen,
  inputs,
  tailwindUrl,
}: {
  readonly screen: string;
  readonly inputs: ReturnType<typeof useComposeInputs>;
  readonly tailwindUrl: string;
}) {
  const text = useDesignSession((s) => s.files.get(screen)?.text ?? "");
  const own = useDesignSession((s) => s.ownTexts.get(screen) === s.files.get(screen)?.text);
  const place = useDesignSession((s) => s.places.get(screen));
  const height = useDesignSession((s) => s.heights.get(screen));
  const by = useDesignSession((s) =>
    s.drag?.kind === "screens" && s.drag.screens.includes(screen) ? s.drag.by : null,
  );
  const theme = useDesignSession((s) => s.screenTheme);
  const variant = useDesignSession((s) => s.cardVariants[screen] ?? null);
  // A component's card wears the page it is used on: its ground, ink, font, theme and width.
  const groundKey = useDesignSession((s) =>
    designFileKind(screen) === "part" ? JSON.stringify(cardGroundOf(s, screen)) : "null",
  );
  const cardGround = useMemo(
    () => JSON.parse(groundKey) as ReturnType<typeof cardGroundOf>,
    [groundKey],
  );
  const axes = useDesignSession((s) => s.screenAxes);
  const title = useDesignSession((s) => s.screenName(screen));
  const glide = useDesignSession((s) => s.gliding);
  const { design, assetUrl, library } = inputs;
  const built = use(HandedFrames)?.rules.get(screen);
  const composed = useMemo(
    () =>
      composeScreen({
        text,
        design,
        library,
        assetUrl,
        tailwindUrl,
        built,
        marked: true,
        script: FRAME_RUNTIME,
        showTheme: theme,
        showVariant: variant,
        showAxes: axes,
        cardGround,
      }),
    // The frame keeps the page it first loaded; each later one (a theme shown too: a variant can
    // follow it) reaches it as a morph, never a reload.
    [text, design, library, assetUrl, tailwindUrl, built, theme, variant, axes, cardGround],
  );
  if (!place) return null;
  const at: Box = by ? { ...place, x: place.x + by.x, y: place.y + by.y } : place;
  return (
    <ScreenFrame
      animate={!own && !prefersReducedMotion()}
      marked={!own}
      composed={composed}
      glide={glide}
      height={height ?? place.height}
      place={at}
      screen={screen}
      text={text}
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
      if (state.selection.kind === "nodes")
        for (const node of state.selection.nodes) add(state.selection.screen, node);
      if (state.hover?.node) add(state.hover.screen, state.hover.node);
      if (state.editingText && !state.editingText.gone)
        add(state.editingText.screen, state.editingText.node);
      if (state.drag?.kind === "move" || state.drag?.kind === "resize") {
        for (const node of state.drag.nodes) add(state.drag.screen, node);
      }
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
        state.files !== previous.files
      ) {
        update();
      }
    });
  }, [store]);
}

/** Screens well out of view stop their motion; they keep their picture and wake before they show. */
function useFrameSleep(store: DesignSessionStore) {
  useEffect(() => {
    const asleep = new Set<string>();
    let queued = false;
    const update = () => {
      queued = false;
      const state = store.getState();
      const { view, viewport } = state;
      // One viewport of margin on every side: a screen wakes before it comes into view.
      const area: Box = {
        x: -view.x / view.zoom - viewport.width / view.zoom,
        y: -view.y / view.zoom - viewport.height / view.zoom,
        width: (viewport.width * 3) / view.zoom,
        height: (viewport.height * 3) / view.zoom,
      };
      for (const screen of state.screens) {
        const box = screenBox(state, screen);
        if (!box) continue;
        // The screen holding the selection stays awake: the inspector reads it as it changes.
        const held = state.selection.kind === "nodes" && state.selection.screen === screen;
        const out =
          !held &&
          (box.x > area.x + area.width ||
            box.x + box.width < area.x ||
            box.y > area.y + area.height ||
            box.y + box.height < area.y);
        if (out === asleep.has(screen)) continue;
        const port = state.frame(screen);
        if (!port) continue;
        port.post({ kind: "sleep", asleep: out });
        if (out) asleep.add(screen);
        else asleep.delete(screen);
      }
    };
    return store.subscribe((state, previous) => {
      if (
        state.view === previous.view &&
        state.places === previous.places &&
        state.viewport === previous.viewport &&
        state.selection === previous.selection
      ) {
        return;
      }
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    });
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
 * While the view follows the design (`fitting`, `openingView`), screens that come, go or grow, the
 * hands drawing, pages of the app placed beside them and the stage settling its size refit it: a short
 * while after the first change, so a stream of an agent's writes moves it in steps, never on each
 * write and never not at all. Never while the person types in a text or drags: it follows once
 * they let go. What floats over the stage's edges (the inspector, the list) never refits it: it
 * opens on a press, and nothing moves under the pointer. A press, a pan or a zoom of the person's
 * own stops it; Zoom to fit starts it again.
 */
function useFollowingFit(store: DesignSessionStore) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = store.subscribe((state, previous) => {
      if (!state.fitting) return;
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
 * wholly under the card that its choice brought (the properties at the right, the sheet at the
 * foot), and the view gives way by the least that leaves its edge in sight, in the card's own
 * glide, once the press is over. Keys coming up on the glass over a text being written bring that
 * text above them. The left card, opened by its own press, never moves anything.
 */
function useGiveWay(store: DesignSessionStore) {
  useEffect(() => {
    let pending = false;
    let pressed = false;
    const settle = () => {
      const state = store.getState();
      if (!pending || pressed || state.drag !== null) return;
      const { selection, view, viewport, insetRight, insetBottom } = state;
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
      const top = Math.min(...boxes.map((box) => view.y + box.y * view.zoom));
      const bottom = Math.max(...boxes.map((box) => view.y + (box.y + box.height) * view.zoom));
      const cardEdge = viewport.width - insetRight;
      const by =
        insetRight > 0 && left > cardEdge - EDGE_IN_SIGHT ? cardEdge - EDGE_IN_SIGHT - left : 0;
      const footEdge = viewport.height - insetBottom;
      let down = 0;
      if (state.keysHeld || state.editingText !== null) {
        // Written under the keys: the line being written stands above them.
        if (bottom > footEdge - FLOAT_CLEAR)
          down = Math.max(footEdge - FLOAT_CLEAR - bottom, CORNER_CLEAR - top);
      } else if (insetBottom > 0 && top > footEdge - EDGE_IN_SIGHT) {
        down = footEdge - EDGE_IN_SIGHT - top;
      }
      if (Math.abs(by) >= 1 || Math.abs(down) >= 1) {
        state.glideView({ ...view, x: view.x + by, y: view.y + down }, CARD_GLIDE_MS, true);
      }
    };
    const down = () => {
      pressed = true;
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
  }, [store]);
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
/** A card's own glide in (`useSlide`). */
const CARD_GLIDE_MS = 180;

/** How often, and how long apart, looks that missed part of the selection are asked again. */
const LOOKS_RETRIES = 20;
const LOOKS_RETRY_MS = 150;

function useSelectionLooks(store: DesignSessionStore) {
  useEffect(() => {
    let asked = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const target = (state: ReturnType<DesignSessionStore["getState"]>) => {
      const selection = state.selection;
      if (selection.kind === "nodes") return { screen: selection.screen, nodes: selection.nodes };
      if (selection.kind === "screens" && selection.screens.length === 1) {
        const screen = selection.screens[0]!;
        const tree = state.tree(screen);
        return tree ? { screen, nodes: [tree.body] } : null;
      }
      return null;
    };
    const ask = () => {
      const state = store.getState();
      const token = ++asked;
      const wanted = target(state);
      if (!wanted) {
        if (state.looks.length > 0) state.setLooks([]);
        return;
      }
      const port = state.frame(wanted.screen);
      if (!port) {
        again();
        return;
      }
      void port.looks(wanted.nodes).then((looks) => {
        if (token !== asked) return;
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
      const screen = target(state)?.screen ?? null;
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
      // Boxes move each frame while something eases: the looks wait for it to settle.
      timer = setTimeout(ask, state.selection !== previous.selection ? 0 : 120);
    });
  }, [store]);
}
