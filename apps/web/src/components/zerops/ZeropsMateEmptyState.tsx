/**
 * An empty conversation with a Mate, and the Mate's own view before the conversation exists
 * (`ZeropsMateComingPage`): the approved "Arrival" board's stage (`mateArrival.ts`). The Mate's
 * complete composition centres in the visible conversation area: its face, one headline, one
 * sentence under that, and one slot under the sentence. Every state from the press to the first
 * answer shares that column and rhythm.
 *
 * - Coming up, the Mate's own steps in the slot, with their times.
 * - No agent signed in yet — the person who added it, a colleague, anyone — "Sign Fen in to
 *   start." over the sign-in itself (`ZeropsAgentSignIn`); only the sentence differs. Once its
 *   person signs in, the Mate's server stands development up itself (`mateStandUp.ts`); until
 *   the ask shows in the conversation the face works.
 *   A person HQ lets only watch is offered no sign-in: the stage says who can sign it in.
 * - Ready: the question the composer answers.
 *
 * A new state's words arrive where the last ones began and the slot hands over in place
 * (`ArrivalSwap`); the conversation the Mate's own view hands over to paints that same frame at
 * once. Who the Mate is comes from `useZeropsMate` (the caller resolves it, so a conversation
 * nobody lives in keeps upstream's empty line); whether a sign-in is required is
 * the same standing read by the menu and composer.
 */
import { signInReadSettled } from "@t3tools/client-runtime/zerops/conversationWriter";
import { useMateStandUp } from "../../zerops/useMateStandUp";
import { Button } from "../ui/button";
import { mateArriving } from "@t3tools/client-runtime/zerops";
import { birthRuntimes, type BirthRuntimeFact } from "@t3tools/client-runtime/zerops/birthProgress";
import { zeropsAgentAuthView } from "@t3tools/client-runtime/zerops/agentLogin";
import {
  mateSignInNeeded,
  type MateSignInStanding,
} from "@t3tools/client-runtime/zerops/mateSignIn";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import type { KnownMessage } from "@t3tools/client-runtime/zerops/knowledge";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import {
  Suspense,
  Fragment,
  useEffect,
  useCallback,
  useLayoutEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type ReactElement,
  type RefObject,
} from "react";

import { MATE_SHAPE_OF_TINT, MATE_TINT_IDS, type MateMarkState } from "@t3tools/shared/brand";
import { cn } from "~/lib/utils";

import {
  arrivalFace,
  arrivalHeadlineClauses,
  arrivalSentence,
  mateArrivalKind,
  type ArrivalKind,
  type ArrivalOffer,
} from "../../zerops/mateArrival";
import type { MateViewKind } from "../../zerops/mateComing";
import type { ZeropsMateIdentity } from "../../zerops/mateIdentities";
import {
  MATE_STAND_UP_RETRY_LABEL,
  mateSetupRetryState,
  mateStandUpPhase,
  type MateSetupPress,
  type MateSetupRetryState,
  type MateStandUpPhase,
  type MateStandUpStopped,
} from "../../zerops/mateStandUp";
import { useZeropsEnvironmentProject } from "../../zerops/useZeropsEnvironmentProject";
import { useProjectServices } from "../../zerops/ZeropsAccountData";
import { useZeropsAgentAuth } from "../../zerops/useZeropsFeeds";
import { useNowMs, useSecondsNowMs } from "../../zerops/useNowMs";
import { useChangeCue } from "../../zerops/useMateMoments";
import { standUpDoneCue } from "../../zerops/mateMoments.logic";
import { useHqPersonNames } from "../../zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "../../zerops/ZeropsSessionProvider";
import { restartLine } from "~/zerops/restartLine";

import { Progress } from "../ui/progress";
import { ArrivalSwap } from "./ArrivalSwap";
import { ArrivalRuntimesLine } from "./ZeropsArrivalSteps";
import { MateFace, type MateFaceProps } from "./primitives";
import { appLazy } from "~/lib/appChunks";
import { Loading } from "~/components/ui/loading";

/** The agents' sign-in (`ZeropsAgentSignIn.tsx`) loads where a Mate offers it. */
const ZeropsAgentSignIn = appLazy(() =>
  import("./ZeropsAgentSignIn").then((module) => ({ default: module.ZeropsAgentSignIn })),
);

