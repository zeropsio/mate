/**
 * crewSeams — the two services that join the crew engine to the crew's
 * thread policy and tools.
 *
 * The engine (`CrewEngine`) owns the crew's state; the thread policy
 * (`CrewThreadPolicy`) answers the provider SPI for crew threads and runs the
 * crew tools a crewmate calls. Neither imports the other: the engine provides
 * both services below, the policy consumes them.
 *
 * - `CrewThreadDirectory` answers "who is this thread": the crewmate behind a
 *   crew-origin thread, with everything its session needs — the gate context,
 *   the prompt input and its Runs-on overrides. `none` for a person's thread;
 *   a crew thread whose stint is not live answers with `live: false`, and the
 *   policy gives it the deny-all profile (ARCHITECTURE §2 *Activation*).
 * - `CrewToolHost` is what a crew tool does once the policy has decoded its
 *   input: every call names the calling crewmate, and every answer is the text
 *   the model reads back.
 * - `CrewMateHost` is what the Mate's own verbs on its crew do, called from a
 *   person's thread: every call names that thread.
 *
 * @module crewSeams
 */
import type { CrewMemberKind, ThreadId } from "@t3tools/contracts";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import type * as Option from "effect/Option";

import type { ThreadSessionStart } from "../../spi/threadToolPolicy.ts";
import type { GateContext } from "./CrewPolicy.ts";
import type { CrewPromptInput } from "./crewPrompt.ts";

/** A crew tool's answer, as the SPI's `ThreadTool.run` returns it. */
export interface CrewToolText {
  readonly text: string;
  readonly isError: boolean;
}

export interface CrewThreadMember {
  readonly crew: string;
  readonly handle: string;
  readonly kind: CrewMemberKind;
  readonly stint: number;
  /** The thread is its crewmate's current stint and the crew is applied. */
  readonly live: boolean;
  readonly gate: GateContext;
  readonly prompt: CrewPromptInput;
  readonly contextWindow?: number;
  /** Runs on (PRD §2.3): a catalog slug and an effort value, absent for the login's default. */
  readonly model?: string;
  readonly effort?: string;
  /** A writer's: the Mate's tree, which its lane is a git repository below. */
  readonly projectRoot?: string;
}

export class CrewThreadDirectory extends Context.Service<
  CrewThreadDirectory,
  {
    readonly memberFor: (threadId: ThreadId) => Effect.Effect<Option.Option<CrewThreadMember>>;
    /**
     * The crew run a crewmate's conversation works in now: when it started and the conversation it
     * was started from; none for another conversation, or with no run under way.
     */
    readonly runOf: (conversationId: string) => Effect.Effect<CrewRunAsked | undefined>;
  }
>()("t3/zerops/crew/crewSeams/CrewThreadDirectory") {}

/** A crew run's start, as a crewmate's turn takes it for the person's ask (`CrewThreadDirectory.runOf`). */
export interface CrewRunAsked {
  readonly startedAt: number;
  /** The conversation its start was pressed or asked in. */
  readonly from?: string;
}

/** `crew_report` (CONCEPT §5): done, a question for the lead or the person, or progress. */
export interface CrewReportInput {
  readonly status: "done" | "blocked" | "progress";
  readonly summary: string;
  readonly question?: string;
  /** With a question: the answers it offers to pick from, 2 to 4; the person may still write one. */
  readonly choices?: ReadonlyArray<string>;
  /** With a question: `mate` when only the Mate can give it: what is closed to it, or its copy lacks. */
  readonly needs?: "person" | "mate";
  /** With progress: the lead hears it now, in a turn of its own, not once the piece is done. */
  readonly tellLead?: boolean;
  /** With progress: the pieces that must land before it can go on, by number. */
  readonly after?: ReadonlyArray<number>;
  /** Lessons for memory (phase C); ignored without memory. */
  readonly lessons?: ReadonlyArray<string>;
  /** Pictures whoever judges or answers it sees with the report, by their files (`crewPictures`). */
  readonly pictures?: ReadonlyArray<string>;
}

