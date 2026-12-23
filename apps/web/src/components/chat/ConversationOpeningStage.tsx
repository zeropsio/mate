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
import { ConversationWait } from "./ConversationWait";

export type OpeningPhase = "waiting" | "wake" | "hand-off" | "complete";
type OpeningProps = {
  /**
   * HQ's words on the last attempt to enter the Mate, where HQ refused it with words: said
   * verbatim in place of the opening's own line while it still tries (`mateNoticeVoice`).
   */
  readonly refusal?: string | undefined;
  readonly threadKey?: string | undefined;
  readonly ready: boolean;
  /** `false`: its words are held already, so nothing is waited for; placement still owns `ready`. */
  readonly readPending?: boolean | undefined;
  /**
   * A birth's or a sign-in's own composition, its face large: it opens the sequence that hands that
   * face over to the conversation. A stage without one draws the quiet wait (`ConversationWait`),
   * and only carries a sequence on where one is under way.
   */
  readonly children?: ReactElement<{ readonly faceSlot?: MateFaceSlot }> | undefined;
  /** Nothing was asked yet: the wait draws no conversation's outline. */
  readonly nothingAsked?: boolean | undefined;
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
  readonly setStage: (stage: StageSlot) => void;
  readonly setAvatar: (avatar: AvatarSlot) => void;
  readonly releaseStage: (node: HTMLDivElement) => void;
  readonly waits: { current: Waited | null };
} | null>(null);

/** The conversation last waited for, and since when: a wait goes on across the surfaces drawing it. */
interface Waited {
  readonly projectId: string | undefined;
  readonly since: number;
  /** When the surface drawing it left, until another draws it on. */
  leftAt: number | null;
}
const WAIT_CARRIES_MS = 250;

function waitGoesOn(last: Waited | null, projectId: string | undefined, now: number): boolean {
  return (
    last !== null &&
    (last.leftAt === null || now - last.leftAt < WAIT_CARRIES_MS) &&
    (last.projectId === undefined || projectId === undefined || last.projectId === projectId)
  );
}

