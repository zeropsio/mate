/**
 * The side panel's Design tab: one design's canvas, or the way in to the project's designs. It reads
 * them from the Mate, turns what the canvas points at into the composer's one design chip, and
 * takes the room while a design is open, the conversation kept beside it.
 */
import { loadDesignStyle } from "@t3tools/shared/design/styles";
import { designStanding, type DesignStep } from "@t3tools/client-runtime/zerops/designStanding";
import { failureWords } from "@t3tools/shared/failureWords";
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";

import { useDesignDrawers, useDesignsFiles } from "~/zerops/designs/useDesign";
import { designListMoving, type DesignMove } from "@t3tools/client-runtime/zerops/designList";
import { useNowMs } from "~/zerops/useNowMs";
import { useNearViewport } from "~/hooks/useNearViewport";
import { useRightPanelStore } from "~/rightPanelStore";

import { useStartsFromApp } from "../code/StartFromApp";
import { libraryChoices } from "../libraries/library.logic";
import { DesignLibrariesContext } from "../libraries/LibraryPress";
import { designAgentOf } from "../agent";
import type { PointedDesign } from "../pointed";
import type { DesignSource } from "../source";
import {
  useBringBack,
  useCarryDesign,
  useDesignHistory,
  useDesignList,
  useDesignSource,
  useMoveDesign,
  usePastDesign,
  useScreenFileActs,
  useWriteDesign,
} from "./designData";
import { DesignDrawers } from "./DesignDrawers";
import { DesignPastList, PastLine, SittingPicture } from "./DesignPast";
import { DesignPanelView, type DesignStart, type DesignWayIn } from "./DesignPanelView";
import { DesignPicture } from "./DesignPicture";
import { DesignSign } from "./DesignSign";
import { pointingContext, pointingKey } from "./designPointing";
import { useDesignReveal } from "./designReveal";
import { useDesignTabs } from "./useDesignTabs";
import { designName, newDesignFiles, newDesignPath } from "./designStart";
import { designScreens } from "./designFiles";
import { lookId, type ProjectLook } from "./StylePicker";
import { DrawnDesign } from "./DrawnDesign";
import { AddLivePage } from "../app/AddLivePage";
import { DesignAppProvider, type DesignApp } from "../app/DesignApp";
import { buildAsk, drawPageAsk, fixDifferencesAsk } from "../app/appAsks";
import { CompareView } from "../app/CompareView";
import type { LiveScreen } from "@t3tools/shared/design/model";
import { BuildThis } from "../app/BuildThis";
import type { DesignSessionStore } from "../designSession";
import { useViewerCalled } from "~/zerops/useZeropsMateOwners";
import { useZeropsSession } from "~/zerops/sessionContext";
import { useStopDesignHand } from "~/zerops/designs/useDesign";
import { useDesignRoom } from "~/zerops/designs/useDesignRoom";

import { useDesignVisitedAt } from "../canvas/designVisits";
import { awayLine } from "../people/awayLine";

/** What the panel asks of the conversation's composer (`ChatComposerHandle`). */
interface DesignComposer {
  readonly pointDesign: (
    selection: ReturnType<typeof pointingContext> | null,
    options?: { focus?: boolean; held?: boolean },
  ) => void;
  readonly insertTextAtEnd: (
    text: string,
    options?: { ensureLeadingBoundary?: boolean },
  ) => boolean;
  readonly focusAtEnd: () => void;
}

export interface DesignPanelProps {
  readonly threadRef: NonNullable<Parameters<typeof useDesignTabs>[0]>;
  /** The design's folder; null for the way in. */
  readonly path: string | null;
  readonly mate: string | undefined;
  /** The coding agent the composer sends to (`codex`): which picture asks it can answer. */
  readonly driver: string | null;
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
  /** True while a design is open: the panel takes the room, the conversation stays beside it. */
  readonly onDrawingChange: (drawing: boolean) => void;
}

