/**
 * Conversation cards: the conversation grammar's cards and lines (round 3) on real moments from
 * Mate conversations, each with its real words cut with […] — a Board task as a chapter, the one
 * card for every ask, the crew's run as one line. Each state is one moment (`?state=m12`), its
 * beats in the order the conversation drew them, in the conversation's column at the owner's size
 * (1786 wide, the left menu at 435). `?theme=dark`.
 *
 * Served by the dev server at `/design-conversation-cards.html`. Fixtures only: nothing here
 * ships, and no route imports this module.
 */
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { CrewAttention, CrewRun, CrewTask, MateTaskSource } from "@t3tools/contracts";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { CrewAskCardView } from "~/components/ask/CrewAsk";
import { parseCrewAsk } from "~/components/ask/crewAsk.logic";
import { CrewReportView } from "~/components/ask/CrewReport";
import { CrewRunAskCardView } from "~/components/ask/CrewRunAsk";
import { parseCrewRunAsk } from "~/components/ask/crewRunAsk.logic";
import { QuestionAskCard } from "~/components/ask/QuestionAsk";
import type { AskState } from "~/components/ask/ask.logic";
import { BoardAskCardView } from "~/components/zerops/board/BoardAskCard";
import { BoardPlanCardView } from "~/components/zerops/board/BoardPlanCard";
import {
  boardAskState,
  boardPlanState,
  planNeedsWords,
} from "~/components/zerops/board/boardAsk.logic";
import { taskMessageOrigin } from "~/components/zerops/mateTaskMessage.logic";
import { boardOf, type BoardRow } from "~/components/zerops/projectAutomation/taskBoard.logic";
import { Button } from "~/components/ui/button";
import { GithubConnectReading } from "~/components/zerops/github/GithubConnectPicker";
import {
  MateTaskBarView,
  MateTaskMessageRowView,
  TaskChapterEndView,
  TaskChapterView,
  TaskQuestionView,
} from "~/components/zerops/MateTaskCard";
import { MirrorAskCard } from "~/components/zerops/mirror/MirrorAskCard";
import { mirrorAskState } from "~/components/zerops/mirror/mirrorAsk.logic";
import { VaultAsk } from "~/components/zerops/vault/VaultAsk";
import { VAULT_FIXTURE_NOW, VAULT_MATE_FIXTURE } from "~/components/zerops/vault/vaultFixture";
import {
  type VaultAsk as VaultAskModel,
  vaultAskIsMates,
  vaultAskState,
  vaultAskView,
} from "~/components/zerops/vault/vaultRequest.logic";
import type { TaskSession } from "~/zerops/taskSession.logic";
import "../index.css";
import { BarFrame } from "./taskColumnHarness";

const params = new URLSearchParams(location.search);
const MENU = Number(params.get("menu") ?? 435);
const NOTHING = () => {};

/** One beat of a moment: where it is in the conversation, then what the conversation draws. */
function Beat(props: { readonly caption: string; readonly children: ReactNode }) {
  return (
    <section className="grid min-w-0 gap-3" data-harness-beat={props.caption}>
      <p className="text-caption text-muted-foreground">{props.caption}</p>
      {props.children}
    </section>
  );
}

// ── 20: a Board task taken into a conversation, handed to the crew ──────────────────────────

const OPAL_TASK: MateTaskSource = {
  kind: "board",
  putBy: "u-ales",
  title: "Show the number of entries in the page title",
};
const OPAL_ASK =
  "Show the number of entries in the page title, e.g. 'Guestbook (3)'. Hand it to your crew.";
const OPAL_ACTS = {
  board: { groupId: "crewtestr", taskId: "f59e6573" },
  onDone: NOTHING,
  onRelease: NOTHING,
} as const;
const OPAL_SESSION: TaskSession = {
  status: "working",
  taskId: "f59e6573",
  stoppable: false,
  workedMs: 62_000,
  spentUsd: null,
  change: null,
  pullRequest: null,
};
const OPAL_IN_REVIEW: TaskSession = {
  ...OPAL_SESSION,
  status: "review",
  workedMs: 158_000,
  change: { repo: "app", number: 3 },
};