export function ZeropsMateEmptyState({
  environmentId,
  mate,
  threadRef,
  standUpStopped = null,
  offer,
  bottomInset = 0,
}: {
  readonly environmentId: EnvironmentId;
  readonly mate: ZeropsMateIdentity;
  readonly threadRef: ScopedThreadRef | null;
  /** The conversation holds only its setup that never started (`mateStandUpStopped`). */
  readonly standUpStopped?: MateStandUpStopped | null;
  /** What HQ's entry offers the viewer here, as their conversation reads it. */
  readonly offer: ArrivalOffer;
  readonly bottomInset?: number;
}) {
  const state = useMateEmptyState({ environmentId, mate, threadRef, standUpStopped });
  return (
    <MateEmptyStateView
      // An empty conversation has already handed its Mate face to the header; only its sign-in
      // draws one of its own (`MateEmptyStateView`).
      faceSlot={null}
      bottomInset={bottomInset}
      addedBy={state.addedBy}
      agentReady={state.agentReady}
      mate={mate}
      offer={offer}
      phase={state.phase}
      standUpSince={state.standUpSince}
      standUpFailure={state.standUpFailure}
      runtimes={state.runtimes}
      signIn={state.signIn}
      signInStanding={state.signInStanding}
      unknown={state.unknown}
    />
  );
}

/**
 * A setup that never started, as its arrival draws it: its person's Try again and where it
 * stands, or — for anybody else — who added the Mate, by name where it is known (null where not).
 */
export interface MateStandUpFailure {
  readonly state: MateSetupRetryState;
  /** Its person's press; absent for anybody else. */
  readonly retry?: (() => void) | undefined;
  readonly addedBy?: string | null | undefined;
}

/** What an empty conversation with a Mate says. */
export interface MateEmptyState {
  /** The stand-up's phase for this viewer, or `null` where it is not theirs. */
  readonly phase: MateStandUpPhase | null;
  readonly standUpFailure?: MateStandUpFailure | undefined;
  /** Since when it stands up, wall ms, as its Mate says; undefined where it does not. */
  readonly standUpSince?: number | undefined;
  /** The sign-in, once the agents' sign-in is known; null before. */
  readonly signIn: ReactNode | null;
  /** The one sign-in verdict the menu, page, composer and Crew render. */
  readonly signInStanding: MateSignInStanding;
  /**
   * An agent Mate signs nobody in to (Cursor, OpenCode…) is ready, and no sign-in of the viewer's
   * is: what the stand-up waits on is not a sign-in.
   */
  readonly agentReady: boolean;
  readonly unknown: KnownMessage | null;
  /**
   * Whether the agents' sign-in read has ended — read, or failed (`signInReadSettled`): the
   * conversation's first paint says it whole.
   */
  readonly signInKnown: boolean;
  /**
   * A colleague's view of a Mate nobody has signed in: who added it, by name where it is known
   * (null where not); undefined for anybody else.
   */
  readonly addedBy: string | null | undefined;
  /** Its project's runtimes, as its project's read lists them; undefined while it is unread. */
  readonly runtimes: ReadonlyArray<BirthRuntimeFact> | undefined;
}

/** An empty conversation holds no run that began. */
const NO_RUNS: ReadonlyArray<never> = [];

/** A sign-in not yet judged, HQ's entry not here: its region says what it says while it is read. */
const ENTRY_READING = { state: "reading", sinceMs: 0, attempt: 0 } as const;

/**
 * The empty conversation's reading of its Mate: whose stand-up it is and where it stands, and the
 * agents' sign-in — for the conversation, and for the Mate's own view that hands over to it
 * (`ZeropsMateComingPage`), so the two say one thing. With no environment yet, nothing is read.
 */
