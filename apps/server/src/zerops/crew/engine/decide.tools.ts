/**
 * A crewmate's tool calls: a report, a builder's ask for the code landed meanwhile, the lead's plan
 * and its changes, the lead's message to a crewmate, a question for the lead, and the replies they
 * get.
 *
 * @module crew/engine/decide.tools
 */
import {
  CREW_FINISHED_TASK_STATES,
  type ChatAttachment,
  type CrewTaskState,
} from "@t3tools/contracts";
import { BUILT_STATES, initialTaskState } from "../crewMachines.ts";
import type {
  CrewEditInput,
  CrewMessageInput,
  CrewProposedTask,
  CrewReportInput,
  CrewReviewInput,
} from "../crewSeams.ts";
import { acceptedCard, messageCard } from "./cards.ts";
import type { CrewToolCall } from "./command.ts";
import {
  isStarting,
  accepted,
  appAddressOf,
  copyWriting,
  earlierRunsOpenPiece,
  leadHadItsSay,
  leadAnswers,
  leadReviews,
  judging,
  leftoversOf,
  membersInOrder,
  openTaskOf,
  personStopped,
  questionKey,
  earlyReviewKey,
  noVerdictKey,
  ofRunOn,
  reviewKey,
  runningRun,
  runOn,
  REFUSALS_KEPT,
  REVIEW_UNDER_WAY,
  reviewsOf,
  takingLanded,
  tasksInOrder,
  tasksOf,
  type CrewState,
  type MemberRecord,
  type TaskRecord,
  asksAbout,
  changedSince,
} from "./state.ts";
import {
  type Builder,
  busyWords,
  dispatchPrincipal,
  leadAsker,
  mixAsker,
  step,
  createTask,
  requireApplied,
} from "./decide.step.ts";
import { reviewTask } from "./decide.land.ts";
import { tasksOfRun } from "./runWork.ts";
import {
  FINISH_UNVERIFIABLE,
  askMate,
  finishRun,
  finishUnverifiable,
  leadAsksMate,
  mateAskable,
} from "./decide.run.ts";
import { requestClaim, releaseClaim } from "./decide.claims.ts";
import { discard, editTask, retryPiece, startAfresh } from "./decide.presses.ts";
import { continueTask, sendTurn } from "./decide.turns.ts";

/** A question asked of the Mate (`askMate`). */
const MATE_HAS_IT = "Your Mate has the question. Stop here; its answer arrives as a message.";

/** A lead's own question that says nobody: the person is not who it goes to by default. */
const SAY_WHO_FOR =
  'Nobody was asked. Say who it is for and report it again: needs "mate" for anything your Mate gives or confirms (a Draft, an address, a deploy, a service), needs "person" only for what they want that their goal leaves open. What you can decide yourself needs no question.';

const replyText = (b: Builder, text: string): void => {
  b.reply = { text, isError: false };
};

const replyError = (b: Builder, text: string): void => {
  b.reply = { text, isError: true };
};

