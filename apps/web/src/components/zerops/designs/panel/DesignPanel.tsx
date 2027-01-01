/**
 * The side panel's Design tab: one design's canvas, or the way in to the project's designs. It reads
 * them from the Mate, turns what the canvas points at into the composer's one design chip, and
 * takes the room while a design is open, the conversation kept beside it.
 */
import { useDesignMaker } from "~/zerops/designs/useDesignMaker";
import { Spinner } from "~/components/ui/spinner";
import { designFileKind, folderInWords } from "@t3tools/shared/design/format";
import { loadDesignStyle } from "@t3tools/shared/design/styles";
import {
  designStanding,
  SAVING,
  type DesignStanding,
  type DesignStep,
} from "@t3tools/client-runtime/zerops/designStanding";
import { drewSince } from "@t3tools/client-runtime/zerops/designSitting";
import { failureWords } from "@t3tools/shared/failureWords";
import { agoWords } from "@t3tools/shared/timeWords";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type RefObject,
} from "react";

import { useDesignDrawers, useDesignsRead } from "~/zerops/designs/useDesign";
import { designListMoving, type DesignMove } from "@t3tools/client-runtime/zerops/designList";
import { useNowMs } from "~/zerops/useNowMs";
import { copyName } from "@t3tools/shared/design/naming";
import { create } from "zustand";