const MIRA_TASK: MateTaskSource = {
  kind: "board",
  putBy: "u-ales",
  title: "Let visitors sign up for the tea newsletter from the footer",
};
const MIRA_ASK =
  "Add a newsletter sign-up to the shop's footer: an e-mail field and a Subscribe button, with a short thank-you once it went through. […] Before you start, ask me in this conversation which email service we use, and wait for my answer.";
const MIRA_SESSION: TaskSession = { ...OPAL_SESSION, status: "waiting", workedMs: 21_000 };

const CREW_RUN_ASK = parseCrewRunAsk(
  JSON.stringify({
    title: "Run the crew on the entry count in the page title",
    why: "You asked for this to go to the crew, and it's a small change in one place on the guestbook page.",
    goal: 'Show how many entries the guestbook holds in the browser tab\'s page title, for example "Guestbook (3)", so a visitor can see at a glance how busy it is. The title is set in `renderPage` in `src/app.ts`, which today writes a fixed `<title>crewtestr guestbook</title>`. […]\n\n## Binding decisions\n- The title reads exactly `Guestbook (N)`, where N is the total number of entries. […]',
  }),
)!;

const CREW = [
  {
    handle: "ines",
    displayName: "Ines",
    tint: "amber",
    kind: "lead",
    jobFirstLine: "Plans the work and accepts it when they all hold.",
  },
  {
    handle: "theo",
    displayName: "Theo",
    tint: "sky",
    kind: "writer",
    jobFirstLine: "Builds the guestbook in his own copy.",
  },
  {
    handle: "mira",
    displayName: "Mira",
    tint: "olive",
    kind: "reader",
    jobFirstLine: "Reviews each finished part against the goal.",
  },
] as const;

const runOf = (state: CrewRun["state"], ask: string | null): CrewRun => ({
  id: "run-1",
  state,
  reason: null,
  reasonDetail: null,
  startedBy: "u-ales",
  startedAt: "2026-11-27T18:00:00.000Z",
  ...(ask === null ? {} : { ask }),
  elapsedMs: 13 * 60_000,
  spentUsd: 0.62,
  usagePercent: null,
  options: {
    budgetUsd: "unlimited",
    timeLimitHours: 2,
    stopAtUsagePercent: 80,
    landing: "lead",
    devGrant: false,
    leadMayStart: false,
  },
});

const REPORT =
  "The crew's run finished. Landed: “Show the guestbook entry count in the browser”. The landed work waits to ship from this conversation.";

/** A task on the crew's board, as the engine sends it, made after the run started. */
const crewTask = (
  number: number,
  title: string,
  owner: string,
  state: CrewTask["state"],
): CrewTask => ({
  id: `task-${number}`,
  number,
  title,
  owner,
  state,
  source: "lead",
  createdBy: null,
  createdAt: "2026-11-27T18:01:00.000Z",
  dependsOn: [],
  fresh: false,
  brief: "",
  doneWhen: "",
  note: null,
  attempts: 0,
  reason: null,
  question: null,
  waitingOn: [],
  diffStat: null,
  report: null,
  check: null,
  review: null,
  landedCommit: null,
  landedAt: null,
  delivered: false,
});

/** A row on the crew's Waiting on you, as the engine sends it. */
const waitingOnYou = (
  kind: CrewAttention["kind"],
  handle: string,
  text: string | null,
): CrewAttention => ({
  id: `attention-${kind}`,
  kind,
  handle,
  taskId: null,
  text,
  paths: [],
  host: null,
  at: "2026-11-27T18:05:00.000Z",
});

/** Where the crew stands at a beat: its tasks, what waits on the person, who works now. */
interface CrewBeat {
  readonly tasks?: ReadonlyArray<CrewTask>;
  readonly attention?: ReadonlyArray<CrewAttention>;
  readonly working?: ReadonlyArray<string>;
}

const NO_BEAT: CrewBeat = {};

