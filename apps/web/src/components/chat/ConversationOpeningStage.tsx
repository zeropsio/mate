import type { TimestampFormat } from "@t3tools/contracts/settings";
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import { openingLimitWords } from "../../zerops/mateOpeningStage";
import type { ZeropsMateIdentity } from "~/zerops/mateIdentities";
import {
  createContext,
  createElement,
  cloneElement,
  use,
  useEffect,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type ReactElement,
} from "react";
import { createPortal } from "react-dom";
import { onReducedMotionChange, prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";
import { gatedPortal } from "../ui/portal-gate";
import {
  MateConnectionState,
  MATE_EMPTY_FACE_CLASS,
  type MateFaceSlot,
} from "../zerops/ZeropsMateEmptyState";
import type { MateFaceProps } from "../zerops/primitives/MateFace";

export type OpeningPhase = "waiting" | "wake" | "hand-off" | "complete";
type OpeningProps = {
  readonly activity?: ZeropsAgentActivity | undefined;
  readonly timestampFormat?: TimestampFormat | undefined;
  readonly notice?: ReactNode;
  /**
   * HQ's words on the last attempt to enter the Mate, where HQ refused it with words: said
   * verbatim in place of the opening's own line while it still tries (`mateNoticeVoice`).
   */
  readonly refusal?: string | undefined;
  readonly threadKey?: string | undefined;
  readonly ready: boolean;
  /** A held source skips the waiting pose; placement still owns `ready`. */
  readonly readPending?: boolean | undefined;
  readonly children?: ReactElement<{ readonly faceSlot?: MateFaceSlot }> | undefined;
  readonly name: string | undefined;
  readonly mate: Pick<
    ZeropsMateIdentity,
    "name" | "tint" | "shape" | "connected" | "project" | "projectId"
  > | null;
};
type StageSlot = OpeningProps & { readonly node: HTMLDivElement };
type AvatarSlot = { readonly node: HTMLSpanElement; readonly face: ReactElement<MateFaceProps> };
const Opening = createContext<{
  readonly stage: StageSlot | null;
  /** The stage says the Mate itself now (`stageSaysMate`): the header holds its place unsaid. */
  readonly saysMate: boolean;
  readonly setStage: (stage: StageSlot) => void;
  readonly setAvatar: (avatar: AvatarSlot) => void;
  readonly releaseStage: (node: HTMLDivElement) => void;
} | null>(null);

/**
 * How what belongs to the conversation stands while a stage opens it: held in its place unseen
 * while the stage waits, arriving from the moment the conversation is placed.
 */
type OpeningWait = "held" | "arrives" | "";
const OpeningWaitContext = createContext<OpeningWait>("");

/**
 * Whether a stage that registers after another begins an opening of its own, or carries on the
 * one under way — one stage, one face and one set of words from a reload's first frame to the
 * conversation, whichever surface draws it as the route's gate moves between its waits:
 * another conversation, or another Mate — or a Mate not known yet after a known one, outside the
 * conversation they share — opens anew; so does a stage after the opening completed, or a cold
 * stage after a ready one on another surface. The Mate named where nobody was yet — a name and
 * face arriving — is the same opening.
 */
export function opensAnew(
  previous: Pick<OpeningProps, "threadKey" | "ready" | "mate"> & { readonly node: unknown },
  next: Pick<OpeningProps, "threadKey" | "ready" | "mate"> & { readonly node: unknown },
  completed: boolean,
): boolean {
  if (
    previous.threadKey !== undefined &&
    next.threadKey !== undefined &&
    previous.threadKey !== next.threadKey
  )
    return true;
  if (previous.mate != null && next.mate != null && previous.mate.projectId !== next.mate.projectId)
    return true;
  // A known Mate followed by one not known yet, outside the one conversation they share: its
  // words and face are not the next one's.
  const sameConversation =
    previous.threadKey !== undefined && previous.threadKey === next.threadKey;
  if (previous.mate != null && next.mate == null && !sameConversation) return true;
  return previous.node !== next.node && (completed || (previous.ready && !next.ready));
}

/** The route shell keeps the stage and its actual face through link/stand-up → chat replacement. */
export function ConversationOpeningProvider({ children }: { readonly children: ReactNode }) {
  const [opening, setStage] = useState<{
    stage: StageSlot | null;
    lastStage: StageSlot | null;
    cycle: number;
  }>({
    stage: null,
    lastStage: null,
    cycle: 0,
  });
  const { stage, lastStage, cycle } = opening;
  // A rendered gap ends the opening. Batched source → destination replacement has no gap.
  if (stage === null && lastStage !== null) setStage({ ...opening, lastStage: null });
  const completed = useRef(false);
  const [avatar, setAvatar] = useState<AvatarSlot | null>(null);
  const [host] = useState(() => document.createElement("div"));
  const registerStage = useCallback(
    (next: StageSlot) =>
      setStage((current) => {
        if (
          current.stage?.node === next.node &&
          current.stage.ready === next.ready &&
          current.stage.activity === next.activity &&
          current.stage.timestampFormat === next.timestampFormat &&
          current.stage.notice === next.notice &&
          current.stage.refusal === next.refusal &&
          current.stage.readPending === next.readPending &&
          current.stage.children === next.children &&
          current.stage.name === next.name &&
          current.stage.mate === next.mate &&
          current.stage.threadKey === next.threadKey
        )
          return current;
        const newOpening =
          current.lastStage !== null && opensAnew(current.lastStage, next, completed.current);
        return { stage: next, lastStage: next, cycle: current.cycle + (newOpening ? 1 : 0) };
      }),
    [],
  );
  const releaseStage = useCallback(
    (node: HTMLDivElement) =>
      setStage((current) => (current.stage?.node === node ? { ...current, stage: null } : current)),
    [],
  );
  const [phase, setPhase] = useState<OpeningPhase>("waiting");
  const onPhase = useCallback((next: OpeningPhase) => {
    completed.current = next === "complete";
    setPhase(next);
  }, []);
  const saysMate = stageSaysMate(stage, phase);
  // Held only while the stage waits: from the moment the conversation is placed — the eyes'
  // opening and what is left of the hand-off after it — everything of it arrives.
  const wait: OpeningWait =
    stage === null
      ? ""
      : phase === "waiting"
        ? "held"
        : phase === "wake" || phase === "hand-off"
          ? "arrives"
          : "";
  const sourceNode = stage?.node;
  useLayoutEffect(() => {
    if (sourceNode === undefined) return;
    sourceNode.appendChild(host);
    return () => host.remove();
  }, [host, sourceNode]);
  const context = useMemo(
    () => ({ stage, saysMate, setStage: registerStage, setAvatar, releaseStage }),
    [stage, saysMate, registerStage, releaseStage],
  );
  return (
    <Opening value={context}>
      <OpeningWaitContext value={wait}>{children}</OpeningWaitContext>
      {stage === null
        ? null
        : createPortal(
            <OpeningSequence key={cycle} {...stage} avatar={avatar} onPhase={onPhase} />,
            host,
          )}
    </Opening>
  );
}

/**
 * Whether the opening stage says the Mate itself — its name, or its face — in this phase: while it
 * waits and wakes. The owner's rule (2026-10-15): what a waiting view says leaves the header,
 * which holds its place with its controls; from the hand-off on, the header says it again.
 */
export function stageSaysMate(
  stage: Pick<OpeningProps, "name" | "mate" | "children"> | null,
  phase: OpeningPhase,
): boolean {
  if (stage === null || (phase !== "waiting" && phase !== "wake")) return false;
  // The link's own words (a restart, a Mate down, unavailable) are no opening: no hand-off is on
  // its way, and the header keeps saying the Mate.
  if (stage.children !== undefined) return false;
  return Boolean(stage.name) || stage.mate !== null;
}

/**
 * What the header says of the Mate — its name, what it is on — held in its place, unseen and
 * unsaid, while the opening stage says the Mate (`stageSaysMate`), and arriving with the
 * conversation from the moment it is placed.
 */
export function ConversationOpeningYields({ children }: { readonly children: ReactNode }) {
  const says = use(Opening)?.saysMate === true;
  const arrives = use(OpeningWaitContext) === "arrives";
  return (
    <span
      aria-hidden={says || undefined}
      className={cn(
        "contents",
        arrives ? "*:animate-arrive" : says && "*:pointer-events-none *:opacity-0",
      )}
    >
      {children}
    </span>
  );
}

/**
 * Whether an opening is bringing the conversation in now — the header's name and subject with it.
 * A part of the header with a fade of its own reads it to end that fade's mark: once the opening
 * has brought it in, its own animation must have nothing left to fall back to.
 */
export function useConversationOpeningArrives(): boolean {
  return use(OpeningWaitContext) === "arrives";
}

/** Whether the conversation's surface is seen: no stage holds it unseen. */
function useConversationOpeningShown(): boolean {
  return use(OpeningWaitContext) !== "held";
}

/**
 * Calls `onArrive` once an opening stops holding the conversation unseen: the composer takes the
 * caret then, where the page holds it nowhere else. Nothing is rendered.
 */
export function ConversationOpeningArrival({ onArrive }: { readonly onArrive: () => void }) {
  // From held to seen, whichever way: with reduced motion the opening goes from waiting to
  // complete and never arrives, and the caret was left on the page.
  const shown = useConversationOpeningShown();
  const wasHeld = useRef(!shown);
  useEffect(() => {
    if (!shown) {
      wasHeld.current = true;
      return;
    }
    if (!wasHeld.current) return;
    wasHeld.current = false;
    const focused = document.activeElement;
    if (focused === null || focused === document.body) onArrive();
  }, [shown, onArrive]);
  return null;
}

/**
 * A part of the conversation's surface that waits for the opening: its children — or, `whole`,
 * the element itself — are unseen while the stage waits, and arrive with the conversation from
 * the moment it is placed, wherever the stage stands while the route changes. The element reads
 * the opening itself, so the view around it never renders for an opening's steps, and nothing
 * asks a `:has()` of the page, which restyled the whole document for every node added anywhere
 * in it.
 */
export function ConversationOpeningWaits({
  as = "span",
  whole = false,
  foot = false,
  shown = true,
  ...props
}: (
  | ({ readonly as: "div" } & ComponentProps<"div">)
  | ({ readonly as?: "span" } & ComponentProps<"span">)
) & {
  readonly whole?: boolean;
  /**
   * The conversation's foot: unseen and taking no keys while the stage waits, it arrives with the
   * conversation.
   */
  readonly foot?: boolean;
  readonly shown?: boolean;
}) {
  const wait = use(OpeningWaitContext);
  if (!shown) return null;
  return createElement(
    as,
    foot
      ? {
          ...props,
          className: cn(
            props.className,
            wait === "held" && "opacity-0 transition-none",
            wait === "arrives" && "animate-arrive motion-reduce:animate-none",
          ),
          // Under the stage the foot takes no keys: nothing typed is ever unseen.
          inert: wait === "held" ? true : props.inert,
        }
      : whole
        ? {
            ...props,
            className: cn(
              props.className,
              wait === "held" && "opacity-0 transition-none",
              wait === "arrives" && "animate-arrive",
            ),
            "data-opening-waits-whole": wait === "" ? undefined : wait,
          }
        : {
            ...props,
            className: cn(
              props.className,
              wait === "held" && "*:pointer-events-none *:opacity-0",
              wait === "arrives" && "*:animate-arrive",
            ),
          },
  );
}

/** The destination keeps the button's geometry; the stage moves its one face into this slot. */
export const ConversationOpeningAvatar = gatedPortal(OpeningAvatar);

function OpeningAvatar({ children }: { readonly children: ReactElement<MateFaceProps> }) {
  const opening = use(Opening);
  const ref = useRef<HTMLSpanElement>(null);
  const setAvatar = opening?.setAvatar;
  useLayoutEffect(() => {
    if (ref.current !== null) setAvatar?.({ node: ref.current, face: children });
  }, [children, setAvatar]);
  // While the conversation arrives, the header's own face fades in here with its name: the stage,
  // fading where it stands, is leaving (inert, unsaid) and no longer the one that says the Mate.
  // The stage's face then takes this slot in the commit the copy leaves it, so nothing lands
  // after the fill, and nothing travels.
  const arrives = use(OpeningWaitContext) === "arrives";
  return (
    <span
      className={cn(
        "relative block size-6 shrink-0",
        arrives && "*:animate-arrive motion-reduce:*:animate-none",
      )}
      ref={ref}
    >
      {opening?.stage?.mate == null || arrives ? children : null}
    </span>
  );
}

const OpeningLayer = createContext<HTMLDivElement | null>(null);

/** Keep the stage in the visible pane while its rows settle out of sight. */
export function ConversationOpeningLayer({ children }: { readonly children: ReactNode }) {
  const [host] = useState(() =>
    typeof document !== "undefined" && typeof document.createElement === "function"
      ? document.createElement("div")
      : null,
  );
  const attach = useCallback(
    (node: HTMLDivElement | null) => {
      if (node !== null && host !== null) node.appendChild(host);
    },
    [host],
  );
  return (
    <OpeningLayer value={host}>
      {children}
      <div className="pointer-events-none absolute inset-0 z-10" ref={attach} />
    </OpeningLayer>
  );
}

export const ConversationOpeningStage = gatedPortal(OpeningStage);

function OpeningStage({
  activity,
  timestampFormat,
  ready,
  name,
  mate,
  threadKey,
  readPending,
  children,
  notice,
  refusal,
}: OpeningProps) {
  const opening = use(Opening);
  const layer = use(OpeningLayer);
  const ref = useRef<HTMLDivElement>(null);
  const setStage = opening?.setStage;
  const releaseStage = opening?.releaseStage;
  useLayoutEffect(() => {
    const node = ref.current;
    return () => {
      if (node !== null) releaseStage?.(node);
    };
  }, [releaseStage]);
  useLayoutEffect(() => {
    if (ref.current !== null)
      setStage?.({
        activity,
        timestampFormat,
        ready,
        name,
        mate,
        threadKey,
        readPending,
        children,
        notice,
        refusal,
        node: ref.current,
      });
  }, [
    activity,
    timestampFormat,
    ready,
    name,
    mate,
    threadKey,
    readPending,
    children,
    notice,
    refusal,
    setStage,
  ]);
  const content =
    opening === null ? (
      <OpeningSequence
        activity={activity}
        timestampFormat={timestampFormat}
        ready={ready}
        name={name}
        mate={mate}
        readPending={readPending}
        notice={notice}
        refusal={refusal}
        avatar={null}
      >
        {children}
      </OpeningSequence>
    ) : (
      <div className="pointer-events-none absolute inset-0 z-10" ref={ref} />
    );
  return layer === null ? content : createPortal(content, layer);
}

function OpeningSequence({
  activity,
  timestampFormat,
  ready,
  name,
  mate,
  notice,
  refusal,
  avatar,
  onPhase,
  readPending = true,
  children,
  node,
}: OpeningProps & {
  readonly node?: HTMLDivElement;
  readonly avatar: AvatarSlot | null;
  readonly onPhase?: (phase: OpeningPhase) => void;
}) {
  const [phase, setPhase] = useState<OpeningPhase | "skipped">(
    ready || (!readPending && children === undefined) ? "skipped" : "waiting",
  );
  // The source owns its composition until hand-off; the destination cannot replace its words
  // or move its centred face while the eyes open.
  const [scene, setScene] = useState({
    node,
    content: children,
    name,
    mate,
    notice,
    refusal,
    activity,
    timestampFormat,
  });
  if (phase === "complete" && scene.content !== undefined) {
    setScene({
      node,
      content: undefined,
      name,
      mate,
      notice,
      refusal,
      activity,
      timestampFormat,
    });
  } else if (phase === "skipped" && !ready && children !== undefined) {
    setScene({
      node,
      content: children,
      name,
      mate,
      notice,
      refusal,
      activity,
      timestampFormat,
    });
    setPhase("waiting");
  } else if (
    phase === "waiting" &&
    !ready &&
    (scene.node === node || children !== undefined) &&
    (scene.content !== children ||
      scene.name !== name ||
      scene.mate !== mate ||
      scene.notice !== notice ||
      scene.refusal !== refusal ||
      scene.activity !== activity ||
      scene.timestampFormat !== timestampFormat)
  ) {
    setScene({
      node,
      content: children,
      name,
      mate,
      notice,
      refusal,
      activity,
      timestampFormat,
    });
  } else if (
    phase === "waiting" &&
    ((scene.activity === undefined && activity !== undefined) || scene.refusal !== refusal)
  ) {
    // What the Mate was last on fills a composition that had none to say, and HQ's words on a
    // refused attempt to enter it follow the link as they come and go, whichever stage read them.
    setScene({ ...scene, activity: scene.activity ?? activity, refusal });
  }
  useLayoutEffect(() => {
    onPhase?.(phase === "skipped" ? "complete" : phase);
  }, [phase, onPhase]);
  const stage = useRef<HTMLDivElement>(null);
  const source = useRef<HTMLDivElement>(null);
  // A stable portal container moves between the two slots; neither React nor the browser clones it.
  const [faceHost] = useState(() => {
    if (typeof document === "undefined" || typeof document.createElement !== "function")
      return null;
    const host = document.createElement("span");
    // Decorative: the header's press owns the pointer once the face has landed in it.
    host.className = "pointer-events-none block size-full";
    return host;
  });
  const setSource = useCallback(
    (node: HTMLDivElement | null) => {
      source.current = node;
      if (node !== null && faceHost !== null && phase !== "complete" && phase !== "skipped")
        node.appendChild(faceHost);
    },
    [faceHost, phase],
  );
  const still = prefersReducedMotion();
  if (ready && phase === "waiting") setPhase(still || mate === null ? "complete" : "wake");
  if (still && (phase === "wake" || phase === "hand-off")) setPhase("complete");
  const finish = useCallback(
    () => setPhase((current) => (current === "waiting" ? current : "complete")),
    [],
  );
  useLayoutEffect(() => {
    if (faceHost === null || (phase !== "wake" && phase !== "hand-off")) return;
    const doc = stage.current?.ownerDocument ?? document;
    const reduced = () => {
      if (prefersReducedMotion()) finish();
    };
    // These are the gestures the timeline observes too; scroll itself also comes from placement
    // and live-follow, so it cannot establish user intent.
    for (const event of ["pointerdown", "keydown", "wheel", "touchmove"])
      doc.addEventListener(event, finish, { capture: true, passive: true });
    const stopMotionChanges = onReducedMotionChange(reduced);
    return () => {
      for (const event of ["pointerdown", "keydown", "wheel", "touchmove"])
        doc.removeEventListener(event, finish, true);
      stopMotionChanges();
    };
  }, [phase, finish, faceHost]);
  useLayoutEffect(() => {
    if (faceHost === null) return;
    if (phase === "complete" || phase === "skipped") {
      faceHost.removeAttribute("style");
      if (avatar?.node.isConnected) avatar.node.appendChild(faceHost);
      else faceHost.remove();
      return;
    }

    // Until it lands the face stays on the stage, and hands over fading with it where it stands.
    source.current?.appendChild(faceHost);
  }, [phase, avatar?.node, faceHost]);
  useLayoutEffect(() => () => faceHost?.remove(), [faceHost]);
  // Receive the source's native face and callbacks. The one portal keeps its component
  // through composition changes; only readiness transfers its pose to the sequence.
  const [sourceFace, receiveFace] = useState<ReactElement<MateFaceProps> | null>(null);
  const carryFace = (face: ReactElement<MateFaceProps>) =>
    faceHost === null ? (
      face
    ) : (
      <OpeningFaceSource face={face} receive={receiveFace} sourceRef={setSource} />
    );
  const renderFace = () => {
    if (faceHost === null || sourceFace === null) return null;
    const landed = phase === "complete" || phase === "skipped";
    const pose =
      landed && avatar !== null
        ? {
            ...avatar.face.props,
            className: avatar.face.props.className,
            style: avatar.face.props.style,
            greets: false,
            known: avatar.face.props.known ?? true,
            onRestartCycle: avatar.face.props.onRestartCycle,
            paces: avatar.face.props.paces ?? false,
            restarting: avatar.face.props.restarting ?? false,
            tracks: avatar.face.props.tracks ?? false,
            cues: avatar.face.props.cues,
          }
        : phase === "waiting"
          ? { className: "size-full" }
          : {
              className: "size-full",
              state: "idle" as const,
              greets: false,
              known: false,
              restarting: false,
              paces: false,
              tracks: false,
              cues: avatar?.face.props.cues,
            };
    return createPortal(
      <div
        className={cn(
          "relative size-full",
          // The stage's eyes are solid drawings throughout (the face's own easing is held off them,
          // `!` over mate-face.css); waking, only their height opens.
          !landed && "[&_:is([data-mate-face-eye],[data-mate-face-shut])]:transition-none!",
          phase === "wake" &&
            "[&_[data-mate-face-eye]]:origin-center! [&_[data-mate-face-eye]]:transform-fill! [&_[data-mate-face-eye]]:animate-conversation-eye-open! motion-reduce:[&_[data-mate-face-eye]]:animate-none!",
        )}
        onAnimationEnd={(event) => {
          if (
            event.animationName === "conversation-eye-open" &&
            phase === "wake" &&
            event.target instanceof Element &&
            event.target.getAttribute("data-mate-face-eye") === "left"
          )
            setPhase("hand-off");
        }}
      >
        {cloneElement(sourceFace, pose)}
      </div>,
      faceHost,
    );
  };
  if (phase === "skipped" && mate === null) return null;
  return (
    <>
      {renderFace()}
      <div
        // Leaving from the moment the conversation is placed: it fades where it stands, says
        // nothing more to assistive technology and takes no press; the header says the Mate now.
        aria-hidden={phase === "waiting" ? undefined : true}
        inert={phase === "wake" || phase === "hand-off"}
        className={cn(
          phase === "skipped"
            ? "invisible pointer-events-none absolute inset-0 z-10"
            : scene.content === undefined
              ? "pointer-events-none absolute inset-0 z-10"
              : "pointer-events-auto absolute inset-0 z-10",
          // From the moment the conversation is placed, through the eyes' opening and the hand-off
          // after it, the stage's words and face fade where they stand: one exit, never started
          // again as the phase changes. The hand-off's own animation only marks its end.
          (phase === "wake" || phase === "hand-off") && "*:animate-stage-exit",
          phase === "hand-off" && "animate-conversation-handoff",
          phase === "complete" && "invisible",
          "motion-reduce:animate-none!",
        )}
        ref={stage}
        onAnimationEnd={(event) => {
          if (
            event.target === event.currentTarget &&
            event.animationName === "conversation-handoff"
          )
            finish();
        }}
      >
        {scene.content !== undefined ? (
          cloneElement(scene.content, {
            faceSlot: carryFace,
          })
        ) : (
          <MateConnectionState
            notice={scene.notice}
            mate={scene.mate}
            face="waking"
            faceSlot={carryFace}
            // Named from the last visit on a reload (`mateIdentityMemory`); with nothing remembered
            // it holds its place without a name, never one it takes back.
            headline={
              scene.name
                ? `${scene.name} is opening the conversation.`
                : "Opening the conversation."
            }
            secondary={
              scene.refusal ??
              openingLimitWords(scene.activity, scene.name || "The Mate", scene.timestampFormat) ??
              "Picking up where it left off."
            }
            actions={null}
          />
        )}
      </div>
    </>
  );
}

function OpeningFaceSource({
  face,
  receive,
  sourceRef,
}: {
  readonly face: ReactElement<MateFaceProps>;
  readonly receive: (face: ReactElement<MateFaceProps>) => void;
  readonly sourceRef: (node: HTMLDivElement | null) => void;
}) {
  useLayoutEffect(() => receive(face), [face, receive]);
  return <div className={MATE_EMPTY_FACE_CLASS} ref={sourceRef} />;
}