import type { TerminalContextSelection } from "~/lib/terminalContext";
import { selectThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";

import { useStartsFromApp } from "../code/StartFromApp";
import { designFileOf, fileStem } from "../io/fileChoice";
import { useStartsFromFile } from "../io/fileIn";
import { mateFileName, useHandedDesign } from "../io/mateFile";
import { libraryChoices } from "../libraries/library.logic";
import { DesignLibrariesContext } from "../libraries/LibraryPress";
import { designAgentOf } from "../agent";
import type { PictureDrawer, PictureSignIn } from "../pictures/pictures.logic";
import type { PointedDesign } from "../pointed";
import {
  useBringBack,
  useCarryDesign,
  useDesignHistory,
  useDesignList,
  useDesignSource,
  useMoveDesign,
  useReadPast,
  useScreenFileActs,
  useWriteDesign,
  useDesignMateRestarting,
  useOpenMadeHere,
} from "./designData";
import {
  OWN_SAVING_MS,
  ownSaving,
  savingSaidAt,
  savingSpell,
  type OwnSaving,
  type SavingSpell,
} from "./ownSaving";
import { DesignDrawers } from "./DesignDrawers";
import { heldSession, holdSession } from "../canvas/heldSessions";
import { DesignInTime } from "./DesignInTime";
import { DesignPanelView, type DesignStart, type DesignWayIn } from "./DesignPanelView";
import type { DesignCardShown } from "./DesignRow";
import { CardPicture, type DesignCardRead } from "./CardPicture";
import { DesignSign } from "./DesignSign";
import { useRoomKeys } from "./useRoomKeys";
import { pointingContext, pointingKey } from "./designPointing";
import { useOpenMate } from "~/zerops/useOpenMate";
import { liveDoingKey, useLiveDoing } from "~/zerops/designs/liveDoing";

import { askedHere, designOnItsWay, useDesignReveal } from "./designReveal";
import { lookingAt } from "../people/RoomMarks";
import { lookLine } from "../people/designDoor";
import { useDesignDoor } from "../people/useDesignDoor";
import type { VisitorHead } from "../canvas/DesignCanvas";
import { useDesignTabs } from "./useDesignTabs";
import { onSystemPreference } from "../designPreferences";
import {
  designName,
  newDesignFiles,
  newDesignPath,
  SYSTEM_FOLDER,
  SYSTEM_NAME,
  systemDesignPath,
} from "./designStart";
import { systemDesignFiles } from "@t3tools/shared/design/system";
import { useAppSystemOffer } from "~/zerops/designs/appSystem";
import { designScreens } from "./designFiles";
import { lookId, type ProjectLook } from "./StylePicker";
import { AddLivePage } from "../app/AddLivePage";
import { SharePress } from "../io/SharePress";
import { DesignAppProvider, type DesignApp } from "../app/DesignApp";
import { soleAppService } from "../app/livePage.logic";
import { buildAsk, drawPageAsk, fixDifferencesAsk, type PreparedAsk } from "../asks";
import { CompareView } from "../app/CompareView";
import type { LiveScreen } from "@t3tools/shared/design/model";
import { pageInView, type DesignSessionStore } from "../designSession";
import type { DesignLastSave, DesignSource } from "../source";
import { useViewerCalled } from "~/zerops/useZeropsMateOwners";
import { useZeropsSession } from "~/zerops/sessionContext";
import { useDesignWriter, useStopDesignHand } from "~/zerops/designs/useDesign";
import { useDesignRoom } from "~/zerops/designs/useDesignRoom";
import type { MateAwayLine } from "~/zerops/mateRecovery.logic";

import { useDesignVisitedAt } from "../canvas/designVisits";
import { historyStanding } from "../history/HistoryCard";
import { designsChangedLastFirst } from "./designOrder";
import { DesignActDialog, type DesignAct } from "./DesignActs";
import { CopyDesignDialog, DownloadDesign } from "./DesignOut";
import { awayLine } from "../people/awayLine";
import { MateSettingsLink } from "~/components/settingsNext/mates/MateSettingsLink";

/** What the panel asks of the conversation's composer (`ChatComposerHandle`). */
interface DesignComposer {
  readonly pointDesign: (
    selection: ReturnType<typeof pointingContext> | null,
    options?: { focus?: boolean; held?: boolean; pending?: boolean },
  ) => void;
  readonly insertTextAtEnd: (
    text: string,
    options?: { ensureLeadingBoundary?: boolean },
  ) => boolean;
  readonly focusAtEnd: () => void;
  readonly unfold: () => void;
  readonly addDroppedFiles: (files: File[]) => Promise<void>;
}

export interface DesignPanelProps {
  readonly threadRef: NonNullable<Parameters<typeof useDesignTabs>[0]>;
  /** The design's folder; null for the way in. */
  readonly path: string | null;
  readonly mate: string | undefined;
  /** Its Mate away: what its link says and the banner's press for it (`mateAwayLine`); else null. */
  readonly mateAway: MateAwayLine | null;
  /** The coding agent the composer sends to (`codex`): which picture asks it can answer. */
  readonly driver: string | null;
  /** This Mate's other signed-in agents that make pictures, the person's own to use. */
  readonly drawers: ReadonlyArray<PictureDrawer>;
  /** The composer sends the next ask on that agent, then takes the person's own agent back. */
  readonly onDrawWith: (drawer: PictureDrawer) => void;
  /** Opens the one sign-in for an agent that makes pictures. */
  readonly onSignInDrawer: (agent: PictureSignIn) => void;
  /** More than one of this Mate's agents is signed in and the person's to use. */
  readonly severalAgents: boolean;
  /** Sends an ask as the person's message: their words after the canvas's chip. */
  readonly onSendAsk: (words: string, chip: TerminalContextSelection) => void;
  /** The models that agent lists: what a version's subagent can be started on. */
  readonly driverModels: ReadonlyArray<{
    readonly slug: string;
    readonly name: string;
    readonly isLegacy?: boolean | undefined;
  }>;
  readonly composer: RefObject<DesignComposer | null>;
  /** The folder this conversation's code is in: the app a design brings components in from. */
  readonly codeFolder: string | null;
  /** The running app as this conversation's browser tab shows it. */
  readonly app: Pick<DesignApp, "addresses" | "from" | "groupId">;
  /** The person may change this Mate's designs: rename, duplicate and delete them from the list. */
  readonly writable: boolean;
  /** The conversation's turn is under way: a design started here from words says its Mate starts. */
  readonly working: boolean;
  /**
   * An ask is about to be written in the composer and focused there: the conversation is shown
   * first. A selection's chip alone is not one.
   */
  readonly onAsks: () => void;
}

/**
 * Whether what the person drew is being said as saving (`ownSaving`): read on every change of the
 * canvas's writing or the Mate's word, and once more when a held answer's bound runs out.
 */
function useOwnSaving(
  canvas: DesignSessionStore | null,
  path: string | null,
  saved: Parameters<typeof designStanding>[0]["saved"] | undefined,
  mayDraw: boolean,
): boolean {
  const writing = useSyncExternalStore(
    useCallback((told: () => void) => canvas?.subscribe(told) ?? (() => {}), [canvas]),
    () => canvas?.getState().writing ?? false,
  );
  const [held, setHeld] = useState<OwnSaving | null>(null);
  // Asked again once a held answer's bound runs out.
  const ask = useState(0)[1];
  const next =
    path === null || !mayDraw ? null : ownSaving(held, { path, writing, saved, now: Date.now() });
  if (JSON.stringify(next) !== JSON.stringify(held)) setHeld(next);
  const answered = next?.answered ?? null;
  useEffect(() => {
    if (answered === null) return;
    const bound = setTimeout(() => ask((one) => one + 1), OWN_SAVING_MS + 1);
    return () => clearTimeout(bound);
  }, [answered, ask]);
  return next !== null;
}

/**
 * The design's sign as the bar says it. While its saving goes as it ordinarily does it says what
 * will be true once saved (`drawn`: "Newer than Draft #4" from the first act, never by way of
 * Saving); Saving only once work stood unsaved longer than ordinary (`savingSaidAt`), or as the
 * person opens the sign to read it. `room`: the other word whose room the sign keeps, so neither
 * coming nor going moves anything beside it.
 */
function useQuietSign(
  canvas: DesignSessionStore | null,
  now: DesignStanding | null,
  drawn: DesignStanding | null,
  open: boolean,
): { readonly standing: DesignStanding | null; readonly room: string | undefined } {
  const writing = useSyncExternalStore(
    useCallback((told: () => void) => canvas?.subscribe(told) ?? (() => {}), [canvas]),
    () => canvas?.getState().writing ?? false,
  );
  const saving = now?.saving === true;
  const [spell, setSpell] = useState<SavingSpell | null>(null);
  const next = savingSpell(spell, { saving, writing, now: Date.now() });
  if (next !== spell) setSpell(next);
  const saidAt = next === null ? null : savingSaidAt(next);
  // Asked again as the spell's work has stood unsaved too long.
  const ask = useState(0)[1];
  useEffect(() => {
    if (saidAt === null) return;
    const bound = setTimeout(() => ask((one) => one + 1), Math.max(0, saidAt - Date.now()) + 1);
    return () => clearTimeout(bound);
  }, [saidAt, ask]);
  const quiet = saving && saidAt !== null && Date.now() < saidAt && !open;
  const standing = quiet ? drawn : now;
  return { standing, room: standing?.saving === true ? drawn?.word : SAVING };
}

/**
 * The Mate's last word that the design at `path` is saved, kept while it saves: what the sign says
 * meanwhile is drawn from it (`designStanding`'s `drawnOn`). Null until the Mate has said one.
 */
type SavedWord = Extract<
  NonNullable<Parameters<typeof designStanding>[0]["saved"]>,
  { readonly _tag: "saved" }
>;

function useLastSaved(
  path: string | null,
  saved: Parameters<typeof designStanding>[0]["saved"] | undefined,
): { readonly path: string; readonly saved: SavedWord } | null {
  const [last, setLast] = useState<{ readonly path: string; readonly saved: SavedWord } | null>(
    null,
  );
  if (path !== null && saved?._tag === "saved" && (last?.path !== path || last.saved !== saved))
    setLast({ path, saved });
  return last?.path === path ? last : null;
}

/** The designs, the one at `path` said as saving. */
const savingIn = <T extends { readonly state: string }>(list: T, path: string): T =>
  "designs" in list && Array.isArray(list.designs)
    ? {
        ...list,
        designs: list.designs.map((design: { readonly path: string }) =>
          design.path === path ? { ...design, saved: { _tag: "saving" as const } } : design,
        ),
      }
    : list;

/** A design drawn as the project saved it, said in its head: "Last saved 12 minutes ago". */
const savedWords = (save: DesignLastSave | null | undefined): string => {
  const at = save?.at ?? null;
  return at === null
    ? "Last saved"
    : `Last saved ${agoWords(at, Date.now(), { style: "sentence" })}`;
};

/** Designs started from words in this window: their canvas says when the Mate starts on them. */
const useStartedFromWords = create<{
  readonly started: ReadonlySet<string>;
  readonly mark: (path: string) => void;
}>()((set) => ({
  started: new Set(),
  mark: (path) => set((state) => ({ started: new Set(state.started).add(path) })),
}));

export function DesignPanel(props: DesignPanelProps) {
  const { threadRef, path, composer } = props;
  const roomRoot = useRef<HTMLDivElement | null>(null);
  useRoomKeys(roomRoot);
  const environmentId = threadRef.environmentId;
  const mate = props.mate ?? "this Mate";
  // The person signs the notes and replies they write with their own name, as everyone reads them.
  const person = useViewerCalled() ?? null;
  const personId = useZeropsSession().user?.id ?? null;
  // A hand's Stop is its conversation's: its turn and the subagents it started; what is drawn stays.
  const stopHand = useStopDesignHand(environmentId);
  // Everyone else who has this design open, each through their own Mate of the application.
  const room = useDesignRoom({ appId: props.app.groupId ?? null, path, environmentId });
  const read = useDesignList(environmentId);
  // A colleague's design asked here before this Mate has it waits, said so, and is read once it
  // is listed: never another design in its place, never "gone" for one on its way.
  const onItsWay = useDesignReveal((state) =>
    designOnItsWay(askedHere(state.asked, threadRef), path, read),
  );
  const source = useDesignSource(
    environmentId,
    onItsWay === null ? path : null,
    threadRef.threadId,
    props.codeFolder,
  );
  // On a colleague's Mate the design opens here to look at; its one line says whose it is and the
  // way on, to the same design in the person's own Mate of the project (`designDoor`).
  const door = useDesignDoor(environmentId);
  const uses = door.kind === "use" && props.writable;
  const openMate = useOpenMate();
  // Its Mate away, said here only where the conversation is out of sight (the panel takes the
  // whole row, or covers the page): beside it, the banner or the stage says it with its press.
  const away = props.mateAway;
  const lastSaved = source?.lastSave;
  const look = useMemo((): VisitorHead | undefined => {
    if (source?.state === "saved")
      return away !== null
        ? {
            words: away.words,
            control: away.control,
            press:
              away.press === null
                ? null
                : {
                    label: away.press.label,
                    onPress: away.press.onPress,
                    wakes: true,
                    ...(away.press.busy === undefined ? {} : { busy: away.press.busy }),
                  },
          }
        : {
            words: savedWords(lastSaved),
            press: null,
            // Its Mate is up and reading it: the wait is shown in the line's own place.
            ...(source.comes
              ? { control: <Spinner aria-label={`${mate} is reading it`} size="xs" /> }
              : {}),
          };
    if (door.kind !== "look") return undefined;
    const line = lookLine(door);
    const edit = door.edit;
    return {
      words: line.words,
      press:
        edit === null || line.press === null || path === null
          ? null
          : {
              label: line.press,
              // The design is the project's: drawn through the person's own Mate it is this one,
              // and its owner sees each change.
              does: `The same design, drawn through ${edit.name}, your own Mate. ${door.owner ?? "Its owner"} sees what you change.`,
              onPress: () => {
                // The same design, in the conversation the own Mate opens: aimed there, so this
                // canvas, open on it too, never takes the ask for its own.
                const name =
                  read.state === "known"
                    ? [...read.designs, ...read.elsewhere].find((design) => design.path === path)
                        ?.name
                    : undefined;
                // Where the person looks now: their own Mate's canvas opens there, at their zoom.
                const looked = session.current === null ? null : lookingAt(session.current);
                openMate({ projectId: edit.projectId }, (conversation) =>
                  useDesignReveal.getState().show(
                    { design: path, file: null, lines: null },
                    {
                      conversation,
                      name: name ?? "The design",
                      from: door.owner,
                      look: looked,
                    },
                  ),
                );
              },
            },
    };
  }, [away, door, lastSaved, mate, openMate, path, read, source?.comes, source?.state]);
  const screenFile = useScreenFileActs(threadRef, source?.path ?? null);
  const write = useWriteDesign(environmentId, threadRef.threadId);
  const moveDesign = useMoveDesign(environmentId);
  // A move on its way and, once done, where it went: the list shows one card for it throughout,
  // and the tab on its old place becomes its new place's (`designMoved`).
  const [move, setMove] = useState<DesignMove | null>(null);
  const list = useMemo(() => designListMoving(read, move), [move, read]);
  // A design whose file did not come is being taken away: the list leaves it out meanwhile, and
  // shows it again the moment taking it away fails.
  const goingAway = useStartsFromFile((state) => (state.failed?.going ? state.failed.path : null));
  const inOrder = useMemo(
    () =>
      list.state !== "known"
        ? list
        : {
            ...list,
            // The one changed last first, as the project's page shows them.
            designs: designsChangedLastFirst(
              list.designs.filter((design) => design.path !== goingAway),
            ),
          },
    [goingAway, list],
  );
  // "Your app's design system" reads the app's own theme while the way in is shown; where the
  // project's system stands already, its card opens that one.
  const system = useAppSystemOffer(environmentId, props.codeFolder, path === null);
  const systemAt =
    list.state === "known" && list.home !== null
      ? (list.designs.find((design) => design.path === systemDesignPath(list.home ?? ""))?.path ??
        null)
      : null;
  // The project's designs whose look was saved as a style: read whole, to start from and to draw.
  const lookPaths = useMemo(
    () =>
      list.state === "known"
        ? list.designs.filter((design) => design.isStyle === true).map((design) => design.path)
        : [],
    [list],
  );
  const lookFiles = useDesignsRead(environmentId, lookPaths);
  const looks = useMemo(
    (): ReadonlyArray<ProjectLook> =>
      lookFiles.flatMap(({ path, files }) => {
        const read = designScreens(files);
        const first = read.screens[0];
        const sample = first === undefined ? undefined : files.get(first)?.text;
        if (sample === undefined) return [];
        return [
          {
            path,
            name: read.name ?? folderInWords(path.split("/").at(-1) ?? path),
            design: read.page,
            sample,
          },
        ];
      }),
    [lookFiles],
  );
  // Done, the move is forgotten once the list no longer holds the old place.
  if (
    move?.to != null &&
    read.state === "known" &&
    ![...read.designs, ...read.elsewhere].some((design) => design.path === move.from)
  )
    setMove(null);
  const moveTo = async (from: string): Promise<string> => {
    const called = nameOf(from);
    setMove({ from, to: null });
    try {
      const to = await moveDesign(from);
      setMove({ from, to });
      useRightPanelStore.getState().designMoved(threadRef, from, to, called);
      return to;
    } catch (error) {
      setMove(null);
      throw error;
    }
  };
  const carryDesign = useCarryDesign(environmentId);
  const drawersOf = useDesignDrawers(environmentId);
  // The guide's address, as the Mate's server gives it, goes in every design chip as it is.
  const guide = list.state === "known" ? list.guide : null;
  // Its history is read while the sign or the history's own card is open.
  const [signOpen, setSignOpen] = useState(false);
  // Ages in the list, the history, and the sign's "Drawn last by Dana, 5 minutes ago".
  const now = useNowMs();
  // The Mate's own maker on a key, beside the agent: no turn, its card under the Picture press.
  const writer = useDesignWriter(environmentId);
  const made = useDesignMaker(environmentId, path, writer);
  const agent = useMemo(
    () => ({
      ...designAgentOf({
        driver: props.driver,
        models: props.driverModels,
        drawers: props.drawers,
        drawWith: props.onDrawWith,
        signIn: props.onSignInDrawer,
        severalAgents: props.severalAgents,
      }),
      ...(made === undefined ? {} : { made }),
    }),
    [
      made,
      props.driver,
      props.driverModels,
      props.drawers,
      props.onDrawWith,
      props.onSignInDrawer,
      props.severalAgents,
    ],
  );
  const libraries = useMemo(
    () => (list.state !== "known" || path === null ? [] : libraryChoices(list.designs, path)),
    [list, path],
  );
  // A new design's start and the name typed for it are the way in's tab's: they outlive this page
  // while another tab is looked at.
  const starting = useRightPanelStore((state) => {
    const wayInTab = selectThreadRightPanelState(state.byThreadKey, threadRef).surfaces.find(
      (entry) => entry.id === "design",
    );
    return wayInTab !== undefined && "starting" in wayInTab ? (wayInTab.starting ?? null) : null;
  });
  const wayIn: DesignWayIn = starting === null ? "list" : "start";
  const setWayIn = (page: DesignWayIn) =>
    useRightPanelStore
      .getState()
      .startDesign(threadRef, page === "start" ? { name: starting?.name ?? "" } : null);
  const nameNew = (name: string) => useRightPanelStore.getState().startDesign(threadRef, { name });
  // A design's card in the list renaming, duplicating or deleting it (`DesignActDialog`).
  const [acting, setActing] = useState<{ readonly path: string; readonly act: DesignAct } | null>(
    null,
  );
  const mayAct = list.state === "known" && list.home !== null && uses;
  // The open design has the same acts from its own canvas as from its card in the list.
  // Drawn as the project saved it, a screen's file is the Mate's to open: only its link is offered.
  const asSaved = source?.state === "saved";
  const hostActs = useMemo(
    () =>
      asSaved
        ? screenFile === undefined
          ? undefined
          : { copyLink: screenFile.copyLink }
        : mayAct && path !== null
          ? { ...screenFile, designAct: (act: DesignAct) => setActing({ path, act }) }
          : screenFile,
    [asSaved, mayAct, path, screenFile],
  );

  // A design is called by its design.json name wherever it is said: its tab, its chip.
  const listed = (at: string) =>
    list.state === "known"
      ? [...list.designs, ...list.elsewhere].find((design) => design.path === at)
      : undefined;
  const nameOf = (at: string) => listed(at)?.name;
  const shown = path === null ? undefined : listed(path);
  // Its design.json says it where the list holds it not (yet): a design opened from a link.
  const sourceFiles = source?.files;
  const ownName = useMemo(
    () => (sourceFiles === undefined ? undefined : (designScreens(sourceFiles).name ?? undefined)),
    [sourceFiles],
  );
  const name = shown?.name ?? ownName;
  useEffect(() => {
    if (path !== null && name !== undefined) {
      useRightPanelStore.getState().nameDesign(threadRef, path, name);
    }
  }, [name, path, threadRef]);
  const openDesign = (to: string, called = nameOf(to)) =>
    useRightPanelStore.getState().openDesign(threadRef, to, called);
  // From a design, its own tab goes back to the list.
  const showWayIn = (page: DesignWayIn) => {
    setWayIn(page);
    if (path !== null) useRightPanelStore.getState().designBack(threadRef, path);
  };

  const startedHere = useStartedFromWords((state) => path !== null && state.started.has(path));
  // A new design made from a file stands empty until the file is in: it says the file comes.
  const bringing = useStartsFromFile((state) =>
    path === null ? undefined : state.pending.get(path)?.name,
  );

  // What the canvas points at goes to the composer as one chip, only when it changes: a chip taken
  // off stays off until the person points at something else.
  const pointed = useRef<PointedDesign | null>(null);
  // The one screen the selection stands in, for Build this; null for none or several.
  const [buildable, setBuildable] = useState<string | null>(null);
  const point = (next: PointedDesign | null, picked: boolean) => {
    if (pointingKey(next) === pointingKey(pointed.current)) return;
    pointed.current = next;
    const files = new Set(next?.at.map((entry) => entry.file));
    setBuildable(files.size === 1 ? [...files][0]! : null);
    // A selection waits for the person to turn to the box (or press Ask): never a chip of its own.
    composer.current?.pointDesign(next === null ? null : pointingContext(next, guide), {
      held: !picked,
      pending: true,
    });
  };

  // Build this: the screen (or what is pointed at in it) as a page of the app, then compared.
  const build = () => {
    const at = pointed.current;
    const file = buildable;
    const tree = file === null ? null : (session.current?.getState().tree(file) ?? null);
    if (path === null || at === null || file === null || tree === null) return;
    askFromCanvas(
      buildAsk({
        design: path,
        screen: {
          file,
          title: session.current!.getState().screenName(file),
          width: tree.head.width,
        },
        part: at.at.some((entry) => entry.kind === "element"),
        service: soleAppService(props.app.addresses, props.app.from),
      }),
      at,
    );
  };

  const ask = () => {
    if (path === null) return;
    const at = pointed.current ?? { design: path, at: [], ...(name === undefined ? {} : { name }) };
    props.onAsks();
    composer.current?.pointDesign(pointingContext(at, guide), { focus: true });
    // On a phone the box is folded: it opens on what the person asks about.
    composer.current?.unfold();
  };
  /**
   * The canvas's ask with its own words after the chip: the one way an ask reaches the composer
   * (versions, Build this, Compare, a page drawn as a screen). `about` points at something other
   * than the selection. The person sends it, unless the press itself said it asks (`send`).
   */
  const askFromCanvas = (
    prepared?: PreparedAsk,
    about?: PointedDesign,
    how?: { readonly send?: true; readonly picture?: File },
  ) => {
    if (path === null) return;
    if (prepared === undefined && about === undefined) {
      ask();
      return;
    }
    const chip = about ??
      pointed.current ?? { design: path, at: [], ...(name === undefined ? {} : { name }) };
    // The person's words in the box; how to do it behind the chip.
    const at = prepared === undefined ? chip : { ...chip, forMate: prepared.forMate };
    props.onAsks();
    if (how?.send === true && prepared !== undefined && prepared.words !== "") {
      props.onSendAsk(prepared.words, pointingContext(at, guide));
      return;
    }
    composer.current?.pointDesign(pointingContext(at, guide), {});
    // On a phone the box is folded: it opens on what was put in it.
    composer.current?.unfold();
    // What was drawn over a screen, as any picture of the person's.
    if (how?.picture !== undefined) void composer.current?.addDroppedFiles([how.picture]);
    if (prepared !== undefined && prepared.words !== "")
      composer.current?.insertTextAtEnd(prepared.words, { ensureLeadingBoundary: true });
    composer.current?.focusAtEnd();
  };

  // A sent chip pressed: its place is shown, without a new chip for it.
  const asked = useDesignReveal((state) => {
    const here = askedHere(state.asked, threadRef);
    return here?.design === path ? here : null;
  });

  const [onSystem, setOnSystem] = onSystemPreference.useValue();
  // A new design stands on the project's design system where one stands, unless the person said no.
  const library = systemAt !== null && onSystem ? SYSTEM_FOLDER : undefined;
  const start = async (begin: DesignStart): Promise<string | null> => {
    useStartsFromFile.getState().clear();
    if (list.state !== "known") return "The designs are still being read.";
    if (list.home === null) return `Update ${mate} to draw here.`;
    // A name a design has already becomes the next free one ("Coffee subscription 2"), as a copy
    // of a page is named: no two designs, and so no two tabs, read alike.
    const names = new Set([...list.designs, ...list.elsewhere].map((design) => design.name));
    const named = (wanted: string) => {
      const called = designName(wanted);
      return names.has(called) ? copyName(called, names) : called;
    };
    // The app's design system has one place in the project; its pages stand from the first write.
    if (begin.kind === "system") {
      const at = systemDesignPath(list.home);
      const called = named(begin.name || SYSTEM_NAME);
      // What is still to come (the app's look, its components) its canvas asks for at a press.
      const answer = await write(
        at,
        systemDesignFiles({ name: called, app: begin.app, at: Date.now() }).map((file) => ({
          ...file,
          base: null,
        })),
      );
      if (answer.kind === "failed") return answer.message;
      // It stands already (somebody made it meanwhile): that one opens.
      setWayIn("list");
      openDesign(at, called);
      return null;
    }
    // From a file: a design named by the file (a whole design has its own name), which its canvas
    // brings in. A whole design brings its look with it: none of this project's stands under it.
    if (begin.kind === "file") {
      const whole = designFileOf(begin.file) === "mate";
      const called = named(whole ? await mateFileName(begin.file) : fileStem(begin.file.name));
      const at = newDesignPath(
        list.home,
        called,
        list.designs.map((design) => design.path),
      );
      const answer = await write(
        at,
        newDesignFiles({
          name: called,
          theme: null,
          screen: null,
          page: false,
          ...(library === undefined || whole ? {} : { library }),
        }),
      );
      if (answer.kind === "failed") return answer.message;
      if (answer.kind === "conflict")
        return "A design of that name stands already: give it another.";
      useStartsFromFile.getState().mark(at, begin.file);
      setWayIn("list");
      openDesign(at, called);
      return null;
    }
    const to = newDesignPath(
      list.home,
      begin.name,
      list.designs.map((design) => design.path),
    );
    // From words: the design stands from the press on, named as the person named it, and opens
    // while its chip and the person's words wait in the composer; its canvas says when its Mate
    // starts on it.
    if (begin.kind === "words") {
      const called = named(begin.name);
      const answer = await write(
        to,
        newDesignFiles({
          name: called,
          theme: null,
          screen: null,
          ...(library === undefined ? {} : { library }),
        }),
      );
      if (answer.kind === "failed") return answer.message;
      if (answer.kind === "conflict")
        return "A design of that name stands already: give it another.";
      useStartedFromWords.getState().mark(to);
      setWayIn("list");
      openDesign(to, called);
      props.onAsks();
      composer.current?.pointDesign(
        pointingContext({ design: to, name: called, at: [], fresh: true }, guide),
        { focus: true },
      );
      composer.current?.unfold();
      return null;
    }
    // A project's own look brings its components and their code; a style Mate brings, its theme.
    const look =
      begin.kind === "style" ? looks.find((each) => lookId(each.path) === begin.style) : undefined;
    const style =
      begin.kind === "style" && look === undefined ? await loadDesignStyle(begin.style) : null;
    // From the app: its theme, components and first page come once its canvas stands.
    if (begin.kind === "app") useStartsFromApp.getState().mark(to);
    const answer = await write(
      to,
      newDesignFiles({
        name: named(begin.name || (look?.name ?? style?.name ?? "")),
        theme: look?.design.theme ?? style?.theme ?? null,
        screen: look?.sample ?? style?.sample ?? null,
        ...(look === undefined
          ? {}
          : { more: new Map([...look.design.parts, ...look.design.code]) }),
        ...(library === undefined ? {} : { library }),
      }),
    );
    if (answer.kind !== "written") useStartsFromApp.getState().take(to);
    if (answer.kind === "failed") return answer.message;
    if (answer.kind === "conflict") return "A design of that name stands already: give it another.";
    setWayIn("list");
    openDesign(to, named(begin.name || (look?.name ?? style?.name ?? "")));
    return null;
  };

  // One copied here from another project: the list starts it as it would a file dropped on it.
  const handed = useHandedDesign((state) => state.handed?.to === environmentId);

  // A design started from a file that did not come is taken away again, and why is said on the
  // list it was started from: nothing empty stays behind.
  const failedFile = useStartsFromFile((state) => state.failed);
  const keepsList = useStartsFromFile((state) => state.pending.size > 0);
  const takeAway = useEffectEvent((gone: DesignSource) => {
    useStartsFromFile.getState().gone(gone.path);
    showWayIn("list");
    void write(gone.path, [
      ...[...gone.files.values()].map((each) => ({
        file: each.file,
        base: each.revision,
        text: null,
      })),
      ...[...gone.assets].map(([file, asset]) => ({ file, base: asset.revision, text: null })),
    ]).then(
      (answer) => {
        if (answer.kind !== "written") useStartsFromFile.getState().stayed(gone.path);
      },
      () => useStartsFromFile.getState().stayed(gone.path),
    );
  });
  useEffect(() => {
    if (
      failedFile !== null &&
      !failedFile.gone &&
      source !== null &&
      failedFile.path === source.path
    )
      takeAway(source);
  }, [failedFile, source]);

  // The canvas's session, for what the head adds to the design (a page of the app).
  const session = useRef<DesignSessionStore | null>(null);
  // The canvas's session once it stands: what the panel says on the canvas waits for it.
  const [canvas, setCanvas] = useState<DesignSessionStore | null>(null);

  // A design this conversation's own turn works in opens here as a tab of its own, at once,
  // unless the person is editing by hand on the open one (`designMadeHere`).
  useOpenMadeHere(threadRef, read, path, session);
  // A page and the screen it was built from, compared over the canvas.
  const [comparing, setComparing] = useState<LiveScreen | null>(null);
  const fix = (page: LiveScreen) => {
    const file = page.screen;
    const tree = file === null ? null : (session.current?.getState().tree(file) ?? null);
    if (path === null || file === null || tree === null) return;
    setComparing(null);
    askFromCanvas(
      fixDifferencesAsk({
        design: path,
        page,
        screen: { file, title: session.current!.getState().screenName(file) },
      }),
      {
        design: path,
        at: [{ kind: "screen", file, title: session.current!.getState().screenName(file) }],
      },
    );
  };
  // What was drawn waits for the Mate though it is reachable (it updates, it starts): said as away.
  const drawingWaits = useSyncExternalStore(
    useCallback((told: () => void) => canvas?.subscribe(told) ?? (() => {}), [canvas]),
    () => canvas?.getState().heldForMate ?? false,
  );
  // What the person drew on its way to the Mate is being saved: said so until the Mate says it
  // saves or saved anew, never "saved" between the answer and its own word.
  const savingOwn = useOwnSaving(canvas, path, shown?.saved, source?.mayEdit === true);
  // Where the open design stands, and the press that takes it further. Moved, it opens where it is now.
  const standingNow =
    shown === undefined || source === null
      ? null
      : designStanding(shown, mate, source.mayEdit, {
          now,
          drawing: source.hands[0]?.name ?? null,
          away: source.state === "away" || drawingWaits,
          writing: savingOwn,
          // A page by the name the canvas shows it under; a picture by its file's own name.
          nameOf: (file) =>
            designFileKind(file) === "screen" ? canvas?.getState().screenName(file) : undefined,
        });
  // One who only looks saves nothing: somebody else's save says no "Saving" to them, and the
  // corner bar keeps its words (and the press after them its place) through it.
  const othersSave = source !== null && !source.mayEdit && shown?.saved?._tag === "saving";
  const [standingKept, keepStanding] = useState(standingNow);
  const said = (one: typeof standingNow) =>
    one === null ? null : `${one.word}\n${one.line ?? ""}`;
  if (!othersSave && said(standingNow) !== said(standingKept)) keepStanding(standingNow);
  // What it will say once what is drawn is saved, from the Mate's last word that it is saved.
  const lastSavedWord = useLastSaved(path, shown?.saved);
  const drawnStanding =
    shown === undefined || source === null || lastSavedWord === null
      ? null
      : designStanding({ ...shown, saved: lastSavedWord.saved }, mate, source.mayEdit, {
          now,
          drawing: source.hands[0]?.name ?? null,
          drawnOn: true,
          nameOf: (file) =>
            designFileKind(file) === "screen" ? canvas?.getState().screenName(file) : undefined,
        });
  const quiet = useQuietSign(canvas, standingNow, drawnStanding, signOpen);
  const standing = othersSave ? standingKept : quiet.standing;
  // A save the Mate has not made yet of what is on its way is no newest save to tell of.
  const saved = !savingOwn && shown?.saved?._tag === "saved" ? shown.saved : null;
  // What the conversation's turn does now, as its working card says it: its Mate's hand says so.
  const doingWords = useLiveDoing((state) => state.doing.get(liveDoingKey(threadRef)) ?? null);
  const drawnSource = useMemo(
    () =>
      source === null
        ? source
        : {
            ...source,
            doing:
              doingWords === null ? null : { conversation: threadRef.threadId, words: doingWords },
          },
    [doingWords, source, threadRef.threadId],
  );
  // Read while the sign is open, and once as the design opens: what changed while the person
  // was away is said then (`awayLine`), once.
  const [awayTold, setAwayTold] = useState<string | null>(null);
  const historyOpen = useSyncExternalStore(
    useCallback((told: () => void) => canvas?.subscribe(told) ?? (() => {}), [canvas]),
    () => historyStanding(canvas ?? undefined) !== null,
  );
  const history = useDesignHistory(
    environmentId,
    (signOpen || historyOpen || awayTold !== path) && saved !== null ? path : null,
    saved?.at ?? null,
  );
  const awayFrom = useDesignVisitedAt(path ?? "");
  useEffect(() => {
    if (path === null || awayTold === path || history.state === "reading" || canvas === null)
      return;
    if (history.state !== "known") {
      setAwayTold(path);
      return;
    }
    const known = history.sittings;
    const tell = () => {
      setAwayTold(path);
      const state = canvas.getState();
      const line = awayLine({
        sittings: known,
        since: awayFrom,
        viewer: room?.reader() ?? { personId, mateId: null },
        nameOf: (file) => (state.files.has(file) ? state.screenName(file) : null),
        mateName: (mate) => room?.mateOf(mate)?.name ?? null,
      });
      if (line !== null) state.say(line);
    };
    // Said once the design's screens stand, so a screen still being read is not taken for gone.
    if (canvas.getState().sourceState === "live") return tell();
    const stop = canvas.subscribe((state) => {
      if (state.sourceState !== "live") return;
      stop();
      tell();
    });
    return stop;
  }, [awayFrom, awayTold, canvas, history, path, personId, room]);
  const restarting = useDesignMateRestarting(environmentId);
  const readPast = useReadPast(environmentId, path);
  const bringBack = useBringBack(environmentId, threadRef.threadId);
  /** The open design made again what it was, or stood again after somebody deleted it. */
  const bringOpenBack = async (id: string): Promise<string | null> => {
    if (path === null) return null;
    try {
      await bringBack(path, id);
      return null;
    } catch (error) {
      return failureWords(error, "It could not be brought back.");
    }
  };
  const takeFurther = async (at: string, step: DesignStep): Promise<string | null> => {
    try {
      if (step === "move") openDesign(await moveTo(at), name);
      else if (step === "merge") await carryDesign.merge(at);
      else if (step === "bring-in") await carryDesign.bringIn(at);
      else await carryDesign.addToDraft(at);
      return null;
    } catch (error) {
      return failureWords(error, "It could not be done.");
    }
  };
  const app: DesignApp = {
    ...props.app,
    environmentId,
    openSite: (url) => useRightPanelStore.getState().openSite(threadRef, url),
    drawAsScreen: (page) => {
      if (path === null) return;
      askFromCanvas(drawPageAsk({ design: path, page }), {
        design: path,
        at: [],
        ...(name === undefined ? {} : { name }),
      });
    },
    compare: setComparing,
    askAbout: (prepared) => {
      if (path === null) return;
      askFromCanvas(prepared, { design: path, at: [], ...(name === undefined ? {} : { name }) });
    },
  };
  const onKeyDownCapture = (event: KeyboardEvent) => {
    if (path === null || event.key.toLowerCase() !== "k") return;
    if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    ask();
  };

  const actingOn = acting === null ? undefined : listed(acting.path);
  const out =
    acting === null || actingOn === undefined
      ? null
      : {
          environmentId,
          path: acting.path,
          name: actingOn.name,
          onClose: () => setActing(null),
        };
  const actDialog =
    acting === null ||
    actingOn === undefined ||
    out === null ||
    list.state !== "known" ||
    list.home === null ? null : acting.act === "copy" ? (
      <CopyDesignDialog {...out} groupId={props.app.groupId} />
    ) : acting.act === "download" ? (
      <DownloadDesign {...out} key={acting.path} />
    ) : (
      <DesignActDialog
        act={acting.act}
        environmentId={environmentId}
        home={list.home}
        name={actingOn.name}
        onClose={() => setActing(null)}
        onMade={(to, called) => openDesign(to, called)}
        path={acting.path}
        taken={[...list.designs, ...list.elsewhere].map((design) => design.path)}
        names={[...list.designs, ...list.elsewhere].map((design) => design.name)}
        write={write}
      />
    );

  return (
    <DesignAppProvider value={app}>
      {actDialog}
      <DesignLibrariesContext value={libraries}>
        <div
          className="flex min-h-0 flex-1 flex-col"
          onKeyDownCapture={onKeyDownCapture}
          ref={roomRoot}
        >
          <DesignPanelView
            mateSettings={<MateSettingsLink environmentId={environmentId} />}
            looks={looks}
            onBringBack={bringOpenBack}
            personId={personId}
            canvas={
              source === null ? null : (
                <div className="relative flex min-h-0 flex-1 flex-col">
                  <DesignInTime
                    asked={asked}
                    held={heldSession(threadRef, source.path)}
                    keeps={`${environmentId}\u0000${source.path}`}
                    onSession={(store) => {
                      session.current = store;
                      setCanvas(store);
                      holdSession(threadRef, source.path, store, () =>
                        pageInView(store.getState()),
                      );
                    }}
                    key={source.path}
                    // Where the Mate's hand is there, saying what it does, the card gives way to it.
                    starting={
                      bringing !== undefined
                        ? `Bringing in ${bringing}`
                        : props.working && startedHere && doingWords === null
                          ? `${mate} is starting`
                          : undefined
                    }
                    onBuild={build}
                    mate={mate}
                    now={now}
                    person={person}
                    personId={personId}
                    agent={agent}
                    room={room}
                    look={look}
                    onStopHand={stopHand}
                    onAsk={askFromCanvas}
                    onBack={() => showWayIn("list")}
                    restarting={restarting}
                    since={(id) =>
                      history.state === "known"
                        ? drewSince(history.sittings, id, personId ?? null)
                        : []
                    }
                    history={{
                      saved: saved === null ? null : history,
                      merged:
                        saved?.place?.main === "same" || saved?.place?.main === "behind"
                          ? true
                          : undefined,
                      faces: (by) => drawersOf({ saved: { _tag: "saved", at: null, by: [...by] } }),
                      mate,
                      me:
                        personId === null
                          ? null
                          : { kind: "person", id: personId, name: person ?? "You" },
                    }}
                    onBringBack={bringOpenBack}
                    readPast={readPast}
                    hostActs={hostActs}
                    onPoint={point}
                    onShown={() => {
                      if (asked !== null) useDesignReveal.getState().settle(asked.at);
                    }}
                    // Drawn as the project saved it, the head says its Mate's state instead: the
                    // sign's history is the Mate's to read.
                    sign={
                      shown === undefined ||
                      standing === null ||
                      source.state === "saved" ? undefined : (
                        <DesignSign
                          name={shown.name}
                          onOpen={setSignOpen}
                          onStep={(step) => takeFurther(shown.path, step)}
                          room={othersSave ? undefined : quiet.room}
                          standing={standing}
                        />
                      )
                    }
                    pageTool={<AddLivePage session={() => session.current} />}
                    share={
                      <SharePress
                        environmentId={environmentId}
                        mate={mate}
                        mayMake={props.writable}
                        onAsk={askFromCanvas}
                        // On a colleague's Mate the link is that Mate's to make: said so, with the
                        // person's own Mate where they have one.
                        whyNot={
                          door.kind === "look"
                            ? `${door.owner === null ? "Only the one who uses this Mate makes its links." : `Only ${door.owner} makes links on ${door.owner}'s Mate.`}${door.edit === null ? "" : ` In ${door.edit.name}, your own Mate, you can make one.`}`
                            : undefined
                        }
                      />
                    }
                    source={drawnSource ?? source}
                  />
                  {comparing === null ? null : (
                    <CompareView
                      assets={source.assets}
                      files={source.files}
                      library={source.library}
                      onClose={() => setComparing(null)}
                      onFix={fix}
                      page={comparing}
                    />
                  )}
                </div>
              )
            }
            list={
              savingOwn && quiet.standing?.saving === true && path !== null
                ? savingIn(inOrder, path)
                : inOrder
            }
            away={away}
            listSaved={read.saved}
            waiting={uses && read.saved === "read" && away == null}
            mate={mate}
            now={now}
            drawers={(design) => <DesignDrawers by={drawersOf(design)} />}
            onMove={
              uses
                ? async (from) => {
                    try {
                      await moveTo(from);
                      return null;
                    } catch (error) {
                      return failureWords(error, "It could not be moved.");
                    }
                  }
                : undefined
            }
            onOpen={openDesign}
            onAct={mayAct ? (at, act) => setActing({ path: at, act }) : undefined}
            onStart={uses && read.saved === undefined ? start : undefined}
            handed={handed ? () => useHandedDesign.getState().take(environmentId) : undefined}
            fromApp={props.codeFolder !== null}
            system={system}
            systemAt={systemAt}
            onSystem={systemAt === null ? undefined : { on: onSystem, set: setOnSystem }}
            onWayIn={showWayIn}
            open={source}
            onItsWay={onItsWay}
            picture={(at, card) => (
              <LiveDesignPicture card={card} environmentId={environmentId} path={at} />
            )}
            wayIn={wayIn}
            newName={starting?.name ?? ""}
            onNewName={nameNew}
            told={failedFile?.gone === true ? failedFile.why : null}
            keepsList={keepsList}
          />
        </div>
      </DesignLibrariesContext>
    </DesignAppProvider>
  );
}

/** A design's card picture: its design is read while its card may be seen (`CardPicture`). */
function LiveDesignPicture(props: {
  readonly environmentId: DesignPanelProps["threadRef"]["environmentId"];
  readonly path: string;
  readonly card: DesignCardShown;
}) {
  return (
    <CardPicture
      onPages={props.card.onPages}
      path={props.path}
      screens={props.card.screens}
      read={(onRead) => (
        <CardReading environmentId={props.environmentId} onRead={onRead} path={props.path} />
      )}
    />
  );
}

/** Holds a card's design while it is mounted, and tells its card each read that has screens. */
function CardReading(props: {
  readonly environmentId: DesignPanelProps["threadRef"]["environmentId"];
  readonly path: string;
  readonly onRead: (read: DesignCardRead) => void;
}) {
  const source = useDesignSource(props.environmentId, props.path);
  const { onRead } = props;
  useEffect(() => {
    if (source !== null && source.files.size > 0)
      onRead({ files: source.files, assets: source.assets, library: source.library ?? null });
  }, [onRead, source]);
  return null;
}