function CrewRunCard({
  run,
  beat = NO_BEAT,
}: {
  readonly run: CrewRun | null;
  readonly beat?: CrewBeat;
}) {
  return (
    <CrewRunAskCardView
      ask={CREW_RUN_ASK}
      crew={{
        crewmates: CREW,
        board: { tasks: beat.tasks ?? [] },
        hosts: [],
        attention: beat.attention ?? [],
      }}
      crewmates={CREW}
      lock={null}
      mate={{ name: "Opal" }}
      onOpenCrew={NOTHING}
      onStart={NOTHING}
      run={run}
      status="applied"
      working={new Set(beat.working ?? [])}
    />
  );
}

const BUILD = "Build the PostgreSQL guestbook";
const VERIFY = "Verify Theo's guestbook";
const COUNT = "Show the guestbook entry count in the browser";

function CrewReport({ text }: { readonly text: string }) {
  return (
    <CrewReportView
      faces={CREW.map((crewmate) => ({ ...crewmate, working: false }))}
      mateName="Opal"
      onOpen={NOTHING}
      text={text}
    />
  );
}

function Moment20() {
  return (
    <>
      <Beat caption="Opal R1 · the person took a Board task into Opal's conversation">
        <TaskChapterView
          acts={OPAL_ACTS}
          origin={{ words: "Put on board by you" }}
          session={OPAL_SESSION}
          task={OPAL_TASK}
          text={OPAL_ASK}
        />
      </Beat>
      <Beat caption="Scrolled past the task: its bar over the column">
        <BarFrame>
          <MateTaskBarView acts={OPAL_ACTS} session={OPAL_SESSION} task={OPAL_TASK} />
        </BarFrame>
      </Beat>
      <Beat caption="Opal R1 1/i/18 · the crew run Opal set up, waiting for Start">
        <CrewRunCard run={null} />
      </Beat>
      <Beat caption="The person pressed Start: the crew is at work">
        <CrewRunCard
          beat={{ tasks: [crewTask(1, COUNT, "theo", "working")], working: ["theo"] }}
          run={runOf("running", CREW_RUN_ASK.key)}
        />
      </Beat>
      <Beat caption="Opal R2 2/i/1 · the crew's report reaches Opal">
        <CrewReport text={REPORT} />
      </Beat>
      <Beat caption="Opal R2 · the change is up for review">
        <TaskChapterView
          acts={OPAL_ACTS}
          origin={{ words: "Put on board by you" }}
          onOpenChange={NOTHING}
          session={OPAL_IN_REVIEW}
          task={OPAL_TASK}
          text={OPAL_ASK}
        />
      </Beat>
      <Beat caption="The change merged: the chapter ends">
        <TaskChapterEndView status="merged" />
      </Beat>
      <Beat caption="Mira 848d R1 · a Board task whose brief asks a question first">
        <TaskChapterView
          acts={OPAL_ACTS}
          origin={{ words: "Put on board by you" }}
          session={MIRA_SESSION}
          task={MIRA_TASK}
          text={MIRA_ASK}
        />
      </Beat>
    </>
  );
}

// ── 12: two vault asks, two wakes, two answers ──────────────────────────────────────────────

const ALES = { by: { kind: "person", subject: "u-ales" }, at: VAULT_FIXTURE_NOW } as const;

const TEST_EMAIL: VaultAskModel = {
  key: "TEST_EMAIL",
  label: "Test account e-mail",
  scope: { kind: "service", hostname: "zcp" },
  sensitive: false,
  reason:
    "E-mail of a Zerops account made for testing, on an empty organization with access to nothing that matters. […]",
  askedAt: new Date(VAULT_FIXTURE_NOW - 6 * 60_000).toISOString(),
};
const TEST_PASSWORD: VaultAskModel = {
  key: "TEST_PASSWORD",
  label: "Test account password",
  scope: { kind: "service", hostname: "zcp" },
  sensitive: true,
  reason:
    "Password of that test Zerops account. I fill it into the Zerops sign-in on my preview without ever reading or showing it.",
  askedAt: new Date(VAULT_FIXTURE_NOW - 6 * 60_000).toISOString(),
};