export function useMateEmptyState({
  environmentId,
  mate,
  threadRef,
  projectId,
  standUpStopped = null,
}: {
  readonly environmentId: EnvironmentId | null;
  readonly mate: ZeropsMateIdentity;
  readonly threadRef: ScopedThreadRef | null;
  /** Its project, where the caller knows it before its environment's record says it. */
  readonly projectId?: string | undefined;
  /** The conversation holds only its setup that never started (`mateStandUpStopped`). */
  readonly standUpStopped?: MateStandUpStopped | null;
}): MateEmptyState {
  const agentAuthRead = useZeropsAgentAuth(environmentId);
  const { snapshot: agentAuth, unknown: agentAuthUnknown } = zeropsAgentAuthView(agentAuthRead);
  const project = useZeropsEnvironmentProject(environmentId);
  const standing = useMateSignIn(projectId ?? mate.projectId ?? project?.projectId);
  const signInRequired = mateSignInNeeded(standing);
  const offersSignIn = signInRequired && standing.canSignIn;
  const agentReady = standing.kind === "without-sign-in" && standing.agentReady;
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
  const signedIn = agentReady || (standing.kind === "signed-in" && standing.viewerCanRun);
  const standUp = useMateStandUp({
    environmentId,
    threadRef,
    messageCount: 0,
    runs: NO_RUNS,
    live: true,
  });
  const phase = mateStandUpPhase({
    marker: mate.standUp,
    viewer: viewerSubject,
    awaited: standUp.awaited,
    signIn: signedIn ? "signed-in" : standing.kind === "unknown" ? "unknown" : "required",
  });
  const adder = mate.madeBy ?? mate.standUp?.by;
  const colleague =
    phase === null && signInRequired && adder !== undefined && adder !== viewerSubject;
  // Its runtimes as its project's read lists them: the sign-in names the ones still coming up.
  const listed = useProjectServices(projectId ?? project?.projectId).services;
  const runtimes = useMemo(
    () => (listed === undefined ? undefined : birthRuntimes(listed)),
    [listed],
  );
  const nameOf = useHqPersonNames(project?.orgId);
  // A setup that never started: the conversation's runs name whose it is; an empty conversation's
  // failed send is its asker's (`useMateStandUp`).
  const stoppedBy = standUpStopped?.by ?? (standUp.sendFailed ? viewerSubject : undefined);
  const ownStop = stoppedBy !== undefined && stoppedBy === viewerSubject;
  const failures = standUpStopped?.failures ?? 0;
  const waiting = standUpStopped?.waiting ?? false;
  const [press, setPress] = useState<MateSetupPress | null>(null);
  const sendRetry = standUp.retry;
  const retry = useCallback(() => {
    setPress({ answer: "sending", failures });
    void sendRetry().then((answer) => {
      if (answer !== null) setPress({ answer, failures });
    });
  }, [failures, sendRetry]);
  const retryState = mateSetupRetryState({
    press,
    failures,
    waiting,
    settling: standUp.retrying,
  });

  return {
    phase: phase === "sign-in" && !offersSignIn ? null : phase,
    standUpSince: standUp.since,
    standUpFailure:
      stoppedBy === undefined
        ? undefined
        : ownStop
          ? { state: retryState, retry }
          : { state: waiting ? "starting" : "ready", addedBy: nameOf(stoppedBy) ?? null },
    signIn:
      agentAuth === null || !offersSignIn ? null : (
        <Suspense fallback={<Loading label="The sign-in" />}>
          <ZeropsAgentSignIn environmentId={environmentId} mateName={mate.name} />
        </Suspense>
      ),
    signInStanding: standing,
    agentReady,
    unknown:
      standing.kind === "unknown"
        ? (agentAuthUnknown ?? zeropsAgentAuthView(ENTRY_READING).unknown)
        : agentAuthUnknown,
    signInKnown: signInReadSettled(agentAuthRead),
    addedBy: colleague && adder !== undefined ? (nameOf(adder) ?? null) : undefined,
    runtimes,
  };
}

/**
 * Who the view is of: a Mate's identity, its project on Zerops or not — a New project's first
 * Mate is drawn before the platform has made it (`ZeropsNewProjectComingPage`).
 */
type DrawnMate = Omit<ZeropsMateIdentity, "projectUrl">;

/**
 * The places a Mate not yet named holds: a face's room, drawn unseen, and a
 * headline's line with no words — the named view's footprint, so nothing moves when it arrives.
 */
const UNNAMED: DrawnMate = {
  name: "\u00a0",
  tint: MATE_TINT_IDS[0],
  shape: MATE_SHAPE_OF_TINT[MATE_TINT_IDS[0]],
  project: undefined,
  connected: false,
};

/** Every step of a Mate coming up, in the order it takes them, and its words over the bar. */
const COMING_STEPS = [
  ["creating", (name: string) => `Creating ${name}'s project…`],
  ["setting-up", (name: string) => `Setting up ${name}'s project…`],
  ["preparing", (name: string) => `Preparing ${name}'s tools & services…`],
  ["late", (name: string) => `Still preparing ${name}'s tools & services…`],
  ["starting", (name: string) => `Starting ${name}'s computer…`],
  ["opening", () => "Almost there…"],
] as const;
type ComingStep = (typeof COMING_STEPS)[number][0];

/**
 * A Mate still coming up, one that never came, or one on its way to its conversation, as its own
 * view draws it (`ZeropsMateComingPage`): the kind of headline, the sentence under it where the
 * view has its own, and what stands in the slot — how far it has got, what it waits for, or what
 * can be done about it.
 */
export interface MateEmptyComing {
  readonly face?: MateMarkState | undefined;
  readonly severity?: "info" | "attention" | "danger" | undefined;
  /** A source-backed link state speaks as the Mate in the headline. */
  readonly headline?: string | undefined;
  /** Its container is restarting: its face plays the restart while it lasts. */
  readonly restarting?: boolean | undefined;
  readonly restartLines?: ReadonlyArray<string> | undefined;
  readonly kind: MateViewKind;
  /** When it began, wall ms, where it is known: its clock. */
  readonly since?: number | undefined;
  /** Coming up: the step it is on, named over its bar. */
  readonly step?: ComingStep | undefined;
  readonly below: ReactNode;
  /** The sentence under the headline: how long is left, or why it stopped. */
  readonly sentence?: string | undefined;
  /** It is up: the state it moves into is read, and its words hand over to it. */
  readonly over?: boolean;
  /**
   * Made by a press this tab ran: its sentence turns from keeping the tab open to a stop, and back
   * on *Try again*. On a narrow screen one wraps and the other does not, so the sentence holds two
   * lines' room from the press, and none of it moves the rows under it.
   */
  readonly pressed?: boolean;
}