export const tool = (b: Builder, handle: string, call: CrewToolCall): void => {
  requireApplied(b);
  const member = b.member(handle);
  switch (call.tool) {
    case "report":
      return report(b, member, call.input, call.shown ?? []);
    case "review": {
      const task = tasksInOrder(b.state).find((row) => row.number === call.input.task);
      if (task === undefined)
        return replyError(b, `There is no piece ${call.input.task} in the crew's plan.`);
      if (member.kind !== "lead") return readerVerdict(b, member, task, call.input);
      if (task.state !== "review") return notInReview(b, member, task);
      const changed = changedSince(task, call.input.version);
      if (changed !== undefined) return readAgain(b, task, changed);
      const unread = closesUnread(b.state, task);
      reviewTask(
        b,
        task,
        call.input.verdict,
        call.input.note,
        member.handle,
        leadAsker(b),
        call.input.later,
      );
      if (call.input.verdict === "reject") {
        return replyText(b, `Piece ${task.number} goes back to @${task.owner} with your note.`);
      }
      const closing = keptForLater(leftoversOf(b.state, b.task(task.id)).length) + unread;
      // Its builder is still at work: only the end of that turn lets the piece land.
      const builder = b.state.members[task.owner];
      if (builder?.kind === "writer" && builder.active !== null) {
        const accepted = b.task(task.id);
        sendTurn(
          b,
          builder,
          acceptedCard(accepted, member.handle),
          dispatchPrincipal(b.state, accepted),
          "message",
          accepted.id,
          [],
          builder.active.runId,
        );
        return replyText(
          b,
          `Accepted — @${task.owner} is still at work and was told to stop; piece ${task.number} goes on once that turn ends.${closing}`,
        );
      }
      const run = runningRun(b.state);
      if (run === undefined || run.options.landing !== "lead") {
        return replyText(
          b,
          `Accepted — piece ${task.number} waits for the person to land it.${closing}`,
        );
      }
      return replyText(
        b,
        b.state.members[task.owner]?.lane?.stats?.ahead === 0
          ? `Accepted — piece ${task.number} had no changes, closed.${closing}`
          : `Accepted — landing…${closing}`,
      );
    }
    case "propose":
      return propose(b, call.plan, call.shown);
    case "withdraw":
      return withdraw(b, call.tasks);
    case "edit":
      return edit(b, call.input);
    case "retry":
      return retry(b, call.piece, call.afresh);
    case "message":
      return messageCrewmate(b, member, call.input, call.shown ?? []);
    case "finish": {
      const run = runningRun(b.state);
      if (run === undefined) return replyError(b, "No run is on.");
      // Its landings moved: the run says so to the person, whose Stop keeps what landed.
      if (finishUnverifiable(b, run)) {
        if (run.finishRefused !== true)
          b.emit({ _tag: "RunUpdated", set: { finishRefused: true } });
        return replyError(b, FINISH_UNVERIFIABLE);
      }
      // Its words go with the run to its report, whenever the run gets there.
      const summary = call.summary.trim();
      if (summary !== "" && summary !== run.summary)
        b.emit({ _tag: "RunUpdated", set: { summary } });
      return replyText(
        b,
        finishRun(b, runningRun(b.state) ?? run) === "finished"
          ? "The run is finished."
          : "The crew's work is going into its Draft. The run finishes once it is there.",
      );
    }
    case "show-on-dev": {
      if (member.host === null) return replyError(b, `@${member.handle} has no copy of the code.`);
      // A pool copy's container is the builder's own: no dev server of the person's to stand in for.
      if (member.pool !== null) {
        const app = appAddressOf(member);
        return replyError(
          b,
          `${member.host} is a container of your own, so there is nothing to show on dev and no one to ask. ${
            app === null
              ? "Check your app there with curl: the crew does not know the container's address."
              : `Run your app from your copy there and open it with the browser at ${app}; verify ${member.host} when you need.`
          }`,
        );
      }
      const claim = b.state.claims[member.host];
      if (claim !== undefined && !(claim.handle === member.handle && claim.state === "requested")) {
        return replyError(
          b,
          claim.handle === member.handle
            ? `${member.host} shows your copy already.`
            : `${member.host} is asked for by @${claim.handle} already.`,
        );
      }
      requestClaim(b, member, call.reason);
      return replyText(
        b,
        `Asked to show your copy on ${member.host}. Stop here; the answer arrives as a message.`,
      );
    }
    case "take-landed":
      return takeLanded(b, member);
    case "memory":
      b.emit({ _tag: "MemoryChanged", handle, op: call.op });
      return replyText(b, "Noted.");
    case "refused": {
      const run = runOn(b.state);
      const kept = run?.refusals ?? [];
      const known = kept.some(
        (each) => each.handle === handle && each.tool === call.name && each.said === call.said,
      );
      if (run !== undefined && !known && kept.length < REFUSALS_KEPT) {
        const refusals = [...kept, { handle, tool: call.name, said: call.said }];
        b.emit({ _tag: "RunUpdated", set: { refusals } });
      }
      return replyText(b, "Noted.");
    }
  }
};

const NO_OPEN_PIECE =
  "You have no open piece. The person gives you one with a message or in the crew's plan.";

const TAKES_LANDED =
  "When this turn ends, the engine commits your work and merges the code landed meanwhile into " +
  "your copy, with no check; your next turn starts with it there, or with the conflicts to resolve. Stop here.";

/**
 * `crew_take_landed`: the builder's piece under way takes in the code landed meanwhile as its turn
 * ends, as a report done does but with no check; the merge's settle sends it back to work
 * (`takingLanded`). Only a working piece asks: why another does not, in the builder's words.
 */
const takeLanded = (b: Builder, member: MemberRecord): void => {
  if (member.kind !== "writer") return replyError(b, "You have no copy of the code.");
  const open = openTaskOf(b.state, member.handle);
  if (open === undefined) return replyText(b, NO_OPEN_PIECE);
  if (takingLanded(open)) return replyText(b, TAKES_LANDED);
  const piece = `Piece ${open.number}`;
  if (open.state === "merging") {
    return replyText(
      b,
      `${piece} is reported done: your copy takes in the landed code as this turn ends, before its check.`,
    );
  }
  if (open.state === "blocked") {
    return replyError(
      b,
      `${piece} waits for the answer to your question: take the landed code in once it goes on.`,
    );
  }
  if (BUILT_STATES.has(open.state)) {
    return replyError(
      b,
      `${piece} is built and waits for the person's Accept: if it needs the landed code, change it and report done again, which takes that code in before its check.`,
    );
  }
  if (open.state === "parked") {
    return replyError(b, `${piece} is stopped: nothing comes into your copy until it goes on.`);
  }
  const asked = step(b, open, { type: "take-landed" }, { takeLanded: open.counters.attempt });
  if (asked === undefined) return replyError(b, reportedAlready(open));
  replyText(b, TAKES_LANDED);
};

