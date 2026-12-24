/**
 * One design on the canvas in the side panel. The canvas owns the selection; this tells the panel
 * what it points at, and shows on it the place a sent chip asks for.
 */
import { designFileKind } from "@t3tools/shared/design/format";
import { nodeLines } from "@t3tools/shared/design/tree";
import type { ReactNode } from "react";
import { useEffect, useEffectEvent, useState } from "react";

import { DesignCanvas, type DesignCanvasProps } from "../canvas/DesignCanvas";
import { canvasHand } from "../canvas/hand";
import type { DesignSession, DesignSessionStore } from "../designSession";
import { LivePages } from "../app/LivePages";
import { SessionInspector } from "../inspector/SessionInspector";
import type { DesignAgent } from "../agent";
import type { PreparedAsk } from "../asks";
import type { PointedDesign } from "../pointed";
import type { DesignRoom } from "~/zerops/designs/designRoom";

import type { DesignHandStop, DesignSource } from "../source";
import { pointedBy, type PointedPlace } from "./designPointing";
import type { PlaceAsked } from "./designReveal";
import { designTailwindUrl } from "./designTailwind";

export interface DrawnDesignProps {
  readonly source: DesignSource;
  /** ⌘K, or with `words` an ask of the canvas's own (versions) after the chip. */
  readonly onAsk?: ((ask?: PreparedAsk, about?: PointedDesign) => void) | undefined;
  /** The Mate, by name, for the canvas's presses. */
  readonly mate?: string | undefined;
  /** What the coding agent behind the composer can do. */
  readonly agent?: DesignAgent | undefined;
  /** Stops a hand's turn, its subagents with it. */
  readonly onStopHand?: ((stop: DesignHandStop) => void) | undefined;
  /** The person by name, for the notes they sign. */
  readonly person?: string | null | undefined;
  /** The same person by their Zerops user id. */
  readonly personId?: string | null | undefined;
  /** Everyone else who has the design open, each through their own Mate. */
  readonly room?: DesignRoom | undefined;
  /** A colleague's design opened to look (`DesignCanvasProps.look`). */
  readonly look?: DesignCanvasProps["look"];
  readonly onBack: () => void;
  readonly pageTool?: ReactNode;
  /** The design's public link press (`DesignCanvasProps.share`). */
  readonly share?: ReactNode;
  /** The design's name and where it stands, in the corner bar. */
  readonly sign?: ReactNode;
  /** While the design is shown as it was: the line that says so. */
  readonly past?: ReactNode;
  /** Where it opens (`DesignCanvasProps.opensAt`). */
  readonly opensAt?: DesignCanvasProps["opensAt"] | undefined;
  /** Where the person leaves it is kept under this name (`DesignCanvasProps.keeps`). */
  readonly keeps?: string | undefined;
  readonly onBuild?: DesignCanvasProps["onBuild"];
  /**
   * What is selected now; null for nothing. `picked` is false when the person selected nothing
   * new: the text moved under the selection, or a chip's place was shown.
   */
  readonly onPoint: (pointed: PointedDesign | null, picked: boolean) => void;
  /** The place a sent chip asks for, until `onShown`. */
  readonly asked: PlaceAsked | null;
  readonly onShown: () => void;
  /** What the app does for the canvas's menus (`DesignCanvasProps.hostActs`). */
  readonly hostActs?: DesignCanvasProps["hostActs"];
  /** Hands the panel the canvas's session, for what its head adds to the design. */
  readonly onSession?: ((session: DesignSessionStore) => void) | undefined;
  /** A session this design's canvas had before (`DesignCanvasProps.session`). */
  readonly session?: DesignSessionStore | undefined;
  readonly heights?: DesignCanvasProps["heights"];
  readonly onStands?: DesignCanvasProps["onStands"];
  /** While nothing is drawn yet and the Mate is at work on it (`DesignCanvasProps.starting`). */
  readonly starting?: string | undefined;
}