function Vault({ ask, saved }: { readonly ask: VaultAskModel; readonly saved: boolean }) {
  const vault = vaultAskState(VAULT_MATE_FIXTURE, ask);
  return (
    <VaultAsk
      ask={ask}
      askId={`vault-${ask.key}`}
      density="full"
      mateName="Flo"
      onNotNow={NOTHING}
      onSave={async () => true}
      onUseGiven={NOTHING}
      vault={vault}
      view={vaultAskView({
        ask,
        mateName: "Flo",
        record: saved ? { state: "saved", answer: ALES } : { state: "open", answer: null },
        vault,
        matesOwn: vaultAskIsMates(VAULT_MATE_FIXTURE, ask),
        pending: null,
        refusal: null,
        nameOf: (subject) => (subject === "u-ales" ? "Aleš" : undefined),
        clock: () => "15:11",
      })}
    />
  );
}

function Moment12() {
  return (
    <>
      <Beat caption="Flo R4 4/q/1 · the test account's e-mail, waiting">
        <Vault ask={TEST_EMAIL} saved={false} />
      </Beat>
      <Beat caption="Flo R4 4/q/2 · its password, waiting">
        <Vault ask={TEST_PASSWORD} saved={false} />
      </Beat>
      <Beat caption="Both saved: Flo's two wakes answer below them">
        <div className="grid gap-3">
          <Vault ask={TEST_EMAIL} saved />
          <Vault ask={TEST_PASSWORD} saved />
        </div>
      </Beat>
    </>
  );
}

// ── 13: a mirror ask ────────────────────────────────────────────────────────────────────────

const MIRROR_REASON =
  "Keep zeropsio/apps on GitHub in step with this Mate's repository: main, each change's branch and its pull request.";
const MIRROR_REMOTE = "https://github.com/zeropsio/apps.git";

function Mirror({ done }: { readonly done: boolean }) {
  return (
    <MirrorAskCard
      askId="mirror-apps"
      density="full"
      mateName="Jago"
      onNotNow={NOTHING}
      onRetry={NOTHING}
      picker={
        <GithubConnectReading
          footerEnd={
            <Button size="md" variant="ghost">
              Not now
            </Button>
          }
        />
      }
      pickerFoots
      reason={MIRROR_REASON}
      remoteUrl={done ? MIRROR_REMOTE : null}
      repo="apps"
      state={mirrorAskState({
        state: done ? "connected" : "open",
        pending: null,
        refusal: null,
        remote: done ? MIRROR_REMOTE : null,
        refused: null,
        mateName: "Jago",
        by: done ? "Aleš" : null,
        at: done ? "12:20" : null,
      })}
    />
  );
}

function Moment13() {
  return (
    <>
      <Beat caption="Jago R6 6/q/1 · “can we setup github sync?”, the card waiting">
        <Mirror done={false} />
      </Beat>
      <Beat caption="Connected: Jago's wake answers below it">
        <Mirror done />
      </Beat>
    </>
  );
}

// ── 6: a crew proposed, run, held, reported ─────────────────────────────────────────────────

const GUESTBOOK_CREW_ASK = parseCrewAsk(
  JSON.stringify({
    title: "Set up a crew for the guestbook",
    why: "The app and its dev copy now exist, so a Codex lead, an Antigravity builder and a Cursor reviewer can build the guestbook on it while we test how a crew works across agents.",
    goal: "Build a small guestbook in this app: one page at / that lists entries (name, message, time, newest first) and a form that adds one, stored in the app's PostgreSQL database. […]\n\n## Binding decisions\n- Theo, the builder, begins by reading where the work stands with the Zerops workflow status. […]",
    crew: [
      {
        name: "Ines",
        role: "lead",
        part: "Plans the guestbook and accepts it when they all hold.",
      },
      { name: "Theo", role: "builder", part: "Builds the guestbook.", host: "appdev" },
      { name: "Mira", role: "reviewer", part: "Reviews the guestbook against the goal." },
    ],
  }),
)!;