function waitedFor(waits: { current: Waited | null }, projectId: string | undefined): number {
  const now = performance.now();
  const last = waits.current;
  const goesOn = waitGoesOn(last, projectId, now);
  waits.current = {
    projectId: projectId ?? (goesOn ? last?.projectId : undefined),
    since: goesOn && last !== null ? last.since : now,
    leftAt: null,
  };
  return now - waits.current.since;
}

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
function opensAnew(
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
  const [avatar, setAvatarSlot] = useState<AvatarSlot | null>(null);
  // The header's slot reports its face at each of its draws; only a new slot or another face
  // is news, so the stage's provider does not draw again for the same one.
  const setAvatar = useCallback(
    (next: AvatarSlot) =>
      setAvatarSlot((current) =>
        current !== null && current.node === next.node && sameFace(current.face, next.face)
          ? current
          : next,
      ),
    [],
  );
  const [host] = useState(() => document.createElement("div"));
  const waits = useRef<Waited | null>(null);
  const registerStage = useCallback(
    (next: StageSlot) =>
      setStage((current) => {
        if (
          current.stage?.node === next.node &&
          current.stage.ready === next.ready &&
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
        if (next.children === undefined && (current.lastStage === null || newOpening))
          return current.stage === null && current.lastStage === null
            ? current
            : { ...current, stage: null, lastStage: null };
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
    () => ({ stage, setStage: registerStage, setAvatar, releaseStage, waits }),
    [stage, registerStage, releaseStage],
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

/** Whether the conversation's surface is seen: no stage holds it unseen. */
function useConversationOpeningShown(): boolean {
  return use(OpeningWaitContext) !== "held";
}

/**
 * Whether an opening is still under way for the conversation: a stage holds it unseen, or it is
 * arriving from under the stage. What moves its view meanwhile is not watched moving.
 */
export function useConversationOpeningUnderway(): boolean {
  return use(OpeningWaitContext) !== "";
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
  const wait = use(OpeningWaitContext);
  const ref = useRef<HTMLSpanElement>(null);
  const setAvatar = opening?.setAvatar;
  useLayoutEffect(() => {
    if (ref.current !== null) setAvatar?.({ node: ref.current, face: children });
  }, [children, setAvatar]);
  // The header's own face stands from the first frame, beside the stage's large one; once the
  // opening completes, the stage's face takes this slot in the same commit (`OpeningSequence`),
  // so the slot is never empty and nothing travels.
  const landed = opening?.stage?.mate != null && wait === "";
  return (
    <span className="relative block size-6 shrink-0" ref={ref}>
      {landed ? null : children}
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
  ready,
  name,
  mate,
  threadKey,
  readPending,
  children,
  refusal,
  nothingAsked,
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
        ready,
        name,
        mate,
        threadKey,
        readPending,
        children,
        refusal,
        node: ref.current,
      });
  }, [ready, name, mate, threadKey, readPending, children, refusal, setStage]);
  // Words that were waited for keep the wait until they stand placed, never an empty pane between.
  const [waiting, setWaiting] = useState(() =>
    waitGoesOn(opening?.waits.current ?? null, mate?.projectId, performance.now()),
  );
  const waits =
    children === undefined &&
    !ready &&
    (waiting || readPending !== false) &&
    (opening?.stage ?? null) === null;
  if (waits !== waiting) setWaiting(waits);
  const content = (
    <>
      {waits ? (
        <OpeningWaitStage
          name={name}
          nothingAsked={nothingAsked}
          projectId={mate?.projectId}
          refusal={refusal}
        />
      ) : null}
      {opening !== null ? (
        <div className="pointer-events-none absolute inset-0 z-10" ref={ref} />
      ) : children === undefined ? null : (
        <OpeningSequence
          ready={ready}
          name={name}
          mate={mate}
          readPending={readPending}
          refusal={refusal}
          avatar={null}
        >
          {children}
        </OpeningSequence>
      )}
    </>
  );
  return layer === null ? content : createPortal(content, layer);
}

function OpeningWaitStage({
  name,
  nothingAsked,
  projectId,
  refusal,
}: {
  readonly name: string | undefined;
  readonly nothingAsked: boolean | undefined;
  readonly projectId: string | undefined;
  readonly refusal: string | undefined;
}) {
  const waits = use(Opening)?.waits;
  const [waited] = useState(() => (waits === undefined ? 0 : waitedFor(waits, projectId)));
  useEffect(
    () => () => {
      if (waits?.current) waits.current.leftAt = performance.now();
    },
    [waits],
  );
  return (
    <ConversationWait name={name} nothingAsked={nothingAsked} refusal={refusal} waited={waited} />
  );
}

function OpeningSequence({
  ready,
  name,
  mate,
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
    refusal,
  });
  if (phase === "complete" && scene.content !== undefined) {
    setScene({
      node,
      content: undefined,
      name,
      mate,
      refusal,
    });
  } else if (phase === "skipped" && !ready && children !== undefined) {
    setScene({
      node,
      content: children,
      name,
      mate,
      refusal,
    });
    setPhase("waiting");
  } else if (
    phase === "waiting" &&
    !ready &&
    (scene.node === node || children !== undefined) &&
    (scene.content !== children ||
      scene.name !== name ||
      scene.mate !== mate ||
      scene.refusal !== refusal)
  ) {
    setScene({
      node,
      content: children,
      name,
      mate,
      refusal,
    });
  } else if (phase === "waiting" && scene.refusal !== refusal) {
    // HQ's words on a refused attempt to enter the Mate follow the link as they come and go,
    // whichever stage read them.
    setScene({ ...scene, refusal });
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
        // Its own opening words are a wait, busy until the conversation is placed; a source's
        // composition (a stopped or refusing Mate) says a state and is not.
        aria-busy={phase === "waiting" && scene.content === undefined ? true : undefined}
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
            secondary={scene.refusal ?? "Picking up where it left off."}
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

/** One face drawn the same: the same component, key and props, each prop the same value. */
function sameFace(a: ReactElement<MateFaceProps>, b: ReactElement<MateFaceProps>): boolean {
  if (a === b) return true;
  if (a.type !== b.type || a.key !== b.key) return false;
  const left = a.props as Readonly<Record<string, unknown>>;
  const right = b.props as Readonly<Record<string, unknown>>;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.is(left[key], right[key]))
  );
}