/**
 * The opening's headline and its face's size, which a crewmate's empty
 * conversation shares (`CrewmateEmptyState`), so a switch between the two
 * keeps the face where it stood.
 */
export const MATE_EMPTY_HEADLINE_CLASS =
  "text-center text-title font-normal tracking-tight text-foreground sm:text-display";
export const MATE_EMPTY_FACE_CLASS = "size-16 sm:size-18";

/** The kinds whose slot holds the sign-in: a watcher's holds none. */
const SIGN_IN_KINDS: ReadonlySet<ArrivalKind> = new Set([
  "sign-in",
  "sign-in-plain",
  "sign-in-colleague",
]);

/**
 * The stage as it is drawn, from what it says: its Mate, the stand-up's phase (null where it is
 * not this viewer's), the sign-in once the agents' sign-in is known and whether one is required,
 * and — while it is not known — what the slot says instead. Before the conversation exists, the
 * same stage is the Mate's own view while it comes up (`coming`), its steps in the slot.
 */
export function MateEmptyStateView({
  mate: named,
  phase,
  standUpSince,
  standUpFailure,
  signIn,
  signInStanding,
  unknown,
  coming: comingInput = null,
  addedBy,
  offer,
  agentReady = false,
  runtimes,
  focusOnArrival = false,
  bottomInset = 0,
  faceSlot,
  notice,
}: {
  readonly faceSlot?: MateFaceSlot;
  /** Null while the directory has not named the Mate: its places held, empty. */
  readonly mate: DrawnMate | null;
  readonly phase: MateStandUpPhase | null;
  /** Since when it stands up (`MateEmptyState.standUpSince`): the bar's clock. */
  readonly standUpSince?: number | undefined;
  /** Its setup never started: that is what the stage says, whatever else is on its way. */
  readonly standUpFailure?: MateStandUpFailure | undefined;
  /** The sign-in, once the agents' sign-in is known; null before. */
  readonly signIn: ReactNode | null;
  /** The sign-in verdict; null on generic opening stages that do not read sign-in. */
  readonly signInStanding: MateSignInStanding | null;
  readonly unknown: KnownMessage | null;
  /** Still coming up (or never came, or on its way to its conversation). */
  readonly coming?: MateEmptyComing | null;
  /** A colleague's view of a Mate nobody has signed in (`MateEmptyState.addedBy`). */
  readonly addedBy?: string | null | undefined;
  /** The owner name HQ's entry lets a watcher read; sign-in rights are in `signInStanding`. */
  readonly offer?: ArrivalOffer | undefined;
  /** Its agent needs no sign-in, and none of the viewer's made it ready (`MateEmptyState`). */
  readonly agentReady?: boolean | undefined;
  /** Its project's runtimes: under the sign-in, the ones still coming up; undefined while unread. */
  readonly runtimes?: ReadonlyArray<BirthRuntimeFact> | undefined;
  /**
   * Landed on from a press, the dialog gone: the headline takes the focus where nothing else holds
   * it, and reads with the sentence under it.
   */
  readonly focusOnArrival?: boolean;
  /** The conversation's measured footer; the stage occupies the room above it. */
  readonly bottomInset?: number;
  readonly notice?: ReactNode;
}) {
  const mate = named ?? UNNAMED;
  const coming = standUpFailure === undefined ? comingInput : null;
  const headline = useRef<HTMLHeadingElement>(null);
  const arrived = useRef(false);
  useEffect(() => {
    if (!focusOnArrival || arrived.current) return;
    arrived.current = true;
    const holder = document.activeElement;
    if (holder !== null && holder !== document.body) return;
    headline.current?.focus({ preventScroll: true });
  }, [focusOnArrival]);
  const kind = mateArrivalKind({
    coming,
    phase,
    signIn: signInStanding,
    addedBy,
    stopped: standUpFailure,
  });
  // The minute clock its pose reads: it wakes only while it arrives (`mateArriving`).
  const nowMs = useNowMs();
  // On its way to its conversation, a Mate whose link has no words of its own says it opens it.
  const opening =
    coming !== null &&
    coming.over !== true &&
    (coming.kind === "reaching" || coming.kind === "unreachable");
  // Its headline and the line under it are one state's words: a view's own headline brings its own
  // sentence or none, never the opening's or the arrival's line under another state's headline.
  const { clauses, sentence } =
    coming?.headline !== undefined
      ? {
          clauses: [coming.headline],
          sentence: coming.over === true ? "" : (coming.sentence ?? ""),
        }
      : opening
        ? {
            clauses: [`${named?.name || "The Mate"} is opening the conversation.`],
            sentence: coming.sentence ?? "Picking up where it left off.",
          }
        : {
            clauses: arrivalHeadlineClauses(mate, kind),
            sentence:
              coming !== null && coming.over !== true && coming.sentence !== undefined
                ? coming.sentence
                : arrivalSentence(mate, kind, {
                    addedBy:
                      (standUpFailure === undefined ? addedBy : standUpFailure.addedBy) ??
                      undefined,
                    ownerName: offer?.ownerName,
                    agentReady,
                    retry: standUpFailure?.state,
                  }),
          };
  const slot =
    kind === "setup-stopped" && standUpFailure?.retry !== undefined
      ? setupRetrySlot(standUpFailure.state, standUpFailure.retry)
      : arrivalSlot({ kind, coming, signIn, unknown, runtimes });

  // A press's words change while its steps run, stop and go again: on a narrow screen each holds
  // two lines' room, so none of it moves the rows under them.
  const pressed = coming?.pressed === true && coming.over !== true ? "" : undefined;
  return (
    <ArrivalComposition
      // The sign-in is how the Mate meets the person: its face stands over it, even where the
      // conversation's header holds one (the owner, 2026-11-20: "why is this without oona avatar?").
      faceSlot={faceSlot === null && slot.id === "sign-in" ? undefined : faceSlot}
      notice={notice}
      bottomInset={bottomInset}
      clauses={clauses}
      headline={headline}
      kind={kind}
      progress={
        // A view with a headline of its own (the Chief's) keeps its own words and slot.
        kind === "coming" && coming !== null && coming.headline === undefined ? (
          <ComingProgress
            name={mate.name}
            since={coming.since}
            slot={coming.below}
            step={coming.step ?? "preparing"}
          />
        ) : kind === "standing-up" ? (
          // Signed in, it stands its development up: the same bar as its coming up.
          <SetupProgress
            at={0}
            caption={sentence}
            label={`${mate.name} standing up`}
            paceMs={STAND_UP_PACE_MS}
            since={standUpSince}
            steps={[`${clauses.join(" ").replace(/\.$/, "")}…`]}
          />
        ) : undefined
      }
      mate={named}
      pressed={pressed}
      restarting={coming?.restarting === true}
      restartLines={coming?.restartLines}
      sentence={sentence}
      severity={coming?.severity}
      slot={slot}
      state={
        coming?.face ?? arrivalFace(kind, mate.connected, mateArriving(mate.arrivingUntil, nowMs))
      }
      status={opening || standUpFailure !== undefined}
    />
  );
}