/** Where a piece that is not in review stands, as whose move it is. */
const whoseMove = (task: TaskRecord): string => {
  switch (task.state) {
    case "proposed":
      return "waits for the person to start it";
    case "queued":
      return "is not started yet";
    case "working":
    case "rework":
      return `is with @${task.owner}, who works on it`;
    case "blocked":
      return `waits for the answer to @${task.owner}'s question`;
    case "merging":
    case "checking":
      return "is in its merge and check";
    case "review":
      return "is in review";
    case "ready":
    case "landing":
    case "waiting-on-you":
      return "is reviewed and on its way into the code";
    case "parked":
      return "is stopped";
    case "landed":
    case "answered":
    case "reviewed":
    case "discarded":
      return "is finished";
  }
};

/** The lead is woken for a review; a reader has only its own piece to finish. */
const notInReview = (b: Builder, member: MemberRecord, task: TaskRecord): void =>
  replyError(
    b,
    `Piece ${task.number} ${whoseMove(task)}, so it takes no verdict now. ` +
      (member.kind === "lead"
        ? "When one is due, a message asks you for it."
        : "Say what you found with crew_report."),
  );

const readAgain = (b: Builder, task: TaskRecord, changed: string): void =>
  replyError(
    b,
    `${changed}. Read it again with crew_diff (handle ${task.owner}), then give your verdict on that version.`,
  );

/** How a lead still has a piece checked that went in before its reader read it. */
const CHECK_AFTER =
  'what should still be checked once it is in is a new piece, planned with reviews "none".';

/** What the lead is told of the faults left for later on a piece it accepts (`leftoversOf`). */
const keptForLater = (count: number): string =>
  count === 0
    ? ""
    : ` ${count === 1 ? "What can wait on it is" : `The ${count} things that can wait on it are`} kept: you get them once everything planned is in, for one last piece, so plan nothing for them now.`;

/** What a lead's accept of `piece` closes: the readers' reviews of it that have no verdict yet. */
const closesUnread = (state: CrewState, piece: TaskRecord): string =>
  reviewsOf(state, piece)
    .filter((review) => REVIEW_UNDER_WAY.has(review.state))
    .map(
      (review) =>
        ` @${review.owner}'s review of it, piece ${review.number}, closes with it: ${CHECK_AFTER}`,
    )
    .join("");

/**
 * A reader's `crew_review` decides nothing: its verdict is kept on its own task, which the lead
 * reviews with it, and it is taken only on the task that task reviews.
 */
const readerVerdict = (
  b: Builder,
  member: MemberRecord,
  task: TaskRecord,
  input: CrewReviewInput,
): void => {
  const own = openTaskOf(b.state, member.handle);
  const given = own?.reviews === undefined ? undefined : b.state.tasks[own.reviews];
  if (own === undefined || given === undefined) {
    return replyError(b, "Your piece reviews no piece: say what you found with crew_report.");
  }
  if (given.id !== task.id) {
    return replyError(b, `You review only piece ${given.number}, the piece you were given.`);
  }
  if (task.state !== "review") return notInReview(b, member, task);
  const changed = changedSince(task, input.version);
  if (changed !== undefined) return readAgain(b, task, changed);
  b.emit({
    _tag: "TaskUpdated",
    taskId: own.id,
    set: {
      verdict: {
        verdict: input.verdict,
        note: input.note,
        at: b.now,
        ...judging(task, own.verdict, input.later ?? []),
      },
      ...asksAbout(task),
    },
  });
  replyText(
    b,
    (leadReviews(b.state)
      ? `Your verdict on piece ${task.number} goes to the lead with your piece; the lead's verdict decides. `
      : `Your verdict on piece ${task.number} decides it once your piece is done: accepted, it goes to the person; rejected, back to @${task.owner}. `) +
      "Report your piece done with crew_report.",
  );
};

/** The refusal of a report the piece's state takes none of: reported already, its crewmate stops there. */
const reportedAlready = (task: TaskRecord): string => {
  const piece = `Piece ${task.number}`;
  switch (task.state) {
    case "merging":
    case "checking":
      return `${piece} is reported already and in its ${task.state === "merging" ? "merge" : "check"}. Stop here; what it finds arrives as a message.`;
    case "rework":
      return `${piece} came back to you: what to change arrives as a message once this turn ends. Stop here.`;
    case "landing":
      return `${piece} is landing: nothing is left for you to do on it. Stop here.`;
    case "parked":
      return `${piece} is stopped until someone starts it again, which arrives as a message. Stop here.`;
    default:
      return `${piece} is not started: its start arrives as a message. Stop here.`;
  }
};