/** One piece the lead proposes for the crew's plan (`crew_propose`, PRD §5.4). */
export interface CrewProposedTask {
  readonly owner: string;
  readonly title: string;
  readonly brief: string;
  readonly doneWhen?: string;
  /** Titles of pieces in the same proposal, or pieces in the crew's plan by number (`pieceRef`). */
  readonly dependsOn?: ReadonlyArray<string>;
  /** A reader's piece: the writer's piece it reviews, by title or number (`pieceRef`). */
  readonly reviews?: string;
  /** Pictures its owner sees with the piece, by their files (`crewPictures`). */
  readonly pictures?: ReadonlyArray<string>;
}

/** `crew_edit`: a lead's piece that has not started, changed; what it leaves out stays. */
export interface CrewEditInput {
  readonly task: number;
  /** The crewmate who does it from now on, by handle. */
  readonly owner?: string;
  readonly title?: string;
  readonly brief?: string;
  readonly doneWhen?: string;
  /** The pieces it waits for, by number; it replaces the piece's list. */
  readonly dependsOn?: ReadonlyArray<number>;
}

/** `crew_message`: the lead's words to a crewmate about its open piece. */
export interface CrewMessageInput {
  readonly handle: string;
  readonly text: string;
  /** Pictures the crewmate sees with the words, by their files (`crewPictures`). */
  readonly pictures?: ReadonlyArray<string>;
}

export interface CrewReviewInput {
  readonly task: number;
  /** The version of the piece the verdict is on, as `crew_diff` or the card named it. */
  readonly version: number;
  readonly verdict: "accept" | "reject";
  readonly note: string;
  /** What is still off and can wait, one fault each: kept for the run's last piece (`leftoversOf`). */
  readonly later?: ReadonlyArray<string>;
}

/** `crew_memory` operations (phase C, CONCEPT §3A). */
export type CrewMemoryOp =
  | {
      readonly op: "add";
      readonly kind: "decision" | "lesson" | "fact" | "open" | "note" | "handoff";
      readonly topic: string;
      readonly text: string;
      readonly paths?: ReadonlyArray<string>;
    }
  | { readonly op: "update"; readonly id: string; readonly text: string }
  | { readonly op: "remove"; readonly id: string }
  | { readonly op: "list"; readonly topic?: string };