/** How long a Mate usually takes to come up: its bar's pace. */
const COMING_PACE_MS = 20_000;

/** How long a signed-in Mate usually takes to stand its development up: its bar's pace. */
const STAND_UP_PACE_MS = 30_000;

/** A Mate coming up: what is done now, for how long, and that nobody has to wait here for it. */
function ComingProgress({
  name,
  since,
  step,
  slot,
}: {
  readonly name: string;
  readonly since: number | undefined;
  readonly step: ComingStep;
  readonly slot: ReactNode;
}) {
  return (
    <SetupProgress
      at={COMING_STEPS.findIndex(([id]) => id === step)}
      caption="You can leave this page. The setup will continue in the background."
      label={`Preparing ${name}`}
      paceMs={COMING_PACE_MS}
      since={since}
      slot={slot}
      steps={COMING_STEPS.map(([, words]) => words(name))}
    />
  );
}

/**
 * The one setup look, as New project and the first run draw theirs (the owner, 2026-12-18 #1015):
 * the step over a bar that only moves forward, its clock where its start is known. A start this
 * page does not know paces the bar from when the page opened, and shows no clock.
 */
function SetupProgress({
  at,
  caption,
  label,
  paceMs,
  since,
  slot,
  steps,
}: {
  readonly at: number;
  readonly caption: string;
  readonly label: string;
  readonly paceMs: number;
  readonly since: number | undefined;
  readonly slot?: ReactNode;
  readonly steps: readonly string[];
}) {
  // Where the page opened, once: a paced bar's origin when its start is unknown.
  const firstSecond = useSecondsNowMs(false);
  const [openedAt] = useState(firstSecond);
  return (
    <div className="mt-11 flex w-full max-w-110 flex-col gap-4" data-mate-coming-progress="">
      <Progress
        at={at}
        label={label}
        look="page"
        paceMs={paceMs}
        pacedFromMs={since === undefined ? openedAt : null}
        startedAtMs={since ?? null}
        steps={steps}
      />
      <p className="m-0 text-center text-caption leading-4.25 text-muted-foreground">{caption}</p>
      {slot === undefined ? null : <div className="text-center empty:hidden">{slot}</div>}
    </div>
  );
}