export function DesignPanel(props: DesignPanelProps) {
  const { threadRef, path, composer } = props;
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
  const source = useDesignSource(environmentId, path, threadRef.threadId, props.codeFolder);
  const screenFile = useScreenFileActs(threadRef, source?.path ?? null);
  const write = useWriteDesign(environmentId, threadRef.threadId);
  const moveDesign = useMoveDesign(environmentId);
  // A move on its way and, once done, where it went: the list shows one card for it throughout,
  // and the tab on its old place becomes its new place's (`designMoved`).
  const [move, setMove] = useState<DesignMove | null>(null);
  const list = useMemo(() => designListMoving(read, move), [move, read]);
  // The project's designs whose look was saved as a style: read whole, to start from and to draw.
  const lookPaths = useMemo(
    () =>
      list.state === "known"
        ? list.designs.filter((design) => design.isStyle === true).map((design) => design.path)
        : [],
    [list],
  );
  const lookFiles = useDesignsFiles(environmentId, lookPaths);
  const looks = useMemo(
    (): ReadonlyArray<ProjectLook> =>
      lookFiles.flatMap(({ path, files }) => {
        const read = designScreens(files);
        const first = read.screens[0];
        const sample = first === undefined ? undefined : files.get(first)?.text;
        if (sample === undefined) return [];
        return [
          { path, name: read.name ?? path.split("/").at(-1) ?? path, design: read.page, sample },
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
  // Its history, read while the sign is open, and the state of it looked at in place of the design.
  const [signOpen, setSignOpen] = useState(false);
  const [lookedAt, setLookedAt] = useState<{
    readonly path: string;
    readonly id: string;
    readonly at: string;
  } | null>(null);
  const looking = lookedAt !== null && lookedAt.path === path ? lookedAt : null;
  // Ages in the list, the history, and the sign's "Drawn last by Dana, 5 minutes ago".
  const now = useNowMs();
  const agent = useMemo(
    () => designAgentOf(props.driver, props.driverModels),
    [props.driver, props.driverModels],
  );
  const libraries = useMemo(
    () => (list.state !== "known" || path === null ? [] : libraryChoices(list.designs, path)),
    [list, path],
  );
  const [wayIn, setWayIn] = useState<DesignWayIn>("list");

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
  const showWayIn = (page: DesignWayIn) => {
    setWayIn(page);
    if (path !== null) useRightPanelStore.getState().open(threadRef, "design");
  };

  // With one design and no tab of it open yet, the way in opens it at once.
  const only =
    list.state === "known" && list.designs.length === 1 && list.elsewhere.length === 0
      ? list.designs[0]!.path
      : null;
  const onlyTabOpen = useRightPanelStore((store) =>
    only === null
      ? false
      : Object.values(store.byThreadKey).some((panel) =>
          panel.surfaces.some((surface) => surface.id === `design:${only}`),
        ),
  );
  useEffect(() => {
    if (path === null && only !== null && !onlyTabOpen && wayIn === "list") {
      useRightPanelStore.getState().openDesign(threadRef, only, nameOf(only));
    }
  }, [only, onlyTabOpen, path, threadRef, wayIn]);

  // Drawing, the panel takes the room; it gives it back when the design closes. The wall a new
  // design starts from takes it too: its pictures are what a person picks by.
  const wall =
    path === null &&
    list.state === "known" &&
    (wayIn === "start" || (list.designs.length === 0 && list.elsewhere.length === 0));
  const drawing = useEffectEvent((value: boolean) => props.onDrawingChange(value));
  useEffect(() => {
    if (path === null && !wall) return;
    drawing(true);
    return () => drawing(false);
  }, [path, wall]);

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
    composer.current?.pointDesign(next === null ? null : pointingContext(next, guide), {
      held: !picked,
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
        guide,
      }),
      at,
    );
  };

  const ask = () => {
    if (path === null) return;
    const at = pointed.current ?? { design: path, at: [], ...(name === undefined ? {} : { name }) };
    composer.current?.pointDesign(pointingContext(at, guide), { focus: true });
  };
  /**
   * The canvas's ask with its own words after the chip: the one way an ask reaches the composer
   * (versions, Build this, Compare, a page drawn as a screen). `about` points at something other
   * than the selection. The person sends it.
   */
  const askFromCanvas = (words?: string, about?: PointedDesign) => {
    if (path === null) return;
    if (typeof words !== "string" && about === undefined) {
      ask();
      return;
    }
    const at = about ??
      pointed.current ?? { design: path, at: [], ...(name === undefined ? {} : { name }) };
    composer.current?.pointDesign(pointingContext(at, guide), {});
    if (typeof words === "string" && words !== "")
      composer.current?.insertTextAtEnd(words, { ensureLeadingBoundary: true });
    composer.current?.focusAtEnd();
  };

  // A sent chip pressed: its place is shown, without a new chip for it.
  const asked = useDesignReveal((state) => (state.asked?.design === path ? state.asked : null));

  const start = async (begin: DesignStart): Promise<string | null> => {
    if (list.state !== "known") return "The designs are still being read.";
    if (list.home === null) return `Update ${mate} to draw here.`;
    const to = newDesignPath(
      list.home,
      begin.name,
      list.designs.map((design) => design.path),
    );
    // From words: the new design's chip, as pointing makes one, and the person's words after it.
    if (begin.kind === "words") {
      composer.current?.pointDesign(
        pointingContext({ design: to, name: designName(begin.name), at: [], fresh: true }, guide),
        { focus: true },
      );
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
        name: designName(begin.name || (look?.name ?? style?.name ?? "")),
        theme: look?.design.theme ?? style?.theme ?? null,
        screen: look?.sample ?? style?.sample ?? null,
        ...(look === undefined
          ? {}
          : { more: new Map([...look.design.parts, ...look.design.code]) }),
      }),
    );
    if (answer.kind !== "written") useStartsFromApp.getState().take(to);
    if (answer.kind === "failed") return answer.message;
    if (answer.kind === "conflict") return "A design of that name stands already: give it another.";
    setWayIn("list");
    openDesign(to, designName(begin.name || (look?.name ?? style?.name ?? "")));
    return null;
  };

  // The canvas's session, for what the head adds to the design (a page of the app).
  const session = useRef<DesignSessionStore | null>(null);
  // The canvas's session once it stands: what the panel says on the canvas waits for it.
  const [canvas, setCanvas] = useState<DesignSessionStore | null>(null);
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
  // Where the open design stands, and the press that takes it further. Moved, it opens where it is now.
  const standing =
    shown === undefined || source === null
      ? null
      : designStanding(shown, mate, source.mayEdit, {
          now,
          drawing: source.hands[0]?.name ?? null,
        });
  const saved = shown?.saved?._tag === "saved" ? shown.saved : null;
  // Read while the sign is open, and once as the design opens: what changed while the person
  // was away is said then (`awayLine`), once.
  const [awayTold, setAwayTold] = useState<string | null>(null);
  const history = useDesignHistory(
    environmentId,
    (signOpen || awayTold !== path) && saved !== null ? path : null,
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
    const known = history.last;
    const tell = () => {
      setAwayTold(path);
      const state = canvas.getState();
      const line = awayLine({
        last: known,
        since: awayFrom,
        viewer: personId,
        nameOf: (file) => (state.files.has(file) ? state.screenName(file) : null),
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
  }, [awayFrom, awayTold, canvas, history, path, personId]);
  const past = usePastDesign(environmentId, path, looking?.id ?? null);
  const pastSource =
    looking === null || past.state !== "known" || source === null
      ? null
      : { ...past.source, library: source.library ?? null };
  const bringBack = useBringBack(environmentId, threadRef.threadId);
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
    openSite: (url) => useRightPanelStore.getState().openSite(threadRef, url),
    drawAsScreen: (page) => {
      if (path === null) return;
      askFromCanvas(drawPageAsk({ design: path, page, guide }), {
        design: path,
        at: [],
        ...(name === undefined ? {} : { name }),
      });
    },
    compare: setComparing,
  };
  const onKeyDownCapture = (event: KeyboardEvent) => {
    if (path === null || event.key.toLowerCase() !== "k") return;
    if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    ask();
  };

  return (
    <DesignAppProvider value={app}>
      <DesignLibrariesContext value={libraries}>
        <div className="flex min-h-0 flex-1 flex-col" onKeyDownCapture={onKeyDownCapture}>
          <DesignPanelView
            looks={looks}
            canvas={
              source === null ? null : (
                <div className="relative flex min-h-0 flex-1 flex-col">
                  <DrawnDesign
                    asked={asked}
                    onSession={(store) => {
                      session.current = store;
                      setCanvas(store);
                    }}
                    key={pastSource === null ? source.path : `${source.path}@${looking!.id}`}
                    acts={<BuildThis onBuild={build} screen={buildable} />}
                    mate={mate}
                    person={person}
                    personId={personId}
                    agent={agent}
                    room={pastSource === null ? room : undefined}
                    onStopHand={stopHand}
                    onAsk={askFromCanvas}
                    onBack={() => showWayIn("list")}
                    screenFile={screenFile}
                    onPoint={pastSource === null ? point : NOTHING}
                    onShown={() => {
                      if (asked !== null) useDesignReveal.getState().settle(asked.at);
                    }}
                    sign={
                      shown === undefined || standing === null ? undefined : (
                        <DesignSign
                          name={shown.name}
                          onStep={(step) => takeFurther(shown.path, step)}
                          standing={standing}
                          onOpen={setSignOpen}
                          history={
                            saved === null
                              ? undefined
                              : (close) => (
                                  <DesignPastList
                                    files={source.files}
                                    history={history}
                                    now={now}
                                    onLook={(sitting) => {
                                      setLookedAt(
                                        sitting === null
                                          ? null
                                          : { path: source.path, id: sitting.id, at: sitting.at },
                                      );
                                      close();
                                    }}
                                    picture={(sitting) => (
                                      <LiveSittingPicture
                                        environmentId={environmentId}
                                        files={sitting.files}
                                        id={sitting.id}
                                        library={source.library}
                                        path={source.path}
                                      />
                                    )}
                                    shown={looking?.id ?? null}
                                  />
                                )
                          }
                        />
                      )
                    }
                    past={
                      looking === null ? undefined : (
                        <PastLine
                          at={looking.at}
                          failure={past.state === "failed" ? past.message : null}
                          now={now}
                          onBringBack={
                            source.mayEdit
                              ? async () => {
                                  try {
                                    await bringBack(looking.path, looking.id);
                                    setLookedAt(null);
                                    return null;
                                  } catch (error) {
                                    return failureWords(error, "It could not be brought back.");
                                  }
                                }
                              : undefined
                          }
                          onNow={() => setLookedAt(null)}
                          reading={past.state === "reading"}
                        />
                      )
                    }
                    pageTool={<AddLivePage session={() => session.current} />}
                    source={pastSource ?? source}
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
            list={list}
            mate={mate}
            now={now}
            drawers={(design) => <DesignDrawers by={drawersOf(design)} />}
            onMove={async (from) => {
              try {
                await moveTo(from);
                return null;
              } catch (error) {
                return failureWords(error, "It could not be moved.");
              }
            }}
            onOpen={openDesign}
            onStart={start}
            fromApp={props.codeFolder !== null}
            onWayIn={showWayIn}
            open={source}
            picture={(at) => <LiveDesignPicture environmentId={environmentId} path={at} />}
            wayIn={wayIn}
          />
        </div>
      </DesignLibrariesContext>
    </DesignAppProvider>
  );
}

/** A design's card picture, read while its card is shown. */
function LiveDesignPicture(props: {
  readonly environmentId: DesignPanelProps["threadRef"]["environmentId"];
  readonly path: string;
}) {
  const source = useDesignSource(props.environmentId, props.path);
  if (source === null || source.files.size === 0) return null;
  return <DesignPicture assets={source.assets} files={source.files} library={source.library} />;
}

const NOTHING = () => undefined;

/** A sitting's picture, read once its row is near the view: a long history reads what is looked at. */
function LiveSittingPicture(props: {
  readonly environmentId: DesignPanelProps["threadRef"]["environmentId"];
  readonly path: string;
  readonly id: string;
  readonly files: ReadonlyArray<string>;
  readonly library: DesignSource["library"];
}) {
  const { ref, near } = useNearViewport<HTMLSpanElement>();
  const past = usePastDesign(props.environmentId, props.path, near ? props.id : null);
  const source = past.state === "known" ? { ...past.source, library: props.library ?? null } : null;
  return (
    <span className="block size-full" ref={ref}>
      <SittingPicture files={props.files} source={source} />
    </span>
  );
}