export class CrewToolHost extends Context.Service<
  CrewToolHost,
  {
    readonly report: (
      member: CrewThreadMember,
      input: CrewReportInput,
    ) => Effect.Effect<CrewToolText>;
    /** The roster and the crew's plan (PRD Δ7: the roster is read here, never from the prompt), or `piece` whole. */
    readonly plan: (
      member: CrewThreadMember,
      input: { readonly piece?: number },
    ) => Effect.Effect<CrewToolText>;
    /** A crewmate's changes against the integration HEAD; `handle` absent = the caller's own. */
    readonly diff: (
      member: CrewThreadMember,
      input: {
        readonly handle?: string;
        readonly path?: string;
        /** Only what changed since the version of its piece the caller last gave a verdict on. */
        readonly since_your_verdict?: boolean;
      },
    ) => Effect.Effect<CrewToolText>;
    /** A page of a writer's own app: a reader's, of the writer its task reviews; the lead's, any. */
    readonly openApp: (
      member: CrewThreadMember,
      input: { readonly handle: string; readonly path?: string },
    ) => Effect.Effect<CrewToolText>;
    readonly showOnDev: (
      member: CrewThreadMember,
      input: { readonly reason: string },
    ) => Effect.Effect<CrewToolText>;
    /** A writer only: the code landed meanwhile into its copy at its turn's end, with no check. */
    readonly takeLanded: (member: CrewThreadMember) => Effect.Effect<CrewToolText>;
    /** Phase C, the lead only. */
    readonly propose: (
      member: CrewThreadMember,
      tasks: ReadonlyArray<CrewProposedTask>,
    ) => Effect.Effect<CrewToolText>;
    /** The lead only: its pieces that have not landed, out of the crew's plan. */
    readonly withdraw: (
      member: CrewThreadMember,
      tasks: ReadonlyArray<number>,
    ) => Effect.Effect<CrewToolText>;
    /** The lead only: one of its pieces that has not started. */
    readonly edit: (member: CrewThreadMember, input: CrewEditInput) => Effect.Effect<CrewToolText>;
    /** The lead only: a piece of its run moved on, as the person's *Try again* or *Start afresh*. */
    readonly retry: (
      member: CrewThreadMember,
      input: { readonly task: number; readonly afresh: boolean },
    ) => Effect.Effect<CrewToolText>;
    /** The lead only: a crewmate's open piece. */
    readonly message: (
      member: CrewThreadMember,
      input: CrewMessageInput,
    ) => Effect.Effect<CrewToolText>;
    /** Phase C, the lead or a reader. */
    readonly review: (
      member: CrewThreadMember,
      input: CrewReviewInput,
    ) => Effect.Effect<CrewToolText>;
    /** Phase C, the lead only: every Done-when line is met. */
    readonly finish: (
      member: CrewThreadMember,
      input: { readonly summary: string },
    ) => Effect.Effect<CrewToolText>;
    /** Phase C. */
    readonly memory: (member: CrewThreadMember, op: CrewMemoryOp) => Effect.Effect<CrewToolText>;
    /**
     * What a crewmate's session is told: the state packet as it starts and once its talk was
     * summed up, the delta as it resumes. `undefined` adds nothing.
     */
    readonly sessionStart: (
      member: CrewThreadMember,
      source: ThreadSessionStart,
    ) => Effect.Effect<string | undefined>;
    /** A call the gate refused: the run's report and the Mate's read of the crew name it. */
    readonly refused: (
      member: CrewThreadMember,
      call: { readonly tool: string; readonly said: string },
    ) => Effect.Effect<void>;
  }
>()("t3/zerops/crew/crewSeams/CrewToolHost") {}

/**
 * A verb of the Mate's on its own crew (`crewMateTools`): the person's words for the lead or a fact
 * of the Mate's `own`, Stop or Finish, reading the crew's plan, a change of its crewmates, or its own answer to what a
 * crewmate asked of it.
 */
export type CrewMateVerb = (
  | {
      readonly verb: "tell";
      readonly words: string;
      readonly own?: true;
      /** The crewmates who read it too, by name: whom the lead asked it for. */
      readonly also?: ReadonlyArray<string>;
      /** Pictures the lead sees with the words, by their files (`crewPictures`). */
      readonly pictures?: ReadonlyArray<string>;
    }
  | {
      readonly verb: "answer";
      readonly piece: number;
      readonly words: string;
      readonly pictures?: ReadonlyArray<string>;
    }
  | { readonly verb: "stop" }
  | { readonly verb: "finish" }
  | {
      readonly verb: "returnCopy";
      readonly crew: string;
      readonly run: string;
      readonly handle: string;
      readonly ref: string;
    }
  | { readonly verb: "startAgain" }
  /** The crew taken off the Mate; its crewmates stay for the Mate's other crews. */
  | { readonly verb: "removeCrew" }
  | { readonly verb: "read" }
  | {
      readonly verb: "change";
      readonly crewmate: string;
      readonly check?: string;
      readonly job?: string;
      /** The crewmate a new one is set up as. */
      readonly like?: string;
      readonly remove?: true;
    }
) & {
  /** The crew it is for, by its name; absent, `crewOfVerb` says which is meant. */
  readonly crew?: string;
};

export class CrewMateHost extends Context.Service<
  CrewMateHost,
  {
    /** The verb, from the thread whose turn calls it: the answer is the text the model reads back. */
    readonly steer: (threadId: ThreadId, verb: CrewMateVerb) => Effect.Effect<CrewToolText>;
  }
>()("t3/zerops/crew/crewSeams/CrewMateHost") {}