/**
 * Its person's Try again under a setup that never started: one press, held while it is sent; gone
 * once the Mate says there is nothing of theirs to start, where the sentence says what to do.
 */
function setupRetrySlot(
  state: MateSetupRetryState,
  retry: () => void,
): { readonly id: string; readonly node: ReactNode } {
  if (state === "refused") return { id: "none", node: null };
  const sending = state === "sending";
  return {
    id: "stand-up-failed",
    node: (
      <Button variant="primary" size="md" disabled={sending} onClick={retry}>
        {sending ? "Trying again…" : MATE_STAND_UP_RETRY_LABEL}
      </Button>
    ),
  };
}

export type MateFaceSlot = ReactNode | ((face: ReactElement<MateFaceProps>) => ReactNode);

/**
 * Every opening state's one composition: the face centred on top, the headline, the line under it
 * and the slot under that. The block hangs from a fixed height in the room above the measured
 * footer, so it only grows downward. The sign-in and the new project's film centre on their
 * own height. Each place hands over in place (`ArrivalSwap`).
 */
/** The kinds drawn as the setup page, beside the sign-in and a progress. */
const SETUP_PAGE_KINDS: ReadonlySet<ArrivalKind> = new Set([
  "coming",
  "coming-failed",
  "standing-up",
  "setup-stopped",
  "setup-stopped-plain",
  "sign-in-watching",
]);