function GuestbookCrewAsk({ applied }: { readonly applied: boolean }) {
  return (
    <CrewAskCardView
      ask={GUESTBOOK_CREW_ASK}
      availability={undefined}
      mate={{ name: "Opal", tint: "sky" }}
      onOpenCrew={NOTHING}
      onSetUp={NOTHING}
      onSignIn={null}
      places={{ devHosts: ["appdev"], pools: [] }}
      providers={[]}
      standing={
        applied
          ? { status: "applied", from: "mate", ours: true }
          : { status: "none", from: "mate", ours: false }
      }
    />
  );
}

function Moment6() {
  const running = runOf("running", CREW_RUN_ASK.key);
  return (
    <>
      <Beat caption="Opal R4 4/i/98 · the crew card, waiting">
        <GuestbookCrewAsk applied={false} />
      </Beat>
      <Beat caption="Opal R5 · the crew set up">
        <GuestbookCrewAsk applied />
      </Beat>
      <Beat caption="Lead R1 1/i/7 · “Start Build the PostgreSQL guestbook in the Crew tab”">
        <CrewRunCard
          beat={{
            tasks: [crewTask(1, BUILD, "theo", "proposed")],
            attention: [waitingOnYou("plan", "ines", null)],
          }}
          run={running}
        />
      </Beat>
      <Beat caption="Theo R1 · Theo builds it on his crew port">
        <CrewRunCard
          beat={{ tasks: [crewTask(1, BUILD, "theo", "working")], working: ["theo"] }}
          run={running}
        />
      </Beat>
      <Beat caption="Lead R2 2/i/9 · “Start Verify Theo's guestbook in the Crew tab”">
        <CrewRunCard
          beat={{
            tasks: [crewTask(1, BUILD, "theo", "review"), crewTask(2, VERIFY, "mira", "proposed")],
            attention: [waitingOnYou("plan", "ines", null)],
          }}
          run={running}
        />
      </Beat>
      <Beat caption="Mira R1 · Mira reviews it">
        <CrewRunCard
          beat={{
            tasks: [crewTask(1, BUILD, "theo", "review"), crewTask(2, VERIFY, "mira", "working")],
            working: ["mira"],
          }}
          run={running}
        />
      </Beat>
      <Beat caption="Lead R3 3/i/11 · accepted: the run is over">
        <CrewRunCard
          beat={{
            tasks: [crewTask(1, BUILD, "theo", "landed"), crewTask(2, VERIFY, "mira", "landed")],
          }}
          run={runOf("finished", CREW_RUN_ASK.key)}
        />
      </Beat>
      <Beat caption="The crew's report reaches Opal">
        <CrewReport text="The crew's run finished. Landed: “Build the PostgreSQL guestbook”. The landed work waits to ship from this conversation." />
      </Beat>
    </>
  );
}

// ── 7 and 8: a lead that only holds, a crewmate that fails four times ───────────────────────

const COUNT_TASKS = [
  crewTask(3, "Show the guestbook entry count", "theo", "review"),
  crewTask(4, "Review the entry count on Theo's running app", "mira", "blocked"),
];

function Moment7() {
  return (
    <>
      <Beat caption="Lead R7 7/i/1 · Mira asks the lead; R11–R17, 13 turns of “on hold”, “I've asked the user”">
        <CrewRunCard
          beat={{
            tasks: COUNT_TASKS,
            attention: [
              waitingOnYou(
                "question",
                "mira",
                "Can Theo keep his crew-port guestbook reachable for review […]?",
              ),
            ],
          }}
          run={runOf("running", CREW_RUN_ASK.key)}
        />
      </Beat>
    </>
  );
}

function Moment8() {
  return (
    <>
      <Beat caption="Mira R13–R16 · four runs in two minutes, each “failed” and never started">
        <CrewRunCard
          beat={{
            tasks: COUNT_TASKS,
            attention: [
              waitingOnYou(
                "cant-start",
                "mira",
                "Provider adapter request failed (cursor) for session/start: Invalid params",
              ),
            ],
          }}
          run={runOf("running", CREW_RUN_ASK.key)}
        />
      </Beat>
    </>
  );
}