const pointedIn = (session: DesignSession): PointedDesign | null =>
  pointedBy(session.path, session.selection, (screen) => {
    const text = session.files.get(screen)?.text;
    const tree = session.tree(screen);
    return text === undefined || tree === null
      ? null
      : { text, tree, name: session.screenName(screen) };
  });

export function DrawnDesign(props: DrawnDesignProps) {
  const { source, asked } = props;
  const [session, setSession] = useState<DesignSessionStore | null>(null);
  const point = useEffectEvent(props.onPoint);
  const shown = useEffectEvent(props.onShown);
  const handOver = useEffectEvent((store: DesignSessionStore) => props.onSession?.(store));
  useEffect(() => {
    if (session !== null) handOver(session);
  }, [session]);

  useEffect(
    () =>
      session?.subscribe((state, before) => {
        if (state.drag !== null) return;
        if (state.selection === before.selection && state.files === before.files) return;
        point(pointedIn(state), state.files === before.files);
      }),
    [session],
  );

  const read = source.files.size > 0;
  useEffect(() => {
    if (session === null || asked === null || !read) return;
    const state = session.getState();
    // A component asked for (Go to component from a design using this one) opens as its card.
    if (
      asked.file !== null &&
      designFileKind(asked.file) === "part" &&
      state.files.has(asked.file)
    ) {
      state.openPart(asked.file);
      point(pointedIn(session.getState()), false);
      shown();
      return;
    }
    // Taken on from a colleague's Mate: it opens where the person looked there.
    const look = asked.to?.look ?? null;
    if (look !== null) {
      state.showLook(look);
      shown();
      return;
    }
    const found = placeOnCanvas(state, asked);
    if (found !== null) {
      state.select(found);
      // Its screen: the canvas opens there, or glides there when it stands already.
      if (asked.file !== null) state.showScreen(asked.file);
      point(pointedIn(session.getState()), false);
    }
    shown();
  }, [asked, read, session]);

  return (
    <DesignCanvas
      beside={<LivePages />}
      hand={canvasHand}
      inspector={<SessionInspector />}
      mate={props.mate}
      person={props.person}
      personId={props.personId}
      agent={props.agent}
      room={props.room}
      look={props.look}
      onStopHand={props.onStopHand}
      onBuild={props.onBuild}
      pageTool={props.pageTool}
      share={props.share}
      sign={props.sign}
      past={props.past}
      {...(props.opensAt === undefined ? {} : { opensAt: props.opensAt })}
      keeps={props.keeps}
      {...(props.onAsk === undefined ? {} : { onAsk: props.onAsk })}
      onBack={props.onBack}
      onSession={setSession}
      session={props.session}
      heights={props.heights}
      onStands={props.onStands}
      hostActs={props.hostActs}
      source={source}
      starting={props.starting}
      tailwindUrl={designTailwindUrl()}
    />
  );
}

/** The element a chip named, by its lines; its screen when the text has moved on since. */
function placeOnCanvas(
  session: DesignSession,
  place: PointedPlace,
): DesignSession["selection"] | null {
  const { file, lines } = place;
  if (file === null) return null;
  const text = session.files.get(file)?.text;
  const tree = session.tree(file);
  if (text === undefined || tree === null) return null;
  const ids = [...tree.nodes.keys()].filter((id) => id !== tree.body);
  // Exactly its lines, as a chip names them; else the outermost element its first line starts, as
  // a Mate names one in its answer (`home.html:14`).
  const node =
    lines === null
      ? undefined
      : (ids.find((id) => {
          const [first, last] = nodeLines(text, tree, id);
          return first === lines[0] && last === lines[1];
        }) ?? ids.find((id) => nodeLines(text, tree, id)[0] === lines[0]));
  return node === undefined
    ? { kind: "screens", screens: [file] }
    : { kind: "nodes", screen: file, nodes: [node] };
}