function ArrivalComposition({
  kind,
  mate,
  state,
  restarting,
  restartLines,
  clauses,
  sentence,
  slot,
  pressed,
  status,
  headline,
  tracks = true,
  bottomInset = 0,
  notice,
  faceSlot,
  progress,
}: {
  /** Coming up: its progress, in the place of the headline, the sentence and the slot. */
  readonly progress?: ReactNode;
  readonly faceSlot?: MateFaceSlot;
  readonly kind: ArrivalKind;
  /** Null while the directory has not named the Mate: its face's place held, empty. */
  readonly mate: DrawnMate | null;
  readonly state: MateMarkState;
  readonly restarting: boolean;
  readonly restartLines?: ReadonlyArray<string> | undefined;
  readonly severity: MateEmptyComing["severity"];
  readonly clauses: ReadonlyArray<string>;
  readonly sentence: string;
  readonly slot: { readonly id: string; readonly node: ReactNode };
  readonly pressed: "" | undefined;
  /** It speaks a wait or a refusal: the composition is the page's status. */
  readonly status: boolean;
  readonly headline?: RefObject<HTMLHeadingElement | null>;
  readonly tracks?: boolean;
  readonly bottomInset?: number;
  readonly notice?: ReactNode;
}) {
  const sentenceId = useId();
  // Standing up, it paces the headline's width; done, it gives a satisfied little dance.
  const pacing = kind === "standing-up" && slot.id !== "stand-up-failed" && progress === undefined;
  const signingIn = SIGN_IN_KINDS.has(kind);
  // A new Mate's own steps, from coming up through a stop to its sign-in: one setup page, its face
  // large and the block centred (the owner, 2026-12-18 #1015). Reaching a Mate that is up, or its
  // question, keeps the small face over the conversation's place.
  const large = signingIn || progress !== undefined || SETUP_PAGE_KINDS.has(kind);
  const [headlineWords, setHeadlineWords] = useState<HTMLSpanElement | null>(null);
  const [faceElement, setFaceElement] = useState<HTMLDivElement | null>(null);
  const pace = useHeadlineReach(headlineWords, faceElement, pacing);
  const [restart, setRestart] = useState({ active: restarting, cycle: 0 });
  if (restart.active !== restarting) setRestart({ active: restarting, cycle: 0 });
  const spokenSentence = restarting
    ? (restartLines?.[restart.cycle % restartLines.length] ??
      restartLine(mate?.name ?? "The Mate", restart.cycle))
    : sentence;
  const stoodUp = useChangeCue<string>(
    slot.id === "stand-up-failed" ? slot.id : kind,
    () => undefined,
    standUpDoneCue,
  );
  const onRestartCycle = useCallback(
    () => setRestart((current) => ({ ...current, cycle: current.cycle + 1 })),
    [],
  );
  const face = useMemo(
    () =>
      mate === null ? null : (
        <MateFace
          className={MATE_EMPTY_FACE_CLASS}
          // Where a New project's Create carries its first Mate's face (`mate-birth`).
          data-mate-stage-face=""
          greets="detail"
          // Said here: the opening's stage draws this face from the shell, outside its page.
          mark={mate.chief === true ? true : undefined}
          onRestartCycle={onRestartCycle}
          cues={stoodUp === undefined ? undefined : [stoodUp]}
          paces={pacing && pace}
          restarting={restarting}
          shape={mate.shape}
          size={64}
          state={state}
          tint={mate.tint}
          tracks={tracks}
        />
      ),
    [mate, onRestartCycle, stoodUp, pacing, restarting, state, pace, tracks],
  );
  // One headline: the state's words, or, while its progress stands in its place, unseen.
  const heading = (
    <h1
      aria-describedby={spokenSentence.length === 0 ? undefined : sentenceId}
      aria-live="polite"
      className={cn(
        MATE_EMPTY_HEADLINE_CLASS,
        "text-balance outline-none",
        // A press's words on a narrow screen wrap to two lines where a stop's take one: the
        // headline holds two lines' room from the press, set on its last lines, next to its
        // sentence, so a stop and Try again move nothing.
        pressed === "" && "max-sm:flex max-sm:min-h-16 max-sm:flex-col max-sm:justify-end",
      )}
      ref={headline}
      tabIndex={-1}
    >
      {/* One run of words, set on the room's last lines where it holds more than it says. */}
      <span ref={setHeadlineWords}>
        {clauses.map((clause, at) => (
          <Fragment key={clause}>
            {at === 0 ? null : " "}
            <span className="inline-block max-w-full">{clause}</span>
          </Fragment>
        ))}
      </span>
    </h1>
  );
  return (
    <div
      // A scrollbar coming as the options unfold takes no width from the stage: nothing moves.
      className="group/stage scrollbar-gutter-both flex h-full min-h-0 w-full min-w-0 flex-col items-center overflow-y-auto px-5 py-6 sm:px-6 has-[[data-arrival-film]]:px-0 has-[[data-arrival-film]]:[scrollbar-gutter:auto]"
      data-zerops-surface="mate-empty-state"
      style={bottomInset === 0 ? undefined : { height: `calc(100% - ${bottomInset}px)` }}
    >
      {/* Steps and Details grow down from a fixed height. The film and the sign-in centre as
          one block, and scroll from the top when taller than the room. */}
      {large ? null : (
        <div
          aria-hidden="true"
          className="h-[max(0px,calc(50%-12rem))] shrink-0 group-has-[[data-arrival-film]]/stage:hidden"
        />
      )}
      <div
        className={cn(
          "flex w-full max-w-2xl shrink-0 flex-col items-center group-has-[[data-arrival-film]]/stage:my-auto group-has-[[data-arrival-film]]/stage:max-w-[55rem]",
          large && "my-auto",
        )}
        data-mate-empty-lead
        role={status ? "status" : undefined}
      >
        {/* Until the directory names the Mate, its face's place is held, empty: no guessed face. */}
        {mate === null ? (
          faceSlot !== undefined && typeof faceSlot !== "function" ? (
            faceSlot
          ) : (
            <div aria-hidden="true" className={MATE_EMPTY_FACE_CLASS} data-mate-face-reserved="" />
          )
        ) : (
          // From coming up to its sign-in, the face stands at 173 px (the owner's design, 2026-12-16).
          <div
            className={
              large
                ? "*:size-43.25! *:transition-[width,height] *:duration-260 *:ease-out-strong motion-reduce:*:transition-none"
                : "*:transition-[width,height] *:duration-260 *:ease-out-strong motion-reduce:*:transition-none"
            }
            data-arrival-face=""
            ref={setFaceElement}
          >
            {typeof faceSlot === "function"
              ? face === null
                ? null
                : faceSlot(face)
              : faceSlot === undefined
                ? face
                : faceSlot}
          </div>
        )}
        {progress !== undefined ? (
          <>
            {/* Its progress stands in the headline's place; the headline stays, unseen, the page's
                heading and where focus lands on arrival. */}
            <div className="sr-only">{heading}</div>
            {notice}
            {progress}
          </>
        ) : (
          <>
            <ArrivalSwap
              // Asking for a sign-in, the headline stands 20 px under the face; the Chief's face is
              // the product's mark, drawn edge to edge in its box, so it stands further off.
              className={
                signingIn
                  ? "mt-5 w-full max-w-2xl group-has-[[data-arrival-face]_[data-mate-mark]]/stage:mt-8"
                  : "mt-6 w-full max-w-2xl group-has-[[data-arrival-film]]/stage:px-5 max-sm:group-has-[[data-arrival-film]]/stage:mt-4 max-sm:group-has-[[data-arrival-film]]/stage:[&_h1]:min-h-0"
              }
              id={clauses.join(" ")}
              kind="words"
            >
              {heading}
            </ArrivalSwap>
            {spokenSentence.length === 0 ? null : (
              <ArrivalSwap
                className="mt-2 w-full max-w-2xl group-has-[[data-arrival-film]]/stage:px-5"
                domId={sentenceId}
                id={spokenSentence}
                kind="words"
                live="polite"
              >
                {/* The one sentence under the headline: 15 px, muted, one line where it fits. */}
                <p
                  className={cn(
                    "text-center text-emphasis leading-5.5 text-balance text-muted-foreground",
                    pressed === "" &&
                      "max-sm:min-h-11 max-sm:group-has-[[data-arrival-film]]/stage:min-h-0",
                  )}
                >
                  {spokenSentence}
                </p>
              </ArrivalSwap>
            )}
            {notice}
            <ArrivalSwap
              className={cn(
                // Signing in, the slot holds two of the sign-in's cards to a line.
                "w-full text-center group-has-[[data-arrival-film]]/stage:mt-2 group-has-[[data-arrival-film]]/stage:max-w-full",
                signingIn
                  ? ["max-w-178", slot.id === "ready" ? "mt-7" : "mt-9"]
                  : ["max-w-126", slot.node !== null && "mt-7"],
              )}
              id={slot.id}
              kind="slot"
            >
              {slot.node}
            </ArrivalSwap>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * How far either way of centre the face may pace under a headline: half its words' width, less
 * half the face. Measured when the headline's layout changes, never per frame.
 */
function useHeadlineReach(
  words: HTMLElement | null,
  face: HTMLElement | null,
  measuring: boolean,
): number {
  const [reach, setReach] = useState(0);
  useLayoutEffect(() => {
    if (!measuring || words === null || face === null) return;
    const measure = () =>
      setReach(
        Math.max(0, (words.getBoundingClientRect().width - face.getBoundingClientRect().width) / 2),
      );
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(words.parentElement ?? words);
    observer.observe(face);
    return () => observer.disconnect();
  }, [words, face, measuring]);
  return reach;
}

/** What stands in the slot under the sentence, and the name its hand-overs go by. */
function arrivalSlot(input: {
  readonly kind: ArrivalKind;
  readonly coming: MateEmptyComing | null;
  readonly signIn: ReactNode | null;
  readonly unknown: KnownMessage | null;
  readonly runtimes: ReadonlyArray<BirthRuntimeFact> | undefined;
}): { readonly id: string; readonly node: ReactNode } {
  const { kind, coming, signIn, unknown } = input;
  switch (kind) {
    case "coming":
    case "coming-failed":
    case "reaching":
    case "unreachable":
      return { id: kind, node: coming?.below ?? null };
    case "standing-up":
      return { id: "none", node: null };
    default:
      if (SIGN_IN_KINDS.has(kind) && signIn !== null) {
        return {
          id: "sign-in",
          node: (
            <section
              aria-label="Sign in"
              className="mx-auto max-w-178"
              data-zerops-surface="mate-sign-in"
            >
              {signIn}
              {/* The runtimes still coming up: the stand-up's run card carries them from there. */}
              <ArrivalRuntimesLine runtimes={input.runtimes} />
            </section>
          ),
        };
      }
      if (signIn === null && unknown !== null) {
        return { id: "checking", node: <AgentAuthUnknown unknown={unknown} /> };
      }
      return { id: "none", node: null };
  }
}

function AgentAuthUnknown({ unknown }: { readonly unknown: KnownMessage }) {
  return (
    <p
      className={cn(
        "text-center text-body text-muted-foreground",
        // A placeholder waits a beat before it says anything, so a quick
        // answer never flickers "Checking…".
        unknown.afterMs > 0 && "animate-zerops-appear",
      )}
      data-zerops-surface="mate-agent-auth-unknown"
      style={unknown.afterMs > 0 ? { animationDelay: `${unknown.afterMs}ms` } : undefined}
    >
      {unknown.text}
    </p>
  );
}

/**
 * A source-backed wait or refusal over a conversation that cannot show yet: the same composition
 * as every opening state — the face centred on top, the headline, the line under it, its actions
 * — so a state changing in place keeps the face where it stands and only its words cross-fade.
 */
export function MateConnectionState({
  mate,
  face,
  headline,
  secondary,
  actions,
  notice,
  severity = "info",
  faceSlot,
}: {
  readonly faceSlot?: MateFaceSlot;
  readonly severity?: "info" | "attention" | "danger" | undefined;
  readonly mate: DrawnMate | null;
  readonly face: MateMarkState;
  readonly headline: string;
  readonly secondary: string;
  readonly actions: ReactNode;
  readonly notice?: ReactNode;
}) {
  return (
    <ArrivalComposition
      notice={notice}
      faceSlot={faceSlot}
      clauses={[headline]}
      kind="reaching"
      mate={mate}
      pressed={undefined}
      restarting={false}
      sentence={secondary}
      severity={severity}
      slot={{ id: "reaching", node: actions }}
      state={face}
      status
      tracks={false}
    />
  );
}