// ── 11, 15: questions to the person ────────────────────────────────────────────────────────

const STUCK =
  "Setup is stuck at one step: my workspace can't take a container from the website's pool, […] Shall I restart it now?";

function Moment11() {
  return (
    <>
      <Beat caption="Dax R2 2/q/1 · the question, lapsed when Dax asked it again">
        <QuestionAskCard
          askId="dax-q1"
          mateName="Dax"
          options={[]}
          questions={[STUCK]}
          standing={{ kind: "asked-again" }}
        />
      </Beat>
      <Beat caption="Dax R2 2/q/2 · the same question, open for 5,082 minutes">
        <QuestionAskCard
          askId="dax-q2"
          mateName="Dax"
          onAnswer={NOTHING}
          options={[]}
          questions={[STUCK]}
          standing={{ kind: "waiting" }}
        />
      </Beat>
    </>
  );
}

const NODE_QUESTION = "What kind of Node.js service do you want?";
const NODE_OPTIONS = ["Just Node.js", "Node.js + PostgreSQL", "NestJS + PostgreSQL"];

function Moment15() {
  return (
    <>
      <Beat caption="Hana R1 1/q/1 · “can you add nodejs”, the question waiting">
        <QuestionAskCard
          askId="hana-q1"
          mateName="Hana"
          onAnswer={NOTHING}
          options={NODE_OPTIONS}
          questions={[NODE_QUESTION]}
          standing={{ kind: "waiting" }}
        />
      </Beat>
      <Beat caption="Answered: Hana's answer follows it">
        <QuestionAskCard
          askId="hana-q1-answered"
          mateName="Hana"
          options={NODE_OPTIONS}
          questions={[NODE_QUESTION]}
          standing={{ kind: "answered", answer: "Node.js + PostgreSQL", by: null }}
        />
      </Beat>
      <Beat caption="Chief R8 8/q/1 · two questions, the run stopped, no answer">
        <QuestionAskCard
          askId="chief-q1"
          mateName="Chief"
          options={[]}
          questions={["Which domain should Beviro production use?", "[…]"]}
          standing={{ kind: "unanswered" }}
        />
      </Beat>
      <Beat caption="The same two questions while they waited">
        <QuestionAskCard
          askId="chief-q1-waiting"
          mateName="Chief"
          onAnswer={NOTHING}
          options={[]}
          questions={["Which domain should Beviro production use?", "[…]"]}
          standing={{ kind: "waiting" }}
        />
      </Beat>
    </>
  );
}

// ── 16: a question answered elsewhere ──────────────────────────────────────────────────────

const RAYA_TASK: MateTaskSource = { kind: "board", putBy: "u-ales", title: "Ask check" };
const BLUE = { id: "m-blue", from: "reply", author: "Ales Rechtorik", text: "Blue" } as const;

function Moment16() {
  return (
    <>
      <Beat caption="Raya tasks R13 13/i/3 · “QUESTION: Which colour do you prefer, red or blue?”">
        <TaskQuestionView
          board={{ groupId: "tea-shop", taskId: "task-ask-check" }}
          mateName="Raya"
          question="Which colour do you prefer, red or blue?"
          status="waiting"
        />
      </Beat>
      <Beat caption="R14 14/i/1 · answered on the Board's panel: the question is told, the answer said where">
        <div className="grid gap-3">
          <TaskQuestionView
            mateName="Raya"
            question="Which colour do you prefer, red or blue?"
            status="answered"
          />
          <MateTaskMessageRowView
            board={{ groupId: "tea-shop", taskId: "task-ask-check" }}
            message={BLUE}
            origin={taskMessageOrigin(BLUE, RAYA_TASK, ["Ales Rechtorik"])}
          />
        </div>
      </Beat>
    </>
  );
}

// ── 14: a Board plan and a Board put ───────────────────────────────────────────────────────