/** `crew_report`: done starts the merge-in at the turn's end; blocked asks the lead or the person. */
const report = (
  b: Builder,
  member: MemberRecord,
  input: CrewReportInput,
  shown: ReadonlyArray<ChatAttachment>,
): void => {
  if (member.kind === "lead") {
    if (input.status !== "blocked") return replyText(b, "Noted.");
    const wake = b.state.lead.serving;
    // A crewmate's question only the Mate can answer, passed on: never the person's.
    const asked = wake?.kind === "question" ? b.state.tasks[wake.taskId] : undefined;
    const asker = asked === undefined ? undefined : b.state.members[asked.owner];
    if (
      input.needs === "mate" &&
      asked?.state === "blocked" &&
      asked.report !== null &&
      asker !== undefined &&
      mateAskable(b.state, asked)
    ) {
      b.emit({
        _tag: "TaskUpdated",
        taskId: asked.id,
        set: { report: { ...asked.report, needs: "mate" } },
      });
      askMate(b, asked, asker, input.question ?? asked.report.question ?? input.summary, [
        ...(asked.report.pictures ?? []),
        ...shown,
      ]);
      return replyText(
        b,
        `Your Mate has @${asker.handle}'s question; its answer goes to @${asker.handle}. Stop here.`,
      );
    }
    if (input.needs === undefined && wake?.kind !== "question") return replyError(b, SAY_WHO_FOR);
    if (
      input.needs === "mate" &&
      wake?.kind !== "question" &&
      leadAsksMate(b, member, input.question ?? input.summary, shown)
    ) {
      return replyText(
        b,
        "Your Mate has the question; its answer arrives as a message. The crew works on meanwhile.",
      );
    }
    if (wake?.kind === "question") {
      b.emit({
        _tag: "LeadUpdated",
        set: { escalated: { ...b.state.lead.escalated, [wake.key]: true } },
      });
    } else {
      b.emit({
        _tag: "LeadUpdated",
        set: {
          questions: {
            ...b.state.lead.questions,
            [member.handle]: {
              text: input.question ?? input.summary,
              at: b.now,
              ...(input.choices === undefined ? {} : { choices: input.choices }),
            },
          },
        },
      });
    }
    return replyText(
      b,
      "The question is with the person. Stop here; the answer arrives as a message.",
    );
  }
  const open = openTaskOf(b.state, member.handle);
  if (open === undefined) return replyText(b, NO_OPEN_PIECE);
  // Its piece moved on: an ask of it that lapsed is behind it.
  if ((member.claimLapsed ?? null) !== null) {
    b.emit({ _tag: "CrewmateUpdated", handle: member.handle, set: { claimLapsed: null } });
  }
  if (input.lessons !== undefined && input.lessons.length > 0) {
    b.emit({
      _tag: "MemoryChanged",
      handle: member.handle,
      op: { op: "lessons", lessons: input.lessons, taskId: open.id },
    });
  }
  const reported = {
    status: input.status,
    summary: input.summary,
    question: input.question ?? null,
    ...(input.status === "blocked" && input.choices !== undefined
      ? { choices: input.choices }
      : {}),
    ...(shown.length === 0 ? {} : { pictures: shown }),
  };
  switch (input.status) {
    case "progress": {
      // A blocked piece keeps its question: progress on the rest answers nothing.
      const asking = open.state === "blocked" ? open.report : null;
      const told = input.tellLead === true && ofRunOn(b.state, open);
      const first = goFirst(b.state, open, input.after ?? []);
      if (typeof first === "string") return replyError(b, first);
      const awaited = first.filter((on) => !CREW_FINISHED_TASK_STATES.has(on.state));
      const own = awaited.find((on) => on.owner === member.handle);
      if (own !== undefined) {
        return replyError(b, `Piece ${own.number} is yours too: it starts once this one is in.`);
      }
      b.emit({
        _tag: "TaskUpdated",
        taskId: open.id,
        set: {
          report: asking === null ? reported : { ...asking, summary: reported.summary },
          ...(told
            ? {
                tells: {
                  count: (open.tells?.count ?? 0) + 1,
                  unheard: [...(open.tells?.unheard ?? []), input.summary.trim()],
                },
              }
            : {}),
          // It said what it waits for: its silence is no missing report, so no nudge asks for one.
          ...(awaited.length === 0
            ? {}
            : {
                dependsOn: [...new Set([...open.dependsOn, ...awaited.map((on) => on.id)])],
                nudgedAttempt: open.counters.attempt,
              }),
        },
      });
      if (awaited.length > 0) {
        const pieces = awaited.map((on) => `piece ${on.number}`).join(" and ");
        return replyText(b, `Noted. End your turn: once ${pieces} landed, your next one starts.`);
      }
      if (first.length > 0) {
        return replyText(b, "Noted. All of it landed already: take it in with crew_take_landed.");
      }
      if (told) return replyText(b, "Noted. The lead hears it next; go on with your piece.");
      return replyText(
        b,
        asking === null
          ? "Noted."
          : "Noted. Your question still waits for its answer; if you need it no more, go on and report done.",
      );
    }
    case "blocked": {
      // What is closed to it or its copy lacks is the Mate's to give: asked of it alone, where the
      // crew knows the Mate's conversation; otherwise the lead's and the person's way.
      if (input.needs === "mate" && mateAskable(b.state, open)) {
        const blocked = step(
          b,
          open,
          { type: "report-blocked" },
          {
            report: { ...reported, question: input.question ?? input.summary, needs: "mate" },
            askedAt: b.now,
          },
        );
        if (blocked !== undefined) {
          askMate(b, blocked, member, input.question ?? input.summary, shown);
          return replyText(b, MATE_HAS_IT);
        }
      }
      // Asked again after the lead's answer, it is the person's: the lead is not woken for it,
      // and its crewmate gets no turn until an answer comes or someone moves the piece. Another
      // question is the lead's again.
      const answered = leadHadItsSay(b.state, open, input.question ?? input.summary);
      const blocked = step(
        b,
        open,
        { type: "report-blocked" },
        {
          report: { ...reported, question: input.question ?? input.summary },
          askedAt: b.now,
        },
      );
      if (blocked === undefined) {
        return replyError(
          b,
          BUILT_STATES.has(open.state)
            ? `Piece ${open.number} is built and waits for the person's Accept: say what you need in your answer, or change it and report done again.`
            : takingLanded(open)
              ? "You asked for the landed code: it comes into your copy as this turn ends, and your next turn goes on from there. Ask your question then, if you still need to."
              : open.state === "blocked"
                ? `Piece ${open.number}'s question still waits for its answer, which arrives as a message: stop here. If you need it no more, go on and report done.`
                : reportedAlready(open),
        );
      }
      if (answered) {
        b.emit({
          _tag: "LeadUpdated",
          set: { escalated: { ...b.state.lead.escalated, [questionKey(blocked)]: true } },
        });
      }
      // With a lead at work, the lead takes it first: the person sees it only once the lead
      // passes it on.
      return replyText(
        b,
        `Your question is with the ${leadAnswers(b.state) && !answered ? "lead" : "person"}. Stop here; the answer arrives as a message.`,
      );
    }
    case "done": {
      // A piece reported again is a new version: it merges and checks again, and a verdict on the
      // one before — a send-back its rework answered — is no verdict on it. A built piece's landing
      // is asked anew too.
      // One that asked for the landed code in this turn merges already: done wins, so it is checked.
      const asked = takingLanded(open);
      if (asked) {
        b.emit({
          _tag: "TaskUpdated",
          taskId: open.id,
          set: { report: reported, review: null, takeLanded: null },
        });
      }
      const merging = asked
        ? b.task(open.id)
        : step(
            b,
            open,
            { type: "report-done" },
            BUILT_STATES.has(open.state)
              ? { report: reported, review: null, wait: null, pressedLand: null }
              : { report: reported, review: null },
          );
      if (merging === undefined) return replyError(b, reportedAlready(open));
      // Its lead judges each version: the wake it had for the one before is no wake for this one.
      const {
        [reviewKey(open)]: judged,
        [noVerdictKey(open)]: _asked,
        [earlyReviewKey(open)]: early,
        ...woken
      } = b.state.lead.woken;
      if (judged ?? early) b.emit({ _tag: "LeadUpdated", set: { woken } });
      if (b.state.heldLandings[open.id] !== undefined) {
        b.emit({ _tag: "LandingHeld", taskId: open.id, words: null });
      }
      if (member.host !== null && b.state.claims[member.host]?.handle === member.handle) {
        releaseClaim(b, member.host, b.envelope.principal, "report");
      }
      return replyText(
        b,
        "Reported. When this turn ends the engine commits your work, merges your tree's head into " +
          "your copy and runs the check; the person lands it. Stop here." +
          // The person reads the report beside it: what served is the supervisor's, not the turn's.
          (member.showFailure == null
            ? ""
            : ` Your copy did not start on ${member.showFailure.host} (${member.showFailure.reason}): nothing of it was served there, so say so if your summary said otherwise.`),
      );
    }
  }
};

