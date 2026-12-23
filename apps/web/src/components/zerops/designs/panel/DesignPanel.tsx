/**
 * The side panel's Design tab: one design's canvas, or the way in to the project's designs. It reads
 * them from the Mate, turns what the canvas points at into the composer's one design chip, and
 * takes the room while a design is open, the conversation kept beside it.
 */
import { loadDesignStyle } from "@t3tools/shared/design/styles";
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

import { useDesignDrawers } from "~/zerops/designs/useDesign";
import { useNowMs } from "~/zerops/useNowMs";
import { useRightPanelStore } from "~/rightPanelStore";

import { pictureActsOf } from "../pictures/pictures.logic";
import type { PointedDesign } from "../pointed";
import { useDesignList, useDesignSource, useMoveDesign, useWriteDesign } from "./designData";
import { DesignDrawers } from "./DesignDrawers";
import { DesignPanelView, type DesignStart, type DesignWayIn } from "./DesignPanelView";
import { DesignPicture } from "./DesignPicture";
import { pointingContext, pointingKey } from "./designPointing";
import { useDesignReveal } from "./designReveal";
import { useDesignTabs } from "./useDesignTabs";
import { askForDesign, designName, newDesignFiles, newDesignPath } from "./designStart";
import { DrawnDesign } from "./DrawnDesign";
import { AddLivePage } from "../app/AddLivePage";
import { DesignAppProvider, type DesignApp } from "../app/DesignApp";
import { buildAsk, drawPageAsk, fixDifferencesAsk } from "../app/appAsks";
import { CompareView } from "../app/CompareView";
import type { LiveScreen } from "@t3tools/shared/design/model";
import { BuildThis } from "../app/BuildThis";
import type { DesignSessionStore } from "../designSession";
import { useViewerCalled } from "~/zerops/useZeropsMateOwners";
import { useStopDesignHand } from "~/zerops/designs/useDesign";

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
  readonly composer: RefObject<DesignComposer | null>;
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
  // A hand's Stop is its conversation's: its turn and the subagents it started; what is drawn stays.
  const stopHand = useStopDesignHand(environmentId);
  const list = useDesignList(environmentId);
  const source = useDesignSource(environmentId, path);
  const write = useWriteDesign(environmentId);
  const moveDesign = useMoveDesign(environmentId);
  const drawersOf = useDesignDrawers(environmentId);
  // The guide's address, as the Mate's server gives it, goes in every design chip as it is.
  const guide = list.state === "known" ? list.guide : null;
  const now = useNowMs(path === null);
  const pictures = useMemo(() => pictureActsOf(props.driver), [props.driver]);
  const [wayIn, setWayIn] = useState<DesignWayIn>("list");

  // A design is called by its design.json name wherever it is said: its tab, its chip.
  const nameOf = (at: string) =>
    list.state === "known"
      ? [...list.designs, ...list.elsewhere].find((design) => design.path === at)?.name
      : undefined;
  const name = path === null ? undefined : nameOf(path);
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

  // Drawing, the panel takes the room; it gives it back when the design closes.
  const drawing = useEffectEvent((value: boolean) => props.onDrawingChange(value));
  useEffect(() => {
    if (path === null) return;
    drawing(true);
    return () => drawing(false);
  }, [path]);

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
        screen: { file, title: tree.head.title, width: tree.head.width },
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
    if (begin.kind === "words") {
      composer.current?.insertTextAtEnd(askForDesign({ path: to, name: begin.name, guide }), {
        ensureLeadingBoundary: true,
      });
      composer.current?.focusAtEnd();
      return null;
    }
    const style = begin.kind === "style" ? await loadDesignStyle(begin.style) : null;
    const answer = await write(
      to,
      newDesignFiles({
        name: designName(begin.name || (style?.name ?? "")),
        theme: style?.theme ?? null,
        screen: style?.sample ?? null,
      }),
    );
    if (answer.kind === "failed") return answer.message;
    if (answer.kind === "conflict") return "A design of that name stands already: give it another.";
    setWayIn("list");
    openDesign(to, designName(begin.name || (style?.name ?? "")));
    return null;
  };

  // The canvas's session, for what the head adds to the design (a page of the app).
  const session = useRef<DesignSessionStore | null>(null);
  // A page and the screen it was built from, compared over the canvas.
  const [comparing, setComparing] = useState<LiveScreen | null>(null);
  const fix = (page: LiveScreen) => {
    const file = page.screen;
    const tree = file === null ? null : (session.current?.getState().tree(file) ?? null);
    if (path === null || file === null || tree === null) return;
    setComparing(null);
    askFromCanvas(
      fixDifferencesAsk({ design: path, page, screen: { file, title: tree.head.title } }),
      { design: path, at: [{ kind: "screen", file, title: tree.head.title }] },
    );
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
      <div className="flex min-h-0 flex-1 flex-col" onKeyDownCapture={onKeyDownCapture}>
        <DesignPanelView
          canvas={
            source === null ? null : (
              <div className="relative flex min-h-0 flex-1 flex-col">
                <DrawnDesign
                  asked={asked}
                  onSession={(store) => {
                    session.current = store;
                  }}
                  key={source.path}
                  acts={<BuildThis onBuild={build} screen={buildable} />}
                  mate={mate}
                  person={person}
                  pictures={pictures}
                  onStopHand={stopHand}
                  onAsk={askFromCanvas}
                  onBack={() => showWayIn("list")}
                  onPoint={point}
                  onShown={() => {
                    if (asked !== null) useDesignReveal.getState().settle(asked.at);
                  }}
                  pageTool={<AddLivePage session={() => session.current} />}
                  source={source}
                />
                {comparing === null ? null : (
                  <CompareView
                    assets={source.assets}
                    files={source.files}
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
              await moveDesign(from);
              return null;
            } catch (error) {
              return failureWords(error, "It could not be moved.");
            }
          }}
          onOpen={openDesign}
          onStart={start}
          onWayIn={showWayIn}
          open={source}
          picture={(at) => <LiveDesignPicture environmentId={environmentId} path={at} />}
          wayIn={wayIn}
        />
      </div>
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
  return <DesignPicture assets={source.assets} files={source.files} />;
}
