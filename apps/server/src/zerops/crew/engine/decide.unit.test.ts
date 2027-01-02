import { expect, it } from "@effect/vitest";
import {
  BootId,
  CommandId,
  CrewSnapshot,
  WakeId,
  ConversationId,
  RunId,
  type CrewCommand,
  type CrewCopyShown,
  crewOwnerId,
  EffectId,
} from "@t3tools/contracts";
import type { CrewMemberSpec } from "@t3tools/shared/crewHome";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Option from "effect/Option";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as Conversations from "../../../engine/Conversations.ts";
import * as EngineSignals from "../../../engine/EngineSignals.ts";
import { AGENT_STOPPED_ITSELF } from "../../../engine/MateEngine.ts";
import type { EffectRow } from "../../../engine/outbox/EffectOutbox.ts";
import { TakenTasks, type TakenTaskAnswer } from "../../../engine/ports.ts";
import * as EngineStore from "../../../engine/store/EngineStore.ts";
import { sqliteWithEngineTables } from "../../../engine/testing/fixtures.ts";
import * as ProcessRunner from "../../../processRunner.ts";
import { hqConflict } from "../../testing/hqRefusals.ts";
import * as ZeropsCli from "../../ZeropsCli.ts";
import { CrewIntegration, make as makeCrewIntegration } from "../CrewIntegration.ts";
import { changedCrew } from "../crewMateChange.ts";
import {
  decideDraft,
  handBackRefusalWords,
  isStartRefusal,
  mateCopyWords,
  placeRefusalWords,
  shipRefusalWords,
  startRefusalWords,
  type MateDraftChange,
  type PlaceDraftAnswer,
  type PoolTreeRead,
} from "../crewDraft.ts";
import { laneBranch } from "../crewLanes.ts";
import type { CrewProposedTask } from "../crewSeams.ts";
import { CrewShell } from "../CrewShell.ts";
import { CrewStore } from "../CrewStore.ts";
import { CrewWorkspace, dispatchStart } from "../CrewWorkspace.ts";
import {
  CHANGED_OUTSIDE_WORDS,
  taskAssignment,
  type CrewDecision,
  type CrewEffectPayload,
  type CrewEffectValues,
  type CrewPieceHead,
} from "./command.ts";
import {
  LEAD_WAKE_SPACING_MS,
  RUN_START_WAIT_MS,
  decidePieceEnd,
  handOver,
  pieceLandings,
  pieceTasks,
  runProgress,
} from "./decide.run.ts";
import { crewmatesMoved } from "./decide.home.ts";
import { retainedCopy } from "./decide.copies.ts";
import { heldBoardTasks } from "./decide.run.ts";
import { NEVER_RESUMED } from "./decide.step.ts";
import { makeDeliver } from "./effects/deliver.ts";
import { makeLand, type LandValue } from "./effects/land.ts";
import { crewDomain, type CrewOwnerCommand } from "./CrewOwner.ts";
import { crewIdsToRecover } from "./crewIds.ts";
import { makeTaskProgress } from "./effects/taskProgress.ts";
import { makeTreeHandBack } from "./effects/treeHandBack.ts";
import { makeTreeStart } from "./effects/treeStart.ts";
import { stampCrewEvents } from "./events.ts";
import { evolveCrew } from "./evolve.ts";
import { crewNeedsYou, crewSnapshotOf } from "./project.ts";
import { crewSaidOf } from "./pulse.ts";
import { reviewCard } from "./cards.ts";
import { landingsToRead } from "./shipReads.ts";
import {
  upNextKey,
  appAddressOf,
  appsToLookAt,
  appToOpen,
  diffSourceOf,
  holdsAsk,
  initialCrewState,
  judgedBefore,
  reviewKey,
  type CrewState,
  type MemberRecord,
} from "./state.ts";
import {
  CrewWorld,
  OPTIONS,
  OTHER,
  PERSON,
  finish,
  home,
  landIt,
  lead,
  newTask,
  reader,
  writer,
} from "./testing/crewDecideFixture.ts";

const OVERFLOW = { kind: "failed", reason: "prompt_too_long", next: null } as const;

/** A crew snapshot's view with nothing beside the crew's own record. */
const VIEW = {
  crews: [],
  nowMs: 0,
  epoch: 1,
  logins: {},
  devHosts: {},
  memory: {},
  context: {},
};

const goOn = (w: CrewWorld, handle: string) =>
  w.press({ _tag: "message", handle, text: "Go on.", attachments: [] });

const sessions = (w: CrewWorld, handle: string) =>
  w.controls(handle).filter((tag) => tag === "RotateSession").length;

/** The words of the lead's turns, oldest first. */
const turnWords = (w: CrewWorld, handle: string) =>
  w.delivered.flatMap((entry) =>
    entry.handle === handle && entry.command._tag === "Send" ? [entry.command.text] : [],
  );
const leadTurnWords = (w: CrewWorld) => turnWords(w, "lead");

const DEV = { name: "web", port: 3000, command: "npm run dev", cwd: "." } as const;
const READ = {
  served: { by: "tree" },
  devServer: DEV,
  workDir: ".crew/backend",
  shows: {},
} as const;

const claim = (w: CrewWorld) => w.state.claims.appdev?.state ?? "none";

/** A writer at work on its first task, its turn running. */
const workingOnHud = (w: CrewWorld) => {
  w.apply(home(writer("backend")));
  newTask(w, "backend", "HUD");
  w.start("backend");
};

const asksToShow = (w: CrewWorld) =>
  w.tool("backend", { tool: "show-on-dev", reason: "See the HUD" });

/** The crewmate's turn ends and its copy is saved. */
const turnEnds = (w: CrewWorld) => {
  w.end("backend");
  w.checkpoint("backend");
};

const CUT = { kind: "cut-by-restart", continuedBy: null } as const;

const restarted = (w: CrewWorld, boot = 2) =>
  w.tell({ _tag: "Recovered", bootId: BootId.make(`boot-${boot}`) }, { kind: "engine" });

const COMMIT = "c".repeat(40);
const LANDED = { _tag: "landed", commit: COMMIT } as const;

/** A writer working its first task, its card admitted. */
const working = (w: CrewWorld) => {
  w.apply(home(writer("backend")));
  newTask(w, "backend", "First");
  w.start("backend");
};

const run = (w: CrewWorld, landing: "person" | "lead" | "check") => {
  w.press({ _tag: "start", ...OPTIONS, landing }, OTHER);
  w.quiet();
};

const LEAD_LANDS = { ...OPTIONS, landing: "lead" } as const;

const asks = (w: CrewWorld, handle: string, question: string) =>
  w.tool(handle, {
    tool: "report",
    input: { status: "blocked", summary: "?", question, needs: "person" },
  });

const EVA = "claudeAgent_eva";
const EVAS = "Only Eva runs her login.";

/** A crew whose writer runs on Eva's login, with one task on its board. */
const crew = () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend", { login: EVA, run: "npm run dev" })));
  newTask(w, "backend", "Paginate");
  return w;
};

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | if (moved?.state !== "working") return; → if (moved === undefined) return;
it("CD1: A conversation that outgrows its context rotates at once; the third time the task stops", () => {
  const w = new CrewWorld();
  w.apply(home(reader("reviewer")));
  newTask(w, "reviewer", "Read it");
  w.run("reviewer");
  w.end("reviewer", OVERFLOW, { detail: "overflow" });
  const first = [w.task(1).state, sessions(w, "reviewer")];
  goOn(w, "reviewer");
  w.run("reviewer");
  w.end("reviewer", OVERFLOW, { detail: "overflow" });
  goOn(w, "reviewer");
  w.run("reviewer");
  w.end("reviewer", OVERFLOW, { detail: "overflow" });
  expect([first, w.task(1).state, sessions(w, "reviewer")]).toEqual([["working", 1], "parked", 2]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | if (ending.kind === "overflow") { → if (ending.kind === "completed") {
it("CD-OVERFLOW: A lead turn whose conversation outgrew its context opens a new session at once; its next wake does not resume the overflowed one", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), reader("reviewer")));
  newTask(w, "reviewer", "Prices");
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.run("reviewer");
  asks(w, "reviewer", "CZK or EUR?");
  w.end("reviewer");
  w.run("lead");
  w.end("lead", OVERFLOW, { detail: "overflow" });
  expect(sessions(w, "lead")).toEqual(1);
});

// witness: apps/server/src/zerops/crew/engine/decide.claims.ts | read.served.by === "tree" ? "serves-tree" : "turn-failed" → read.served.by === "crewmate" ? "serves-tree" : "turn-failed"
it("CD2: Show on dev: request, Allow sends the claim turn, dev serving the copy holds it, Back to my tree releases", () => {
  const w = new CrewWorld();
  workingOnHud(w);
  asksToShow(w);
  const states = [claim(w)];
  turnEnds(w);
  w.press({ _tag: "claimGrant", host: "appdev" });
  w.settle("crew.claim.read", "appdev", READ);
  states.push(claim(w));
  w.run("backend");
  turnEnds(w);
  w.settle("crew.claim.read", "appdev", {
    ...READ,
    served: { by: "crewmate", handle: "backend" },
  });
  states.push(claim(w));
  w.press({ _tag: "claimRelease", host: "appdev" });
  states.push(claim(w));
  w.run("backend");
  turnEnds(w);
  w.settle("crew.claim.read", "appdev", READ);
  states.push(claim(w));
  expect([states, w.turns("backend")]).toEqual([
    ["requested", "starting", "held", "releasing", "none"],
    ["task", "claim-start", "claim-release"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.claims.ts |   b.cancel("claim-timeout", host, "the request was answered"); →   void host;
it("CD-CLAIMANSWERED: Show on dev allowed late in its request's wait, while the builder still works, shows its copy until the builder reports or the person takes dev back, however long after the request; an Allow dev cannot act on waits for the person's answer again; breaks: dev goes back to the person's tree on its own ten minutes after the builder asked, a minute after an Allow given at minute nine", () => {
  const w = new CrewWorld();
  workingOnHud(w);
  asksToShow(w);
  w.advance(9 * 60_000);
  w.press({ _tag: "claimGrant", host: "appdev" });
  w.settle("crew.claim.read", "appdev", READ);
  w.advance(3 * 60_000);
  turnEnds(w);
  w.run("backend");
  turnEnds(w);
  w.settle("crew.claim.read", "appdev", {
    ...READ,
    served: { by: "crewmate", handle: "backend" },
  });
  const shown = [claim(w), w.armed("claim-timeout")];

  const refused = new CrewWorld();
  workingOnHud(refused);
  asksToShow(refused);
  refused.press({ _tag: "claimGrant", host: "appdev" });
  refused.settle("crew.claim.read", "appdev", { ...READ, devServer: null });
  expect([shown, claim(refused), refused.armed("claim-timeout").length]).toEqual([
    ["held", []],
    "requested",
    1,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.claims.ts | workDir: read.workDir, grantWaiting: true → workDir: read.workDir, grantWaiting: b.member(claim.handle).active === null
it("CD3: Allow pressed while the crewmate's turn runs is kept and sent when the turn ends", () => {
  const w = new CrewWorld();
  workingOnHud(w);
  asksToShow(w);
  w.press({ _tag: "claimGrant", host: "appdev" });
  w.settle("crew.claim.read", "appdev", READ);
  const kept = [claim(w), w.state.claims.appdev?.grantWaiting, w.turns("backend")];
  turnEnds(w);
  expect([kept, claim(w), w.turns("backend")]).toEqual([
    ["requested", true, ["task"]],
    "starting",
    ["task", "claim-start"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.claims.ts | || claim.requestId !== requestId →
it("CD108: A Crew preview grant follows its own request and member. A missing dev server offers the person who allowed it recovery and a late read from an ended request cannot grant the next one", () => {
  const w = new CrewWorld();
  workingOnHud(w);
  asksToShow(w);
  const first = w.state.claims.appdev!.requestId!;
  w.press({ _tag: "claimGrant", host: "appdev", requestId: first });
  w.press({ _tag: "claimDeny", host: "appdev", requestId: first });
  asksToShow(w);
  const second = w.state.claims.appdev!.requestId!;
  expect(second).not.toBe(first);
  expect(w.press({ _tag: "claimGrant", host: "appdev", requestId: first })._tag).toBe("Reject");
  w.settle("crew.claim.read", "appdev", READ);
  expect(w.state.claims.appdev).toMatchObject({
    requestId: second,
    grantWaiting: false,
    devServer: null,
  });
  expect(w.press({ _tag: "claimGrant", host: "appdev", requestId: second })._tag).toBe("Accept");
  w.settle("crew.claim.read", "appdev", { ...READ, devServer: null });
  expect(w.state.claims.appdev).toMatchObject({ refusal: "missing-server", grantWaiting: false });
  expect(w.pending("crew.claim.read", "appdev")).toBeUndefined();
  expect(w.turns("backend")).toEqual(["task", "answer"]);

  w.press({ _tag: "claimGrant", host: "appdev", requestId: second });
  w.settle("crew.claim.read", "appdev", READ);
  turnEnds(w);
  w.run("backend");
  turnEnds(w);
  expect(w.turns("backend")).toEqual(["task", "answer", "claim-start"]);
  w.run("backend");
  turnEnds(w);
  w.settle("crew.claim.read", "appdev", { ...READ, served: { by: "crewmate", handle: "other" } });
  const snapshot = crewSnapshotOf(w.state, {
    crews: [],
    nowMs: w.now,
    epoch: 1,
    logins: {},
    devHosts: {},
    memory: {},
    context: {},
  });
  expect(snapshot.hosts[0]).toMatchObject({
    host: "appdev",
    claim: { state: "releasing", handle: "backend" },
    served: { by: "unknown" },
  });
});

// witness: apps/server/src/zerops/crew/engine/decide.claims.ts | if (claim.grantedBy?.kind === "crew") { → if (claim.grantedBy?.kind === "person") {
it("CD122: A crewmate's request to show its copy on dev that ends without its claim turn is answered once in its conversation: the person declined it, it timed out, or the run's dev grant found no dev server to show it on, which ends it at once with nothing waiting on the person; breaks: a builder that asked sits waiting for an answer that never comes", () => {
  const declined = new CrewWorld();
  workingOnHud(declined);
  asksToShow(declined);
  declined.press({ _tag: "claimDeny", host: "appdev" });

  const timedOut = new CrewWorld();
  workingOnHud(timedOut);
  asksToShow(timedOut);
  timedOut.fire("claim-timeout", "appdev");

  const noServer = new CrewWorld();
  noServer.apply(home(writer("backend")));
  noServer.press({ _tag: "start", ...OPTIONS, devGrant: true }, OTHER);
  noServer.quiet();
  newTask(noServer, "backend", "HUD");
  noServer.start("backend");
  asksToShow(noServer);
  turnEnds(noServer);
  noServer.settle("crew.claim.read", "appdev", { ...READ, devServer: null });

  expect([declined, timedOut, noServer].map((w) => [claim(w), w.turns("backend")])).toEqual([
    ["none", ["task", "answer"]],
    ["none", ["task", "answer"]],
    ["none", ["task", "answer"]],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts |     const words = brokeOffReason(ending.detail).trim(); →     const words = "";
it("CD-REFUSED: A piece whose agent refused its turn twice stops with the agent's own reason, read as refused; breaks: the person reads 'its turn broke off twice' and asks it to try again on a model that refuses every turn", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend", { model: "free" })));
  newTask(w, "backend", "Paginate");
  const refused = { kind: "failed", reason: "Free usage limit reached.", next: null } as const;
  w.start("backend");
  w.end("backend", refused);
  w.checkpoint("backend");
  const requeued = w.task(1).state;
  w.start("backend");
  w.end("backend", refused);
  w.checkpoint("backend");
  const need = () => {
    const row = crewSnapshotOf(w.state, VIEW).attention.find((it) => it.handle === "backend");
    return [row?.text, row?.agentRefused];
  };
  expect([requeued, w.task(1).state, ...need()]).toEqual([
    "queued",
    "parked",
    "Free usage limit reached.",
    true,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | const refusedThere = was.login === on.login && was.model === on.model; → const refusedThere = was.login === on.login && was.model !== on.model;
it("CD-REFUSEDMOVE: A piece its agent refused goes again at once when the person moves its crewmate to another model, with no row left to press; breaks: after Change model the card keeps the stale refusal and asks the person to try again by hand", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend", { model: "free" })));
  newTask(w, "backend", "Paginate");
  const refused = { kind: "failed", reason: "Free usage limit reached.", next: null } as const;
  for (let turn = 0; turn < 2; turn += 1) {
    w.start("backend");
    w.end("backend", refused);
    w.checkpoint("backend");
  }
  const parked = w.task(1).state;
  w.apply(home(writer("backend", { model: "paid" })));
  const rows = crewSnapshotOf(w.state, VIEW).attention.filter((it) => it.handle === "backend");
  expect([parked, w.task(1).state, rows.length]).toEqual(["parked", "queued", 0]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | end.reason === AGENT_STOPPED_ITSELF && event.detail === undefined → end.reason === AGENT_STOPPED_ITSELF && event.detail === "provider-error"
it("CD4: A turn its agent stopped on its own is interrupted, not broken: its task stays in its attempt", () => {
  const w = new CrewWorld();
  w.apply(home(reader("reviewer")));
  newTask(w, "reviewer", "Read it");
  w.run("reviewer");
  w.end("reviewer", { kind: "failed", reason: AGENT_STOPPED_ITSELF, next: null });
  const task = w.task(1);
  expect([task.state, task.counters.attempt, task.midway?.ending]).toEqual([
    "working",
    1,
    "interrupted",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | ending.byPerson === true && ended.ending → ending.byPerson !== true && ended.ending
it("CD-PERSONSTOP: A crewmate a person stopped waits on a person at once: its lead's message, retry and withdrawal start and drop nothing, and a person's message takes it up with the lead's kept words; breaks: the lead starts again within a minute what a person just stopped", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), reader("reviewer")));
  newTask(w, "reviewer", "Read it");
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.run("reviewer");
  w.end("reviewer", { kind: "stopped", by: OTHER });
  const waits = crewNeedsYou(w.state, w.now).map((row) => [row.kind, row.text]);
  const before = w.turns("reviewer").length;
  w.tool("lead", { tool: "message", input: { handle: "reviewer", text: "Please go on now." } });
  const told = w.reply()?.isError;
  w.tool("lead", { tool: "retry", piece: 1, afresh: true });
  const retried = w.reply()?.isError;
  w.tool("lead", { tool: "withdraw", tasks: [1] });
  const withdrawn = w.reply()?.isError;
  const held = [w.turns("reviewer").length - before, w.task(1).state, w.task(1).midway?.ending];
  goOn(w, "reviewer");
  const words = turnWords(w, "reviewer").at(-1) ?? "";
  expect([waits, told, retried, withdrawn, held]).toEqual([
    [["stalled", "a person stopped it"]],
    false,
    true,
    true,
    [0, "working", "person-stopped"],
  ]);
  expect([w.task(1).midway, words.includes("Go on."), words.includes("Please go on now.")]).toEqual(
    [null, true, true],
  );
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | if (upTo <= cursor) return; → if (upTo < cursor) return;
it("CD5: A turn's end the crew read once is not taken in again when its record is read again", () => {
  const w = new CrewWorld();
  w.apply(home(reader("reviewer")));
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  newTask(w, "reviewer", "Read it");
  w.run("reviewer");
  w.end("reviewer");
  const conversation = w.state.members.reviewer!.conversationId;
  const readUpTo = w.state.cursors[conversation];
  w.replay("reviewer");
  expect([w.turns("reviewer"), readUpTo, w.recorded("ObservedUpTo")]).toEqual([
    ["task", "nudge"],
    4,
    2,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | if (from > cursor + 1) { → if (from > cursor + 2) {
it("CD6: A range that starts past the crew's cursor + 1 is refused, so no event of a record is skipped", () => {
  const w = new CrewWorld();
  w.apply(home(reader("reviewer")));
  newTask(w, "reviewer", "Read it");
  w.run("reviewer");
  const conversation = w.state.members.reviewer!.conversationId;
  const upTo = w.state.cursors[conversation]!;
  const decision = w.tell(
    {
      _tag: "Observed",
      conversationId: conversation,
      from: upTo + 2,
      upTo: upTo + 2,
      events: [
        {
          _tag: "RunAdmitted",
          v: 1,
          conversationId: conversation,
          seq: upTo + 2,
          at: 0,
          commandId: "after-a-lost-batch",
          runId: `${conversation}/r/9`,
        },
      ] as never,
    },
    { kind: "engine" },
  );
  expect([decision._tag, w.state.cursors[conversation] === upTo]).toEqual(["Reject", true]);
});

/** A row of a zcp tool call in the Mate's own conversation. */
const mateCall = (
  seq: number,
  tag: "ItemOpened" | "ItemUpdated" | "ItemClosed",
  item: number,
  body: Readonly<Record<string, unknown>>,
) => ({
  _tag: tag,
  v: 1,
  conversationId: "mate-thread",
  seq,
  at: 0,
  commandId: "engine",
  runId: "mate-thread/r/1",
  itemId: `mate-thread/r/1/i/${item}`,
  body: { kind: "call", step: "mcp", words: null, endedAt: null, ...body },
});

const deployRow = (seq: number, tag: "ItemOpened" | "ItemClosed", state: string) =>
  mateCall(seq, tag, 1, {
    tool: { name: "mcp__zerops__zerops_deploy", server: "zerops" },
    state,
    shows: { input: { targetService: "appdev" } },
  });

const devServerRow = (seq: number, result: Readonly<Record<string, unknown>>) =>
  mateCall(seq, "ItemClosed", seq, {
    tool: { name: "mcp__zerops__zerops_dev_server", server: "zerops" },
    state: "done",
    input: 'mcp__zerops__zerops_dev_server: {"action":"start","hostname":"appdev"}',
    result: { toolName: "zerops_dev_server", resultText: JSON.stringify(result) },
  });

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | return event._tag === "ItemClosed" ? { hosts, phase: "returned" } : undefined; → return body.state === "done" ? { hosts, phase: "returned" } : undefined;
it("CD37: A deploy call that a person or a restart cut off keeps its host frozen while Zerops is asked whether the deploy runs, and the copies come back once it does not; breaks: the crew waits for a process that nobody starts", () => {
  const cutOff = (state: string) => {
    const w = new CrewWorld();
    w.apply(home(writer("backend")));
    w.observe("mate-thread", [deployRow(1, "ItemOpened", "running")] as never);
    w.observe("mate-thread", [deployRow(2, "ItemClosed", state)] as never);
    const recovers = () => w.pending("crew.recover", "appdev") !== undefined;
    expect([w.pending("crew.deploy.poll", "appdev") !== undefined, recovers()]).toEqual([
      true,
      false,
    ]);
    w.settle("crew.deploy.poll", "appdev", { phase: "ended" });
    return recovers();
  };
  expect([cutOff("stopped"), cutOff("unreturned")]).toEqual([true, true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.host.ts | if (record?.frozenSince != null) readDeploy(b, host); → if (record?.frozenSince != null) recover(b, host);
it("CD-HANDEDBACK: A deploy call that returned while its deploy still runs keeps the crew's copies frozen until Zerops says the process ended; breaks: the crew writes into copies the running deploy then replaces, and that work is lost", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  const deployCall = {
    tool: { name: "zerops_deploy", server: "zerops" },
    input: 'mcp__zerops__zerops_deploy: {"targetService":"appdev","follow":false}',
    shows: {
      toolName: "mcp__zerops__zerops_deploy",
      input: { targetService: "appdev", follow: false },
    },
  };
  w.observe("mate-thread", [
    mateCall(1, "ItemUpdated", 1, { ...deployCall, state: "running" }),
    mateCall(2, "ItemClosed", 1, {
      ...deployCall,
      state: "done",
      result: {
        toolName: "zerops_deploy",
        resultText: JSON.stringify({
          handedBack: true,
          processes: [
            { processId: "p1", actionName: "stack.build", status: "RUNNING", service: "appdev" },
          ],
          message: "Started, not ended. zcp follows it on and does what the change needs after it.",
        }),
      },
    }),
  ] as never);
  const recovers = () => w.pending("crew.recover", "appdev") !== undefined;
  expect(recovers()).toBe(false);
  w.settle("crew.deploy.poll", "appdev", { phase: "running" });
  const running = [recovers(), w.state.hosts.appdev?.frozenSince != null];
  w.tell({ _tag: "ProcessesMoved" });
  w.settle("crew.deploy.poll", "appdev", { phase: "ended" });
  expect([running, recovers()]).toEqual([[false, true], true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.host.ts | if (offerGoes || reading(b, host) || recovering(b, host)) readDeploy(b, host); → if (offerGoes || reading(b, host)) readDeploy(b, host);
it("CD-NEXTDEPLOY: A deploy call that starts while the last one's end is read, or while its copies come back, keeps the host frozen until its own deploy ends; breaks: the copies thaw under the second deploy, and what a crewmate writes in them is lost", () => {
  const frozen = (w: CrewWorld) => w.state.hosts.appdev?.frozenSince != null;
  const during = (moment: "read" | "recovery") => {
    const w = new CrewWorld();
    w.apply(home(writer("backend")));
    w.observe("mate-thread", [deployRow(1, "ItemOpened", "running")] as never);
    w.observe("mate-thread", [deployRow(2, "ItemClosed", "done")] as never);
    const next = () => w.observe("mate-thread", [deployRow(3, "ItemOpened", "running")] as never);
    if (moment === "read") next();
    w.settle("crew.deploy.poll", "appdev", { phase: "ended" });
    if (moment === "recovery") {
      next();
      w.settle("crew.recover", "appdev", { lost: [] });
    }
    const held = [frozen(w), w.pending("crew.recover", "appdev") !== undefined];
    if (w.pending("crew.deploy.poll", "appdev") === undefined) return [held, "never read again"];
    w.settle("crew.deploy.poll", "appdev", { phase: "running" });
    w.observe("mate-thread", [deployRow(4, "ItemClosed", "done")] as never);
    w.settle("crew.deploy.poll", "appdev", { phase: "ended" });
    const stands = frozen(w);
    w.settle("crew.recover", "appdev", { lost: [] });
    return [held, stands, frozen(w)];
  };
  const through = [[true, false], true, false];
  expect([during("read"), during("recovery")]).toEqual([through, through]);
});

/** A copy found gone when its crew was swept, its own deploy's or a restart's. */
const sweptMissing = (w: CrewWorld) =>
  w.settle("crew.sweep", "backend", { swept: false, copy: { _tag: "missing" } });

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | if (member.host !== null && !hostFrozen(b.state, member.host)) recover(b, member.host); → if (member.host !== null) recover(b, member.host);
it("CD-MISSINGFROZEN: A copy found gone while its host is being redeployed comes back only once that deploy ended; breaks: the copy is made on the dying container, its writer starts there, and its work is lost", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.tell({ _tag: "Recovered", bootId: BootId.make("boot-2") }, { kind: "engine" });
  w.observe("mate-thread", [deployRow(1, "ItemOpened", "running")] as never);
  sweptMissing(w);
  const recovers = () => w.pending("crew.recover", "appdev") !== undefined;
  const during = recovers();
  w.observe("mate-thread", [deployRow(2, "ItemClosed", "done")] as never);
  w.settle("crew.deploy.poll", "appdev", { phase: "ended" });
  expect([during, recovers()]).toEqual([false, true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.host.ts |       member.active === null →       member.host === host
it("CD-THAWWORKING: Copies brought back while another crewmate of the host works leave that one's copy to its own turn's save; breaks: its half-done edits are committed under it", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend"), { ...writer("frontend"), host: "appdev" }));
  restarted(w);
  w.settle("crew.sweep", "frontend", { swept: false, copy: { _tag: "clean" } });
  newTask(w, "frontend", "First");
  w.start("frontend");
  sweptMissing(w);
  w.settle("crew.recover", "appdev", { lost: [], losses: [] });
  expect([w.pending("crew.sweep", "frontend"), w.pending("crew.sweep", "backend")]).toEqual([
    undefined,
    expect.anything(),
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.host.ts | if (b.state.hosts[host]?.unknownSince == null) return false; → return false;
it("CD-OLDOFFER: An offer to say that an unreadable deploy ended goes when a new deploy starts, and a press of it does nothing; breaks: the answer about the old deploy starts a writer on a host the new one is replacing", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.observe("mate-thread", [deployRow(1, "ItemOpened", "running")] as never);
  w.observe("mate-thread", [deployRow(2, "ItemClosed", "done")] as never);
  w.settle("crew.deploy.poll", "appdev", { phase: "unreadable" });
  w.advance(30 * 60_000);
  w.fire("thaw-offer", "appdev");
  const offered = () => w.state.attention.some((row) => row.id === "deploy-unreadable:appdev");
  const before = offered();
  w.observe("mate-thread", [deployRow(3, "ItemOpened", "running")] as never);
  expect([before, offered(), w.pending("crew.deploy.poll", "appdev") !== undefined]).toEqual([
    true,
    false,
    true,
  ]);
  expect(w.press({ _tag: "thawHost", host: "appdev" })._tag).toBe("Reject");
  expect(w.pending("crew.recover", "appdev")).toBeUndefined();
});

// witness: apps/server/src/zerops/crew/engine/decide.host.ts | if (recovering(b, host)) readDeploy(b, host); → if (recovering(b, host)) return;
it("CD-DEPLOYINRECOVERY: A deploy that starts while a missing copy comes back keeps its host frozen, on the host too, until the deploy ends; breaks: the recovery lets the writer go on in a container about to be replaced", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.tell({ _tag: "Recovered", bootId: BootId.make("boot-2") }, { kind: "engine" });
  sweptMissing(w);
  w.observe("mate-thread", [deployRow(1, "ItemOpened", "running")] as never);
  w.settle("crew.host.freeze", "appdev", {});
  w.settle("crew.recover", "appdev", { lost: [] });
  expect([
    w.state.hosts.appdev?.frozenSince != null,
    w.pending("crew.host.freeze", "appdev") !== undefined,
    w.pending("crew.deploy.poll", "appdev") !== undefined,
  ]).toEqual([true, false, true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.ts | for (const host of frozenHosts(b.state)) readDeploy(b, host); → for (const host of frozenHosts(b.state)) if (b.state.hosts[host] === undefined) readDeploy(b, host);
it("CD-PUSHINRECOVERY: A process Zerops reports while a host's copies come back is read before the host goes on; breaks: a deploy the person started from Zerops replaces the container under a writer already at work", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.observe("mate-thread", [deployRow(1, "ItemOpened", "running")] as never);
  w.observe("mate-thread", [deployRow(2, "ItemClosed", "done")] as never);
  w.settle("crew.deploy.poll", "appdev", { phase: "ended" });
  w.tell({ _tag: "ProcessesMoved" });
  w.settle("crew.recover", "appdev", { lost: [] });
  expect(w.state.hosts.appdev?.frozenSince != null).toBe(true);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | setupsFailed(b, recovered.setupsFailed ?? [], recovered.lost); → setupsFailed(b, [], recovered.lost);
it("CD-RECOVERSETUP: A copy that came back from a redeploy without its setup stops its writer's piece with why, and Try again sets the copy up; breaks: the writer goes on in a copy without its dependencies, and nobody learns the setup failed", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend", { setup: "npm ci" })));
  newTask(w, "backend", "Orders");
  w.start("backend");
  w.observe("mate-thread", [deployRow(1, "ItemOpened", "running")] as never);
  w.end("backend");
  w.checkpoint("backend");
  w.observe("mate-thread", [deployRow(2, "ItemClosed", "done")] as never);
  w.settle("crew.deploy.poll", "appdev", { phase: "ended" });
  const before = w.turns("backend").length;
  w.settle("crew.recover", "appdev", {
    lost: [],
    setupsFailed: [{ handle: "backend", command: "npm ci", cause: "registry down" }],
  });
  const lane = w.state.members.backend?.lane;
  expect([lane?.state, lane?.detail, w.task(1).state, w.turns("backend").length - before]).toEqual([
    "failed",
    "npm ci failed on main: registry down",
    "parked",
    0,
  ]);
  w.press({ _tag: "taskRetry", taskId: w.task(1).id });
  expect(w.pending("crew.lane.create", "backend") !== undefined).toBe(true);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | const targets = Array.isArray(input?.targets) ? input.targets : [input]; → const targets = [input];
it("CD-DEPLOYHOSTS: A deploy freezes each dev service it names, in a batch's targets and in a Codex call's arguments too; breaks: the crew keeps writing on a service that a batch or a Codex Mate redeploys, and that work is lost", () => {
  const frozenBy = (name: string, shows: Readonly<Record<string, unknown>>) => {
    const w = new CrewWorld();
    w.apply(home(writer("backend")));
    w.observe("mate-thread", [
      mateCall(1, "ItemOpened", 1, {
        tool: { name, server: "zerops" },
        state: "running",
        shows,
      }),
    ] as never);
    return w.pending("crew.host.freeze", "appdev") !== undefined;
  };
  expect([
    frozenBy("mcp__zerops__zerops_deploy_batch", {
      input: { targets: [{ targetService: "apidev" }, { targetService: "appdev" }] },
    }),
    frozenBy("zerops_deploy", {
      item: { type: "mcpToolCall", arguments: { targetService: "appdev", setup: "dev" } },
    }),
    frozenBy("zerops_deploy", { input: { targetService: "apidev" } }),
  ]).toEqual([true, true, false]);
});

// witness: apps/server/src/zerops/crew/engine/evolve.ts | return about === `host:${event.host}`; → return about === `host:${event._tag}`;
it("CD132: A noted error about a redeploying host stands while its copies are frozen and clears once the host is back; breaks: the Crew tab says a dev service is still redeploying after its deploy ended", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.observe("mate-thread", [deployRow(1, "ItemOpened", "running")] as never);
  w.tell({ _tag: "ProcessesMoved" });
  w.settle("crew.deploy.poll", "appdev", { phase: "running" });
  const frozen = w.state.lastError?.about;
  w.observe("mate-thread", [deployRow(2, "ItemClosed", "done")] as never);
  w.settle("crew.deploy.poll", "appdev", { phase: "ended" });
  w.settle("crew.recover", "appdev", { lost: [] });
  expect([frozen, w.state.hosts.appdev?.frozenSince, w.state.lastError]).toEqual([
    "host:appdev",
    null,
    null,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | result.migratedToSupervisor !== true → result.migratedToSupervisor !== "true"
it("CD38: A dev server start that moved the dev service onto the supervisor is a deploy of that host: frozen, then recovered", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.observe("mate-thread", [
    devServerRow(1, { running: true, migratedToSupervisor: true }),
    devServerRow(2, { running: true }),
  ] as never);
  expect(w.pending("crew.host.freeze", "appdev") !== undefined).toBe(true);
  w.settle("crew.deploy.poll", "appdev", { phase: "ended" });
  expect(w.pending("crew.recover", "appdev") !== undefined).toBe(true);
});

// witness: apps/server/src/zerops/crew/engine/decide.advance.ts | task.nudgedAttempt === task.counters.attempt → task.nudgedAttempt === task.counters.attempt - 1
it("CD7: In a run, a turn that ends without a report gets one nudge", () => {
  const w = new CrewWorld();
  w.apply(home(reader("reviewer")));
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  newTask(w, "reviewer", "Read it");
  w.run("reviewer");
  w.end("reviewer");
  w.run("reviewer");
  w.end("reviewer");
  expect(w.turns("reviewer")).toEqual(["task", "nudge"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | purpose === "answer" || purpose === "message" → purpose === "message"
it("CD-NUDGEAGAIN: A turn that answers a crewmate's question gets a nudge of its own when it ends without a report, also where the piece had one before it asked; breaks: the answered crewmate ends its turn in words, and its piece stands as working with nobody on it", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  run(w, "check");
  newTask(w, "backend", "Endpoint");
  w.start("backend");
  const silence = () => {
    w.end("backend");
    w.checkpoint("backend");
  };
  silence();
  w.run("backend");
  asks(w, "backend", "Which database?");
  silence();
  w.press({ _tag: "answer", handle: "backend", taskId: w.task(1).id, text: "Postgres." });
  w.run("backend");
  silence();
  expect(w.turns("backend")).toEqual(["task", "nudge", "answer", "nudge"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | ? { carryOn: { why: LANDED_WAIT, as: null } } → ? {}
it("CD-WAITLAND: In a run, a crewmate that ended its turn to wait for another piece goes on by itself when that piece lands, told what landed, and the person is asked about it only once nobody else works; breaks: told to end its turn while it waits, it stands until the person tries it again, or it asks the person what only a landing answers", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend"), writer("frontend")));
  run(w, "check");
  newTask(w, "backend", "Endpoint");
  w.start("backend");
  newTask(w, "frontend", "Page");
  w.start("frontend");
  w.end("frontend");
  w.checkpoint("frontend");
  w.run("frontend");
  w.end("frontend");
  w.checkpoint("frontend");
  w.advance(10 * 60_000);
  const shown = () =>
    crewSnapshotOf(w.state, { ...VIEW, nowMs: w.now }).attention.map((row) => row.kind);
  const whileOthersWork = [w.turns("frontend"), shown()];
  finish(w, "backend");
  w.settle("crew.land", "backend", LANDED);
  const last = w.delivered.findLast(
    (entry) => entry.handle === "frontend" && entry.command._tag === "Send",
  )?.command;
  expect([
    whileOthersWork,
    w.turns("frontend"),
    last?._tag === "Send" && last.text.includes("@backend's piece 1 “Endpoint” landed"),
  ]).toEqual([[["task", "nudge"], []], ["task", "nudge", "continue"], true]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | ...(waitsSilently(task) ? { waitsForWord: true as const } : {}), → ...{},
it("CD-WAITSWORD: A builder that ended its turns with its work held, naming no piece, is sent to the client as waiting for a word, until its lead's message starts its next turn; breaks: a finished piece its lead holds back reads for hours as one being built", () => {
  const w = leadRun();
  const word = () =>
    crewSnapshotOf(w.state, VIEW).board.tasks.find((task) => task.number === 1)?.waitsForWord;
  const ends = () => {
    w.end("backend");
    w.checkpoint("backend");
  };
  const atWork = word();
  ends();
  w.run("backend");
  ends();
  const held = word();
  leadSays(w, "backend", "Report it done now.");
  w.run("backend");
  expect([atWork, held, word()]).toEqual([undefined, true, undefined]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | task?.owner === handle && task.midway !== null → task !== undefined && task.midway !== null
it("CD-WAITKEPT: A builder that waits goes on waiting while its lead has a turn about its piece; breaks: the lead's reminder of a long piece takes the wait off it, and the next landing no longer starts its builder", () => {
  const w = leadRun();
  w.run("lead");
  w.end("lead");
  for (const turn of ["task", "nudge"]) {
    if (turn === "nudge") w.run("backend");
    w.end("backend");
    w.checkpoint("backend");
  }
  const before = w.turns("lead").length;
  w.advance(2 * 60 * 60_000);
  for (const wake of w.armed("piece-long")) w.fire("piece-long", wake.key);
  const reminded = w.turns("lead").length - before;
  w.run("lead");
  expect([reminded, w.task(1).midway?.ending]).toEqual([1, "no-report"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | !waitsForPiece(b.state, open) → !waitsForPiece(b.state, { ...open, dependsOn: [] })
it("CD-WAITNAMED: A builder that names the piece it waits for ends its turn with no nudge, stands in the plan as waiting for that piece, and goes on once that one lands, not another; it can't name a piece that itself waits for its own; breaks: its piece reads only as begun, it is started for a landing that gives it nothing, or two builders wait for each other", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend"), writer("frontend"), writer("docs")));
  run(w, "check");
  newTask(w, "backend", "Endpoint");
  newTask(w, "frontend", "Page");
  newTask(w, "docs", "Guide");
  w.start("frontend");
  w.start("docs");
  const waitsFor = (handle: string, after: ReadonlyArray<number>) =>
    w.tool(handle, { tool: "report", input: { status: "progress", summary: "Ready.", after } });
  waitsFor("frontend", [1]);
  w.end("frontend");
  w.checkpoint("frontend");
  const plan = crewSnapshotOf(w.state, VIEW).board.tasks;
  const named = plan
    .find((task) => task.number === 2)
    ?.dependsOn.map((id) => plan.find((task) => task.id === id)?.number);
  const lands = (handle: string) => {
    finish(w, handle);
    w.settle("crew.land", handle, LANDED);
    return w.turns("frontend");
  };
  const afterDocs = lands("docs");
  w.start("backend");
  waitsFor("backend", [2]);
  const backWaits = w.task(1).dependsOn;
  expect([named, afterDocs, backWaits, lands("backend")]).toEqual([
    [1],
    ["task"],
    [],
    ["task", "continue"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | : open.state === "blocked" → : open.state === "queued"
it("CD-ASKEDTWICE: A crewmate whose question still waits hears that its answer arrives as a message and how to go on without it, and one that reported done hears to stop there; breaks: it reads only its piece's state and reports the same again and again", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  newTask(w, "backend", "Endpoint");
  w.start("backend");
  asks(w, "backend", "Which database?");
  const again = w.last;
  asks(w, "backend", "Which database?");
  const waits = JSON.stringify(w.last);
  expect(again).not.toBe(w.last);
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  expect([
    waits.includes("which arrives as a message: stop here. If you need it no more, go on"),
    JSON.stringify(w.last).includes("is reported already and in its merge. Stop here"),
  ]).toEqual([true, true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.advance.ts | (asked?.handle === member.handle && asked.state === "requested") → (asked?.handle === member.handle && asked.state === "held")
it("CD135: In a run, a crewmate whose request to show its copy on dev waits on the person is not nudged when its turn ends without a report; the answer is its next turn; breaks: a builder told to stop until the person answers is nudged and re-asks or reports again while it waits", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  run(w, "person");
  newTask(w, "backend", "HUD");
  w.start("backend");
  asksToShow(w);
  turnEnds(w);
  const waiting = w.turns("backend");
  w.press({ _tag: "claimDeny", host: "appdev" });
  expect([waiting, w.turns("backend")]).toEqual([["task"], ["task", "answer"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | if (steer === undefined) { → if (steer !== undefined) {
it("CD150: A crewmate whose brief or job changed since its session opened, the lead included, takes its next turn in a new session on the current versions; breaks: the lead plans the crew's new goal from the brief its session started with", () => {
  const w = new CrewWorld();
  const crew = home(lead(), writer("backend"));
  w.apply(crew);
  goOn(w, "lead");
  w.run("lead");
  w.end("lead");
  const goal = { title: "Guestbook count", text: "Show the count in the tab title.", doneWhen: [] };
  w.press({ _tag: "briefSave", apply: "nextTurn" }, PERSON, { ...crew, brief: goal });
  w.quiet();
  goOn(w, "lead");
  expect([sessions(w, "lead"), w.state.members.lead!.session.running]).toEqual([
    1,
    { brief: 2, job: 1 },
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.home.ts | return what === "login" && runningRun(b.state) === undefined ? [] : [{ moved, what }]; → return [{ moved, what }];
it("CD-SHAREDMATE: A crew with no run going takes a new goal though another crew of the Mate moved one of its crewmates to another account, and that crewmate works on the new account in a new conversation while the others keep theirs; breaks: a crew whose crewmate moved elsewhere can never be started again", () => {
  const w = new CrewWorld();
  const [boss, review] = [lead(), reader("review")];
  w.apply(home(boss, writer("backend"), review));
  for (const handle of ["lead", "review"]) {
    w.press({ _tag: "message", handle, text: "Hello.", attachments: [] }, PERSON);
    w.run(handle);
    w.end(handle);
  }
  const moved = { ...boss, login: "codex" };
  const goal = { title: "Guestbook count", text: "Show the count in the tab title.", doneWhen: [] };
  const saved = w.press({ _tag: "briefSave", apply: "nextTurn" }, PERSON, {
    ...home(moved, writer("backend"), review),
    brief: goal,
  });
  expect([
    saved._tag,
    w.state.applied?.definition.brief.title,
    w.state.members.lead!.login,
    sessions(w, "lead"),
    sessions(w, "review"),
  ]).toEqual(["Accept", "Guestbook count", "codex", 1, 0]);
});

// witness: apps/server/src/zerops/crew/engine/decide.home.ts |   crewmatesText(state.applied.definition) !== crewmatesText(home); →   false;
it("CD-SHAREDSEEN: A crew at rest stands on old crewmates once another crew changed one's account, model or name, and not while it works, while nothing changed, or for its own goal; breaks: one crewmate shows a different model in each of its crews", () => {
  const w = new CrewWorld();
  const [boss, builder] = [lead(), writer("backend")];
  w.apply(home(boss, builder));
  const moved = (now: Parameters<typeof crewmatesMoved>[1]) => crewmatesMoved(w.state, now);
  const rest = {
    same: moved(home(boss, builder)),
    goal: moved({ ...home(boss, builder), brief: { title: "New", text: "", doneWhen: [] } }),
    account: moved(home({ ...boss, login: "codex" }, builder)),
    model: moved(home(boss, { ...builder, model: "claude-haiku-5-5" })),
  };
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  expect({ ...rest, working: moved(home({ ...boss, login: "codex" }, builder)) }).toEqual({
    same: false,
    goal: false,
    account: true,
    model: true,
    working: false,
  });
});

// witness: apps/server/src/zerops/crew/engine/decide.home.ts | old.displayName !== member.displayName → old.displayName !== old.displayName
it("CD180: Applying a seated crewmate's new name and tint gives its agent the new name and shows both in the crew's snapshot, in the conversation it has; breaks: a renamed crewmate keeps its old name on its conversation, or a new tint never reaches its face", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend", { tint: "sky" })));
  const before = w.delivered.length;
  w.apply(home(writer("backend", { displayName: "Bea", tint: "rose" })));
  const named = w.delivered
    .slice(before)
    .flatMap((entry) => (entry.command._tag === "AssignAgent" ? [entry.command.profile.name] : []));
  const crewmate = crewSnapshotOf(w.state, {
    crews: [],
    nowMs: w.now,
    epoch: 1,
    logins: {},
    devHosts: {},
    memory: {},
    context: {},
  }).crewmates[0];
  expect([named, crewmate?.displayName, crewmate?.tint, sessions(w, "backend")]).toEqual([
    ["Bea"],
    "Bea",
    "rose",
    0,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.advance.ts | continueTask(b, task, as, continueCard(task, member.carryOn.why), "continue"); → void as;
it("CD9: A restart sends no turn into a run the person paused; Resume carries the task on", () => {
  const w = new CrewWorld();
  w.apply(home(reader("reviewer")));
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  newTask(w, "reviewer", "Read it");
  w.run("reviewer");
  w.press({ _tag: "pause", runId: w.state.run!.id });
  w.quiet();
  w.end("reviewer", CUT);
  restarted(w);
  const held = w.turns("reviewer");
  w.press({ _tag: "resume", runId: w.state.run!.id });
  expect([held, w.turns("reviewer")]).toEqual([["task"], ["task", "continue"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | if (open !== undefined && CHECKED_STATES.has(open.state)) { → if (open !== undefined && open.state === "checking") {
it("CD10: Edits a restart found on a checked copy stop its task; they never land", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  newTask(w, "backend", "First");
  w.start("backend");
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  w.end("backend");
  w.checkpoint("backend");
  w.mergeAndCheck("backend");
  restarted(w);
  const sweep = w.pending("crew.sweep", "backend")?.payload;
  w.settle("crew.sweep", "backend", { swept: false, copy: { _tag: "held" } });
  expect([sweep?.kind === "crew.sweep" && sweep.checked, w.task(1).state]).toEqual([
    true,
    "parked",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | task === undefined || task.state !== "landing") return; → task === undefined || task.state !== "landing" || task.pressedLand?.as.kind !== "person") return;
it("CD11: With Land when the check passes, a run lands a task without a press", () => {
  const w = new CrewWorld();
  working(w);
  run(w, "check");
  finish(w, "backend");
  w.settle("crew.land", "backend", LANDED);
  expect([w.task(1).state, w.task(1).landedCommit]).toEqual(["landed", COMMIT]);
});

/** A run of the Mate's own conversation is admitted (`RunAdmitted`) or ends (`RunEnded`). */
const mateRun = (w: CrewWorld, seq: number, tag: "RunAdmitted" | "RunEnded") =>
  w.observe("mate-thread", [
    {
      _tag: tag,
      v: 1,
      conversationId: "mate-thread",
      seq,
      at: 0,
      commandId: "engine",
      runId: "mate-thread/r/1",
    },
  ] as never);

// witness: apps/server/src/zerops/crew/engine/project.ts | runLands(run, task) && → !runLands(run, task) &&
it("CD-LANDSITSELF: A built piece its run lands by itself, held only until the Mate's own turn ends, asks nobody to accept it, and lands when that turn ends; breaks: the card says Accept the builder's work, the press is refused because the Mate works, and the piece goes in by itself a minute later", () => {
  const w = new CrewWorld();
  working(w);
  run(w, "check");
  mateRun(w, 1, "RunAdmitted");
  finish(w, "backend");
  const held = [w.task(1).state, crewNeedsYou(w.state, w.now).map((row) => row.kind)];
  mateRun(w, 2, "RunEnded");
  w.settle("crew.land", "backend", LANDED);
  expect([held, w.task(1).state]).toEqual([["ready", []], "landed"]);
});

// witness: apps/server/src/zerops/crew/engine/evolve.ts | return about === `task:${event.taskId}`; → return about === `task:${event.to}`;
it("CD131: A noted error about a piece stands while the piece is held and clears once the piece lands; breaks: the Crew tab says a piece waits to land hours after it landed", () => {
  const w = new CrewWorld();
  working(w);
  run(w, "check");
  mateRun(w, 1, "RunAdmitted");
  finish(w, "backend");
  const held = w.state.lastError?.about;
  mateRun(w, 2, "RunEnded");
  w.settle("crew.land", "backend", LANDED);
  const view = {
    crews: [],
    nowMs: w.now,
    epoch: 1,
    logins: {},
    devHosts: {},
    memory: {},
    context: {},
  };
  expect([held, w.task(1).state, crewSnapshotOf(w.state, view).lastError]).toEqual([
    `task:${w.task(1).id}`,
    "landed",
    null,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | if (mateRun !== null) → if (mateRun === null)
it("CD-MADEMIDTURN: A crew made while its Mate runs a turn holds a landing into the Mate's checkout until that turn ends; breaks: a crew that reads the Mate's conversation from now on never heard the turn begin, and lands under its feet", () => {
  const w = new CrewWorld();
  const mate = ConversationId.make("mate-thread");
  w.tell({
    _tag: "FollowFrom",
    records: [{ conversationId: mate, upTo: 1, mateRun: RunId.make(`${mate}/r/1`) }],
  });
  w.apply(home(writer("backend")));
  newTask(w, "backend", "First");
  w.start("backend");
  run(w, "check");
  w.settleAll("crew.tree.start", () => true, { kind: "already-there" });
  finish(w, "backend");
  const during = w.task(1).state;
  mateRun(w, 2, "RunEnded");
  expect([during, w.task(1).state]).toEqual(["ready", "landing"]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | member?.kind === "writer" && member.pool === null && state.mate.runId !== null → member?.kind === "writer" && member.pool !== null && state.mate.runId !== null
it("CD133: A landing into the Mate's own checkout waits while a chat of the Mate runs a turn, and a landing on a pool writer's own tree goes at once; breaks: every landing of a pool crew waits on the Mate's chat, once for twenty minutes", () => {
  const landsDuringChat = (member: ReturnType<typeof writer>) => {
    const w = new CrewWorld();
    w.apply(home(member));
    newTask(w, "backend", "First");
    w.start("backend");
    run(w, "check");
    // A pool writer's tree is brought to main's head as the run starts.
    w.settleAll("crew.tree.start", () => true, { kind: "already-there" });
    mateRun(w, 1, "RunAdmitted");
    finish(w, "backend");
    return [w.task(1).state, w.pending("crew.land", "backend") !== undefined];
  };
  expect([
    landsDuringChat(writer("backend")),
    landsDuringChat(writer("backend", { host: "apppool-1", pool: "apppool", leaseId: "lease-1" })),
  ]).toEqual([
    ["ready", false],
    ["landing", true],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | (run.options.landing === "check" || → (run.options.landing !== "lead" ||
it("CD12: With I land everything, a run leaves a ready task for your Land", () => {
  const w = new CrewWorld();
  working(w);
  run(w, "person");
  finish(w, "backend");
  w.tell({ _tag: "Gauge", login: "claudeAgent", windows: [{ percent: 10, resetsAt: null }] });
  expect([w.task(1).state, w.pending("crew.land", "backend")]).toEqual(["ready", undefined]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | if (isWorking(state, task.owner)) return undefined; → if (false) return undefined;
it("CD-READYFOLLOWUP: A built piece whose builder works on a follow-up asks for its review once that turn ends, not before; breaks: the card offers Review and its Accept is refused", () => {
  const w = new CrewWorld();
  working(w);
  run(w, "person");
  finish(w, "backend");
  const at = () => [
    crewNeedsYou(w.state, w.now).map(({ kind }) => kind),
    crewSnapshotOf(w.state, VIEW).board.tasks[0]!.standing,
  ];
  const built = at();
  w.selfRun("backend");
  expect([built, w.task(1).state, at()]).toEqual([
    [["ready-to-land"], "review"],
    "ready",
    [[], "checking"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | if (accept && "not" in accept && accept.not === "accepted") return undefined; → if (false) return undefined;
it("CD-READYACCEPTED: A built piece the person accepted, waiting for another crewmate's landing in the same code, asks them for nothing more; breaks: Needs you keeps asking for the press they made", () => {
  const { w } = sharedOnMain();
  for (const handle of ["backend", "frontend"]) {
    newTask(w, handle, "Piece");
    w.start(handle);
    finish(w, handle);
  }
  w.press({ _tag: "land", taskId: w.task(1).id });
  const second = () => [
    w.task(2).state,
    crewNeedsYou(w.state, w.now).flatMap(({ kind, taskId }) =>
      taskId === w.task(2).id ? [kind] : [],
    ),
    crewSnapshotOf(w.state, VIEW).board.tasks[1]!.standing,
  ];
  const built = second();
  w.press({ _tag: "land", taskId: w.task(2).id });
  expect([built, second()]).toEqual([
    ["ready", ["ready-to-land"], "review"],
    ["ready", [], "checking"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | park(b, task, MOVED_AFTER_CHECK); → if (task.check === null) park(b, task, MOVED_AFTER_CHECK);
it("CD13: Land refuses a copy that moved after its check and lands nothing", () => {
  const w = new CrewWorld();
  working(w);
  finish(w, "backend");
  w.press({ _tag: "land", taskId: w.task(1).id });
  w.settle("crew.land", "backend", { _tag: "unchecked" });
  expect([w.task(1).state, w.task(1).landedCommit]).toEqual(["parked", null]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | saved._tag === "edited-after-check" && CHECKED_STATES.has(task.state) → saved._tag === "edited-after-check" && task.state === "checking"
it("CD14: A turn's end never commits edits on a checked copy: its task stops", () => {
  const w = new CrewWorld();
  working(w);
  finish(w, "backend");
  w.selfRun("backend");
  w.end("backend");
  w.settle("crew.checkpoint", "backend", { _tag: "edited-after-check" });
  expect(w.task(1).state).toEqual("parked");
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | note.runId !== runId || note.text.trim() === "" → note.runId === runId || note.text.trim() === ""
it("CD15: A crewmate's question goes to the lead first; the lead's reply is its answer", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), reader("reviewer")));
  newTask(w, "reviewer", "Prices");
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.run("reviewer");
  asks(w, "reviewer", "CZK or EUR?");
  w.end("reviewer");
  w.run("lead");
  w.says("lead", "EUR.");
  w.end("lead");
  expect([
    w.turns("lead"),
    w.turns("reviewer"),
    w.task(1).state,
    // The lead's turn ending is not its crewmate's: the answered task stands open.
    w.task(1).midway,
  ]).toEqual([["question"], ["task", "answer"], "working", null]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts |   (askedWords(task.report.question ?? "") === askedWords(question) || →   (true ||
it("CD-NEXTQUESTION: A crewmate's next question on its piece, another than its lead answered, is the lead's again, and the person's once the lead took five of that piece; breaks: whatever a builder asks after its first question goes past its lead to the person", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), reader("reviewer")));
  newTask(w, "reviewer", "Prices");
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  // Asked on until a question is the person's: which one that is.
  let persons = 0;
  for (const nth of [1, 2, 3, 4, 5, 6, 7]) {
    w.run("reviewer");
    asks(w, "reviewer", `Question ${String(nth)}?`);
    w.end("reviewer");
    w.advance(LEAD_WAKE_SPACING_MS + 1);
    w.tell({ _tag: "Gauge", login: "claudeAgent", windows: [{ percent: 10, resetsAt: null }] });
    if (crewNeedsYou(w.state, w.now).some((row) => row.kind === "question")) {
      persons = nth;
      break;
    }
    w.run("lead");
    w.says("lead", "Go on.");
    w.end("lead");
  }
  expect([persons, w.turns("lead").length]).toEqual([6, 5]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | wokenFor(state, questionKey(task)) && → !wokenFor(state, questionKey(task)) &&
it("CD134: A crewmate that asks the same again after the lead answered it waits on the person: its question is on Needs you at once, the lead is not woken for it again, and the crewmate gets no turn until the person answers; breaks: a builder told to wait asks the lead again every two minutes", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), reader("reviewer")));
  newTask(w, "reviewer", "Prices");
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.run("reviewer");
  asks(w, "reviewer", "May I use the Draft's prices?");
  w.end("reviewer");
  w.run("lead");
  w.says("lead", "That waits on the person. Stay on hold.");
  w.end("lead");
  w.run("reviewer");
  w.advance(60_000);
  asks(w, "reviewer", "May I use the Draft's prices?");
  w.end("reviewer");
  w.advance(LEAD_WAKE_SPACING_MS + 1);
  w.tell({ _tag: "Gauge", login: "claudeAgent", windows: [{ percent: 10, resetsAt: null }] });
  const view = {
    crews: [],
    nowMs: w.now,
    epoch: 1,
    logins: {},
    devHosts: {},
    memory: {},
    context: {},
  };
  const parked = [
    w.turns("lead"),
    w.turns("reviewer"),
    w.task(1).state,
    crewSnapshotOf(w.state, view).attention.map((row) => row.kind),
  ];
  w.press({
    _tag: "answer",
    handle: "reviewer",
    taskId: w.task(1).id,
    text: "Use them.",
  });
  expect([parked, w.turns("reviewer"), w.task(1).state]).toEqual([
    [["question"], ["task", "answer"], "blocked", ["question"]],
    ["task", "answer", "answer"],
    "working",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | return leadAnswers(state) && state.lead.escalated[questionKey(task)] === undefined → return leadAnswers(state) && state.lead.escalated[questionKey(task)] === undefined && nowMs - (task.askedAt ?? task.updatedAt) < 15 * 60_000
it("CD-LEADASKS: With a lead at work, a crewmate's question is the lead's: its asker is told the lead has it, it is never on the person's Needs you however long the lead takes, and it is there once the lead passes it on; breaks: a question about how the crew does the work lands on the person while the lead is busy reviewing", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), reader("reviewer")));
  newTask(w, "reviewer", "Prices");
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.run("reviewer");
  asks(w, "reviewer", "Fix these in the same rework or after?");
  const told = w.reply()?.text;
  w.end("reviewer");
  w.run("lead");
  w.advance(60 * 60_000);
  const needs = () => crewNeedsYou(w.state, w.now).map((row) => row.kind);
  const waiting = needs();
  w.tool("lead", {
    tool: "report",
    input: { status: "blocked", summary: "?", question: "Should the prices show VAT?" },
  });
  expect([told, waiting, needs()]).toEqual([
    "Your question is with the lead. Stop here; the answer arrives as a message.",
    [],
    ["question"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | if (runOn(b.state) !== undefined && decides && question != null) { → if (runOn(b.state) === undefined && decides && question != null) {
it("CD152: The person's answer to a crewmate's question during a run reaches the lead too, with the lead's next turn, once; breaks: the lead rejects work the person's decision allowed, because only the asker heard it", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), reader("reviewer")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  newTask(w, "reviewer", "Review the count");
  w.run("reviewer");
  asks(w, "reviewer", "May I review without the live app?");
  w.end("reviewer");
  w.run("lead");
  w.tool("lead", {
    tool: "report",
    input: { status: "blocked", summary: "?", question: "May the review go on without the app?" },
  });
  w.end("lead");
  w.press({
    _tag: "answer",
    handle: "reviewer",
    taskId: w.task(1).id,
    text: "Give your verdict now.",
  });
  goOn(w, "lead");
  w.run("lead");
  w.end("lead");
  goOn(w, "lead");
  const words = leadTurnWords(w).map((text) => text.includes("Give your verdict now."));
  // The run's start and the reviewer's question had a turn of the lead's each before the answer.
  expect(words).toEqual([false, false, true, false]);
});

/** A builder of a run its card's conversation started, blocked on what its copy lacks. */
const asksMateFor = (w: CrewWorld, needs: "mate" | undefined) => {
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS, from: { conversationId: "mate-thread" } }, OTHER);
  w.quiet();
  newTask(w, "backend", "Signups export");
  w.start("backend");
  w.tool("backend", {
    tool: "report",
    input: {
      status: "blocked",
      summary: "The api needs its database.",
      question: "Give my copy a DATABASE_URL so I can start the api.",
      ...(needs === undefined ? {} : { needs }),
    },
  });
  w.end("backend");
};

/** What the crew sent the Mate's conversation, by its card's kind. */
const toMateCards = (w: CrewWorld) =>
  w.effects.flatMap((effect) =>
    effect.payload.kind === "crew.deliver" &&
    effect.payload.conversationId === "mate-thread" &&
    effect.payload.command._tag === "Send"
      ? [effect.payload.command.card?.kind ?? "message"]
      : [],
  );

/** The pictures each turn of a crewmate's carried, by name; `null`: the Mate's own turns. */
const shownTo = (w: CrewWorld, handle: string | null) =>
  w.delivered.flatMap(({ handle: to, command }) =>
    to === handle && command._tag === "Send"
      ? [(command.attachments ?? []).map(({ name }) => name)]
      : [],
  );
const picture = (name: string) => ({
  type: "image" as const,
  id: `picture-${name}`,
  name,
  mimeType: "image/png",
  sizeBytes: 1,
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | const shown = [...attachments, ...(reviewed?.task.report?.pictures ?? [])]; → const shown = attachments;
it("CD-PICTURES: What a builder shows with its report its reviewer sees with the piece, and the lead sees it beside what the reviewer found; what the Mate shows with its answer the builder sees; breaks: a look is judged from words, or from test pictures made a second time", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  w.press({ _tag: "start", ...LEAD_LANDS, from: { conversationId: "mate-thread" } }, OTHER);
  w.quiet();
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [
      { owner: "backend", title: "Build it", brief: "Build it." },
      { owner: "reviewer", title: "Review it", brief: "Check it.", reviews: "Build it" },
    ],
  });
  w.end("lead");
  w.start("backend");
  w.tool("backend", {
    tool: "report",
    input: { status: "blocked", summary: "Which blue?", question: "Which blue?", needs: "mate" },
    shown: [picture("ours.png")],
  });
  w.end("backend");
  w.checkpoint("backend");
  w.tell({
    _tag: "Press",
    press: { _tag: "answer", handle: "backend", taskId: w.task(1).id, text: "This one." },
    door: { refusal: null },
    shown: [picture("theirs.png")],
  });
  w.run("backend");
  w.tool("backend", {
    tool: "report",
    input: { status: "done", summary: "Done." },
    shown: [picture("built.png")],
  });
  w.end("backend");
  w.checkpoint("backend");
  w.mergeAndCheck("backend");
  w.run("reviewer");
  w.tool("reviewer", {
    tool: "review",
    input: { task: 1, verdict: "reject", note: "The edge is cut." },
  });
  w.tool("reviewer", {
    tool: "report",
    input: { status: "done", summary: "Rejected." },
    shown: [picture("edge.png")],
  });
  w.end("reviewer");
  expect({
    mate: shownTo(w, null).at(-1),
    backend: shownTo(w, "backend"),
    reviewer: shownTo(w, "reviewer"),
    lead: shownTo(w, "lead").at(-1),
  }).toEqual({
    mate: ["ours.png"],
    backend: [[], ["theirs.png"]],
    reviewer: [["built.png"]],
    lead: ["built.png", "edge.png"],
  });
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | if (input.needs === "mate" && mateAskable(b.state, open)) { → if (input.needs !== "mate" && mateAskable(b.state, open)) {
it("CD-MATEASK: A builder's question about what its copy lacks of the platform goes to the Mate's conversation as a turn there, never to the lead or onto Needs you, even an hour later, and its piece says it waits for the Mate; breaks: the person is asked to give a builder's copy a variable, and their answer reaches a builder that cannot set one", () => {
  const w = new CrewWorld();
  asksMateFor(w, "mate");
  w.advance(60 * 60_000);
  w.tell({ _tag: "Gauge", login: "claudeAgent", windows: [{ percent: 10, resetsAt: null }] });
  const snapshot = crewSnapshotOf(w.state, { ...VIEW, nowMs: w.now });
  expect([
    toMateCards(w),
    w.turns("lead").includes("question"),
    snapshot.attention.map((row) => row.kind),
    snapshot.board.tasks.map((task) => [task.state, task.waitsFor]),
  ]).toEqual([["question"], false, [], [["blocked", "mate"]]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | const asking = open.state === "blocked" ? open.report : null; → const asking = open.state === "working" ? open.report : null;
it("CD-PROGRESSASKS: A builder that waits for an answer and reports progress on the rest keeps its question asked, of the Mate it asked; breaks: the piece stays blocked with no question left, and nobody is asked anything", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS, from: { conversationId: "mate-thread" } }, OTHER);
  w.quiet();
  newTask(w, "backend", "Signups export");
  w.start("backend");
  const question = "Give my copy a DATABASE_URL.";
  w.tool("backend", {
    tool: "report",
    input: { status: "blocked", summary: "No database.", question, needs: "mate" },
  });
  w.tool("backend", {
    tool: "report",
    input: { status: "progress", summary: "The routes are in." },
  });
  const { state, report } = w.task(1);
  expect([state, report?.question, report?.needs, report?.summary]).toEqual([
    "blocked",
    question,
    "mate",
    "The routes are in.",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | set: { tells: { count, unheard: newer === 0 ? [] : unheard.slice(-newer) } }, → set: { tells: { count, unheard } },
it("CD-TELLLEAD: What a crewmate marks for the lead in a progress report starts a turn of the lead's once, with every such word not heard yet, while a plain progress report wakes nobody; breaks: a reviewer finds that the app cannot be used, says so, and nobody hears of it until its long piece ends", () => {
  const w = underReview();
  const says = (summary: string, tellLead?: boolean) =>
    w.tool("reviewer", {
      tool: "report",
      input: { status: "progress", summary, ...(tellLead === undefined ? {} : { tellLead }) },
    });
  const turnsAfterLead = () => {
    const before = leadTurnWords(w).length;
    w.end("lead");
    w.advance(LEAD_WAKE_SPACING_MS);
    for (const wake of w.armed("lead-wake")) w.fire("lead-wake", wake.key);
    return leadTurnWords(w).length - before;
  };
  w.run("lead");
  says("The menu is read.");
  const plain = turnsAfterLead();
  says("The door never opens.", true);
  const first = leadTurnWords(w).at(-1) ?? "";
  w.run("lead");
  says("The stairs lead nowhere.", true);
  says("The lamp is out.", true);
  const later = turnsAfterLead();
  const both = leadTurnWords(w).at(-1) ?? "";
  w.run("lead");
  expect([
    plain,
    first.includes("The door never opens."),
    later,
    both.includes("The stairs lead nowhere.") && both.includes("The lamp is out."),
    both.includes("The door never opens."),
    turnsAfterLead(),
  ]).toEqual([0, true, 1, true, false, 0]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | asked?.state === "blocked" && → asked?.state === "working" &&
it("CD-MATEFORWARD: The lead passes a builder's question about its copy to the Mate with needs mate: the Mate's conversation gets it, the person is not asked, and the lead's own reply does not answer it; breaks: a lead that knows only the Mate can set a variable still puts the question to the person", () => {
  const w = new CrewWorld();
  asksMateFor(w, undefined);
  // Its first wake is its plan's; the question's comes after the wakes' spacing.
  w.run("lead");
  w.end("lead");
  w.advance(LEAD_WAKE_SPACING_MS + 1);
  w.tell({ _tag: "Gauge", login: "claudeAgent", windows: [{ percent: 10, resetsAt: null }] });
  w.run("lead");
  w.tool("lead", {
    tool: "report",
    input: {
      status: "blocked",
      summary: "Only the Mate can give the copy its database.",
      question: "Give the backend's copy a DATABASE_URL.",
      needs: "mate",
    },
  });
  w.says("lead", "Passed to the Mate.");
  w.end("lead");
  const snapshot = crewSnapshotOf(w.state, { ...VIEW, nowMs: w.now });
  expect([
    toMateCards(w),
    snapshot.attention.map((row) => row.kind),
    w.task(1).state,
    w.turns("backend"),
  ]).toEqual([["question"], [], "blocked", ["task"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | wake?.kind !== "question" && → wake?.kind === "question" &&
it("CD-LEADASKSMATE: The lead's own question of the platform, with needs mate, goes to the Mate's conversation as a turn there and never onto Needs you; breaks: a lead asks its Mate whether a redeploy is safe, and the person is asked instead", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS, from: { conversationId: "mate-thread" } }, OTHER);
  w.quiet();
  newTask(w, "backend", "Signups export");
  w.run("lead");
  w.tool("lead", {
    tool: "report",
    input: {
      status: "blocked",
      summary: "A redeploy would stop the builders.",
      question: "Do the builders' copies survive a redeploy?",
      needs: "mate",
    },
  });
  w.end("lead");
  const snapshot = crewSnapshotOf(w.state, { ...VIEW, nowMs: w.now });
  expect([toMateCards(w), snapshot.attention.map((row) => row.kind)]).toEqual([["question"], []]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | if (input.needs === undefined && wake?.kind !== "question") return replyError(b, SAY_WHO_FOR); → void 0;
it("CD-LEADSAYSWHO: A question of the lead's own that names nobody it is for is asked of nobody, and the lead is told to say who gives it; breaks: a lead asks its Mate by name for the crew's Draft, and the question stands on the person's card", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS, from: { conversationId: "mate-thread" } }, OTHER);
  w.quiet();
  w.run("lead");
  w.tool("lead", {
    tool: "report",
    input: {
      status: "blocked",
      summary: "The plan waits for the Draft.",
      question: "Yuki, please confirm the crew's one new Draft.",
    },
  });
  w.end("lead");
  const snapshot = crewSnapshotOf(w.state, { ...VIEW, nowMs: w.now });
  expect([toMateCards(w), snapshot.attention.filter((row) => row.kind === "question")]).toEqual([
    [],
    [],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | const { run } = b.state; → const run = runOn(b.state) ?? null;
it("CD-LEADASKSAFTER: A question of the platform a lead asks its Mate once its run has finished still goes to the Mate's conversation, never onto Needs you; breaks: a lead answering a late message asks whether its crew's copies went back, and the person is asked for days after the run ended", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS, from: { conversationId: "mate-thread" } }, OTHER);
  w.quiet();
  w.press({ _tag: "finish", runId: w.state.run!.id }, OTHER);
  w.quiet();
  expect(w.state.run?.state).toBe("finished");
  w.run("lead");
  w.tool("lead", {
    tool: "report",
    input: {
      status: "blocked",
      summary: "One more piece came up.",
      question: "Is this run closed, with its copies returned?",
      needs: "mate",
    },
  });
  w.end("lead");
  const snapshot = crewSnapshotOf(w.state, { ...VIEW, nowMs: w.now });
  expect([toMateCards(w).at(-1), snapshot.attention.map((row) => row.kind)]).toEqual([
    "question",
    [],
  ]);
});

/** The lead plans pieces for its writer, as the live check's crew did; the person accepts them. */
const planned = (w: CrewWorld, ...titles: ReadonlyArray<string>) => {
  w.tool("lead", {
    tool: "propose",
    plan: titles.map((title) => ({ owner: "backend", title, brief: `${title}.` })),
  });
  const [first, ...rest] = Object.values(w.state.tasks)
    .filter((task) => task.state === "proposed")
    .map((task) => task.id);
  w.press({ _tag: "planAccept", taskIds: [first!, ...rest] });
};

/**
 * A run of a led crew that asks first, whose pieces the person accepts: its lead, woken by the
 * start to plan, plans them in that turn and reviews nothing.
 */
const personAccepts = (...titles: ReadonlyArray<string>) => {
  const w = new CrewWorld();
  w.apply({ ...home(lead(), writer("backend")), leadAsksFirst: true });
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  w.quiet();
  w.run("lead");
  planned(w, ...titles);
  // Its plan took the lead longer than the engine's wakes stand apart.
  w.advance(LEAD_WAKE_SPACING_MS);
  w.end("lead");
  return w;
};

/** The writer's next piece built and accepted by the person: it lands. */
const builtAndLanded = (w: CrewWorld, number: number) => {
  w.quiet();
  w.start("backend");
  finish(w, "backend");
  landIt(w, number);
};

/** Some time passes and the crew takes an input: whatever waited on the lead's spacing may go. */
const later = (w: CrewWorld) => {
  w.advance(LEAD_WAKE_SPACING_MS + 1);
  w.tell({ _tag: "Gauge", login: "claudeAgent", windows: [{ percent: 10, resetsAt: null }] });
};

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |   if (pieces.some((piece) => piece.kind !== "landed" && piece.kind !== "read-only")) { →   if (pieces.every((piece) => piece.kind !== "landed" && piece.kind !== "read-only")) {
it("CD176: A run whose pieces the person accepts wakes its free lead to finish it once every piece it planned has landed, and not while a piece is still to be built; breaks: after its last piece lands the run stays on forever and the Mate never opens its Draft", () => {
  const w = personAccepts("HUD", "Score");
  builtAndLanded(w, 1);
  later(w);
  const open = w.turns("lead").length;
  builtAndLanded(w, 2);
  expect([open, w.turns("lead").length, w.state.lead.serving?.kind]).toEqual([1, 2, "finish"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.step.ts |   if (moved.to !== "discarded" && CREW_FINISHED_TASK_STATES.has(moved.to)) countLeadWakesAfresh(b); →   if (moved.to === "discarded") countLeadWakesAfresh(b);
it("CD-WAKESAFRESH: A lead's wakes are capped only in a row, counted again from each piece done and from each word of a person's to it: a long run still wakes its lead for what comes back next, and one going round in circles does not; breaks: after thirty wakes a healthy run's finished pieces wait for a lead nobody wakes and the whole crew stands still", () => {
  const spent = (w: CrewWorld) => {
    w.state = { ...w.state, run: { ...w.state.run!, leadWakes: 30 } };
  };
  const landing = personAccepts("HUD", "Score");
  builtAndLanded(landing, 1);
  spent(landing);
  builtAndLanded(landing, 2);
  later(landing);
  const told = leadLeavesQuestion();
  spent(told);
  later(told);
  const silent = told.turns("lead").length;
  told.press({ _tag: "message", handle: "lead", text: "Go on.", attachments: [] });
  told.run("lead");
  told.end("lead");
  later(told);
  expect([landing.state.lead.serving?.kind, silent, told.state.lead.serving?.kind]).toEqual([
    "finish",
    1,
    "still",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |     used: fullestUsage(state)?.percent ?? null, →     used: null,
it("CD-FINISHROOM: The lead's wake once everything planned has landed says how much of its logins' usage the crew has used and where its run stops; breaks: a lead finishes a brief it fell short of with most of the run's room unused", () => {
  const w = personAccepts("HUD");
  w.tell({ _tag: "Gauge", login: "claudeAgent", windows: [{ percent: 8, resetsAt: null }] });
  builtAndLanded(w, 1);
  expect([
    w.state.lead.serving?.kind,
    leadTurnWords(w)
      .at(-1)
      ?.includes("The crew has used 8% of its logins' usage; the run has no usage stop."),
  ]).toEqual(["finish", true]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts |       fullest === null || reading.percent > fullest.percent ? reading : fullest, →       fullest ?? reading,
it("CD-USAGELOGIN: A run's usage figure is that of its fullest login and says whose it is; breaks: with crewmates on two plans the person reads that one is nearly at its stop and cannot tell which", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), { ...writer("backend"), login: "codex" }));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.tell({ _tag: "Gauge", login: "claudeAgent", windows: [{ percent: 61, resetsAt: null }] });
  w.tell({ _tag: "Gauge", login: "codex", windows: [{ percent: 71, resetsAt: null }] });
  const { run } = crewSnapshotOf(w.state, { ...VIEW, nowMs: w.now });
  expect([run?.usagePercent, run?.usageLogin]).toEqual([71, "codex"]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts |     if (kind === "writer" && owners.size > 0 && !owners.has(handle)) return []; →
it("CD-USAGEINRUN: A run's usage figure leaves out the plan of a crewmate it has no piece for; breaks: a crew working on one plan shows another, nearly used up, as what it has left", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), { ...writer("frontend"), login: "codex" }));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.tell({ _tag: "Gauge", login: "claudeAgent", windows: [{ percent: 61, resetsAt: null }] });
  w.tell({ _tag: "Gauge", login: "codex", windows: [{ percent: 71, resetsAt: null }] });
  newTask(w, "backend", "Count the entries");
  const { run } = crewSnapshotOf(w.state, { ...VIEW, nowMs: w.now });
  expect([run?.usagePercent, run?.usageLogin]).toEqual([61, "claudeAgent"]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts |       if (stopWithLead(state, task)) return undefined; →       if (!stopWithLead(state, task)) return undefined;
it("CD-LEADSTOPS: A piece of a led run that stops goes to its lead first, with why and the last lines its check printed, and is not on the person's Needs you while the lead has it; once the lead's turn for it ends with the piece still stopped, the person is asked; breaks: every stopped piece waits on the person while its lead could have tried it again", () => {
  const w = personAccepts("HUD");
  w.quiet();
  w.start("backend");
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  w.end("backend");
  w.checkpoint("backend");
  w.settle("crew.mergeIn", "backend", { _tag: "merged", head: "h".repeat(40) });
  w.settle("crew.check", "backend", { _tag: "killed", signal: 9, tail: "building hud\n" });
  later(w);
  const needs = () => crewNeedsYou(w.state, w.now).map((row) => row.kind);
  const held = needs();
  const card = leadTurnWords(w).at(-1) ?? "";
  w.run("lead");
  w.end("lead");
  const asked = needs();
  // The stopped piece changes without moving: the same stop, the lead not woken for it again.
  const leadTurns = w.turns("lead").length;
  w.press({ _tag: "taskEdit", taskId: w.task(1).id, title: "HUD bar" });
  later(w);
  expect([
    w.task(1).state,
    held,
    card.includes("crew_retry with piece 1"),
    card.includes("building hud\nEnded by signal 9 (SIGKILL)."),
    asked,
    [w.task(1).title, w.turns("lead").length - leadTurns, needs()],
  ]).toEqual(["parked", [], true, true, ["parked"], ["HUD bar", 0, ["parked"]]]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts |   task.runId !== null && task.runId === runOn(state)?.id; →   task.runId !== null && task.runId === runningRun(state)?.id;
it("CD-PAUSEDSTOP: A piece that stopped in a run the person paused stays its lead's: nothing of it is on the person's Needs you while the run is paused, and the lead is woken for it as the run resumes; breaks: pausing a crew asks its person about every stopped piece, and the ask vanishes again as they resume", () => {
  const w = personAccepts("HUD");
  w.quiet();
  w.start("backend");
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  w.end("backend");
  w.checkpoint("backend");
  w.settle("crew.mergeIn", "backend", { _tag: "merged", head: "h".repeat(40) });
  w.settle("crew.check", "backend", { _tag: "killed", signal: 9, tail: "building hud\n" });
  w.press({ _tag: "pause", runId: w.state.run!.id });
  w.quiet();
  later(w);
  const paused = [w.task(1).state, crewNeedsYou(w.state, w.now).map((row) => row.kind)];
  w.press({ _tag: "resume", runId: w.state.run!.id });
  expect([paused, w.state.lead.serving?.kind, crewNeedsYou(w.state, w.now)]).toEqual([
    ["parked", []],
    "stopped",
    [],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |     key: `finish:${run.id}:${pieces.length}`, →     key: `finish:${run.id}`,
it("CD177: A lead that ended its finish turn without finishing is not woken for that moment again, and is woken again once more work it planned has landed; breaks: the lead is woken every two minutes while it holds the run open, or never again after its plan grew", () => {
  const w = personAccepts("HUD");
  builtAndLanded(w, 1);
  w.run("lead");
  planned(w, "Score");
  w.end("lead");
  later(w);
  const planning = w.turns("lead").length;
  builtAndLanded(w, 2);
  later(w);
  expect([planning, w.turns("lead").length]).toEqual([2, 3]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |     allLanded(state)?.key, →     undefined,
it("CD178: The lead's wake to finish a run whose work all landed is never sent while the run is paused, comes again when it resumes, and again after a restart while the run still waits for its finish; breaks: a restart leaves a finished crew's run on forever", () => {
  const w = personAccepts("HUD");
  builtAndLanded(w, 1);
  w.run("lead");
  w.press({ _tag: "pause", runId: w.state.run!.id });
  w.quiet();
  w.end("lead", { kind: "stopped", by: PERSON });
  later(w);
  const paused = w.turns("lead").length;
  w.press({ _tag: "resume", runId: w.state.run!.id });
  const resumed = w.turns("lead").length;
  w.run("lead");
  w.end("lead");
  restarted(w);
  later(w);
  expect([paused, resumed, w.turns("lead").length]).toEqual([2, 3, 4]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |   if (!isFree(state, lead.handle)) return undefined; →   if (isFree(state, lead.handle)) return undefined;
it("CD-FINISHLEFT: A run whose work all landed and whose lead ended its finish turn without finishing waits on the person: Needs you holds one row on the lead with its last words, while nothing else of the crew does; breaks: a lead whose finish was refused goes quiet and the run hangs with nothing on Needs you until someone stops it", () => {
  const w = personAccepts("HUD");
  builtAndLanded(w, 1);
  w.run("lead");
  const finishing = crewNeedsYou(w.state, w.now);
  const lastWords = "I could not finish: the landed branch head moved.";
  w.says("lead", lastWords);
  w.end("lead");
  expect([
    finishing,
    crewNeedsYou(w.state, w.now).map(({ kind, handle, text }) => ({ kind, handle, text })),
  ]).toEqual([[], [{ kind: "finish-left", handle: "lead", text: lastWords }]]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts |       ...(unfinished?.run.finishRefused === true ? { unverified: true as const } : {}), →       ...{},
it("CD-FINISHMOVED: A lead's finish whose read of the branch heads no longer finds what the run landed is refused, and the run waits on the person with a row that says no finish verifies it, so the person stops it and keeps what landed; breaks: the card offers the person a Finish the crew refuses the same way", () => {
  const w = personAccepts("HUD");
  builtAndLanded(w, 1);
  w.run("lead");
  const runId = w.state.run!.id;
  w.tell({
    _tag: "Tool",
    handle: "lead",
    runId: null,
    call: { tool: "finish", summary: "Every Done when line is met." },
    finishRead: { runId, integrations: [] },
  });
  const refused = w.reply()?.isError;
  w.end("lead");
  expect([
    refused,
    w.state.run?.state,
    crewNeedsYou(w.state, w.now).map(({ kind, unverified }) => ({ kind, unverified })),
  ]).toEqual([true, "running", [{ kind: "finish-left", unverified: true }]]);
});

/** The lead's last words in the live run that sat on: its own piece refused, its read declined. */
const COULD_NOT =
  "I couldn't verify the README's first heading because the read-only command was denied.";

/**
 * A new crew's first run, started from its card on a goal, whose lead plans nothing in its turn:
 * the piece it gives itself is refused, and it ends saying why (the live run's shape).
 */
const plansNothing = () => {
  const w = new CrewWorld();
  const definition = home(lead(), writer("backend"));
  w.press({ _tag: "apply", start: { options: OPTIONS } }, OTHER, definition);
  w.quiet();
  w.settle("crew.lane.create", "backend", { _tag: "ready" });
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "lead", title: "Read the README", brief: "Read the root README." }],
  });
  const refused = w.reply()?.isError;
  w.says("lead", COULD_NOT);
  w.end("lead");
  return { w, refused };
};

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (membersInOrder(state).some((member) => !isFree(state, member.handle))) return undefined; → if (membersInOrder(state).some((member) => isFree(state, member.handle))) return undefined;
it("CD-PLANWAKE: A running run whose lead ends its turn with no piece planned, nobody at work and nothing waiting on the person wakes the lead once more, to plan the run or finish it; breaks: the run says Planning forever while nothing happens and nobody is told", () => {
  const { w, refused } = plansNothing();
  expect([refused, w.turns("lead"), w.state.lead.serving?.kind]).toEqual([
    true,
    ["goal", "message"],
    "plan",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts |   const again = broke && b.state.lead.broke === true; →   const again = false;
it("CD-LEADBROKE: A run whose lead's turn breaks off twice in a row stops with the agent's own reason, and goes on with the person's Resume; breaks: the run says Planning for an hour while every turn of its lead fails to start and nobody is told", () => {
  const w = new CrewWorld();
  w.press({ _tag: "apply", start: { options: OPTIONS } }, OTHER, home(lead(), writer("backend")));
  w.quiet();
  w.settle("crew.lane.create", "backend", { _tag: "ready" });
  const cannotStart = { kind: "failed", reason: "bwrap: Can't create file", next: null } as const;
  const standing = () => [w.state.run?.state, w.state.run?.reason, w.state.run?.reasonDetail];
  w.start("lead");
  w.end("lead", cannotStart);
  const once = standing();
  later(w);
  w.start("lead");
  w.end("lead", cannotStart);
  const twice = standing();
  const turns = w.turns("lead").length;
  w.press({ _tag: "resume", runId: w.state.run!.id });
  expect([once, twice, standing()[0], w.turns("lead").length > turns]).toEqual([
    ["running", null, null],
    ["paused", "refused", "bwrap: Can't create file"],
    "running",
    true,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | text: note === "" ? null : note, → text: null,
it("CD-PLANNEDNOTHING: A lead woken to plan its run that again ends its turn with nothing planned is not woken for it again: the run waits on the person, whose Needs you holds one row on the lead with its last words, until the person's words to the lead start its next turn; breaks: the run sits on with nothing happening and the person never sees why", () => {
  const { w } = plansNothing();
  w.run("lead");
  w.says("lead", COULD_NOT);
  w.end("lead");
  later(w);
  const needs = crewNeedsYou(w.state, w.now).map(({ kind, handle, text }) => ({
    kind,
    handle,
    text,
  }));
  w.press({ _tag: "answer", handle: "lead", taskId: null, text: "Plan it for the backend." });
  expect([w.turns("lead").length, needs, crewNeedsYou(w.state, w.now)]).toEqual([
    3,
    [{ kind: "nothing-planned", handle: "lead", text: COULD_NOT }],
    [],
  ]);
});

/** A reviewer's question in the live runs that stood: its lead read it and said nothing. */
const UNASKED = "May I review the count without the live app?";

/**
 * A running run whose reviewer asks its lead a question, and whose lead ends its turn for it with
 * no answer: the piece stays blocked, nobody else is at work, and nobody asked the person.
 */
const leadLeavesQuestion = () => {
  const w = new CrewWorld();
  w.apply(home(lead(), reader("reviewer")));
  newTask(w, "reviewer", "Review the count");
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  w.quiet();
  w.run("reviewer");
  asks(w, "reviewer", UNASKED);
  w.end("reviewer");
  w.run("lead");
  w.end("lead");
  return w;
};

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |   if (waitsOnMate(state)) return undefined; →   if (!waitsOnMate(state)) return undefined;
it("CD-STILLWAKE: A running run with a piece not finished, nobody at work, nothing under way and nothing waiting on the person or the Mate wakes its lead once its wakes' spacing allows, with each unfinished piece and where it stands; breaks: a builder's question the lead left unanswered holds the run forever while every surface says it runs and nobody is told", () => {
  const w = leadLeavesQuestion();
  const before = [w.turns("lead"), crewNeedsYou(w.state, w.now)];
  later(w);
  expect([
    before,
    w.turns("lead"),
    w.state.lead.serving?.kind,
    leadTurnWords(w).at(-1)?.includes(`Piece 1 “Review the count” (@reviewer): asks: ${UNASKED}`),
  ]).toEqual([[["question"], []], ["question", "message"], "still", true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |       member.kind === "lead" || member.lastEnd === null ? [] : [member.lastEnd.at], →       member.lastEnd === null ? [] : [member.lastEnd.at],
it("CD-STILLASKS: A lead woken for a run that stands still, whose turn ends with nothing moved, is not woken for it again: the person's Needs you holds one row on the lead with its last words, until the person's words start the lead's next turn; breaks: the lead is woken every two minutes to say nothing can move, thirty times, and the person never learns the run stands", () => {
  const w = leadLeavesQuestion();
  later(w);
  w.run("lead");
  w.says("lead", "Only the person can say whether the live app is needed.");
  w.end("lead");
  later(w);
  const needs = crewNeedsYou(w.state, w.now).map(({ kind, handle, text }) => ({
    kind,
    handle,
    text,
  }));
  w.press({ _tag: "answer", handle: "lead", taskId: null, text: "Tell the reviewer to go on." });
  expect([w.turns("lead"), needs, crewNeedsYou(w.state, w.now)]).toEqual([
    ["question", "message", "message"],
    [
      {
        kind: "stands-still",
        handle: "lead",
        text: "Only the person can say whether the live app is needed.",
      },
    ],
    [],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |   return { kind: "still", key: `still:${run.id}:${moved}`, open }; →   return { kind: "still", key: `still:${run.id}`, open };
it("CD-STILLAGAIN: A run that moved after its lead was woken for standing still, and stands still again, wakes its lead again; breaks: once a run stood still a second stand is never told to the lead, and the person is asked what the lead could have moved", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), reader("reviewer"), reader("checker")));
  newTask(w, "reviewer", "Review the count");
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  w.quiet();
  const leftUnanswered = (handle: string) => {
    w.run(handle);
    asks(w, handle, UNASKED);
    w.end(handle);
    later(w);
    w.run("lead");
    w.end("lead");
    later(w);
  };
  leftUnanswered("reviewer");
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [
      { owner: "checker", title: "Check the totals", brief: "Check the totals.", reviews: "none" },
    ],
  });
  w.end("lead");
  leftUnanswered("checker");
  expect([w.turns("lead"), crewNeedsYou(w.state, w.now)]).toEqual([
    ["question", "message", "question", "message"],
    [],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |   if (membersInOrder(state).some((member) => !isFree(state, member.handle))) return undefined; →   if (membersInOrder(state).some((member) => member.active !== null)) return undefined;
it("CD-STILLBETWEEN: A run between two turns, one ended and the next sent but not started yet, never stands still: its lead is not woken for it and nobody is asked; breaks: every answer the lead gives wakes it again to say nobody works, and the person is asked about a crew at work", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), reader("reviewer")));
  newTask(w, "reviewer", "Review the count");
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  w.quiet();
  w.run("reviewer");
  asks(w, "reviewer", UNASKED);
  w.end("reviewer");
  w.run("lead");
  w.says("lead", "Go on without the live app.");
  w.end("lead");
  w.settleAll("crew.deliver", (command) => command._tag === "Send", {});
  later(w);
  expect([w.turns("lead"), w.turns("reviewer"), crewNeedsYou(w.state, w.now)]).toEqual([
    ["question"],
    ["task", "answer"],
    [],
  ]);
});

// witness: apps/server/src/zerops/crew/crewVersions.ts | : old.kind !== member.kind → : old.kind === member.kind
it("CD-SAVEWHAT: A save refused because a crewmate needs a fresh conversation names that crewmate and the one thing that changed, its login, its role or its service, and a start refused while the crew works says so; breaks: a person is told three things that may have changed and none that did", () => {
  const why = (now: CrewMemberSpec, running = false) => {
    const w = new CrewWorld();
    w.apply(home(lead(), writer("backend")));
    if (running) w.press({ _tag: "start", ...OPTIONS }, OTHER);
    const saved = w.press({ _tag: "briefSave", apply: "nextTurn" }, OTHER, home(lead(), now));
    return saved._tag === "Reject" ? saved.rejection.about : saved._tag;
  };
  const crewmate = writer("backend").displayName;
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  const again = w.press({ _tag: "start", ...OPTIONS }, OTHER);
  expect({
    login: why(writer("backend", { login: "codex" }), true),
    kind: why(reader("backend")),
    service: why(writer("backend", { host: "otherdev" })),
    again: again._tag === "Reject" ? again.rejection.about : again._tag,
  }).toEqual({
    login: { what: "login", crewmate },
    kind: { what: "kind", crewmate },
    service: { what: "service", crewmate },
    again: { what: "at-work" },
  });
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (nobodyTakesPieces(b.state)) throw new Rejected("invalid-definition", NOBODY_TAKES_PIECES); → if (b.state.order.length === 0) throw new Rejected("invalid-definition", NOBODY_TAKES_PIECES);
it("CD-LEADALONE: A crew with nobody but its lead starts no run, from its Start or from the card that sets it up, and its setup is refused saying the lead needs a crewmate to do the work; breaks: a lead-only crew starts a run its lead can never hand a piece to", () => {
  const w = new CrewWorld();
  const created = w.press({ _tag: "apply", start: { options: OPTIONS } }, OTHER, home(lead()));
  const applied = w.state.applied;
  w.apply(home(lead()));
  const started = w.press({ _tag: "start", ...OPTIONS }, OTHER);
  expect([
    created._tag === "Reject" ? created.rejection.reason : created._tag,
    applied,
    started._tag === "Reject" ? started.rejection.reason : started._tag,
    w.state.run,
  ]).toEqual(["invalid-definition", null, "invalid-definition", null]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (run !== undefined && nobodyTakesPieces(b.state)) stopRun(b, run.id); → if (run !== undefined && b.state.order.length === 0) stopRun(b, run.id);
it("CD-LEFTALONE: A run on stops when its crew is left with nobody but its lead; breaks: the lead's run goes on with nobody to take a piece and nothing can move it", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), reader("reviewer")));
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  w.press({ _tag: "removeCrewmate", handle: "reviewer", discardUnlanded: false });
  expect(w.state.run?.state).toBe("stopped");
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | review: task.review?.verdict === "accept" ? null : task.review → review: task.review
it("CD16: A task back from rework is reviewed afresh, its earlier accept gone", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  newTask(w, "backend", "First");
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.start("backend");
  finish(w, "backend");
  w.run("lead");
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
  w.end("lead");
  w.settle("crew.land", "backend", { _tag: "head-moved" });
  w.settle("crew.mergeIn", "backend", {
    _tag: "conflict",
    head: "h".repeat(40),
    paths: ["hud.ts"],
  });
  w.run("backend");
  const accept = w.task(1).review;
  w.advance(2 * 60_000);
  finish(w, "backend");
  expect([accept, w.task(1).state, w.turns("backend"), w.turns("lead")]).toEqual([
    null,
    "review",
    ["task", "resolve"],
    ["review", "review"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.land.ts | if (review.state !== "blocked" && !waitsSilently(review)) continue; → if (!waitsSilently(review)) continue;
it("CD84: A reader blocked while the task it reviews went back to its builder goes on with its review, unasked, once that task is back in review", () => {
  const w = underReview();
  // The lead's wake for #1 waits for the reader's verdict.
  w.run("lead");
  w.end("lead");
  asks(w, "reviewer", "The app does not answer. Is it running?");
  w.end("reviewer");
  for (const wake of w.armed("lead-wake")) {
    w.advance(wake.dueAt - w.now);
    w.fire("lead-wake", wake.key);
  }
  // The lead sends #1 back and passes the question on: only #1's rework answers it.
  w.run("lead");
  w.tool("lead", {
    tool: "review",
    input: { task: 1, verdict: "reject", note: "Make it answer." },
  });
  w.tool("lead", {
    tool: "report",
    input: { status: "blocked", summary: "?", question: "Resume the review once #1 is back." },
  });
  w.end("lead");
  const waiting = w.task(2).state;
  w.run("backend");
  finish(w, "backend");
  expect([waiting, w.task(1).state, w.task(2).state, w.turns("reviewer")]).toEqual([
    "blocked",
    "review",
    "working",
    ["task", "continue"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.land.ts | if (review.state !== "blocked" && !waitsSilently(review)) continue; → if (review.state !== "blocked") continue;
it("CD-REVIEWAGAIN: A reader that ended its turns with no report, waiting for the piece it reviews to come back from its builder, goes on with its review once that piece is back; breaks: the finished piece waits for the reader, the reader for the piece, the lead for the reader, and every builder behind it stands idle", () => {
  const w = underReview();
  w.run("lead");
  w.tool("lead", {
    tool: "review",
    input: { task: 1, verdict: "reject", note: "It stops at every kerb." },
  });
  w.end("lead");
  w.end("reviewer");
  w.run("reviewer");
  w.end("reviewer");
  const waiting = [w.task(1).state, w.task(2).state, ...w.turns("reviewer")];
  w.run("backend");
  finish(w, "backend");
  expect([waiting, w.task(1).state, w.turns("reviewer").at(-1)]).toEqual([
    ["working", "working", "task", "nudge"],
    "review",
    "continue",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | set: { starting: null, cantStart: { text: words, at: event.at } }, → set: { starting: null },
it("CD17: A queued task admission refuses stays queued with a Can't start row", () => {
  const w = new CrewWorld();
  w.apply(home(reader("reviewer")));
  newTask(w, "reviewer", "Read it");
  w.refuse("reviewer", "not the login's signer");
  w.advance(60_000).tell({
    _tag: "Gauge",
    login: "other",
    windows: [{ percent: 3, resetsAt: null }],
  });
  const task = w.task(1);
  expect(task.cantStart).not.toBeNull();
  expect([task.state, w.turns("reviewer").length]).toEqual(["queued", 1]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | const decides = mate === undefined && member.kind !== "lead"; → const decides = member.kind !== "lead";
it("CD-WHOANSWERED: The Mate's answer to a crewmate reads as the Mate's, to the crewmate and in its conversation, and the lead is told of a person's answer alone as the person's decision; breaks: what a Mate found out reaches the lead as a decision of the person's, and the chat says the crew answered", () => {
  const answered = (mate?: ConversationId) => {
    const w = personAccepts("Look");
    w.start("backend");
    w.tool("backend", {
      tool: "report",
      input: { status: "blocked", summary: "?", question: "Which pages?", needs: "mate" },
    });
    w.end("backend");
    w.checkpoint("backend");
    w.tell(
      {
        _tag: "Press",
        press: { _tag: "answer", handle: "backend", taskId: w.task(1).id, text: "These three." },
        door: { refusal: null },
        ...(mate === undefined ? {} : { mate }),
      },
      OTHER,
    );
    const sent = w.delivered.findLast(
      (entry) => entry.handle === "backend" && entry.command._tag === "Send",
    )?.command;
    const card = sent?._tag === "Send" ? sent.card : undefined;
    return [
      card?.why,
      card?.links,
      sent?._tag === "Send" && sent.text.includes("answer from your Mate"),
      w.state.lead.heard.map((heard) => heard.answer),
    ];
  };
  const mate = ConversationId.make("mate-chat");
  expect([answered(mate), answered()]).toEqual([
    ["These three.", [{ kind: "conversation", conversationId: mate }], true, []],
    ["These three.", [], false, ["These three."]],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (run?.state === "paused" && run.reason === "refused") → if (false)
it("CD-REFUSALANSWERED: A run paused because a login refused a piece's start goes on, and that piece itself starts, once its person answers the refusal: moves the crewmate to another login, tries again on the piece or in the crewmate's chat, or signs the login in; a run the person paused stays paused; breaks: the crewmate works again while its piece reads that it couldn't start and the crew stands", () => {
  // Its builder's copy stands at the run's code before its first turn is sent.
  const copyStands = (w: CrewWorld) => {
    w.quiet();
    if (w.pending("crew.lane.reset", "backend") !== undefined)
      w.settle("crew.lane.reset", "backend", { _tag: "ready", resetTo: null });
  };
  const refused = () => {
    const w = personAccepts("Look");
    copyStands(w);
    w.refuse("backend", "Claude Code is not signed in.");
    w.quiet();
    return w;
  };
  const after = (answer: (w: CrewWorld) => void) => {
    const w = refused();
    const before = w.turns("backend").length;
    answer(w);
    copyStands(w);
    return [
      w.state.run?.state,
      w.task(1).cantStart,
      w.turns("backend").slice(before),
      Object.keys(w.state.tasks).length,
    ];
  };
  const stands = refused();
  expect([stands.state.run?.state, stands.task(1).cantStart?.text]).toEqual([
    "paused",
    "Claude Code is not signed in.",
  ]);
  const goesOn = ["running", null, ["task"], 1];
  expect({
    moved: after((w) =>
      w.press(
        { _tag: "jobSave", handle: "backend", apply: "fresh" },
        OTHER,
        home(lead(), writer("backend", { login: "codex" })),
      ),
    ),
    saidInChat: after((w) =>
      w.press({ _tag: "message", handle: "backend", text: "Try again.", attachments: [] }, OTHER),
    ),
    triedAgain: after((w) => w.press({ _tag: "taskRetry", taskId: w.task(1).id }, OTHER)),
    signedIn: after((w) => w.tell({ _tag: "LoginsChanged", logins: ["claudeAgent"] })),
  }).toEqual({ moved: goesOn, saidInChat: goesOn, triedAgain: goesOn, signedIn: goesOn });
  const own = personAccepts("Look");
  own.press({ _tag: "pause", runId: own.state.run!.id }, OTHER);
  own.tell({ _tag: "LoginsChanged", logins: ["claudeAgent"] });
  expect(own.state.run?.state).toBe("paused");
});

// witness: apps/server/src/zerops/crew/engine/decide.step.ts | if (copyBusy(b.state, handle)) throw wrongState(busyWords(handle)); → if (copyBusy(b.state, handle) && !Object.values(b.state.effects).some((effect) => effect.handle === handle && effect.kind === "crew.check")) throw wrongState(busyWords(handle));
it("CD18: A discard while the check runs is refused as busy, and the check is not undone", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  newTask(w, "backend", "First");
  w.start("backend");
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  w.end("backend");
  w.checkpoint("backend");
  w.settle("crew.mergeIn", "backend", { _tag: "merged", head: "h".repeat(40) });
  w.press({ _tag: "discard", taskId: w.task(1).id });
  const refused = w.rejection();
  w.settle("crew.check", "backend", { _tag: "passed", tail: "ok" });
  expect([refused, w.task(1).state]).toEqual(["wrong-state", "ready"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts |                   endedBySignal(checked.signal, checked.oom === true), →                   "",
it("CD-KILLEDEVIDENCE: A check a signal killed stops its piece with what the check printed before it died and the signal that ended it as its output's last line; breaks: a killed check's piece reads an empty output and nobody can tell what killed it", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  newTask(w, "backend", "First");
  w.start("backend");
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  w.end("backend");
  w.checkpoint("backend");
  w.settle("crew.mergeIn", "backend", { _tag: "merged", head: "h".repeat(40) });
  w.settle("crew.check", "backend", {
    _tag: "killed",
    signal: 9,
    tail: " RUN  v3.2.4\n ✓ src/app.test.ts (12 tests)\n",
  });
  expect([w.task(1).state, w.task(1).check?.output]).toEqual([
    "parked",
    " RUN  v3.2.4\n ✓ src/app.test.ts (12 tests)\nEnded by signal 9 (SIGKILL).",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | : `its check needs more memory than the service's ${checked.heap.serviceGb} GB`, → : "a signal killed its check",
it("CD-HEAPNAMED: A check whose Node heap ran out stops its piece naming the memory it lacked: the service's RAM where the heap followed it, else the heap's own limit, and a KILL by the kernel names the container's memory; breaks: a build too big for its service reads as killed by a signal and nobody knows to raise its RAM", () => {
  const stopped = (value: CrewEffectValues["crew.check"]) => {
    const w = new CrewWorld();
    w.apply(home(writer("backend")));
    newTask(w, "backend", "First");
    w.start("backend");
    w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
    w.end("backend");
    w.checkpoint("backend");
    w.settle("crew.mergeIn", "backend", { _tag: "merged", head: "h".repeat(40) });
    w.settle("crew.check", "backend", value);
    return [w.task(1).state, w.task(1).wait?.reason, w.task(1).check?.output];
  };
  expect([
    stopped({ _tag: "out-of-heap", heap: { limitMb: 1536, serviceGb: 2 }, tail: "building\n" }),
    stopped({ _tag: "out-of-heap", heap: null, tail: "building\n" }),
    stopped({ _tag: "killed", signal: 9, oom: true, tail: "building\n" }),
  ]).toEqual([
    [
      "parked",
      "its check needs more memory than the service's 2 GB",
      "building\nRan out of memory: Node's heap reached its limit of 1536 MB, set from the service's RAM maximum of 2 GB.",
    ],
    [
      "parked",
      "its check ran out of memory",
      "building\nRan out of memory: Node's heap reached the limit set for it.",
    ],
    [
      "parked",
      "the container ran out of memory during its check",
      "building\nEnded by signal 9 (SIGKILL): the container ran out of memory.",
    ],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/cards.ts | ...(printed === "" ? [] : ["Its check printed last:", "```", printed, "```"]), → ...[],
it("CD-RETRYTOLD: A stopped piece tried again tells its builder why it stopped and what its check printed, in the turn that starts it; breaks: the builder gets its first brief again, reports the same work done, and the same check fails", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  newTask(w, "backend", "First");
  w.start("backend");
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  w.end("backend");
  w.checkpoint("backend");
  w.settle("crew.mergeIn", "backend", { _tag: "merged", head: "h".repeat(40) });
  w.settle("crew.check", "backend", { _tag: "timed-out", tail: "building hud\n" });
  w.press({ _tag: "taskRetry", taskId: w.task(1).id });
  w.start("backend");
  const words = turnWords(w, "backend").at(-1) ?? "";
  expect([words.includes("It stopped before: "), words.includes("building hud")]).toEqual([
    true,
    true,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.step.ts | ...(moved.to === "parked" && task.check?.state === "running" ? UNFINISHED_CHECK : {}), → ...{},
it("CD-CHECKSTOPPED: A piece stopped while its check runs, its copy gone or its check killed, holds a check that did not pass; breaks: a stopped piece's snapshot says its check runs while nothing runs it", () => {
  const checking = () => {
    const w = new CrewWorld();
    w.apply(home(writer("backend")));
    newTask(w, "backend", "First");
    w.start("backend");
    w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
    w.end("backend");
    w.checkpoint("backend");
    w.settle("crew.mergeIn", "backend", { _tag: "merged", head: "h".repeat(40) });
    return w;
  };
  const gone = checking();
  gone.settle("crew.check", "backend", { _tag: "lane-missing" });
  const killed = checking();
  killed.settle("crew.check", "backend", { _tag: "killed", signal: 9, tail: "" });
  expect([
    [gone.task(1).state, gone.task(1).check?.state],
    [killed.task(1).state, killed.task(1).check?.state],
  ]).toEqual([
    ["parked", "failed"],
    ["parked", "failed"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | refusal !== null && reach.kind !== "reads" && reach.kind !== "stops" → refusal !== null && reach.kind !== "reads"
it("CD19: The crew's door lets a colleague who may run no login pause and stop a running crew, its turns interrupted, and nothing more", () => {
  const w = crew();
  w.press({ _tag: "start", ...OPTIONS });
  w.quiet();
  w.start("backend");
  const runId = w.state.run!.id;
  w.tell({ _tag: "Press", press: { _tag: "pause", runId }, door: { refusal: EVAS } }, OTHER);
  const paused = [w.state.run?.state, w.controls("backend").at(-1)];
  w.tell({ _tag: "Press", press: { _tag: "stop", runId }, door: { refusal: EVAS } }, OTHER);
  w.tell({ _tag: "Press", press: { _tag: "resume", runId }, door: { refusal: EVAS } }, OTHER);
  expect([paused, w.state.run?.state, w.rejection()]).toEqual([
    ["paused", "Stop"],
    "stopped",
    "not-allowed",
  ]);
});

const bobOnPool = writer("bob", { pool: "tinypool", host: "tinypool-1", leaseId: "lease-1" });

/** The kept copies a frame shows. */
const keptCopiesOf = (w: CrewWorld) => crewSnapshotOf(w.state, VIEW).copiesKept ?? [];

/** Bob's pool copy kept after his crew's run: giving it back was refused for work not landed. */
const keptOnPool = (...others: ReadonlyArray<CrewMemberSpec>): CrewWorld => {
  const w = new CrewWorld().apply(home(...others, bobOnPool));
  w.press({ _tag: "start", ...OPTIONS });
  w.settleAll("crew.tree.start", () => true, { kind: "already-there" });
  w.poolLends = false;
  w.press({ _tag: "stop", runId: w.state.run!.id });
  w.settle("crew.copy.release", "bob", { _tag: "unlanded-commits" });
  return w;
};

// witness: apps/server/src/zerops/crew/engine/decide.home.ts | if (old.pool != null) removeLane(b, old, false); → if (old.pool == null) removeLane(b, old, false);
it("CD20: Apply that drops a writer whose copy is on a pool's lease removes the copy as Remove from crew does, and the lease goes with it", () => {
  const w = keptOnPool(writer("ada"));
  w.apply(home());
  expect(w.pending("crew.lane.remove", "bob")?.payload).toEqual({
    kind: "crew.lane.remove",
    handle: "bob",
    discardUnlanded: false,
    host: "tinypool-1",
    lease: { id: "lease-1" },
  });
  expect(w.pending("crew.lane.remove", "ada")).toBeUndefined();
  expect(w.state.hosts["tinypool-1"]).toBeUndefined();
});

// witness: apps/server/src/zerops/crew/engine/decide.home.ts | copies.join(" ") → copies.at(-1)!
it("CD-APPLYKEPT: Apply names each copy left on a service and lists only confirmed copies as kept", () => {
  const w = new CrewWorld().apply(home(writer("backend"), writer("frontend")));
  restarted(w);
  w.settle("crew.sweep", "backend", { swept: false, copy: { _tag: "clean" } });
  w.settle("crew.sweep", "frontend", COPY_UNMOUNTED);
  w.apply(home());
  expect(w.controls("backend")).toContain("Archive");
  expect(w.pending("crew.lane.remove", "backend")).toBeUndefined();
  expect(keptCopiesOf(w)).toMatchObject([{ handle: "backend", host: "appdev", files: null }]);
  const notice = crewSnapshotOf(w.state, VIEW).lastError;
  expect(notice).toContain("@backend's copy stays on appdev");
  expect(notice).toContain("@frontend's copy may still be on appdev");
});

// witness: apps/server/src/zerops/crew/engine/decide.home.ts | discardUnfinishedTasks(b, handle); → if (old.pool != null) discardUnfinishedTasks(b, handle);
it("CD-APPLYPLAN: Apply discards a departing builder's proposals and keeps the remaining builder's proposals", () => {
  const w = new CrewWorld();
  const remaining = { ...home(lead(), writer("frontend")), leadAsksFirst: true as const };
  w.apply({ ...remaining, members: [...remaining.members, writer("backend")] });
  w.press({ _tag: "start", ...OPTIONS });
  w.quiet();
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [
      { owner: "backend", title: "Endpoint", brief: "Add the endpoint." },
      { owner: "frontend", title: "Form", brief: "Add the form." },
    ],
  });
  w.end("lead");
  expect([w.task(1).state, w.task(2).state]).toEqual(["proposed", "proposed"]);
  w.apply(remaining);
  expect([w.task(1).state, w.task(2).state]).toEqual(["discarded", "proposed"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.home.ts |       requireBetweenTurns(b, old); →       void old;
it("CD-SAVEWORKING: A save that drops a crewmate whose turn is running is refused whole, on a dev service as on a pool, and nothing changes; breaks: the save applies and the crewmate's chat, still at work, is not archived", () => {
  const w = new CrewWorld().apply(home(writer("ada"), writer("bob")));
  newTask(w, "bob", "Edit the board");
  w.start("bob");
  const working = w.state;
  w.press({ _tag: "apply" }, PERSON, home(writer("ada")));
  expect(w.rejection()).toBe("wrong-state");
  expect(w.state).toBe(working);
  expect(w.controls("bob")).not.toContain("Archive");
});

// witness: apps/server/src/zerops/crew/engine/decide.home.ts |       requireNotLanding(b, old); →       void old;
it("CD-SAVELANDING: A save that drops a crewmate whose piece is landing is refused whole, and the piece lands; breaks: the piece reads as dropped while its code goes into the Mate's tree", () => {
  const w = new CrewWorld().apply(home(writer("ada"), writer("bob")));
  newTask(w, "bob", "Edit the board");
  w.start("bob");
  finish(w, "bob");
  w.press({ _tag: "land", taskId: w.task(1).id });
  const landing = w.task(1).state;
  w.press({ _tag: "apply" }, PERSON, home(writer("ada")));
  const refused = w.rejection();
  w.settle("crew.land", "bob", LANDED);
  expect([landing, refused, w.task(1).state]).toEqual(["landing", "wrong-state", "landed"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | : [answer.unsaved?.names, answer.unsaved?.commits]; → : [undefined, undefined];
it("CD21: A copy kept at its crewmate's removal is one row naming whose it is, where, and what only it holds, and the crewmate is still removed; breaks: work nobody can reach stays on the service with no word of it", () => {
  const w = keptOnPool();
  w.press({ _tag: "removeCrewmate", handle: "bob", discardUnlanded: false });
  expect(w.pending("crew.lane.remove", "bob")?.payload).toMatchObject({
    lease: { id: "lease-1" },
  });
  w.settle("crew.lane.remove", "bob", {
    _tag: "lease-kept",
    reason: "[lease id] src/cart.ts abc123",
    copyStands: true,
    unsaved: { files: 4, names: ["uploads/", "a", "b", "c"], commits: 1 },
  });
  expect(w.state.members.bob).toBeUndefined();
  expect(w.state.lastError?.text).toBe(
    "@bob's copy on tinypool-1 stays: it holds work saved nowhere else (uploads/, a, b, 1 more, 1 commit).",
  );
  expect(keptCopiesOf(w)).toMatchObject([
    {
      handle: "bob",
      displayName: "Bob",
      host: "tinypool-1",
      files: ["uploads/", "a", "b", "c"],
      commits: 1,
    },
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | ${lease} stays: ${leaseKeptWords(removed.unsaved)}` → ${lease} stays: ${removed.reason}`
it("CD-PLAINLEASE: A copy's lease zcp could not give back at its removal says so in plain words, never zcp's own words about why; breaks: the person reads zcp's raw failure they can do nothing with", () => {
  const w = keptOnPool();
  w.press({ _tag: "removeCrewmate", handle: "bob", discardUnlanded: false });
  w.settle("crew.lane.remove", "bob", {
    _tag: "lease-kept",
    reason: "lease store: database is locked (SQLITE_BUSY)",
  });
  expect(w.state.lastError?.text).toBe(
    "@bob's copy is removed; its lease tinypool-1 stays: it couldn't be given back just now.",
  );
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | pending.host === null ? "its lease" → pending.host === undefined ? "its lease"
it("CD-NOHOSTLEASE: A crewmate removed before it had a copy on any service is told of without a service's name; breaks: the crew card reads its lease null stays", () => {
  const w = new CrewWorld().apply(home(bobOnPool));
  w.press({ _tag: "removeCrewmate", handle: "bob", discardUnlanded: false });
  w.settle("crew.lane.remove", "bob", { _tag: "lease-kept", reason: "timed out" });
  expect(w.state.lastError?.text).toBe(
    "@bob's copy is removed; its lease stays: it couldn't be given back just now.",
  );
});

/** Bob removed from his crew, his copy kept for a file nobody named; the crew applied without him. */
const keptBehind = () => {
  const w = new CrewWorld().apply(home(lead(), writer("backend"), writer("bob")));
  w.press({ _tag: "removeCrewmate", handle: "bob", discardUnlanded: false });
  w.settle("crew.lane.remove", "bob", { _tag: "unlanded-commits", commits: 2, files: ["a.ts"] });
  return w;
};

const dropShown = (w: CrewWorld): CrewCommand => {
  const copies = keptCopiesOf(w);
  expect(copies.map(({ handle }) => handle)).toEqual(["bob"]);
  const { id: row, handle, at, files, commits } = copies[0]!;
  return { _tag: "copyDrop", handle, row, at, files, commits };
};

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | if (removed._tag === "unlanded-commits") return copyKept(b, pending, removed); → if (removed._tag === "unlanded-commits") return;
it("CD-KEPTDROP: A copy kept as its builder left is dropped by its row, naming what it held, once; breaks: the copy of a builder who is gone stays on the service for good", () => {
  const w = keptBehind();
  const drop = dropShown(w);
  w.press(drop);
  const asked = w.pending("crew.lane.remove", "bob")?.payload;
  const meanwhile = keptCopiesOf(w);
  w.press(drop);
  const twice = w.rejection();
  w.settle("crew.lane.remove", "bob", { _tag: "removed" });
  w.press(drop);
  expect([asked, meanwhile, twice, keptCopiesOf(w), w.rejection()]).toEqual([
    {
      kind: "crew.lane.remove",
      handle: "bob",
      discardUnlanded: true,
      letGo: ["a.ts"],
      letGoCommits: 2,
    },
    [],
    "wrong-state",
    [],
    "wrong-state",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | press.commitsUnread === true ? null : press.commits → press.commits
it("CD-KEPTUNCOUNTED: A kept copy whose commits git can't count says nobody knows what it holds, and only a Drop that was told so lets it go uncounted; breaks: a row says the copy holds no commits, and a Drop throws away work nobody was told of", () => {
  const w = keptBehind();
  w.press(dropShown(w));
  const asked = w.pending("crew.lane.remove", "bob")?.payload;
  w.now += 1_000;
  w.settle("crew.lane.remove", "bob", { _tag: "unlanded-commits", commits: null });
  const [kept] = keptCopiesOf(w);
  const said = w.state.lastError?.text;
  w.press({ ...dropShown(w), commitsUnread: true } as CrewCommand);
  expect([asked, kept, said, w.pending("crew.lane.remove", "bob")?.payload]).toEqual([
    expect.objectContaining({ letGoCommits: 2 }),
    expect.objectContaining({ files: null, commits: 0, commitsUnread: true }),
    "Bob's copy can't be read, so what it holds isn't known",
    expect.objectContaining({ letGo: null, letGoCommits: null }),
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | if (DateTime.formatIso(DateTime.makeUnsafe(row.at)) !== press.at) → if (press.at === "")
it("CD-KEPTMORE: A kept copy found holding more than its Drop named stays, its row naming that too, and the Drop from before is refused; breaks: a Drop throws away work the person was never shown", () => {
  const w = keptBehind();
  const old = dropShown(w);
  w.press(old);
  w.now += 1_000;
  w.settle("crew.lane.remove", "bob", { _tag: "unlanded-commits", commits: 2, files: ["b.ts"] });
  const named = keptCopiesOf(w).map(({ files }) => files);
  w.press(old);
  expect([named, w.rejection()]).toEqual([[["b.ts"]], "wrong-state"]);
});

// witness: apps/server/src/zerops/crew/engine/evolve.ts | : row.kept === undefined; → : true;
it("CD-KEPTBACK: A builder seated again on their service has the kept copy for their own, and the Drop from before is refused; breaks: an old Drop deletes the work of the builder who took the copy over", () => {
  const w = keptBehind();
  const old = dropShown(w);
  w.apply(home(lead(), writer("backend"), writer("bob")));
  w.press(old);
  expect([keptCopiesOf(w), w.rejection(), w.pending("crew.lane.remove", "bob")]).toEqual([
    [],
    "wrong-state",
    undefined,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/evolve.ts | attention: state.attention.filter((row) => row.kept !== undefined), → attention: [],
it("CD-KEPTCREW: A kept copy outlives its crew: with the crew removed its row stands and its Drop is taken; breaks: removing the crew hides the copy it left, which nobody can drop any more", () => {
  const w = keptBehind();
  w.press({ _tag: "removeCrew" });
  const frame = crewSnapshotOf(w.state, VIEW);
  w.press(dropShown(w));
  expect([frame.status, frame.copiesKept?.map(({ handle }) => handle), w.rejection()]).toEqual([
    "none",
    ["bob"],
    undefined,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | entry.kept === undefined, → true,
it("CD-KEPTASIDE: A kept copy is no need of the crew's run: its lead, left with nothing planned, is still woken to plan; breaks: the run says it waits on the person for a copy no piece needs, and its lead is never woken", () => {
  const w = keptBehind();
  w.settle("crew.app.stop", "bob", { state: "stopped" });
  w.press({ _tag: "start", ...OPTIONS, goal: "Ship it." }, OTHER);
  w.quiet();
  w.run("lead");
  w.says("lead", COULD_NOT);
  w.end("lead");
  expect([
    keptCopiesOf(w).length,
    crewNeedsYou(w.state, w.now),
    w.state.lead.serving?.kind,
  ]).toEqual([1, [], "plan"]);
});

// witness: apps/server/src/zerops/crew/engine/runWork.ts | const tasks = tasksOfRun(state, run); → const tasks = tasksOfRun(state, run).filter((task) => task.landedAt === null);
it("CD-LANDSLATER: A piece that lands after its run was stopped is still that run's, in its count and on its plan; breaks: the stopped run's card counts fewer pieces than went into the code", () => {
  const w = new CrewWorld().apply(home(writer("backend")));
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  newTask(w, "backend", "Build it");
  w.start("backend");
  w.quiet();
  finish(w, "backend");
  w.press({ _tag: "stop", runId: w.state.run!.id });
  const work = () => {
    const { tasks, counted, done, proposed } = crewSnapshotOf(w.state, VIEW).work!;
    return [tasks.length, counted.length, done, proposed];
  };
  const stopped = work();
  w.press({ _tag: "land", taskId: w.task(1).id });
  w.settle("crew.land", "backend", LANDED);
  expect([stopped, w.task(1).state, work()]).toEqual([[1, 1, 0, 0], "landed", [1, 1, 1, 0]]);
});

// witness: apps/server/src/zerops/crew/engine/runWork.ts | task.runId === run.id || carriesOn(run, task) → task.runId === run.id
it("CD-CARRIEDON: A run started again after a stop has the pieces the stopped one left open, asks the person to review a built one, and counts it once it lands, stopped again or not; breaks: Start again on what's left shows a run with nothing in it, and the built piece waits for a review no card offers", () => {
  const w = new CrewWorld().apply(home(writer("backend")));
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  newTask(w, "backend", "Build it");
  w.start("backend");
  w.quiet();
  finish(w, "backend");
  w.press({ _tag: "stop", runId: w.state.run!.id });
  w.now += 60_000;
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  w.quiet();
  const at = () => {
    const frame = crewSnapshotOf(w.state, VIEW);
    const { run, tasks, counted, done } = frame.work!;
    return [
      run === frame.run!.id,
      tasks.length,
      counted.length,
      done,
      frame.board.tasks[0]!.standing,
    ];
  };
  const again = at();
  w.press({ _tag: "stop", runId: w.state.run!.id });
  w.press({ _tag: "land", taskId: w.task(1).id });
  w.settle("crew.land", "backend", LANDED);
  expect([again, at()]).toEqual([
    [true, 1, 1, 0, "review"],
    [true, 1, 1, 1, "in"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/pieceStands.ts | return task.leftByStop === true ? "next" : "dropped"; → return "dropped";
it("CD-STOPCOUNT: A run's stop changes no count: the agreed piece nobody had started still counts and stands not started, in the crew's frame and in the report its Mate reads alike, while the one the person took off the plan is dropped; breaks: the card says 2 of 3 with a piece taken off the plan that nobody took off, and the Mate says two of four", () => {
  const w = new CrewWorld().apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: ["Build it", "Ship it", "Drop it"].map((title) => ({
      owner: "backend",
      title,
      brief: title,
    })),
  });
  w.end("lead");
  w.start("backend");
  w.press({ _tag: "discard", taskId: w.task(3).id });
  const running = saidOf(w);
  w.press({ _tag: "stop", runId: w.state.run!.id });
  const stopped = saidOf(w);
  expect([running.counted, stopped.counted, stopped.stands.slice(1)]).toEqual([
    2,
    2,
    [
      [2, "next"],
      [3, "dropped"],
    ],
  ]);
  expect(pieceTasks(w.state, w.state.run!).map((piece) => piece.kind)).toHaveLength(2);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | (state.run !== null && task.runId === state.run.id) → state.run === null
it("CD-LONGRUN: A run of more finished pieces than the Board keeps of old work carries every one of them, in its count and in the frame; breaks: a run's 21st finished piece drops the count to 20 of 20", () => {
  const w = new CrewWorld().apply(home(writer("backend")));
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  newTask(w, "backend", "Build it");
  const piece = w.task(1);
  const tasks = Object.fromEntries(
    Array.from({ length: 21 }, (_, index) => {
      const id = `task-${index + 1}`;
      const landed = { state: "landed", landedAt: w.now, landedCommit: COMMIT } as const;
      return [id, { ...piece, ...landed, id, number: index + 1 }];
    }),
  );
  const { board, work } = crewSnapshotOf({ ...w.state, tasks }, VIEW);
  expect([board.tasks.length, work?.counted.length, work?.done]).toEqual([21, 21, 21]);
});

// witness: apps/server/src/zerops/crew/engine/decide.home.ts | leaseId: writer ? (spec.leaseId ?? null) : null → leaseId: writer && existing === undefined ? (spec.leaseId ?? null) : null
it("CD22: A writer's copy lease is given back by the id zcp gave it, never by its branch", () => {
  const w = keptOnPool();
  w.apply(home(bobOnPool));
  w.press({ _tag: "removeCrewmate", handle: "bob", discardUnlanded: false });
  const removal = w.pending("crew.lane.remove", "bob")?.payload;
  expect(removal?.kind === "crew.lane.remove" && removal.lease).toEqual({ id: "lease-1" });
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | if (pending.host === null) return; → if (pending.host === "") return;
it("CD-NOCOPYENDED: A crewmate removed before it had a copy leaves without a word about one; breaks: the crew card reads copy on null had already ended", () => {
  const w = new CrewWorld().apply(home(bobOnPool));
  w.press({ _tag: "removeCrewmate", handle: "bob", discardUnlanded: false });
  w.settle("crew.lane.remove", "bob", { _tag: "lease-ended" });
  expect(w.state.members.bob).toBeUndefined();
  expect(w.state.lastError).toBeNull();
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | copy on ${pending.host} had already ended → copy on ${pending.handle} had already ended
it("CD23: A copy whose lease had already ended is removed and says so", () => {
  const w = keptOnPool();
  w.press({ _tag: "removeCrewmate", handle: "bob", discardUnlanded: false });
  w.settle("crew.lane.remove", "bob", { _tag: "lease-ended" });
  expect(w.state.members.bob).toBeUndefined();
  expect(w.state.lastError?.text).toContain("@bob's copy on tinypool-1 had already ended");
  expect(w.state.lastError?.text).toContain("Bob is removed");
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | membersInOrder(state).every((member) => member.kind === "lead"); → membersInOrder(state).some((member) => member.kind === "lead");
it("CD-NOBODY: A run on, paused or running, stops when its crew loses its last crewmate; breaks: the Crew tab shows the crew at work with nobody in it, and it can be neither stopped nor removed", () => {
  const w = new CrewWorld();
  w.apply(home(reader("reviewer")));
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  w.press({ _tag: "pause", runId: w.state.run!.id });
  w.press({ _tag: "removeCrewmate", handle: "reviewer", discardUnlanded: false });
  expect(w.state.run?.state).toBe("stopped");
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | tasksOf(b.state, member.handle).map(taskAssignment) → Object.values(b.state.tasks).map(taskAssignment)
it("CD24: Discarding a writer's task keeps its attempt aside naming every task of that crewmate and no other crewmate's, so the kept-attempt bound never prunes another crewmate's work", () => {
  const w = new CrewWorld();
  w.now = 36;
  w.apply(home(writer("ada"), writer("bob")));
  newTask(w, "ada", "First");
  newTask(w, "bob", "Other writer");
  w.start("ada");
  newTask(w, "ada", "Next");
  finish(w, "ada");
  w.press({ _tag: "discard", taskId: w.task(1).id });
  const keep = w.pending("crew.lane.keep", "ada")?.payload;
  expect(keep?.kind === "crew.lane.keep" && keep.laneAssignments).toEqual([
    "task-1-10",
    "task-3-10",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/evolve.ts | applied: null, → applied: state.applied,
it("CD25: Remove the crew takes every crewmate off as Remove from crew does, a pool writer's copy lease by its id, and leaves no crew", () => {
  const w = keptOnPool().apply(home(lead(), bobOnPool));
  const conversations = [w.state.members.lead!.conversationId, w.state.members.bob!.conversationId];
  w.press({ _tag: "removeCrew" });
  expect(w.state.applied).toBeNull();
  expect(w.state.members).toEqual({});
  expect(w.pending("crew.lane.remove", "bob")?.payload).toMatchObject({
    discardUnlanded: false,
    lease: { id: "lease-1" },
  });
  expect(
    w.effects.flatMap(({ payload }) =>
      payload.kind === "crew.deliver" && payload.command._tag === "Archive"
        ? [payload.conversationId]
        : [],
    ),
  ).toEqual(conversations);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | if (unlanded.length > 0) throw new Rejected("unlanded-commits", unlanded.join(". ")); → if (false) throw new Rejected("unlanded-commits", unlanded.join(". "));
it("CD26: Remove the crew is refused while a run is on or a crewmate's copy holds work not landed, and nothing changes", () => {
  const w = new CrewWorld().apply(home(bobOnPool));
  w.press({ _tag: "start", ...OPTIONS });
  w.settleAll("crew.tree.start", () => true, { kind: "already-there" });
  const running = w.state;
  w.press({ _tag: "removeCrew" });
  expect(w.rejection()).toBe("wrong-state");
  expect(w.state).toBe(running);
  w.press({ _tag: "stop", runId: running.run!.id });
  newTask(w, "bob", "Edit the board");
  w.start("bob");
  w.end("bob");
  w.settle("crew.checkpoint", "bob", {
    _tag: "committed",
    stats: { ahead: 1, insertions: 1, deletions: 0, dirty: false },
  });
  const before = w.state;
  w.press({ _tag: "removeCrew" });
  expect(w.rejection()).toBe("unlanded-commits");
  expect(w.state).toBe(before);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | return removeCrew(b, press.discardUnlanded === true, press.drops); → return removeCrew(b, false, press.drops);
it("CD-REMOVEALL: Remove the crew with its unlanded work let go removes it in one press, a builder's work not landed going with it; breaks: the person must remove each builder first before the crew can go", () => {
  const w = new CrewWorld().apply(home(bobOnPool));
  newTask(w, "bob", "Edit the board");
  w.start("bob");
  w.end("bob");
  w.settle("crew.checkpoint", "bob", {
    _tag: "committed",
    stats: { ahead: 1, insertions: 1, deletions: 0, dirty: false },
  });
  w.press({ _tag: "removeCrew", discardUnlanded: true, drops: [copyShown(w, "bob")] });
  expect([w.rejection(), w.state.applied]).toEqual([undefined, null]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | if (press._tag !== "apply" && press._tag !== "removeCrew" && press._tag !== "copyDrop") { → if (press._tag !== "apply" && press._tag !== "copyDrop") {
it("CD179: Remove the crew is taken for a crew whose home was written and that was never made, and any other press on it is still refused; breaks: a crew a person named and did not create can never be discarded: Discard answers that no crew is set up yet", () => {
  const w = new CrewWorld();
  w.press({ _tag: "removeCrew" });
  expect(w.rejection()).toBeUndefined();
  expect(w.state.applied).toBeNull();
  w.press({ _tag: "start", ...OPTIONS });
  expect(w.rejection()).toBe("no-crew");
});

/** What the crew's snapshot says of each piece, and what its run is made of. */
const saidOf = (w: CrewWorld) => {
  const { board, work, attention } = crewSnapshotOf(w.state, { ...VIEW, nowMs: w.now });
  return {
    stands: board.tasks.map(({ number, standing }) => [number, standing]),
    counted: work?.counted.length,
    done: work?.done,
    proposed: work?.proposed,
    needs: attention.map(({ kind }) => kind),
  };
};

// witness: apps/server/src/zerops/crew/engine/pieceStands.ts | ? "started" : "asks-lead"; → ? "started" : "asks";
it("CD-ONEPIECE: One piece stays one piece of its run from its proposal to its landing, its review beside it never a second one, and only the question asked of the person is theirs; breaks: the card counts the review as a piece, or says the builder works while it waits for an answer", () => {
  const w = new CrewWorld();
  w.apply({
    ...home(lead(), writer("backend"), reader("reviewer")),
    leadAsksFirst: true,
  });
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [
      { owner: "backend", title: "Build it", brief: "Build it." },
      { owner: "reviewer", title: "Review it", brief: "Check it.", reviews: "Build it" },
    ],
  });
  w.end("lead");
  const proposed = saidOf(w);
  w.press({ _tag: "planAccept", taskIds: [w.task(1).id, w.task(2).id] });
  w.start("backend");
  const building = saidOf(w);
  asks(w, "backend", "CZK or EUR?");
  w.end("backend");
  w.checkpoint("backend");
  const withLead = saidOf(w);
  w.press({ _tag: "answer", handle: "backend", taskId: w.task(1).id, text: "EUR." });
  w.run("backend");
  finish(w, "backend");
  w.run("reviewer");
  const reviewing = saidOf(w);
  w.tool("reviewer", { tool: "review", input: { task: 1, verdict: "reject", note: "No." } });
  w.tool("reviewer", { tool: "report", input: { status: "done", summary: "Rejected." } });
  w.end("reviewer");
  const judged = saidOf(w);
  const count = { counted: 1, done: 0, proposed: 0, needs: [] };
  expect([proposed, building, withLead, reviewing, judged]).toEqual([
    {
      stands: [
        [1, "proposed"],
        [2, "proposed"],
      ],
      counted: 0,
      done: 0,
      proposed: 1,
      needs: ["plan"],
    },
    {
      ...count,
      stands: [
        [1, "building"],
        [2, "next"],
      ],
    },
    {
      ...count,
      stands: [
        [1, "asks-lead"],
        [2, "next"],
      ],
    },
    {
      ...count,
      stands: [
        [1, "checking"],
        [2, "building"],
      ],
    },
    {
      ...count,
      stands: [
        [1, "lead-reviews"],
        [2, "reviewed"],
      ],
    },
  ]);
});

/** The lead plans a reader's review of a writer's task, which queues as planned. */
const reviewPlanned = (w: CrewWorld, reviews: string) =>
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "reviewer", title: `Review ${reviews}`, brief: "Check it.", reviews }],
  });

/** A writer's #1 in the lead's review, and a reader at work on #2, which reviews it. */
const underReview = () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  newTask(w, "backend", "First");
  w.start("backend");
  finish(w, "backend");
  reviewPlanned(w, "#1");
  w.run("reviewer");
  return w;
};

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | answered: reviewed.task.answered, → answered: undefined,
it("CD-REVIEWTOLD: A reviewer's first turn says what the builder of its piece asked and what it was answered; breaks: the reviewer asks the Mate again for a picture it has described", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  newTask(w, "backend", "First");
  w.start("backend");
  asks(w, "backend", "Show me the drawing.");
  w.end("backend");
  w.checkpoint("backend");
  w.press({
    _tag: "answer",
    handle: "backend",
    taskId: w.task(1).id,
    text: "Its background is #0B3D2E.",
  });
  w.run("backend");
  finish(w, "backend");
  reviewPlanned(w, "#1");
  const told = turnWords(w, "reviewer").at(-1) ?? "";
  expect([told.includes("Show me the drawing."), told.includes("#0B3D2E")]).toEqual([true, true]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | if (target.kind !== "writer") { → if (target.kind === "lead") {
it("CD154: crew_diff on a reader or the lead answers that it changes no files, never as a failure, and on a reader names the piece its piece reviews and that piece's writer; breaks: the lead takes a reader's diff for a failed tool and retries it, or never finds the work the reader judged", () => {
  const w = underReview();
  expect([
    diffSourceOf(w.state, "reviewer"),
    diffSourceOf(w.state, "lead"),
    diffSourceOf(w.state, "backend"),
  ]).toEqual([
    { kind: "changes-nothing", reviews: { number: 1, writer: "backend" } },
    { kind: "changes-nothing", reviews: null },
    { kind: "copy", host: "appdev", piece: w.task(1), version: w.task(1).version },
  ]);
});

const lands = (w: CrewWorld, handle: string) => w.pending("crew.land", handle) !== undefined;

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | if (member.kind !== "lead") return readerVerdict(b, member, task, call.input); → if (member.kind === "writer") return readerVerdict(b, member, task, call.input);
it("CD80: A reader's verdict lands nothing: it waits on the reader's own task for the lead, and only the lead's accept lands the task it reviews", () => {
  const w = underReview();
  w.tool("reviewer", { tool: "review", input: { task: 1, verdict: "accept", note: "Checked." } });
  const after = [w.task(1).state, lands(w, "backend"), w.task(2).verdict];
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
  expect([...after, lands(w, "backend")]).toEqual([
    "review",
    false,
    {
      verdict: "accept",
      note: "Checked.",
      version: 1,
      tip: w.task(1).version?.tip,
      at: w.now,
    },
    true,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | piece.version.number !== review.judges && → piece.version.number === undefined &&
it("CD151: A reader's verdict reaches the lead only with the version of the task it judged: the lead's review of the next version carries none, and waits for the reader to judge it; breaks: the lead reads a reject of a superseded diff as the verdict on the new one", () => {
  const w = underReview();
  w.tool("reviewer", {
    tool: "review",
    input: { task: 1, verdict: "reject", note: "Old diff misses the title." },
  });
  w.tool("reviewer", { tool: "report", input: { status: "done", summary: "Rejected." } });
  w.end("reviewer");
  w.run("lead");
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "reject", note: "Fix it." } });
  w.end("lead");
  w.run("backend");
  finish(w, "backend");
  expect([leadTurnWords(w).length, w.turns("reviewer").length]).toEqual([1, 2]);
  w.run("reviewer");
  w.tool("reviewer", { tool: "review", input: { task: 1, verdict: "accept", note: "Titled." } });
  w.tool("reviewer", { tool: "report", input: { status: "done", summary: "Accepted." } });
  w.end("reviewer");
  for (const wake of w.armed("lead-wake")) {
    w.advance(wake.dueAt - w.now);
    w.fire("lead-wake", wake.key);
  }
  const words = leadTurnWords(w);
  expect([
    words.length,
    words.at(-1)?.includes("Titled."),
    words.at(-1)?.includes("Old diff misses the title."),
  ]).toEqual([2, true, false]);
});

// witness: apps/server/src/zerops/crew/engine/cards.ts | const found = reader.report?.summary.trim() ?? ""; → const found = "";
it("CD-READERREPORT: The lead asked for its verdict on a piece reads the reviewer's report beside the reviewer's verdict; breaks: what the reviewer found while playing the app reaches nobody, and the lead has it looked for a second time", () => {
  const w = underReview();
  w.run("lead");
  w.end("lead");
  w.tool("reviewer", { tool: "review", input: { task: 1, verdict: "accept", note: "Clean." } });
  w.tool("reviewer", {
    tool: "report",
    input: { status: "done", summary: "The menu closes behind the button." },
  });
  w.end("reviewer");
  for (const wake of w.armed("lead-wake")) {
    w.advance(wake.dueAt - w.now);
    w.fire("lead-wake", wake.key);
  }
  const words = leadTurnWords(w).at(-1) ?? "";
  expect([words.includes("Clean."), words.includes("The menu closes behind the button.")]).toEqual([
    true,
    true,
  ]);
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | return from === "landing" ? to(event.reviewed ? "reviewed" : "answered") : illegal; → return from === "landing" ? to("landed") : illegal;
it("CD153: A piece that puts no code in ends reviewed when it reviewed another piece and answered otherwise, never landed, and its run counts it read-only, not as work in the Mate's code; breaks: a review or a one-line message shows as landed and counts as code that went in", () => {
  const w = underReview();
  w.tool("reviewer", { tool: "review", input: { task: 1, verdict: "accept", note: "Fine." } });
  w.tool("reviewer", { tool: "report", input: { status: "done", summary: "Accepted." } });
  w.end("reviewer");
  w.run("lead");
  w.tool("lead", { tool: "review", input: { task: 2, verdict: "accept", note: "" } });
  const asked = new CrewWorld();
  asked.apply(home(reader("reviewer")));
  asked.press({
    _tag: "message",
    handle: "reviewer",
    text: "Quick check: is it up?",
    attachments: [],
  });
  asked.run("reviewer");
  asked.tool("reviewer", { tool: "report", input: { status: "done", summary: "It is." } });
  asked.end("reviewer");
  expect([
    w.task(2).state,
    pieceTasks(w.state, w.state.run!).at(-1)?.kind,
    asked.task(1).state,
  ]).toEqual(["reviewed", "read-only", "answered"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | if (given.id !== task.id) { → if (given.id === task.id) {
it("CD81: A reader gives its verdict only on the task its own task reviews: one on another task is refused and changes nothing", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("ada"), writer("bob"), reader("reviewer")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  newTask(w, "ada", "Menu");
  newTask(w, "bob", "Score");
  w.start("ada");
  w.start("bob");
  finish(w, "ada");
  finish(w, "bob");
  reviewPlanned(w, "#1");
  w.run("reviewer");
  w.tool("reviewer", { tool: "review", input: { task: 2, verdict: "reject", note: "No." } });
  expect([w.reply()?.isError, w.task(2).state, w.task(3).verdict]).toEqual([
    true,
    "review",
    undefined,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.advance.ts | (task.reviews === undefined || b.state.tasks[task.reviews]?.state === "review"), → true,
it("CD82: A reader's task that reviews another starts only once that task is in review, and the lead is woken for that task only once the reader reported", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  newTask(w, "backend", "First");
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.start("backend");
  reviewPlanned(w, "#1");
  const early = w.turns("reviewer").length;
  finish(w, "backend");
  w.run("reviewer");
  const beforeReport = w.turns("lead").length;
  w.tool("reviewer", { tool: "report", input: { status: "done", summary: "Looks right." } });
  w.end("reviewer");
  expect([early, beforeReport, w.turns("lead")]).toEqual([0, 0, ["review"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | if (event.detail === "resume-failed" && whole && delivery?.text != null) { → if (event.detail === "refused" && whole && delivery?.text != null) {
it("CD83: A crewmate's turn whose session could not resume its agent's own thread goes again on a new session, which starts from the crewmate's packet, with nobody pressing anything; when its agent cannot resume twice more in the attempt, the task parks saying so; breaks: one lost thread fails the crewmate's every turn until a person clears its conversation", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  w.quiet();
  newTask(w, "backend", "First");
  const lost = () => {
    w.run("backend", false);
    w.end(
      "backend",
      { kind: "failed", reason: "Invalid params", next: null },
      {
        detail: "resume-failed",
      },
    );
  };
  w.settle("crew.lane.reset", "backend", { _tag: "ready", resetTo: null });
  lost();
  // Its card never reached the agent: the task has not started yet.
  expect([w.task(1).state, w.controls("backend").at(-1), w.turns("backend")]).toEqual([
    "queued",
    "RotateSession",
    ["task", "task"],
  ]);
  w.quiet();
  lost();
  w.quiet();
  lost();
  expect([w.task(1).state, w.task(1).wait?.reason]).toEqual(["parked", NEVER_RESUMED]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | ...(owner?.kind === "reader" && task.reviews === undefined → ...(owner?.kind === "lead" && task.reviews === undefined
it('CD85: A reader\'s task the lead plans names what it reviews: one that names nothing is refused and nothing is planned, and one that says "none" is planned reviewing no task; breaks: a review left untied to the work, whose reader opens no app and holds no verdict', () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  newTask(w, "backend", "First");
  const plan = (reviews?: string) =>
    w.tool("lead", {
      tool: "propose",
      plan: [
        {
          owner: "reviewer",
          title: `Read ${reviews ?? "it"}`,
          brief: "Check it.",
          ...(reviews === undefined ? {} : { reviews }),
        },
      ],
    });
  plan();
  const refused = [w.reply()?.isError, Object.keys(w.state.tasks).length];
  plan("none");
  const planned = Object.values(w.state.tasks).find((task) => task.owner === "reviewer");
  expect([...refused, w.reply()?.isError, planned?.reviews]).toEqual([true, 1, false, undefined]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | livePhase(runPhase(state)) → runPhase(state) === "running"
it("CD-PAUSEDPLAN: A piece planned while the run is paused is the run's as one planned while it works; breaks: a lead replans in the pause, and the resumed run reads as all landed and asks the person to finish it with every new piece open", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  const run = w.state.run!.id;
  w.press({ _tag: "pause", runId: run });
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "backend", title: "HUD", brief: "Draw the HUD." }],
  });
  expect(Object.values(w.state.tasks).map((task) => task.runId)).toEqual([run]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | leadAsksFirst: runOn(b.state)?.leadAsksFirst === true, → leadAsksFirst: run?.leadAsksFirst === true,
it("CD-PAUSEDAPPROVAL: Pieces planned during a pause still wait for approval if the crew asks first", () => {
  for (const [settings, expected] of [
    [{ leadAsksFirst: true }, "proposed"],
    [{}, "queued"],
  ] as const) {
    const w = new CrewWorld();
    w.apply({ ...home(lead(), writer("backend")), ...settings });
    w.press({ _tag: "start", ...OPTIONS }, OTHER);
    w.quiet();
    w.press({ _tag: "pause", runId: w.state.run!.id });
    w.tool("lead", {
      tool: "propose",
      plan: [{ owner: "backend", title: "HUD", brief: "Draw the HUD." }],
    });
    expect([w.state.run?.state, w.task(1).state]).toEqual(["paused", expected]);
  }
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | readers.length > 0 && → readers.length > 1 &&
it("CD-READERREVIEWS: A crew with a reader has every writer's piece its lead plans reviewed: a plan whose writer's piece no reader's piece reviews, even beside a reader's piece that reviews \"none\", is refused and nothing is planned, and the piece planned with its review is taken; breaks: the person fills the Reviews seat and a piece goes into the Mate's code that its reader never saw", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  const propose = (...plan: ReadonlyArray<CrewProposedTask>) => {
    w.tool("lead", { tool: "propose", plan });
    return w.reply()?.isError;
  };
  const hud = { owner: "backend", title: "HUD", brief: "Draw the HUD." };
  const refused = [
    propose(hud),
    propose(hud, { owner: "reviewer", title: "Read the docs", brief: "Read.", reviews: "none" }),
    Object.keys(w.state.tasks).length,
  ];
  propose(hud, { owner: "reviewer", title: "Review the HUD", brief: "Check it.", reviews: "HUD" });
  const planned = Object.values(w.state.tasks).map((task) => ({
    owner: task.owner,
    reviews: task.reviews === undefined ? null : w.state.tasks[task.reviews]!.title,
  }));
  expect([...refused, w.reply()?.isError, planned]).toEqual([
    true,
    true,
    0,
    false,
    [
      { owner: "backend", reviews: null },
      { owner: "reviewer", reviews: "HUD" },
    ],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | if (reviewed.owner.handle !== handle) { → if (reviewed.owner.handle === handle) {
it("CD86: A reader opens only the app of the writer whose task its own task reviews, on that writer's service and crew port; another writer's app, and any app before its task reviews one, is refused; breaks: a reviewer opening another crewmate's app, or none at all", () => {
  const w = new CrewWorld();
  w.tell({
    _tag: "Press",
    press: { _tag: "apply" },
    door: { refusal: null },
    home: home(lead(), writer("ada"), writer("bob", { host: "apidev" }), reader("reviewer")),
    hosts: {
      appdev: { crewPorts: [3001], integration: null },
      apidev: { crewPorts: [3001], integration: null },
    },
  });
  w.settleAll("crew.deliver", (command) => command._tag !== "Send");
  w.settleAll("crew.lane.create", () => true, { _tag: "ready" });
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  newTask(w, "ada", "Menu");
  w.start("ada");
  finish(w, "ada");
  w.settle("crew.app.probe", "ada", { state: "running" });
  const reviewer = { handle: "reviewer", kind: "reader" } as const;
  const early = appToOpen(w.state, reviewer, "ada");
  reviewPlanned(w, "#1");
  w.run("reviewer");
  expect([
    "refusal" in early,
    appToOpen(w.state, reviewer, "ada"),
    "refusal" in appToOpen(w.state, reviewer, "bob"),
  ]).toEqual([true, { host: "appdev", port: 3001 }, true]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | "refusal" in appToOpen(state, opener, writer.handle) ? [] : → opener.kind === "lead" || "refusal" in appToOpen(state, opener, writer.handle) ? [] :
it("CD-LEADLOOKS: The lead's browser opens every builder's app, whose address its review names, and a reader's only the one its task reviews; breaks: the lead gives the deciding verdict on a page it is not allowed to look at", () => {
  const w = new CrewWorld();
  w.tell({
    _tag: "Press",
    press: { _tag: "apply" },
    door: { refusal: null },
    home: home(lead(), writer("ada"), writer("bob", { host: "apidev" }), reader("reviewer")),
    hosts: {
      appdev: { crewPorts: [3001], integration: null },
      apidev: { crewPorts: [3001], integration: null },
    },
  });
  w.settleAll("crew.deliver", (command) => command._tag !== "Send");
  w.settleAll("crew.lane.create", () => true, { _tag: "ready" });
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  newTask(w, "ada", "Menu");
  w.start("ada");
  finish(w, "ada");
  w.settle("crew.app.probe", "ada", { state: "running" });
  const looks = (handle: string, kind: "lead" | "reader") =>
    appsToLookAt(w.state, { handle, kind });
  const early = looks("reviewer", "reader");
  const review = reviewCard(w.state, w.task(1), { used: null, stop: null }).text;
  reviewPlanned(w, "#1");
  w.run("reviewer");
  expect([
    looks("lead", "lead"),
    review.includes("http://appdev:3001"),
    early,
    looks("reviewer", "reader"),
  ]).toEqual([["http://appdev:3001", "http://apidev:3001"], true, [], ["http://appdev:3001"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | const sent = { text: facts.turn.text, card: facts.turn.card }; → const sent = { text: facts.turn.text, card: null };
it("CD87: Continue on a card turn a restart could not carry on sends the card again, never its words as the person's own message; breaks: the crew's words show in the crewmate's conversation as the person's", () => {
  const w = new CrewWorld();
  w.apply(home(reader("reviewer")));
  newTask(w, "reviewer", "Read it");
  w.run("reviewer");
  w.end("reviewer", CUT);
  restarted(w);
  w.refuse("reviewer", "The login is signed out.");
  w.press({
    _tag: "operationContinue",
    handle: "reviewer",
    operationId: `interrupted:${w.task(1).id}`,
  });
  expect(w.turns("reviewer")).toEqual(["task", "continue", "continue"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.advance.ts | rotateSession(b, member, member.rotateWhenFree.reason, member.rotateWhenFree.as); → rotateSession(b, member, member.rotateWhenFree.reason, { kind: "engine" });
it("CD88: Start fresh pressed while its crewmate is busy clears its conversation once it is free, as the person who pressed it; breaks: the line in its conversation names nobody, or the crew, as the one who cleared it", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  newTask(w, "backend", "First");
  w.start("backend");
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  w.end("backend");
  w.checkpoint("backend");
  w.press({ _tag: "startFresh", handle: "backend" }, OTHER);
  const owed = w.controls("backend").filter((tag) => tag === "RotateSession").length;
  w.mergeAndCheck("backend");
  const rotation = w.effects.find(
    (effect) =>
      effect.payload.kind === "crew.deliver" && effect.payload.command._tag === "RotateSession",
  )?.payload;
  expect([owed, rotation?.kind === "crew.deliver" ? rotation.principal : null]).toEqual([0, OTHER]);
});

// witness: apps/server/src/zerops/crew/engine/decide.land.ts | const asked = answersMessage(member, task); → const asked = false;
it("CD92: A person's message to a reader closes once the reader reports and is free: its answer is in its chat and nothing of it waits to be landed; breaks: every question to a reviewer waits in Needs you as work to review, with nothing to land", () => {
  const w = new CrewWorld();
  w.apply(home(reader("reviewer")));
  w.press({ _tag: "message", handle: "reviewer", text: "Which model are you?", attachments: [] });
  w.run("reviewer");
  w.tool("reviewer", { tool: "report", input: { status: "done", summary: "Composer." } });
  w.end("reviewer");
  expect([w.task(1).source, w.task(1).state]).toEqual(["message", "answered"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | whileSettingUp: true, →
it("CD100: Starting a new crew from its card starts the lead on the saved goal while the builders' copies are made. The run names the card and its conversation, and approved work waits for its copy. Breaks: the setup applies but sits idle until a second chat request", () => {
  const w = new CrewWorld();
  const definition = {
    ...home(lead(), writer("backend")),
    ask: "game-card",
  } as const;
  const options = OPTIONS;
  const from = { conversationId: "mate-thread" };
  const apply = { _tag: "apply", start: { ask: definition.ask, from, options } } as const;

  expect(w.press(apply, OTHER, definition)._tag).toBe("Accept");
  expect(w.state.run).toMatchObject({ state: "running", ask: definition.ask, from, options });
  expect(w.press(apply, OTHER, definition)._tag).toBe("Reject");
  expect(w.turns("lead")).toEqual(["goal"]);
  expect(w.lastTurnAs("lead")).toEqual(OTHER);

  w.quiet();
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "backend", title: "Build the game", brief: definition.brief.text }],
  });
  expect([w.task(1).state, w.pending("crew.lane.reset", "backend")]).toEqual(["queued", undefined]);
  w.settle("crew.lane.create", "backend", { _tag: "ready" });
  w.start("backend");
  expect([w.task(1).state, w.lastTurnAs("backend")]).toEqual([
    "working",
    { kind: "crew", startedBy: "user-2", askedBy: "user-2" },
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts |     leadAsksFirst: runOn(b.state)?.leadAsksFirst === true, →     leadAsksFirst: runOn(b.state)?.leadAsksFirst !== true,
it("CD109: Starting Crew setup with a goal sends that goal to the lead once, and the pieces the lead plans go to its builders without waiting for the person's Accept; breaks: every crew's plan waits on an Accept the person already gave when they started the crew", () => {
  const w = new CrewWorld();
  const definition = home(lead(), writer("backend"));
  const options = OPTIONS;
  const apply = { _tag: "apply", start: { options } } as const;
  expect(w.press(apply, OTHER, definition)._tag).toBe("Accept");
  expect(w.state.run).toMatchObject({ state: "running", options });
  expect(w.press(apply, OTHER, definition)._tag).toBe("Reject");
  const messages = w.delivered.flatMap(({ handle, command }) =>
    handle === "lead" && command._tag === "Send" ? [command.text] : [],
  );
  expect(messages).toEqual([expect.stringContaining(definition.brief.title)]);
  w.quiet();
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "backend", title: "Build the game", brief: definition.brief.text }],
  });
  expect(w.task(1).state).toBe("queued");
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | (start.ask === undefined ? start.draft !== undefined : start.from === undefined) → (start.ask === undefined ? start.draft !== undefined || start.from !== undefined : start.from === undefined)
it("CD159: A crew set up by hand starts its first run from the conversation its Start names, which the run reports to once it is stopped; a Draft is still the card's alone; breaks: a run started from the Crew tab ends and nobody hears which of its pieces landed", () => {
  const w = new CrewWorld();
  const definition = home(lead(), writer("backend"));
  const from = { conversationId: "mate-thread" };
  const options = OPTIONS;
  const inDraft = { _tag: "apply", start: { options, draft: { number: 3 } } } as const;
  expect(w.press(inDraft, OTHER, definition)._tag).toBe("Reject");
  expect(w.press({ _tag: "apply", start: { options, from } }, OTHER, definition)._tag).toBe(
    "Accept",
  );
  expect(w.state.run).toMatchObject({ state: "running", from });
  w.press({ _tag: "stop", runId: w.state.run!.id }, PERSON);
  expect(
    w.effects.filter(
      (effect) =>
        effect.payload.kind === "crew.deliver" &&
        effect.payload.conversationId === "mate-thread" &&
        effect.payload.command._tag === "Send",
    ).length,
  ).toBe(1);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | const principal = withAsker(crewAs(run), askerOver(run, tasksOfRun(b.state, run))); → const principal = b.envelope.principal;
it("CD95: A run a crew run card started tells the card's conversation once, when it is stopped or finished, which of its tasks landed and which did not, as the person who started it; a pause tells it nothing; breaks: the Mate never hears its crew is done, or hears it in the name of whoever pressed Stop", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, from: { conversationId: "mate-thread" } }, OTHER);
  const runId = w.state.run!.id;
  newTask(w, "backend", "HUD", OTHER);
  w.start("backend");
  finish(w, "backend");
  landIt(w, 1);
  newTask(w, "backend", "Score", OTHER);
  const reports = () =>
    w.effects.flatMap((effect) =>
      effect.payload.kind === "crew.deliver" &&
      effect.payload.conversationId === "mate-thread" &&
      effect.payload.command._tag === "Send"
        ? [{ as: effect.payload.principal, text: effect.payload.command.text }]
        : [],
    );
  w.press({ _tag: "pause", runId });
  const afterPause = reports().length;
  w.press({ _tag: "stop", runId }, PERSON);
  const [report, ...more] = reports();
  expect([
    afterPause,
    more.length,
    report?.as,
    ["HUD", "Score"].every((title) => report?.text.includes(title)),
  ]).toEqual([0, 0, { kind: "crew", startedBy: "user-2", askedBy: "user-2" }, true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (checked.size !== commits.size || [...commits].some((commit) => !checked.has(commit))) { → if (checked.size === 0) {
it("CD96: The run's work names one Draft at the branch head containing every landing and says whose copy still holds work. Read-only work makes no Draft, and sent-back work or an unverified landing keeps the run's work unfinished", () => {
  const earlier = "a".repeat(40);
  const draft = { host: "appdev", branch: "ui/navigation", head: COMMIT };
  const integration = { draft, commits: [earlier, COMMIT] };
  const landed = [
    { kind: "landed", task: "Navigation", host: "appdev", commit: earlier },
    { kind: "landed", task: "Breadcrumbs", host: "appdev", commit: COMMIT },
  ] as const;
  const holding = { kind: "in-copy", task: "Search", copy: "Rin" } as const;
  const rework = { kind: "unfinished", task: "Tabs", copy: "Ada" } as const;
  expect([
    decidePieceEnd(landed, [integration]),
    decidePieceEnd([...landed, holding], [integration]),
    decidePieceEnd([{ kind: "read-only" }, { kind: "read-only" }], []),
    decidePieceEnd([...landed, rework], [integration]),
    decidePieceEnd(landed, [{ ...integration, commits: [COMMIT] }]),
    decidePieceEnd([holding], []),
    decidePieceEnd(landed, [integration], true),
  ]).toEqual([
    { kind: "draft", drafts: [draft], holding: [] },
    { kind: "draft", drafts: [draft], holding: [{ task: "Search", copy: "Rin" }] },
    { kind: "no-draft" },
    { kind: "not-finished", holding: [{ task: "Tabs", copy: "Ada" }] },
    { kind: "not-finished", holding: [] },
    { kind: "not-finished", holding: [{ task: "Search", copy: "Rin" }] },
    { kind: "not-finished", holding: [] },
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |     (task.kind === "in-copy" || task.kind === "unfinished") && task.review !== true →     task.kind === "in-copy" || task.kind === "unfinished"
it("CD-REPORTPIECES: A stopped run's report names the pieces of work left and never a review of one, while a review left still keeps the run from finishing; breaks: the line over the Mate's answer says 1 of 6 done where the crew's own card says 1 of 4", () => {
  const piece = { kind: "unfinished", task: "Add the fork note", copy: null } as const;
  const review = {
    kind: "unfinished",
    task: "Check the fork note",
    copy: null,
    review: true,
  } as const;
  expect([decidePieceEnd([piece, review], [], true), decidePieceEnd([review], [])]).toEqual([
    { kind: "not-finished", holding: [{ task: "Add the fork note", copy: null }] },
    { kind: "not-finished", holding: [] },
  ]);
});

const replay = (w: CrewWorld, from: CrewState, decision: CrewDecision) => {
  if (decision._tag !== "Accept") throw new Error("expected recorded events");
  w.state = stampCrewEvents(
    from.headSeq,
    { conversationId: from.ownerId, commandId: "replayed-command" },
    decision.step.events,
    w.now,
  ).reduce(evolveCrew, from);
  return restarted(w);
};

const landingsAsked = (decision: CrewDecision) =>
  decision._tag === "Accept"
    ? decision.step.effects.flatMap(({ payload }) =>
        payload.kind === "crew.land" ? [payload] : [],
      )
    : [];

// witness: apps/server/src/zerops/crew/engine/effects/land.ts | const value: LandValue = { _tag: "already-landed", commit }; → const value: LandValue = yield* integration.land(inputOf(row, payload));
it.effect(
  "CD97: A lead's accept asks for one landing per task, and boot takes the stored receipt or adopts the assignment's trailer without asking to land again",
  () =>
    Effect.gen(function* () {
      const w = underReview();
      const beforeAccept = w.state;
      const accept = w.tool("lead", {
        tool: "review",
        input: { task: 1, verdict: "accept", note: "" },
      });
      const task = w.task(1);
      const pending = w.pending("crew.land", "backend")!;
      expect(landingsAsked(accept).map(({ taskId, assignment }) => [taskId, assignment])).toEqual([
        [task.id, taskAssignment(task)],
      ]);
      expect(landingsAsked(replay(w, beforeAccept, accept))).toEqual([]);

      const unused = () => Effect.die("unexpected dependency in landing adoption");
      const outcome = yield* Effect.flatMap(makeLand, (handler) =>
        handler.adopt({
          ...pending,
          conversationId: w.state.ownerId,
          ownerKind: "crew",
          state: "running",
          attempt: 2,
          availableAt: w.now,
          claimedBoot: BootId.make("boot-2"),
          lastError: null,
          outcome: null,
          settleAttempt: 0,
        }),
      ).pipe(
        Effect.provideService(CrewIntegration, {
          pieceHead: unused,
          landingEvidence: (host, assignment) =>
            Effect.succeed(
              host === "appdev" && assignment === taskAssignment(task) ? COMMIT : null,
            ),
          dropLandingAnchor: () => Effect.void,
          land: () => Effect.succeed({ _tag: "landed", commit: "d".repeat(40) }),
          mergeIn: unused,
          snapshotRefs: unused,
          police: unused,
          treeBranch: unused,
          originHead: unused,
          placeTree: unused,
          mainTree: unused,
          followCopy: unused,
          catchUpTree: unused,
          undoCatchUp: unused,
        }),
        Effect.provideService(CrewStore, {
          requireLane: (crew, lane) =>
            Effect.succeed({
              crew,
              lane,
              host: "appdev",
              branch: laneBranch({ crew, handle: lane }),
              dispatchCommit: null,
              recordedTip: "b".repeat(40),
              lastLanding: null,
              refSnapshot: null,
              lockfileHash: null,
              frozenSince: null,
            }),
          putLane: unused,
          getLane: unused,
          updateLane: unused,
          deleteLane: unused,
          lanes: unused,
          lanesOnHost: unused,
        }),
        Effect.provideService(CrewWorkspace, {
          adopt: (_key, input) => Effect.succeed({ _tag: "adopted", tip: input.landed! }),
          standsOn: unused,
          create: unused,
          keepAndReset: unused,
          prepareDispatch: unused,
          followTree: unused,
          freeze: unused,
          recover: unused,
          sweep: unused,
          cleanup: unused,
          orphanScan: unused,
          commitTurn: unused,
          trackedEdits: unused,
        }),
      );
      const adopted = { _tag: "already-landed", commit: COMMIT } as const;
      expect(outcome).toEqual(Option.some({ kind: "ok", value: adopted }));
      const beforeReceipt = w.state;
      const receipt = w.settle("crew.land", "backend", adopted satisfies LandValue);
      expect(landingsAsked(replay(w, beforeReceipt, receipt))).toEqual([]);
      expect([w.task(1).state, w.task(1).landedCommit]).toEqual(["landed", COMMIT]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/runPhase.ts | if (from !== "running") return "refused"; → if (from !== "running" && from !== "none") return "refused";
it("CD98: Finishing tells the starting Mate once, at the verified head, even if the finish is pressed twice. An unverified finish tells it nothing", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, from: { conversationId: "mate-thread" } });
  const runId = w.state.run!.id;
  newTask(w, "backend", "Navigation");
  w.start("backend");
  finish(w, "backend");
  landIt(w, 1);

  const reports = () =>
    w.delivered.flatMap(({ command, handle }) =>
      handle === null && command._tag === "Send" ? [command.card?.runEnd] : [],
    );
  w.press({ _tag: "finish", runId });
  expect([w.rejection(), reports().length]).toEqual(["wrong-state", 0]);

  const end = () =>
    w.tell({
      _tag: "Press",
      press: { _tag: "finish", runId },
      door: { refusal: null },
      finishRead: {
        runId,
        integrations: [
          { draft: { host: "appdev", branch: "ui/navigation", head: COMMIT }, commits: [COMMIT] },
        ],
      },
    });
  end();
  end();
  expect(reports()).toEqual([
    {
      run: runId,
      crew: "main",
      crewName: "Game team",
      end: {
        kind: "draft",
        drafts: [{ host: "appdev", branch: "ui/navigation", head: COMMIT }],
        holding: [],
      },
      landed: ["Navigation"],
    },
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |     ...(ended === "finished" && run.summary !== undefined ? { summary: run.summary } : {}), →     ...(ended === "stopped" && run.summary !== undefined ? { summary: run.summary } : {}),
it("CD-FINISHSAYS: A run its lead finishes with nothing landed reports the lead's own words of why, to the Mate and on the run's end card; breaks: the person is told only that nothing landed, with no reason, and cannot tell whether the task is done", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, from: { conversationId: "mate-thread" } }, OTHER);
  w.quiet();
  w.run("lead");
  const runId = w.state.run!.id;
  const why = "The search box already shipped in Draft #12: nothing is left to build.";
  w.tell({
    _tag: "Tool",
    handle: "lead",
    runId: null,
    call: { tool: "finish", summary: `  ${why}\n` },
    finishRead: { runId, integrations: [] },
  });
  const [report, ...more] = w.delivered.flatMap(({ command, handle }) =>
    handle === null && command._tag === "Send" ? [command] : [],
  );
  expect([
    more.length,
    report?.card?.runEnd?.end,
    report?.card?.runEnd?.summary,
    report?.text.includes(why),
  ]).toEqual([0, { kind: "no-draft" }, why, true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |             : verified.branch === MAIN_BRANCH, →             : false,
it("CD-SHIPBRANCH: A finished run in no Draft, landed on a dev service's main, pushes that head to a branch of its own before it reports, and its report has the Mate open the Draft from that branch with the dev service left on main; breaks: the Mate ships by checking a new branch out on the dev service, and the crew up next is refused because that dev service is off main", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, from: { conversationId: "mate-thread" } });
  const runId = w.state.run!.id;
  newTask(w, "backend", "Navigation");
  w.start("backend");
  finish(w, "backend");
  landIt(w, 1);
  w.tell({
    _tag: "Press",
    press: { _tag: "finish", runId },
    door: { refusal: null },
    finishRead: {
      runId,
      integrations: [
        { draft: { host: "appdev", branch: "main", head: COMMIT }, commits: [COMMIT] },
      ],
    },
  });
  const push = w.pending("crew.tree.handBack", "backend")?.payload;
  const before = w.state.run?.state;
  if (push !== undefined) w.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  const report = w.delivered.find(
    ({ handle, command }) => handle === null && command._tag === "Send",
  );
  const text = report?.command._tag === "Send" ? report.command.text : "";
  const branch = push?.kind === "crew.tree.handBack" ? push.branch : "";
  expect([
    push?.kind === "crew.tree.handBack" && push.head,
    branch === "main" || branch === "",
    before,
    w.state.run?.state,
    text.includes(`action="open-change" service="appdev" branch="${branch}"`),
    text.includes("appdev stays on main"),
  ]).toEqual([COMMIT, false, "running", "finished", true, true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |     crew: crewIdOfOwner(b.state.ownerId), →     crew: "main",
it("CD175: A run's report names the crew whose run it was, by its id and by its name as the run ended, on a Mate's second crew as on its first; breaks: every crew's report reads as the Mate's first crew's, or a removed crew's report loses its name", () => {
  const w = new CrewWorld();
  w.state = initialCrewState(crewOwnerId("fix"));
  w.apply(home(writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, from: { conversationId: "mate-thread" } });
  w.press({ _tag: "stop", runId: w.state.run!.id });
  expect(
    w.delivered.flatMap(({ command, handle }) =>
      handle === null && command._tag === "Send"
        ? [[command.card?.runEnd?.crew, command.card?.runEnd?.crewName]]
        : [],
    ),
  ).toEqual([["fix", "Game team"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |   const text = state.applied?.definition.brief.text.trim(); →   const text = state.applied?.definition.brief.title.trim();
it("CD-TASKBRIEF: A run for a Board task reports to the Mate the crew's brief whole, the words its lead worked from; breaks: the Mate describing a Board-given run's Draft knows the task only by its id, guesses its facts and leaves out what its Done when asks", () => {
  const w = new CrewWorld();
  const brief = [
    "Footer: a line for questions",
    "",
    "Add the line “Questions about the beta? Write to hello@example.com” to the footer.",
    "",
    "Done when the home page shows it on desktop and phone widths.",
  ].join("\n");
  w.apply({
    ...home(writer("backend")),
    brief: { title: "Footer: a line for questions", text: `${brief}\n`, doneWhen: [] },
  });
  w.press({
    _tag: "start",
    ...OPTIONS,
    from: { conversationId: "mate-thread", task: "board-1" },
  });
  w.press({ _tag: "stop", runId: w.state.run!.id });
  const reports = w.delivered.flatMap(({ command, handle }) =>
    handle === null && command._tag === "Send" ? [command.text] : [],
  );
  expect(reports.map((text) => text.endsWith(`\n${brief}`))).toEqual([true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | const verified = integrations.find(({ draft }) => draft.host === host); → const verified = integrations.find(({ draft }) => draft.host === host || integrations.length > 1);
it("CD99: A crew on two dev services finishes when each head proves its own landings. A landing on the wrong host leaves the run open", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), writer("frontend", { host: "webdev" })));
  w.press({ _tag: "start", ...OPTIONS, from: { conversationId: "mate-thread" } });
  const run = w.state.run!;
  const webCommit = "d".repeat(40);
  for (const [handle, title, commit] of [
    ["backend", "Navigation API", COMMIT],
    ["frontend", "Navigation page", webCommit],
  ] as const) {
    newTask(w, handle, title);
    w.start(handle);
    finish(w, handle);
    const task = Object.values(w.state.tasks).find((row) => row.owner === handle)!;
    w.press({ _tag: "land", taskId: task.id });
    w.settle("crew.land", handle, { _tag: "landed", commit });
  }

  const landings = pieceLandings(pieceTasks(w.state, run));
  expect([...landings].map(([host, commits]) => [host, [...commits]])).toEqual([
    ["appdev", [COMMIT]],
    ["webdev", [webCommit]],
  ]);

  const api = { host: "appdev", branch: "work/navigation", head: COMMIT };
  const web = { host: "webdev", branch: "work/navigation", head: webCommit };
  const finishWith = (integrations: ReadonlyArray<CrewPieceHead>) =>
    w.tell({
      _tag: "Tool",
      handle: "lead",
      runId: null,
      call: { tool: "finish", summary: "Every Done when line is met." },
      finishRead: { runId: run.id, integrations },
    });
  const reports = () =>
    w.delivered.flatMap(({ command, handle }) =>
      handle === null && command._tag === "Send" ? [command.card?.runEnd] : [],
    );

  finishWith([
    { draft: { ...api, head: webCommit }, commits: [webCommit] },
    { draft: { ...web, head: COMMIT }, commits: [COMMIT] },
  ]);
  expect([w.reply()?.isError, w.state.run?.state, reports()]).toEqual([true, "running", []]);

  finishWith([
    { draft: api, commits: [COMMIT] },
    { draft: web, commits: [webCommit] },
  ]);
  expect(w.state.run?.state).toBe("finished");
  expect(reports()).toEqual([
    {
      run: run.id,
      crew: "main",
      crewName: "Game team",
      end: { kind: "draft", drafts: [api, web], holding: [] },
      landed: ["Navigation API", "Navigation page"],
      summary: "Every Done when line is met.",
    },
  ]);
});

const HEAD = "e".repeat(40);
const OWN = "f".repeat(40);
const DRAFT: MateDraftChange = {
  number: 3,
  repos: [{ repo: "app", head: HEAD }],
  title: "First page",
  state: "open",
  branch: "first-page",
};
const OPEN = { number: 3, branch: "first-page", head: HEAD, title: "First page" };

const poolTree = (read: Partial<PoolTreeRead> = {}): PoolTreeRead => ({
  kind: "pool",
  fetched: true,
  tree: COMMIT,
  dirty: false,
  contains: false,
  outside: [],
  unsaved: [],
  ...read,
});

// witness: apps/server/src/zerops/crew/crewDraft.ts | if (held.length > 1) return { kind: "several-repos" }; → if (false) return { kind: "several-repos" };
it("CD185: A run starts in an open Draft of its Mate only where the Draft holds code in one repository, the recipe's own changes beside it aside; one with code in several is refused in words that say so; breaks: a crew brings a builder's tree of one repository to another repository's head, a person is told an open Draft is no longer open, or no crew continues a Draft once it was handed over", () => {
  const both = { ...DRAFT, repos: [{ repo: "api", head: OWN }, ...DRAFT.repos] };
  const answer = decideDraft("start", { draft: { number: 3 }, changes: [both] });
  expect(answer).toEqual({ kind: "several-repos" });
  expect(isStartRefusal(answer) ? startRefusalWords(answer) : undefined).toBe(
    "That Draft has code in several repositories. A crew works in a Draft of one.",
  );
  const across = { ...DRAFT, repos: [{ repo: "api", head: null }, ...DRAFT.repos] };
  const handedOver = { ...DRAFT, repos: [{ repo: "group", head: OWN }, ...DRAFT.repos] };
  for (const change of [across, handedOver]) {
    expect(decideDraft("start", { draft: { number: 3 }, changes: [change] })).toEqual({
      kind: "start",
      draft: OPEN,
    });
  }
});

// witness: apps/server/src/zerops/crew/crewDraft.ts | if (read.unsaved.length > 0 || read.dirty) { → if (read.dirty) {
it("CD105: A run works in an open Draft of its Mate as HQ's link state has it, a builder's tree goes to it only when nothing is lost, and the finished head goes in only as a fast-forward", () => {
  const key = { number: 3 };
  const start = (
    draft: { readonly number: number } | undefined,
    changes: ReadonlyArray<MateDraftChange> | null,
  ) => decideDraft("start", { draft, changes });
  expect([
    start(undefined, null),
    start(key, [DRAFT]),
    start({ number: 4 }, [DRAFT]),
    start(key, [{ ...DRAFT, state: "merged" }]),
    start(key, [{ ...DRAFT, repos: [{ repo: "app", head: null }] }]),
    start(key, null),
  ]).toEqual([
    { kind: "no-draft" },
    { kind: "start", draft: OPEN },
    { kind: "not-open" },
    { kind: "not-open" },
    { kind: "not-open" },
    { kind: "no-link-state" },
  ]);

  const place = (
    read: Parameters<typeof decideDraft<"place">>[1]["read"],
    landed: ReadonlyArray<string> = [],
  ) => decideDraft("place", { draft: OPEN, landed, read });
  expect([
    place(poolTree({ tree: HEAD })),
    place(poolTree()),
    place(poolTree({ outside: [COMMIT] })),
    place(poolTree({ outside: [COMMIT], unsaved: [COMMIT] })),
    place(poolTree({ dirty: true })),
    // The last run in this Draft stopped with a landing on the tree: the next goes on from it.
    place(poolTree({ contains: true, outside: [OWN], unsaved: [OWN] }), [OWN]),
    place(poolTree({ outside: [OWN], unsaved: [OWN] }), [OWN]),
    place({ kind: "pool", fetched: false, detail: "HQ refused the read." }),
    place({ kind: "classic", branch: "first-page" }),
    place({ kind: "classic", branch: "main" }),
  ]).toEqual([
    { kind: "already-there" },
    { kind: "fast-forwarded" },
    { kind: "reset" },
    { kind: "holds-work", commits: [COMMIT], dirty: false },
    { kind: "holds-work", commits: [], dirty: true },
    { kind: "already-there" },
    { kind: "holds-work", commits: [OWN], dirty: false },
    { kind: "fetch-refused", detail: "HQ refused the read." },
    { kind: "already-there" },
    { kind: "other-branch", branch: "main" },
  ]);

  expect([
    decideDraft("hand-back", { kind: "pushed" }),
    decideDraft("hand-back", { kind: "not-fast-forward" }),
    decideDraft("hand-back", { kind: "refused", detail: "The change is closed." }),
  ]).toEqual([
    { kind: "pushed" },
    { kind: "draft-moved" },
    { kind: "push-refused", detail: "The change is closed." },
  ]);
});

// witness: apps/server/src/zerops/crew/crewDraft.ts |       return `Couldn't get ${facts.title}'s code. ${TRY_AGAIN}`; →       return `Couldn't get ${facts.title}'s code. ${answer.detail}`;
it("CD-PLAINDRAFT: A Draft row for a step Git or zcp refused says what didn't happen and what to do in plain words, never their own words about why, while a tree that could not follow its moved Draft still names the clash in the crew's words; breaks: the person reads a remote's or a shell's raw refusal they can do nothing with", () => {
  const raw = "remote: no verified repository binding for this host";
  const title = "Draft #7";
  const facts = {
    title,
    host: "apppool-1",
    crewmate: "Ada",
    taskOf: () => undefined,
  };
  expect([
    placeRefusalWords({ kind: "fetch-refused", detail: raw }, facts),
    handBackRefusalWords({ kind: "push-refused", detail: raw }, title),
    handBackRefusalWords(
      { kind: "draft-moved", follow: { kind: "fetch-refused", detail: raw } },
      title,
    ),
    handBackRefusalWords(
      { kind: "draft-moved", follow: { kind: "clashes", paths: ["src/api.ts"] } },
      title,
    ),
    shipRefusalWords({ kind: "push-refused", detail: raw }, "crew/first-page"),
    mateCopyWords({ alias: "apppool-3", copy: { kind: "fetch-refused", detail: raw } }, title),
    mateCopyWords(
      {
        alias: "apppool-3",
        copy: { kind: "fast-forwarded" },
        devServers: "Its supervisor did not answer: ssh: connect to host apppool-3 port 22",
      },
      title,
    ),
  ]).toEqual([
    "Couldn't get Draft #7's code. Nothing was lost: try again in a moment.",
    "The crew's work is not in Draft #7 yet. Nothing was lost: try again in a moment.",
    "The crew's work is not in Draft #7 yet. It changed meanwhile, and its newest code did not arrive. Nothing was lost: try again in a moment.",
    "The crew's work is not in Draft #7 yet. It changed meanwhile, and the work clashes with it in src/api.ts.",
    "The crew's work couldn't be saved for its Draft. Nothing was lost: try again in a moment.",
    "Draft #7's address still shows older code: the Mate's copy on apppool-3 couldn't get it.",
    "The Mate's copy on apppool-3 holds Draft #7's newest code, but its dev server did not restart.",
  ]);
});

// witness: apps/server/src/zerops/crew/crewDraft.ts | if (move.kind === "kept") → if (move.kind !== "moved")
it("CD123: A pool builder's tree whose move to the Draft fell short of the Draft's files refuses the start as the Draft's code not reached; only Git keeping the tree for files in its way names the person's edits; breaks: the start tells the person to land or discard edits the engine's own half move left", () => {
  const moved = (move: Parameters<typeof decideDraft<"move">>[1]["move"]) =>
    decideDraft("move", { placed: { kind: "fast-forwarded" }, move }).kind;
  expect([
    moved({ kind: "moved" }),
    moved({ kind: "kept" }),
    moved({ kind: "lacking", objects: [COMMIT, OWN] }),
  ]).toEqual(["fast-forwarded", "holds-work", "fetch-refused"]);
});

const poolWriter = (handle: string, host = "apppool-1") =>
  writer(handle, { host, pool: "apppool", leaseId: `lease-${handle}` });

/** A first run in a Draft pressed from its card. */
const firstRunInDraft = (changes: ReadonlyArray<MateDraftChange> | null = [DRAFT]) => {
  const w = new CrewWorld();
  const definition = {
    ...home(lead(), poolWriter("backend"), poolWriter("frontend", "apppool-2")),
    ask: "card",
  };
  w.tell(
    {
      _tag: "Press",
      press: {
        _tag: "apply",
        start: {
          ask: "card",
          options: OPTIONS,
          from: { conversationId: "mate-thread" },
          draft: { number: 3 },
        },
      },
      door: { refusal: null },
      home: definition,
      changes,
    },
    OTHER,
  );
  return w;
};

/** A builder's tree as its git answers, and the git and zcp runs over it. */
interface DraftRig {
  readonly tree: { head: string; outside: ReadonlyArray<string>; unsaved: ReadonlyArray<string> };
  readonly moves: Array<string>;
  readonly zcp: Array<ReadonlyArray<string>>;
  /** The head a fetch of a branch brings, read back as `FETCH_HEAD` or its remote-tracking ref. */
  fetched?: string;
  /** A dev service's checkout, and whether it holds nothing main lacks; absent: on main. */
  checkout?: { branch: string; readonly settled: boolean };
  /** Why zcp carries out no git command now; absent: it does. */
  refusal?: string;
}

const draftRig = (tree: Partial<DraftRig["tree"]> = {}): DraftRig => ({
  tree: { head: COMMIT, outside: [], unsaved: [], ...tree },
  moves: [],
  zcp: [],
});

/** Runs a world's newest Draft effect through its handler over `rig`. */
const runDraftEffect = (
  w: CrewWorld,
  kind: "crew.tree.start" | "crew.tree.handBack",
  target: string,
  rig: DraftRig,
) => {
  const row: EffectRow = {
    ...w.pending(kind, target)!,
    conversationId: w.state.ownerId,
    ownerKind: "crew",
    state: "running",
    attempt: 1,
    availableAt: w.now,
    claimedBoot: BootId.make("boot-1"),
    lastError: null,
    outcome: null,
    settleAttempt: 0,
  };
  const shell = CrewShell.of({
    repository: () => Effect.die("not read"),
    onOneContainer: (_host, body) => body,
    run: (_host, body) =>
      Effect.sync(() => {
        const move = /'?(merge|reset)'? '?-q'? '?(--ff-only|--keep)'? '?([0-9a-f]{40})/u.exec(body);
        if (move) {
          rig.moves.push(`${move[1]} ${move[2]}`);
          rig.tree.head = move[3]!;
          rig.tree.outside = [];
        }
        // A checkout off the run's branch goes there only by the start's switch, and only settled.
        const onto = /'?switch'? '?-q'? (?:'?-[cC]'? )?'?([^'\s]+)/u.exec(body);
        if (onto && rig.checkout?.settled === true) {
          rig.moves.push(`switch ${rig.checkout.branch}`);
          rig.checkout.branch = onto[1]!;
        }
        const stdout = move
          ? "moved\tyes\n"
          : body.includes("symbolic-ref")
            ? `branch\t${rig.checkout?.branch ?? "main"}\n`
            : (body.includes("FETCH_HEAD") || body.includes("refs/remotes/origin/")) &&
                rig.fetched !== undefined
              ? `head\t${rig.fetched}\n`
              : [
                  `tree\t${rig.tree.head}`,
                  ...rig.tree.outside.map((commit) => `outside\t${commit}`),
                  ...rig.tree.unsaved.map((commit) => `unsaved\t${commit}`),
                ].join("\n");
        return { stdout, stderr: "", code: 0, timedOut: false };
      }),
  });
  const runner = ProcessRunner.ProcessRunner.of({
    run: ({ args }) =>
      Effect.sync(() => {
        rig.zcp.push(args);
        return {
          stdout: "",
          stderr: rig.refusal ?? "",
          code: ChildProcessSpawner.ExitCode(rig.refusal === undefined ? 0 : 1),
          timedOut: false,
          stdoutTruncated: false,
          stderrTruncated: false,
          stdoutInvalidUtf8: false,
          stderrInvalidUtf8: false,
        };
      }),
  });
  return Effect.gen(function* () {
    const cli = yield* ZeropsCli.make({ command: "zcp", baseArgs: [], cwd: "/var/www" }).pipe(
      Effect.provideService(ProcessRunner.ProcessRunner, runner),
    );
    const integration = yield* makeCrewIntegration.pipe(Effect.provideService(CrewShell, shell));
    const handler =
      kind === "crew.tree.start"
        ? yield* makeTreeStart.pipe(
            Effect.provideService(ZeropsCli.ZeropsCli, cli),
            Effect.provideService(CrewIntegration, integration),
            // The rig's trees have no copies on them yet: each stands where its tree put it.
            Effect.provideService(CrewWorkspace, treeOnlyWorkspace),
          )
        : yield* makeTreeHandBack.pipe(
            Effect.provideService(ZeropsCli.ZeropsCli, cli),
            Effect.provideService(CrewIntegration, integration),
          );
    const result = yield* handler.run(row);
    return result._tag === "Done" && result.outcome.kind === "ok" ? result.outcome.value : result;
  }).pipe(Effect.scoped, Effect.provideService(CrewStore, unusedStore));
};

const treeOnlyWorkspace = CrewWorkspace.of(
  (() => {
    const unused = () => Effect.die("no copy is touched");
    return {
      adopt: unused,
      create: unused,
      keepAndReset: unused,
      prepareDispatch: unused,
      followTree: () => Effect.succeed(undefined),
      freeze: unused,
      recover: unused,
      sweep: unused,
      standsOn: unused,
      cleanup: unused,
      orphanScan: unused,
      commitTurn: unused,
      trackedEdits: unused,
    };
  })(),
);

const unusedStore = CrewStore.of(
  (() => {
    const unused = () => Effect.die("no copy is read");
    return {
      requireLane: unused,
      putLane: unused,
      getLane: unused,
      updateLane: unused,
      deleteLane: unused,
      lanes: unused,
      lanesOnHost: unused,
    };
  })(),
);

const rows = (w: CrewWorld) => w.state.attention.map(({ id, text }) => [id, text]);

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |       : { ...run, draft: withoutTitle(decided.draft) }; →       : run;
it.effect(
  "CD101: A run that names a Draft starts each pool builder's tree at that Draft's head before its first task",
  () =>
    Effect.gen(function* () {
      const w = firstRunInDraft();
      expect([w.state.run, w.turns("lead")]).toEqual([null, []]);
      const placed = w.effects.flatMap(({ payload }) =>
        payload.kind === "crew.tree.start" ? [[payload.host, payload.branch, payload.head]] : [],
      );
      expect(placed).toEqual([
        ["apppool-1", "first-page", HEAD],
        ["apppool-2", "first-page", HEAD],
      ]);
      // The copy is cut from the tree, so the tree is asked for first, in the same lane.
      const onBackend = w.effects
        .filter(({ lane }) => lane === "git/backend")
        .map(({ payload }) => payload.kind);
      expect(onBackend).toEqual(["crew.tree.start", "crew.lane.create"]);

      // Run again after its boot died, it finds the tree at the head and moves nothing.
      const behind = draftRig();
      const answer = yield* runDraftEffect(w, "crew.tree.start", "backend", behind);
      const again = yield* runDraftEffect(w, "crew.tree.start", "backend", behind);
      expect([answer, again, behind.moves, behind.zcp[0]]).toEqual([
        { kind: "fast-forwarded" },
        { kind: "already-there" },
        ["merge --ff-only"],
        ["git", "apppool-1", "fetch", "origin", "refs/heads/first-page"],
      ]);
      w.settle("crew.tree.start", "apppool-1", { kind: "fast-forwarded" });
      expect(w.state.run).toBe(null);
      w.settle("crew.tree.start", "apppool-2", { kind: "already-there" });
      const { title: _title, ...draft } = OPEN;
      expect([w.state.run?.state, w.state.run?.draft, w.turns("lead")]).toEqual([
        "running",
        draft,
        ["goal"],
      ]);
      expect(w.lastTurnAs("lead")).toEqual(OTHER);
    }),
);

// witness: apps/server/src/zerops/crew/crewDraft.ts | if (read.unsaved.length > 0 || read.dirty) { → if (read.dirty) {
it.effect(
  "CD104: A tree holding work in no Draft moves nothing and the run does not begin on it",
  () =>
    Effect.gen(function* () {
      const w = firstRunInDraft();
      const holding = draftRig({ outside: [OWN], unsaved: [OWN] });
      const answer = yield* runDraftEffect(w, "crew.tree.start", "backend", holding);
      expect([answer, holding.moves]).toEqual([
        { kind: "holds-work", commits: [OWN], dirty: false },
        [],
      ]);
      w.settle("crew.tree.start", "apppool-1", answer as PlaceDraftAnswer);
      w.settle("crew.tree.start", "apppool-2", { kind: "already-there" });
      expect([w.state.run, w.turns("lead")]).toEqual([null, []]);
    }),
);

/** What the crew sent the Mate's conversation `mate-thread`, by its card's kind. */
const mateThreadCards = (w: CrewWorld) =>
  w.effects.flatMap((effect) =>
    effect.payload.kind === "crew.deliver" &&
    effect.payload.conversationId === "mate-thread" &&
    effect.payload.command._tag === "Send"
      ? [effect.payload.command.card?.kind ?? "message"]
      : [],
  );

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |     if (answer.kind === "holds-work" && unshipped === undefined && onCopy) { →     if (answer.kind === "holds-work" && unshipped !== undefined && onCopy) {
it("CD-STARTHELD: A start whose builder's copy holds work no Draft has waits on the Mate: the Mate's conversation is asked to land or discard it, the person is shown no Needs you, the crew keeps the Board task it was given, and the Mate's start again sends the tree to the Draft once more, where a clean copy begins the run for that task; breaks: a task given from the Board is taken, the crew drops its start and nothing runs, while the person is told to land a copy only the Mate can reach", () => {
  const w = new CrewWorld().apply(home(lead(), poolWriter("backend")));
  w.tell({
    _tag: "Press",
    press: {
      _tag: "start",
      ...OPTIONS,
      draft: { number: 3 },
      from: { conversationId: "mate-thread", task: "board-1" },
    },
    door: { refusal: null },
    changes: [DRAFT],
  });
  w.settle("crew.tree.start", "apppool-1", {
    kind: "holds-work",
    commits: [],
    dirty: true,
    copy: "backend",
  });
  const held = crewSnapshotOf(w.state, VIEW);
  expect([
    mateThreadCards(w),
    held.attention,
    held.starting?.task,
    held.starting?.held?.map(({ handle }) => handle),
    heldBoardTasks(w.state),
    w.state.run,
  ]).toEqual([["question"], [], "board-1", ["backend"], [["board-1", "waits"]], null]);
  w.press({ _tag: "startAgain" });
  w.settle("crew.tree.start", "apppool-1", { kind: "already-there" });
  expect([w.state.run?.state, w.state.run?.from?.task, w.state.starting]).toEqual([
    "running",
    "board-1",
    null,
  ]);
});

// witness: apps/server/src/zerops/crew/CrewWorkspace.ts | if (copy.tip === copy.head || copy.dirty) return "tip"; → if (copy.tip === copy.head) return "tip";
it("CD102: A builder's copy with no work of its own starts its task at its tree's head, and one that holds edits nobody saved goes on from them, resting at its last landing or not; breaks: a piece whose save was refused can never start again, its own edits in its way, and its Continue does nothing", () => {
  const copy = { tip: COMMIT, head: HEAD, lastLanding: null, dirty: false, ownWork: false };
  expect([
    dispatchStart(copy),
    dispatchStart({ ...copy, tip: HEAD }),
    dispatchStart({ ...copy, ownWork: true }),
    dispatchStart({ ...copy, dirty: true }),
    dispatchStart({ ...copy, lastLanding: COMMIT, ownWork: true }),
    dispatchStart({ ...copy, lastLanding: COMMIT, dirty: true }),
  ]).toEqual(["head", "tip", "tip", "tip", "head", "tip"]);
});

/** A run in a Draft with one landing on its builder's tree, finished by the person. */
const finishedInDraft = (...others: ReadonlyArray<CrewMemberSpec>) => {
  const w = new CrewWorld();
  w.apply(home(poolWriter("backend"), ...others));
  w.tell({
    _tag: "Press",
    press: {
      _tag: "start",
      ...OPTIONS,
      from: { conversationId: "mate-thread" },
      draft: { number: 3 },
    },
    door: { refusal: null },
    changes: [DRAFT],
  });
  w.settle("crew.tree.start", "backend", { kind: "already-there" });
  for (const member of others)
    w.settle("crew.tree.start", member.handle, { kind: "already-there" });
  newTask(w, "backend", "Navigation");
  w.start("backend");
  finish(w, "backend");
  landIt(w, 1);
  const runId = w.state.run!.id;
  const pressFinish = () =>
    w.tell({
      _tag: "Press",
      press: { _tag: "finish", runId },
      door: { refusal: null },
      changes: [DRAFT],
      finishRead: {
        runId,
        integrations: [
          {
            draft: { host: "apppool-1", branch: "crewtree/backend", head: COMMIT },
            commits: [COMMIT],
          },
        ],
      },
    });
  const reports = () =>
    w.delivered.flatMap(({ command, handle }) =>
      handle === null && command._tag === "Send" ? [command.card?.runEnd?.end] : [],
    );
  const pushes = () =>
    w.effects.flatMap(({ payload }) => (payload.kind === "crew.tree.handBack" ? [payload] : []));
  pressFinish();
  return { w, pressFinish, reports, pushes };
};

const endWithReturns = (stop = false) => {
  const { w } = finishedInDraft();
  w.poolLends = false;
  if (stop) w.press({ _tag: "stop", runId: w.state.run!.id });
  else w.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  return w;
};

const reportTexts = (w: CrewWorld) =>
  w.delivered.flatMap(({ command }) =>
    command._tag === "Send" && command.card?.kind === "run-end" ? [command.text] : [],
  );

const keptWork = {
  _tag: "lease-kept",
  reason: "private diagnostic",
  unsaved: { files: 1, names: ["upload.png"], commits: 1 },
} as const;

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | owed.copies.some((copy) => copy.answer === undefined) → false
it("CD-REPORTCOPIES: The report follows the returns and names the work that stayed", () => {
  for (const stop of [false, true]) {
    const w = endWithReturns(stop);
    expect(reportTexts(w)).toHaveLength(0);
    w.state = JSON.parse(JSON.stringify(w.state));
    w.settle("crew.copy.release", "backend", keptWork);
    expect(reportTexts(w)).toHaveLength(1);
    expect(reportTexts(w)[0]).toContain(
      "one file saved nowhere else, `upload.png`, and one commit",
    );
    expect(reportTexts(w)[0]).not.toContain(keptWork.reason);
    expect(w.state.lastError).toBeNull();
    expect(w.armed("run-report")).toEqual([]);
  }
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | b.arm("run-report", run.id, owed.deadline, → b.arm("run-report", run.id, b.now + 120_000,
it("CD-REPORTCLOCK: A restart or a late answer cannot extend or repeat the report", () => {
  const w = endWithReturns();
  const key = w.state.run!.id;
  const dueAt = w.now + 120_000;
  expect(w.armed("run-report")).toEqual([{ key, dueAt }]);
  w.state = JSON.parse(JSON.stringify(w.state));
  w.fire("run-report", key);
  restarted(w.advance(110_000));
  expect(w.armed("run-report")).toEqual([{ key, dueAt }]);
  w.advance(10_000).fire("run-report", key);
  expect(reportTexts(w)[0]).toContain("has not heard whether");
  expect(reportTexts(w)[0]).not.toContain("crew_return_copy");
  w.settle("crew.copy.release", "backend", keptWork);
  expect(w.state.lastError?.text).toContain("upload.png");
  expect(reportTexts(w)).toHaveLength(1);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | state.run.reportOwed || Object.values(state.effects).some(isRunReport) → Object.values(state.effects).some(isRunReport)
it("CD-REPORTTURN: The next crew waits from the end through shipping", () => {
  const w = new CrewWorld().apply(home(poolWriter("backend"), poolWriter("frontend", "apppool-2")));
  w.press({ _tag: "start", ...OPTIONS, from: { conversationId: "mate-thread" } });
  for (const handle of ["backend", "frontend"])
    w.settle("crew.tree.start", handle, { kind: "already-there" });
  w.poolLends = false;
  w.press({ _tag: "stop", runId: w.state.run!.id });
  w.settle("crew.copy.release", "backend", { _tag: "removed" });
  expect(handOver(w.state)).toEqual({ kind: "telling" });
  expect(reportTexts(w)).toHaveLength(0);
  w.fail("crew.copy.release", "frontend", "failed");
  expect(reportTexts(w)[0]).toContain("What it holds is unknown.");
  expect(handOver(w.state)).toEqual({ kind: "telling" });
  w.state = JSON.parse(JSON.stringify(w.state));
  w.settleAll(
    "crew.deliver",
    (command) => command._tag === "Send" && command.card?.kind === "run-end",
    { runId: "shipping" },
  );
  expect(handOver(w.state)).toEqual({
    kind: "shipping",
    conversationId: "mate-thread",
    runId: "shipping",
  });
});

// witness: apps/server/src/zerops/crew/engine/decide.copies.ts | kept.leaseId !== member.leaseId → false
it("CD-RETURNASK: Only the reporting Mate can ask for this idle copy again", () => {
  const w = endWithReturns();
  const ref = w.pending("crew.copy.release", "backend")!.effectId;
  w.settle("crew.copy.release", "backend", keptWork);
  expect(reportTexts(w)[0]).toContain(`ref="${ref}"`);
  const ask = (caller = "mate-thread") => {
    w.tell({
      _tag: "ReturnCopy",
      caller: ConversationId.make(caller),
      run: w.state.run!.id,
      handle: "backend",
      ref,
    });
    return w.reply();
  };
  expect(ask("other")?.isError).toBe(true);
  const kept = w.state;
  w.state = {
    ...kept,
    members: { ...kept.members, backend: { ...kept.members.backend!, leaseId: "replacement" } },
  };
  expect(ask()?.isError).toBe(true);
  expect(w.pending("crew.copy.release")).toBeUndefined();
  w.state = kept;
  restarted(w);
  w.settle("crew.sweep", "backend", { swept: false, copy: { _tag: "held" } });
  const again = w.pending("crew.copy.release", "backend")!.effectId;
  expect(ask()?.text).toContain("already asking");
  w.settle("crew.copy.release", "backend", keptWork);
  expect(retainedCopy(w.state.members.backend!, w.state.run!.id)?.ref).toBe(again);
  w.state = kept;
  expect(ask()?.isError).toBe(false);
  expect(ask()?.text).toContain("already asking");
  expect(w.effects.filter((x) => x.kind === "crew.copy.release")).toHaveLength(1);
  w.settle("crew.copy.release", "backend", { _tag: "removed" });
  expect(ask()?.text).toContain("already gone back");
});

// witness: apps/server/src/zerops/crew/engine/project.ts | open: isAtWork(state), → open: runningRun(state) !== undefined,
it("CD-RUNPHASE: The run names its phase and working turn from setup through hand-back", () => {
  const w = new CrewWorld().apply(home(lead(), writer("backend")));
  w.mainAtOrigin = false;
  const read = (world: CrewWorld) => {
    const frame = Schema.decodeUnknownSync(CrewSnapshot)(crewSnapshotOf(world.state, VIEW));
    return [frame.phase, frame.open];
  };
  const seen = [read(w)];
  w.tell({
    _tag: "Press",
    press: { _tag: "start", ...OPTIONS, goal: "Build a menu" },
    door: { refusal: null },
    otherAtWork: true,
  });
  seen.push(read(w));
  w.tell({ _tag: "YourTurn" }, { kind: "engine" });
  seen.push(read(w));
  w.settle("crew.tree.start", "backend", { kind: "already-there" });
  seen.push(read(w));
  const previous = w.state.run!.id;
  w.press({ _tag: "stop", runId: previous });
  w.press({ _tag: "start", ...OPTIONS });
  expect(w.press({ _tag: "stop", runId: previous })._tag).toBe("Reject");
  expect(w.state.run).toMatchObject({ id: previous, state: "stopped" });
  seen.push(read(w));
  const { w: shared } = finishedInDraft(poolWriter("frontend", "apppool-2"));
  shared.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  expect(read(shared)).toEqual(["wrapping-up", true]);
  shared.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  expect(read(shared)).toEqual(["none", false]);
  const { w: draft, pressFinish } = finishedInDraft();
  const runId = draft.state.run!.id;
  seen.push(read(draft));
  draft.press({ _tag: "pause", runId });
  seen.push(read(draft));
  draft.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  seen.push(read(draft));
  draft.press({ _tag: "resume", runId });
  seen.push(read(draft));
  pressFinish();
  seen.push(read(draft));
  expect(seen).toEqual([
    ["none", false],
    ["up-next", false],
    ["starting", true],
    ["running", true],
    ["starting", true],
    ["wrapping-up", true],
    ["paused-wrapping-up", true],
    ["paused", true],
    ["running", true],
    ["none", false],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/evolve.ts | run: { ...run, ...event.set } → run: { ...run, ...(event.set.state === "paused" ? { handBack: null } : {}), ...event.set }
it("CD-RUNREPLAY: Yesterday's run replays into the same turn, waits and report", () => {
  const { w, reports } = finishedInDraft();
  w.poolLends = false;
  const runId = w.state.run!.id;
  const before = w.state;
  const log = [];
  const seen = [];
  for (const [move, patches] of [
    [
      () => w.press({ _tag: "pause", runId }),
      [
        {
          state: "paused",
          reason: "person",
          reasonDetail: null,
          keptMs: 0,
          since: null,
          pausedAt: w.now,
        },
      ],
    ],
    [
      () => w.press({ _tag: "resume", runId }),
      [{ state: "running", reason: null, reasonDetail: null, pausedAt: null, options: OPTIONS }],
    ],
    [
      () => w.settle("crew.tree.handBack", "backend", { kind: "pushed" }),
      [{ handBack: null }, { state: "finished", keptMs: 0, since: null }],
    ],
  ] as const) {
    const decision = move();
    if (decision._tag !== "Accept") throw new Error("expected recorded events");
    expect(
      decision.step.events.flatMap((event) =>
        event._tag === "RunUpdated" && ("state" in event.set || "handBack" in event.set)
          ? [event.set]
          : [],
      ),
    ).toEqual(patches);
    log.push(
      ...stampCrewEvents(
        w.state.headSeq - decision.step.events.length,
        { conversationId: before.ownerId, commandId: "replayed-command" },
        decision.step.events,
        w.now,
      ),
    );
    const snapshot: CrewState = JSON.parse(JSON.stringify(w.state));
    const folded = log.reduce(evolveCrew, before);
    expect(folded).toEqual(snapshot);
    const frame = crewSnapshotOf(folded, VIEW);
    seen.push([frame.phase, frame.open, folded.run?.handBack?.hosts, handOver(folded)]);
  }
  w.state = log.reduce(evolveCrew, before);
  restarted(w);
  w.settle("crew.copy.release", "backend", { _tag: "removed" });
  w.press({ _tag: "finish", runId });
  expect([seen, reports().length, w.rejection()]).toEqual([
    [
      ["paused-wrapping-up", true, ["apppool-1"], null],
      ["wrapping-up", true, ["apppool-1"], null],
      ["none", false, undefined, { kind: "telling" }],
    ],
    1,
    "wrong-state",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/effects/shared.ts | return refusal?.kind === "fetch-refused" || refusal?.kind === "push-refused" → return refusal?.kind === "other-branch"
it.effect(
  "CD-GITAGAIN: A builder's tree whose fetch or push of its Draft did not go through is tried again by the crew itself, and goes on where the next try gets there; breaks: one platform timeout stopped a builder's next task and every landing until a person found and pressed Try again",
  () =>
    Effect.gen(function* () {
      const refusal = "zcp git: Lease apppool-1 was not reached: API request timed out";
      const rig: DraftRig = { ...draftRig(), refusal };
      const starting = firstRunInDraft();
      const { w: finishing } = finishedInDraft();
      expect([
        yield* runDraftEffect(starting, "crew.tree.start", "backend", rig),
        yield* runDraftEffect(finishing, "crew.tree.handBack", "backend", rig),
      ]).toEqual([
        { _tag: "Retry", reason: refusal },
        { _tag: "Retry", reason: refusal },
      ]);
      delete rig.refusal;
      expect([
        yield* runDraftEffect(starting, "crew.tree.start", "backend", rig),
        yield* runDraftEffect(finishing, "crew.tree.handBack", "backend", rig),
      ]).toEqual([{ kind: "fast-forwarded" }, { kind: "pushed" }]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | const words = answer.kind === "followed" ? undefined : handBackRefusalWords(answer, asked.title); → const words = undefined as string | undefined;
it.effect(
  "CD103: A run that names a Draft finishes only once its head is in the Draft's branch, and reports that Draft",
  () =>
    Effect.gen(function* () {
      const { w, pressFinish, reports, pushes } = finishedInDraft();
      // Pressed again meanwhile, it hands nothing over twice.
      pressFinish();
      expect(pushes()).toEqual([
        {
          kind: "crew.tree.handBack",
          handle: "backend",
          host: "apppool-1",
          branch: "first-page",
          head: COMMIT,
          follow: { landed: [COMMIT] },
        },
      ]);
      expect([w.state.run?.state, reports()]).toEqual(["running", []]);
      const rig = draftRig();
      const pushed = yield* runDraftEffect(w, "crew.tree.handBack", "backend", rig);
      const again = yield* runDraftEffect(w, "crew.tree.handBack", "backend", rig);
      // The push is a fast-forward of one commit onto one branch, so the same one again changes nothing.
      const push = ["git", "apppool-1", "push", "origin", `${COMMIT}:refs/heads/first-page`];
      expect([pushed, again, rig.zcp, rig.moves]).toEqual([
        { kind: "pushed" },
        { kind: "pushed" },
        [push, push],
        [],
      ]);

      w.settle("crew.tree.handBack", "backend", { kind: "draft-moved" });
      expect([w.state.run?.state, reports(), rows(w).map(([id]) => id)]).toEqual([
        "running",
        [],
        ["draft-finish:apppool-1"],
      ]);

      pressFinish();
      w.settle("crew.tree.handBack", "backend", { kind: "pushed" });
      expect([w.state.run?.state, rows(w), reports()]).toEqual([
        "finished",
        [],
        [
          {
            kind: "draft",
            drafts: [{ host: "apppool-1", branch: "first-page", head: COMMIT, number: 3 }],
            holding: [],
          },
        ],
      ]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/project.ts |     state: runPhase(state) === "wrapping-up" ? "finishing" : run.state, →     state: run.state,
it("CD-WRAPPINGUP: From its finish until its last push came back a run reads as wrapping up, refused one works again with the row that says why, and one paused meanwhile reads paused; breaks: the card says the crew still builds for as long as the push takes", () => {
  const { w, pressFinish } = finishedInDraft();
  const frame = () => {
    const { run, attention } = crewSnapshotOf(w.state, VIEW);
    return [run?.state, attention.map(({ id }) => id)];
  };
  const runId = w.state.run!.id;
  const seen = [frame()];
  w.press({ _tag: "pause", runId });
  seen.push(frame());
  w.press({ _tag: "resume", runId });
  seen.push(frame());
  w.settle("crew.tree.handBack", "backend", { kind: "draft-moved" });
  seen.push(frame());
  pressFinish();
  seen.push(frame());
  w.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  seen.push(frame());
  expect(seen).toEqual([
    ["finishing", []],
    ["paused", []],
    ["finishing", []],
    ["running", ["draft-finish:apppool-1"]],
    ["finishing", []],
    ["finished", []],
  ]);
});

/** The Draft each of the crew's turns in the Mate's conversation names, by its card's kind. */
const toMateAbout = (w: CrewWorld) =>
  w.effects.flatMap((effect) =>
    effect.payload.kind === "crew.deliver" &&
    effect.payload.conversationId === "mate-thread" &&
    effect.payload.command._tag === "Send"
      ? [[effect.payload.command.card?.kind ?? "message", effect.payload.command.about ?? null]]
      : [],
  );

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | ): void => tellMate(b, to, sent, principal, run.draft?.number); → ): void => tellMate(b, to, sent, principal);
it("CD-REPORTDRAFT: What the crew tells its Mate about the Draft its run works in names that Draft: the run's report and its copy left behind the Draft; a builder's question of the platform names none; breaks: the Mate's turn that pushes a finished run's last pieces to its Draft is about nothing, so the Draft offers Accept and merge, and the push voids the Accept", () => {
  const { w } = finishedInDraft();
  w.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  const behind = landingHandedBack({ from: { conversationId: "mate-thread" } });
  behind.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  behind.settle("crew.draft.copy", undefined, MATE_COPIES);
  const asks = new CrewWorld();
  asksMateFor(asks, "mate");
  expect([toMateAbout(w), toMateAbout(behind), toMateAbout(asks)]).toEqual([
    [["run-end", 3]],
    [["question", 3]],
    [["question", null]],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |       ? { ...verified, draft: { ...verified.draft, head } } →       ? verified
it("CD127: A finish whose Draft moved while its head was on the way follows it once, then finishes and reports the Draft at the head its tree took the move in at; breaks: a crew whose Draft moved stops at its finish, or reports a head the Draft does not stand at", () => {
  const { w, reports, pushes } = finishedInDraft();
  const merged = "a".repeat(40);
  expect(pushes().map((payload) => payload.follow)).toEqual([{ landed: [COMMIT] }]);
  w.settle("crew.tree.handBack", "backend", { kind: "followed", head: merged });
  expect([w.state.run?.state, w.state.run?.draft?.head, rows(w), reports()]).toEqual([
    "finished",
    merged,
    [],
    [
      {
        kind: "draft",
        drafts: [{ host: "apppool-1", branch: "first-page", head: merged, number: 3 }],
        holding: [],
      },
    ],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | return sharedBranch(state, run).handed.includes(task.landedCommit) ? undefined : "draft"; → return undefined;
it("CD121: In a Draft two builders' pool trees share, a landing goes to the Draft at once, and a task that depends on it starts on another builder's tree only once the Draft holds it and that tree has followed the Draft; breaks: the dependent starts on a copy without the work it depends on and blocks", () => {
  const w = new CrewWorld();
  w.apply(home(poolWriter("backend"), poolWriter("frontend", "apppool-2")));
  w.tell({
    _tag: "Press",
    press: { _tag: "start", ...OPTIONS, draft: { number: 3 } },
    door: { refusal: null },
    changes: [DRAFT],
  });
  w.settle("crew.tree.start", "backend", { kind: "already-there" });
  w.settle("crew.tree.start", "frontend", { kind: "already-there" });
  newTask(w, "backend", "Endpoint");
  w.start("backend");
  newTask(w, "frontend", "Page", PERSON, [w.task(1).id]);
  finish(w, "backend");
  landIt(w, 1);
  const landed = "c".repeat(40);
  const asked = () =>
    w.effects.flatMap(({ payload }) =>
      payload.kind === "crew.tree.handBack" || payload.kind === "crew.tree.start"
        ? [[payload.kind, payload.host, payload.head]]
        : payload.kind === "crew.lane.reset"
          ? [[payload.kind, payload.handle]]
          : [],
    );
  expect([asked(), w.turns("frontend")]).toEqual([
    [["crew.tree.handBack", "apppool-1", landed]],
    [],
  ]);
  w.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  expect([asked(), w.turns("frontend")]).toEqual([[["crew.tree.start", "apppool-2", landed]], []]);
  w.settle("crew.tree.start", "frontend", { kind: "fast-forwarded" });
  expect(asked()).toEqual([["crew.lane.reset", "frontend"]]);
  w.start("frontend");
  expect(w.turns("frontend")).toEqual(["task"]);
});

/** Two builders on pool trees in a Draft: the backend's landing is on its way to the Draft. */
const landingHandedBack = (from: { readonly from?: { readonly conversationId: string } } = {}) => {
  const w = new CrewWorld();
  w.apply(home(poolWriter("backend"), poolWriter("frontend", "apppool-2")));
  w.tell({
    _tag: "Press",
    press: { _tag: "start", ...OPTIONS, draft: { number: 3 }, ...from },
    door: { refusal: null },
    changes: [DRAFT],
  });
  w.settle("crew.tree.start", "backend", { kind: "already-there" });
  w.settle("crew.tree.start", "frontend", { kind: "already-there" });
  newTask(w, "backend", "Endpoint");
  w.start("backend");
  newTask(w, "frontend", "Page", PERSON, [w.task(1).id]);
  finish(w, "backend");
  landIt(w, 1);
  return w;
};

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | const head = answer.kind === "followed" ? answer.head : asked.head; → const head = asked.head;
it("CD125: In a Draft two builders' pool trees share, a landing whose Draft moved meanwhile is followed, not reported: the Draft then stands at the head its tree took the move in at, holding the landing, and the other builder's tree follows it there before the task that depends on it starts; breaks: a Draft that moved under the crew stops that builder for the rest of the run, or the crew hands later work onto a head the Draft no longer has", () => {
  const w = landingHandedBack();
  const landed = "c".repeat(40);
  const merged = "a".repeat(40);
  expect(w.pending("crew.tree.handBack", "backend")?.payload).toMatchObject({
    head: landed,
    follow: { landed: [landed] },
  });
  w.settle("crew.tree.handBack", "backend", { kind: "followed", head: merged });
  expect([
    w.state.run?.draft?.head,
    w.state.run?.draft?.handed,
    w.state.hosts["apppool-1"]?.integration?.head,
    rows(w),
  ]).toEqual([merged, [landed], merged, []]);
  expect(w.pending("crew.tree.start", "frontend")?.payload).toMatchObject({ head: merged });
  w.settle("crew.tree.start", "frontend", { kind: "fast-forwarded" });
  w.start("frontend");
  expect(w.turns("frontend")).toEqual(["task"]);
});

/**
 * The backend's landing hand-back run through its handler over a tree holding `unsaved`: HQ refuses
 * its first `movedPushes` pushes as moved, and the tree's merge of the Draft's new head `merge`s.
 */
const followThroughHandBack = (
  w: CrewWorld,
  unsaved: ReadonlyArray<string>,
  merge: "merged" | "clashes",
  movedPushes: number,
) => {
  const landed = "c".repeat(40);
  const pushed: Array<string> = [];
  const seen = { merges: 0, undone: 0 };
  const shell = CrewShell.of({
    repository: () => Effect.die("not read"),
    onOneContainer: (_host, body) => body,
    run: (_host, body) =>
      Effect.sync(() => {
        const tree = [
          `tree\t${landed}`,
          `outside\t${landed}`,
          ...unsaved.map((commit) => `unsaved\t${commit}`),
        ];
        if (body.includes("--no-edit")) seen.merges += 1;
        if (body.includes("--keep")) seen.undone += 1;
        const stdout = body.includes("FETCH_HEAD")
          ? `draft\t${"d".repeat(40)}`
          : body.includes("--no-edit")
            ? merge === "merged"
              ? `merged\t${"a".repeat(40)}`
              : "path\tsrc/api.ts\nclashes\tyes"
            : body.includes("--keep")
              ? ""
              : tree.join("\n");
        return { stdout, stderr: "", code: 0, timedOut: false };
      }),
  });
  const runner = ProcessRunner.ProcessRunner.of({
    run: ({ args }) =>
      Effect.sync(() => {
        const refused = args.includes("push") && pushed.push(args.at(-1)!) <= movedPushes;
        return {
          stdout: "",
          stderr: refused ? " ! [rejected]        x -> first-page (fetch first)" : "",
          code: ChildProcessSpawner.ExitCode(refused ? 1 : 0),
          timedOut: false,
          stdoutTruncated: false,
          stderrTruncated: false,
          stdoutInvalidUtf8: false,
          stderrInvalidUtf8: false,
        };
      }),
  });
  const row: EffectRow = {
    ...w.pending("crew.tree.handBack", "backend")!,
    conversationId: w.state.ownerId,
    ownerKind: "crew",
    state: "running",
    attempt: 1,
    availableAt: w.now,
    claimedBoot: BootId.make("boot-1"),
    lastError: null,
    outcome: null,
    settleAttempt: 0,
  };
  return Effect.gen(function* () {
    const cli = yield* ZeropsCli.make({ command: "zcp", baseArgs: [], cwd: "/var/www" }).pipe(
      Effect.provideService(ProcessRunner.ProcessRunner, runner),
    );
    const integration = yield* makeCrewIntegration.pipe(Effect.provideService(CrewShell, shell));
    const handler = yield* makeTreeHandBack.pipe(
      Effect.provideService(ZeropsCli.ZeropsCli, cli),
      Effect.provideService(CrewIntegration, integration),
    );
    const result = yield* handler.run(row);
    const value =
      result._tag === "Done" && result.outcome.kind === "ok"
        ? (result.outcome.value as { readonly kind: string; readonly follow?: { kind: string } })
        : undefined;
    // A Draft that moved and its tree could not follow names why: `draft-moved:<why>`.
    const answer =
      value === undefined
        ? result._tag
        : [value.kind, ...(value.follow === undefined ? [] : [value.follow.kind])].join(":");
    return { answer, pushed, ...seen };
  }).pipe(Effect.scoped, Effect.provideService(CrewStore, unusedStore));
};

// witness: apps/server/src/zerops/crew/crewDraft.ts | const others = read.unsaved.filter((commit) => !landed.includes(commit)); → const others = read.unsaved.filter(() => false);
it.effect(
  "CD126: A landing's tree follows a Draft that moved under it only over the run's own landings the Draft lacks: it merges the Draft's new head and hands that head once more, and a second move, a clash or anyone else's commit on the tree ends it refused, never merged past; breaks: someone else's work on the tree goes into the Draft, or the crew pushes to a moving Draft without end",
  () =>
    Effect.gen(function* () {
      const w = landingHandedBack();
      const landed = "c".repeat(40);
      const follow = (
        unsaved: ReadonlyArray<string>,
        merge: "merged" | "clashes",
        movedPushes: number,
      ) =>
        Effect.map(
          followThroughHandBack(w, unsaved, merge, movedPushes),
          ({ answer, merges, pushed }) => [answer, merges, pushed],
        );
      const toLanded = `${landed}:refs/heads/first-page`;
      const toMerged = `${"a".repeat(40)}:refs/heads/first-page`;
      expect([
        yield* follow([landed], "merged", 1),
        yield* follow([landed], "merged", 2),
        yield* follow([landed], "clashes", 1),
        yield* follow([landed, OWN], "merged", 1),
      ]).toEqual([
        ["followed", 1, [toLanded, toMerged]],
        ["draft-moved", 1, [toLanded, toMerged]],
        ["draft-moved:clashes", 1, [toLanded]],
        ["draft-moved:holds-work", 0, [toLanded]],
      ]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/effects/treeHandBack.ts | if (caught.from !== caught.head) yield* integration.undoCatchUp(host, caught); → if (caught.from === caught.head) yield* integration.undoCatchUp(host, caught);
it.effect(
  "CD128: A tree's merge of a moved Draft that did not reach the Draft is undone, so the tree holds only its landings for the next try; one that reached it stays; breaks: every later try finds the crew's own merge on the tree and refuses it as someone else's work",
  () =>
    Effect.gen(function* () {
      const w = landingHandedBack();
      const undone = (movedPushes: number) =>
        Effect.map(followThroughHandBack(w, ["c".repeat(40)], "merged", movedPushes), (seen) => [
          seen.answer,
          seen.undone,
        ]);
      expect([yield* undone(1), yield* undone(2)]).toEqual([
        ["followed", 0],
        ["draft-moved", 1],
      ]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (b.state.attention.some((row) => row.id === draftRowId("follow", host))) continue; → if (b.state.attention.some((row) => row.id === draftRowId("follow", ""))) continue;
it("CD129: A builder whose landing its Draft refused waits on a row whose Try again hands its tree's landings the Draft lacks once more, a moved Draft followed, and the row is gone once the Draft holds them; breaks: the row's press lets the builder follow the Draft without its landing and refuses again", () => {
  const w = landingHandedBack();
  const landed = "c".repeat(40);
  const merged = "a".repeat(40);
  w.settle("crew.tree.handBack", "backend", { kind: "draft-moved" });
  const handedAgain = () => w.pending("crew.tree.handBack", "backend") !== undefined;
  const view = {
    crews: [],
    nowMs: w.now,
    epoch: 1,
    logins: {},
    devHosts: {},
    memory: {},
    context: {},
  };
  const row = () =>
    crewSnapshotOf(w.state, view)
      .attention.filter((entry) => entry.taskId === null)
      .map((entry) => [entry.id, entry.kind]);
  expect([row(), handedAgain()]).toEqual([
    [["draft-follow:apppool-1", "draft-follow-refused"]],
    false,
  ]);
  w.press({ _tag: "operationContinue", handle: "backend", operationId: "draft-follow:apppool-1" });
  expect(w.pending("crew.tree.handBack", "backend")?.payload).toMatchObject({
    head: landed,
    follow: { landed: [landed] },
  });
  w.settle("crew.tree.handBack", "backend", { kind: "followed", head: merged });
  expect([row(), w.state.run?.draft?.handed, w.state.run?.draft?.head]).toEqual([
    [],
    [landed],
    merged,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |   if (owed.length > 0) { →   if (owed.length > 1) {
it("CD130: A landing made with no run on reaches the Draft before the next run in it begins: its tree hands it there first, and a piece that depends on it starts on another builder's tree only once that tree followed the Draft holding it; breaks: the next run counts the landing as in the Draft and the piece builds on a copy without it", () => {
  const w = new CrewWorld();
  w.apply(home(poolWriter("backend"), poolWriter("frontend", "apppool-2")));
  const landed = "c".repeat(40);
  const merged = "a".repeat(40);
  const startInDraft = () =>
    w.tell({
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, draft: { number: 3 } },
      door: { refusal: null },
      changes: [DRAFT],
    });
  startInDraft();
  w.settle("crew.tree.start", "backend", { kind: "already-there" });
  w.settle("crew.tree.start", "frontend", { kind: "already-there" });
  w.press({ _tag: "stop", runId: w.state.run!.id });
  newTask(w, "backend", "Endpoint");
  w.start("backend");
  finish(w, "backend");
  // zcp keeps a copy whose landing no branch of the origin holds yet.
  w.poolLends = false;
  landIt(w, 1);
  w.settle("crew.copy.release", "backend", {
    _tag: "lease-kept",
    reason: "1 commit not pushed",
    unsaved: { files: 0, commits: 1 },
  });
  w.poolLends = true;
  newTask(w, "frontend", "Page", PERSON, [w.task(1).id]);

  w.advance(60_000);
  startInDraft();
  const asked = () =>
    w.effects.flatMap(({ payload }) =>
      payload.kind === "crew.tree.handBack" || payload.kind === "crew.tree.start"
        ? [[payload.kind, payload.host, payload.head]]
        : [],
    );
  expect(asked()).toEqual([
    ["crew.tree.handBack", "apppool-1", landed],
    ["crew.tree.start", "apppool-2", HEAD],
  ]);
  w.settle("crew.tree.start", "frontend", { kind: "already-there" });
  w.settle("crew.tree.handBack", "backend", { kind: "followed", head: merged });
  expect([w.state.run?.state, asked()]).toEqual([
    "stopped",
    [["crew.tree.start", "apppool-1", merged]],
  ]);
  w.settle("crew.tree.start", "backend", { kind: "already-there" });
  expect([w.state.run?.state, w.state.run?.draft?.head, w.state.run?.draft?.handed]).toEqual([
    "running",
    merged,
    [landed],
  ]);
  expect(asked()).toEqual([["crew.tree.start", "apppool-2", merged]]);
  w.settle("crew.tree.start", "frontend", { kind: "fast-forwarded" });
  w.start("frontend");
  expect(w.turns("frontend")).toEqual(["task"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | return member?.pool != null && member.host !== task.landedHost && pool ? "draft-run" : undefined; → return undefined;
it("CD124: A piece added while no run is on that depends on work landed on another builder's pool copy waits, its row naming that work, and starts once a run's Start in the Draft brought its copy there; breaks: it starts at once on a copy without the work it depends on, and that work is thrown away", () => {
  const w = new CrewWorld();
  w.apply(home(poolWriter("backend"), poolWriter("frontend", "apppool-2")));
  const landed = "c".repeat(40);
  const startInDraft = (head: string) => {
    w.tell({
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, draft: { number: 3 } },
      door: { refusal: null },
      changes: [{ ...DRAFT, repos: [{ repo: "app", head }] }],
    });
    w.settle("crew.tree.start", "backend", { kind: "already-there" });
  };
  startInDraft(HEAD);
  w.settle("crew.tree.start", "frontend", { kind: "already-there" });
  newTask(w, "backend", "Endpoint");
  w.start("backend");
  finish(w, "backend");
  landIt(w, 1);
  w.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  w.press({ _tag: "stop", runId: w.state.run!.id });

  newTask(w, "frontend", "Page", PERSON, [w.task(1).id]);
  const view = {
    crews: [],
    nowMs: w.now,
    epoch: 1,
    logins: {},
    devHosts: {},
    memory: {},
    context: {},
  };
  const waits = () =>
    crewSnapshotOf(w.state, view)
      .attention.filter((row) => row.taskId === w.task(2).id)
      .map((row) => [row.kind, row.text]);
  const starts = () => w.pending("crew.lane.reset", "frontend") !== undefined;
  expect([starts(), waits()]).toEqual([false, [["dependency-elsewhere", "Endpoint"]]]);

  w.advance(60_000);
  startInDraft(landed);
  expect(starts()).toBe(false);
  w.settle("crew.tree.start", "frontend", { kind: "fast-forwarded" });
  w.start("frontend");
  expect([w.turns("frontend"), waits()]).toEqual([["task"], []]);
});

/** A builder on a pool whose copy nobody has acquired yet: Apply asks for it after it answers. */
const comingWriter = (handle: string) => {
  const { host: _host, ...spec } = writer(handle, { pool: "apppool" });
  return spec;
};
const acquired = (host: string) =>
  ({
    _tag: "acquired",
    host,
    leaseId: `lease-${host}`,
    container: `node-id-${host.split("-").at(-1)}.runtime.apppool.zerops`,
    read: { crewPorts: [], integration: null },
  }) as const;
const copyOf = (w: CrewWorld, handle: string) => {
  const member = w.state.members[handle];
  return [member?.host, member?.lane?.state, member?.lane?.detail];
};

// witness: apps/server/src/zerops/crew/engine/decide.copies.ts |   isAtWork(state) || openTaskOf(state, member.handle) !== undefined; →   isAtWork(state) || openTaskOf(state, member.handle) === undefined;
it("CD-COPYIDLE: A pool builder holds a copy only while its crew works: Apply asks for none, a run's start asks for one and begins once its tree stands there, and the run's end gives it back by its lease, the builder holding none after; breaks: a crew that ran once holds its pool's copies for days, and the person is told every copy is taken", () => {
  const w = new CrewWorld().apply(home(comingWriter("backend")));
  const acquires = () => w.effects.filter((effect) => effect.kind === "crew.copy.acquire").length;
  expect([copyOf(w, "backend"), acquires()]).toEqual([[null, "unheld", null], 0]);
  w.press({ _tag: "start", ...OPTIONS });
  expect([w.state.run, w.state.starting !== null, acquires()]).toEqual([null, true, 1]);
  w.settle("crew.copy.acquire", "backend", acquired("apppool-1"));
  w.settle("crew.tree.start", "backend", { kind: "already-there" });
  w.settle("crew.lane.create", "backend", { _tag: "ready" });
  expect([w.state.run?.state, copyOf(w, "backend")]).toEqual([
    "running",
    ["apppool-1", "ready", null],
  ]);
  w.press({ _tag: "stop", runId: w.state.run!.id });
  expect(w.pending("crew.copy.release", "backend")?.payload).toEqual({
    kind: "crew.copy.release",
    handle: "backend",
    host: "apppool-1",
    lease: { id: "lease-apppool-1" },
  });
  w.settle("crew.copy.release", "backend", { _tag: "removed" });
  expect([copyOf(w, "backend"), w.state.hosts["apppool-1"], w.state.lastError]).toEqual([
    [null, "unheld", null],
    undefined,
    null,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.home.ts | if (placed.session.principal !== null) { → if (member.host !== null && placed.session.principal !== null) {
it("CD-COPYSESSION: A builder starts a fresh session before its first turn on a new pool lease", () => {
  for (const outcome of ["removed", "lease-ended"] as const) {
    const w = new CrewWorld().apply(home(comingWriter("backend")));
    const startOn = (host: string) => {
      w.press({ _tag: "start", ...OPTIONS });
      w.settle("crew.copy.acquire", "backend", acquired(host));
      w.quiet();
      w.settle("crew.tree.start", "backend", { kind: "already-there" });
      w.settle("crew.lane.create", "backend", { _tag: "ready" });
    };
    startOn("apppool-1");
    newTask(w, "backend", "Build the endpoint");
    w.start("backend");
    expect(sessions(w, "backend")).toBe(0);
    finish(w, "backend");
    w.press({ _tag: "stop", runId: w.state.run!.id });
    landIt(w, 1);
    w.settle("crew.copy.release", "backend", { _tag: outcome });
    w.advance(60_000);
    startOn("apppool-2");
    expect(w.state.members.backend?.host).toBe("apppool-2");
    expect(sessions(w, "backend")).toBe(1);
    expect(w.delivered.map(({ command }) => command)).toContainEqual(
      expect.objectContaining({ _tag: "RotateSession", fresh: true }),
    );
    newTask(w, "backend", "Build the form");
    w.start("backend");
    expect(w.turns("backend")).toEqual(["task", "task"]);
  }
});

// witness: apps/server/src/zerops/crew/engine/decide.copies.ts |     if (copyDenied(member) && copyNeeded(b.state, member)) acquireCopy(b, member); →     if (copyDenied(member) && !copyNeeded(b.state, member)) acquireCopy(b, member);
it("CD-COPYROOM: A pool builder whose pool has no free copy waits for one: its run begins, its piece stays queued with no row for the person, and once a copy may be free it asks again and the piece starts on the copy it gets; breaks: every piece of a full pool says in red that it couldn't start, and nothing goes on after a copy is given back", () => {
  const w = new CrewWorld().apply(home(comingWriter("backend")));
  const acquires = () => w.effects.filter((effect) => effect.kind === "crew.copy.acquire").length;
  const taken = "All 3 copies are taken: Draft #29 “Menu” has one, this Mate's crew two.";
  w.press({ _tag: "start", ...OPTIONS });
  w.settle("crew.copy.acquire", "backend", { _tag: "full", detail: taken });
  newTask(w, "backend", "Catalogue shell");
  const needs = () =>
    crewSnapshotOf(w.state, VIEW).attention.filter((row) => row.taskId === w.task(1).id);
  expect([w.state.run?.state, copyOf(w, "backend"), w.task(1).state, needs(), acquires()]).toEqual([
    "running",
    [null, "waiting", taken],
    "queued",
    [],
    0,
  ]);
  w.tell({ _tag: "RoomMade" });
  expect(acquires()).toBe(1);
  w.settle("crew.copy.acquire", "backend", acquired("apppool-1"));
  w.settle("crew.lane.create", "backend", { _tag: "ready" });
  w.start("backend");
  expect([copyOf(w, "backend")[1], w.turns("backend")]).toEqual(["ready", ["task"]]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | (member.lane?.state === "waiting" || member.lane?.state === "failed"); → member.lane?.state === "waiting";
it("CD-COPYAGAIN: Every pool builder refused a copy, for whatever reason, asks again by itself as the Mate restarts and as a copy may be free, while its crew works; breaks: room is made for two builders, and the crew stands still until its owner finds a press for each of them", () => {
  const refused = { _tag: "failed", detail: "No free container." } as const;
  for (const again of [
    { _tag: "Recovered", bootId: BootId.make("boot-2") },
    { _tag: "RoomMade" },
  ] as const) {
    const w = new CrewWorld().apply(home(comingWriter("backend"), comingWriter("frontend")));
    w.press({ _tag: "start", ...OPTIONS });
    w.settle("crew.copy.acquire", "backend", refused);
    w.settle("crew.copy.acquire", "frontend", refused);
    w.tell(again);
    expect(
      w.effects.filter(({ kind }) => kind === "crew.copy.acquire").map(({ payload }) => payload),
    ).toEqual([
      { kind: "crew.copy.acquire", handle: "backend", pool: "apppool" },
      { kind: "crew.copy.acquire", handle: "frontend", pool: "apppool" },
    ]);
  }
});

// witness: apps/server/src/zerops/crew/engine/evolve.ts | pool: member.pool ?? null, → pool: member.pool,
it("CD-COPYNOPOOL: A builder applied before crews had pools, its record naming none, keeps its dev service's copy as its crew moves on, idle; breaks: every restart gives that copy back without a lease, fails for minutes and holds the Mate's update meanwhile", () => {
  const w = new CrewWorld().apply(home(writer("frontend")));
  const { pool: _pool, leaseId: _leaseId, ...old } = w.state.members["frontend"]!;
  w.state = evolveCrew(w.state, {
    _tag: "CrewApplied",
    seq: w.state.headSeq + 1,
    definition: w.state.applied!.definition,
    briefVersion: w.state.applied!.briefVersion,
    members: [old as MemberRecord],
    removed: [],
  } as Parameters<typeof evolveCrew>[1]);
  const before = copyOf(w, "frontend");
  w.tell({ _tag: "Gauge", login: "claudeAgent", windows: [{ percent: 10, resetsAt: null }] });
  expect([w.pending("crew.copy.release", "frontend"), copyOf(w, "frontend")]).toEqual([
    undefined,
    before,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts |     set: { lane: { ...lane, retained, state: "kept", detail: null } }, →     set: { lane: { ...lane, retained, state: "ready", detail: null } },
it("CD-COPYKEPT: A pool builder's copy whose giving back is refused for the work it holds stays held and the crew says so, is not asked back again as the crew moves on, and is its builder's copy again at the next run's start; breaks: the crew asks for the same copy back after every event, or a run starts its builder on a new copy without its work", () => {
  const w = keptOnPool();
  const releases = () => w.effects.filter((effect) => effect.kind === "crew.copy.release").length;
  expect([copyOf(w, "bob"), w.state.lastError?.text]).toEqual([
    ["tinypool-1", "kept", null],
    "@bob keeps its copy of the code: it holds work not landed yet.",
  ]);
  w.tell({ _tag: "Gauge", login: "claudeAgent", windows: [{ percent: 10, resetsAt: null }] });
  expect(releases()).toBe(0);
  w.press({ _tag: "start", ...OPTIONS });
  const asked = w.effects.flatMap(({ payload }) =>
    payload.kind === "crew.copy.acquire" || payload.kind === "crew.tree.start"
      ? [[payload.kind, payload.handle]]
      : [],
  );
  expect([asked, copyOf(w, "bob")]).toEqual([
    [["crew.tree.start", "bob"]],
    ["tinypool-1", "ready", null],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/evolve.ts | return about === `copy:${event.handle}`; → return false;
it("CD-COPYNOTE: The words that a crewmate keeps its copy go once that copy is given back; breaks: the crew says a copy stands that is gone", () => {
  const w = keptOnPool();
  w.press({ _tag: "start", ...OPTIONS });
  w.settle("crew.tree.start", "bob", { kind: "already-there" });
  w.press({ _tag: "stop", runId: w.state.run!.id });
  expect(w.state.lastError?.text).toContain("@bob keeps its copy");
  w.settle("crew.copy.release", "bob", { _tag: "removed" });
  expect(w.state.lastError).toBeNull();
});

// witness: apps/server/src/zerops/crew/engine/evolve.ts | event.removed.some((handle) => about === `copy:${handle}`) → about.startsWith("copy:")
it("CD-OLDNOTE: A note recorded before notes named what they are about still replays, the crew applied after it; breaks: that crew's history no longer loads", () => {
  const w = keptOnPool();
  w.state = evolveCrew(w.state, {
    _tag: "ErrorNoted",
    seq: w.state.headSeq + 1,
    text: null,
  } as never);
  expect(() => w.apply(home(bobOnPool))).not.toThrow();
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | if (lane !== "failed" && lane !== "missing" && lane !== "waiting") { → if (false) {
it("CD-REBUILD-STALE: Rebuild copy pressed again from a second tab after the first press brought the copy up is refused as wrong state and sets nothing up again; breaks: the copy under the crewmate's work is cut once more on a stale press", () => {
  const w = new CrewWorld().apply(home(comingWriter("frontend")));
  w.press({ _tag: "start", ...OPTIONS });
  w.settle("crew.copy.acquire", "frontend", {
    _tag: "failed",
    detail: "The pool has no free container.",
  });
  w.press({ _tag: "rebuildCopy", handle: "frontend" });
  w.settle("crew.copy.acquire", "frontend", acquired("apppool-2"));
  w.settle("crew.lane.create", "frontend", { _tag: "ready" });
  const ready = copyOf(w, "frontend");
  const effects = w.effects.length;
  w.press({ _tag: "rebuildCopy", handle: "frontend" });
  expect([ready, w.rejection(), w.effects.length - effects]).toEqual([
    ["apppool-2", "ready", null],
    "wrong-state",
    0,
  ]);
});

const setupFailed = (cause: string) =>
  ({
    _tag: "failed",
    detail: `npm install: ${cause}`,
    setup: { command: "npm install", cause },
  }) as const;
const NO_PACKAGE = setupFailed("no package.json in this copy");

const MAIN_HEAD = "a".repeat(40);
const branchFetch = (host: string) =>
  expect.arrayContaining(["git", host, "fetch", "origin", "+refs/heads/*:refs/remotes/origin/*"]);
const startOnMain = (w: CrewWorld) =>
  w.tell({ _tag: "Press", press: { _tag: "start", ...OPTIONS }, door: { refusal: null } });

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | startTree(b, waiting, member.host, member); → if (waiting.run.draft !== undefined) startTree(b, waiting, member.host, member);
it.effect(
  "CD-MAINBASE: A run on main brings each pool builder's tree to main's head as its fetch of every branch of the origin brings it before the run begins, so a tree an earlier run left on a Draft's code, or on its branch of its own, works on main; breaks: a run on main builds on an old Draft's code and its work drags that Draft along, or is refused for work the last run shipped",
  () =>
    Effect.gen(function* () {
      const w = new CrewWorld().apply(home(lead(), poolWriter("backend")));
      startOnMain(w);
      const asked = w.effects.flatMap(({ payload }) =>
        payload.kind === "crew.tree.start" ? [[payload.host, payload.branch, payload.head]] : [],
      );
      expect([w.state.run, asked]).toEqual([null, [["apppool-1", "main", null]]]);
      // The tree stands on a Draft's head, which the origin holds: it goes to main's head.
      const onDraft = { ...draftRig({ head: HEAD, outside: [HEAD] }), fetched: MAIN_HEAD };
      const answer = yield* runDraftEffect(w, "crew.tree.start", "backend", onDraft);
      expect([answer, onDraft.moves, onDraft.zcp[0]]).toEqual([
        { kind: "reset" },
        ["reset --keep"],
        branchFetch("apppool-1"),
      ]);
      w.settle("crew.tree.start", "apppool-1", { kind: "reset" });
      expect(w.state.run?.state).toBe("running");
    }),
);

// witness: apps/server/src/zerops/crew/crewDraft.ts |       if (facts.onMain === true && landed.length > 0) { →       if (facts.onMain === false && landed.length > 0) {
it("CD-MAINUNSHIPPED: A run on main whose pool builder's tree holds the crew's earlier landings that no Draft has yet does not start, drops none of them, and says the work isn't in a Draft yet and to ask the Mate to ship it; breaks: a run on main resets the tree and the crew's last work is lost, or the person is told to land work that already landed", () => {
  const w = new CrewWorld().apply(home(lead(), poolWriter("backend")));
  startOnMain(w);
  w.settle("crew.tree.start", "apppool-1", { kind: "already-there" });
  newTask(w, "backend", "Endpoint");
  w.start("backend");
  finish(w, "backend");
  landIt(w, 1);
  w.press({ _tag: "stop", runId: w.state.run!.id });
  startOnMain(w);
  w.settle("crew.tree.start", "apppool-1", {
    kind: "holds-work",
    commits: [w.task(1).landedCommit!],
    dirty: false,
  });
  const refused = crewSnapshotOf(w.state, VIEW).attention.filter(
    (row) => row.kind === "draft-refused",
  );
  expect([
    w.state.run?.state,
    w.state.starting,
    refused.map((row) => [row.text, row.unshipped]),
  ]).toEqual([
    "stopped",
    null,
    [
      [
        "The crew's last work isn't in a Draft yet (Endpoint). Ask your Mate to ship it, then start again.",
        true,
      ],
    ],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | return run !== undefined && poolTrees(state) > 1 ? run : undefined; → return run?.draft !== undefined && poolTrees(state) > 1 ? run : undefined;
it("CD-MAINSHARE: In a run on main two builders' pool trees share, a landing goes at once to the run's branch of its own, and a task that depends on it starts on another builder's tree once that branch holds it and that tree has followed it, never held up for a run while the run is on; breaks: the dependent waits Held up for the very run it is in, and the crew's work never meets", () => {
  const w = new CrewWorld().apply(home(poolWriter("backend"), poolWriter("frontend", "apppool-2")));
  startOnMain(w);
  w.settle("crew.tree.start", "backend", { kind: "already-there" });
  w.settle("crew.tree.start", "frontend", { kind: "already-there" });
  newTask(w, "backend", "Endpoint");
  w.start("backend");
  newTask(w, "frontend", "Page", PERSON, [w.task(1).id]);
  finish(w, "backend");
  landIt(w, 1);
  const push = w.pending("crew.tree.handBack", "backend")?.payload;
  const branch = push?.kind === "crew.tree.handBack" ? push.branch : "";
  const heldUp = () =>
    crewSnapshotOf(w.state, VIEW).attention.filter((row) => row.kind === "dependency-elsewhere");
  expect([
    push?.kind === "crew.tree.handBack" && push.head,
    branch === "main" || branch === "",
    heldUp(),
    w.turns("frontend"),
  ]).toEqual([COMMIT, false, [], []]);
  w.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  expect(w.pending("crew.tree.start", "frontend")?.payload).toMatchObject({ branch, head: COMMIT });
  w.settle("crew.tree.start", "frontend", { kind: "fast-forwarded" });
  w.start("frontend");
  expect([w.turns("frontend"), heldUp()]).toEqual([["task"], []]);
});

/** A run on main, started from its Mate's card, whose two builders' pool trees share its branch. */
const sharedOnMain = () => {
  const w = new CrewWorld().apply(home(poolWriter("backend"), poolWriter("frontend", "apppool-2")));
  w.press({ _tag: "start", ...OPTIONS, from: { conversationId: "mate-thread" } });
  w.settle("crew.tree.start", "backend", { kind: "already-there" });
  w.settle("crew.tree.start", "frontend", { kind: "already-there" });
  /** `backend` lands its next piece, and its tree hands it to the run's branch. */
  const landNext = (number: number, commit: string) => {
    newTask(w, "backend", `Piece ${number}`);
    w.start("backend");
    finish(w, "backend");
    w.press({ _tag: "land", taskId: w.task(number).id });
    w.settle("crew.land", "backend", { _tag: "landed", commit });
    const push = w.pending("crew.tree.handBack", "backend")?.payload;
    w.settle("crew.tree.handBack", "backend", { kind: "pushed" });
    return push?.kind === "crew.tree.handBack" ? push.branch : "";
  };
  const told = () =>
    w.delivered.flatMap(({ handle, command }) =>
      handle === null && command._tag === "Send" ? [command.text] : [],
    );
  const copies = () =>
    w.effects.flatMap(({ payload }) => (payload.kind === "crew.draft.copy" ? [payload.head] : []));
  let seq = 0;
  /** The Mate's `open-change` on `branch` returned, naming the Draft it opened. */
  const opens = (branch: string, number = 4) =>
    w.observe("mate-thread", [
      mateCall((seq += 1), "ItemClosed", seq, {
        tool: { name: "mcp__zerops__zerops_workflow", server: "zerops" },
        state: "done",
        shows: { input: { action: "open-change", service: "apppool-9", branch } },
        result: {
          toolName: "zerops_workflow",
          resultText: JSON.stringify({
            branch,
            pullRequest: number,
            pullRequestUrl: `https://hq.example.test/changes/app/${number}`,
          }),
        },
      }),
    ] as never);
  return { w, landNext, told, copies, opens };
};

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (run.branch === undefined) askRunDraft(b, run, asked, head); → if (run.branch !== undefined) askRunDraft(b, run, asked, head);
it("CD-EARLYDRAFT: The first landing of a run on main that reaches its branch has the Mate open the run's Draft there as a working note, once; breaks: nobody can open a crew's work before its run ends, or every landing asks the Mate for the Draft again", () => {
  const { landNext, told } = sharedOnMain();
  const branch = landNext(1, COMMIT);
  const first = told();
  landNext(2, "e".repeat(40));
  expect([
    first.map((text) => [
      text.includes(`action="acquire" pool="apppool" branch="${branch}"`),
      text.includes('action="open-change"'),
      text.includes("without handover"),
    ]),
    told().length,
  ]).toEqual([[[true, true, true]], 1]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (run.branch?.name !== opened.branch || !onBranchAlone(run)) return; → if (run.branch?.name === opened.branch || !onBranchAlone(run)) return;
it("CD-DRAFTJOINED: A run on main works in the Draft its Mate opens on its branch, and in no other the Mate opens meanwhile: the Mate's copy follows each later landing; breaks: the Draft's address stays at the crew's first piece, or the crew's work is counted into another Draft", () => {
  const { w, landNext, copies, opens } = sharedOnMain();
  const branch = landNext(1, COMMIT);
  opens("another-branch", 3);
  const other = w.state.run?.draft;
  opens(branch);
  const joined = w.state.run?.draft;
  const later = "e".repeat(40);
  landNext(2, later);
  expect([other, joined?.number, joined?.branch, copies(), w.state.run?.draft?.head]).toEqual([
    undefined,
    4,
    branch,
    [COMMIT, later],
    later,
  ]);
});

/** A run on main whose builder on apppool-1 landed one task, finished: its push and its report. */
const shipPoolRunOnMain = () => {
  const w = new CrewWorld().apply(home(poolWriter("backend")));
  w.press({ _tag: "start", ...OPTIONS, from: { conversationId: "mate-thread" } });
  w.settle("crew.tree.start", "backend", { kind: "already-there" });
  const runId = w.state.run!.id;
  newTask(w, "backend", "Navigation");
  w.start("backend");
  finish(w, "backend");
  landIt(w, 1);
  w.tell({
    _tag: "Press",
    press: { _tag: "finish", runId },
    door: { refusal: null },
    finishRead: {
      runId,
      integrations: [
        { draft: { host: "apppool-1", branch: "main", head: COMMIT }, commits: [COMMIT] },
      ],
    },
  });
  const push = w.pending("crew.tree.handBack", "backend")?.payload;
  if (push !== undefined) w.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  const report = w.delivered.find(
    ({ handle, command }) => handle === null && command._tag === "Send",
  );
  return {
    w,
    push,
    branch: push?.kind === "crew.tree.handBack" ? push.branch : "",
    text: report?.command._tag === "Send" ? report.command.text : "",
  };
};

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | ? commits.some((commit) => !inBranch.has(commit)) → ? false
it("CD-POOLSHIP: A finished run on main whose builder worked on a pool tree pushes that tree's landings to the run's branch of its own before it reports, and its report has the Mate open the Draft from that branch; breaks: a pool crew's work on main never reaches a branch and stays stranded in its copy", () => {
  const { w, push, branch, text } = shipPoolRunOnMain();
  expect([
    push?.kind === "crew.tree.handBack" && push.head,
    branch === "main" || branch === "",
    w.state.run?.state,
    text.includes(`branch="${branch}"`),
  ]).toEqual([COMMIT, false, "finished", true]);
});

// witness: apps/server/src/zerops/crew/crewCards.ts |             return pool === undefined →             return pool !== undefined
it("CD-POOLSHIPLEASE: A finished run on main whose work a pool tree pushed to the run's branch of its own has the Mate take a lease of that branch from the tree's pool and open and describe the Draft on that lease, and never says the tree stays on main or stands at the branch's head; breaks: the Mate names the builder's lease, which holds its own crew branch, and zcp refuses to open or describe the Draft", () => {
  const { branch, text } = shipPoolRunOnMain();
  expect([
    text.includes(`zerops_lease action="acquire" pool="apppool" branch="${branch}"`),
    text.includes('service="apppool-1"'),
    text.includes("apppool-1 stays on main"),
    text.includes("stands at that branch's head"),
  ]).toEqual([true, false, false, false]);
});

/** A crew on appdev whose next run on main is pressed from its card, its checkout's move held. */
const devStartOnMain = () => {
  const w = new CrewWorld().apply(home(lead(), writer("backend")));
  w.mainAtOrigin = false;
  w.tell({
    _tag: "Press",
    press: { _tag: "start", ...OPTIONS, ask: "card" },
    door: { refusal: null },
  });
  return w;
};

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |   const trees = [...builderHosts(b.state)]; →   const trees = [...builderHosts(b.state)].filter(([, member]) => member.pool !== null);
it.effect(
  "CD-DEVMAINSHIPPED: A run on main brings a dev service's checked-out main back to the origin's main before it begins, where every commit it holds beyond it is on a pushed branch (the last run's work, shipped to its branch of its own); breaks: the next crew on main builds on the first crew's unmerged commits and its Draft carries them",
  () =>
    Effect.gen(function* () {
      const w = devStartOnMain();
      const asked = w.pending("crew.tree.start", "appdev")?.payload;
      expect([w.state.run, asked]).toMatchObject([
        null,
        { kind: "crew.tree.start", host: "appdev", pool: false, branch: "main", head: null },
      ]);
      // appdev's main holds the last run's work, which its branch of its own on the origin holds.
      const shipped = { ...draftRig({ head: COMMIT, outside: [COMMIT] }), fetched: MAIN_HEAD };
      const answer = yield* runDraftEffect(w, "crew.tree.start", "appdev", shipped);
      expect([answer, shipped.moves, shipped.tree.head]).toEqual([
        { kind: "reset" },
        ["reset --keep"],
        MAIN_HEAD,
      ]);
      w.settle("crew.tree.start", "appdev", { kind: "reset" });
      expect(w.state.run?.state).toBe("running");
    }),
);

// witness: apps/server/src/zerops/crew/engine/effects/treeStart.ts | ? yield* cli.gitFetchBranches({ alias: host }) → ? yield* cli.gitFetch({ alias: host, branch })
it.effect(
  "CD-DEVMAINBRANCHES: A run on main judges its dev service's checked-out main against every branch of the origin, fetched first, and takes main's head from the origin's main as fetched; breaks: the last run's work, pushed to its branch of its own by a relayed push that left no remote-tracking ref, reads as work in no Draft, and every crew after a shipped run is refused",
  () =>
    Effect.gen(function* () {
      const w = devStartOnMain();
      const rig = { ...draftRig({ head: COMMIT, outside: [COMMIT] }), fetched: MAIN_HEAD };
      yield* runDraftEffect(w, "crew.tree.start", "appdev", rig);
      expect([rig.zcp[0], rig.tree.head]).toEqual([branchFetch("appdev"), MAIN_HEAD]);
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | "--no-tags", → "--tags",
it.effect(
  "CD-BRANCHTAGS: Fetching every branch leaves the copy's tags alone so a remote tag cannot invalidate a discard confirmation",
  () =>
    Effect.gen(function* () {
      const rig = { ...draftRig({ head: MAIN_HEAD }), fetched: MAIN_HEAD };
      yield* runDraftEffect(devStartOnMain(), "crew.tree.start", "appdev", rig);
      expect(rig.zcp[0]).toEqual([
        "git",
        "appdev",
        "fetch",
        "--no-tags",
        "origin",
        "+refs/heads/*:refs/remotes/origin/*",
      ]);
    }),
);

// witness: apps/server/src/zerops/crew/CrewIntegration.ts | then\n${toMain}fi → then\n:\nfi
it.effect(
  "CD-DEVMAINSWITCH: A run on main whose dev service stands on another branch holding nothing main lacks (the Mate's working branch once its Draft merged) switches it to main and goes on from there; one whose branch holds work main lacks is switched nowhere, fetches nothing, and is refused as off main; breaks: a start the press let through stops at the dev service's branch, or the crew moves the Mate's unshipped work off its checkout",
  () =>
    Effect.gen(function* () {
      const w = devStartOnMain();
      const rig = (settled: boolean) => ({
        ...draftRig({ head: MAIN_HEAD }),
        fetched: MAIN_HEAD,
        checkout: { branch: "mate/lark", settled },
      });
      const settled = rig(true);
      const answer = yield* runDraftEffect(w, "crew.tree.start", "appdev", settled);
      const holding = rig(false);
      const refused = yield* runDraftEffect(w, "crew.tree.start", "appdev", holding);
      expect([
        [answer, settled.moves, settled.checkout.branch, settled.zcp.length],
        [refused, holding.moves, holding.checkout.branch, holding.zcp.length],
      ]).toEqual([
        [{ kind: "already-there" }, ["switch mate/lark"], "main", 1],
        [{ kind: "other-branch", branch: "mate/lark" }, [], "mate/lark", 0],
      ]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/effects/treeStart.ts | : { kind: "draft", branch } → : { kind: "main" }
it.effect(
  "CD-DEVDRAFTSWITCH: A run in a Draft whose dev service stands on another branch holding nothing main lacks (main itself) fetches the origin's branches, switches it onto the Draft's branch and goes on from there; one whose branch holds work main lacks is switched nowhere and is refused as off the Draft; breaks: the start stops at the dev service's checkout on main, and nothing the person can press moves it",
  () =>
    Effect.gen(function* () {
      const rig = (settled: boolean) => ({
        ...draftRig(),
        checkout: { branch: "main", settled },
      });
      const start = () => {
        const w = new CrewWorld().apply(home(lead(), writer("backend")));
        w.tell({
          _tag: "Press",
          press: { _tag: "start", ...OPTIONS, draft: { number: 3 } },
          door: { refusal: null },
          changes: [DRAFT],
        });
        return w;
      };
      const settled = rig(true);
      const answer = yield* runDraftEffect(start(), "crew.tree.start", "appdev", settled);
      const holding = rig(false);
      const refused = yield* runDraftEffect(start(), "crew.tree.start", "appdev", holding);
      expect([
        [answer, settled.moves, settled.checkout.branch, settled.zcp],
        [refused, holding.moves, holding.checkout.branch],
      ]).toEqual([
        [{ kind: "already-there" }, ["switch main"], "first-page", [branchFetch("appdev")]],
        [{ kind: "other-branch", branch: "main" }, [], "main"],
      ]);
    }),
);

// witness: apps/server/src/zerops/crew/crewDraft.ts |   if (read.unsaved.length > 0) { →   if (read.dirty) {
it.effect(
  "CD-DEVMAINHELD: A run on main whose dev service's checked-out main holds commits no branch of the origin has does not start, moves nothing, and its card says that dev service's main holds work in no Draft yet, with the ask to ship it; breaks: a run on main resets the dev service and unshipped work is lost",
  () =>
    Effect.gen(function* () {
      const w = devStartOnMain();
      const held = {
        ...draftRig({ head: OWN, outside: [OWN], unsaved: [OWN] }),
        fetched: MAIN_HEAD,
      };
      const answer = yield* runDraftEffect(w, "crew.tree.start", "appdev", held);
      expect([answer, held.moves, held.tree.head]).toEqual([
        { kind: "holds-work", commits: [OWN], dirty: false },
        [],
        OWN,
      ]);
      w.settle("crew.tree.start", "appdev", answer as PlaceDraftAnswer);
      const refused = crewSnapshotOf(w.state, VIEW).attention.filter(
        (row) => row.kind === "draft-refused",
      );
      expect([
        w.state.run,
        w.state.starting,
        refused.map((row) => [row.text, row.unshipped, row.ask]),
      ]).toEqual([
        null,
        null,
        [
          [
            "appdev's main holds work that is in no Draft yet (commit fffffff). Ask your Mate to ship it, then start again.",
            true,
            "card",
          ],
        ],
      ]);
    }),
);

/** A pool builder's copy, got at its run's start, set up on the run's code: main's, or Draft #3's. */
const setUpAtStart = (draft: boolean, setup: CrewEffectValues["crew.lane.create"]) => {
  const w = new CrewWorld().apply(home(lead(), comingWriter("backend")));
  w.tell({
    _tag: "Press",
    press: { _tag: "start", ...OPTIONS, ...(draft ? { draft: { number: 3 } } : {}) },
    door: { refusal: null },
    ...(draft ? { changes: [DRAFT] } : {}),
  });
  w.settle("crew.copy.acquire", "backend", acquired("apppool-1"));
  w.settle("crew.tree.start", "apppool-1", { kind: draft ? "fast-forwarded" : "already-there" });
  w.settle("crew.lane.create", "backend", setup);
  return copyOf(w, "backend")[2];
};

// witness: apps/server/src/zerops/crew/engine/decide.copies.ts |     return `Draft #${draft.number}`; →     return MAIN_BRANCH;
it("CD-SETUPBASE: A builder's copy whose setup failed says its command, whose code the copy held and why: main's for a run on main, the Draft's for a run its start brought there; breaks: a copy on a Draft fails on \"pnpm: not found\" and nobody sees that it holds the Draft, not main", () => {
  expect([
    setUpAtStart(false, NO_PACKAGE),
    setUpAtStart(true, setupFailed("pnpm: not found")),
  ]).toEqual([
    "npm install failed on main: no package.json in this copy",
    "npm install failed on Draft #3: pnpm: not found",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |   setUpFailedCopies(b, (member) => member.host === asked.host); →
it("CD-SETUPAGAIN: A run that starts in a Draft sets up again each builder's copy whose setup failed, once its tree holds the Draft's code, and never before; breaks: \"Use crew\" brings the copy to the Draft and its pieces still wait forever on a copy marked failed on main's code", () => {
  const w = new CrewWorld();
  w.press({ _tag: "apply" }, PERSON, home(lead(), writer("backend", { setup: "npm install" })));
  w.quiet();
  w.settle("crew.lane.create", "backend", NO_PACKAGE);
  w.tell({
    _tag: "Press",
    press: { _tag: "start", ...OPTIONS, draft: { number: 3 } },
    door: { refusal: null },
    changes: [DRAFT],
  });
  const before = w.pending("crew.lane.create", "backend");
  w.settle("crew.tree.start", "appdev", { kind: "fast-forwarded" });
  expect([before, copyOf(w, "backend")[1], w.pending("crew.lane.create", "backend")?.kind]).toEqual(
    [undefined, "creating", "crew.lane.create"],
  );
  w.settle("crew.lane.create", "backend", { _tag: "ready" });
  expect([w.state.run?.state, copyOf(w, "backend")[1]]).toEqual(["running", "ready"]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts |       if (copy?.state === "failed") { →       if (copy?.state === "missing") {
it("CD-COPYWAIT: A piece queued on a copy whose setup failed says it can't start and why, its Try again sets the copy up again, and it starts once the copy stands; breaks: accepted pieces sit queued for ten minutes on a dead copy with no word and no way on", () => {
  const w = new CrewWorld();
  w.press({ _tag: "apply" }, PERSON, home(writer("backend", { setup: "npm install" })));
  w.quiet();
  w.settle("crew.lane.create", "backend", NO_PACKAGE);
  newTask(w, "backend", "Catalogue shell");
  const needs = () =>
    crewSnapshotOf(w.state, VIEW)
      .attention.filter((row) => row.taskId === w.task(1).id)
      .map((row) => [row.kind, row.text]);
  expect([w.task(1).state, needs()]).toEqual([
    "queued",
    [
      [
        "cant-start",
        "its copy isn't set up (npm install failed on main: no package.json in this copy)",
      ],
    ],
  ]);
  expect(w.press({ _tag: "taskRetry", taskId: w.task(1).id })._tag).toBe("Accept");
  expect([copyOf(w, "backend")[1], w.pending("crew.lane.reset", "backend")]).toEqual([
    "creating",
    undefined,
  ]);
  w.settle("crew.lane.create", "backend", { _tag: "ready" });
  expect([needs(), w.pending("crew.lane.reset", "backend")?.kind]).toEqual([[], "crew.lane.reset"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.home.ts | const port = assignCrewPorts(ownContainerPorts(answer.read.crewPorts), [ → const port = assignCrewPorts(answer.read.crewPorts, [
it("CD139: A pool builder's copy takes a crew port on its own container even when the pool declares none, and its app answers at that container's private address; breaks: every pool builder's app has \"no crew port\", so neither its reviewer nor its own browser ever opens it", () => {
  const w = new CrewWorld().apply(home(comingWriter("backend")));
  w.press({ _tag: "start", ...OPTIONS });
  w.settle("crew.copy.acquire", "backend", acquired("apppool-4"));
  const backend = w.state.members.backend!;
  expect([
    backend.crewPort,
    appAddressOf(backend),
    appToOpen(w.state, { handle: "lead", kind: "lead" }, "backend"),
  ]).toEqual([
    3001,
    "http://node-id-4.runtime.apppool.zerops:3001",
    { host: "apppool-4", port: 3001 },
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | if (member.pool !== null) { → if (member.pool === "never") {
it("CD140: A pool builder's request to show its copy on dev is answered at once with its own container's app address, and asks the person nothing; breaks: a builder on its own container waits on a grant no one can give", () => {
  const w = new CrewWorld().apply(home(comingWriter("backend")));
  w.press({ _tag: "start", ...OPTIONS });
  w.settle("crew.copy.acquire", "backend", acquired("apppool-4"));
  w.settle("crew.tree.start", "apppool-4", { kind: "already-there" });
  w.settle("crew.lane.create", "backend", { _tag: "ready" });
  newTask(w, "backend", "Catalogue shell");
  w.start("backend");
  const answer = w.tool("backend", { tool: "show-on-dev", reason: "See the shell" });
  expect([
    answer._tag,
    JSON.stringify(answer).includes("http://node-id-4.runtime.apppool.zerops:3001"),
    w.state.claims["apppool-4"],
  ]).toEqual(["Accept", true, undefined]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |   startTree(b, waiting, member.host, member); →
it("CD111: A first run in a Draft waits for its pool builders' copies, brings each copy's tree to the Draft before the copy is cut, and begins once every tree is there; breaks: builders whose copies came after Start work on main, not on the Draft the card named", () => {
  const w = new CrewWorld();
  w.tell(
    {
      _tag: "Press",
      press: {
        _tag: "apply",
        start: {
          ask: "card",
          options: OPTIONS,
          from: { conversationId: "mate-thread" },
          draft: { number: 3 },
        },
      },
      door: { refusal: null },
      home: { ...home(lead(), comingWriter("backend"), comingWriter("frontend")), ask: "card" },
      changes: [DRAFT],
    },
    OTHER,
  );
  expect([w.state.run, w.pending("crew.tree.start")]).toEqual([null, undefined]);
  w.settle("crew.copy.acquire", "backend", acquired("apppool-1"));
  const onBackend = w.effects
    .filter(({ lane }) => lane === "git/backend")
    .map(({ payload }) => (payload.kind === "crew.tree.start" ? payload.head : payload.kind));
  expect(onBackend).toEqual([HEAD, "crew.lane.create"]);
  w.settle("crew.copy.acquire", "frontend", acquired("apppool-2"));
  w.settle("crew.tree.start", "apppool-1", { kind: "fast-forwarded" });
  expect(w.state.run).toBe(null);
  w.settle("crew.tree.start", "apppool-2", { kind: "already-there" });
  expect([w.state.run?.state, w.turns("lead")]).toEqual(["running", ["goal"]]);
});

/** The crew set up from a Mate's conversation and its first run started there, from its card. */
const setUpAndStarted = (...members: ReadonlyArray<CrewMemberSpec>) => {
  const w = new CrewWorld();
  const from = { conversationId: "mate-thread" };
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "apply", from, start: { ask: "card", options: OPTIONS, from } },
      door: { refusal: null },
      home: { ...home(lead(), ...members), ask: "card" },
    },
    OTHER,
  );
  return w;
};

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |   if (to === null || crewStarting(b.state)) return; →   if (to === null) return;
it("CD112: The conversation a crew was started from waits while the crew starts: its queue is held at Start and goes on once every copy is ready or failed, never while one is still coming; breaks: a message sent during the start runs the Mate's turn against a half-made crew", () => {
  const w = setUpAndStarted(comingWriter("backend"), comingWriter("frontend"));
  const holds = () =>
    w.effects.flatMap(({ payload }) =>
      payload.kind === "crew.deliver" && payload.command._tag === "Hold"
        ? [[payload.conversationId, payload.command.held]]
        : [],
    );
  expect(holds()).toEqual([["mate-thread", true]]);
  w.settle("crew.copy.acquire", "backend", acquired("apppool-1"));
  w.settle("crew.copy.acquire", "frontend", { _tag: "failed", detail: "No free container." });
  w.settle("crew.tree.start", "apppool-1", { kind: "already-there" });
  expect([holds().length, w.state.holding]).toEqual([1, "mate-thread"]);
  w.settle("crew.lane.create", "backend", { _tag: "ready" });
  expect([holds(), w.state.holding]).toEqual([
    [
      ["mate-thread", true],
      ["mate-thread", false],
    ],
    null,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts |     ...(state.starting === null ? {} : { starting: startingOf(state, state.starting) }), →
it("CD113: A run Start recorded in a Draft stands at once on the crew, named by its card, with how many builders' copies are still on their way to the Draft, and is gone once the run begins; breaks: Start hangs until every copy is there, or the card offers Start again while the run gets its copies", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), poolWriter("backend"), poolWriter("frontend", "apppool-2")));
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, ask: "card", draft: { number: 3 } },
      door: { refusal: null },
      changes: [DRAFT],
    },
    OTHER,
  );
  const view = {
    crews: [],
    nowMs: w.now,
    epoch: 1,
    logins: {},
    devHosts: {},
    memory: {},
    context: {},
  };
  const startingNow = () => crewSnapshotOf(w.state, view).starting;
  expect(startingNow()).toEqual({
    run: w.state.starting!.run.id,
    ask: "card",
    draft: { number: 3 },
    waiting: 2,
  });
  w.settle("crew.tree.start", "apppool-1", { kind: "fast-forwarded" });
  expect(startingNow()?.waiting).toBe(1);
  w.settle("crew.tree.start", "apppool-2", { kind: "already-there" });
  expect([startingNow(), w.state.run?.state]).toEqual([undefined, "running"]);
});

// witness: apps/server/src/zerops/crew/crewDraft.ts |   return { kind: "reset" }; →   return { kind: "already-there" };
it("CD114: A builder's copy follows its tree to the Draft a run starts in: a copy holding nothing of its own moves to the Draft's head, one already on it keeps its own work on top, and one holding work or edits the Draft lacks is named and never moved; breaks: a task carried over from a stopped run works on main's code while its tree stands on the Draft", () => {
  const MAIN = "a".repeat(40);
  const copy = {
    tip: MAIN,
    head: HEAD,
    lastLanding: null,
    dirty: false,
    contains: false,
    own: [],
  };
  expect([
    decideDraft("follow", copy),
    decideDraft("follow", { ...copy, tip: HEAD }),
    decideDraft("follow", { ...copy, tip: OWN, contains: true, own: [OWN] }),
    decideDraft("follow", { ...copy, own: [OWN] }),
    decideDraft("follow", { ...copy, dirty: true }),
    decideDraft("follow", { ...copy, lastLanding: MAIN, own: [MAIN] }),
  ]).toEqual([
    { kind: "reset" },
    { kind: "already-there" },
    { kind: "already-there" },
    { kind: "holds-work", commits: [OWN], dirty: false },
    { kind: "holds-work", commits: [], dirty: true },
    { kind: "reset" },
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.wakes.ts |       return startStillWaits(b, key); →       return;
it("CD115: A start in a Draft still waiting for its copies past its bound says why beside its card — whose copy is still busy with earlier work or still getting the Draft's code — and Stop ends the start, its row gone; breaks: the card says it is bringing copies to the Draft forever, with no way on", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), poolWriter("backend"), poolWriter("frontend", "apppool-2")));
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, ask: "card", draft: { number: 3 } },
      door: { refusal: null },
      changes: [DRAFT],
    },
    OTHER,
  );
  const runId = w.state.starting!.run.id;
  w.settle("crew.tree.start", "apppool-1", { kind: "fast-forwarded" });
  w.advance(RUN_START_WAIT_MS).fire("run-start", runId);
  const waits = w.state.attention.find((row) => row.id.startsWith("draft-start:"));
  expect([
    waits?.ask,
    waits?.text.includes("Frontend's copy is still getting the Draft's code"),
  ]).toEqual(["card", true]);
  w.press({ _tag: "stop", runId }, PERSON);
  expect([w.state.starting, w.state.run?.id === runId, rows(w)]).toEqual([null, false, []]);
});

/** The words of progress a world's crew asked HQ to be told, oldest first. */
const progressWords = (w: CrewWorld) =>
  w.effects.flatMap((effect) =>
    effect.payload.kind === "crew.taskProgress" ? [effect.payload] : [],
  );

const FOR_TASK = { conversationId: "mate-thread", task: "task-7" } as const;

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (word.take === undefined) return; → if (word.take !== undefined) return;
it("CD-WORDOWED: A stopped run tells HQ again after the worker gives up", () => {
  const w = new CrewWorld().apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, from: { ...FOR_TASK, take: 41 } }, OTHER);
  w.settle("crew.taskProgress", undefined, { outcome: "kept" });
  w.press({ _tag: "stop", runId: w.state.run!.id });
  const stop = w.pending("crew.taskProgress")!;
  w.fail("crew.taskProgress", undefined, "timed out");
  expect(w.armed("task-word")).toMatchObject([{ dueAt: w.now + 300_000 }]);
  expect([owedWords(w), rows(w)]).toEqual([[], []]);
  w.advance(300_000).fire("task-word", w.armed("task-word")[0]!.key);
  expect(w.pending("crew.taskProgress")).toMatchObject({
    lane: stop.lane,
    payload: { ...stop.payload, afterExhaustion: true },
  });
  w.advance(500).fail("crew.taskProgress", undefined, "timed out");
  expect(w.armed("task-word")).toMatchObject([{ dueAt: w.now + 300_000 }]);
  hqStopped(w, FOR_TASK.task);
  expect(w.armed("task-word")).toEqual([]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | older.startedIn ?? newer.startedIn → newer.startedIn
it("CD-WORDREPLACE: A newer word keeps the unconfirmed start and the old deadline", () => {
  const w = new CrewWorld().apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, from: { ...FOR_TASK, take: 41 } }, OTHER);
  newTask(w, "backend", "Build it");
  w.fail("crew.taskProgress", undefined, "timed out");
  expect(owedWords(w)).toHaveLength(0);
  const dueAt = w.now + 300_000;
  const [id, first] = Object.entries(w.state.wakes).find(([, wake]) => wake.kind === "task-word")!;
  expect(first.word).toMatchObject({ total: 1, startedIn: FOR_TASK.conversationId });
  w.advance(500).press({ _tag: "pause", runId: w.state.run!.id });
  expect(w.armed("task-word")).toMatchObject([{ dueAt }]);
  expect(
    crewDomain.decide(
      w.state,
      {
        conversationId: w.state.ownerId,
        commandId: CommandId.make("old"),
        principal: PERSON,
        command: { _tag: "WakeFired", wakeId: WakeId.make(id), armedSeq: first.armedSeq! },
      },
      dueAt,
    )._tag,
  ).toBe("Reject");
  w.advance(299_500).fire("task-word", w.armed("task-word")[0]!.key);
  const [effectId, retry] = Object.entries(w.state.effects).find(
    ([, pending]) => pending.kind === "crew.taskProgress",
  )!;
  expect(retry.payload).toMatchObject({
    startedIn: FOR_TASK.conversationId,
    state: "paused",
    total: 1,
    take: 41,
  });
  w.press({ _tag: "stop", runId: w.state.run!.id });
  expect(owedWords(w)).toHaveLength(1);
  w.tell({
    _tag: "EffectSettled",
    effectId: EffectId.make(effectId),
    outcome: { kind: "ok", value: { outcome: "kept" } },
  });
  expect(w.armed("task-word")).toHaveLength(1);
  w.advance(300_000).fire("task-word", w.armed("task-word")[0]!.key);
  expect(owedWords(w)[0]?.payload).toMatchObject({ state: "stopped", take: 41 });
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | if (wake.word !== undefined) continue; → if (wake.word === undefined) continue;
it.effect("CD-WORDREMOVED: A removed crew can pay its last Board word after restart", () =>
  Effect.gen(function* () {
    const store = (yield* EngineStore.EngineStore).owner(crewDomain);
    const conversationId = crewOwnerId("main");
    let now = 1000;
    const commit = Effect.fnUntraced(function* (command: CrewOwnerCommand) {
      const state = yield* store.load(conversationId);
      const envelope = {
        commandId: CommandId.make("cmd-" + ++now),
        conversationId,
        principal: PERSON,
        command,
      };
      const decision = crewDomain.decide(state, envelope, now);
      expect(decision._tag).toBe("Accept");
      return (yield* store.commit({ envelope, decision, state, now })).state;
    });
    const door = { refusal: null };
    const applied = yield* commit({
      _tag: "Press",
      door,
      press: { _tag: "apply" },
      home: home(lead(), writer("backend")),
    });
    for (const [id, pending] of Object.entries(applied.effects)) {
      yield* commit({
        _tag: "EffectSettled",
        effectId: EffectId.make(id),
        outcome: {
          kind: "ok",
          value: pending.kind === "crew.lane.create" ? { _tag: "ready" } : {},
        },
      });
    }
    const starting = yield* commit({
      _tag: "Press",
      door,
      press: { _tag: "start", ...OPTIONS, from: { ...FOR_TASK, take: 41 } },
    });
    const stopped = yield* commit({
      _tag: "Press",
      door,
      press: { _tag: "stop", runId: starting.starting!.run.id },
    });
    const tree = Object.keys(stopped.effects).find(
      (id) => stopped.effects[id]?.kind === "crew.tree.start",
    )!;
    yield* commit({
      _tag: "EffectSettled",
      effectId: EffectId.make(tree),
      outcome: { kind: "ok", value: { kind: "already-there" } },
    });
    const id = Object.keys(stopped.effects).find(
      (id) => stopped.effects[id]?.kind === "crew.taskProgress",
    )!;
    yield* commit({
      _tag: "EffectSettled",
      effectId: EffectId.make(id),
      outcome: { kind: "failed", reason: "timed out" },
    });
    yield* commit({ _tag: "Press", door, press: { _tag: "removeCrew" } });
    const restored = yield* store.load(conversationId);
    expect(restored.applied).toBeNull();
    expect(heldBoardTasks(restored)).toEqual([[FOR_TASK.task, "waits", 41]]);
    expect(yield* crewIdsToRecover).toEqual(["main"]);
    now += 300_000;
    const paying = yield* commit({
      _tag: "WakeFired",
      wakeId: WakeId.make(Object.keys(restored.wakes)[0]!),
    });
    expect(yield* crewIdsToRecover).toEqual(["main"]);
    const effect = Object.keys(paying.effects).find(
      (id) => paying.effects[id]?.kind === "crew.taskProgress",
    )!;
    expect(paying.effects[effect]?.payload).toMatchObject({
      state: "stopped",
      startedIn: FOR_TASK.conversationId,
      take: 41,
    });
    const paid = yield* commit({
      _tag: "EffectSettled",
      effectId: EffectId.make(effect),
      outcome: { kind: "ok", value: { outcome: "kept" } },
    });
    expect([heldBoardTasks(paid), yield* crewIdsToRecover]).toEqual([[], []]);
  }).pipe(Effect.provide(EngineStore.layer.pipe(Layer.provideMerge(sqliteWithEngineTables)))),
);

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | startedIn: from.conversationId, → startedIn: from.task,
it("CD-STOPSTART: A start its person stopped tells HQ the Board task stopped, and the crew holds off repeat briefs until HQ hears it; a start a tree refused tells HQ nothing and holds no brief off; breaks: the Board says the crew was stopped though nobody stopped it", () => {
  for (const cause of ["stop", "refusal", "hq"]) {
    const w = new CrewWorld().apply(home(lead(), poolWriter("backend")));
    w.tell(
      {
        _tag: "Press",
        press: { _tag: "start", ...OPTIONS, draft: { number: 3 }, from: FOR_TASK },
        door: { refusal: null },
        changes: [DRAFT],
      },
      OTHER,
    );
    const runId = w.state.starting!.run.id;
    if (cause === "hq") {
      hqStopped(w, FOR_TASK.task);
      expect([heldBoardTasks(w.state), progressWords(w)]).toEqual([[], []]);
      continue;
    }
    if (cause === "refusal") {
      w.settle("crew.tree.start", "apppool-1", { kind: "fetch-refused", detail: "" });
      expect([w.state.starting, heldBoardTasks(w.state), progressWords(w)]).toEqual([null, [], []]);
      expect(w.state.attention.some((row) => row.id.startsWith("draft-start:"))).toBe(true);
      continue;
    }
    w.press({ _tag: "stop", runId }, PERSON);
    expect(progressWords(w)).toMatchObject([
      { taskId: "task-7", startedIn: "mate-thread", state: "stopped", done: 0, total: 0 },
    ]);
    expect(heldBoardTasks(w.state)).toEqual([["task-7", "waits"]]);
    w.settle("crew.taskProgress", undefined, { outcome: "kept" });
    expect([w.state.starting, w.state.run, heldBoardTasks(w.state)]).toEqual([null, null, []]);
  }
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | was.total === now.total → true
it("CD116: A crew run started for a Board task tells HQ its progress once per move of its state or its pieces, each word numbered above the last, and a run for no task tells nothing; breaks: the Board shows the crew at its first word while it works on, or HQ is told a word at every step", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, from: FOR_TASK }, OTHER);
  newTask(w, "backend", "Build it");
  w.quiet();
  w.press({ _tag: "pause", runId: w.state.run!.id });
  const told = progressWords(w);
  expect([
    told.map(({ taskId, state, done, total }) => [taskId, state, done, total]),
    told.every((word, index) => index === 0 || word.seq > told[index - 1]!.seq),
  ]).toEqual([
    [
      ["task-7", "working", 0, 0],
      ["task-7", "working", 0, 1],
      ["task-7", "paused", 0, 1],
    ],
    true,
  ]);

  const plain = new CrewWorld();
  plain.apply(home(lead(), writer("backend")));
  plain.press({ _tag: "start", ...OPTIONS, from: { conversationId: "mate-thread" } }, OTHER);
  newTask(plain, "backend", "Build it");
  expect(progressWords(plain)).toEqual([]);
});

// witness: apps/server/src/zerops/crew/engine/runWork.ts | (task) => crewCountsAsPiece(task) && (task.leftByStop === true || !crewOffPlan(task.state)), → (task) => task.leftByStop === true || !crewOffPlan(task.state),
it("CD117: A run's progress counts its pieces of work on its plan by the rule every client counts them, a proposed one, a review and one that closed with no code aside, done the landed ones, and waits on its person while its Needs you holds a row; breaks: the Board says one count and the crew's card another, or says the crew works while it waits on you", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  w.press({ _tag: "start", ...OPTIONS, from: FOR_TASK }, OTHER);
  newTask(w, "backend", "Build it");
  const base = w.state;
  const run = base.run!;
  const piece = base.tasks["task-1"]!;
  const tasks = {
    proposed: { ...piece, id: "proposed", state: "proposed" },
    landed: { ...piece, id: "landed", state: "landed", landedCommit: "c".repeat(40) },
    read: {
      ...piece,
      id: "read",
      owner: "reviewer",
      state: "ready",
      report: { status: "done", summary: "Read.", question: null },
    },
    working: { ...piece, id: "working", state: "working" },
    review: { ...piece, id: "review", owner: "reviewer", state: "working", reviews: "working" },
    answered: { ...piece, id: "answered", owner: "reviewer", state: "answered" },
  } as const;
  const beside = [{ taskId: null }];
  const table: ReadonlyArray<
    readonly [CrewState["run"], ReadonlyArray<{ readonly taskId: string | null }>]
  > = [
    [run, []],
    [run, beside],
    [{ ...run, state: "paused" }, []],
    [{ ...run, state: "finished" }, []],
    // What waits beside an ended run is no more of it: it stays as it ended.
    [{ ...run, state: "finished" }, beside],
  ];
  expect(table.map(([at, waits]) => runProgress({ ...base, tasks, run: at }, at!, waits))).toEqual([
    { state: "working", done: 1, total: 3 },
    { state: "waiting", done: 1, total: 3 },
    { state: "paused", done: 1, total: 3 },
    { state: "finished", done: 1, total: 3 },
    { state: "finished", done: 1, total: 3 },
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |   const progress = waits →   const progress = waits && run.state !== "stopped"
it("CD-STOPWAIT: A stopped run's progress on its Board task waits on its person while its Needs you holds a row, its built piece still to accept, and says it stopped once nothing waits; breaks: the Board says Crew stopped, or Replied, while Needs you says Accept the builder's work", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, from: FOR_TASK }, OTHER);
  newTask(w, "backend", "Build it");
  const stopped = { ...w.state.run!, state: "stopped" as const };
  const onIt = [{ taskId: w.task(1).id }];
  expect([onIt, []].map((needs) => runProgress(w.state, stopped, needs).state)).toEqual([
    "waiting",
    "stopped",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | wake.dueAt - 1 → b.now
it("CD-STALL: If a builder stays silent for five minutes after a nudge, the Board shows that the crew needs the person even when the wake fires late; breaks: the Board still says working while Needs you shows the stalled builder", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, from: FOR_TASK }, OTHER);
  newTask(w, "backend", "Build it");
  w.start("backend");
  turnEnds(w);
  w.run("backend");
  turnEnds(w);
  expect(progressWords(w).at(-1)?.state).toBe("working");

  w.advance(5 * 60_000 + 100).fire("unattended", w.task(1).id);
  expect(crewNeedsYou(w.state, w.now).map((row) => row.kind)).toEqual(["stalled"]);
  expect(progressWords(w).at(-1)?.state).toBe("waiting");
});

// witness: apps/server/src/zerops/crew/engine/decide.ts | tellTaskProgress(b, state, crewNeedsYou); → tellTaskProgress(b, state, () => []);
it("CD-NEEDS: A run for a Board task tells HQ it waits on its person once a piece waits for the person's Accept, the same row the crew's Needs you shows; breaks: the Board row says the crew works, no needs-you mark, while the menu says Accept the builder's work", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  newTask(w, "backend", "Build it");
  w.start("backend");
  w.press({ _tag: "start", ...OPTIONS, from: FOR_TASK }, OTHER);
  w.quiet();
  finish(w, "backend");
  const view = {
    crews: [],
    nowMs: w.now,
    epoch: 1,
    logins: {},
    devHosts: {},
    memory: {},
    context: {},
  };
  const needs = crewSnapshotOf(w.state, view).attention.map((row) => row.kind);
  expect([needs, progressWords(w).at(-1)?.state]).toEqual([["ready-to-land"], "waiting"]);
});

// witness: apps/server/src/zerops/crew/engine/effects/taskProgress.ts | if (answer.outcome === "unreachable") { → if (answer.outcome === "refused") {
it.effect(
  "CD118: A word of progress HQ refused is settled and not told again, one HQ did not answer is told again, and one the worker gave up on raises nothing for the person; breaks: a released task's Mate tells HQ forever, or a word lost to an outage never reaches the Board",
  () =>
    Effect.gen(function* () {
      const w = new CrewWorld();
      w.apply(home(lead(), writer("backend")));
      w.press({ _tag: "start", ...OPTIONS, from: FOR_TASK }, OTHER);
      const [word] = progressWords(w);
      const row: EffectRow = {
        ...w.pending("crew.taskProgress")!,
        conversationId: w.state.ownerId,
        ownerKind: "crew",
        state: "running",
        attempt: 1,
        availableAt: w.now,
        claimedBoot: BootId.make("boot-1"),
        lastError: null,
        outcome: null,
        settleAttempt: 0,
      };
      const told: Array<unknown> = [];
      const answering = (answer: TakenTaskAnswer) =>
        Effect.flatMap(
          makeTaskProgress.pipe(
            Effect.provideService(
              TakenTasks,
              TakenTasks.of({
                started: () => Effect.succeed({ outcome: "kept" }),
                picture: () => Effect.die("not read"),
                stillTaken: () => Effect.die("not read"),
                progress: (word) =>
                  Effect.sync(() => {
                    told.push(word);
                    return answer;
                  }),
              }),
            ),
          ),
          (handler) => handler.run(row),
        );
      const refused = yield* answering(hqConflict("not_taken_here"));
      const silent = yield* answering({ outcome: "unreachable", why: "timed out" });
      w.fail("crew.taskProgress", undefined, "HQ did not answer: timed out");
      const { kind: _kind, startedIn: _startedIn, ...asked } = word!;
      expect([refused._tag, silent._tag, told, rows(w), progressWords(w)]).toEqual([
        "Done",
        "Retry",
        [asked, asked],
        [],
        [],
      ]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/effects/taskProgress.ts | if (start.outcome !== "kept") return yield* result(start); →
it.effect(
  "CD-STOPWORD: A start stopped before its run began tells HQ its start and then the stop under the take's number, and nothing after a word HQ refused; breaks: a task given back hears of a crew's stop as its own, or stays at work for good",
  () =>
    Effect.gen(function* () {
      for (const take of [41, undefined]) {
        const w = new CrewWorld().apply(home(lead(), poolWriter("backend")));
        w.tell(
          {
            _tag: "Press",
            press: {
              _tag: "start",
              ...OPTIONS,
              draft: { number: 3 },
              from: take === undefined ? FOR_TASK : { ...FOR_TASK, take },
            },
            door: { refusal: null },
            changes: [DRAFT],
          },
          OTHER,
        );
        w.press({ _tag: "stop", runId: w.state.starting!.run.id }, PERSON);
        const row: EffectRow = {
          ...w.pending("crew.taskProgress")!,
          conversationId: w.state.ownerId,
          ownerKind: "crew",
          state: "running",
          attempt: 1,
          availableAt: w.now,
          claimedBoot: BootId.make("boot-1"),
          lastError: null,
          outcome: null,
          settleAttempt: 0,
        };
        const told: Array<string> = [];
        const takes: Array<number | undefined> = [];
        const refusal = hqConflict("not_taken_here");
        const run = (silentOn?: string, refusedOn?: string, answer = refusal) =>
          Effect.flatMap(
            makeTaskProgress.pipe(
              Effect.provideService(
                TakenTasks,
                TakenTasks.of({
                  started: ({ take }) =>
                    Effect.sync(() => {
                      takes.push(take);
                      told.push("started");
                      return refusedOn === "started" ? answer : { outcome: "kept" };
                    }),
                  picture: () => Effect.die("not read"),
                  stillTaken: () => Effect.die("not read"),
                  progress: ({ state, seq: _seq, take, ...fields }) =>
                    Effect.sync(() => {
                      expect(fields).toEqual({ taskId: FOR_TASK.task, done: 0, total: 0 });
                      takes.push(take);
                      told.push(state);
                      if (state === refusedOn) return answer;
                      return state === silentOn
                        ? { outcome: "unreachable", why: "timed out" }
                        : { outcome: "kept" };
                    }),
                }),
              ),
            ),
            (handler) => handler.run({ ...row, payload: progressWords(w)[0] }),
          );
        const silent = yield* run("stopped");
        const unheard = told.splice(0);
        const heard = yield* run();
        expect([silent._tag, unheard, heard._tag, told]).toEqual([
          "Retry",
          ["started", "stopped"],
          "Done",
          ["started", "stopped"],
        ]);
        // A word HQ refuses is the last one told: the task is not taken here.
        const words: Array<ReadonlyArray<string>> = [];
        for (const refusedOn of ["started", "stopped"]) {
          told.splice(0);
          expect((yield* run(undefined, refusedOn))._tag).toBe("Done");
          words.push([...told]);
        }
        expect(words).toEqual([["started"], ["started", "stopped"]]);
        expect(new Set(takes)).toEqual(new Set([take]));
        if (take !== undefined) {
          const busy = { outcome: "refused", status: 429, reason: null } as const;
          expect((yield* run(undefined, "started", busy))._tag).toBe("Retry");
          w.fail("crew.taskProgress", undefined, "timed out");
          w.advance(300_000).fire("task-word", w.armed("task-word")[0]!.key);
          for (const part of ["started", "stopped"]) {
            expect(yield* run(undefined, part, busy)).toMatchObject({
              _tag: "Done",
              outcome: { kind: "failed" },
            });
          }
          expect(yield* run("stopped")).toMatchObject({
            _tag: "Done",
            outcome: { kind: "failed" },
          });
          expect(yield* run()).toMatchObject({
            _tag: "Done",
            outcome: { kind: "ok", value: { outcome: "kept" } },
          });
          expect(new Set(takes)).toEqual(new Set([take]));
        }
      }
    }),
);

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | const started = was === null ? { startedIn: from.conversationId } : {}; → const started = {};
it.effect(
  "CD172: A crew run's first word of progress for a Board task tells HQ first that the task started in the conversation its card stands in, and its later words tell no start; breaks: a task a crew had up next reads not started on the Board while the crew works it",
  () =>
    Effect.gen(function* () {
      const w = new CrewWorld();
      w.apply(home(lead(), writer("backend")));
      w.press({ _tag: "start", ...OPTIONS, from: FOR_TASK }, OTHER);
      const row: EffectRow = {
        ...w.pending("crew.taskProgress")!,
        conversationId: w.state.ownerId,
        ownerKind: "crew",
        state: "running",
        attempt: 1,
        availableAt: w.now,
        claimedBoot: BootId.make("boot-1"),
        lastError: null,
        outcome: null,
        settleAttempt: 0,
      };
      newTask(w, "backend", "Build it");
      const told: Array<string> = [];
      const handler = yield* makeTaskProgress.pipe(
        Effect.provideService(
          TakenTasks,
          TakenTasks.of({
            started: ({ conversationId }) =>
              Effect.sync(() => {
                told.push(`started in ${conversationId}`);
                return { outcome: "kept" } as const;
              }),
            picture: () => Effect.die("not read"),
            stillTaken: () => Effect.die("not read"),
            progress: ({ state }) =>
              Effect.sync(() => {
                told.push(`progress ${state}`);
                return { outcome: "kept" } as const;
              }),
          }),
        ),
      );
      yield* handler.run(row);
      expect([progressWords(w).map((word) => word.startedIn), told]).toEqual([
        ["mate-thread", undefined],
        ["started in mate-thread", "progress working"],
      ]);
    }),
);

/** A run whose lead starts its own pieces, its builder at work on the person's #1. */
const leadRun = (...others: ReadonlyArray<CrewMemberSpec>) => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), ...others));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  newTask(w, "backend", "Mine");
  w.start("backend");
  return w;
};

/** That run with the lead's own pieces for its builder planned. */
const leadPlans = (...plan: ReadonlyArray<{ readonly title: string; dependsOn?: string[] }>) => {
  const w = leadRun();
  w.tool("lead", {
    tool: "propose",
    plan: plan.map((piece) => ({ owner: "backend", brief: `${piece.title}.`, ...piece })),
  });
  return w;
};

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts |   const named = /^(?:piece\s*|#)?(\d+)$/iu.exec(ref.trim()); →   const named = /^#?(\d+)$/iu.exec(ref.trim());
it('CD-PIECEREF: A lead\'s plan names a piece already in the crew\'s plan as the crew\'s words write it, "piece 2", or as "2" or "#2", and each waits on that piece; breaks: the lead copies the crew\'s own words for a piece and its plan is refused as naming no piece', () => {
  const w = leadPlans({ title: "Endpoint" });
  const endpoint = w.task(2).id;
  w.tool("lead", {
    tool: "propose",
    plan: ["piece 2", "2", "#2"].map((ref, index) => ({
      owner: "backend",
      title: `Page ${String(index + 1)}`,
      brief: "A page.",
      dependsOn: [ref],
    })),
  });
  const waits = ["Page 1", "Page 2", "Page 3"].map(
    (title) => Object.values(w.state.tasks).find((task) => task.title === title)?.dependsOn,
  );
  expect([w.reply()?.isError, waits]).toEqual([false, [[endpoint], [endpoint], [endpoint]]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts |   if (task.source !== "lead") →   if (task.source === "lead")
it("CD136: The lead withdraws pieces it planned that have not landed, as the person's discard takes them, and its builder goes on to the next piece; a call that names the person's piece withdraws nothing; breaks: an obsolete plan holds a builder's queue until the person discards it by hand, or the lead drops the person's own work", () => {
  const w = leadPlans({ title: "Stories" }, { title: "Catalogue" });
  w.tool("lead", { tool: "withdraw", tasks: [1, 2] });
  const refused = [w.reply()?.isError, w.task(1).state, w.task(2).state];
  w.tool("lead", { tool: "withdraw", tasks: [2] });
  finish(w, "backend");
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
  w.settle("crew.land", "backend", LANDED);
  w.start("backend");
  expect([...refused, w.task(2).state, w.task(3).state]).toEqual([
    true,
    "working",
    "queued",
    "discarded",
    "working",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts |     if (member.active?.taskId === task.id) interruptCrew(b, [member], true); → if (member.active?.taskId === task.id) return;
it("CD-WITHDRAWWORKING: The lead withdraws a piece its builder is working on: that turn stops, its work is kept aside and the builder takes the next piece; breaks: the lead is told the builder's turn is running and tries again and again while the builder works on a piece nobody wants", () => {
  const w = leadPlans({ title: "Stories" }, { title: "Catalogue" });
  finish(w, "backend");
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
  w.settle("crew.land", "backend", LANDED);
  w.start("backend");
  w.tool("lead", { tool: "withdraw", tasks: [2] });
  const answered = [w.reply()?.isError, w.controls("backend").includes("Stop")];
  stoppedTurnEnds(w);
  w.settle("crew.lane.keep", "backend", { _tag: "kept" });
  w.start("backend");
  expect([...answered, w.task(2).state, w.task(3).state]).toEqual([
    false,
    true,
    "discarded",
    "working",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | task.state === "queued" && task.starting !== null; → task.starting !== null;
it("CD-WITHDRAWSTARTING: The lead withdraws a piece whose first turn is on its way, its builder's copy being made ready or that turn sent already: the turn stops as it is let in, and the builder takes its next piece; breaks: a builder counts as starting a piece that left the plan, and never starts another one, in no later run either", () => {
  const next = (onItsWay: (w: CrewWorld) => void) => {
    const w = leadPlans({ title: "Stories" }, { title: "Catalogue" });
    finish(w, "backend");
    w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
    w.settle("crew.land", "backend", LANDED);
    onItsWay(w);
    w.tool("lead", { tool: "withdraw", tasks: [2] });
    const withdrawn = [w.reply()?.isError, w.task(2).state];
    if (w.pending("crew.lane.reset", "backend") !== undefined)
      w.settle("crew.lane.reset", "backend", { _tag: "ready", resetTo: null });
    else {
      if (w.state.members["backend"]?.active == null) w.run("backend", false);
      w.end("backend", { kind: "stopped", by: PERSON });
    }
    const stopped = w.controls("backend").includes("Stop");
    if (w.pending("crew.lane.reset", "backend") !== undefined) w.start("backend");
    return [...withdrawn, stopped, w.task(3).state];
  };
  const copyReady = (w: CrewWorld) =>
    w.settle("crew.lane.reset", "backend", { _tag: "ready", resetTo: null });
  expect({
    copyComing: next(() => {}),
    turnSent: next(copyReady),
    turnLetIn: next((w) => {
      copyReady(w);
      w.run("backend", false);
    }),
  }).toEqual({
    copyComing: [false, "discarded", false, "working"],
    turnSent: [false, "discarded", true, "working"],
    turnLetIn: [false, "discarded", true, "working"],
  });
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | sendTurn(b, member, sent, principal, "message", open.id, shown, member.active.runId) → sendTurn(b, member, sent, principal, "message", open.id, [], member.active.runId)
it("CD-LEADPICTURES: The pictures a lead's message or a piece it plans names reach the crewmate with the words: into its running turn, with its first one where it is only starting, and with the piece it starts; breaks: a reviewer that can't open the page judges it from the lead's description, never having seen it", () => {
  const w = leadRun();
  const says = (name: string) =>
    w.tool("lead", {
      tool: "message",
      input: { handle: "backend", text: "The page, as it stands." },
      shown: [picture(name)],
    });
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "backend", title: "Review", brief: "The page." }],
    shown: [[picture("plan.png")]],
  });
  says("working.png");
  const working = shownTo(w, "backend").at(-1);
  w.joins("backend");
  finish(w, "backend");
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
  w.settle("crew.land", "backend", LANDED);
  says("starting.png");
  w.start("backend");
  expect([working, shownTo(w, "backend").at(-1)?.toSorted()]).toEqual([
    ["working.png"],
    ["plan.png", "starting.png"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts |   if (task.counters.attempt > 1) { →   if (task.started) {
it("CD-HANDON: The lead hands a waiting piece to a free crewmate of the same kind, who starts it at once; a reader never gets a writer's piece, and a piece somebody began stays theirs, back in the line or not; breaks: a lead whose builder is busy or out of plan throws its waiting pieces away and writes each again for another crewmate, or a piece goes on without the work that lies in its first builder's copy", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), writer("frontend"), reader("reviewer")));
  newTask(w, "frontend", "Mine");
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.start("frontend");
  w.tool("lead", {
    tool: "propose",
    plan: ["Stories", "Catalogue", "Search"].flatMap((title) => [
      { owner: "backend", title, brief: `${title}.` },
      { owner: "reviewer", title: `Read ${title}`, brief: "Read it.", reviews: title },
    ]),
  });
  const numbered = (title: string) =>
    Object.values(w.state.tasks).find((task) => task.title === title)!.number;
  const hand = (title: string, owner: string) => {
    w.tool("lead", { tool: "edit", input: { task: numbered(title), owner } });
    return w.reply()?.isError;
  };
  const stateOf = (title: string) => w.task(numbered(title)).state;
  // Its builder's agent refuses the first piece twice, so it stops, and goes back in the line behind
  // the second.
  for (let turn = 0; turn < 2; turn += 1) {
    w.start("backend");
    w.end("backend", { kind: "failed", reason: "Refused.", next: null });
    w.checkpoint("backend");
  }
  w.start("backend");
  w.tool("lead", { tool: "retry", piece: numbered("Stories"), afresh: false });
  const line = [stateOf("Stories"), stateOf("Catalogue"), stateOf("Search")];
  const refused = [
    hand("Stories", "frontend"),
    hand("Search", "reviewer"),
    hand("Search", "nobody"),
  ];
  const handed = hand("Search", "@frontend");
  finish(w, "frontend");
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
  w.settle("crew.land", "frontend", LANDED);
  w.start("frontend");
  expect([line, refused, handed, w.task(numbered("Search")).owner, stateOf("Search")]).toEqual([
    ["queued", "working", "queued"],
    [true, true, true],
    false,
    "frontend",
    "working",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts |     if (waitsOn(state, on.id, task.id)) { →     if (on.id === task.id) {
it("CD137: The lead changes what a piece it planned waits for until the piece starts, which changes the order its builder takes them in; a change that has two pieces wait on each other is refused, and a started piece is not changed; breaks: a piece starts before the piece it builds on exists, or two pieces wait on each other and neither ever starts", () => {
  const w = leadPlans({ title: "Fixtures" }, { title: "App" });
  w.tool("lead", { tool: "edit", input: { task: 2, dependsOn: [3] } });
  w.tool("lead", { tool: "edit", input: { task: 3, dependsOn: [2] } });
  const looped = w.reply()?.isError;
  finish(w, "backend");
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
  w.settle("crew.land", "backend", LANDED);
  w.tool("lead", { tool: "edit", input: { task: 3, brief: "Something else." } });
  const starting = (number: number) => w.task(number).starting !== null;
  expect([looped, starting(2), starting(3), w.reply()?.isError]).toEqual([true, false, true, true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |     if (task.runId !== run.id || (task.state !== "proposed" && task.state !== "queued")) continue; →     if (task.runId !== run.id || task.state !== "proposed") continue;
it("CD-RUNOWNS: A stopped run drops the pieces it made that never started, so the next run starts with only its own plan, while its builder's started piece stays its open work; the next run's plan may not wait on that piece; breaks: a stopped run's queued pieces start in the next run, one waiting on a piece the person dropped, and the new run's card counts work it never planned", () => {
  const w = leadPlans({ title: "Line C" }, { title: "Line D", dependsOn: ["Line C"] });
  w.press({ _tag: "stop", runId: w.state.run!.id }, PERSON);
  const stopped = [w.task(1).state, w.task(2).state, w.task(3).state];
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "backend", title: "Line E", brief: "Line E.", dependsOn: ["#1"] }],
  });
  expect([...stopped, w.reply()?.isError]).toEqual(["working", "discarded", "discarded", true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | if (goal !== undefined || plannedFor(b.state, press).length > 0) leaveStoppedAsks(b); → if (goal !== undefined) leaveStoppedAsks(b);
it("CD-NEWGOAL: A run started with a new goal, or on what the lead planned since, after the person stopped one leaves the question its builder had asked behind, the piece's work kept aside before the piece leaves and its builder free for the new plan, while a run started again with neither still holds that question; breaks: the crew asks the person what they stopped, under a goal that has nothing to do with it, and the builder that asked takes no new piece", () => {
  const stoppedAsking = () => {
    const w = leadRun();
    w.tool("backend", {
      tool: "report",
      input: { status: "blocked", summary: "?", question: "Which hint?" },
    });
    w.end("backend");
    w.checkpoint("backend");
    w.press({ _tag: "stop", runId: w.state.run!.id }, PERSON);
    w.quiet();
    return w;
  };
  const again = stoppedAsking();
  again.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  const planned = stoppedAsking();
  planned.tool("lead", {
    tool: "propose",
    plan: [{ owner: "backend", title: "Footer", brief: "Colour it." }],
  });
  planned.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  if (planned.pending("crew.lane.keep", "backend") !== undefined) {
    planned.settle("crew.lane.keep", "backend", { _tag: "kept" });
  }
  planned.quiet();
  const w = stoppedAsking();
  w.press({ _tag: "start", ...LEAD_LANDS, goal: "Colour the header" }, OTHER);
  const keeps = w.pending("crew.lane.keep", "backend") !== undefined;
  if (keeps) w.settle("crew.lane.keep", "backend", { _tag: "kept" });
  w.quiet();
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "backend", title: "Header", brief: "Colour it." }],
  });
  expect([
    again.task(1).state,
    planned.task(1).state,
    planned.task(2).starting !== null,
    keeps,
    w.task(1).state,
    w.state.members.backend!.active === null && w.task(2)?.starting !== null,
    crewNeedsYou(w.state, w.now),
  ]).toEqual(["blocked", "discarded", true, true, "discarded", true, []]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | if (sendTurn(b, member, sent, principal, "message", open.id, shown, member.active.runId)) { → if (sendTurn(b, member, sent, principal, "message", open.id, shown, undefined)) {
it("CD138: The lead's message reaches a crewmate on its open piece, into the turn it is running or as the next turn of a built piece, which stays waiting for its Accept; a crewmate with no open piece is refused; breaks: the lead reaches a builder only by asking the person to pass a note, or its note reopens a built piece", () => {
  const w = leadRun(reader("reviewer"));
  const runId = w.state.members.backend!.active!.runId;
  const fromLead = () =>
    w.delivered.flatMap(({ handle, command }) =>
      handle === "backend" && command._tag === "Send" && command.card?.kind === "message"
        ? [command.steer ?? null]
        : [],
    );
  w.tool("lead", {
    tool: "message",
    input: { handle: "backend", text: "Use the shared tsconfig." },
  });
  finish(w, "backend");
  const reviewed = w.task(1).state;
  w.tool("lead", { tool: "message", input: { handle: "backend", text: "Build the whole Draft." } });
  const after = w.task(1).state;
  w.tool("lead", { tool: "message", input: { handle: "reviewer", text: "Hello." } });
  expect([fromLead(), reviewed, after, w.reply()?.isError]).toEqual([
    [runId, null],
    "review",
    "review",
    true,
  ]);
});

/** How many times `part` stands in `text`. */
const count = (text: string, part: string) => text.split(part).length - 1;

const leadSays = (w: CrewWorld, handle: string, text: string) =>
  w.tool("lead", { tool: "message", input: { handle, text } });

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | const piece = open ?? starting; → const piece = open;
it("CD-STARTINGHEARS: The lead's message to a crewmate whose piece is just starting, its copy still being made ready, waits for that piece's first turn, which reads it once; breaks: the lead is told the crewmate has no open piece and to give it one, seconds before its piece starts, and its words are lost or a second piece is proposed", () => {
  const w = leadRun(writer("frontend"));
  newTask(w, "frontend", "Other");
  leadSays(w, "frontend", "Use the shared tsconfig.");
  const refused = w.reply()?.isError === true;
  const early = w.turns("frontend");
  w.start("frontend");
  expect([
    refused,
    early,
    w.turns("frontend"),
    count(turnWords(w, "frontend").join("\n"), "Use the shared tsconfig."),
  ]).toEqual([false, [], ["task"], 1]);
});

const pause = (w: CrewWorld) => {
  w.press({ _tag: "pause", runId: w.state.run!.id });
  w.quiet();
};

/** The builder's turn the pause stopped ends, its copy saved. */
const stoppedTurnEnds = (w: CrewWorld) => {
  w.end("backend", { kind: "stopped", by: PERSON });
  w.checkpoint("backend");
};

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | if (principal.kind === "crew" && !OWN_MACHINE.has(purpose) && crewHolds(b.state, now)) { → if (principal.kind === "engine" && !OWN_MACHINE.has(purpose) && crewHolds(b.state, now)) {
it("CD-HELDWORDS: The lead's messages to a builder in a paused run, into the turn the pause is stopping or after that turn ended, start no turn; Resume carries the piece on in one turn that reads each message once; breaks: a paused crew's lead keeps its builders working and spends the plan the pause was there to keep", () => {
  const w = leadRun();
  pause(w);
  leadSays(w, "backend", "Use the shared tsconfig.");
  stoppedTurnEnds(w);
  leadSays(w, "backend", "Keep the HUD small.");
  const paused = w.turns("backend");
  w.press({ _tag: "resume", runId: w.state.run!.id });
  const words = turnWords(w, "backend").join("\n");
  expect([
    paused,
    w.turns("backend"),
    count(words, "Use the shared tsconfig."),
    count(words, "Keep the HUD small."),
  ]).toEqual([["task"], ["task", "continue"], 1, 1]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts |     asked.command.steer !== undefined && →     asked.command.steer === undefined &&
it("CD-HELDSTEER: The lead's message steered into a builder's turn just before a pause stopped it, which that turn no longer took, starts no turn while the run is paused and reaches the builder once, with the turn Resume carries its piece on; breaks: a message on its way as the run paused starts a turn of its own in the paused run, or is lost", () => {
  const w = leadRun();
  leadSays(w, "backend", "Use the shared tsconfig.");
  pause(w);
  w.fail("crew.deliver", "backend", "The run is not running.");
  stoppedTurnEnds(w);
  const paused = w.turns("backend");
  w.press({ _tag: "resume", runId: w.state.run!.id });
  const resumed = turnWords(w, "backend").slice(paused.length).join("\n");
  expect([paused, w.turns("backend"), count(resumed, "Use the shared tsconfig.")]).toEqual([
    ["task", "message"],
    ["task", "message", "continue"],
    1,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | if (principal.kind === "crew" && !OWN_MACHINE.has(purpose) && crewHolds(b.state, now)) { → if (principal.kind !== "engine" && !OWN_MACHINE.has(purpose) && crewHolds(b.state, now)) {
it("CD-HELDPERSON: A person's own message to a builder in a paused run starts its turn at once, carrying the lead's words the pause kept for it, which no later turn repeats; breaks: pausing a crew silences its person too, or the lead's kept words reach the builder twice", () => {
  const w = leadRun();
  pause(w);
  stoppedTurnEnds(w);
  leadSays(w, "backend", "Use the shared tsconfig.");
  goOn(w, "backend");
  const sent = turnWords(w, "backend").at(-1) ?? "";
  expect([
    w.turns("backend").length,
    w.lastTurnAs("backend")?.kind,
    sent.startsWith("Go on."),
    count(sent, "Use the shared tsconfig."),
  ]).toEqual([2, "person", true, 1]);
  w.run("backend");
  w.end("backend");
  w.checkpoint("backend");
  w.press({ _tag: "resume", runId: w.state.run!.id });
  expect(count(turnWords(w, "backend").join("\n"), "Use the shared tsconfig.")).toBe(1);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | if (ending.kind === "completed" && answersMessage(b.member(current.owner), current)) { → if (false) {
it("CD-ASKEDONCE: A person's message to a reader is answered once its turn ends, with or without a report, and the next run never carries it on as a piece; breaks: a one-off question runs again in the crew's next run as a plan piece", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), reader("reviewer")));
  w.press({ _tag: "message", handle: "reviewer", text: "Routing check only.", attachments: [] });
  w.run("reviewer");
  w.end("reviewer");
  const answered = w.task(1).state;
  const turns = w.turns("reviewer").length;
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  w.quiet();
  expect([answered, w.turns("reviewer").length - turns]).toEqual(["answered", 0]);
});

// witness: apps/server/src/zerops/crew/engine/decide.advance.ts | (id) => id === task.reviews || dependencyWait(b.state, id, handle) === undefined, → (id) => dependencyWait(b.state, id, handle) === undefined,
it("CD-REVIEWAFTER: A review the lead planned to come after the piece it reviews starts once that piece is in review; breaks: the review waits for the piece to land while the piece waits for the review, and every crew review stalls", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  w.press({ _tag: "start", ...OPTIONS, landing: "person" }, OTHER);
  w.quiet();
  newTask(w, "backend", "Button");
  w.start("backend");
  w.tool("lead", {
    tool: "propose",
    plan: [
      {
        owner: "reviewer",
        title: "Review #1",
        brief: "Check it.",
        reviews: "#1",
        dependsOn: ["#1"],
      },
    ],
  });
  finish(w, "backend");
  expect([w.task(1).state, w.task(2).starting !== null, w.turns("reviewer").at(-1)]).toEqual([
    "review",
    true,
    "task",
  ]);
});

/**
 * A builder on a crew port whose #1 is in review, no app read on that port at its turn's end, and
 * a reader's #2 that reviews it, accepted.
 */
const reviewOfStoppedApp = (run?: string) => {
  const w = new CrewWorld();
  w.tell({
    _tag: "Press",
    press: { _tag: "apply" },
    door: { refusal: null },
    home: home(lead(), writer("backend", run === undefined ? {} : { run }), reader("reviewer")),
    hosts: { appdev: { crewPorts: [3001], integration: null } },
  });
  w.quiet();
  w.settleAll("crew.lane.create", () => true, { _tag: "ready" });
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  newTask(w, "backend", "Catalogue");
  w.start("backend");
  finish(w, "backend");
  w.settle("crew.app.probe", "backend", { state: "stopped" });
  reviewPlanned(w, "#1");
  return w;
};

// witness: apps/server/src/zerops/crew/engine/decide.host.ts | if (appMoving(b.state, owner.handle) || !isFree(b.state, owner.handle)) return false; → if (appMoving(b.state, owner.handle)) return false;
it("CD-REVIEWASKS: A review of a piece whose builder's app does not answer and that has no run command waits while its builder gets one turn to start that app, and starts once that turn ends and the app was read again; breaks: the reviewer finds nothing on the crew port and asks the person, who cannot start a crewmate's app", () => {
  const w = reviewOfStoppedApp();
  const asked = [w.turns("backend").at(-1), w.turns("reviewer").length];
  w.run("backend");
  const whileItRuns = w.turns("reviewer").length;
  w.end("backend");
  w.checkpoint("backend", false);
  w.settle("crew.app.probe", "backend", { state: "running" });
  expect([...asked, whileItRuns, w.turns("reviewer"), w.turns("backend").length]).toEqual([
    "message",
    0,
    0,
    ["task"],
    2,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/cards.ts | If your copy has an app, start it → Start your app
it("CD-CODEONLY: A writer with a port but no app can leave the review to the code alone; breaks: the writer builds an app just to satisfy the review request", () => {
  const w = reviewOfStoppedApp();
  const request = turnWords(w, "backend").at(-1);
  expect(request).toContain("If your copy has an app, start it");
  expect(request).toContain("only a code review is possible");
  w.run("backend");
  w.end("backend");
  w.checkpoint("backend", false);
  w.settle("crew.app.probe", "backend", { state: "stopped" });
  expect(turnWords(w, "reviewer").at(-1)).toContain(
    "judge piece 1 from its changes and its report",
  );
  expect(w.turns("backend")).toEqual(["task", "message"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.host.ts | if (owner.runCommand !== null) runApp(b, owner, owner.runCommand); → if (owner.runCommand === "") runApp(b, owner, owner.runCommand);
it("CD-REVIEWRUNS: A review of a piece whose builder's app does not answer starts that app by its builder's run command, without a turn of its builder, and starts once the app's start ended; breaks: the crew spends a builder's turn on what its run command does, or the reviewer opens a port nothing answers on", () => {
  const w = reviewOfStoppedApp("npm run dev");
  const started = [w.pending("crew.app.run", "backend")?.payload.kind, w.turns("reviewer").length];
  w.settleAll("crew.app.run", () => true, { state: "running" });
  expect([...started, w.turns("reviewer"), w.turns("backend").length]).toEqual([
    "crew.app.run",
    0,
    ["task"],
    1,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (member.kind === "writer" && member.crewPort !== null) stopApp(b, member); → if (false) stopApp(b, member);
it("CD-STOPAPPS: A run that stops stops its builders' apps on their crew ports, what each ran itself from its copy included, so a stopped crew holds no port another crew's reviewer could open; breaks: a stopped crew's builder still serves on the crew port and another crew's review judges the wrong app", () => {
  const w = new CrewWorld();
  w.tell({
    _tag: "Press",
    press: { _tag: "apply" },
    door: { refusal: null },
    home: home(lead(), writer("backend")),
    hosts: { appdev: { crewPorts: [3001], integration: null } },
  });
  w.quiet();
  w.settleAll("crew.lane.create", () => true, { _tag: "ready" });
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  w.quiet();
  w.press({ _tag: "stop", runId: w.state.run!.id });
  expect(w.pending("crew.app.stop", "backend")?.payload).toEqual({
    kind: "crew.app.stop",
    handle: "backend",
    host: "appdev",
    port: 3001,
  });
});

// witness: apps/server/src/zerops/crew/engine/decide.home.ts | if (port === member.crewPort) continue; → continue;
it("CD-PORTSATSTART: A run's start moves a builder off a crew port another crew of the Mate holds now to a free one, and stops its app on the old port; breaks: crews given the same port before ports were kept apart stay doubled until someone applies again", () => {
  const w = new CrewWorld();
  w.tell({
    _tag: "Press",
    press: { _tag: "apply" },
    door: { refusal: null },
    home: home(lead(), writer("backend")),
    hosts: { appdev: { crewPorts: [3001, 3002], integration: null } },
  });
  w.quiet();
  w.settleAll("crew.lane.create", () => true, { _tag: "ready" });
  const before = w.state.members.backend!.crewPort;
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS },
      door: { refusal: null },
      hosts: { appdev: { crewPorts: [3002], integration: null } },
    },
    OTHER,
  );
  expect([
    before,
    w.state.members.backend!.crewPort,
    w.pending("crew.app.stop", "backend")?.payload,
  ]).toEqual([
    3001,
    3002,
    { kind: "crew.app.stop", handle: "backend", host: "appdev", port: 3001 },
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.home.ts | : [...new Set([...read.crewPorts, ...held])], → : read.crewPorts,
it("CD-APPLYKEEPS: Applying the crew while it works leaves each builder the crew port it works on, even one another crew now holds, until the next run's start parts them; breaks: a rename mid-run takes a running builder's port away and leaves it blocked with none", () => {
  const w = new CrewWorld();
  const apply = (crewPorts: ReadonlyArray<number>) =>
    w.tell({
      _tag: "Press",
      press: { _tag: "apply" },
      door: { refusal: null },
      home: home(lead(), writer("backend")),
      hosts: { appdev: { crewPorts, integration: null } },
    });
  apply([3001]);
  w.quiet();
  w.settleAll("crew.lane.create", () => true, { _tag: "ready" });
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  w.quiet();
  apply([]);
  expect(w.state.members.backend!.crewPort).toBe(3001);
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | return from === "merging" ? to("reviewed") : illegal; → return from === "merging" ? to("checking") : illegal;
it("CD-REVIEWDONE: A review piece is done once its reviewer reports, its verdict on the snapshot, and never waits for the person's Accept; a rejection sends the piece it reviews back to its builder; breaks: the person is offered to accept a review that rejected the work", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  w.press({ _tag: "start", ...OPTIONS, landing: "person" }, OTHER);
  w.quiet();
  newTask(w, "backend", "Button");
  w.start("backend");
  reviewPlanned(w, "#1");
  finish(w, "backend");
  w.run("reviewer");
  w.tool("reviewer", { tool: "review", input: { task: 1, verdict: "reject", note: "Not green." } });
  w.tool("reviewer", { tool: "report", input: { status: "done", summary: "Rejected." } });
  w.end("reviewer");
  const review = crewSnapshotOf(w.state, VIEW).board.tasks.find((task) => task.id === w.task(2).id);
  expect([review?.state, review?.reviews, review?.verdict, w.task(1).state]).toEqual([
    "reviewed",
    w.task(1).id,
    { verdict: "reject", note: "Not green.", version: 1, at: isoAt(w.task(2).updatedAt) },
    "working",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | if (judged ?? early) b.emit({ _tag: "LeadUpdated", set: { woken } }); → void [judged, early, woken];
it("CD-JUDGESAGAIN: A piece its lead accepted while its builder was still at work on it, and which the builder then reports done again with nothing changed since, goes to its lead once more; breaks: it stands in review with nobody called to judge it, and minutes later the person is asked to review it", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  newTask(w, "backend", "Buttons");
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.start("backend");
  finish(w, "backend");
  w.run("lead");
  w.tool("lead", { tool: "message", input: { handle: "backend", text: "Mind the menu." } });
  w.run("backend");
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
  w.end("lead");
  const accepted = w.task(1).state;
  w.advance(2 * 60_000);
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  w.end("backend");
  w.checkpoint("backend", false);
  w.mergeAndCheck("backend");
  expect([accepted, w.task(1).state, w.turns("lead")]).toEqual([
    "ready",
    "review",
    ["review", "review"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | if (open?.state === "checking" && accepted(open)) { → if (open?.state === "landing" && accepted(open)) {
it("CD-WORDONLANDING: The lead's message on a piece it accepted, while that piece is checked once more because other code landed first, is refused, and the piece lands; breaks: a word about the next piece takes the accepted one back to work, and it needs another report, check and verdict", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  newTask(w, "backend", "Buttons");
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.start("backend");
  finish(w, "backend");
  w.run("lead");
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
  w.settle("crew.land", "backend", { _tag: "head-moved" });
  w.merge("backend");
  const before = w.turns("backend").length;
  const checking = w.task(1).state;
  w.tool("lead", { tool: "message", input: { handle: "backend", text: "Now the menu." } });
  const said = [w.reply()?.isError, w.turns("backend").length - before, w.task(1).state];
  expect([checking, said]).toEqual(["checking", [true, 0, "checking"]]);
  w.settle("crew.check", "backend", { _tag: "passed", tail: "ok" });
  w.settle("crew.land", "backend", LANDED);
  expect(w.task(1).state).toBe("landed");
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | if (builder?.kind === "writer" && builder.active !== null) { → if (builder?.kind === "writer" && builder.active === null) {
it("CD-ACCEPTEDATWORK: A builder still at work on a piece its lead accepts hears of it in that turn, and the piece lands as the turn ends; breaks: the builder goes on editing the accepted piece, which waits behind it and then stops over the edits", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  newTask(w, "backend", "Buttons");
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.start("backend");
  finish(w, "backend");
  w.run("lead");
  w.tool("lead", { tool: "message", input: { handle: "backend", text: "Mind the menu." } });
  const turn = w.run("backend");
  const before = w.turns("backend").length;
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
  const heard = w.turns("backend").length - before;
  w.end("lead");
  const held = w.pending("crew.land") === undefined;
  w.settleAll("crew.deliver", (command) => command._tag === "Send", { runId: turn });
  w.end("backend");
  w.settle("crew.checkpoint", "backend", { _tag: "unchanged" });
  expect([heard, held, w.task(1).state]).toEqual([1, true, "landing"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (fresh === undefined && last !== null && → if (last !== null &&
it("CD-LEADATONCE: Two pieces finished at the same moment go to their free lead at once, one turn after the other and each once, and all planned work landed goes to it at once too; breaks: a small run stands for two minutes before each review and before its finish", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), writer("web")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.run("lead");
  newTask(w, "backend", "Button");
  newTask(w, "web", "Menu");
  w.end("lead");
  w.start("backend");
  w.start("web");
  const from = w.now;
  finish(w, "backend");
  finish(w, "web");
  const woken = () => w.turns("lead").slice(1);
  const accept = (piece: number, builder: string) => {
    w.run("lead");
    w.tool("lead", { tool: "review", input: { task: piece, verdict: "accept", note: "" } });
    w.end("lead");
    w.settle("crew.land", builder, LANDED);
  };
  expect(woken()).toEqual(["review"]);
  accept(1, "backend");
  expect(woken()).toEqual(["review", "review"]);
  accept(2, "web");
  expect([woken().length, w.state.lead.serving?.kind]).toEqual([3, "finish"]);
  expect(w.now - from).toBeLessThan(LEAD_WAKE_SPACING_MS);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | [wake.key]: "again" } } }); → [wake.key]: undefined! } } });
it("CD-LEADCUTWAITS: A review whose turn of the lead's was cut goes to it again two minutes after the last wake, once, a restart between them included, while another finished piece goes at once; breaks: a lead whose turns fail is woken again the moment each fails, or never hears of the piece again", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), writer("web")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.run("lead");
  newTask(w, "backend", "Button");
  newTask(w, "web", "Menu");
  w.end("lead");
  w.start("backend");
  w.start("web");
  finish(w, "backend");
  w.run("lead");
  w.end("lead", CUT);
  const reviews = () => w.turns("lead").length - 1;
  const cut = reviews();
  restarted(w);
  const afterRestart = reviews();
  finish(w, "web");
  const other = reviews();
  w.run("lead");
  w.tool("lead", { tool: "review", input: { task: 2, verdict: "accept", note: "" } });
  w.end("lead");
  const held = reviews();
  w.advance(LEAD_WAKE_SPACING_MS);
  for (const wake of w.armed("lead-wake")) w.fire("lead-wake", wake.key);
  const again = reviews();
  restarted(w);
  expect([cut, afterRestart, other, held, again, reviews()]).toEqual([1, 1, 2, 2, 3, 3]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (run.leadWakes >= LEAD_WAKES_MAX) return; → if (false) return;
it("CD-LEADTHIRTY: A lead woken at once for each new thing is woken thirty times in a row at most while no piece is done; breaks: a crewmate that keeps telling its lead something runs both without end", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.run("lead");
  newTask(w, "backend", "Button");
  w.end("lead");
  w.start("backend");
  for (let told = 0; told < 40; told += 1) {
    w.tool("backend", {
      tool: "report",
      input: { status: "progress", summary: `Step ${told}.`, tellLead: true },
    });
    if (w.turns("lead").length <= told + 1) break;
    w.run("lead");
    w.end("lead");
  }
  expect([w.turns("lead").length, w.state.run?.leadWakes]).toEqual([30, 30]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (wake.kind === "review") return askVerdictAgain(b, wake); → if (wake.kind === "review") return;
it("CD-NOVERDICT: A lead whose turn on a finished piece ended with no verdict is asked for it once more, and the person only after the second such turn; breaks: a piece the lead held back on purpose asks the person to do the lead's review", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "backend", title: "Buttons", brief: "Buttons." }],
  });
  w.end("lead");
  w.quiet();
  w.start("backend");
  w.advance(LEAD_WAKE_SPACING_MS);
  finish(w, "backend");
  const asked = (): ReadonlyArray<string> =>
    crewSnapshotOf(w.state, { ...VIEW, nowMs: w.now + 60 * 60_000 }).attention.map(
      (row) => row.kind,
    );
  w.run("lead");
  w.end("lead");
  expect(asked()).toEqual([]);
  w.advance(LEAD_WAKE_SPACING_MS);
  for (const wake of w.armed("lead-wake")) w.fire("lead-wake", wake.key);
  w.run("lead");
  w.end("lead");
  expect([w.turns("lead"), asked()]).toEqual([["message", "review", "review"], ["review-wait"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | reviewerElsewhere(state, task) !== undefined → false
it("CD-REVIEWERBUSY: A finished piece whose reviewer is at work on another one goes to the lead at once, who may land it, or leave it and be asked again with the reviewer's verdict; breaks: every builder stands idle behind the crew's one reviewer", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), writer("web"), reader("reviewer")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.run("lead");
  newTask(w, "backend", "Button");
  newTask(w, "web", "Menu");
  reviewPlanned(w, "#1");
  reviewPlanned(w, "#2");
  w.end("lead");
  const wakes = () => {
    for (const wake of w.armed("lead-wake")) w.fire("lead-wake", wake.key);
    return w.turns("lead").filter((turn) => turn === "review").length;
  };
  const built = (handle: string) => {
    w.start(handle);
    w.advance(LEAD_WAKE_SPACING_MS);
    finish(w, handle);
  };
  const judged = (piece: number) => {
    w.tool("reviewer", {
      tool: "review",
      input: { task: piece, verdict: "accept", note: "Good." },
    });
    w.tool("reviewer", { tool: "report", input: { status: "done", summary: "Good." } });
    w.end("reviewer");
  };
  const leadPasses = () => {
    w.run("lead");
    w.end("lead");
    w.advance(LEAD_WAKE_SPACING_MS);
  };
  built("backend");
  w.run("reviewer");
  const reviewing = wakes();
  built("web");
  expect([reviewing, wakes()]).toEqual([0, 1]);
  leadPasses();
  const passed = wakes();
  judged(1);
  wakes();
  w.run("lead");
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
  w.end("lead");
  w.run("reviewer");
  judged(2);
  w.advance(LEAD_WAKE_SPACING_MS);
  expect([passed, wakes(), w.task(2).state]).toEqual([1, 3, "review"]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | const spans = Math.floor((now - begun) / LONG_PIECE_MS); → const spans = 0;
it("CD-LONGPIECE: A piece its builder has worked on for two hours in a run goes to the lead once, who may have what is better handed in, and once more after every further two; breaks: a builder polishes one piece for half a day, nothing lands and nobody asks why", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "backend", title: "Buttons", brief: "Buttons." }],
  });
  w.end("lead");
  w.quiet();
  w.start("backend");
  const hour = 60 * 60_000;
  const askedAfter = (hours: number): number => {
    const before = w.turns("lead").length;
    w.advance(hours * hour);
    for (const wake of w.armed("piece-long"))
      if (wake.dueAt <= w.now) w.fire("piece-long", wake.key);
    const asked = w.turns("lead").length - before;
    if (asked > 0) {
      w.run("lead");
      w.end("lead");
    }
    return asked;
  };
  expect([askedAfter(1), askedAfter(1), askedAfter(1), askedAfter(1)]).toEqual([0, 1, 0, 1]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | const begun = task.attemptRows?.at(-1)?.startedAt; → const begun = task.attemptRows?.[0]?.startedAt;
it("CD-LONGAFTERBACK: A piece sent back counts its two hours from then, and its lead is asked about each round on its own; breaks: the lead that has just read a piece and sent it back is asked a minute later whether to cut it", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "backend", title: "Buttons", brief: "Buttons." }],
  });
  w.end("lead");
  w.quiet();
  w.start("backend");
  const hour = 60 * 60_000;
  const asked: Array<boolean> = [];
  const passes = (hours: number): void => {
    const before = w.turns("lead").length;
    w.advance(hours * hour);
    for (const wake of w.armed("piece-long"))
      if (wake.dueAt <= w.now) w.fire("piece-long", wake.key);
    asked.push(w.turns("lead").length > before);
    if (asked.at(-1) === true) {
      w.run("lead");
      w.end("lead");
    }
  };
  passes(2);
  passes(1.9);
  finish(w, "backend");
  w.run("lead");
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "reject", note: "Not green." } });
  w.end("lead");
  w.quiet();
  w.start("backend");
  passes(0.2);
  passes(1.8);
  expect(asked).toEqual([true, false, false, true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts |           : { report: reported, review: null }, →           : { report: reported },
it("CD-REBUILT: A piece sent back and built again carries no verdict on its new version, and its reviewer's send-back stays on the review piece with its time; breaks: the rebuilt piece's sheet leads with the old send-back and offers only Accept it anyway", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  w.press({ _tag: "start", ...OPTIONS, landing: "person" }, OTHER);
  w.quiet();
  newTask(w, "backend", "Button");
  w.start("backend");
  reviewPlanned(w, "#1");
  finish(w, "backend");
  w.run("reviewer");
  w.tool("reviewer", { tool: "review", input: { task: 1, verdict: "reject", note: "Not green." } });
  w.tool("reviewer", { tool: "report", input: { status: "done", summary: "Rejected." } });
  w.end("reviewer");
  const sentBack = w.task(1).review;
  const judgedAt = isoAt(w.now);
  w.advance(60_000);
  w.run("backend");
  finish(w, "backend");
  const tasks = crewSnapshotOf(w.state, VIEW).board.tasks;
  const piece = tasks.find((task) => task.id === w.task(1).id);
  const review = tasks.find((task) => task.id === w.task(2).id);
  expect([sentBack?.verdict, piece?.review, review?.verdict?.verdict, review?.verdict?.at]).toEqual(
    ["reject", null, "reject", judgedAt],
  );
});

// witness: apps/server/src/zerops/crew/engine/state.ts | run.draft?.branch ?? run.lands?.find((land) => land.host === member.host)?.branch ?? null → null
it("CD-OWNBASE: A piece started in a run works from the run's own base, the branch its run lands on, whatever branch the dev service stands on later: its copy is reset from it, takes it in and lands into it, after its run ends too; breaks: a piece lands another Draft's code its copy took from the dev service's tree", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS },
      door: { refusal: null },
      trees: { appdev: { branch: "main", settled: false } },
    },
    OTHER,
  );
  w.quiet();
  newTask(w, "backend", "Back to top");
  const reset = w.pending("crew.lane.reset", "backend")?.payload;
  w.start("backend");
  w.press({ _tag: "stop", runId: w.state.run!.id });
  w.quiet();
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  w.end("backend", { kind: "stopped", by: PERSON });
  w.checkpoint("backend");
  const merge = w.pending("crew.mergeIn", "backend")?.payload;
  w.mergeAndCheck("backend");
  w.press({ _tag: "land", taskId: w.task(1).id });
  expect(
    [reset, merge, w.pending("crew.land", "backend")?.payload].map((asked) =>
      asked !== undefined && "base" in asked ? asked.base : undefined,
    ),
  ).toEqual(["main", "main", "main"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (member.carryOn !== null) { → if (member.carryOn?.as === null) {
it("CD-STOPENDS: A person's Stop ends every carry-on its crew was owed, a redeploy's too: the piece it stopped goes on only when a run starts again; breaks: a stopped crew's piece starts again by itself once its dev service is back, and the carry-on it kept made its Mate refuse every update", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  newTask(w, "backend", "HUD");
  w.start("backend");
  w.observe("mate-thread", [deployRow(1, "ItemOpened", "running")] as never);
  w.press({ _tag: "stop", runId: w.state.run!.id }, PERSON);
  w.end("backend", { kind: "stopped", by: PERSON });
  w.checkpoint("backend");
  w.observe("mate-thread", [deployRow(2, "ItemClosed", "done")] as never);
  w.settle("crew.deploy.poll", "appdev", { phase: "ended" });
  w.settle("crew.recover", "appdev", { lost: [] });
  w.settle("crew.sweep", "backend", { swept: false, copy: { _tag: "held" } });
  expect(w.turns("backend")).toEqual(["task"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.claims.ts | if (event === "timeout" && b.state.members[claim.handle] !== undefined) { → if (false) {
it("CD-CLAIMLAPSED: A builder's ask to show its work on dev that nobody answers lapses on its crewmate, with the service and when, until it asks again; breaks: the person's other devices see the ask vanish as if someone had answered it", () => {
  const w = new CrewWorld();
  workingOnHud(w);
  asksToShow(w);
  w.advance(10 * 60_000);
  w.fire("claim-timeout", "appdev");
  const lapsed = () =>
    crewSnapshotOf(w.state, VIEW).crewmates.find((mate) => mate.handle === "backend")?.claimLapsed;
  const after = lapsed();
  asksToShow(w);
  expect([after, lapsed()]).toEqual([
    { host: "appdev", at: DateTime.formatIso(DateTime.makeUnsafe(w.now)) },
    undefined,
  ]);
});

/** Backend and frontend build on one dev service that declares one crew port, which backend was given. */
const onePort = () => {
  const w = new CrewWorld();
  w.tell({
    _tag: "Press",
    press: { _tag: "apply" },
    door: { refusal: null },
    home: home(lead(), writer("backend"), writer("frontend")),
    hosts: { appdev: { crewPorts: [3001], integration: null } },
  });
  w.quiet();
  w.settleAll("crew.lane.create", () => true, { _tag: "ready" });
  return w;
};

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | const port = free ?? idle?.crewPort ?? null; → const port = free ?? null;
it("CD-PORTLEND: A builder starting a piece takes the crew port a crewmate holds while idle, when none is free; breaks: the builder with the run's piece has no port while an idle crewmate keeps it", () => {
  const w = onePort();
  const given = [w.state.members.backend!.crewPort, w.state.members.frontend!.crewPort];
  newTask(w, "frontend", "Back to top");
  expect([...given, w.state.members.backend!.crewPort, w.state.members.frontend!.crewPort]).toEqual(
    [3001, null, null, 3001],
  );
});

// witness: apps/server/src/zerops/crew/engine/decide.claims.ts | set: { showFailure: { host, reason } }, → set: {},
it("CD-SHOWFAIL: A copy that did not start on dev keeps why on its crewmate, read from the supervisor's entry, until its next ask, and dev goes back to the tree; breaks: the reason shows for seconds and Try it waits ten minutes on a preview that never started", () => {
  const w = new CrewWorld();
  workingOnHud(w);
  asksToShow(w);
  turnEnds(w);
  w.press({ _tag: "claimGrant", host: "appdev" });
  w.settle("crew.claim.read", "appdev", READ);
  w.run("backend");
  turnEnds(w);
  w.settle("crew.claim.read", "appdev", {
    ...READ,
    shows: { backend: "port 3000 is busy" },
  });
  const failure = () =>
    crewSnapshotOf(w.state, VIEW).crewmates.find((mate) => mate.handle === "backend")?.showFailure;
  const kept = [failure(), w.turns("backend").at(-1)];
  w.run("backend");
  turnEnds(w);
  w.settle("crew.claim.read", "appdev", READ);
  asksToShow(w);
  expect([...kept, failure()]).toEqual([
    { host: "appdev", reason: "port 3000 is busy" },
    "claim-release",
    undefined,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | member.app === "running" ? "running" : member.runCommand === null ? "none" : member.app, → member.runCommand === null ? "none" : member.app,
it("CD-APPPROBE: A builder's turn end reads whether an app runs on its crew port from its copy, and one it runs itself shows running though the crew has no run command for it; breaks: the crew reads a builder's served app as none, and Try it and the reviewer find nothing", () => {
  const w = new CrewWorld();
  w.tell({
    _tag: "Press",
    press: { _tag: "apply" },
    door: { refusal: null },
    home: home(writer("backend")),
    hosts: { appdev: { crewPorts: [3001], integration: null } },
  });
  w.quiet();
  w.settleAll("crew.lane.create", () => true, { _tag: "ready" });
  newTask(w, "backend", "Back to top");
  w.start("backend");
  w.end("backend");
  const asked = w.pending("crew.app.probe", "backend")?.payload;
  w.settle("crew.app.probe", "backend", { state: "running" });
  expect([asked, crewSnapshotOf(w.state, VIEW).crewmates[0]?.app?.state]).toEqual([
    { kind: "crew.app.probe", handle: "backend", host: "appdev", port: 3001 },
    "running",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | reportLateLanding(b, done); → {}
it("CD-LATELAND: A piece of a stopped run accepted and landed afterwards tells the run's conversation again, with what landed now; breaks: the stop's report keeps saying nothing landed, and the Mate puts nothing in a Draft though the piece is in its tree", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, from: { conversationId: "mate-thread" } });
  w.quiet();
  newTask(w, "backend", "Back to top");
  w.start("backend");
  finish(w, "backend");
  w.press({ _tag: "stop", runId: w.state.run!.id });
  w.quiet();
  landIt(w, 1);
  expect(
    w.delivered.flatMap(({ command, handle }) =>
      handle === null && command._tag === "Send" ? [command.card?.runEnd?.landed ?? null] : [],
    ),
  ).toEqual([[], ["Back to top"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.land.ts | return reviewRunOver(state, review) ? "its run ended" : undefined; → return undefined;
it("CD-REVIEWCLOSES: A linked review left open when its run stops closes once its reviewer's turn is over, its reason kept, and the piece it was for waits for the person's Accept; breaks: a stopped run's review holds its piece's Accept forever and rides into the next run as a piece that never finishes", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  w.press({ _tag: "start", ...OPTIONS, landing: "person" }, OTHER);
  w.quiet();
  newTask(w, "backend", "Placeholder");
  w.start("backend");
  reviewPlanned(w, "#1");
  finish(w, "backend");
  w.run("reviewer");
  w.press({ _tag: "stop", runId: w.state.run!.id });
  w.quiet();
  const reviewing = w.task(2).state;
  w.end("reviewer", { kind: "stopped", by: PERSON });
  expect([
    reviewing,
    w.task(2).state,
    crewSnapshotOf(w.state, VIEW).board.tasks[1]?.reason,
  ]).toEqual(["working", "discarded", "its run ended"]);
  landIt(w, 1);
  expect(w.task(1).state).toBe("landed");
});

// witness: apps/server/src/zerops/crew/engine/decide.land.ts | const reviewed = judge === "readers" || judge === "lead"; → const reviewed = judge === "lead";
it("CD-REVIEWFIRST: In a run the person lands, a built piece with a linked review waits for its reviewer, who starts on it, and the person's Accept comes only after the verdict, which stays on the piece; breaks: the person accepts the piece first and its review never starts, leaving the run working with nobody at work", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  w.press({ _tag: "start", ...OPTIONS, landing: "person" }, OTHER);
  w.quiet();
  newTask(w, "backend", "Placeholder");
  w.start("backend");
  reviewPlanned(w, "#1");
  finish(w, "backend");
  const built = w.task(1).state;
  w.press({ _tag: "land", taskId: w.task(1).id });
  const early = w.rejection();
  const reviewing = crewSnapshotOf(w.state, {
    crews: [],
    nowMs: w.now,
    epoch: 1,
    logins: {},
    devHosts: {},
    memory: {},
    context: {},
  }).board.tasks[0]?.reviewing;
  expect([built, early, reviewing]).toEqual(["review", "wrong-state", ["reviewer"]]);
  w.run("reviewer");
  w.tool("reviewer", { tool: "review", input: { task: 1, verdict: "accept", note: "Checked." } });
  w.tool("reviewer", { tool: "report", input: { status: "done", summary: "Accepted." } });
  w.end("reviewer");
  const reviewed = [w.task(1).state, w.task(1).review?.by];
  landIt(w, 1);
  expect([...reviewed, w.task(1).state]).toEqual(["ready", "reviewer", "landed"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | set: { app: app.state, appFailure: app.failure ?? null }, → set: { app: app.state, appFailure: null },
it("CD-TRYFAIL: Try it on a built piece whose app can't start says why on its builder's app, and the piece still waits for its Accept; a new Try it drops the old reason; breaks: Try it is silent when the app can't start, or the failure takes the piece's Accept away", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend", { run: "npm run dev" })));
  newTask(w, "backend", "Placeholder");
  w.start("backend");
  finish(w, "backend");
  const failure = () =>
    crewSnapshotOf(w.state, {
      crews: [],
      nowMs: w.now,
      epoch: 1,
      logins: {},
      devHosts: {},
      memory: {},
      context: {},
    }).crewmates[0]?.app?.failure;
  w.press({ _tag: "appRun", handle: "backend" });
  w.settle("crew.app.run", "backend", { state: "stopped", failure: "port 3001 is busy" });
  const said = [failure(), w.task(1).state];
  w.press({ _tag: "appRun", handle: "backend" });
  const again = failure();
  landIt(w, 1);
  expect([...said, again, w.task(1).state]).toEqual([
    "port 3001 is busy",
    "ready",
    undefined,
    "landed",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | set: { appFailure: "every try to start it failed" }, → set: { appFailure: null },
it("CD-TRYGIVENUP: Try it whose start the Mate gave up on says so on the crewmate's app, each time anew: a new press drops it and the next give-up says it again; breaks: a start that failed for good leaves Try it off until the page is loaded again", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend", { run: "npm run dev" })));
  const failure = () => w.state.members["backend"]?.appFailure ?? null;
  const said: Array<string | null> = [];
  for (let press = 0; press < 2; press += 1) {
    w.press({ _tag: "appRun", handle: "backend" });
    said.push(failure());
    w.fail("crew.app.run", "backend", "ssh: connection refused");
    said.push(failure());
  }
  expect(said).toEqual([
    null,
    "every try to start it failed",
    null,
    "every try to start it failed",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | const built = BUILT_STATES.has(task.state); → const built = false;
it("CD-BUILTSTAYS: A person's message to a builder whose piece waits for Accept reaches it as a turn and leaves the piece waiting, its Accept held while that turn runs; only the builder's report done again merges and checks it anew; breaks: a note reopens a built piece to building with no turn running and no Accept", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  newTask(w, "backend", "Placeholder");
  w.start("backend");
  finish(w, "backend");
  w.press({ _tag: "message", handle: "backend", text: "Show it on dev first.", attachments: [] });
  expect([w.task(1).state, w.turns("backend").at(-1)]).toEqual(["ready", "message"]);
  w.run("backend");
  w.press({ _tag: "land", taskId: w.task(1).id });
  const acceptMidTurn = w.rejection();
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Changed it." } });
  w.end("backend");
  w.checkpoint("backend");
  expect([acceptMidTurn, w.task(1).state, !!w.pending("crew.mergeIn")]).toEqual([
    "wrong-state",
    "merging",
    true,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.land.ts | if (pending || draftHold(b, member, "merge") !== undefined) return; → if (pending) return;
it("CD143: In a Draft two builders' pool trees share, a piece reported done is merged into its copy only once its tree holds the Draft's newest code, so its check, and any turn the check or the review sends back, runs on what other pieces landed meanwhile; breaks: a builder checks and reworks on a copy without a fix another piece landed, and redoes it", () => {
  const w = new CrewWorld();
  w.apply(home(poolWriter("backend"), poolWriter("frontend", "apppool-2")));
  w.tell({
    _tag: "Press",
    press: { _tag: "start", ...OPTIONS, draft: { number: 3 } },
    door: { refusal: null },
    changes: [DRAFT],
  });
  w.settle("crew.tree.start", "backend", { kind: "already-there" });
  w.settle("crew.tree.start", "frontend", { kind: "already-there" });
  newTask(w, "backend", "Endpoint");
  w.start("backend");
  newTask(w, "frontend", "Page");
  const page = w.start("frontend");
  finish(w, "backend");
  landIt(w, 1);
  w.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  // The landing reached the piece under way: its steer joins the turn it runs.
  w.settleAll("crew.deliver", (command) => command._tag === "Send" && command.steer === page, {
    runId: page,
  });
  w.tool("frontend", { tool: "report", input: { status: "done", summary: "Done." } });
  w.end("frontend");
  w.checkpoint("frontend");
  expect([
    w.pending("crew.mergeIn", "frontend"),
    w.pending("crew.tree.start", "frontend")?.payload,
  ]).toMatchObject([undefined, { host: "apppool-2", head: "c".repeat(40) }]);
  w.settle("crew.tree.start", "frontend", {
    kind: "holds-work",
    commits: [],
    dirty: false,
    copy: "frontend",
  });
  expect(w.pending("crew.mergeIn", "frontend")?.payload).toMatchObject({ handle: "frontend" });
});

/** The Mate's copies of a Draft as the crew brought them to its head: one left behind, one there. */
const MATE_COPIES = {
  copies: [
    { alias: "webpool-9", copy: { kind: "holds-work", commits: [], dirty: true } },
    { alias: "apppool-9", copy: { kind: "fast-forwarded" } },
  ],
} as const;

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | followMateCopy(b, run.id, { ...draft, head }); → followMateCopy(b, run.id, draft);
it("CD144: Each head the crew hands its run's Draft as the run goes is brought to the Mate's own copies of the Draft too, and a copy left behind says so on its row; breaks: the Draft's address serves code hours older than the Draft, and nobody can tell", () => {
  const w = landingHandedBack();
  const landed = "c".repeat(40);
  w.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  expect(w.pending("crew.draft.copy")?.payload).toEqual({
    kind: "crew.draft.copy",
    branch: "first-page",
    head: landed,
  });
  w.settle("crew.draft.copy", undefined, MATE_COPIES);
  expect(w.state.attention.map(({ id }) => id)).toEqual(["draft-copy:webpool-9"]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | entry.withMate !== true → true
it("CD-COPYWITHMATE: The Mate's own copy of the Draft left behind is told to the Mate once, in the conversation its run reports to, and never asked of the person; breaks: the person is told a copy couldn't get the code, with no press that sets it right, while the Mate that could never hears of it", () => {
  const w = landingHandedBack({ from: { conversationId: "mate-thread" } });
  w.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  w.settle("crew.draft.copy", undefined, MATE_COPIES);
  const snapshot = crewSnapshotOf(w.state, { ...VIEW, nowMs: w.now });
  expect([toMateCards(w), snapshot.attention.map((row) => row.kind)]).toEqual([["question"], []]);
});

// witness: apps/server/src/zerops/crew/crewDraft.ts | if (read.dirty || read.outside.length > 0) { → if (read.dirty) {
it("CD145: The Mate's copy of a Draft follows a head the crew handed there only as a fast-forward of a clean tree: one holding edits or commits the head lacks is left as it is, and one standing at or past the head stays there; breaks: the engine throws away the Mate's own work, or moves the Draft's address back to an older head", () => {
  const copy = (read: Parameters<typeof decideDraft<"copy">>[1]) => decideDraft("copy", read);
  expect([
    copy(poolTree()),
    copy(poolTree({ contains: true, outside: [OWN] })),
    copy(poolTree({ outside: [COMMIT] })),
    copy(poolTree({ dirty: true })),
    copy({ kind: "pool", fetched: false, detail: "HQ refused the read." }),
  ]).toEqual([
    { kind: "fast-forwarded" },
    { kind: "already-there" },
    { kind: "holds-work", commits: [COMMIT], dirty: false },
    { kind: "holds-work", commits: [], dirty: true },
    { kind: "fetch-refused", detail: "HQ refused the read." },
  ]);
});

const deliveryView = {
  crews: [],
  nowMs: 0,
  epoch: 1,
  logins: {},
  devHosts: {},
  memory: {},
  context: {},
};
/** A delivery the engine could not carry out, settled failed for good in its cause's words. */
const failDelivery = (
  w: CrewWorld,
  which: (payload: Extract<CrewEffectPayload, { kind: "crew.deliver" }>) => boolean,
) => {
  const effect = w.effects.find(
    ({ payload }) => payload.kind === "crew.deliver" && which(payload),
  )!;
  w.effects = w.effects.filter((other) => other !== effect);
  w.tell(
    {
      _tag: "EffectSettled",
      effectId: effect.effectId,
      outcome: {
        kind: "failed",
        reason: "Cause([Die(TypeError: Cannot read properties of undefined)])",
      },
    },
    { kind: "engine" },
  );
  return effect.effectId;
};

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts |         ? deliveryFailed(pending) →         ? { ...deliveryFailed(pending), text: "Cause(failed)" }
it("CD148: A crew delivery that fails for good stands as a delivery row whose words never carry why it failed, and its Not now only lets it go, leaving the piece it was for as it stands; breaks: the person reads a crash dump as what the crew needs of them, or setting the row aside drops their piece", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"))).quiet();
  w.press({ _tag: "message", handle: "backend", text: "Add a score counter.", attachments: [] });
  w.settle("crew.lane.reset", "backend", { _tag: "ready", resetTo: null });
  const failed = failDelivery(
    w,
    (payload) => payload.handle === "backend" && payload.command._tag === "Send",
  );
  const rowOf = () =>
    crewSnapshotOf(w.state, deliveryView).attention.find((entry) => entry.id === failed);
  const row = rowOf();
  const piece = row?.taskId == null ? undefined : w.state.tasks[row.taskId]?.state;
  expect([row?.kind, row?.handle, row?.text?.includes("Cause("), row?.retry]).toEqual([
    "delivery-failed",
    "backend",
    false,
    undefined,
  ]);
  w.press({ _tag: "operationDiscard", handle: "backend", operationId: failed });
  expect([rowOf(), row?.taskId == null ? undefined : w.state.tasks[row.taskId]?.state]).toEqual([
    undefined,
    piece,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts |     (isRunReport(pending) || (delivery.command._tag === "Hold" && !delivery.command.held)); →     (isRunReport(pending) || delivery.command._tag === "Hold");
it("CD149: When the crew's word to the conversation it was set up from that its start is over never arrives, its row's Try again tells it once more, while a hold that never arrived is not sent again; breaks: the conversation stays held for good behind a row with no way out, or a late Try again holds a conversation whose crew started long ago", () => {
  const w = setUpAndStarted(comingWriter("backend"));
  const hold = failDelivery(w, ({ command }) => command._tag === "Hold" && command.held);
  w.settle("crew.copy.acquire", "backend", acquired("apppool-1"));
  w.settle("crew.tree.start", "apppool-1", { kind: "already-there" });
  w.settle("crew.lane.create", "backend", { _tag: "ready" });
  const release = failDelivery(w, ({ command }) => command._tag === "Hold" && !command.held);
  const rows = () =>
    crewSnapshotOf(w.state, deliveryView)
      .attention.filter((entry) => entry.kind === "delivery-failed")
      .map((entry) => [entry.id, entry.retry ?? false]);
  expect(rows()).toEqual([
    [hold, false],
    [release, true],
  ]);
  w.press({ _tag: "operationContinue", handle: "lead", operationId: release });
  const told = w.effects.flatMap(({ payload }) =>
    payload.kind === "crew.deliver" && payload.command._tag === "Hold"
      ? [[payload.conversationId, payload.command.held]]
      : [],
  );
  expect([rows(), told]).toEqual([[[hold, false]], [["mate-thread", false]]]);
});

// witness: apps/server/src/zerops/crew/engine/effects/deliver.ts |         if (!isConversationId(payload.conversationId)) { →         if (payload.conversationId === null) {
it.effect(
  "CD147: A crew delivery whose record names no conversation is refused for good before anything is told, so its row stands at once; breaks: the delivery dies on the missing id, is retried as a crash, and its row shows the crash",
  () =>
    Effect.gen(function* () {
      const handler = yield* makeDeliver;
      const row: EffectRow = {
        effectId: EffectId.make("crew/main/e/crew.deliver/1"),
        conversationId: ConversationId.make("crew/main"),
        ownerKind: "crew",
        lane: "deliver/crew" as EffectRow["lane"],
        kind: "crew.deliver",
        class: "replay-safe",
        runId: null,
        payload: {
          handle: "",
          principal: { kind: "engine" },
          command: { _tag: "HoldForCrew", held: false },
        },
        state: "running",
        attempt: 1,
        availableAt: 0,
        claimedBoot: BootId.make("boot-1"),
        lastError: null,
        outcome: null,
        settleAttempt: 0,
      };
      const exit = yield* Effect.exit(handler.run(row));
      expect(
        Exit.isSuccess(exit) && exit.value._tag === "Done" && exit.value.outcome.kind === "failed"
          ? [exit.value.outcome.kind, exit.value.outcome.refused]
          : String(exit),
      ).toEqual(["failed", true]);
    }).pipe(
      Effect.provide(
        Conversations.layer().pipe(
          Layer.provideMerge(Layer.mergeAll(EngineStore.layer, EngineSignals.layer)),
          Layer.provideMerge(sqliteWithEngineTables),
        ),
      ),
    ),
);

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts |         if (member.pool === null) { →         if (member.pool !== null) {
it("CD155: A piece under way hears once that another builder's piece landed in the code it goes into, steered into the turn it runs, else with its next turn; breaks: a builder works on for hours on code another piece already changed, and learns it only when its merge clashes", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend"), writer("frontend")));
  newTask(w, "backend", "Endpoint");
  w.start("backend");
  newTask(w, "frontend", "Page");
  w.start("frontend");
  finish(w, "backend");
  landIt(w, 1);
  w.end("frontend");
  w.checkpoint("frontend");
  newTask(w, "backend", "Footer");
  w.start("backend");
  finish(w, "backend");
  landIt(w, 3);
  goOn(w, "frontend");
  w.run("frontend");
  w.end("frontend");
  w.checkpoint("frontend");
  goOn(w, "frontend");
  const told = w.delivered.flatMap(({ handle, command }) =>
    handle === "frontend" && command._tag === "Send"
      ? [
          [
            command.steer !== undefined,
            command.text.includes("piece 1 “Endpoint”"),
            command.text.includes("piece 3 “Footer”"),
          ],
        ]
      : [],
  );
  expect(told).toEqual([
    [false, false, false],
    [true, true, false],
    [false, false, true],
    [false, false, false],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |     ...(input.landing === undefined ? {} : { landing: input.landing }), →     ...{},
it("CD156: Resuming a run with another landing mode changes how it lands from then on: a piece ready for the person's Land lands without a press once the run lands when the check passes; breaks: to let the crew land on its own the person must stop the run and start another", () => {
  const w = new CrewWorld();
  working(w);
  run(w, "person");
  finish(w, "backend");
  const ready = [w.task(1).state, w.pending("crew.land", "backend") !== undefined];
  w.press({ _tag: "pause", runId: w.state.run!.id });
  w.press({ _tag: "resume", runId: w.state.run!.id, landing: "check" });
  expect([ready, w.pending("crew.land", "backend") !== undefined]).toEqual([
    ["ready", false],
    true,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |   if (branch === null || branch === MAIN_BRANCH) return null; →   if (branch === null || branch !== MAIN_BRANCH) return null;
it("CD157: A run started in no Draft names the branch each builder's dev service has checked out, on the run and in its lead's next turn, and starts while that branch is main: one on an open Draft's branch, or on any other holding work main lacks, is refused as off main; breaks: the run lands into a Draft nobody chose, or into a branch the Mate works on, two writers on one dev service", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  const start = (branch: string) =>
    w.tell(
      {
        _tag: "Press",
        press: { _tag: "start", ...OPTIONS },
        door: { refusal: null },
        changes: [DRAFT],
        trees: { appdev: { branch, settled: false } },
      },
      OTHER,
    );
  start("first-page");
  const onDraft = [w.rejection(), w.state.run];
  start("next-page");
  const onOther = [w.rejection(), w.rejectionDetail(), w.state.run];
  start("main");
  expect([
    onDraft,
    onOther,
    w.state.run?.lands,
    leadTurnWords(w).map((text) => text.includes("appdev's tree on branch main")),
  ]).toEqual([
    ["off-main", null],
    ["off-main", "appdev isn't on main", null],
    [{ host: "appdev", branch: "main" }],
    [true],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |   return settled ? null : `${host} isn't on main`; →   return `${host} isn't on main`;
it("CD-SETTLEDLANDS: A run started in no Draft while a builder's dev service stands on another branch holding nothing main lacks (the Mate's working branch once its Draft merged) starts and lands on main, as the crew's snapshot says before any press; one on an open Draft's branch is refused with that Draft's words even so; breaks: after every merged Draft the crew refuses to start because the dev service isn't on main, with nothing of the Mate's in the way", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  const trees = (branch: string) => ({ appdev: { branch, settled: true } });
  const start = (branch: string) =>
    w.tell(
      {
        _tag: "Press",
        press: { _tag: "start", ...OPTIONS },
        door: { refusal: null },
        changes: [DRAFT],
        trees: trees(branch),
      },
      OTHER,
    );
  const landing = crewSnapshotOf(w.state, {
    ...VIEW,
    lands: { trees: trees("mate/lark"), changes: [DRAFT] },
  }).landing;
  start("first-page");
  const onDraft = [w.rejection(), w.rejectionDetail(), w.state.run];
  start("mate/lark");
  expect([landing, onDraft, w.state.run?.lands]).toEqual([
    { hosts: [{ host: "appdev", branch: "main" }], refusal: null },
    ["off-main", "appdev is on Draft #3's work", null],
    [{ host: "appdev", branch: "main" }],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | return { hosts: [...verdict.lands], refusal: verdict.refusal }; → return { hosts: [...verdict.lands], refusal: null };
it("CD-LANDSFIRST: The crew's snapshot says, before any start, where a run in no Draft would land and the very words its start would be refused with while a builder's dev service stands on an open Draft's branch; breaks: Give offers a start the press then refuses, with nothing said before it", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  const landing = (branch: string) =>
    crewSnapshotOf(w.state, {
      ...VIEW,
      lands: { trees: { appdev: { branch, settled: false } }, changes: [DRAFT] },
    }).landing;
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS },
      door: { refusal: null },
      changes: [DRAFT],
      trees: { appdev: { branch: "first-page", settled: false } },
    },
    OTHER,
  );
  expect([w.rejection(), landing("first-page")?.refusal, landing("main")]).toEqual([
    "off-main",
    w.rejectionDetail(),
    { hosts: [{ host: "appdev", branch: "main" }], refusal: null },
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts |       if (kept._tag === "kept" && afresh !== undefined) queueAfresh(b, task, afresh); →       if (kept._tag === "kept" && afresh !== undefined) step(b, task, { type: "discard" });
it("CD158: Start afresh puts a started piece's work aside and starts the same piece again as its next attempt on a copy reset to your tree, its id, brief and dependencies kept and the review of its old attempt gone; breaks: to restart a piece the person discards it, losing its id, what depends on it and its reviews", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  newTask(w, "backend", "First");
  w.start("backend");
  newTask(w, "backend", "Second", PERSON, [w.task(1).id]);
  finish(w, "backend");
  w.press({ _tag: "pause", runId: w.state.run!.id });
  w.press({ _tag: "review", taskId: w.task(1).id, verdict: "reject", note: "Wrong approach." });
  const id = w.task(1).id;
  w.press({ _tag: "taskAfresh", taskId: id });
  const kept = w.pending("crew.lane.keep", "backend")?.payload;
  w.settle("crew.lane.keep", "backend", { _tag: "kept" } as never);
  const piece = w.task(1);
  expect([
    kept?.kind,
    piece.id,
    piece.state,
    piece.counters.attempt,
    piece.review,
    piece.version,
    w.task(2).dependsOn,
    w.pending("crew.lane.reset", "backend")?.payload,
  ]).toEqual([
    "crew.lane.keep",
    id,
    "queued",
    2,
    null,
    { number: 1, tip: null, attempt: 1 },
    [id],
    { kind: "crew.lane.reset", handle: "backend", taskId: id, attempt: 2, base: null },
  ]);
});

/** The crew as a client reads it now. */
const snapshotNow = (w: CrewWorld) =>
  crewSnapshotOf(w.state, {
    crews: [],
    nowMs: w.now,
    epoch: 1,
    logins: {},
    devHosts: {},
    memory: {},
    context: {},
  });

const isoAt = (ms: number) => DateTime.formatIso(DateTime.makeUnsafe(ms));

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | if (replyKey !== undefined && replyKey !== current) { → if (false) {
it("CD-REPEATEDASK: If another tab answers and the same crewmate asks the same words again, the crew refuses the first question's late answer and keeps the second question open, and an answer that names no question, from a tab opened earlier, is taken; breaks: words typed for one question answer the next, or an open tab can answer nothing", () => {
  const w = new CrewWorld();
  working(w);
  const ask = () => {
    asks(w, "backend", "Per plant or per order?");
    turnEnds(w);
    return snapshotNow(w).attention.find((row) => row.kind === "question")!.replyKey!;
  };
  const answer = {
    _tag: "answer" as const,
    handle: "backend",
    taskId: w.task(1).id,
    replyKey: ask(),
    text: "Per order",
  };
  const first = w.pressRaw(answer, OTHER);
  w.advance(1000);
  w.run("backend");
  const next = ask();
  const late = w.pressRaw({ ...answer, text: "Per plant" });
  expect([first._tag, late._tag, w.task(1).state, w.turns("backend")]).toEqual([
    "Accept",
    "Reject",
    "blocked",
    ["task", "answer"],
  ]);
  expect(next).not.toBe(answer.replyKey);
  const { replyKey: _none, ...keyless } = answer;
  expect(w.pressRaw(keyless)._tag).toBe("Accept");
});

// witness: apps/server/src/zerops/crew/engine/project.ts |   choices === undefined || choices.length === 0 ? {} : { choices }; →   ({});
it("CD160: A crewmate's question, and the lead's own, offers the person the answers its asker named, and a question that named none offers none; breaks: the person types an answer the crewmate already offered as a choice", () => {
  const offered = (choices: ReadonlyArray<string> | undefined) => {
    const w = new CrewWorld();
    working(w);
    w.tool("backend", {
      tool: "report",
      input: {
        status: "blocked",
        summary: "?",
        question: "Per plant or per order?",
        ...(choices === undefined ? {} : { choices }),
      },
    });
    w.end("backend");
    return snapshotNow(w).attention.find((row) => row.kind === "question")?.choices ?? null;
  };
  const led = new CrewWorld();
  led.apply(home(lead(), writer("backend")));
  led.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  led.quiet();
  led.tool("lead", {
    tool: "report",
    input: {
      status: "blocked",
      summary: "?",
      question: "One flat fee or per item?",
      needs: "person",
      choices: ["Flat", "Per item"],
    },
  });
  expect([
    offered(["Per plant", "Per order"]),
    offered(undefined),
    snapshotNow(led).attention.find((row) => row.kind === "question")?.choices ?? null,
  ]).toEqual([["Per plant", "Per order"], null, ["Flat", "Per item"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts |   const persons = as.kind === "person" && card === null; →   const persons = as.kind === "person" && mate === undefined && card === null;
it("CD-LEADHEARS: A person's message to the lead answers the question the lead has with them, as a message to a builder answers its own; breaks: the lead goes on with the answer while every surface still asks the person for it", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  const asked = () => crewNeedsYou(w.state, w.now).map((row) => row.kind);
  w.run("lead");
  asks(w, "lead", "Can you measure it on a real Mac?");
  w.end("lead");
  const before = asked();
  // As every press of the kind arrives, with the Mate's main conversation beside it.
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "message", handle: "lead", text: "Yes, I will.", attachments: [] },
      door: { refusal: null },
      mate: ConversationId.make("mate-main"),
    },
    PERSON,
  );
  expect([before, asked()]).toEqual([["question"], []]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts |   const persons = as.kind === "person" && card === null; →   const persons = card === null;
it("CD-MATESFACT: A fact the Mate tells the lead on its own reaches the lead, yet answers no question the lead has with the person and counts none of its wakes afresh; breaks: the Mate's note takes the lead's question off the person's card unanswered", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.run("lead");
  asks(w, "lead", "Can you measure it on a real Mac?");
  w.end("lead");
  w.state = { ...w.state, run: { ...w.state.run!, leadWakes: 3 } };
  const text = "From your Mate: the models are in the copy.";
  w.press({ _tag: "tell", text, mentions: [] }, { kind: "crew", startedBy: "user-2" });
  const sent = w.pending("crew.deliver", "lead");
  expect([
    JSON.stringify(sent).includes(text),
    crewNeedsYou(w.state, w.now).map((row) => row.kind),
    w.state.run?.leadWakes,
  ]).toEqual([true, ["question"], 3]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts |       missed.push(`@${handle}`); →       reached.push(`@${handle}`);
it("CD-MATEALSO: What the Mate tells the lead of its own for crewmates the lead named reaches each at once on the piece it works on, in the Mate's name, starts no piece for one at none, and the lead is told who has it and whom to pass it on to; breaks: the lead waits for what it asked and carries it over by hand, or a note opens a piece nobody planned", () => {
  const w = new CrewWorld();
  w.apply({ ...home(lead(), writer("backend"), writer("frontend")), leadAsksFirst: true });
  w.press({ _tag: "start", ...OPTIONS }, OTHER);
  w.quiet();
  w.run("lead");
  planned(w, "First");
  w.end("lead");
  w.start("backend");
  const pieces = Object.keys(w.state.tasks).length;
  w.press(
    {
      _tag: "tell",
      text: "From your Mate: the tools are in shared.",
      mentions: [],
      also: { handles: ["backend", "frontend"], text: "The tools are in shared." },
    },
    { kind: "crew", startedBy: "user-2" },
  );
  const told = (handle: string) => JSON.stringify(w.pending("crew.deliver", handle) ?? null);
  expect([
    told("backend").includes("from your Mate") &&
      told("backend").includes("The tools are in shared."),
    told("frontend"),
    told("lead").includes("I told @backend this too"),
    told("lead").includes("It did not reach @frontend"),
    Object.keys(w.state.tasks).length - pieces,
  ]).toEqual([true, "null", true, true, 0]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts |       ...(words === null ? {} : { lastSaid: { words, at: event.at } }), →       lastSaid: words === null ? null : { words, at: event.at },
it("CD-SAIDSTAYS: The crew's newest finished words stay said while who said them works again, and through a turn of theirs that says nothing, until newer ones are finished; breaks: once everyone in a crew works its Mate's menu line falls back to the Mate's own words of hours ago", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.run("lead");
  w.says("lead", "I accepted **all three** pieces.");
  w.end("lead");
  const goOn = () => w.press({ _tag: "message", handle: "lead", text: "Go on.", attachments: [] });
  goOn();
  w.run("lead");
  const working = crewSaidOf(w.state)?.words;
  w.end("lead");
  const silent = crewSaidOf(w.state)?.words;
  goOn();
  w.run("lead");
  w.says("lead", "Two more are in.");
  const unfinished = crewSaidOf(w.state)?.words;
  w.end("lead");
  expect([working, silent, unfinished, crewSaidOf(w.state)?.words]).toEqual([
    "I accepted all three pieces.",
    "I accepted all three pieces.",
    "I accepted all three pieces.",
    "Two more are in.",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts |   if (question != null) { →   if (question == null) {
it("CD161: A piece keeps the last question the person answered on it, with the answer and when it was given, after its crewmate goes on; breaks: the piece's row forgets the person's decision the moment its crewmate resumes", () => {
  const w = new CrewWorld();
  working(w);
  asks(w, "backend", "Per plant or per order?");
  w.end("backend");
  w.advance(60_000);
  w.press({ _tag: "answer", handle: "backend", taskId: w.task(1).id, text: "Per order" });
  expect([w.task(1).state, snapshotNow(w).board.tasks[0]?.answered]).toEqual([
    "working",
    { question: "Per plant or per order?", answer: "Per order", at: isoAt(w.now) },
  ]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts |       startedAt: after.updatedAt, →       startedAt: 0,
it("CD162: A piece of the lead's plan says when the person accepted it and when its attempt started, so how long it took to build is its landing less its start; breaks: a finished piece reads as built in no time, or the plan as accepted when it was proposed", () => {
  const w = new CrewWorld();
  w.apply({ ...home(lead(), writer("backend")), leadAsksFirst: true });
  w.press({ _tag: "start", ...OPTIONS, landing: "check" }, OTHER);
  w.quiet();
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "backend", title: "Wrap option", brief: "Wrap it." }],
  });
  w.advance(60_000);
  const acceptedAt = w.now;
  w.press({ _tag: "planAccept", taskIds: [w.task(1).id] });
  w.advance(60_000);
  w.start("backend");
  const startedAt = w.task(1).attemptRows?.at(-1)?.startedAt;
  w.advance(5 * 60_000);
  finish(w, "backend");
  w.settle("crew.land", "backend", LANDED);
  const task = snapshotNow(w).board.tasks[0];
  expect([
    task?.state,
    task?.acceptedAt,
    task?.startedAt === undefined || task.landedAt === null
      ? null
      : Date.parse(task.landedAt) - Date.parse(task.startedAt),
    startedAt !== undefined && startedAt > acceptedAt,
  ]).toEqual(["landed", isoAt(acceptedAt), 5 * 60_000, true]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts |   const first = task.attemptRows?.[0] ?? row; →   const first = row;
it("CD-BEGUN: A piece sent back starts another attempt and still says when its first began; breaks: a piece half an hour in the making reads as one of two minutes once its reviewer sent it back", () => {
  const w = underReview();
  const begun = snapshotNow(w).board.tasks[0]?.startedAt;
  w.tool("reviewer", { tool: "report", input: { status: "done", summary: "Read." } });
  w.end("reviewer");
  w.run("lead");
  w.advance(5 * 60_000);
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "reject", note: "Too dark." } });
  w.end("lead");
  w.run("backend");
  const task = snapshotNow(w).board.tasks[0];
  expect([begun === undefined, task?.begunAt === begun, task?.startedAt === begun]).toEqual([
    false,
    true,
    false,
  ]);
});

const startUpNext = (
  w: CrewWorld,
  goal: string,
  from?: { readonly conversationId: string; readonly task: string },
) =>
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, goal, ...(from === undefined ? {} : { from }) },
      door: { refusal: null },
      otherAtWork: true,
    },
    OTHER,
  );

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | if (otherAtWork !== undefined) return waitUpNext(b, press, shown); → if (otherAtWork === null) return waitUpNext(b, press, shown);
it("CD163: A start given while another of the Mate's crews works waits as the crew's one task up next and starts no run; a second start meanwhile is refused", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("builder")));
  const waiting = startUpNext(w, "Remember the last address at checkout");
  const second = startUpNext(w, "Another task");
  expect([
    waiting._tag,
    w.state.run,
    w.state.upNext?.press.goal,
    w.state.upNext?.as,
    second._tag,
  ]).toEqual(["Accept", null, "Remember the last address at checkout", OTHER, "Reject"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | goal.attachments ?? [], → [],
it("CD-STARTPICTURES: The pictures a crew's card names reach its lead with the goal, as a crew's first run begins, as a crew that rested starts and as one that waited up next takes its turn; breaks: a crew plans a page after a picture nobody in it has seen", () => {
  const sketch = {
    type: "image" as const,
    id: "crew-crew1-lead-1-sketch",
    name: "sketch.png",
    mimeType: "image/png",
    sizeBytes: 4,
  };
  const told = (w: CrewWorld) =>
    w.delivered.flatMap(({ handle, command }) =>
      handle === "lead" && command._tag === "Send" ? (command.attachments ?? []) : [],
    );
  const start = { _tag: "start" as const, ...OPTIONS, goal: "Checkout" };
  const rested = new CrewWorld();
  rested.apply(home(lead(), writer("builder")));
  rested.tell({ _tag: "Press", press: start, door: { refusal: null }, shown: [sketch] }, OTHER);
  const waited = new CrewWorld();
  waited.apply(home(lead(), writer("builder")));
  waited.tell(
    {
      _tag: "Press",
      press: start,
      door: { refusal: null },
      shown: [sketch],
      otherAtWork: true,
    },
    OTHER,
  );
  const before = told(waited).length;
  waited.tell({ _tag: "YourTurn" }, { kind: "engine" });
  const made = new CrewWorld();
  made.tell(
    {
      _tag: "Press",
      press: {
        _tag: "apply",
        start: { ask: "card-b", from: { conversationId: "mate-thread" }, options: OPTIONS },
      },
      door: { refusal: null },
      home: { ...home(lead(), reader("review")), ask: "card-b" },
      shown: [sketch],
    },
    OTHER,
  );
  expect([told(rested), before, told(waited), told(made)]).toEqual([
    [sketch],
    0,
    [sketch],
    [sketch],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts |   state.upNext?.press.ask === ask || →   false ||
it("CD-ASKHELD: A crew holds a crew-run card's start while it waits up next or runs, and no other card's, so another crew of the Mate is refused that card; breaks: a card pressed again while its Mate's crews were still being read starts its task on a second crew", () => {
  const up = new CrewWorld();
  up.apply(home(lead(), writer("builder")));
  up.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, goal: "Checkout", ask: "card-a" },
      door: { refusal: null },
      otherAtWork: true,
    },
    OTHER,
  );
  const running = new CrewWorld();
  running.apply(home(lead(), writer("builder")));
  running.press({ _tag: "start", ...OPTIONS, goal: "Checkout", ask: "card-a" }, OTHER);
  expect([
    holdsAsk(up.state, "card-a"),
    holdsAsk(running.state, "card-a"),
    holdsAsk(running.state, "card-b"),
  ]).toEqual([true, true, false]);
});

const createWhileOtherWorks = (w: CrewWorld) => {
  const definition = { ...home(lead(), writer("backend")), ask: "card-b" } as const;
  w.tell(
    {
      _tag: "Press",
      press: {
        _tag: "apply",
        start: { ask: "card-b", from: { conversationId: "mate-thread" }, options: OPTIONS },
      },
      door: { refusal: null },
      home: definition,
      otherAtWork: true,
    },
    OTHER,
  );
  return definition;
};

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts |       if (otherAtWork !== undefined) { →       if (otherAtWork === null) {
it("CD-FIRSTWAITS: A new crew created and started from its card while another of the Mate's crews works is made, and its first run waits as its task up next, holding nothing back from the conversation; breaks: two crews of one Mate run at once, and the Mate answers only one of them", () => {
  const w = new CrewWorld();
  const definition = createWhileOtherWorks(w);
  expect([
    w.state.applied?.definition.ask,
    w.state.run,
    w.state.starting,
    w.state.upNext?.press,
    w.state.upNext?.as,
    w.state.holding,
    w.turns("lead"),
  ]).toEqual([
    "card-b",
    null,
    null,
    {
      _tag: "start",
      ...OPTIONS,
      ask: "card-b",
      from: { conversationId: "mate-thread" },
      goal: definition.brief.title,
    },
    OTHER,
    null,
    [],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | startPressed(b, upNext.press, as, upNext.shown ?? [], true); → startPressed(b, upNext.press, as, []);
it("CD-TURNWHILEMADE: A new crew's turn that comes while its builders' copies are still being made starts its task then, its lead planning meanwhile; breaks: the turn is missed and the person has to press the card again", () => {
  const w = new CrewWorld();
  createWhileOtherWorks(w);
  w.tell({ _tag: "YourTurn" }, { kind: "engine" });
  expect([w.state.upNext, w.state.missedTurn, w.state.run?.state, w.turns("lead")]).toEqual([
    null,
    null,
    "running",
    ["goal"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts |     throw wrongState("the crew has a task up next: put it back on the Board first"); →     void b;
it("CD-REMOVE-UPNEXT: Remove the crew is refused while a task waits up next for it, and nothing changes; breaks: the removed crew's Board task stays taken on the Mate with nothing left to start it", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("builder")));
  startUpNext(w, "Remember the last address at checkout", { conversationId: "board", task: "t-1" });
  const waiting = w.state;
  w.press({ _tag: "removeCrew" });
  expect(w.rejection()).toBe("wrong-state");
  expect(w.state).toBe(waiting);
  // A task that came from no Board holds nothing there: it goes with its crew.
  const own = new CrewWorld();
  own.apply(home(lead(), writer("builder")));
  startUpNext(own, "Remember the last address at checkout");
  own.press({ _tag: "removeCrew" });
  expect([own.state.applied, own.state.upNext]).toEqual([null, null]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts |             ...(state.upNext.press.ask === undefined ? {} : { ask: state.upNext.press.ask }), →             ...{},
it("CD-UPNEXTCARD: A start up next names, on the crew's frame, the card pressed and the crew whose turn it waits out; breaks: the card that gave it spins as starting, and after a reload offers its crew again, while its crew only waits its turn", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("builder")));
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, goal: "Add a changelog line", ask: "card-b" },
      door: { refusal: null },
      otherAtWork: true,
    },
    OTHER,
  );
  const upNext = crewSnapshotOf(w.state, { ...VIEW, behind: "Catalogue crew" }).upNext;
  expect([upNext?.ask, upNext?.behind]).toEqual(["card-b", "Catalogue crew"]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts |               : { draft: { number: state.upNext.press.draft.number } }), →               : {}),
it("CD-UPNEXTDRAFT: A start up next names, on the crew's frame, the Draft its run will work in; breaks: that Draft's card offers Accept while a crew waits its turn to land into it", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("builder")));
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, goal: "Add a changelog line", draft: { number: 14 } },
      door: { refusal: null },
      otherAtWork: true,
    },
    OTHER,
  );
  expect(crewSnapshotOf(w.state, VIEW).upNext?.draft).toEqual({ number: 14 });
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | startPressed(b, upNext.press, as, upNext.shown ?? [], true); → startPressed(b, upNext.press, b.envelope.principal, [], true);
it("CD164: A crew's turn coming starts its task up next as the person who gave it, and its lead is told to plan and run that task as the run begins", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("builder")));
  startUpNext(w, "Remember the last address at checkout");
  w.tell({ _tag: "YourTurn" }, { kind: "engine" });
  const told = w.delivered.flatMap(({ handle, command }) =>
    handle === "lead" && command._tag === "Send" ? [command.text.split("\n")[0]] : [],
  );
  expect([w.state.upNext, w.state.run?.state, w.state.run?.startedBy, told]).toEqual([
    null,
    "running",
    "user-2",
    ["Plan and run the crew's new task: Remember the last address at checkout"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts |       if (payload.kind === "crew.deliver" && isRunReport(pending)) { →       if (payload.kind === "crew.deliver" && !isRunReport(pending)) {
it("CD-HANDOVER: A crew's ended run is handed over to the conversation it reports to, while its report is on its way and then while the run that report queued there runs, in which the Mate ships what the crew landed; breaks: the Mate's crew up next starts on the dev service the Mate is still moving to ship the last crew's work, and its builder's piece is parked as changed outside the crew", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, from: { conversationId: "mate-thread" } }, OTHER);
  const atWork = handOver(w.state);
  w.press({ _tag: "stop", runId: w.state.run!.id }, PERSON);
  const telling = handOver(w.state);
  const report = w.effects.find(
    (effect) =>
      effect.payload.kind === "crew.deliver" && effect.payload.conversationId === "mate-thread",
  );
  w.effects = w.effects.filter((effect) => effect !== report);
  w.tell(
    {
      _tag: "EffectSettled",
      effectId: report!.effectId,
      outcome: { kind: "ok", value: { runId: "mate-thread/r/4" } },
    },
    { kind: "engine" },
  );
  expect([atWork, telling, handOver(w.state)]).toEqual([
    null,
    { kind: "telling" },
    { kind: "shipping", conversationId: "mate-thread", runId: "mate-thread/r/4" },
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | text: `The task up next did not start: ${why}`, → text: "",
it("CD165: A task up next that can no longer start when its crew's turn comes is dropped, and the crew says why", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("builder")));
  startUpNext(w, "Remember the last address at checkout");
  w.press({ _tag: "removeCrewmate", handle: "lead", discardUnlanded: false });
  w.tell({ _tag: "YourTurn" }, { kind: "engine" });
  expect([
    w.state.upNext,
    w.state.lastError?.text.startsWith("The task up next did not start"),
  ]).toEqual([null, true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | throw wrongState("the work planned for it is gone"); → void 0;
it("CD-PLANGONE: A start on the lead's plan that waits up next is called by that plan and is dropped at its turn when nothing planned is left, the crew saying why, while one whose piece was planned again in between starts; breaks: the crew begins a run with nothing to do once the crew before it ends", () => {
  const waiting = () => {
    const w = new CrewWorld();
    w.apply(home(lead(), writer("backend")));
    const plan = (title: string) =>
      w.tool("lead", { tool: "propose", plan: [{ owner: "backend", title, brief: "Do it." }] });
    plan("Clock");
    w.tell(
      {
        _tag: "Press",
        press: { _tag: "start", ...OPTIONS },
        door: { refusal: null },
        otherAtWork: true,
      },
      OTHER,
    );
    const called = snapshotNow(w).upNext?.task;
    w.tool("lead", { tool: "withdraw", tasks: [1] });
    return { w, plan, called };
  };
  const gone = waiting();
  gone.w.tell({ _tag: "YourTurn" }, { kind: "engine" });
  const again = waiting();
  again.plan("Weather");
  again.w.tell({ _tag: "YourTurn" }, { kind: "engine" });
  expect([
    gone.called,
    gone.w.state.upNext,
    gone.w.state.run,
    gone.w.state.lastError?.text,
    again.w.state.run?.title,
  ]).toEqual([
    "Clock",
    null,
    null,
    "The task up next did not start: the work planned for it is gone",
    "Weather",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts |         ...(ask === undefined ? {} : { ask }), →         ...{},
it("CD-MISSEDTURN: A task up next whose turn came while its builder's dev service stood on an open Draft's branch is dropped, and the crew's frame names its card as a turn it missed until a start is given again; breaks: its card falls back to a fresh offer, and nothing says it waited, its turn came and it could not start", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("builder")));
  const from = { conversationId: "mate-thread", task: "board-7" };
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, goal: "Add a contributors line", ask: "card-c", from },
      door: { refusal: null },
      otherAtWork: true,
    },
    OTHER,
  );
  w.tell(
    {
      _tag: "YourTurn",
      trees: { appdev: { branch: "contributors-line", settled: false } },
      changes: [
        {
          number: 12,
          repos: [],
          title: "Contributors line",
          state: "open",
          branch: "contributors-line",
        },
      ],
    },
    { kind: "engine" },
  );
  const turn = [w.state.upNext, w.state.run];
  const missed = crewSnapshotOf(w.state, VIEW).missedTurn;
  w.press({ _tag: "start", ...OPTIONS, goal: "Add a contributors line", ask: "card-c", from });
  expect([turn, missed?.ask, missed?.from?.task, w.state.missedTurn]).toEqual([
    [null, null],
    "card-c",
    "board-7",
    null,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | [state.upNext?.press.from, "waits"] as const, → [undefined, "waits"] as const,
it("CD171: A crew holds the Board task its start up next is for as waiting, then its run's as worked while it works, and none once the run stopped; breaks: the Mate also works a task a crew was given, in its main conversation", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("builder")));
  const from = { conversationId: "mate-thread", task: "board-7" };
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, goal: "Hide flagged entries", from },
      door: { refusal: null },
      otherAtWork: true,
    },
    OTHER,
  );
  const upNext = heldBoardTasks(w.state);
  w.tell({ _tag: "YourTurn" }, { kind: "engine" });
  const working = heldBoardTasks(w.state);
  w.press({ _tag: "stop", runId: w.state.run?.id ?? "" }, OTHER);
  expect([upNext, working, w.state.run?.state, heldBoardTasks(w.state)]).toEqual([
    [["board-7", "waits"]],
    [["board-7", "works"]],
    "stopped",
    [],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | seen.task !== undefined && upNext?.press.from?.task === seen.task → upNext !== null
it("CD174: Put back on a crew's task up next drops it, so no run starts for it when the crew's turn comes and the crew no longer holds its Board task; a drop naming another task, or with none waiting, is refused; breaks: a task put back on the Board still starts in the crew once the other crew finishes, or a drop takes away a task the person never saw", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("builder")));
  const from = { conversationId: "mate-thread", task: "board-7" };
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, goal: "Hide flagged entries", from },
      door: { refusal: null },
      otherAtWork: true,
    },
    OTHER,
  );
  const another = w.press({ _tag: "dropUpNext", task: "board-9" });
  const dropped = w.press({ _tag: "dropUpNext", task: "board-7" });
  const again = w.press({ _tag: "dropUpNext", task: "board-7" });
  w.tell({ _tag: "YourTurn" }, { kind: "engine" });
  expect([another._tag, dropped._tag, again._tag, w.state.run, heldBoardTasks(w.state)]).toEqual([
    "Reject",
    "Accept",
    "Reject",
    null,
    [],
  ]);
});

/** A crew whose start from the Mate's own card waits up next behind another crew of the Mate. */
const startWaits = () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("builder")));
  const from = { conversationId: "mate-thread" };
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, goal: "Review the wording", from },
      door: { refusal: null },
      otherAtWork: true,
    },
    OTHER,
  );
  return w;
};

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | upNext !== null && upNextKey(upNext) === seen.key → false
it("CD-DONTSTART: Don't start it on a crew's start that waits its turn, given from a card and for no Board task, takes that start off, so none begins when the crew's turn comes; one naming another start is refused; breaks: a start pressed by mistake, or given to two Mates, can't be taken back and runs once the crew before it is done", () => {
  const w = startWaits();
  const key = upNextKey(w.state.upNext!);
  const another = w.press({ _tag: "dropUpNext", key: "1" });
  const unnamed = w.press({ _tag: "dropUpNext" });
  const dropped = w.press({ _tag: "dropUpNext", key: key! });
  w.tell({ _tag: "YourTurn" }, { kind: "engine" });
  expect([another._tag, unnamed._tag, dropped._tag, w.state.upNext, w.state.run]).toEqual([
    "Reject",
    "Reject",
    "Accept",
    null,
    null,
  ]);
});

/** A crew whose run works Board task `board-7`, started from the Mate's main conversation. */
const workingBoardTask = () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("builder")));
  const from = { conversationId: "mate-thread", task: "board-7" };
  w.press({ _tag: "start", ...OPTIONS, goal: "Hide flagged entries", from }, OTHER);
  return w;
};

/** HQ stopped, or put back, Board task `task`. */
const hqStopped = (w: CrewWorld, task: string, take?: number) =>
  w.tell(
    { _tag: "BoardTaskStopped", task, ...(take === undefined ? {} : { take }) },
    { kind: "engine" },
  );

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (run != null && holds(run) && → if (run != null &&
it("CD182: HQ's stop of the Board task a crew's run works stops that run as a person's Stop does, so the crew holds the task no more; a stop of another task leaves the run as it was; breaks: a run whose task was stopped on the Board still offers Resume, and its crew takes no other task and cannot be removed", () => {
  const w = workingBoardTask();
  w.press({ _tag: "pause", runId: w.state.run!.id });
  hqStopped(w, "board-9");
  const afterOther = w.state.run?.state;
  hqStopped(w, "board-7");
  expect([afterOther, w.state.run?.state, heldBoardTasks(w.state)]).toEqual([
    "paused",
    "stopped",
    [],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | b.move({ type: "dropNext", matches: true }); →
it("CD183: HQ's stop of the Board task a crew has up next drops it, so no run starts for it when the crew's turn comes; breaks: a task stopped or put back on the Board still starts in the crew once the other crew finishes", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("builder")));
  const from = { conversationId: "mate-thread", task: "board-7" };
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, goal: "Hide flagged entries", from },
      door: { refusal: null },
      otherAtWork: true,
    },
    OTHER,
  );
  hqStopped(w, "board-7");
  w.tell({ _tag: "YourTurn" }, { kind: "engine" });
  expect([w.state.upNext, w.state.run, heldBoardTasks(w.state)]).toEqual([null, null, []]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | holds(run) && runOn(b.state) !== undefined → holds(run)
it("CD184: HQ's stop of a Board task told again once the crew let go of it is taken and changes nothing more; breaks: HQ repeating a stop its acknowledgment was lost for is refused by the crew, so the Mate never acknowledges it", () => {
  const w = workingBoardTask();
  hqStopped(w, "board-7");
  const stopped = w.state;
  const again = hqStopped(w, "board-7");
  expect([again._tag, again._tag === "Accept" ? again.step.events : null, w.state]).toEqual([
    "Accept",
    [],
    stopped,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | [state.starting?.run.from, "waits"] as const, → [state.starting?.run.from, "works"] as const,
it("CD-PREPARING: A crew still getting its copies for a Board task has it waiting, so its brief told again starts nothing at HQ, and a start its copy refuses leaves the task free; breaks: the Board says a crew works on a task whose start failed, and HQ never sends its brief again", () => {
  const w = new CrewWorld().apply(home(lead(), poolWriter("backend")));
  w.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, draft: { number: 3 }, from: FOR_TASK },
      door: { refusal: null },
      changes: [DRAFT],
    },
    OTHER,
  );
  const preparing = heldBoardTasks(w.state);
  w.settle("crew.tree.start", "apppool-1", { kind: "fetch-refused", detail: "" });
  expect([preparing, w.state.starting, heldBoardTasks(w.state), progressWords(w)]).toEqual([
    [["task-7", "waits"]],
    null,
    [],
    [],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | : ([from.task, hold, from.take] as const), → : ([from.task, hold] as const),
it("CD-TAKENUMBER: Every word a crew tells HQ of a Board task, a run's or a stopped start's, and its hold carry the number the task's brief came with; breaks: an earlier take's late word moves the take under way", () => {
  const from = { ...FOR_TASK, take: 41 };
  const run = new CrewWorld().apply(home(lead(), writer("backend")));
  run.press({ _tag: "start", ...OPTIONS, from }, OTHER);
  expect(heldBoardTasks(run.state)).toEqual([["task-7", "works", 41]]);
  run.press({ _tag: "stop", runId: run.state.run!.id }, PERSON);
  const start = new CrewWorld().apply(home(lead(), poolWriter("backend")));
  start.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, draft: { number: 3 }, from },
      door: { refusal: null },
      changes: [DRAFT],
    },
    OTHER,
  );
  start.press({ _tag: "stop", runId: start.state.starting!.run.id }, PERSON);
  expect(heldBoardTasks(start.state)).toEqual([["task-7", "waits", 41]]);
  expect([run, start].map((w) => progressWords(w).map(({ state, take }) => [state, take]))).toEqual(
    [
      [
        ["working", 41],
        ["stopped", 41],
      ],
      [["stopped", 41]],
    ],
  );
});

/** The words of progress the crew still owes HQ. */
const owedWords = (w: CrewWorld) =>
  Object.values(w.state.effects).filter(({ payload }) => payload.kind === "crew.taskProgress");

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | payload.taskId !== task || → payload.taskId === task ||
it("CD-TAKEENDED: HQ's stop of a Board task drops the progress HQ has not heard, a stopped start's or a run's at work, and holds no later brief off; another task's stays; breaks: the old stop reaches HQ after the task is taken again and stops the new take", () => {
  const start = new CrewWorld().apply(home(lead(), poolWriter("backend")));
  start.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, draft: { number: 3 }, from: FOR_TASK },
      door: { refusal: null },
      changes: [DRAFT],
    },
    OTHER,
  );
  start.press({ _tag: "stop", runId: start.state.starting!.run.id }, PERSON);
  const run = new CrewWorld().apply(home(lead(), writer("backend")));
  run.press({ _tag: "start", ...OPTIONS, from: FOR_TASK }, OTHER);
  for (const w of [start, run]) {
    hqStopped(w, "task-9");
    expect(owedWords(w)).toHaveLength(1);
    hqStopped(w, "task-7");
    expect([owedWords(w), heldBoardTasks(w.state)]).toEqual([[], []]);
  }
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | take === undefined || held.take === undefined || held.take === take; → true;
it("CD-TAKEOLDER: HQ's stop of an earlier take of a Board task leaves the crew that has the task now at work, its words and its next start with it, and the stop of its own take ends it; breaks: the crew that had the task before stops the one that works on it now", () => {
  const from = { ...FOR_TASK, take: 42 };
  const run = new CrewWorld().apply(home(lead(), writer("backend")));
  run.press({ _tag: "start", ...OPTIONS, from }, OTHER);
  const start = new CrewWorld().apply(home(lead(), poolWriter("backend")));
  start.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, draft: { number: 3 }, from },
      door: { refusal: null },
      changes: [DRAFT],
    },
    OTHER,
  );
  const next = new CrewWorld().apply(home(lead(), writer("backend")));
  next.tell(
    {
      _tag: "Press",
      press: { _tag: "start", ...OPTIONS, from },
      door: { refusal: null },
      otherAtWork: true,
    },
    OTHER,
  );
  const holds = () => [run, start, next].map((w) => heldBoardTasks(w.state).length);
  for (const w of [run, start, next]) hqStopped(w, "task-7", 41);
  expect([holds(), owedWords(run).length]).toEqual([[1, 1, 1], 1]);
  for (const w of [run, start, next]) hqStopped(w, "task-7", 42);
  expect([holds(), owedWords(run).length]).toEqual([[0, 0, 0], 0]);

  // A run begun before HQ numbered its takes is no later one.
  const unnumbered = workingBoardTask();
  hqStopped(unnumbered, "board-7", 41);
  expect(heldBoardTasks(unnumbered.state)).toEqual([]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (run.takeEnded === true) return; → void 0;
it("CD-TAKEENDED-LATER: A stopped run whose piece is discarded tells HQ it stopped, and nothing once HQ ended its take; breaks: a press on the old run's piece stops the task taken again", () => {
  const later = (ended: boolean) => {
    const w = new CrewWorld().apply(home(lead(), writer("backend")));
    w.press({ _tag: "start", ...OPTIONS, from: FOR_TASK }, OTHER);
    newTask(w, "backend", "Build it");
    w.start("backend");
    w.quiet();
    finish(w, "backend");
    w.press({ _tag: "stop", runId: w.state.run!.id }, PERSON);
    if (ended) hqStopped(w, "task-7");
    const before = progressWords(w).length;
    w.press({ _tag: "discard", taskId: w.task(1).id });
    w.settle("crew.lane.keep", "backend", { _tag: "kept" });
    return progressWords(w)
      .slice(before)
      .map(({ state }) => state);
  };
  expect([later(false), later(true)]).toEqual([["stopped"], []]);
});

/** The person writes to a builder in its own conversation, the Mate's main one read as `mate`. */
const toBuilder = (w: CrewWorld, handle: string, text: string, mate?: string) =>
  w.tell({
    _tag: "Press",
    press: { _tag: "message", handle, text, attachments: [] },
    door: { refusal: null },
    ...(mate === undefined ? {} : { mate: ConversationId.make(mate) }),
  });

/** Every turn the crew sent to a conversation of no crewmate's: where, as whom, its card's kind. */
const toMate = (w: CrewWorld) =>
  w.effects.flatMap((effect) =>
    effect.payload.kind === "crew.deliver" &&
    effect.payload.handle === null &&
    effect.payload.command._tag === "Send"
      ? [
          {
            to: effect.payload.conversationId,
            as: effect.payload.command.principal,
            card: effect.payload.command.card?.kind ?? null,
            text: effect.payload.command.text,
          },
        ]
      : [],
  );

// witness: apps/server/src/zerops/crew/engine/decide.advance.ts | if (open.state === "ready" && handsOver(b.state, open)) { → if (open.state === "ready" && handsOver(b.state, open) && landsAs(open) !== null) {
it("CD166: A piece the person's message opened in a builder's own conversation while no run is on lands without a press once its check passes and nobody reviews it, while a piece the person created on the board waits for their Land; breaks: a builder's own work waits on a Land its card never offers, and never reaches a Draft", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend"), writer("frontend")));
  toBuilder(w, "backend", "Show the pot size on each plant card.", "mate-main");
  w.start("backend");
  newTask(w, "frontend", "Sort orders");
  w.start("frontend");
  finish(w, "backend");
  finish(w, "frontend");
  expect([
    [w.task(1).state, w.pending("crew.land", "backend") !== undefined],
    [w.task(2).state, w.pending("crew.land", "frontend") !== undefined],
  ]).toEqual([
    ["landing", true],
    ["ready", false],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.land.ts | if (to === undefined || !handsOver(b.state, task) || task.landedCommit === null) return; → if (to === undefined || task.landedCommit === null) return;
it("CD167: Once such a piece landed with no run on, the Mate's main conversation is told once, for the person who wrote to the builder, to open a Draft of its own at the landing, naming the builder, its place and the commit; a piece the Mate had no main conversation for tells nothing; breaks: a builder's work sits in the dev service's tree and no Draft opens for it", () => {
  const handed = (mate: string | undefined, runFirst: boolean) => {
    const w = new CrewWorld();
    w.apply(home(writer("backend")));
    toBuilder(w, "backend", "Show the pot size on each plant card.", mate);
    w.start("backend");
    if (runFirst) run(w, "check");
    finish(w, "backend");
    // A piece nothing lands on its own waits for the person's Land.
    if (w.pending("crew.land", "backend") === undefined) {
      w.press({ _tag: "land", taskId: w.task(1).id });
    }
    w.settle("crew.land", "backend", LANDED);
    return toMate(w).filter((turn) => turn.card === "draft");
  };
  const [told, ...again] = handed("mate-main", false);
  expect([
    told?.to,
    told?.as,
    told?.text.includes(COMMIT),
    told?.text.includes("appdev"),
    again.length,
  ]).toEqual([
    "mate-main",
    { kind: "crew", startedBy: "user-1", askedBy: "user-1" },
    true,
    true,
    0,
  ]);
  expect([handed(undefined, false).length, handed("mate-main", true).length]).toEqual([0, 0]);
});

// witness: apps/server/src/zerops/crew/engine/decide.copies.ts | !handovers.has(member.host) → !handovers.has(member.handle)
it("CD-COPYDRAFT: A builder keeps its pool copy until the landing from a direct message reaches the remote, then gives it back", () => {
  const w = new CrewWorld().apply(home(writer("backend", { pool: "apppool", host: "apppool-1" })));
  toBuilder(w, "backend", "Show the pot size.", "main");
  w.start("backend");
  finish(w, "backend");
  w.poolLends = false;
  w.settle("crew.land", "backend", LANDED);
  const releasing = () => w.pending("crew.copy.release", "backend") !== undefined;
  expect(releasing()).toBe(false);
  for (const [commit, shipped, release] of [
    [COMMIT, false, false],
    ["a".repeat(40), true, false],
    [COMMIT, true, true],
  ] as const) {
    w.tell({ _tag: "ShippedRead", read: [{ taskId: w.task(1).id, commit, shipped }] });
    expect(releasing()).toBe(release);
  }
});

// witness: apps/server/src/zerops/crew/engine/shipReads.ts | if (task.landedAt < (member.lane?.startedAt ?? 0)) continue; → void 0;
it("CD-COPYDRAFT-OLD: A landing from a copy given back before does not hold the builder's new copy of the same name; breaks: a new pool copy stays taken for work that never was in it", () => {
  const w = new CrewWorld().apply(home(writer("backend", { pool: "apppool", host: "apppool-1" })));
  toBuilder(w, "backend", "Show the pot size.", "main");
  w.start("backend");
  finish(w, "backend");
  w.settle("crew.land", "backend", LANDED);
  const member = w.state.members["backend"]!;
  const landedAt = w.task(1).landedAt!;
  const holds = (startedAt: number) =>
    landingsToRead(
      {
        ...w.state,
        members: {
          ...w.state.members,
          backend: { ...member, lane: { ...member.lane!, startedAt } },
        },
      },
      w.now,
      "handover",
    ).has("apppool-1");
  expect([holds(landedAt - 1), holds(landedAt + 1)]).toEqual([true, false]);
});

// witness: apps/server/src/zerops/crew/engine/evolve.ts | const createdAt = state.applied === null ? event.at : state.applied.createdAt; → const createdAt = event.at;
it("CD168: A crew says when it was created, its first apply, and a later apply or a crewmate's removal keeps that time; breaks: the crew's set-up says it was created at its last save", () => {
  const w = new CrewWorld();
  const createdAt = w.now;
  w.apply(home(lead(), writer("backend"), writer("frontend")));
  w.advance(60_000);
  w.apply(home(lead(), writer("backend"), writer("frontend", { model: "opus" })));
  w.advance(60_000);
  w.press({ _tag: "removeCrewmate", handle: "frontend", discardUnlanded: false });
  expect([w.state.order, snapshotNow(w).crew?.createdAt]).toEqual([
    ["lead", "backend"],
    isoAt(createdAt),
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.copies.ts | member.lane?.state === "creating" ? (member.lane.startedAt ?? b.now) : b.now; → b.now;
it("CD169: Each builder's copy says when its making started and when it stood, a pool copy from when its lease was asked for, so the set-up's time is how long the copies took; breaks: a pool copy counts only from its lease, and the set-up reads as quicker than it was", () => {
  const w = new CrewWorld();
  const applied = w.now;
  w.press({ _tag: "apply" }, PERSON, home(writer("backend"), comingWriter("frontend")));
  w.advance(60_000);
  w.settle("crew.lane.create", "backend", { _tag: "ready" });
  w.press({ _tag: "start", ...OPTIONS });
  w.advance(30_000);
  w.settle("crew.copy.acquire", "frontend", acquired("apppool-1"));
  const coming = snapshotNow(w).crewmates.find((row) => row.handle === "frontend")?.lane;
  w.advance(45_000);
  w.settle("crew.lane.create", "frontend", { _tag: "ready" });
  const times = snapshotNow(w).crewmates.map((row) => [
    row.handle,
    row.lane?.startedAt,
    row.lane?.stoodAt,
  ]);
  expect([coming?.stoodAt, times]).toEqual([
    undefined,
    [
      ["backend", isoAt(applied), isoAt(applied + 60_000)],
      ["frontend", isoAt(applied + 60_000), isoAt(applied + 135_000)],
    ],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.ts | ...(read.on === undefined ? {} : { on: read.on }), → ...(read.on !== undefined ? {} : { on: read.on }),
it("CD170: A landed piece read as gone out names the branch of the copy's origin that holds its landing, so the Draft on that branch is the piece's; breaks: a builder's piece reaches a Draft and no surface can tell which Draft carries it", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  toBuilder(w, "backend", "Show the pot size on each plant card.", "mate-main");
  w.start("backend");
  finish(w, "backend");
  w.settle("crew.land", "backend", LANDED);
  const taskId = w.task(1).id;
  w.tell({
    _tag: "ShippedRead",
    read: [{ taskId, commit: COMMIT, shipped: true, on: "mate/p-lark/15" }],
  });
  const piece = snapshotNow(w).board.tasks.find((task) => task.id === taskId);
  expect([piece?.delivered, piece?.deliveredOn]).toEqual([true, "mate/p-lark/15"]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts |   state.run?.state === "stopped" && →   state.run?.state === "paused" &&
it("CD-STOPSETTLES: A run the person stopped settles what its pieces asked, a crewmate's question no longer waits on them, while a built piece still waits for their Accept; breaks: Needs you keeps asking for help with a piece of a crew the person stopped, and nothing clears it", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, from: FOR_TASK }, OTHER);
  newTask(w, "backend", "Build it");
  const base = w.state;
  const piece = base.tasks["task-1"]!;
  const tasks = {
    asking: {
      ...piece,
      id: "asking",
      state: "blocked",
      report: { status: "blocked", summary: "Stuck.", question: "Which?" },
    },
    built: { ...piece, id: "built", state: "ready" },
  } as const;
  const needs = (state: CrewState["run"]) =>
    crewNeedsYou({ ...base, tasks, run: state }, w.now).map((row) => row.kind);
  expect([needs(base.run), needs({ ...base.run!, state: "stopped" })]).toEqual([
    ["question", "ready-to-land"],
    ["ready-to-land"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts |         press._tag === "planDiscard" && →         press._tag === "planAccept" &&
it("CD-PLANDROP: Dropping a run's whole plan, the crew left nothing to work on, ends the run as stopped and its report names the task it was for and that its plan was dropped, while dropping one line of the plan leaves the run on; breaks: the run says Planning with nobody working while the Board says the crew is at work", () => {
  const w = new CrewWorld();
  w.apply({ ...home(lead(), writer("backend")), leadAsksFirst: true });
  w.press({ _tag: "start", ...OPTIONS, goal: "Hide flagged entries", from: FOR_TASK }, OTHER);
  w.quiet();
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [
      { owner: "backend", title: "Build the filter", brief: "Build it." },
      { owner: "backend", title: "Hide the rows", brief: "Hide them." },
    ],
  });
  w.press({ _tag: "planDiscard", taskIds: [w.task(1).id] }, OTHER);
  const oneLine = w.state.run?.state;
  w.press({ _tag: "planDiscard", taskIds: [w.task(2).id] }, OTHER);
  const report = toMate(w).at(-1)?.text ?? "";
  expect([
    oneLine,
    w.state.run?.state,
    report.includes("“Space shooter”"),
    report.includes("dropped its plan"),
  ]).toEqual(["running", "stopped", true, true]);
});

/** Claude's weekly window, used up until three days on. */
const USED_UP = {
  kind: "usage-limit",
  resetsAt: Date.parse("2026-10-11T03:00:00.000Z"),
  driver: "claudeAgent",
  window: "7-day",
} as const;

/** A run whose lead, on Claude, meets the plan's limit on the turn that tells it the goal. */
const leadAtLimit = () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, goal: "Add credits" }, OTHER);
  w.quiet();
  w.run("lead");
  w.end("lead", USED_UP);
  return w;
};

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | if (end.kind === "usage-limit") return { kind: "usage-limit", resetsAt: end.resetsAt }; → if (end.kind === "usage-limit") return { kind: "cut" };
it("CD-USEDUP: A crewmate's turn its agent refused at the plan's usage limit stands as its login's usage-limit row, naming the login, when the plan lifts and every crewmate it holds, and is not sent again; breaks: the crew says the Mate restarted during the turn, offers no switch, and the run says Planning forever", () => {
  const w = leadAtLimit();
  expect([
    crewNeedsYou(w.state, 0).map((row) => [row.kind, row.handle, row.limit]),
    w.turns("lead").length,
  ]).toEqual([
    [
      [
        "usage-limit",
        "lead",
        {
          login: "claudeAgent",
          resetsAt: "2026-10-11T03:00:00.000Z",
          handles: ["lead", "backend"],
        },
      ],
    ],
    1,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.advance.ts | !startWaits(b.state, member, task) && → true &&
it("CD-USEDUPHOLDS: While a login's plan refused a crewmate's turn, no other crewmate on that login starts work; breaks: every builder on the same plan starts its piece straight into the limit", () => {
  const w = leadAtLimit();
  newTask(w, "backend", "Credits");
  expect([w.task(1).state, w.pending("crew.lane.reset", "backend"), w.turns("backend")]).toEqual([
    "queued",
    undefined,
    [],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | if (held.some(({ member, login }) => login !== member.login)) { → if (held.some(({ member, login }) => login === member.login)) {
it("CD-CONTINUEON: Continue on another login makes it the crewmate's own login and sends its held turn again, in a fresh session, its row gone; breaks: the conversation switches agent while the crew still runs the crewmate on the used-up plan and nothing starts", () => {
  const w = leadAtLimit();
  const before = sessions(w, "lead");
  w.press(
    { _tag: "continueOn", handle: "lead", login: "codex" },
    PERSON,
    home({ ...lead(), login: "codex" }, writer("backend")),
  );
  expect([
    w.state.members.lead?.login,
    crewNeedsYou(w.state, 0).map((row) => row.kind),
    leadTurnWords(w).length,
    leadTurnWords(w).at(-1) === leadTurnWords(w)[0],
    sessions(w, "lead") - before,
  ]).toEqual(["codex", [], 2, true, 1]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | if (row?.limit === undefined) return; → if (row?.limit !== undefined) return;
it("CD-USEDUPLIFTED: A crewmate's turn held at the plan's usage limit goes again once, its row gone, when its conversation lets go of the limit because another account signed in; breaks: the crew waits days for the old account's reset while the new account works", () => {
  const w = leadAtLimit();
  w.limitLifts("lead");
  const once = leadTurnWords(w);
  expect([once.length, once[1] === once[0]]).toEqual([2, true]);
  w.quiet();
  w.run("lead");
  w.limitLifts("lead");
  expect([leadTurnWords(w).length, crewNeedsYou(w.state, 0).map((row) => row.kind)]).toEqual([
    2,
    [],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (limit === undefined || (limit.resetsAt !== null && limit.resetsAt > b.now)) continue; → if (limit === undefined || limit.resetsAt === null || limit.resetsAt > b.now) continue;
it("CD-PLANTRIED: A run started after a plan refused a turn without saying when it renews tries that plan again, its row gone and its builders at work, while a plan known to renew later holds until then; breaks: a crew the person starts again runs its lead alone for hours, every builder held by a limit that ended long ago", () => {
  const again = (resetsAt: number | null) => {
    const w = new CrewWorld();
    w.apply(home(lead(), writer("backend")));
    newTask(w, "backend", "Credits");
    w.start("backend");
    w.end("backend", { ...USED_UP, resetsAt });
    w.checkpoint("backend");
    w.press({ _tag: "start", ...OPTIONS, goal: "Go on" }, OTHER);
    w.quiet();
    return [crewNeedsYou(w.state, 0).map((row) => row.kind), w.turns("backend").length];
  };
  expect([again(null), again(USED_UP.resetsAt)]).toEqual([
    [[], 2],
    [["usage-limit"], 1],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.observed.ts | planGave(b, member.login, active.since); → void 0;
it("CD-PLANGAVE: A turn that runs to its end on a plan that refused one before it shows that the plan gives again: the refused turn goes again and its row is gone, while a turn begun before the refusal shows nothing; breaks: one crewmate works on a plan the crew still calls used up, and the others never start", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  newTask(w, "backend", "Credits");
  w.start("backend");
  const ask = () => w.press({ _tag: "message", handle: "lead", text: "Go on.", attachments: [] });
  ask();
  w.run("lead");
  w.advance(1_000);
  w.end("backend", USED_UP);
  w.checkpoint("backend");
  w.advance(1_000);
  w.end("lead");
  const before = crewNeedsYou(w.state, 0).map((row) => row.kind);
  ask();
  w.run("lead");
  w.end("lead");
  expect([before, crewNeedsYou(w.state, 0), w.turns("backend").length]).toEqual([
    ["usage-limit"],
    [],
    2,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | if (loginHold(b.state, lead.login) !== null) return; → if (loginHold(b.state, lead.handle) !== null) return;
it("CD-USEDUPWAKE: A lead whose plan refused its turn is woken for nothing, a builder's piece to review included, until the person continues its work; breaks: the review wake meets the same limit and takes the place of the turn the lead's row holds", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend", { login: "codex" })));
  w.press({ _tag: "start", ...LEAD_LANDS, goal: "Add credits" }, OTHER);
  w.quiet();
  w.run("lead");
  w.end("lead", USED_UP);
  const wakes = w.state.run!.leadWakes;
  newTask(w, "backend", "Credits");
  w.start("backend");
  finish(w, "backend");
  expect([w.task(1).state, w.turns("lead").length]).toEqual(["review", 1]);
  expect(w.state.lead.woken[reviewKey(w.task(1))]).toBeUndefined();
  expect(w.state.run?.leadWakes).toBe(wakes);
});

/** A run whose lead completed its turns so far, then had the person's message to it cut by a restart. */
const leadCut = () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...OPTIONS, goal: "Add credits" }, OTHER);
  w.quiet();
  w.run("lead");
  w.end("lead");
  w.run("lead");
  w.end("lead");
  goOn(w, "lead");
  w.run("lead");
  w.end("lead", CUT);
  return w;
};

const waitsOn = (w: CrewWorld) => crewNeedsYou(w.state, w.now).map((row) => [row.kind, row.handle]);

// witness: apps/server/src/zerops/crew/engine/evolve.ts | return event.set.lastEnd?.completed === true → return event.set.lastEnd?.completed === false
it("CD-CUTGOESON: A crewmate's turn a restart cut waits on the person only until that crewmate's next turn completes; breaks: Help Lead stays amber for hours after the lead went on planning, and its page asks for nothing", () => {
  const w = leadCut();
  const cut = waitsOn(w);
  goOn(w, "lead");
  w.run("lead");
  w.end("lead");
  expect([cut, waitsOn(w)]).toEqual([[["interrupted", "lead"]], [["nothing-planned", "lead"]]]);
});

// witness: apps/server/src/zerops/crew/engine/evolve.ts | ? withoutInterruptions(updated, (row) => row.at >= run.startedAt) → ? withoutInterruptions(updated, (row) => row.at < run.startedAt)
it("CD-CUTRUNENDS: A turn a restart cut in a run waits on the person no longer once that run ends; breaks: a stopped or finished crew keeps asking for help with a turn of a run that is over, and nothing clears it", () => {
  const w = leadCut();
  const cut = waitsOn(w);
  w.press({ _tag: "stop", runId: w.state.run!.id }, PERSON);
  expect([cut, waitsOn(w)]).toEqual([[["interrupted", "lead"]], []]);
});

/** Continue on a stopped piece's row on Needs you, as the person presses it. */
const continueStopped = (w: CrewWorld, number: number) => {
  const task = w.task(number);
  const row = crewNeedsYou(w.state, w.now).find(
    (need) => need.kind === "parked" && need.taskId === task.id,
  );
  w.press({
    _tag: "operationContinue",
    handle: task.owner,
    operationId: row?.operation?.id ?? "no operation",
  });
};

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | return task.state === "landing" → return task.state === "ready"
it("CD-LANDFAILED: A landing that failed for good stops its piece with why, and Continue on its stopped row lands it; breaks: the piece stays landing for good with nothing in flight, holding its builder and every piece after it", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  newTask(w, "backend", "Menu");
  w.start("backend");
  finish(w, "backend");
  w.press({ _tag: "land", taskId: w.task(1).id });
  w.fail("crew.land", "backend", "the service is stopped");
  const stopped = [w.task(1).state, w.task(1).wait?.reason];
  continueStopped(w, 1);
  w.settleAll("crew.land", () => true, { _tag: "landed", commit: "c".repeat(40) });
  expect([...stopped, w.task(1).state]).toEqual(["parked", "its landing failed", "landed"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | words: landingFailureWords(reason), → words: landingFailureWords(""),
it("CD-BROKENBRANCH: A stopped landing names the damaged branch and what the person does next, and keeps other diagnostics private; breaks: the person reads that a branch needs repair and not who repairs it or how the piece goes on", () => {
  const stopped = (ref: string) => {
    const w = new CrewWorld();
    w.apply(home(writer("backend")));
    w.tell(
      {
        _tag: "Press",
        press: { _tag: "start", ...OPTIONS },
        door: { refusal: null },
        trees: { appdev: { branch: "main", settled: false } },
      },
      OTHER,
    );
    w.quiet();
    newTask(w, "backend", "Menu");
    w.start("backend");
    finish(w, "backend");
    w.press({ _tag: "land", taskId: w.task(1).id });
    const reason = `Crew land on 'appdev' failed: warning: ignoring broken ref ${ref}`;
    w.fail("crew.land", "backend", reason);
    return crewNeedsYou(w.state, w.now).find((row) => row.kind === "parked")?.text;
  };
  const refs = ["refs/heads/main", "refs/tags/main", "refs/heads/../main", "refs/heads/main extra"];
  expect(refs.map(stopped)).toEqual([
    "it couldn't land because the Git branch main is damaged. Ask the Mate to repair it, then press Continue",
    "its landing failed",
    "its landing failed",
    "its landing failed",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | return task.state === "merging" → return task.state === "checking"
it("CD-MERGEFAILED: A merge-in that failed for good stops its piece with why, and Continue on its stopped row merges, checks and readies it; breaks: the piece stays merging for good and nothing moves it", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  newTask(w, "backend", "Menu");
  w.start("backend");
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  w.end("backend");
  w.checkpoint("backend");
  w.fail("crew.mergeIn", "backend", "the service is stopped");
  const stopped = [w.task(1).state, w.task(1).wait?.reason];
  continueStopped(w, 1);
  w.settleAll("crew.mergeIn", () => true, { _tag: "merged", head: "h".repeat(40) });
  w.settleAll("crew.check", () => true, { _tag: "passed", tail: "ok" });
  expect([...stopped, w.task(1).state]).toEqual(["parked", "its merge failed", "ready"]);
});

/** A builder at work on its piece asks for the code landed meanwhile, and its turn ends, saved. */
const takesLanded = (w: CrewWorld) => {
  w.tool("backend", { tool: "take-landed" });
  w.end("backend");
  w.checkpoint("backend");
};

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | { takeLanded: open.counters.attempt } → { takeLanded: open.counters.attempt + 1 }
it("CD-TAKELANDED: A builder that asks for the code landed meanwhile gets it merged into its copy as its turn ends and goes on in its next turn, its piece at work all the while and neither checked nor reviewed; breaks: a half-built piece is checked and offered to the person, or the builder writes around code another piece already landed", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  newTask(w, "backend", "Orders controller");
  w.start("backend");
  takesLanded(w);
  const meanwhile = crewSnapshotOf(w.state, VIEW).board.tasks.find((task) => task.number === 1);
  w.settle("crew.mergeIn", "backend", { _tag: "merged", head: "h".repeat(40) });
  expect([
    meanwhile?.state,
    w.pending("crew.check", "backend"),
    w.task(1).state,
    w.turns("backend"),
  ]).toEqual(["working", undefined, "working", ["task", "continue"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | if (saved._tag === "rework" && task.state === "merging" && task.leaving !== true) { → if (false) {
it("CD-CONFLICTLEFT: A piece asked to merge with conflict markers still in its copy goes back to its builder with those files and merges nothing, as one failed round, while conflicts it solved count for none; breaks: a long piece stops because others landed three times while it was built, or a conflict nobody solves goes round for good", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  newTask(w, "backend", "Orders controller");
  w.start("backend");
  const conflicts = (path: string) =>
    w.settle("crew.mergeIn", "backend", { _tag: "conflict", head: "h".repeat(40), paths: [path] });
  for (const path of ["map.png", "place.json", "hints.ts"]) {
    takesLanded(w);
    conflicts(path);
    w.run("backend");
  }
  const solved = [w.task(1).state, w.task(1).counters.failedRounds];
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  w.end("backend");
  w.settle("crew.checkpoint", "backend", { _tag: "rework", paths: ["hints.ts"] });
  const told = JSON.stringify([w.pending("crew.deliver", "backend")]);
  expect([
    solved,
    w.task(1).counters.failedRounds,
    w.turns("backend").at(-1),
    told.includes("hints.ts"),
    w.pending("crew.mergeIn"),
  ]).toEqual([["working", 0], 1, "resolve", true, undefined]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | takeLanded: null, → ...{},
it("CD-TAKECONFLICT: A builder's ask for landed code that meets conflicts leaves its piece open with the conflicts to resolve, and Land now on it then merges and checks it as any piece; breaks: Land now sends the piece back to its builder instead, and it never reaches the person", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  newTask(w, "backend", "Orders controller");
  w.start("backend");
  takesLanded(w);
  w.settle("crew.mergeIn", "backend", {
    _tag: "conflict",
    head: "h".repeat(40),
    paths: ["orders.ts"],
  });
  const open = crewSnapshotOf(w.state, { ...VIEW, nowMs: w.now }).attention.map((row) => [
    row.kind,
    row.paths,
  ]);
  w.press({ _tag: "landNow", taskId: w.task(1).id });
  w.settle("crew.checkpoint", "backend", { _tag: "committed" });
  w.settle("crew.mergeIn", "backend", { _tag: "merged", head: "h".repeat(40) });
  expect([open, w.task(1).state]).toEqual([[["conflict", ["orders.ts"]]], "checking"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | (on ? null : dispatchPrincipal(b.state, back)) → (null)
it("CD-TAKEALONE: A builder's own piece with no run on goes on after its ask for landed code, for whoever gave it the piece; breaks: the builder waits for a turn nobody sends, and its piece reads as at work for good", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  newTask(w, "backend", "Orders controller");
  w.start("backend");
  takesLanded(w);
  w.settle("crew.mergeIn", "backend", { _tag: "current", head: "h".repeat(40) });
  expect([w.task(1).state, w.turns("backend"), w.lastTurnAs("backend")?.kind]).toEqual([
    "working",
    ["task", "continue"],
    "crew",
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts |         : { text: FAILED_WORDS[pending.kind] ?? "What the crew was doing for it didn't finish." }), →         : { text: FAILED_WORDS[pending.handle ?? ""] ?? "What the crew was doing for it didn't finish." }),
it("CD-PLAINFAILED: A crew effect that failed for good with no piece waiting on it says on Needs you what didn't happen in plain words, never the shell's or git's own words about why; breaks: the person reads a raw ssh or shell error they can do nothing with", () => {
  const w = new CrewWorld();
  w.press({ _tag: "apply" }, PERSON, home(writer("backend")));
  w.quiet();
  w.fail(
    "crew.lane.create",
    "backend",
    "Crew shell on 'apppool-1' failed (transport): ssh: connect to host apppool-1 port 22: No route to host",
  );
  expect(
    crewNeedsYou(w.state, w.now).map(({ kind, handle, text }) => ({ kind, handle, text })),
  ).toEqual([
    {
      kind: "interrupted",
      handle: "backend",
      text: "Its own copy of the code couldn't be made.",
    },
  ]);
});

const COPY_UNMOUNTED = { swept: false, copy: { _tag: "unread", cause: "unmounted" } } as const;
const UNMOUNTED_WORDS = "Its copy of the code can't be read: appdev isn't mounted.";
const copyShown = (w: CrewWorld, handle: string): CrewCopyShown => {
  const { conversationId, lane } = w.state.members[handle]!;
  return {
    handle,
    conversationId,
    ...(lane?.startedAt === undefined ? {} : { startedAt: isoAt(lane.startedAt) }),
  };
};
const needs = (w: CrewWorld) =>
  crewNeedsYou(w.state, w.now).map(({ handle, text, retry }) => ({ handle, text, retry }));
const unreadNeed = (text: string) => [{ handle: "backend", text, retry: true }];

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts |   if (b.state.attention.some((row) => row.id === id && row.text === text)) return; →   if (b.state.attention.some((row) => row.id === id)) return;
it("CD-UNREADONCE: A copy the crew can't read is one need however often the Mate restarts, in the words of its cause, and none once a read answers; breaks: every restart adds the same need again, and none of them ever goes", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend"), writer("frontend")));
  const since: Array<number | undefined> = [];
  for (const boot of [2, 3, 4]) {
    restarted(w, boot);
    w.settle("crew.sweep", "frontend", { swept: false, copy: { _tag: "clean" } });
    w.settle("crew.sweep", "backend", COPY_UNMOUNTED);
    since.push(w.state.attention[0]?.at);
    expect(needs(w)).toEqual(unreadNeed(UNMOUNTED_WORDS));
    w.advance(60_000);
  }
  expect(new Set(since).size).toBe(1);
  restarted(w, 5);
  w.settle("crew.sweep", "backend", { swept: false, copy: { _tag: "unread", cause: "git" } });
  expect(needs(w)).toEqual(unreadNeed("Its copy of the code can't be read: git can't open it."));
  restarted(w, 6);
  w.fail("crew.sweep", "backend", "ssh: connect to host appdev port 22: No route to host");
  expect(needs(w)).toEqual(unreadNeed("Its copy of the code couldn't be looked through."));
  restarted(w, 7);
  w.settle("crew.sweep", "backend", { swept: false, copy: { _tag: "clean" } });
  expect(needs(w)).toEqual([]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | for (const member of members) takeOffCrew(b, member, letGo(member)); → for (const member of members) takeOffCrew(b, member, drops?.[0]);
it("CD-UNREADREMOVE: A copy the crew can't read holds its crewmate's removal until a person lets it go, and Remove crew lets go only the builders its question named; breaks: a yes to one builder's copy deletes another's unsaved files", () => {
  const unread = () => {
    const w = new CrewWorld();
    w.apply(home(writer("backend"), writer("frontend")));
    restarted(w, 2);
    w.settle("crew.sweep", "frontend", { swept: false, copy: { _tag: "clean" } });
    w.settle("crew.sweep", "backend", COPY_UNMOUNTED);
    return w;
  };
  const one = unread();
  one.press({ _tag: "removeCrewmate", handle: "backend", discardUnlanded: false });
  expect(one.rejection()).toBe("unlanded-commits");
  const all = unread();
  all.press({ _tag: "removeCrew" });
  expect(all.rejection()).toBe("unlanded-commits");
  all.press({
    _tag: "removeCrew",
    discardUnlanded: true,
    drops: [copyShown(all, "backend")],
  });
  expect(
    ["backend", "frontend"].map((handle) => all.pending("crew.lane.remove", handle)?.payload),
  ).toMatchObject([{ discardUnlanded: true }, { discardUnlanded: false }]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts |       requireRemovable(b, member, letGo(member)); →       requireRemovable(b, member, drops?.[0]);
it("CD-DROPSNAMED: Work saved on a builder's copy after Remove crew was asked refuses the press, which named another builder's only; breaks: a sweep that saves Frontend's edits while the press waits has them deleted without a word", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend"), writer("frontend")));
  restarted(w, 2);
  w.settle("crew.sweep", "backend", COPY_UNMOUNTED);
  w.settle("crew.sweep", "frontend", {
    swept: true,
    copy: { _tag: "committed", commit: "c1", paths: ["a.ts"] },
    stats: { ahead: 1, insertions: 1, deletions: 0, dirty: false },
  });
  const before = w.state;
  w.press({ _tag: "removeCrew", discardUnlanded: true, drops: [copyShown(w, "backend")] });
  expect(w.rejection()).toBe("unlanded-commits");
  expect(w.state).toBe(before);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts |   if (unlanded.length > 0 && discardUnlanded && drops === undefined) →   if (false)
it("CD-DROPSOLDPAGE: A page from before Remove crew named whose work goes drops nobody's: with work standing it is refused and told to reload; breaks: a tab left open deletes a copy its question never showed", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  restarted(w, 2);
  w.settle("crew.sweep", "backend", COPY_UNMOUNTED);
  const before = w.state;
  for (const press of [
    { _tag: "removeCrew", discardUnlanded: true },
    { _tag: "removeCrewmate", handle: "backend", discardUnlanded: true },
  ] as const) {
    expect(JSON.stringify(w.press(press))).toContain("reload it");
    expect(w.rejection()).toBe("unlanded-commits");
    expect(w.state).toBe(before);
  }
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts |   shown.conversationId === member.conversationId && →   true &&
it("CD-DROPSCOPY: A yes to dropping a copy is none to the copy that took its place, a crewmate seated again or a copy made again; breaks: a question left open while the crew changed deletes the new copy's files, which it never showed", () => {
  const seated = new CrewWorld();
  seated.apply(home(writer("backend"), writer("frontend")));
  const first = copyShown(seated, "backend");
  seated.press({ _tag: "removeCrewmate", handle: "backend", discardUnlanded: false });
  seated.apply(home(writer("backend"), writer("frontend")));
  expect(copyShown(seated, "backend").conversationId).not.toBe(first.conversationId);
  const again = new CrewWorld();
  again.apply(home(writer("backend"), writer("frontend")));
  const earlier = { ...copyShown(again, "backend"), startedAt: isoAt(again.now - 1) };
  for (const [w, copy] of [
    [seated, first],
    [again, earlier],
  ] as const) {
    const member = w.state.members.backend!;
    const stats = { ahead: 1, insertions: 1, deletions: 0, dirty: false };
    const holding = { ...member, lane: { ...member.lane!, stats } };
    w.state = { ...w.state, members: { ...w.state.members, backend: holding } };
    const whole = w.state;
    w.press({ _tag: "removeCrew", discardUnlanded: true, drops: [copy] });
    w.press({ _tag: "removeCrewmate", handle: "backend", discardUnlanded: true, copy });
    expect(w.rejection()).toBe("unlanded-commits");
    expect(w.state).toBe(whole);
  }
});

// witness: apps/server/src/zerops/crew/engine/decide.home.ts |   shown !== undefined && shown.filesOnly !== true; →   shown !== undefined;
it("CD-FILESONLY: A yes that named a copy's files alone, or that nobody can read it, carries that to its removal and lets go of no work the crew knows of; breaks: work saved while the question stood goes with the uploads", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  const copy = { ...copyShown(w, "backend"), files: ["uploads/"], filesOnly: true as const };
  const member = w.state.members.backend!;
  const stats = { ahead: 1, insertions: 1, deletions: 0, dirty: false };
  const clean = w.state;
  const holding = { ...member, lane: { ...member.lane!, stats } };
  w.state = { ...clean, members: { ...clean.members, backend: holding } };
  w.press({ _tag: "removeCrewmate", handle: "backend", discardUnlanded: true, copy });
  expect(w.rejection()).toBe("unlanded-commits");
  w.state = clean;
  w.press({ _tag: "removeCrewmate", handle: "backend", discardUnlanded: true, copy });
  expect(w.pending("crew.lane.remove", "backend")?.payload).toMatchObject({
    discardUnlanded: false,
    letGo: ["uploads/"],
  });
  // Told that nobody can read it: its standing need is answered, a commit saved since is not.
  const unread = new CrewWorld();
  unread.apply(home(writer("backend")));
  restarted(unread, 2);
  unread.settle("crew.sweep", "backend", COPY_UNMOUNTED);
  const told = { ...copyShown(unread, "backend"), files: null, filesOnly: true as const };
  const drop = { _tag: "removeCrewmate", handle: "backend", discardUnlanded: true } as const;
  const stood = unread.state;
  const theirs = stood.members.backend!;
  const ahead = { ...theirs, lane: { ...theirs.lane!, stats } };
  unread.state = { ...stood, members: { ...stood.members, backend: ahead } };
  unread.press({ ...drop, copy: told });
  expect(unread.rejection()).toBe("unlanded-commits");
  unread.state = stood;
  unread.press({ ...drop, copy: { ...told, files: [] } });
  expect(unread.rejection()).toBe("unlanded-commits");
  const named = new CrewWorld();
  named.state = stood;
  named.press({ ...drop, copy: { ...told, files: ["cart.ts"] } });
  expect(named.pending("crew.lane.remove", "backend")?.payload).toMatchObject({
    letGo: ["cart.ts"],
  });
  unread.press({ ...drop, copy: told });
  expect(unread.pending("crew.lane.remove", "backend")?.payload).toMatchObject({
    discardUnlanded: false,
    letGo: null,
  });
});

// witness: apps/server/src/zerops/crew/engine/decide.host.ts |     if (isOldSweepRow(b.state, row.id)) b.emit({ _tag: "AttentionCleared", id: row.id }); →     continue;
it("CD-OLDSWEEPROWS: The needs an earlier Mate raised anew at each restart leave at the Mate's own start; breaks: hundreds of the same need stand until a person presses each", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  const row = (n: number) => ({
    id: `${w.state.ownerId}/e/crew.sweep/${n}`,
    handle: "backend",
    taskId: null,
    text: "Its copy couldn't be read after the Mate restarted.",
    at: n,
  });
  w.state = { ...w.state, attention: [row(1), row(2), row(3)] };
  restarted(w, 2);
  expect(needs(w)).toEqual([]);
  w.settle("crew.sweep", "backend", COPY_UNMOUNTED);
  expect(needs(w)).toEqual(unreadNeed(UNMOUNTED_WORDS));
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts |       if (press._tag === "operationContinue" && isCopyUnreadRow(row.id)) { →       if (press._tag === "operationContinue" && isCopyUnreadRow(press._tag)) {
it("CD-UNREADAGAIN: Try again, or the Mate finding that the copy reads, has the copy read once more, one read at a time, and the need stands until that read answers; breaks: the press hides the need while the copy is still unread, or two reads write one copy", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  restarted(w, 2);
  w.settle("crew.sweep", "backend", COPY_UNMOUNTED);
  const again = () =>
    w.press({
      _tag: "operationContinue",
      handle: "backend",
      operationId: "copy-unread:backend",
    })._tag;
  expect([again(), again(), w.pending("crew.sweep", "backend"), needs(w)]).toEqual([
    "Accept",
    "Reject",
    expect.anything(),
    unreadNeed(UNMOUNTED_WORDS),
  ]);
  w.settle("crew.sweep", "backend", COPY_UNMOUNTED);
  expect(needs(w)).toEqual(unreadNeed(UNMOUNTED_WORDS));
  w.tell({ _tag: "CopyReads", handle: "backend" }, { kind: "engine" });
  w.tell({ _tag: "CopyReads", handle: "backend" }, { kind: "engine" });
  w.settle("crew.sweep", "backend", { swept: false, copy: { _tag: "clean" } });
  expect([needs(w), w.pending("crew.sweep", "backend")]).toEqual([[], undefined]);
});

// witness: apps/server/src/zerops/crew/engine/evolve.ts |       const updated = event.set.lane === undefined ? set : withoutGoneCopyRows(set); →       const updated = set;
it("CD-UNREADGONE: A need about an unread copy goes with the copy: found gone, or its crewmate removed; breaks: the crew asks a person about a copy that is no more", () => {
  const unread = () => {
    const w = new CrewWorld();
    w.apply(home(writer("backend"), writer("frontend")));
    restarted(w, 2);
    w.settle("crew.sweep", "frontend", { swept: false, copy: { _tag: "clean" } });
    w.settle("crew.sweep", "backend", COPY_UNMOUNTED);
    return w;
  };
  const rows = (w: CrewWorld) => w.state.attention.map(({ id }) => id);
  const missing = unread();
  const stood = rows(missing);
  const lane = missing.state.members["backend"]!.lane!;
  const gone = evolveCrew(missing.state, {
    _tag: "CrewmateUpdated",
    seq: missing.state.headSeq + 1,
    handle: "backend",
    set: { lane: { ...lane, state: "missing" } },
  } as never);
  // Asked back, it stands until its lease ended: it may yet stay.
  const releasing = evolveCrew(missing.state, {
    _tag: "CrewmateUpdated",
    seq: missing.state.headSeq + 1,
    handle: "backend",
    set: { lane: { ...lane, state: "releasing" } },
  } as never);
  const removed = unread();
  removed.apply(home(writer("frontend")));
  expect([stood, releasing.attention.length, gone.attention, rows(removed)]).toEqual([
    ["copy-unread:backend"],
    1,
    [],
    [],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts |             reset._tag === "moved" ? CHANGED_OUTSIDE_WORDS.copy : CHANGED_OUTSIDE_WORDS.rewritten, →             reset._tag === "moved" ? CHANGED_OUTSIDE_WORDS.rewritten : CHANGED_OUTSIDE_WORDS.copy,
it("CD-REWRITTEN: A piece whose copy changed outside the crew and no longer holds what the crew saved there stops at its start, saying that Start afresh puts the copy aside, and Start afresh does so though the piece never started; breaks: the piece stops with no way on but a Try again that stops it again", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  newTask(w, "backend", "First");
  w.settle("crew.lane.reset", "backend", { _tag: "rewritten" });
  const stopped = [w.task(1).state, w.task(1).wait?.reason];
  w.press({ _tag: "taskAfresh", taskId: w.task(1).id });
  const kept = w.pending("crew.lane.keep", "backend")?.payload;
  expect([stopped, kept !== undefined && "adopt" in kept && kept.adopt]).toEqual([
    ["parked", CHANGED_OUTSIDE_WORDS.rewritten],
    true,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.advance.ts |     if (!planned && !landed) continue; →     continue;
it("CD-PLANNEDRUN: A run started with no words of its own carries out what the lead planned while no run was on, and is not done while one of those pieces is still to build; breaks: the run counts none of them, so it is called finished with the plan half built", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  w.tool("lead", {
    tool: "propose",
    plan: [
      { owner: "backend", title: "Clock", brief: "Clock it." },
      { owner: "backend", title: "Weather", brief: "Show it." },
    ],
  });
  const planned = [w.task(1).state, w.task(2).state, w.turns("lead").length];
  w.advance(60_000);
  w.press({ _tag: "start", ...OPTIONS, landing: "lead" });
  const run = w.state.run!;
  const goal = w.turns("lead").length;
  w.start("backend");
  finish(w, "backend");
  expect([
    planned,
    goal,
    pieceTasks(w.state, run).map((piece) => piece.kind),
    [w.task(1).runId, w.task(2).runId],
  ]).toEqual([["queued", "queued", 0], 0, ["in-copy", "unfinished"], [run.id, run.id]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | is with @${task.owner}, who works on it → is ${task.state}
it("CD-WHOSEMOVE: A verdict on a piece that is not in review is answered with who has the piece and what comes next, and a builder whose piece came back mid-turn hears that its changes arrive as a message; breaks: both read one inner word, such as rework, and call the same tool again", () => {
  const w = underReview();
  w.press({ _tag: "message", handle: "backend", text: "Why this name?", attachments: [] });
  w.run("backend");
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "reject", note: "Fix it." } });
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  const builder = w.reply();
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "reject", note: "Fix it." } });
  const lead = w.reply();
  w.tool("reviewer", { tool: "review", input: { task: 1, verdict: "accept", note: "Fine." } });
  const reviewer = w.reply();
  expect([
    lead?.isError,
    lead?.text.includes("is with @backend, who works on it"),
    lead?.text.includes("a message asks you for it"),
    reviewer?.text.includes("crew_report"),
    builder?.text.includes("arrives as a message once this turn ends"),
  ]).toEqual([true, true, true, true, true]);
});

/** #1 built once, its lead planning `reviewer`'s review of it where the crew has one. */
const builtOnce = (landing: "lead" | "person", ...others: ReadonlyArray<CrewMemberSpec>) => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), ...others));
  newTask(w, "backend", "Button");
  w.press({ _tag: "start", ...OPTIONS, landing }, OTHER);
  w.quiet();
  w.start("backend");
  if (others.length > 0) reviewPlanned(w, "#1");
  finish(w, "backend");
  return w;
};

/** Reader `reviewer` accepts #1 as it is and reports. */
const readerAccepts = (w: CrewWorld) => {
  w.tool("reviewer", { tool: "review", input: { task: 1, verdict: "accept", note: "Fine." } });
  w.tool("reviewer", { tool: "report", input: { status: "done", summary: "Accepted." } });
  w.end("reviewer");
};

/** Its builder, told more about #1, changes it and reports it again. */
const builtAgain = (w: CrewWorld) => {
  w.press({ _tag: "message", handle: "backend", text: "Make it blue.", attachments: [] });
  w.run("backend");
  finish(w, "backend");
};

// witness: apps/server/src/zerops/crew/engine/decide.land.ts | if (piece?.state !== "review" || !reviewOwed(b.state, review, piece)) continue; → continue;
it("CD-ACCEPTVERSION: A piece its builder reports again after its reader accepted it waits for that reader, whom the crew asks once more by itself, and is accepted only on the new verdict; breaks: a version nobody looked at is offered to go in on the accept of the one before it", () => {
  const w = builtOnce("person", reader("reviewer"));
  w.run("reviewer");
  readerAccepts(w);
  const first = [w.task(1).state, w.task(2).state];
  builtAgain(w);
  expect([
    first,
    [w.versionOf(1), w.task(1).state, w.task(1).review],
    w.turns("reviewer").length,
  ]).toEqual([["ready", "reviewed"], [2, "review", null], 2]);
  w.run("reviewer");
  readerAccepts(w);
  expect([w.task(1).state, w.task(1).review?.version]).toEqual(["ready", 2]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | later.owner === review.owner && later.number > review.number → later.owner === review.owner && later.number < 0
it("CD-LATERREVIEW: A piece reported again is asked once of a reader with several reviews of it planned, on the last of them, and names that reader once; breaks: each finished round of a review runs again beside the new one, and the reader plays the whole piece as many times as there were rounds", () => {
  const w = builtOnce("person", reader("reviewer"));
  w.run("reviewer");
  readerAccepts(w);
  reviewPlanned(w, "#1");
  builtAgain(w);
  const shown = crewSnapshotOf(w.state, VIEW).board.tasks.find((task) => task.number === 1);
  expect([w.task(2).state, w.task(3).state, shown?.reviewing]).toEqual([
    "reviewed",
    "queued",
    ["reviewer"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | .filter((review) => REVIEW_UNDER_WAY.has(review.state)) → .filter((review) => review.state === "reviewed")
it("CD-CLOSESUNREAD: A lead that accepts a piece its reader has not read is told that the reader's review closes with it and how to have it checked after; breaks: the lead counts on a check that never runs, and work goes in that nobody played", () => {
  const w = builtOnce("lead", reader("reviewer"));
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
  expect([w.reply()?.isError, w.reply()?.text]).toEqual([
    false,
    expect.stringMatching(/@reviewer's review of it, piece 2, closes with it.*reviews "none"/u),
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.advance.ts | interruptCrew(b, [member]); → void member;
it("CD-REVIEWCUT: A reviewer still at work on a piece that went in without its verdict has its turn stopped once, and the review closes with its reason as the turn ends; breaks: a reviewer walks every page of work that is already in, on the plan the rest of the run needs", () => {
  const w = builtOnce("lead", reader("reviewer"));
  w.run("reviewer");
  const stops = () => w.controls("reviewer").filter((tag) => tag === "Stop").length;
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
  const accepted = stops();
  landIt(w, 1);
  w.quiet();
  const landed = [w.task(1).state, w.task(2).state, stops()];
  w.end("reviewer", { kind: "stopped", by: { kind: "engine" } });
  expect({
    accepted,
    landed,
    after: [w.task(2).state, crewSnapshotOf(w.state, VIEW).board.tasks[1]?.reason, stops()],
  }).toEqual({
    accepted: 0,
    landed: ["landed", "working", 1],
    after: ["discarded", "Piece 1 went in before it was reviewed", 1],
  });
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | new Set(["ready", "landing", "landed"]) → new Set(["landed"])
it("CD-EDITCLOSING: A lead's change to the review of a piece already accepted is refused and says how to have the piece checked after it is in; breaks: the lead is told the review is changed, and it closes with nobody having read the change", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  newTask(w, "backend", "Button");
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  w.start("backend");
  // Its reader is at another piece, so the review has not started when the lead changes it.
  w.tool("lead", {
    tool: "propose",
    plan: [{ owner: "reviewer", title: "Look around", brief: "Play it.", reviews: "none" }],
  });
  w.run("reviewer");
  reviewPlanned(w, "#1");
  finish(w, "backend");
  w.run("lead");
  const change = { task: 3, title: "Play it once it is in" };
  w.tool("lead", { tool: "edit", input: change });
  const before = [w.reply()?.isError, w.task(3).title];
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
  w.tool("lead", { tool: "edit", input: { ...change, title: "Play it again" } });
  expect([before, w.reply()?.isError, w.reply()?.text.includes('"none"'), w.task(3).title]).toEqual(
    [[false, change.title], true, true, change.title],
  );
});

// witness: apps/server/src/zerops/crew/engine/state.ts | return now === seen → return now >= seen
it("CD-STALEVERDICT: A verdict that names a version the piece is past is refused and changes nothing, the reader's and the lead's, and says to read the piece again; breaks: a reviewer accepts work it never read, because the builder changed it meanwhile", () => {
  const w = builtOnce("lead", reader("reviewer"));
  w.run("reviewer");
  builtAgain(w);
  const verdict = { task: 1, version: 1, verdict: "accept", note: "" } as const;
  w.tool("reviewer", { tool: "review", input: verdict });
  const readers = [w.reply()?.isError, w.task(2).verdict];
  w.tool("lead", { tool: "review", input: verdict });
  expect([
    readers,
    w.reply()?.isError,
    w.reply()?.text.includes("crew_diff"),
    w.task(1).state,
    lands(w, "backend"),
  ]).toEqual([[true, undefined], true, true, "review", false]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | if (changed !== undefined) throw wrongState(changed); → if (changed === "") throw wrongState(changed);
it("CD-STALEPRESS: A person's Land and review name the version they saw: on another the Mate refuses them and nothing goes in, on the piece's own it lands; breaks: a person adds a change they never saw", () => {
  const w = builtOnce("lead");
  const taskId = w.task(1).id;
  builtAgain(w);
  w.press({ _tag: "land", taskId, version: 1 });
  const land = [w.rejection(), w.task(1).state, lands(w, "backend")];
  w.press({ _tag: "review", taskId, version: 1, verdict: "accept", note: "" });
  const review = [w.rejection(), w.task(1).review];
  w.press({ _tag: "land", taskId, version: 2 });
  expect([land, review, lands(w, "backend")]).toEqual([
    ["wrong-state", "review", false],
    ["wrong-state", null],
    true,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | if (press.version === undefined) { → if (press.version === undefined && task.version === undefined) {
it("CD-NOVERSION: A person's Accept, Land now or review that names no version is refused and says to reload the page, and nothing goes in; breaks: a page opened before versions were kept adds work its person never saw", () => {
  const w = builtOnce("lead");
  const taskId = w.task(1).id;
  const refused = (press: Parameters<typeof w.pressRaw>[0]) => {
    const said = JSON.stringify(w.pressRaw(press));
    return [w.rejection(), said.includes("Reload the page")];
  };
  expect([
    refused({ _tag: "land", taskId }),
    refused({ _tag: "landNow", taskId }),
    refused({ _tag: "review", taskId, verdict: "accept", note: "" }),
    w.task(1).state,
    w.task(1).review,
    lands(w, "backend"),
  ]).toEqual([
    ["wrong-state", true],
    ["wrong-state", true],
    ["wrong-state", true],
    "review",
    null,
    false,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | (version.tip === tip || version.tip === onto) → version.tip === tip
it("CD-MERGEKEEPS: Landed code the crew merges into an accepted piece leaves its version and its accept standing: it lands with nobody asked again; breaks: every landing sends the crew's other accepted pieces round their reviewers once more", () => {
  const w = builtOnce("lead", reader("reviewer"));
  w.run("reviewer");
  readerAccepts(w);
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "accept", note: "" } });
  const turns = [w.turns("reviewer").length, w.turns("lead").length];
  w.settle("crew.land", "backend", { _tag: "head-moved" });
  w.mergeAndCheck("backend");
  expect([
    w.versionOf(1),
    w.task(1).state,
    [w.turns("reviewer").length, w.turns("lead").length],
  ]).toEqual([1, "landing", turns]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | task.pressedLand != null && isAtVersion(task, task.pressedLand.version) → task.pressedLand != null
it("CD-LANDNOWSEEN: Land now on a piece still at work puts in what its person saw of it, and work its copy held past that waits, checked, for its own Land; breaks: edits nobody was shown go in on a press made before they were", () => {
  const landNow = (changed: boolean) => {
    const w = builtOnce("lead");
    w.tool("lead", { tool: "review", input: { task: 1, verdict: "reject", note: "Blue." } });
    w.press({ _tag: "stop", runId: w.state.run!.id }, OTHER);
    w.run("backend");
    w.end("backend", { kind: "stopped", by: OTHER });
    w.checkpoint("backend", false);
    w.press({ _tag: "landNow", taskId: w.task(1).id, version: w.versionOf(1) });
    w.checkpoint("backend", changed);
    w.mergeAndCheck("backend");
    return [w.versionOf(1), lands(w, "backend")];
  };
  expect([landNow(false), landNow(true)]).toEqual([
    [2, true],
    [3, false],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.land.ts | checkedTip: task.version?.tip ?? null, → checkedTip: null,
it("CD-UNCHECKEDVERSION: A piece of a builder with no check has a version of its own as any other, and its landing carries that version's commit; breaks: what lands is whatever its copy holds by then", () => {
  const w = new CrewWorld();
  const { check: _check, ...unchecked } = writer("backend");
  w.apply(home(unchecked));
  newTask(w, "backend", "Button");
  w.start("backend");
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  w.end("backend");
  w.checkpoint("backend");
  w.merge("backend");
  w.press({ _tag: "land", taskId: w.task(1).id, version: 1 });
  const payload = w.pending("crew.land", "backend")?.payload;
  const { version } = w.task(1);
  expect([
    version?.number,
    version?.tip != null,
    payload !== undefined && "checkedTip" in payload && payload.checkedTip === version?.tip,
  ]).toEqual([1, true, true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.host.ts | if (task.version !== undefined) continue; → continue;
it("CD-UNVERSIONED: A piece accepted before versions were kept is merged and checked again as its Mate starts, and waits for a verdict on the version it gets; breaks: an old accept that names no version lands the piece, or leaves it standing where nobody can accept it", () => {
  const w = builtOnce("person", reader("reviewer"));
  w.run("reviewer");
  readerAccepts(w);
  const { version: _version, ...old } = w.task(1);
  const { judges: _judges, ...review } = w.task(2);
  w.state = {
    ...w.state,
    tasks: {
      ...w.state.tasks,
      [old.id]: { ...old, review: { verdict: "accept", note: "Fine.", by: "reviewer" } },
      [review.id]: { ...review, verdict: { verdict: "accept", note: "Fine." } },
    },
  };
  restarted(w);
  expect([w.task(1).state, w.task(1).review]).toEqual(["merging", null]);
  w.mergeAndCheck("backend");
  const checked = [w.versionOf(1), w.task(1).state];
  w.run("reviewer");
  readerAccepts(w);
  expect([checked, w.task(1).state]).toEqual([[1, "review"], "ready"]);
});

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | (now.state === "checking" || BUILT_STATES.has(now.state)) → false
it("CD-CHANGEDINCHECK: Work a builder's other turn adds while its reported piece is being checked is merged and checked before the piece moves on; breaks: a check that passed on the version before lets a tree nobody checked into the Mate's code", () => {
  const w = new CrewWorld();
  workingOnHud(w);
  asksToShow(w);
  turnEnds(w);
  w.press({ _tag: "claimGrant", host: "appdev" });
  w.settle("crew.claim.read", "appdev", READ);
  w.run("backend");
  turnEnds(w);
  w.settle("crew.claim.read", "appdev", { ...READ, served: { by: "crewmate", handle: "backend" } });
  w.press({ _tag: "message", handle: "backend", text: "Go on.", attachments: [] });
  w.run("backend");
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  turnEnds(w);
  w.merge("backend");
  const reported = [w.task(1).state, w.versionOf(1)];
  w.run("backend");
  turnEnds(w);
  w.settle("crew.check", "backend", { _tag: "passed", tail: "ok" });
  expect([reported, w.task(1).state, w.versionOf(1)]).toEqual([["checking", 3], "merging", 4]);
  w.mergeAndCheck("backend");
  expect(w.task(1).state).toBe("ready");
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | if (unversioned) return mergeIn(b, resumed); → if (unversioned) return;
it("CD-UNVERSIONEDCHECK: A piece whose check stopped before versions were kept merges first on Continue, which gives it the version its reviewer judges; breaks: it is checked and offered for review with no version anybody could accept", () => {
  const w = new CrewWorld();
  w.apply(home(writer("backend")));
  newTask(w, "backend", "Menu");
  w.start("backend");
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  turnEnds(w);
  w.merge("backend");
  w.fail("crew.check", "backend", "the service is stopped");
  const { version: _version, ...old } = w.task(1);
  w.state = { ...w.state, tasks: { ...w.state.tasks, [old.id]: old } };
  continueStopped(w, 1);
  expect([w.task(1).state, w.pending("crew.mergeIn", "backend") !== undefined]).toEqual([
    "merging",
    true,
  ]);
  w.mergeAndCheck("backend");
  expect([w.task(1).state, w.versionOf(1)]).toEqual(["ready", 1]);
});

// witness: apps/server/src/zerops/crew/engine/decide.land.ts | if (review.judges !== was.number) continue; → continue;
it("CD-SAMEREWORK: A piece its reviewer sent back and its builder reports again unchanged is not read by that reviewer once more: the person judges it; breaks: a reviewer and a builder who disagree send the same work round for good", () => {
  const rounds = (changed: boolean) => {
    const w = builtOnce("person", reader("reviewer"));
    w.run("reviewer");
    w.tool("reviewer", { tool: "review", input: { task: 1, verdict: "reject", note: "Blue." } });
    w.tool("reviewer", { tool: "report", input: { status: "done", summary: "Rejected." } });
    w.end("reviewer");
    w.run("backend");
    w.tool("backend", { tool: "report", input: { status: "done", summary: "As asked." } });
    w.end("backend");
    w.checkpoint("backend", changed);
    w.mergeAndCheck("backend");
    return [w.task(1).state, w.task(1).review, w.versionOf(1), w.turns("reviewer").length];
  };
  expect([rounds(false), rounds(true)]).toEqual([
    ["ready", null, 2, 1],
    ["review", null, 2, 2],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.land.ts | set: { appAskedAttempt: null } → set: {}
it("CD-REVIEWRUNSAGAIN: A review that opens again for a new version has the builder's app started again where it no longer runs; breaks: the reviewer is asked about the new version and finds nothing on the crew port", () => {
  const w = reviewOfStoppedApp("npm run dev");
  w.settleAll("crew.app.run", () => true, { state: "running" });
  w.run("reviewer");
  readerAccepts(w);
  builtAgain(w);
  w.settle("crew.app.probe", "backend", { state: "stopped" });
  expect([w.pending("crew.app.run", "backend")?.payload.kind, w.turns("reviewer").length]).toEqual([
    "crew.app.run",
    1,
  ]);
});

/** A led run whose builder's #1 is in review, and reader `reviewer` reviews it as #2. */
const judged = () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  w.press(
    { _tag: "start", ...LEAD_LANDS, from: { conversationId: ConversationId.make("main") } },
    OTHER,
  );
  w.quiet();
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [
      { owner: "backend", title: "Button", brief: "A button." },
      { owner: "reviewer", title: "Read", brief: "Read it.", reviews: "Button" },
    ],
  });
  w.end("lead");
  w.start("backend");
  finish(w, "backend");
  w.run("reviewer");
  return w;
};

/** The reader's verdict on #1, then the lead's. */
const bothJudge = (
  w: CrewWorld,
  reader: { verdict: "accept" | "reject"; note: string; later?: ReadonlyArray<string> },
  leads: { verdict: "accept" | "reject"; note: string; later?: ReadonlyArray<string> },
) => {
  w.tool("reviewer", { tool: "review", input: { task: 1, ...reader } });
  w.tool("reviewer", { tool: "report", input: { status: "done", summary: "Read." } });
  w.end("reviewer");
  later(w);
  w.run("lead");
  w.tool("lead", { tool: "review", input: { task: 1, ...leads } });
  w.end("lead");
};

/** The words of the last turn sent to `handle`. */
const lastSaid = (w: CrewWorld, handle: string): string => {
  const sent = w.delivered.findLast(
    (entry) => entry.handle === handle && entry.command._tag === "Send",
  )?.command;
  return sent?._tag === "Send" ? sent.text : "";
};

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |       return faults.length === 0 || (given[task.id] ?? key) !== key →       return faults.length === 0 || given === undefined
it("CD-LEFTFORLATER: What a reader and the lead leave for later on a piece that goes in comes to the lead together once everything planned is in, and is never given twice; breaks: a small fault holds a good piece back for another round, or is accepted away and nobody hears of it again", () => {
  const w = judged();
  const said = () =>
    ["ring cut at the left", "label 2 px low", "name over the line"].filter((fault) =>
      lastSaid(w, "lead").includes(fault),
    );
  bothJudge(
    w,
    { verdict: "reject", note: "The ring.", later: ["ring cut at the left"] },
    { verdict: "accept", note: "Better.", later: ["label 2 px low"] },
  );
  w.settle("crew.land", "backend", LANDED);
  later(w);
  const atTheEnd = said();
  w.run("lead");
  w.tool("lead", {
    tool: "propose",
    plan: [
      { owner: "backend", title: "Last", brief: "The rest." },
      { owner: "reviewer", title: "Read it", brief: "Read.", reviews: "Last" },
    ],
  });
  w.end("lead");
  w.start("backend");
  finish(w, "backend");
  w.run("reviewer");
  w.tool("reviewer", {
    tool: "review",
    input: { task: 3, verdict: "accept", note: "", later: ["name over the line"] },
  });
  w.tool("reviewer", { tool: "report", input: { status: "done", summary: "Read." } });
  w.end("reviewer");
  later(w);
  w.run("lead");
  w.tool("lead", { tool: "review", input: { task: 3, verdict: "accept", note: "" } });
  w.end("lead");
  w.settle("crew.land", "backend", LANDED);
  later(w);
  expect([atTheEnd, said()]).toEqual([
    ["ring cut at the left", "label 2 px low"],
    ["name over the line"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts |             run.leftGiven?.[task.id] === undefined ? leftoversOf(b.state, task) : [], →             run.leftGiven?.[task.id] === undefined ? [] : [],
it("CD-LEFTATSTOP: A run stopped before its lead got what was left for later says it in its report; breaks: the faults everyone agreed to come back to are lost with the run", () => {
  const w = judged();
  bothJudge(
    w,
    { verdict: "accept", note: "", later: ["ring cut at the left"] },
    { verdict: "accept", note: "" },
  );
  w.press({ _tag: "stop", runId: w.state.run!.id }, OTHER);
  expect(reportTexts(w).map((text) => text.includes("ring cut at the left"))).toEqual([true]);
});

// witness: apps/server/src/zerops/crew/engine/cards.ts |       : `You sent version ${judged.version} back for: ${judged.note.trim()}`), →       : ""),
it("CD-SECONDLOOK: A reader asked about the next version is told what it sent the last one back for, and both it and the lead can read what changed since the version each judged; breaks: every round is judged from the start and finds something new", () => {
  const w = judged();
  const before = judgedBefore(w.state, "reviewer", w.task(1));
  bothJudge(
    w,
    { verdict: "reject", note: "The ring is cut." },
    { verdict: "reject", note: "Mend the ring." },
  );
  const tip = w.task(1).version?.tip;
  w.run("backend");
  finish(w, "backend");
  w.start("reviewer");
  expect([
    before,
    lastSaid(w, "reviewer").includes("The ring is cut."),
    judgedBefore(w.state, "reviewer", w.task(1))?.tip === tip,
    judgedBefore(w.state, "lead", w.task(1))?.tip === tip,
  ]).toEqual([undefined, true, true, true]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts |     ? before.judged?.verdict === "reject" →     ? before.judged?.verdict === "accept"
it("CD-PIECETIME: A piece's time is told apart, with its builder first, again for what a review sent back, and waiting for its verdict, and its lead is told so from the second round on; breaks: a piece goes round for half a day and its lead is asked each time as if it were the first", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  newTask(w, "backend", "Button");
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  const hour = 60 * 60_000;
  w.start("backend");
  w.advance(hour);
  finish(w, "backend");
  w.advance(2 * hour);
  later(w);
  w.run("lead");
  const first = lastSaid(w, "lead").includes("1 h");
  w.tool("lead", { tool: "review", input: { task: 1, verdict: "reject", note: "The ring." } });
  w.end("lead");
  w.run("backend");
  w.advance(4 * hour);
  finish(w, "backend");
  later(w);
  const { building, again, rounds } = w.task(1).took!;
  expect([building, again, rounds, first, lastSaid(w, "lead").includes("4 h")]).toEqual([
    hour,
    4 * hour,
    2,
    false,
    true,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.land.ts | { version: { ...version, attempt: counters.attempt } } → { version }
it("CD-ANYWAYSEEN: Land now on a piece sent back and not worked on since lands it on that press; breaks: Accept it anyway checks the same work again and then asks for the same press once more", () => {
  const w = builtOnce("person");
  w.press({ _tag: "stop", runId: w.state.run!.id }, OTHER);
  const [taskId, state] = [w.task(1).id, w.task(1).state];
  w.state = {
    ...w.state,
    tasks: {
      ...w.state.tasks,
      [taskId]: {
        ...w.task(1),
        state: "rework",
        counters: { ...w.task(1).counters, attempt: 2, reworks: 1 },
      },
    },
  };
  w.press({ _tag: "landNow", taskId, version: 1 });
  w.checkpoint("backend", false);
  w.mergeAndCheck("backend");
  expect([state, w.versionOf(1), lands(w, "backend")]).toEqual(["ready", 1, true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | plannedTitle(plannedFor(b.state, { ...source, ask, from })) → undefined
it("CD-PLANTITLE: A run started on the lead's plan alone is called by that plan, the crew's first run too, on its row and in its report, and the next task by its own; breaks: the Mate reports the task the crew finished before and opens the Draft under its name", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend")));
  const titled = () => snapshotNow(w).crew?.briefTitle;
  const from = { conversationId: ConversationId.make("main") };
  const fresh = new CrewWorld();
  fresh.apply(home(lead(), writer("backend")));
  fresh.tool("lead", {
    tool: "propose",
    plan: [{ owner: "backend", title: "Clock", brief: "Clock it." }],
  });
  fresh.press({ _tag: "start", ...OPTIONS, from });
  w.press({ _tag: "start", ...OPTIONS, from });
  const first = titled();
  w.press({ _tag: "stop", runId: w.state.run!.id });
  w.quiet();
  w.tool("lead", {
    tool: "propose",
    plan: [
      { owner: "backend", title: "Clock", brief: "Clock it." },
      { owner: "backend", title: "Weather", brief: "Show it." },
    ],
  });
  w.press({ _tag: "start", ...OPTIONS, from });
  const planned = titled();
  w.press({ _tag: "stop", runId: w.state.run!.id });
  const report = JSON.stringify(
    w.effects.findLast(({ payload }) => payload.kind === "crew.deliver" && payload.handle === null),
  );
  w.press({ _tag: "start", ...OPTIONS, goal: "Add credits", from });
  expect([
    snapshotNow(fresh).crew?.briefTitle,
    first,
    planned,
    report.includes("Clock and 1 more"),
    report.includes("Space shooter"),
    titled(),
  ]).toEqual(["Clock", "Space shooter", "Clock and 1 more", true, false, "Space shooter"]);
});

const isQuestion = (payload: Extract<CrewEffectPayload, { kind: "crew.deliver" }>) =>
  payload.command._tag === "Send" && payload.command.card?.kind === "question";

const attentionOf = (w: CrewWorld) =>
  crewSnapshotOf(w.state, { ...VIEW, nowMs: w.now }).attention.map((row) => row.kind);

// witness: apps/server/src/zerops/crew/engine/decide.effects.ts | if (wokenFor(b.state, key)) → if (false)
it("CD-QUESTIONLOST: A builder's question its Mate's conversation never took goes to the lead, and one the lead sends to the Mate again in vain is the person's; breaks: the piece waits for a Mate that never heard it", () => {
  const w = new CrewWorld();
  asksMateFor(w, "mate");
  w.run("lead");
  w.end("lead");
  failDelivery(w, isQuestion);
  w.advance(LEAD_WAKE_SPACING_MS);
  for (const wake of w.armed("lead-wake")) w.fire("lead-wake", wake.key);
  const lead = leadTurnWords(w).some((words) => words.includes("DATABASE_URL"));
  w.run("lead");
  w.tool("lead", {
    tool: "report",
    input: {
      status: "blocked",
      summary: "The Mate can set it.",
      question: "Give Backend's copy a DATABASE_URL.",
      needs: "mate",
    },
  });
  w.end("lead");
  const again = w.effects.some(
    ({ payload }) => payload.kind === "crew.deliver" && isQuestion(payload),
  );
  failDelivery(w, isQuestion);
  expect([lead, again, attentionOf(w)]).toEqual([true, true, ["question"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.tools.ts | if (run !== undefined && !known && kept.length < REFUSALS_KEPT) { → if (run !== undefined && kept.length < REFUSALS_KEPT) {
it("CD-REFUSEDTOLD: A crewmate's refused calls reach the run's report, the same one once however often it is tried; breaks: a piece lacks what the crew refused to do and nobody reads why", () => {
  const w = new CrewWorld();
  asksMateFor(w, undefined);
  const refused = {
    tool: "refused",
    name: "zerops_deploy",
    said: "A deploy is not yours.",
  } as const;
  w.tool("backend", refused);
  w.tool("backend", refused);
  w.press({ _tag: "stop", runId: w.state.run!.id }, OTHER);
  const report = reportToMate(w);
  expect(report.split("zerops_deploy: A deploy is not yours.").length - 1).toBe(1);
});

/** The run's report as the Mate's conversation gets it. */
const reportToMate = (w: CrewWorld): string =>
  w.effects.flatMap(({ payload }) =>
    payload.kind === "crew.deliver" &&
    payload.conversationId === "mate-thread" &&
    payload.command._tag === "Send" &&
    payload.command.card?.runEnd !== undefined
      ? [payload.command.text ?? ""]
      : [],
  )[0] ?? "";

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | reviews: reviewsFound(b.state, run), → reviews: [],
it("CD-FOUNDTOLD: The run's report says what each reader found, its verdict's words and its report's; breaks: a fault the reviewer saw in the app is in no report, and the person ships it", () => {
  const w = new CrewWorld();
  w.apply(home(lead(), writer("backend"), reader("reviewer")));
  w.press({ _tag: "start", ...LEAD_LANDS, from: { conversationId: "mate-thread" } }, OTHER);
  w.quiet();
  newTask(w, "backend", "First");
  w.start("backend");
  finish(w, "backend");
  reviewPlanned(w, "#1");
  w.run("reviewer");
  w.tool("reviewer", { tool: "review", input: { task: 1, verdict: "accept", note: "It adds." } });
  w.tool("reviewer", {
    tool: "report",
    input: { status: "done", summary: "The menu closes behind the button." },
  });
  w.end("reviewer");
  w.press({ _tag: "stop", runId: w.state.run!.id }, OTHER);
  const report = reportToMate(w);
  expect([
    report.includes("It adds."),
    report.includes("The menu closes behind the button."),
  ]).toEqual([true, true]);
});

// witness: apps/server/src/zerops/crew/engine/decide.turns.ts | `${ZEROPS_WORKSPACE_ROOT}/${reviewed.owner.host}/${laneDirectory(seatOf(b.state, reviewed.owner.handle))}` → laneDirectory(seatOf(b.state, reviewed.owner.handle))
it("CD-REVIEWCOPY: A reviewer's first turn names the directory of its builder's copy; breaks: the reviewer spends its turn looking for the files it judges", () => {
  const w = underReview();
  expect(turnWords(w, "reviewer").at(-1)).toContain("in /var/www/appdev/.crew/main-backend/:");
});

// witness: apps/server/src/zerops/crew/crewMateChange.ts | each.handle !== member.handle → each.handle !== ""
it("CD-CHECKCHANGED: A builder's check changed while its run is on is the one its piece is checked with next, and the run goes on; breaks: the crew has to be ended and started again to mend a wrong check", () => {
  const w = new CrewWorld();
  const crew = home(lead(), writer("backend"));
  w.apply(crew);
  w.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  w.quiet();
  newTask(w, "backend", "First");
  w.start("backend");
  const changed = changedCrew(crew, [], {
    verb: "change",
    crewmate: "backend",
    check: "npm run test:unit",
  });
  if (changed.kind === "definition") w.apply(changed.definition);
  w.tool("backend", { tool: "report", input: { status: "done", summary: "Done." } });
  w.end("backend");
  w.checkpoint("backend");
  w.merge("backend");
  expect([w.state.run?.state, w.pending("crew.check", "backend")?.payload]).toMatchObject([
    "running",
    { command: "npm run test:unit" },
  ]);
});

// witness: apps/server/src/zerops/crew/engine/decide.land.ts | if (task.state === "ready" && !locked && landsAs(task) !== null) → if (!locked && landsAs(task) !== null)
it("CD-ACCEPTBACK: An accepted piece that came back from its landing, or waits for a reader once more, is offered to accept again; breaks: it reads Accepted, goes in by itself, while nothing puts it in", () => {
  const answer = (w: CrewWorld) => crewSnapshotOf(w.state, VIEW).board.tasks[0]!.accept;

  const clashed = new CrewWorld();
  working(clashed);
  run(clashed, "person");
  finish(clashed, "backend");
  clashed.press({ _tag: "stop", runId: clashed.state.run!.id });
  clashed.press({ _tag: "land", taskId: clashed.task(1).id });
  clashed.settle("crew.land", "backend", { _tag: "head-moved" });
  clashed.settle("crew.mergeIn", "backend", {
    _tag: "conflict",
    head: "h".repeat(40),
    paths: ["orders.ts"],
  });
  expect([clashed.task(1).state, clashed.task(1).pressedLand]).toMatchObject(["rework", {}]);
  expect(answer(clashed)).toEqual({ act: "landNow", version: 1 });

  const paused = new CrewWorld();
  paused.apply(home(lead(), writer("backend")));
  newTask(paused, "backend", "Orders controller");
  paused.press({ _tag: "start", ...LEAD_LANDS }, OTHER);
  paused.quiet();
  paused.start("backend");
  paused.press({ _tag: "pause", runId: paused.state.run!.id });
  paused.end("backend");
  paused.checkpoint("backend");
  paused.press({ _tag: "landNow", taskId: paused.task(1).id });
  paused.checkpoint("backend", false);
  paused.mergeAndCheck("backend");
  paused.press({ _tag: "stop", runId: paused.state.run!.id });
  expect([paused.task(1).state, paused.task(1).pressedLand]).toMatchObject(["review", {}]);
  expect(answer(paused)).toEqual({ act: "land", version: paused.versionOf(1) });
  paused.press({ _tag: "land", taskId: paused.task(1).id });
  expect(paused.task(1).state).toBe("landing");
});

// witness: apps/server/src/zerops/crew/engine/decide.land.ts | if (landWaitsOnMate(state, task)) → if (task.state === "review" && landWaitsOnMate(state, task))
it("CD-ACCEPTWHY: The frame says why this Accept would wait", () => {
  const w = new CrewWorld();
  working(w);
  const answer = () => crewSnapshotOf(w.state, VIEW).board.tasks[0]!.accept;
  expect(answer()).toMatchObject({ act: "landNow", not: "builder-works" });
  run(w, "person");
  finish(w, "backend");
  const press = () => w.press({ _tag: "land", taskId: w.task(1).id, version: 1 });
  const free = answer();
  mateRun(w, 1, "RunAdmitted");
  expect(answer()).toMatchObject({ act: "land", not: "mate-works" });
  press();
  expect([w.rejection(), w.task(1).pressedLand]).toEqual(["wrong-state", null]);
  mateRun(w, 2, "RunEnded");
  expect(free).toEqual({ act: "land", version: 1 });
  expect(answer()).toEqual(free);
  press();
  expect(answer()).toBeNull();
  w.settle("crew.land", "backend", { _tag: "index-lock" });
  expect(answer()).toEqual({ ...free, again: "index-lock" });
  mateRun(w, 3, "RunAdmitted");
  expect(answer()).toMatchObject({ not: "mate-works" });
  mateRun(w, 4, "RunEnded");
  expect(answer()).toEqual({ ...free, again: "index-lock" });
  press();
  w.settle("crew.land", "backend", LANDED);
  expect(answer()).toBeNull();

  const { w: pool } = sharedOnMain();
  for (const handle of ["backend", "frontend"]) {
    newTask(pool, handle, "Piece");
    pool.start(handle);
    finish(pool, handle);
  }
  mateRun(pool, 1, "RunAdmitted");
  pool.press({ _tag: "land", taskId: pool.task(1).id });
  const second = () => crewSnapshotOf(pool.state, VIEW).board.tasks[1]!.accept;
  expect(second()).toEqual({ act: "land", version: 1 });
  const command = { _tag: "land", taskId: pool.task(2).id } as const;
  pool.press(command, PERSON);
  expect(second()).toMatchObject({ not: "accepted" });
  pool.press(command, OTHER);
  expect(pool.task(2).pressedLand?.as).toEqual(PERSON);
  pool.settle("crew.land", "backend", LANDED);
  pool.settle("crew.tree.handBack", "backend", { kind: "pushed" });
  expect(second()).toMatchObject({ not: "accepted" });
  pool.settle("crew.tree.start", "frontend", { kind: "fast-forwarded" });
  expect(pool.task(2).state).toBe("landing");
  expect(pool.task(2).pressedLand?.as).toEqual(PERSON);
});