/** The task a proposed task reviews; none for `"none"`, a reader's task that reviews no task. */
const reviewRefOf = (task: CrewProposedTask): string | undefined =>
  task.reviews === undefined || task.reviews.trim().toLowerCase() === "none"
    ? undefined
    : task.reviews;

/**
 * The number a proposal's ref names a piece of the crew's plan by: "piece 3", as the crew's words
 * write it, or "3" and "#3", as agents still write it; `undefined` for a ref that names no number.
 */
const pieceRef = (ref: string): number | undefined => {
  const named = /^(?:piece\s*|#)?(\d+)$/iu.exec(ref.trim());
  return named === null ? undefined : Number(named[1]);
};

/** Why a piece of this plan may not wait on an earlier run's piece that is not in the code. */
const earlierRunWords = (number: number): string =>
  `Piece ${number} is an earlier run's piece and isn't in the code: plan what it still needs in this run.`;

/** `crew_propose`: pieces into the crew's plan, proposed for the person's Start or queued in a run. */
const propose = (
  b: Builder,
  plan: ReadonlyArray<CrewProposedTask>,
  shown: ReadonlyArray<ReadonlyArray<ChatAttachment>> = [],
): void => {
  const board = tasksInOrder(b.state);
  const titles = plan.map((task) => task.title);
  const kindOf = (task: CrewProposedTask) => b.state.members[task.owner.replace(/^@/u, "")]?.kind;
  // A crew with a reader in its Reviews seat has every writer's piece reviewed: the seat the person
  // filled is a promise the plan keeps, never the lead's choice. New pieces only exist here, so
  // their review is planned with them.
  const readers = membersInOrder(b.state)
    .filter((member) => member.kind === "reader")
    .map((member) => `@${member.handle}`);
  const problems = plan.flatMap((task, index) => {
    const owner = b.state.members[task.owner.replace(/^@/u, "")];
    const known = (ref: string) =>
      plan.some((other) => other.title === ref) ||
      board.some((row) => row.number === pieceRef(ref));
    const reviews = reviewRefOf(task);
    const unknown = [...(task.dependsOn ?? []), ...(reviews === undefined ? [] : [reviews])].filter(
      (ref) => !known(ref),
    );
    const reviewed =
      reviews === undefined || !known(reviews)
        ? undefined
        : (plan.find((other) => other.title === reviews)?.owner ??
          board.find((row) => row.number === pieceRef(reviews))!.owner);
    return [
      ...(owner === undefined ? [`${task.title}: there is no crewmate @${task.owner}`] : []),
      ...(owner?.kind === "lead" ? [`${task.title}: the lead takes no pieces`] : []),
      ...unknown.map(
        (ref) => `${task.title}: no piece "${ref}" in this proposal or the crew's plan`,
      ),
      ...(task.dependsOn ?? []).flatMap((ref) => {
        const earlier = board.find((row) => row.number === pieceRef(ref));
        return earlier !== undefined && earlierRunsOpenPiece(b.state, earlier)
          ? [`${task.title}: ${earlierRunWords(earlier.number)}`]
          : [];
      }),
      // Only a review names the writer whose app its reader opens: the lead says whether it is one.
      ...(owner?.kind === "reader" && task.reviews === undefined
        ? [
            `${task.title}: a reader's piece names what it reviews: the writer's piece in reviews (piece N, or a title in this proposal), or reviews "none"`,
          ]
        : []),
      ...(reviews !== undefined && owner !== undefined && owner.kind !== "reader"
        ? [`${task.title}: only a reader's piece reviews another`]
        : []),
      ...(reviewed !== undefined && b.state.members[reviewed.replace(/^@/u, "")]?.kind !== "writer"
        ? [`${task.title}: "${reviews}" is not a writer's piece`]
        : []),
      ...(owner?.kind === "writer" &&
      readers.length > 0 &&
      !plan.some((other) => kindOf(other) === "reader" && reviewRefOf(other) === task.title)
        ? [
            `${task.title}: the crew has a reader, so every writer's piece is reviewed: add a piece for ${readers.join(" or ")} whose reviews names "${task.title}"`,
          ]
        : []),
      ...(titles.indexOf(task.title) === index
        ? []
        : [`${task.title}: two pieces share this title`]),
    ];
  });
  if (problems.length > 0) return replyError(b, problems.join("\n"));
  const run = runningRun(b.state);
  const state = initialTaskState({
    source: "lead",
    leadAsksFirst: runOn(b.state)?.leadAsksFirst === true,
  });
  const created = new Map<string, TaskRecord>();
  for (const [index, task] of plan.entries()) {
    const attachments = shown[index] ?? [];
    created.set(
      task.title,
      createTask(b, {
        owner: task.owner.replace(/^@/u, ""),
        title: task.title,
        source: "lead",
        createdBy: run?.startedBy ?? b.state.lead.spokenBy ?? null,
        brief: task.brief,
        doneWhen: task.doneWhen ?? "",
        note: null,
        dependsOn: [],
        state,
        attachments,
      }),
    );
  }
  for (const task of plan) {
    const row = created.get(task.title)!;
    const idOf = (ref: string) =>
      created.get(ref)?.id ?? board.find((other) => other.number === pieceRef(ref))!.id;
    const dependsOn = (task.dependsOn ?? []).map(idOf);
    if (dependsOn.length > 0) b.emit({ _tag: "TaskUpdated", taskId: row.id, set: { dependsOn } });
    const reviews = reviewRefOf(task);
    if (reviews !== undefined) {
      b.emit({ _tag: "TaskUpdated", taskId: row.id, set: { reviews: idOf(reviews) } });
    }
  }
  const listed = [...created.values()]
    .map((row) => `piece ${row.number} “${row.title}” (@${row.owner})`)
    .join(", ");
  replyText(
    b,
    state === "proposed"
      ? `Proposed ${listed}. They wait for the person's Accept: this crew asks before building.`
      : run === undefined
        ? `Planned ${listed}. ${b.state.run?.state === "paused" ? "The run is paused, so none of it starts until the person resumes it" : "No run is on, so none of it starts until the person presses Start in the Crew tab or gives the crew a task"}: say so in your answer.`
        : `Queued ${listed}. Each starts when its crewmate is free and what it depends on has landed; a review once the piece it reviews is in review.`,
  );
};

/** A piece of the lead's own plan by its number, or why the lead may not change it. */
const leadPiece = (state: CrewState, number: number): TaskRecord | string => {
  const task = tasksInOrder(state).find((row) => row.number === number);
  if (task === undefined) return `There is no piece ${number} in the crew's plan.`;
  if (task.source !== "lead")
    return `Piece ${number} is the person's piece: only the person changes it.`;
  if (CREW_FINISHED_TASK_STATES.has(task.state)) return `Piece ${number} is ${task.state}.`;
  return task;
};

/**
 * `crew_withdraw`: the lead's pieces out of the plan as the person's discard takes them, all or
 * none; the answer names the pieces still waiting on one, which would otherwise never start.
 */
const withdraw = (b: Builder, numbers: ReadonlyArray<number>): void => {
  const tasks: Array<TaskRecord> = [];
  for (const number of new Set(numbers)) {
    const task = leadPiece(b.state, number);
    if (typeof task === "string") return replyError(b, task);
    if (personStopped(task)) return replyError(b, personStoppedWords(task));
    tasks.push(task);
  }
  for (const task of tasks) discard(b, task);
  const gone = new Set(tasks.map((task) => task.id));
  const numberOf = (id: string) => `piece ${b.state.tasks[id]?.number ?? "?"}`;
  const waiting = tasksInOrder(b.state).flatMap((task) => {
    if (gone.has(task.id) || CREW_FINISHED_TASK_STATES.has(task.state)) return [];
    const on = [...task.dependsOn, ...(task.reviews === undefined ? [] : [task.reviews])].filter(
      (id) => gone.has(id),
    );
    return on.length === 0 ? [] : [`Piece ${task.number} waits on ${on.map(numberOf).join(", ")}`];
  });
  const later = tasks.filter((task) => b.state.tasks[task.id]?.state !== "discarded");
  replyText(
    b,
    [
      `Withdrawn: ${tasks.map((task) => `piece ${task.number}`).join(", ")}.`,
      ...(later.length === 0
        ? []
        : [
            `These leave the plan once their work is kept aside: ${later.map((task) => `piece ${task.number}`).join(", ")}.`,
          ]),
      ...(waiting.length === 0
        ? []
        : [`${waiting.join("; ")}: change them with crew_edit, or withdraw them too.`]),
    ].join(" "),
  );
};

/** What the lead reads for a piece a person stopped, which it can't move on, start again or drop. */
const personStoppedWords = (task: TaskRecord): string =>
  `A person stopped @${task.owner} on piece ${task.number}, and only a person takes it up again. Leave the piece as it is and go on with the others.`;

/**
 * `crew_retry`: the lead moves a piece of its running run on as the person's *Try again* does, or
 * with `afresh` as their *Start afresh*, the same steps and refusals.
 */
const retry = (b: Builder, number: number, afresh: boolean): void => {
  const run = runningRun(b.state);
  if (run === undefined) return replyError(b, "No run is on.");
  const task = tasksInOrder(b.state).find((row) => row.number === number);
  if (task === undefined) return replyError(b, `There is no piece ${number} in the crew's plan.`);
  if (!tasksOfRun(b.state, run).includes(task))
    return replyError(b, `Piece ${number} is not of this run.`);
  if (personStopped(task)) return replyError(b, personStoppedWords(task));
  const as = dispatchPrincipal(b.state, task);
  if (afresh) startAfresh(b, task, as);
  else retryPiece(b, task, as);
  replyText(
    b,
    afresh
      ? `Piece ${number} starts afresh once its copy's work is put aside.`
      : `Piece ${number} goes again, its work kept.`,
  );
};

/** Whether `from` waits, through its dependencies, on `target`. */
const waitsOn = (
  state: CrewState,
  from: string,
  target: string,
  seen = new Set<string>(),
): boolean => {
  if (from === target) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  return (state.tasks[from]?.dependsOn ?? []).some((id) => waitsOn(state, id, target, seen));
};

/** The pieces that go in before `task`, by their numbers, or why one of them can't. */
const goFirst = (
  state: CrewState,
  task: TaskRecord,
  numbers: ReadonlyArray<number>,
): ReadonlyArray<TaskRecord> | string => {
  const first: Array<TaskRecord> = [];
  for (const number of new Set(numbers)) {
    const on = tasksInOrder(state).find((row) => row.number === number);
    if (on === undefined) return `There is no piece ${number} in the crew's plan.`;
    if (earlierRunsOpenPiece(state, on)) return earlierRunWords(number);
    if (waitsOn(state, on.id, task.id)) {
      return `Piece ${number} waits on piece ${task.number}: it can't also go first.`;
    }
    first.push(on);
  }
  return first;
};

/** An accepted piece on its way in, or in: nobody reads it for its verdict any more. */
const GOES_IN: ReadonlySet<CrewTaskState> = new Set(["ready", "landing", "landed"]);

/** The crewmate a piece goes to instead, or why it can't: an attempt's work lies in its owner's copy. */
const handedTo = (state: CrewState, task: TaskRecord, handle: string): string | MemberRecord => {
  const to = state.members[handle.replace(/^@/u, "")];
  if (to === undefined) return `There is no @${handle.replace(/^@/u, "")} on the crew.`;
  if (to.handle === task.owner) return to;
  // Back in the line after an attempt: its counter is past the first.
  if (task.counters.attempt > 1) {
    return `@${task.owner} has begun piece ${task.number}, and its work is in @${task.owner}'s copy: it stays theirs.`;
  }
  const kind = state.members[task.owner]?.kind ?? "writer";
  return to.kind === kind
    ? to
    : `Piece ${task.number} is a ${kind}'s piece and @${to.handle} is a ${to.kind}: give it to a ${kind}.`;
};

/** `crew_edit`: a lead's piece that has not started, as the person's edit changes it. */
const edit = (b: Builder, input: CrewEditInput): void => {
  const task = leadPiece(b.state, input.task);
  if (typeof task === "string") return replyError(b, task);
  const started =
    task.state !== "proposed" && task.state !== "queued"
      ? task.state
      : task.starting === null
        ? null
        : "starting";
  if (started !== null) {
    return replyError(
      b,
      `Piece ${task.number} has started (${started}): message @${task.owner} with crew_message.`,
    );
  }
  const read = task.reviews === undefined ? undefined : b.state.tasks[task.reviews];
  if (read !== undefined && GOES_IN.has(read.state)) {
    return replyError(
      b,
      `Piece ${read.number} is accepted, so its review, piece ${task.number}, closes with it: ${CHECK_AFTER}`,
    );
  }
  const dependsOn = goFirst(b.state, task, input.dependsOn ?? []);
  if (typeof dependsOn === "string") return replyError(b, dependsOn);
  const to = input.owner === undefined ? undefined : handedTo(b.state, task, input.owner);
  if (typeof to === "string") return replyError(b, to);
  const moved = to !== undefined && to.handle !== task.owner;
  mixAsker(b, task, leadAsker(b));
  editTask(b, task, {
    owner: moved ? to.handle : undefined,
    title: input.title,
    brief: input.brief,
    doneWhen: input.doneWhen,
    dependsOn: input.dependsOn === undefined ? undefined : dependsOn.map((on) => on.id),
  });
  replyText(
    b,
    moved ? `Piece ${task.number} is @${to.handle}'s now.` : `Piece ${task.number} is changed.`,
  );
};

/**
 * `crew_message`: the lead's words on a crewmate's open piece, as the person's message reaches it:
 * into its running turn, or carrying the piece on. A piece a person stopped keeps the words for the
 * turn a person starts; one just starting, for its first turn.
 */
const messageCrewmate = (
  b: Builder,
  lead: MemberRecord,
  input: CrewMessageInput,
  shown: ReadonlyArray<ChatAttachment>,
): void => {
  const handle = input.handle.replace(/^@/u, "");
  const member = b.state.members[handle];
  if (member === undefined) return replyError(b, `There is no @${handle} on the crew.`);
  if (member.handle === lead.handle) return replyError(b, "You can't message yourself.");
  if (input.text.trim() === "") return replyError(b, "Say something to send.");
  const open = openTaskOf(b.state, handle);
  const starting = tasksOf(b.state, handle).find(isStarting);
  const piece = open ?? starting;
  if (piece === undefined) {
    return replyError(b, `@${handle} has no open piece: give it one with crew_propose.`);
  }
  // Checked once more because other code landed first: words now would send the accepted piece back to
  // work, and to a report, a check and a verdict of its own.
  if (open?.state === "checking" && accepted(open)) {
    return replyError(
      b,
      `Piece ${open.number} is accepted and on its way in, so @${handle} changes nothing on it any more. Write what comes next into the brief of @${handle}'s next piece with crew_edit, or plan it with crew_propose.`,
    );
  }
  const sent = messageCard(piece, lead.handle, input.text);
  mixAsker(b, piece, leadAsker(b));
  if (open === undefined || personStopped(open)) {
    b.emit({
      _tag: "CrewmateUpdated",
      handle,
      set: {
        kept: [
          ...(member.kept ?? []),
          {
            taskId: piece.id,
            text: sent.text,
            ...(shown.length === 0 ? {} : { attachments: shown }),
          },
        ],
      },
    });
    return replyText(
      b,
      open === undefined
        ? `Piece ${piece.number} is starting: @${handle} reads your message with its first turn.`
        : `${personStoppedWords(open)} @${handle} reads your message then.`,
    );
  }
  const kept = `@${handle}'s turns are held now: it reads your message with its next turn on piece ${open.number}.`;
  // The lead's words are the crew's, whoever the turn they join runs for.
  const principal = dispatchPrincipal(b.state, open);
  if (member.active !== null) {
    if (sendTurn(b, member, sent, principal, "message", open.id, shown, member.active.runId)) {
      return replyText(b, kept);
    }
    return replyText(b, `Sent to @${handle} while it works on piece ${open.number}.`);
  }
  if (open.state === "merging" || open.state === "landing" || copyWriting(b.state, handle)) {
    return replyError(b, busyWords(handle));
  }
  if (continueTask(b, open, principal, sent, "message", shown)) {
    return replyText(b, kept);
  }
  const now = b.state.tasks[open.id]?.state;
  if (now !== undefined && BUILT_STATES.has(now)) {
    return replyText(
      b,
      `Sent to @${handle}. Piece ${open.number} is built and waits for the person's Accept; it changes only if @${handle} reports it done again.`,
    );
  }
  if (now !== "working") return replyError(b, `Piece ${open.number} is ${now ?? "gone"}.`);
  replyText(b, `Piece ${open.number} goes on with your message to @${handle}.`);
};