const NOW = Date.parse("2026-11-27T18:30:00.000Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const OPEN_ASK = {
  state: "open" as const,
  put: { kind: "idle" as const },
  refusal: null,
  by: null,
  at: null,
};

const boardTask = (patch: Partial<HqAppTask>): HqAppTask => ({
  id: "t-relative",
  title: "",
  label: "a conversation",
  url: null,
  state: "queued",
  mate: null,
  position: 1,
  requestedBy: null,
  createdAt: ago(3),
  startedAt: null,
  endedAt: null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: null,
  pullRequest: null,
  link: null,
  source: { kind: "board", putBy: "u-ales", title: patch.title ?? "" },
  brief: "",
  taker: null,
  ...patch,
});

/** The tasks as the card follows them, read from the whole Board, in the reader's words. */
function boardRows(records: ReadonlyArray<HqAppTask>): ReadonlyArray<BoardRow> {
  const lanes = boardOf(records, NOW, {
    viewerId: "u-ales",
    personName: () => "Aleš",
    mateName: () => undefined,
  }).lanes;
  const all = Object.values(lanes).flat();
  return records.flatMap((record) => all.filter((row) => row.id === record.id));
}

const RELATIVE_TITLE =
  "Guestbook: show each entry's date as a short relative time, with the full date on hover";
const RELATIVE_BRIEF =
  'What to change\nOn the guestbook page, each entry shows its time beside the author\'s name as a full UTC timestamp, for example "2026-11-27 11:01:23 UTC". Show it as a short relative time instead […]\n\nWhere\n- Repository appdev (Node.js + Express + TypeScript, PostgreSQL), file src/app.ts. […]';

function BoardPut({ put }: { readonly put: boolean }) {
  const record = boardTask({ title: RELATIVE_TITLE, brief: RELATIVE_BRIEF });
  const row = put ? boardRows([record])[0] : undefined;
  const state: AskState = put
    ? boardAskState({ ...OPEN_ASK, state: "put", task: row ?? null })
    : boardAskState(OPEN_ASK);
  return (
    <BoardAskCardView
      appName="crewtestr"
      brief={RELATIVE_BRIEF}
      editable={!put}
      mateName="Opal"
      onBrief={NOTHING}
      onNotNow={NOTHING}
      onPut={NOTHING}
      onTitle={NOTHING}
      ready
      requestId={put ? "board-put" : "board-waiting"}
      state={state}
      task={
        row === undefined ? null : { row, face: undefined, question: null, onOpenChange: NOTHING }
      }
      title={RELATIVE_TITLE}
    />
  );
}

const CAFFEINE = [
  { key: "caffeine-data", title: "Store each tea's caffeine level with the tea's data", needs: [] },
  {
    key: "caffeine-badge",
    title: "Show a caffeine badge on each tea card",
    needs: ["caffeine-data"],
  },
  {
    key: "caffeine-filter",
    title: "Add a Low caffeine filter beside Hide sold out",
    needs: ["caffeine-data"],
  },
];
const CAFFEINE_KEYS = CAFFEINE.map((task) => task.key);
const CAFFEINE_BRIEF =
  "The Tea Shop (Node.js with Express, the repository of the appdev service) keeps its teas in PostgreSQL. […]";

function BoardPlan({ put }: { readonly put: boolean }) {
  const records = CAFFEINE.map((task, at) =>
    boardTask({
      id: `t-${task.key}`,
      title: task.title,
      brief: CAFFEINE_BRIEF,
      state: at === 0 ? "queued" : "held",
      position: at + 1,
      needs: at === 0 ? [] : [{ taskId: "t-caffeine-data", state: "waiting" }],
    }),
  );
  const rows = put ? boardRows(records) : null;
  const state: AskState = put
    ? boardPlanState({ ...OPEN_ASK, state: "put", tasks: rows ?? [] })
    : boardPlanState({ ...OPEN_ASK, tasks: [] });
  return (
    <BoardPlanCardView
      appName="Tea Shop"
      editable={!put}
      mateName="Mira"
      onBrief={NOTHING}
      onNotNow={NOTHING}
      onPut={NOTHING}
      onTitle={NOTHING}
      put={put}
      ready
      requestId={put ? "plan-put" : "plan-waiting"}
      state={state}
      tasks={CAFFEINE.map((task, at) => {
        const row = rows?.[at];
        return {
          key: task.key,
          title: task.title,
          brief: CAFFEINE_BRIEF,
          after: planNeedsWords(task.needs, CAFFEINE_KEYS),
          task:
            row === undefined
              ? null
              : { row, face: undefined, question: null, onOpenChange: NOTHING },
        };
      })}
    />
  );
}

function Moment14() {
  return (
    <>
      <Beat caption="Mira R13 13/q/1 · a plan of three caffeine tasks, waiting">
        <BoardPlan put={false} />
      </Beat>
      <Beat caption="Put: Mira's wake R14 answers below it">
        <BoardPlan put />
      </Beat>
      <Beat caption="Opal R14 14/q/1 · one task for the Board, waiting">
        <BoardPut put={false} />
      </Beat>
      <Beat caption="On the Board: Opal's wake R15 answers below it">
        <BoardPut put />
      </Beat>
    </>
  );
}

const MOMENTS: Readonly<
  Record<string, { readonly title: string; readonly line: string; readonly view: () => ReactNode }>
> = {
  m20: {
    title: "20 · A Board task taken into a conversation, built by the crew",
    line: "Opal d487a1c9 R1–R2; Mira 848d14b4 R1",
    view: Moment20,
  },
  m12: {
    title: "12 · Two vault asks, two wakes, two answers",
    line: "Flo c1602c76 R4–R6",
    view: Moment12,
  },
  m13: {
    title: "13 · A mirror ask and the drift it uncovers",
    line: "Jago 2150a909 R6–R7",
    view: Moment13,
  },
  m7: {
    title: "7 · A crew lead that only holds",
    line: "crew-main-ines-1 R5–R17, as Opal's conversation keeps the run",
    view: Moment7,
  },
  m8: {
    title: "8 · A crewmate that fails four times in two minutes",
    line: "crew-main-mira-1 R13–R16, as Opal's conversation keeps the run",
    view: Moment8,
  },
  m11: {
    title: "11 · A setup run stuck for days on one question",
    line: "Dax cade56ae R1–R2",
    view: Moment11,
  },
  m14: {
    title: "14 · A Board plan and a Board put",
    line: "Mira 6ed5665e R13–R14; Opal f02f4a0b R14–R15",
    view: Moment14,
  },
  m15: {
    title: "15 · A question answered with options, or not at all",
    line: "Hana R1; Chief R8–R9",
    view: Moment15,
  },
  m16: {
    title: "16 · A question answered elsewhere (the Board's thread)",
    line: "Raya tasks R13–R14",
    view: Moment16,
  },
  m6: {
    title: "6 · A crew: proposed, run, held, reported",
    line: "Opal f02f4a0b R4–R6, lead crew-main-ines-1 R1–R3, builder crew-main-theo-1 R1",
    view: Moment6,
  },
};

function Harness() {
  const id = params.get("state") ?? "m20";
  const moment = MOMENTS[id] ?? MOMENTS.m20!;
  const View = moment.view;
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <div className="shrink-0 border-e border-border bg-sidebar" style={{ width: MENU }} />
      <div className="min-w-0 flex-1 px-5 py-8">
        <div className="mx-auto grid w-full max-w-3xl gap-8" data-harness-moment={id}>
          <header className="grid gap-1">
            <h1 className="font-medium text-title">{moment.title}</h1>
            <p className="text-caption text-muted-foreground">{moment.line}</p>
          </header>
          <View />
        </div>
      </div>
    </div>
  );
}

// The links the task's surfaces draw (to its Board) need a router; nothing here navigates.
const router = createRouter({
  routeTree: createRootRoute({ component: Harness }),
  history: createMemoryHistory({ initialEntries: ["/"] }),
});

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}
