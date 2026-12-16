/**
 * Switching between Mates' conversations, as the conversation pane does it:
 * at once, the next conversation's own list from the press. Five Mates with conversations of their own, two of them at work —
 * Iris on a run the person started the day after a message whose own run
 * never came; a first open that waits on the server; a Mate opened before
 * that paints from what the app remembers; and a run the person opened
 * folding as they leave (the card's own fold, K7). A live Mate streams its
 * answer from the page's load, so a return to it meets rows changing under
 * it. A finished run that only ran commands leaves its card holding its line
 * alone; Nova's second-to-last deployed to stage, and its result is a row
 * under its line.
 *
 * Served by the dev server at `/design-switch.html` (`?theme=dark`,
 * `?latency=<ms>` for the first open's wait, `?stream=<ms>` for how often the
 * live Mate's answer grows, `?line=1` to head the pane with the conversation
 * line — Fen and a crew of three, each chat one of the four — so a press on
 * a face swaps the conversation as the line moves, `?first=<ms>` for a live
 * Mate that has done nothing yet, `?deploy=<from>,<to>` for a deploy running
 * alongside its run, and `?end=<ms>` for its run's end). `?earlier=1` opens Nova on
 * its newest turns alone, an approval asked in an earlier turn kept above them, and *Load
 * earlier turns* where those turns go (`?earlier=kept`: asked in a turn of its own).
 * `?ask=<ms>` brings the Mate's question with choices into the composer's top
 * (`HarnessAskFooter`).
 * `window.__switchHarness
 * .switchTo("juno")` switches from a script, so a per-frame sampler can watch
 * a switch it started itself, `.say("mira", text)` lands a message at a
 * conversation's end, `.probeFollow("nova")` measures what a person
 * reading it meets as messages land, `.send(key)` and `.probeSend(key)` send
 * at a conversation's end (`?send=1`) and measure it — sent to a live Mate, the message waits
 * as a line of its run's card until `.endRun()` (or `?end=`) ends that run with its answer, then
 * its own run starts — and `.follows()` says
 * whether the shown conversation follows its end. `?work=1` leaves a change in Nova's last turn
 * but one; `.workTo(step)` and `.probeWork()` walk its card through its states (`probeWork`);
 * `&aim=1` aims the composer at it, as its card's "Ask Nova to change it" does; `&changing=1` has
 * Nova at work on it again in its last turn, on the person's feedback aimed at it from its card,
 * before it pushes anything, and its run's end (`?end=`, `.endRun()`) pushes to it; `&free=1` has
 * Nova at work in its last turn on a free message no Draft is named in, its Draft open beside it
 * and its copy bound to nothing; `&bound=1` with it has the conversation's copy still bound to the
 * Draft after the hand-over, so the person's free feedback leaves it waiting while Nova works.
 *
 * Fixtures only. Nothing here ships — `design-switch.html` is not
 * `index.html`, and no route imports this module.
 */
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import {
  StrictMode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  accountReadsAtom,
  mateEngineHostAtom,
  MENU_LOADING,
  type EngineRunCard,
  type MateEngineHost,
  NOT_READ_HQ,
  shownHqMenuNavigationAtom,
  shownHqNavigationAtom,
} from "@t3tools/client-runtime/data";
import { engineRun, ORG } from "@t3tools/client-runtime/data/fixtures";
import type { LegendListRef } from "@legendapp/list/react";
import {
  ApprovalRequestId,
  EnvironmentId,
  MessageId,
  TurnId,
  type RunRecord,
} from "@t3tools/contracts";
import type { CandidateRow } from "@t3tools/client-runtime/zerops/projections";
import type { ZeropsOperationPullRequest } from "@t3tools/client-runtime/zerops/model";
import type { HqWork } from "@t3tools/shared/hqWork";
import type { ProcessMate } from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  menuStandingLiterals,
  navigationOfOverviewLiteral,
  changeDetailLiteral,
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { MateTintId } from "@t3tools/shared/brand";
import { Atom, AtomRegistry } from "effect/reactivity";

import { emptyAgentPanelModel } from "@t3tools/client-runtime/state/subagentRuntime";
import { nextTimelineFollow } from "@t3tools/client-runtime/zerops/timelineFollow";
import { crewPendingNotice } from "@t3tools/client-runtime/zerops/crew/phrases";
import { Button } from "~/components/ui/button";
import { SidebarContent, SidebarProvider } from "~/components/ui/sidebar";
import { SidebarZeropsTree, type SidebarProjectFlow } from "~/components/zerops/SidebarZeropsTree";
import { AppBarView } from "~/components/chat/appBar/AppBar";
import { deriveDock } from "~/components/chat/conversationDock.logic";
import { KeptTimelines } from "~/components/chat/KeptTimelines";
import type { ConversationNotice } from "~/components/chat/ConversationRows";
import { crewNextConversationNotice } from "~/components/chat/conversationNotices";
import type { MessagesTimeline } from "~/components/chat/MessagesTimeline";
import { HandedResultFactsContext } from "~/components/chat/runResultFacts";
import { ComposerAim } from "~/components/chat/ComposerAim";
import type { ResultFacts } from "~/components/chat/runResult.logic";
import { handedChanges } from "./handed-work.fixtures";
import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import { readTimelinePosition } from "~/components/chat/timelineScrollAnchoring";
import type { TimelineEntry } from "~/session-logic";
import { RegistryContext } from "@effect/atom-react";
import { ComposerAskArrival } from "~/components/chat/ComposerAsk";
import { ComposerPendingUserInputPanel } from "~/components/chat/ComposerPendingUserInputPanel";
import { MateFace } from "~/components/zerops/primitives";
import { roomOverEnd, useComposerOverlayInsets } from "~/components/useComposerOverlayInsets";
import { emptyInventoryRegistry } from "./harnessKit";
import type { AppRouter } from "~/router";
import { AccountDataContext, type AccountData } from "~/zerops/accountData";
import { AccountOperationsContext, type AccountOperations } from "~/zerops/accountOperations";
import { menuTreeAtom } from "~/zerops/menuRows";
import { ZeropsSessionContext } from "~/zerops/sessionContext";
import type { ZeropsSessionValue } from "~/zerops/ZeropsSessionProvider";
import "../index.css";
import { harnessAppBar } from "./app-bar.fixtures";
import { harnessAppearance, harnessFramed } from "./harnessPage";

const params = new URLSearchParams(location.search);
const LATENCY_MS = Number(params.get("latency") ?? 320);
/** Head the pane with the conversation line: Fen's own chat, then its crew's. */
const LINE = params.get("line") === "1";
/** Nova's last turn but one leaves a change whose card walks through its states (`probeWork`). */
const WORK = params.get("work") === "1";
/** The composer aimed at the walk's change (`ComposerAim`). */
const AIM = WORK && params.get("aim") === "1";
/** Nova at work on the walk's change in its last turn, aimed at it: its card's Mate changing it. */
const CHANGING = WORK && params.get("changing") === "1";
/** Nova at work in its last turn on a free message: its head names no Draft, the card keeps Accept. */
const FREE = WORK && !CHANGING && params.get("free") === "1";
/** With `&free=1`, Nova's copy still bound to the Draft: its card waits while Nova works. */
const BOUND = FREE && params.get("bound") === "1";
const ENVIRONMENT = EnvironmentId.make("environment-harness");
const BASE = Date.parse("2026-09-29T07:00:00.000Z");
const at = (minute: number, second = 0) =>
  new Date(BASE + minute * 60_000 + second * 1000).toISOString();

/** The harness's application: its Drafts are numbered in it. */
const HARNESS_APP = "application-harness";
/** The change Nova's turn leaves. */
const WORK_PULL: ZeropsOperationPullRequest = { number: 2 };
/** The walk's change, as a run names the Draft it works on. */
const WORK_DRAFT = { appId: HARNESS_APP, number: WORK_PULL.number };
/** `&changing=1`: the person's feedback on Nova's Draft, aimed at it from its card. */
const FEEDBACK = "The list flickers as it loads: keep the rows' height while they come in.";
/** `&free=1`: a message about something else, aimed at nothing. */
const FREE_ASK =
  "The empty states on the board are poorly done, put it on the Board as its own task.";
/** `&bound=1`: feedback typed freely after the hand-over, aimed at nothing. */
const BOUND_ASK = "The status page should also say when it was built.";

const ASKS = [
  "Add a /status page that shows the API's version and how long it has been up.",
  "The build fails on the stage service since this morning. Can you look?",
  "Rename the orders table's `total` column to `amount_cents` and keep the old reads working.",
  "Make the login form remember the last email, and show a clear error when the password is wrong.",
  "Why is the product list slow on the first load? Measure it before changing anything.",
  "Deploy what we have to stage and check the checkout in the browser.",
  "Write tests for the price rounding, the ones we talked about yesterday.",
  "Add pagination to the admin's order list, 50 per page.",
];

const NOTES = [
  "Checking how the API reports its version first.",
  "The build log points at a type error in the session module.",
  "Found the query: it reads every product with its images in one go.",
  "The migration runs clean on a copy of the stage database.",
];

const ANSWERS = [
  "The **/status** page is live on stage. It reads the version from the build and the uptime from the process:\n\n- `GET /status` answers `{ version, uptimeSeconds }`\n- the page refreshes every 10 seconds\n- nothing else changed\n\n```ts\nexport function status() {\n  return { version: BUILD_VERSION, uptimeSeconds: Math.round(process.uptime()) };\n}\n```",
  "The build failed on a type error in `session.ts`: a field the new client sends was optional on one side and required on the other. I made it optional on both, the build passes and stage runs the fix.",
  "Done. The column is `amount_cents` now, a view keeps `total` readable for the reports that still use it, and the migration is reversible.\n\n1. `20260929_rename_total.sql` renames the column\n2. the view `orders_legacy` maps it back\n3. the API writes the new name only",
  "The form remembers the last email in local storage and says **Wrong password** under the field when the API answers 401. I checked both in the browser at phone and laptop width.",
  "The first load takes 2.4 s because the list asks for every product with all its images. Paged to 24 with the first image only, it takes 310 ms. I left the change on a branch for you to review before it goes anywhere.",
  "Stage runs the new build. The checkout goes through with the test card, and the order shows up in the admin.",
  "Seven tests cover the rounding now: halves, negative amounts, three currencies and the totals of a basket. They all pass.",
  "The admin's order list pages by 50 now, with the page in the address so a reload keeps it.",
];

const COMMANDS = [
  "pnpm build",
  "pnpm test --filter api",
  "git status --short",
  "pnpm lint",
  "curl -s localhost:3000/status",
  "pnpm db:migrate --dry-run",
];

/** A deploy to stage that went through: the run's result is the service it left running. */
function deployedToStage(
  id: string,
  turnId: TurnId,
  when: string,
  pullRequest?: ZeropsOperationPullRequest,
): TimelineEntry {
  return {
    id,
    kind: "operation",
    createdAt: when,
    operation: {
      key: `op:${id}`,
      kind: "deploy",
      phase: "done",
      anchorAt: when,
      anchorActivityId: `activity-${id}`,
      settledAt: when,
      turnId,
      subject: "stage",
      kicker: "Deploy · stage",
      voice: "Deploying to stage",
      voiceSource: "mate",
      statusWord: "Deployed",
      steps: [],
      links: [],
      callIds: [`call-${id}`],
      target: { hostname: "stage" },
      hasResult: true,
      ...(pullRequest === undefined ? {} : { pullRequest }),
    },
  };
}

function turnEntries(thread: string, turn: number, calls: number): TimelineEntry[] {
  const minute = turn * 11;
  const turnId = TurnId.make(`${thread}-turn-${turn}`);
  const entries: TimelineEntry[] = [
    {
      id: `${thread}-ask-${turn}`,
      kind: "message",
      createdAt: at(minute),
      message: {
        id: MessageId.make(`${thread}-ask-${turn}`),
        role: "user",
        text: ASKS[(turn + thread.length) % ASKS.length]!,
        turnId: null,
        createdAt: at(minute),
        updatedAt: at(minute),
        streaming: false,
      },
    },
  ];
  for (let call = 0; call < calls; call += 1) {
    const second = 4 + call * 9;
    if (call === 2) {
      const note = `${thread}-note-${turn}`;
      entries.push({
        id: note,
        kind: "message",
        createdAt: at(minute, second - 2),
        message: {
          id: MessageId.make(note),
          role: "assistant",
          text: NOTES[(turn + call) % NOTES.length]!,
          turnId,
          createdAt: at(minute, second - 2),
          updatedAt: at(minute, second - 2),
          streaming: false,
        },
      });
    }
    const id = `${thread}-call-${turn}-${call}`;
    entries.push({
      id,
      kind: "work",
      createdAt: at(minute, second),
      entry: {
        id,
        createdAt: at(minute, second),
        turnId,
        toolCallId: `call-${id}`,
        label: "Run command",
        tone: "tool",
        itemType: "command_execution",
        command: COMMANDS[(turn * 3 + call) % COMMANDS.length]!,
        toolLifecycleStatus: "completed",
      },
    });
  }
  if (thread === "nova" && turn === 12) {
    entries.push(
      deployedToStage(
        `${thread}-deploy-${turn}`,
        turnId,
        at(minute, 6 + calls * 9),
        WORK ? WORK_PULL : undefined,
      ),
    );
  }
  const answer = `${thread}-answer-${turn}`;
  const answerAt = at(minute, 8 + calls * 9);
  entries.push({
    id: answer,
    kind: "message",
    createdAt: answerAt,
    message: {
      id: MessageId.make(answer),
      role: "assistant",
      text: ANSWERS[(turn * 5 + thread.length) % ANSWERS.length]!,
      turnId,
      createdAt: answerAt,
      updatedAt: answerAt,
      streaming: false,
    },
  });
  return entries;
}

interface HarnessThread {
  readonly key: string;
  readonly name: string;
  readonly turns: number;
  /** Its Mate at work on the last turn: a call still running, the clock going. */
  readonly live?: boolean;
  /** Calls in its last run, taller than the pane: somewhere to read inside a run. */
  readonly lastCalls?: number;
  /**
   * Its last run is one the person started after a message whose own run
   * never came — a Stop before it began, then a restart — and it thinks
   * (Juno, 2026-09-30: its clock counted from the message the day before).
   */
  readonly unreached?: boolean;
}

const THREADS: ReadonlyArray<HarnessThread> = [
  // With `?work=1` its last turn is short, so the change's card stands in view over it.
  { key: "nova", name: "Nova", turns: 14, lastCalls: WORK ? 2 : 18, live: CHANGING || FREE },
  { key: "juno", name: "Juno", turns: 9 },
  { key: "fen", name: "Fen", turns: 3 },
  { key: "mira", name: "Mira", turns: 5, live: true },
  { key: "iris", name: "Iris", turns: 3, live: true, unreached: true },
];

const LIVE_STARTED = Date.now() - 95_000;
const liveAt = (second: number) => new Date(LIVE_STARTED + second * 1000).toISOString();

function personSaid(id: string, createdAt: string, text: string): TimelineEntry {
  return {
    id,
    kind: "message",
    createdAt,
    message: {
      id: MessageId.make(id),
      role: "user",
      text,
      turnId: null,
      createdAt,
      updatedAt: createdAt,
      streaming: false,
    },
  };
}

/**
 * The conversation of a Mate whose last message but one never got a run: the
 * person's message 17 h 40 m before the run going now, and that run's first
 * thought still streaming. Built once, so the list meets the same rows.
 */
const unreachedConversations = new Map<string, TimelineEntry[]>();
function unreachedConversationOf(thread: HarnessThread): TimelineEntry[] {
  const known = unreachedConversations.get(thread.key);
  if (known) return known;
  const last = thread.turns - 1;
  const thought = `${thread.key}-thought-${last}`;
  const entries: TimelineEntry[] = [
    ...Array.from({ length: last }, (_, turn) =>
      turnEntries(thread.key, turn, 3 + ((turn * 7) % 6)),
    ).flat(),
    personSaid(
      `${thread.key}-ask-unreached`,
      new Date(LIVE_STARTED - (17 * 60 + 40) * 60_000).toISOString(),
      "Is the cache warmed on deploy?",
    ),
    personSaid(`${thread.key}-ask-${last}`, liveAt(0), ASKS[last % ASKS.length]!),
    {
      id: thought,
      kind: "message",
      createdAt: liveAt(3),
      message: {
        id: MessageId.make(thought),
        role: "reasoning",
        text: "Reading how the setup files list the services before answering.",
        turnId: TurnId.make(`${thread.key}-turn-${last}`),
        createdAt: liveAt(3),
        updatedAt: liveAt(3),
        streaming: true,
      },
    },
  ];
  unreachedConversations.set(thread.key, entries);
  return entries;
}

/**
 * The live run streams from the page's load, shown or not: its answer grows
 * every 50 ms and a call lands every second, so its rows change under a
 * return to it.
 */
const STREAM_EVERY_MS = Number(params.get("stream") ?? 50);
const STREAM_STARTED = Date.now();
/**
 * `?end=<ms>`: the live run settles that long after the page loads — its
 * answer done, its turn completed — so its card's fold at the end can be
 * watched and sampled in the real list.
 */
const END_MS = Number(params.get("end") ?? 0);
/**
 * `?first=<ms>`: the live run has done nothing yet — its Mate thinks, and its
 * card holds its line alone — until its first call lands that long after the
 * page loads; then a call lands every second, its answer on its way.
 */
const FIRST_MS = Number(params.get("first") ?? 0);
/**
 * `?deploy=<from>,<to>`: a deploy to stage runs alongside the live run from
 * <from> ms after the page loads, its bar under the live line, and is done at
 * <to> — its bar leaves, as a finished one does.
 */
const DEPLOY_MS = params.get("deploy")?.split(",").map(Number) ?? null;
/**
 * `?landed=<ms>`: the first shown conversation's project flow (`?thread=<key>`, Nova by default) —
 * HQ's word on its changes, read apart from the conversation — is read that long after the page
 * loads, and says one of its changes landed: its row joins the conversation's end
 * (`?landedAt=mid`: amid its history, above what is in view); `?landed=never`: it is never read.
 * `?anchor=1`: a first send — that conversation holds only the person's last message and what
 * came after it, and the list keeps the message near its top.
 * `window.__switchHarness.frames` holds one sample per frame for the first four seconds: the
 * list's scroll, the landed row's top and height, the last message's top, and whether the
 * conversation was seen yet.
 */
const LANDED_PARAM = params.get("landed");
const LANDED_MS =
  LANDED_PARAM === null ? null : LANDED_PARAM === "never" ? Infinity : Number(LANDED_PARAM);
const FLOW_THREAD = params.get("thread") ?? "nova";
const EARLIER = params.get("earlier") === "1" || params.get("earlier") === "kept";
/**
 * `?earlier=kept`: as `?earlier=1`, the approval asked in a turn the Mate was woken to, with no
 * message of the person's: its row is the same row once its turn loads, far above.
 */
const KEPT_OWN_TURN = params.get("earlier") === "kept";
/**
 * `?earlier=tall`: Nova's conversation is long answers of very uneven height (a few hundred to two
 * thousand px, as answers with code and lists are), a day apart every few turns; it opens on its
 * newest turns, and each *Load earlier turns* brings a page more, after the server's wait — rows
 * far from the list's estimate, measured only as they draw.
 */
const TALL = params.get("earlier") === "tall" || params.get("earlier") === "settle";
/**
 * `?earlier=settle`: as `tall`, with pages of ten turns (several thousand px each), four approvals
 * asked in earlier turns and still open kept above the loaded turns, under *Load earlier turns*
 * (the source says nothing of where the loaded turns begin), and answers whose lists and code
 * settle a few hundred ms after their row is drawn, as rows with pictures and cards do: the
 * list measures them late and far from its estimate.
 */
const SETTLE = params.get("earlier") === "settle";
const TALL_TURNS = SETTLE ? 50 : 30;
const TALL_PAGE = SETTLE ? 10 : 6;
/** `?earlier=settle`: the earlier turns whose approvals are kept above the loaded ones. */
const SETTLE_KEPT_TURNS = SETTLE ? [31, 33, 36, 38] : [];
function settleKeptEntry(turn: number): TimelineEntry {
  const id = `nova-approval-${turn}`;
  return {
    id,
    kind: "work",
    createdAt: tallAt(turn, 30),
    entry: {
      id,
      createdAt: tallAt(turn, 30),
      // Asked in a turn the Mate was woken to: its row is the same row once its turn loads.
      turnId: TurnId.make(`nova-turn-woken-${turn}`),
      label: "Approval requested",
      tone: "info",
      sourceActivityKind: "approval.requested",
      requestKind: "command",
      detail: `npm run db:migrate -- --step ${turn}`,
    },
  };
}
/**
 * `?earlier=settle`: what a turn said before its answer. The first turn of the loaded ones is read
 * without it, as a run read in part is, and gets it when the earlier turns come: a long row joins
 * that turn under its first message.
 */
function settleRanEntry(turn: number): TimelineEntry {
  const id = `nova-ran-${turn}`;
  return {
    id,
    kind: "message",
    createdAt: tallAt(turn, 20),
    message: {
      id: MessageId.make(id),
      role: "assistant",
      text: Array.from({ length: 12 }, (_, k) => `${k + 1}. ${TALL_LINE}`).join("\n\n"),
      turnId: TurnId.make(`nova-turn-${turn}`),
      createdAt: tallAt(turn, 20),
      updatedAt: tallAt(turn, 20),
      streaming: false,
    },
  };
}
if (SETTLE) {
  // A message row's later list items stand out of the flow for 250 ms after the row is first
  // drawn, its code for 450 ms; a row drawn again later is drawn settled.
  const style = document.createElement("style");
  document.head.append(style);
  // `&settleMs=<a>,<b>,<c>`: when the items past the third, past the seventh and the code come, in
  // ms, or `frame`: in the frame after the one that first drew the row.
  const [items = "250", more = "250", code = "450"] = (params.get("settleMs") ?? "").split(",");
  const parts = [
    ["li:nth-child(n + 4)", items],
    ["li:nth-child(n + 8)", more],
    ["pre", code],
  ] as const;
  const unsettled = new Map<string, Set<string>>();
  const seen = new Set<string>();
  const draw = () => {
    style.textContent = [...unsettled]
      .flatMap(([id, parts]) =>
        [...parts].map((part) => `[data-timeline-row-id="${CSS.escape(id)}"] ${part}`),
      )
      .map((selector) => `${selector} { display: none; }`)
      .join("\n");
  };
  const settleLater = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    unsettled.set(id, new Set(parts.map(([part]) => part)));
    for (const [part, when] of parts) {
      const settle = () => {
        const left = unsettled.get(id);
        left?.delete(part);
        if (left?.size === 0) unsettled.delete(id);
        draw();
      };
      if (when === "frame") requestAnimationFrame(() => requestAnimationFrame(settle));
      else setTimeout(settle, Number(when));
    }
  };
  new MutationObserver(() => {
    const before = unsettled.size;
    for (const row of document.querySelectorAll<HTMLElement>(
      '[data-timeline-row-kind="message"][data-timeline-row-id]',
    ))
      settleLater(row.dataset.timelineRowId ?? "");
    if (unsettled.size !== before) draw();
  }).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-timeline-row-id"],
  });
}
const tallAt = (turn: number, second = 0) => at(turn * 300, second);
const TALL_LINE =
  "The handler reads the order, checks the stock it reserves and writes the payment intent in one transaction, so a retry after a timeout finds the same intent instead of charging twice.";
function tallTurnEntries(turn: number): TimelineEntry[] {
  const turnId = TurnId.make(`nova-turn-${turn}`);
  const paragraphs = 1 + ((turn * 7) % 13);
  const code = turn % 3 === 0 ? (turn * 5) % 40 : 0;
  const text = [
    ...Array.from({ length: paragraphs }, (_, k) => `${k + 1}. ${TALL_LINE}`),
    ...(code > 0
      ? [
          "```ts",
          ...Array.from({ length: code }, (_, k) => `const step${k} = await read(${k});`),
          "```",
        ]
      : []),
  ].join("\n\n");
  const ask = `nova-ask-${turn}`;
  const answer = `nova-answer-${turn}`;
  return [
    {
      id: ask,
      kind: "message",
      createdAt: tallAt(turn),
      message: {
        id: MessageId.make(ask),
        role: "user",
        text: ASKS[turn % ASKS.length]!,
        turnId: null,
        createdAt: tallAt(turn),
        updatedAt: tallAt(turn),
        streaming: false,
      },
    },
    {
      id: answer,
      kind: "message",
      createdAt: tallAt(turn, 40),
      message: {
        id: MessageId.make(answer),
        role: "assistant",
        text,
        turnId,
        createdAt: tallAt(turn, 40),
        updatedAt: tallAt(turn, 40),
        streaming: false,
      },
    },
  ];
}
/** The first turn shown after `pages` pages of earlier turns were loaded. */
const tallFrom = (pages: number) => Math.max(0, TALL_TURNS - TALL_PAGE * (pages + 1));
/** Where Nova's loaded turns begin with `?earlier=1`: its tenth turn on. */
const EARLIER_FROM = at(9 * 11);
/** An approval Nova asked in its third turn and nobody gave, kept above the turns loaded. */
const KEPT_APPROVAL: TimelineEntry = {
  id: "nova-approval-2",
  kind: "work",
  createdAt: at(2 * 11, 30),
  entry: {
    id: "nova-approval-2",
    createdAt: at(2 * 11, 30),
    turnId: TurnId.make(KEPT_OWN_TURN ? "nova-turn-woken" : "nova-turn-2"),
    label: "Approval requested",
    tone: "info",
    sourceActivityKind: "approval.requested",
    requestKind: "command",
    detail: "npm run db:migrate",
  },
};
const ANCHORED = params.get("anchor") === "1";
const LANDED_MID = params.get("landedAt") === "mid";
const LANDED_ID = `${FLOW_THREAD}-landed`;
const LANDED_ROW = `[data-timeline-row-id="event:${LANDED_ID}"]`;
const novaLanding = (createdAt: string): TimelineEntry => ({
  id: LANDED_ID,
  kind: "change-notice",
  createdAt,
  event: {
    key: `landed:${LANDED_ID}`,
    phraseKey: "merged",
    changeRef: {
      appId: HARNESS_APP,
      number: 42,
      title: "Show HQ's sign-in in the landing's card",
    },
    at: createdAt,
  },
});

/** Whether the flow is read yet (`?landed=`); read from the start without it. */
function useFlowRead(): boolean {
  const [read, setRead] = useState(() => LANDED_MS === null || performance.now() >= LANDED_MS);
  useEffect(() => {
    if (read || LANDED_MS === null || !Number.isFinite(LANDED_MS)) return;
    const timer = setTimeout(() => setRead(true), LANDED_MS - performance.now());
    return () => clearTimeout(timer);
  }, [read]);
  return read;
}

interface LandedFrame {
  readonly t: number;
  readonly scrollTop: number | null;
  readonly fromEnd: number | null;
  readonly rowTop: number | null;
  readonly rowHeight: number | null;
  readonly shownHeight: string | null;
  readonly lastMessageTop: number | null;
  readonly seen: boolean;
}
const landedFrames: LandedFrame[] = [];
if (LANDED_MS !== null) {
  const sample = () => {
    const list = document.querySelector<HTMLElement>(
      `[data-timeline-thread="${ENVIRONMENT}:${FLOW_THREAD}"] .timeline-legend-list`,
    );
    const row = document.querySelector<HTMLElement>(LANDED_ROW);
    const messageTops = [...(list?.querySelectorAll<HTMLElement>("[data-message-role]") ?? [])]
      .map((message) => message.getBoundingClientRect().top)
      .filter((top) => top < innerHeight);
    const content = document.querySelector<HTMLElement>("[data-conversation-content]");
    const box = row?.getBoundingClientRect();
    landedFrames.push({
      t: Math.round(performance.now()),
      scrollTop: list ? Math.round(list.scrollTop) : null,
      fromEnd: list ? Math.round(list.scrollHeight - list.scrollTop - list.clientHeight) : null,
      rowTop: box ? Math.round(box.top) : null,
      rowHeight: box ? Math.round(box.height * 10) / 10 : null,
      // What of the row shows: its room's height while that eases open, the row's own after.
      shownHeight: row?.parentElement?.style.height || null,
      lastMessageTop: messageTops.length > 0 ? Math.round(Math.max(...messageTops)) : null,
      seen:
        list !== null &&
        content?.getAttribute("data-opening-waits-whole") !== "held" &&
        list.closest("[data-timeline-placing]") === null,
    });
    if (performance.now() < 4000) requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
}
/** When the live runs end: `?end=` after the page loads, or `endRun()` at once. */
let liveEndAt: number | null = END_MS > 0 ? STREAM_STARTED + END_MS : null;
const runEnded = () => liveEndAt !== null && Date.now() >= liveEndAt;
const ENDED_EVENT = "switch-harness-ended";
const streamTick = () => Math.floor((Date.now() - STREAM_STARTED) / STREAM_EVERY_MS);
const STREAM_WORDS =
  "The checkout now asks the payment service once per basket instead of once per line, so a basket of twelve items makes one call where it made twelve. I kept the old path behind the flag for a day in case the service rejects batched requests under load, and wrote down what to watch in the logs before we remove it.".split(
    " ",
  );

/** The run still going: its ask, the calls it made, one running, its answer on its way. */
function liveTurnEntries(
  thread: string,
  turn: number,
  tick: number,
  ended: boolean,
): TimelineEntry[] {
  const turnId = TurnId.make(`${thread}-turn-${turn}`);
  const ask = `${thread}-ask-${turn}`;
  const since = tick * STREAM_EVERY_MS;
  const calls =
    FIRST_MS === 0
      ? 4 + Math.floor(tick / 20)
      : since < FIRST_MS
        ? 0
        : 1 + Math.floor((since - FIRST_MS) / 1000);
  return [
    {
      id: ask,
      kind: "message",
      createdAt: liveAt(0),
      message: {
        id: MessageId.make(ask),
        role: "user",
        text:
          thread !== "nova"
            ? ASKS[turn % ASKS.length]!
            : CHANGING
              ? FEEDBACK
              : FREE
                ? BOUND
                  ? BOUND_ASK
                  : FREE_ASK
                : ASKS[turn % ASKS.length]!,
        turnId: null,
        createdAt: liveAt(0),
        updatedAt: liveAt(0),
        streaming: false,
        // `&changing=1`: the person's feedback, aimed at the Draft from its card.
        ...(CHANGING && thread === "nova"
          ? { about: { kind: "change", appId: HARNESS_APP, number: WORK_PULL.number } }
          : {}),
      },
    },
    ...Array.from({ length: calls }, (_, call): TimelineEntry => {
      const id = `${thread}-call-${turn}-${call}`;
      return {
        id,
        kind: "work",
        createdAt: liveAt(5 + call * 20),
        entry: {
          id,
          createdAt: liveAt(5 + call * 20),
          turnId,
          toolCallId: `call-${id}`,
          label: "Run command",
          tone: "tool",
          itemType: "command_execution",
          command: COMMANDS[(turn + call) % COMMANDS.length]!,
          toolLifecycleStatus: "completed",
        },
      };
    }),
    ...(DEPLOY_MS !== null && since >= DEPLOY_MS[0]!
      ? [liveDeploy(thread, turn, turnId, since < DEPLOY_MS[1]! && !ended)]
      : []),
    // `&changing=1`: Nova's rework ends on a push to its Draft, as a turn that changed it does.
    ...(CHANGING && ended && thread === "nova"
      ? [deployedToStage(`${thread}-deploy-${turn}`, turnId, liveAt(60), WORK_PULL)]
      : []),
    ...(calls === 0 && !ended ? [] : [liveAnswer(thread, turn, turnId, tick, ended)]),
  ];
}

/** The deploy running alongside the live run (`?deploy=`), or done. */
function liveDeploy(thread: string, turn: number, turnId: TurnId, running: boolean): TimelineEntry {
  const id = `${thread}-deploy-${turn}`;
  return {
    id,
    kind: "operation",
    createdAt: liveAt(60),
    operation: {
      key: `op:${id}`,
      kind: "deploy",
      phase: running ? "running" : "done",
      anchorAt: liveAt(60),
      anchorActivityId: `activity-${id}`,
      ...(running ? {} : { settledAt: liveAt(90) }),
      turnId,
      subject: "stage",
      kicker: "Deploy · stage",
      voice: "Deploying to stage",
      voiceSource: "mate",
      statusWord: running ? "Deploying" : "Deployed",
      steps: [
        { id: "build", label: "Build", state: "done", stateLabel: "Done" },
        {
          id: "deploy",
          label: "Deploy",
          state: running ? "running" : "done",
          stateLabel: running ? "Running build commands from zerops.yml" : "Done",
        },
      ],
      links: [],
      callIds: [`call-${id}`],
      target: { hostname: "stage" },
      hasResult: !running,
    },
  };
}

/** The live run's answer, streaming until the run ends. */
function liveAnswer(
  thread: string,
  turn: number,
  turnId: TurnId,
  tick: number,
  ended: boolean,
): TimelineEntry {
  return {
    id: `${thread}-answer-${turn}`,
    kind: "message",
    createdAt: liveAt(95),
    message: {
      id: MessageId.make(`${thread}-answer-${turn}`),
      role: "assistant",
      text: Array.from(
        { length: 6 + tick },
        (_, word) => STREAM_WORDS[word % STREAM_WORDS.length],
      ).join(" "),
      turnId,
      createdAt: liveAt(95),
      updatedAt: liveAt(95),
      streaming: !ended,
    },
  };
}

/** A thread's conversation; the runs the person left fold to their Mate's words (K7). */
function conversationOf(thread: HarnessThread, tick: number, ended: boolean): TimelineEntry[] {
  if (thread.unreached) return unreachedConversationOf(thread);
  return Array.from({ length: thread.turns }, (_, turn) =>
    thread.live && turn === thread.turns - 1
      ? liveTurnEntries(thread.key, turn, tick, ended)
      : turnEntries(
          thread.key,
          turn,
          turn === thread.turns - 1 && thread.lastCalls !== undefined
            ? thread.lastCalls
            : 3 + ((turn * 7) % 6),
        ),
  ).flat();
}

function latestTurnOf(thread: HarnessThread, ended: boolean) {
  if (TALL && thread.key === FLOW_THREAD) {
    const last = TALL_TURNS - 1;
    return {
      turnId: TurnId.make(`nova-turn-${last}`),
      state: "completed" as const,
      startedAt: tallAt(last),
      completedAt: tallAt(last, 40),
    };
  }
  const last = thread.turns - 1;
  const turnId = TurnId.make(`${thread.key}-turn-${last}`);
  if (thread.live && ended) {
    return {
      turnId,
      state: "completed" as const,
      startedAt: liveAt(0),
      completedAt: new Date(liveEndAt ?? STREAM_STARTED).toISOString(),
    };
  }
  return thread.live
    ? { turnId, state: "running" as const, startedAt: liveAt(0), completedAt: null }
    : {
        turnId,
        state: "completed" as const,
        startedAt: at(last * 11),
        completedAt: at(last * 11, 90),
      };
}

type TimelineProps = ComponentProps<typeof MessagesTimeline>;

const threadKeyOf = (key: string) => `${ENVIRONMENT}:${key}`;

/**
 * `__switchHarness.say(key, text)`: a message from the Mate lands at the end of
 * a conversation, shown or not — what a person reading history above meets.
 */
const said = new Map<string, ReadonlyArray<TimelineEntry>>();
const SAID_EVENT = "switch-harness-said";
function say(key: string, text: string) {
  const earlier = said.get(key) ?? [];
  const id = `${key}-said-${earlier.length}`;
  const at = new Date().toISOString();
  said.set(key, [
    ...earlier,
    {
      id,
      kind: "message",
      createdAt: at,
      message: {
        id: MessageId.make(id),
        role: "assistant",
        text,
        turnId: null,
        createdAt: at,
        updatedAt: at,
        streaming: false,
      },
    },
  ]);
  window.dispatchEvent(new Event(SAID_EVENT));
}

/**
 * `?send=1`: Send at the end of the shown conversation, by the composer's Send or
 * `__switchHarness.send(key, text)`, as the app's data path delivers it to an engine Mate: the
 * person's message lands with the conversation at work in one draw (`useConversationSend`: the
 * local dispatch and the optimistic message); the server's copy of it comes back `?echo=<ms>`
 * later (120 by default) with its run queued, and the run starts `?accept=<ms>` after the send
 * (320 by default).
 */
const SENDS = params.get("send") === "1";
const ECHO_MS = Number(params.get("echo") ?? 120);
const ACCEPT_MS = Number(params.get("accept") ?? 320);
interface HarnessSend {
  readonly entry: TimelineEntry;
  readonly at: string;
  /** When the server started the run it opens; null until then. */
  readonly startedAt: string | null;
  /** The live run's card it was sent behind, waiting until that run ends; null sent at rest. */
  readonly behind: string | null;
}
const sends = new Map<string, HarnessSend>();
const SENT_EVENT = "switch-harness-sent";
/** A crewmate's changed job stands at the end through a send and its working card. */
const STANDING_NOTICE: ReadonlyArray<ConversationNotice> = [
  crewNextConversationNotice({
    retired: null,
    pending: crewPendingNotice({ brief: null, job: 2 }),
  })!,
];
const sentTurnOf = (key: string) => {
  const thread = THREADS.find((candidate) => candidate.key === key)!;
  return TurnId.make(`${thread.key}-turn-${thread.turns}`);
};
/** The card of a live Mate's run, at work until the live runs end, then answered. */
function liveCard(thread: HarnessThread): EngineRunCard {
  const turn = thread.turns - 1;
  const ended = runEnded();
  return {
    runs: [
      engineRun(thread.key, thread.turns, {
        id: `${thread.key}-turn-${turn}` as RunRecord["id"],
        queuedAt: LIVE_STARTED as RunRecord["queuedAt"],
        admittedAt: LIVE_STARTED as RunRecord["queuedAt"],
        startedAt: LIVE_STARTED as RunRecord["queuedAt"],
        ...(ended
          ? { endedAt: liveEndAt as RunRecord["queuedAt"] }
          : { state: "running", end: null, endedAt: null }),
        // `&changing=1`: the server's word that the run is about the Draft its message was aimed at.
        ...(CHANGING && thread.key === "nova" ? { about: [WORK_DRAFT] } : {}),
        summary: {
          items: 0,
          calls: {},
          answerItemId: ended
            ? (`${thread.key}-answer-${turn}` as RunRecord["summary"]["answerItemId"])
            : null,
          lastItemSeq: null,
        },
      }),
    ],
    limitWaits: [],
    liveCalls: [],
    openerMessageId: `${thread.key}-ask-${turn}`,
    // At work, as the engine's row says, where Nova's work beside its change is walked; what it
    // works on is its own runs' share of the row's (`EngineRunCard.workingOn`): its Draft for
    // `&changing=1`, none for `&free=1`.
    ...((CHANGING || FREE) && !ended
      ? {
          atWork: true as const,
          workingOn: CHANGING && thread.key === "nova" ? [WORK_DRAFT] : [],
        }
      : {}),
    // `&changing=1`: what its run was about, as the card reads it once over (`EngineRunCard.about`).
    ...(CHANGING && thread.key === "nova" ? { about: [WORK_DRAFT] } : {}),
  };
}
/**
 * With `?send=1` the conversations are the engine's, as a Mate's are: a run is live by its card,
 * which the server's start of it brings with the message's own run (`useEngineRunCards`).
 */
const engineCardsAtom = Atom.make<Readonly<Record<string, EngineRunCard>>>(
  Object.fromEntries(
    THREADS.filter((thread) => thread.unreached !== true).flatMap((thread) =>
      Array.from({ length: thread.turns }, (_, turn) => {
        const turnId = `${thread.key}-turn-${turn}`;
        if (thread.live === true && turn === thread.turns - 1)
          return [turnId, liveCard(thread)] as const;
        const calls =
          turn === thread.turns - 1 && thread.lastCalls !== undefined
            ? thread.lastCalls
            : 3 + ((turn * 7) % 6);
        const startedAt = Date.parse(at(turn * 11)) as RunRecord["queuedAt"];
        // Each finished run's card names its answer, which stands under it.
        const run = engineRun(thread.key, turn + 1, {
          id: turnId as RunRecord["id"],
          queuedAt: startedAt,
          admittedAt: startedAt,
          startedAt,
          endedAt: Date.parse(at(turn * 11, 8 + calls * 9)) as RunRecord["queuedAt"],
          summary: {
            items: 0,
            calls: { command: calls },
            answerItemId: `${thread.key}-answer-${turn}` as RunRecord["summary"]["answerItemId"],
            lastItemSeq: null,
          },
        });
        return [turnId, { runs: [run], limitWaits: [], liveCalls: [] }] as const;
      }),
    ),
  ),
);
const noEnginePages = Atom.make<Readonly<Record<string, never>>>({});
/** Each conversation's own cards, as the engine projects them by conversation. */
const conversationCards = new Map<string, Atom.Atom<Readonly<Record<string, EngineRunCard>>>>();
const cardsOfConversation = (conversationId: string) => {
  let cards = conversationCards.get(conversationId);
  if (cards === undefined) {
    cards = Atom.make((get) =>
      Object.fromEntries(
        Object.entries(get(engineCardsAtom)).filter(([id]) =>
          id.startsWith(`${conversationId}-turn-`),
        ),
      ),
    );
    conversationCards.set(conversationId, cards);
  }
  return cards;
};
const harnessEngine = {
  store: {
    data: {
      project: (projection: { readonly name: string }, key: { readonly conversationId: string }) =>
        projection.name === "engineRunCards"
          ? cardsOfConversation(key.conversationId)
          : noEnginePages,
    },
  },
} as unknown as MateEngineHost;
function send(key: string, text = "Ship it to stage when the tests pass.") {
  const sentAt = new Date().toISOString();
  const optimistic = personSaid(`${key}-sent`, sentAt, text);
  if (optimistic.kind !== "message") return;
  const turnId = sentTurnOf(key);
  const thread = THREADS.find((candidate) => candidate.key === key)!;
  // Sent while its Mate's run works, it waits behind that run's card (CS-QUEUED-LINE): a line
  // of it, from its first frame, until that run ends with its answer.
  const behind = thread.live === true && !runEnded() ? `${key}-turn-${thread.turns - 1}` : null;
  const told = () => window.dispatchEvent(new Event(SENT_EVENT));
  const sending = (patch: Partial<typeof optimistic.message>, startedAt: string | null = null) =>
    sends.set(key, {
      entry: { ...optimistic, message: { ...optimistic.message, ...patch } },
      at: sentAt,
      startedAt,
      behind,
    });
  // The server's word on the message's run: its card, as `engineRunCards` gives it — on the
  // card it waits behind while that one works (`waitsBehind`), else its own.
  const runIs = (patch: Partial<RunRecord>) => {
    const run = engineRun(key, 99, {
      id: String(turnId) as RunRecord["id"],
      end: null,
      endedAt: null,
      queuedAt: Date.parse(sentAt) as RunRecord["queuedAt"],
      ...patch,
    });
    const cards = { ...inventoryRegistry.get(engineCardsAtom) };
    if (behind !== null && !runEnded()) {
      cards[behind] = { ...liveCard(thread), runs: [...liveCard(thread).runs, run] };
    } else {
      if (behind !== null) cards[behind] = liveCard(thread);
      cards[turnId] = {
        runs: [run],
        limitWaits: [],
        liveCalls: [],
        openerMessageId: optimistic.message.id,
      };
    }
    inventoryRegistry.set(engineCardsAtom, cards);
  };
  const queued = () => {
    sending({
      turnId: behind !== null && !runEnded() ? TurnId.make(behind) : turnId,
      queued: true,
    });
    runIs({ state: "queued", admittedAt: null, startedAt: null });
    told();
  };
  const start = () => {
    const startedAt = Date.now() as RunRecord["queuedAt"];
    sending({ turnId }, new Date(startedAt).toISOString());
    runIs({ state: "running", admittedAt: startedAt, startedAt });
    told();
  };
  // Waiting behind a working run, it says so from its first frame, as the composer's queue does.
  sending(behind === null ? {} : { queued: true });
  told();
  setTimeout(() => {
    // A start that came first has said all the echo would.
    if (sends.get(key)?.startedAt !== null) return;
    queued();
  }, ECHO_MS);
  if (behind === null) {
    setTimeout(start, ACCEPT_MS);
    return;
  }
  // The run it waits behind ends with its answer: its own run is a card of its own under that
  // answer, and the engine admits it a moment later.
  const ended = () => {
    window.removeEventListener(ENDED_EVENT, ended);
    queued();
    setTimeout(start, ACCEPT_MS);
  };
  window.addEventListener(ENDED_EVENT, ended);
}

/**
 * `__switchHarness.endRun()`: the live Mates' runs end now with their answers, their records and
 * their words in one change; a message waiting behind one goes next (`send`).
 */
let endedTold = false;
function endLiveRuns() {
  if (endedTold) return;
  endedTold = true;
  if (liveEndAt === null || liveEndAt > Date.now()) liveEndAt = Date.now();
  const cards = { ...inventoryRegistry.get(engineCardsAtom) };
  for (const thread of THREADS)
    if (thread.live === true && thread.unreached !== true)
      cards[`${thread.key}-turn-${thread.turns - 1}`] = liveCard(thread);
  inventoryRegistry.set(engineCardsAtom, cards);
  window.dispatchEvent(new Event(ENDED_EVENT));
}
if (liveEndAt !== null) setTimeout(endLiveRuns, Math.max(0, liveEndAt - Date.now()));

/** The shown conversation's scroll: a kept one stands inert beside it. */
function shownList(): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>("div")]
    .filter((element) => {
      const style = getComputedStyle(element);
      return (
        (style.overflowY === "auto" || style.overflowY === "scroll") &&
        element.scrollHeight > element.clientHeight + 50 &&
        !element.closest("[inert]")
      );
    })
    .sort((a, b) => b.clientHeight - a.clientHeight)[0];
}

/**
 * `__switchHarness.probeSend(key)`: what a person at the conversation's end meets as they send,
 * measured per frame. The last message wholly in view over the composer before the send has its top
 * sampled every frame from just before the send until 600 ms after the run's working card stands
 * under the message. Nothing may move up and then back down: its tops only ever fall.
 */
async function probeSend(key: string) {
  const node = shownList();
  if (!node) return null;
  const box = node.getBoundingClientRect();
  const rowId = [...node.querySelectorAll<HTMLElement>('[data-timeline-row-kind="message"]')]
    .findLast((row) => {
      const rect = row.getBoundingClientRect();
      return rect.top >= box.top && rect.bottom <= box.bottom - COMPOSER_HEIGHT;
    })
    ?.getAttribute("data-timeline-row-id");
  if (rowId === undefined || rowId === null) return null;
  const rowOf = (id: string) =>
    node.querySelector<HTMLElement>(`[data-timeline-row-id="${CSS.escape(id)}"]`);
  const sentId = `${key}-sent`;
  const workingCard = () => {
    const sent = rowOf(sentId);
    if (sent === null) return null;
    const below = sent.getBoundingClientRect().bottom;
    return (
      [...node.querySelectorAll<HTMLElement>('[data-timeline-row-kind="record"]')].find(
        (row) => row.getBoundingClientRect().top >= below - 1,
      ) ?? null
    );
  };
  const frames: Array<{
    t: number;
    top: number | null;
    working: boolean;
    scrollTop: number;
    scrollHeight: number;
  }> = [];
  const start = performance.now();
  let workingAt: number | null = null;
  await new Promise<void>((resolve) => {
    const sample = () => {
      const now = performance.now();
      const working = workingCard() !== null;
      if (working && workingAt === null) workingAt = now;
      const row = rowOf(rowId);
      frames.push({
        t: Math.round(now - start),
        top: row === null ? null : Math.round(row.getBoundingClientRect().top * 10) / 10,
        working,
        scrollTop: Math.round(node.scrollTop),
        scrollHeight: node.scrollHeight,
      });
      if (frames.length === 3) send(key);
      if ((workingAt !== null && now - workingAt > 600) || now - start > 4000) resolve();
      else requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  const tops = frames.flatMap((frame) => (frame.top === null ? [] : [frame.top]));
  const rises = tops.flatMap((top, index) =>
    index > 0 && top > tops[index - 1]! + 0.5 ? [top - tops[index - 1]!] : [],
  );
  return {
    rowId,
    before: tops[0] ?? null,
    after: tops.at(-1) ?? null,
    min: Math.min(...tops),
    max: Math.max(...tops),
    monotonic: rises.length === 0,
    rises,
    workingAtMs: workingAt === null ? null : Math.round(workingAt - start),
    frames,
  };
}

/**
 * `__switchHarness.probeFollow(key)`: what a person reading the shown
 * conversation meets as messages land, measured. From the end, following:
 * A — a wheel notch up animating in 10–40 px frames over ~200 ms; A2 — a
 * wheel notch and the browser's own smooth scroll 200 px up (its first
 * frames still within the end band); both while rows land every 60 ms;
 * B — ~600 px up, a row lands; C — the person's smooth scroll back to the
 * end, a row lands; D — following, a control in the live card's scroller
 * focused, ArrowUp and PageUp, rows land; E — ~300 px up, back to the end in
 * 40 px steps while rows stream in, a row lands. Each reports the row under
 * the reading line's move (0: held) and how far the list ends from its end.
 */
/** Whether the shown conversation follows its end, as the pane last decided. */
let shownFollows = true;

async function probeFollow(key: string) {
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const node = shownList();
  if (!node) return null;
  const fromEnd = () => Math.round(node.scrollHeight - node.scrollTop - node.clientHeight);
  const rowAtReadingLine = () => {
    const box = node.getBoundingClientRect();
    return document.elementFromPoint(box.left + box.width / 2, box.top + 160);
  };
  const topOf = (element: Element | null) => element?.getBoundingClientRect().top ?? 0;
  const wheel = (deltaY: number) =>
    node.dispatchEvent(new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true }));
  let landed = 0;
  const land = () =>
    say(key, `Probe row ${landed++}: the build went through and the preview answers.`);
  const toEnd = async () => {
    wheel(100);
    node.scrollTop = node.scrollHeight;
    await wait(500);
  };
  const out: Record<string, number> = {};

  await toEnd();
  let lander = setInterval(land, 60);
  wheel(-100);
  for (const step of [12, 24, 36, 40, 34, 26, 18, 10]) {
    await frame();
    node.scrollTop -= step;
    await wait(25);
  }
  let anchor = rowAtReadingLine();
  let anchorTop = topOf(anchor);
  await wait(700);
  clearInterval(lander);
  await wait(400);
  out.A_anchorMovedPx = Math.round(topOf(anchor) - anchorTop);
  out.A_fromEnd = fromEnd();

  await toEnd();
  lander = setInterval(land, 60);
  wheel(-100);
  node.scrollBy({ top: -200, behavior: "smooth" });
  await frame();
  await frame();
  out.A2_firstFramesFromEnd = fromEnd();
  await wait(300);
  anchor = rowAtReadingLine();
  anchorTop = topOf(anchor);
  await wait(700);
  clearInterval(lander);
  await wait(400);
  out.A2_anchorMovedPx = Math.round(topOf(anchor) - anchorTop);
  out.A2_fromEnd = fromEnd();

  wheel(-100);
  node.scrollTop -= 600;
  await wait(400);
  anchor = rowAtReadingLine();
  anchorTop = topOf(anchor);
  land();
  await wait(500);
  out.B_anchorMovedPx = Math.round(topOf(anchor) - anchorTop);
  out.B_fromEnd = fromEnd();

  wheel(100);
  node.scrollBy({ top: fromEnd(), behavior: "smooth" });
  await wait(1200);
  land();
  await wait(600);
  out.C_fromEnd = fromEnd();

  // D — following, a control in the live card's own scroller focused, scroll
  // keys up (the card scrolled partway, so they scroll the card): rows land.
  const card = node.querySelector<HTMLElement>("[data-run-scroll]");
  if (card && card.scrollHeight > card.clientHeight) {
    await toEnd();
    card.scrollTop = Math.round((card.scrollHeight - card.clientHeight) / 2);
    // The fixture's card holds no disclosure: one stands in for it.
    const stand = card.querySelector("button")
      ? null
      : card.appendChild(Object.assign(document.createElement("button"), { textContent: "…" }));
    const control = card.querySelector<HTMLElement>("button")!;
    control.focus();
    for (const keyName of ["ArrowUp", "PageUp"]) {
      control.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true }));
    }
    land();
    await wait(300);
    land();
    await wait(500);
    out.D_cardKeysFromEnd = fromEnd();
    out.D_follows = Number(shownFollows);
    control.blur();
    stand?.remove();
  }

  // E — ~300 px up, the person scrolls back down in 40 px steps while rows
  // stream in every 120 ms; then a row lands.
  wheel(-100);
  node.scrollTop -= 300;
  await wait(400);
  lander = setInterval(land, 120);
  for (let step = 0; step < 120 && fromEnd() > 0; step++) {
    wheel(40);
    node.scrollTop += 40;
    await frame();
  }
  clearInterval(lander);
  await wait(200);
  land();
  await wait(600);
  out.E_backInStepsFromEnd = fromEnd();
  out.E_follows = Number(shownFollows);
  return out;
}

/**
 * What the pane reads for the routed thread: the server's copy after a first
 * open's wait, and what the app remembers of a thread it painted before
 * (`peekRememberedThreadTimeline`), read again from the server meanwhile.
 */
function useHarnessThread(key: string) {
  const [opened] = useState(() => new Set<string>());
  const [state, setState] = useState<{
    readonly key: string;
    readonly phase: "loading" | "syncing" | null;
  }>({ key, phase: opened.has(key) ? "syncing" : "loading" });
  if (state.key !== key) setState({ key, phase: opened.has(key) ? "syncing" : "loading" });
  useEffect(() => {
    const wait = opened.has(key) ? 300 : LATENCY_MS;
    const timer = setTimeout(() => {
      opened.add(key);
      setState((current) => (current.key === key ? { key, phase: null } : current));
    }, wait);
    return () => clearTimeout(timer);
  }, [key, opened]);
  const thread = THREADS.find((candidate) => candidate.key === key)!;
  const shown = state.key === key ? state.phase : opened.has(key) ? "syncing" : "loading";
  // A live run's rows change every 50 ms while it is shown, until it ends:
  // drawn from the tick kept in state — a tick read from the clock while
  // rendering is one the compiler keeps from the first render.
  const [streamed, setStreamed] = useState(streamTick);
  const [ended, setEnded] = useState(runEnded);
  useEffect(() => {
    if (!thread.live || ended) return;
    const stream = setInterval(() => {
      if (runEnded()) setEnded(true);
      else setStreamed(streamTick());
    }, STREAM_EVERY_MS);
    // Its run's end comes with its record's (`endLiveRuns`), never a stream tick later.
    const end = () => setEnded(true);
    window.addEventListener(ENDED_EVENT, end);
    return () => {
      clearInterval(stream);
      window.removeEventListener(ENDED_EVENT, end);
    };
  }, [thread.live, ended]);
  const tick = thread.live
    ? ended
      ? Math.floor(((liveEndAt ?? STREAM_STARTED) - STREAM_STARTED) / STREAM_EVERY_MS)
      : streamed
    : 0;
  const [heard, setHeard] = useState(() => new Map(said));
  useEffect(() => {
    const hear = () => setHeard(new Map(said));
    window.addEventListener(SAID_EVENT, hear);
    return () => window.removeEventListener(SAID_EVENT, hear);
  }, []);
  const [sent, setSent] = useState(() => sends.get(key) ?? null);
  useEffect(() => {
    const hear = () => setSent(sends.get(key) ?? null);
    hear();
    window.addEventListener(SENT_EVENT, hear);
    return () => window.removeEventListener(SENT_EVENT, hear);
  }, [key]);
  const loading = shown === "loading";
  const flowRead = useFlowRead();
  // `?earlier=1`: Nova's earlier turns come with a press, after the server's wait.
  const [earlier, setEarlier] = useState<"window" | "loading" | "all">(
    EARLIER && thread.key === FLOW_THREAD ? "window" : "all",
  );
  // `?earlier=tall`: how many pages of earlier turns were loaded, and whether one is on its way.
  const [tallPages, setTallPages] = useState({ loaded: 0, loading: false });
  const tallEarlier = useMemo(
    () =>
      !TALL || thread.key !== FLOW_THREAD || tallFrom(tallPages.loaded) === 0
        ? null
        : {
            loading: tallPages.loading,
            ...(SETTLE ? {} : { from: tallAt(tallFrom(tallPages.loaded)) }),
            onLoadEarlier: () => {
              setTallPages((pages) => ({ ...pages, loading: true }));
              setTimeout(
                () => setTallPages((pages) => ({ loaded: pages.loaded + 1, loading: false })),
                LATENCY_MS,
              );
            },
          },
    [tallPages, thread.key],
  );
  const earlierPage = useMemo(
    () =>
      earlier === "all"
        ? null
        : {
            loading: earlier === "loading",
            from: EARLIER_FROM,
            onLoadEarlier: () => {
              setEarlier("loading");
              setTimeout(() => setEarlier("all"), LATENCY_MS);
            },
          },
    [earlier],
  );
  const loadEarlier = tallEarlier ?? earlierPage;
  const entries = useMemo(() => {
    if (loading) return [];
    if (TALL && thread.key === FLOW_THREAD) {
      return [
        ...Array.from({ length: TALL_TURNS - tallFrom(tallPages.loaded) }, (_, k) =>
          tallTurnEntries(tallFrom(tallPages.loaded) + k),
        ).flat(),
        ...SETTLE_KEPT_TURNS.map(settleKeptEntry),
        ...(SETTLE
          ? Array.from({ length: TALL_TURNS - tallFrom(tallPages.loaded) - 1 }, (_, k) =>
              settleRanEntry(tallFrom(tallPages.loaded) + 1 + k),
            )
          : []),
      ].toSorted((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
    const all = [
      ...conversationOf(thread, tick, ended),
      ...(heard.get(thread.key) ?? []),
      ...(sent === null ? [] : [sent.entry]),
    ];
    const whole =
      EARLIER && thread.key === FLOW_THREAD
        ? earlier === "all"
          ? [...all, KEPT_APPROVAL].toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))
          : [KEPT_APPROVAL, ...all.filter((entry) => entry.createdAt >= EARLIER_FROM)]
        : all;
    const own =
      ANCHORED && thread.key === FLOW_THREAD
        ? whole.slice(
            whole.findLastIndex(
              (entry) => entry.kind === "message" && entry.message.role === "user",
            ),
          )
        : whole;
    if (LANDED_MS === null || thread.key !== FLOW_THREAD || !flowRead) return own;
    if (!LANDED_MID) return [...own, novaLanding(new Date(STREAM_STARTED).toISOString())];
    const middle = Math.floor(own.length / 2);
    return [...own.slice(0, middle), novaLanding(own[middle]!.createdAt), ...own.slice(middle)];
  }, [loading, thread, tick, ended, heard, sent, flowRead, earlier, tallPages.loaded]);
  return {
    thread,
    live: (thread.live === true && !ended) || sent !== null,
    ended,
    sent,
    phase: shown,
    entries,
    loadEarlier,
  };
}

/**
 * `design-switch.html?ask=<ms>`: the conversation's foot as ChatView stacks it while the Mate's turn
 * asks a question with choices: the question in the composer's top. It comes `<ms>` after the page opens; Not now takes it away. The foot is measured as ChatView
 * measures it (`useComposerOverlayInsets`) and the list keeps the stack's room (`roomOverEnd`).
 *
 * `__askHarness.ask(open)` brings or takes the question; `__askHarness.probe()` brings it, or takes
 * it where it stands, and samples every painted frame for a second where the conversation's last
 * row ends against the stack's top.
 */
const ASK_PARAM = params.get("ask");
/** When the question comes after the page opens (0: it stands as it opens); null outside `?ask=`. */
const ASK_AFTER_MS = ASK_PARAM === null ? null : Number(ASK_PARAM) || 0;

const ASK_EVENT = "switch-harness-ask";
// `?ask=0`: it stands when the conversation opens, placed with it.
let asking = ASK_AFTER_MS === 0;
function ask(open: boolean) {
  asking = open;
  window.dispatchEvent(new Event(ASK_EVENT));
}

const QUESTION = {
  requestId: ApprovalRequestId.make("ask-harness"),
  createdAt: "2026-09-29T09:00:00.000Z",
  questions: [
    {
      id: "disk",
      header: "Disk space",
      question: "The stage disk is 92% full and the next build needs 2 GB. How should I make room?",
      options: [
        { label: "Clear old builds", description: "Keeps the last three; frees about 3 GB" },
        { label: "Raise the disk to 20 GB", description: "Costs a little more each month" },
        { label: "Leave it for now", description: "The build fails until there is room" },
      ],
      multiSelect: false,
    },
  ],
  dismissible: true,
};

const nothing = () => {};

/** The composer's foot, as ChatView's footer stacks and measures it. */
function HarnessAskFooter({
  mate,
  setAskingHeight,
  setAsks,
  setInset,
}: {
  readonly mate: ProcessMate;
  readonly setAskingHeight: Dispatch<SetStateAction<number>>;
  readonly setAsks: Dispatch<SetStateAction<boolean>>;
  readonly setInset: Dispatch<SetStateAction<number>>;
}) {
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(asking);
  // As the composer: an ask arrives once the foot was drawn without one; else it is placed.
  const [absentSeen, setAbsentSeen] = useState(!asking);
  if (!open && !absentSeen) setAbsentSeen(true);
  useEffect(() => {
    const hear = () => setOpen(asking);
    window.addEventListener(ASK_EVENT, hear);
    const timer =
      ASK_AFTER_MS === null || ASK_AFTER_MS === 0
        ? null
        : setTimeout(() => ask(true), ASK_AFTER_MS);
    return () => {
      window.removeEventListener(ASK_EVENT, hear);
      if (timer !== null) clearTimeout(timer);
    };
  }, []);
  useComposerOverlayInsets({
    composerOverlayElement: overlay,
    setComposerAskingHeight: setAskingHeight,
    setComposerAsks: setAsks,
    setComposerElementHeight: setInset,
  });
  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-0 z-20 pt-7"
      data-chat-composer-overlay="true"
      ref={setOverlay}
    >
      <div className="w-full px-5 pb-4">
        <div className="pointer-events-auto relative z-10" data-footer-parts="">
          <div className="relative" data-footer-composer="">
            <div
              className="chat-composer-glass-shell relative mx-auto w-full max-w-3xl"
              data-slot="composer-shell"
            >
              <div className="chat-composer-glass-host relative z-10 w-full">
                <div
                  className="relative z-10 rounded-sheet p-px"
                  data-chat-composer-main-surface="true"
                >
                  <div className="rounded-sheet" data-chat-composer-surface="true">
                    {open ? (
                      <ComposerAskArrival arrives={absentSeen}>
                        <ComposerPendingUserInputPanel
                          answers={{}}
                          face={<MateFace size={24} state="needs" tint={mate.tint} />}
                          onAdvance={nothing}
                          onDismiss={() => ask(false)}
                          onToggleOption={nothing}
                          pendingUserInputs={[QUESTION]}
                          questionIndex={0}
                          respondingRequestIds={[]}
                          who={mate.name}
                        />
                      </ComposerAskArrival>
                    ) : null}
                    <div className="h-27 px-4 pt-4 text-body text-placeholder">
                      {`Ask ${mate.name} anything…`}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Brings the question, or takes it where it stands, and samples each painted frame for a second:
 * `clear` is how far the last row's bottom stands above the stack's top (the question's; below 0
 * the stack covers it).
 */
async function probe() {
  const list = shownList();
  if (list === undefined) return null;
  const frames: Array<{ t: number; clear: number; scrollTop: number }> = [];
  const start = performance.now();
  await new Promise<void>((resolve) => {
    // Read once the frame has painted: inside the frame's callback the ask's growth has stepped
    // while what follows it (an observer, a render) has not run yet.
    const painted = () => setTimeout(sample, 0);
    const sample = () => {
      const now = performance.now();
      const rows = list.querySelectorAll<HTMLElement>("[data-timeline-row-id]");
      const last = rows[rows.length - 1];
      const panel = document.querySelector("[data-chat-composer-asks]");
      const shell = document.querySelector('[data-slot="composer-shell"]');
      const top = (panel ?? shell)?.getBoundingClientRect().top ?? 0;
      frames.push({
        t: Math.round(now - start),
        clear: Math.round(top - (last?.getBoundingClientRect().bottom ?? top)),
        scrollTop: Math.round(list.scrollTop),
      });
      if (frames.length === 2) ask(!asking);
      if (now - start > 1000) resolve();
      else requestAnimationFrame(painted);
    };
    requestAnimationFrame(painted);
  });
  const clears = frames.map((frame) => frame.clear);
  const scrolls = frames.map((frame) => frame.scrollTop);
  return {
    clearBefore: clears[0],
    clearAfter: clears.at(-1),
    clearMin: Math.min(...clears),
    // The view's steps, frame to frame: one glide moves one way.
    steps: scrolls.flatMap((top, index) =>
      index > 0 && top !== scrolls[index - 1] ? [top - scrolls[index - 1]!] : [],
    ),
    frames,
  };
}

if (ASK_AFTER_MS !== null)
  (window as unknown as { __askHarness: unknown }).__askHarness = { ask, probe };

const COMPOSER_HEIGHT = 132;

/** The person's last message, which a send keeps near the list's top (`?anchor=1`). */
function lastPersonMessage(entries: ReadonlyArray<TimelineEntry>): MessageId | null {
  const entry = entries.findLast(
    (candidate) => candidate.kind === "message" && candidate.message.role === "user",
  );
  return entry?.kind === "message" ? entry.message.id : null;
}

/** The harness's Mates are never removed. */
const keptForever = () => true;
/** Its kept lists are drawn as last shown: the harness has no store to read them from. */
const readsNothing = () => null;

function Pane({ threadKey }: { readonly threadKey: string }) {
  const { thread, live, ended, sent, phase, entries, loadEarlier } = useHarnessThread(threadKey);
  const listRef = useRef<LegendListRef | null>(null);
  const routeThreadKey = threadKeyOf(thread.key);
  // As ChatView: a thread left mid-read reopens there, any other follows its
  // end; following comes back only when the end is reached anew.
  const [follow, setFollow] = useState(() => ({
    key: routeThreadKey,
    enabled: readTimelinePosition(routeThreadKey)?.atEnd !== false,
    atEnd: readTimelinePosition(routeThreadKey)?.atEnd !== false,
  }));
  if (follow.key !== routeThreadKey) {
    const atEnd = readTimelinePosition(routeThreadKey)?.atEnd !== false;
    setFollow({ key: routeThreadKey, enabled: atEnd, atEnd });
  }
  const liveFollowEnabled = follow.enabled;
  useEffect(() => {
    shownFollows = follow.enabled;
  }, [follow.enabled]);
  const onIsAtEndChange = useCallback<TimelineProps["onIsAtEndChange"]>((isAtEnd, scroll) => {
    setFollow((current) => {
      const enabled = nextTimelineFollow(current.enabled, {
        type: "position",
        atEnd: isAtEnd,
        ...scroll,
      });
      return current.atEnd === isAtEnd && current.enabled === enabled
        ? current
        : { ...current, atEnd: isAtEnd, enabled };
    });
  }, []);
  const onManualNavigation = useCallback(
    () => setFollow((current) => ({ ...current, enabled: false })),
    [],
  );
  // As ChatView: a wheel or a key up is the person reading history, and the
  // end stops being followed at once.
  const onPersonInput = useCallback<TimelineProps["onPersonInput"]>(
    (input) => {
      if (input.kind !== "wheel" && input.kind !== "key") return;
      if (input.direction === "up") {
        flushSync(onManualNavigation);
        return;
      }
      // Down in the end band is coming back.
      setFollow((current) => {
        const enabled = nextTimelineFollow(current.enabled, {
          type: "toward-end-input",
          inEndBand: current.atEnd,
        });
        return enabled === current.enabled ? current : { ...current, enabled };
      });
    },
    [onManualNavigation],
  );
  // A send is at work from its draw; the run it opens is the latest turn once the server starts it.
  const latestTurn = useMemo(
    () =>
      sent === null || sent.startedAt === null
        ? latestTurnOf(thread, ended)
        : {
            turnId: sentTurnOf(thread.key),
            state: "running" as const,
            startedAt: sent.startedAt,
            completedAt: null,
          },
    [thread, ended, sent],
  );
  const runningTurnId = live && latestTurn.state === "running" ? latestTurn.turnId : null;
  // Waiting behind the live run, the work going on is that run's.
  const workStartedAt =
    sent === null || (sent.startedAt === null && latestTurn.state === "running")
      ? latestTurn.startedAt
      : (sent.startedAt ?? sent.at);
  // What runs alongside the live run, as ChatView gives it the timeline.
  const dock = useMemo(
    () =>
      deriveDock({
        timelineEntries: entries,
        isWorking: live,
        runningTurnId,
        agentPanelModel: emptyAgentPanelModel(),
        plan: null,
        pause: null,
      }),
    [entries, live, runningTurnId],
  );
  const loading = phase === "loading";
  // `?ask=`: the foot ChatView stacks and measures, and the room the list keeps for it.
  const [askingHeight, setAskingHeight] = useState(0);
  const [asksInComposer, setAsksInComposer] = useState(false);
  const [inset, setInset] = useState(COMPOSER_HEIGHT);
  const asks = ASK_AFTER_MS !== null;
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <KeptTimelines
          open={routeThreadKey}
          alive={keptForever}
          Reader={readsNothing}
          crewTimeline={null}
          timeline={{
            isWorking: live,
            activeTurnStartedAt: live ? workStartedAt : null,
            listRef,
            timelineEntries: entries,
            latestTurn,
            runningTurnId,
            working: dock,
            routeThreadKey,
            onImageExpand: () => undefined,
            activeThreadEnvironmentId: ENVIRONMENT,
            markdownCwd: undefined,
            resolvedTheme: harnessAppearance,
            timestampFormat: "locale",
            workspaceRoot: undefined,
            anchorMessageId: ANCHORED ? lastPersonMessage(entries) : null,
            onAnchorReady: () => undefined,
            contentInsetEndAdjustment: asks ? inset : COMPOSER_HEIGHT,
            ...(asks
              ? {
                  askRoomEnd: roomOverEnd({
                    asking: askingHeight,
                    inset,
                  }),
                  askInComposer: asksInComposer,
                }
              : {}),
            liveFollowEnabled,
            onIsAtEndChange,
            onPersonInput,
            onManualNavigation,
            hideEmptyPlaceholder: loading,
            loading,
            syncing: phase !== null,
            topFadeEnabled: true,
            loadEarlier,
            ...(SENDS && params.get("notice") === "standing" ? { notices: STANDING_NOTICE } : {}),
          }}
        />
      </div>
      {asks ? (
        <HarnessAskFooter
          mate={{ id: thread.key, name: thread.name, tint: "sky" }}
          setAskingHeight={setAskingHeight}
          setAsks={setAsksInComposer}
          setInset={setInset}
        />
      ) : (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-5 pt-2"
          style={{ height: COMPOSER_HEIGHT }}
        >
          <div
            className="mx-auto flex max-w-3xl flex-col items-stretch justify-between rounded-sheet border border-border bg-card p-3 shadow-sm"
            style={{ height: COMPOSER_HEIGHT - 20 }}
          >
            {AIM ? (
              <div className="pointer-events-auto">
                <HarnessAim />
              </div>
            ) : null}
            {SENDS ? (
              <div className="pointer-events-auto mt-auto self-end">
                <Button
                  data-harness-send
                  disabled={sent !== null || loading}
                  onClick={() => send(thread.key)}
                  size="sm"
                >
                  Send
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

/** Fen's crew on the line: each crewmate's chat one of the harness's conversations. */
const LINE_CREW: ReadonlyArray<{
  readonly key: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly kind: "lead" | "writer" | "reader";
}> = [
  { key: "nova", name: "Lead", tint: "violet", kind: "lead" },
  { key: "juno", name: "World Server", tint: "sky", kind: "writer" },
  { key: "mira", name: "Game Rules", tint: "rose", kind: "reader" },
];

/** The head over the pane, as `ChatHeader` draws it: the app bar, a path in a crewmate's. */
function LineHeader({
  current,
  onOpen,
}: {
  readonly current: string;
  readonly onOpen: (key: string) => void;
}) {
  const seat = current === "fen" ? undefined : LINE_CREW.find((row) => row.key === current);
  return (
    <AppBarView
      {...harnessAppBar({
        mate: { name: "Fen", tint: "amber", state: "idle" },
        crewmate: seat === undefined ? null : { name: seat.name, tint: seat.tint, state: "idle" },
        onMate: () => onOpen("fen"),
      })}
    />
  );
}

function Harness() {
  const [current, setCurrent] = useState(
    LINE ? "fen" : (THREADS.find((thread) => thread.key === FLOW_THREAD) ?? THREADS[0]!).key,
  );
  useEffect(() => {
    (window as unknown as { __switchHarness: unknown }).__switchHarness = {
      switchTo: (key: string) => setCurrent(key),
      say,
      probeFollow,
      send,
      endRun: endLiveRuns,
      probeSend,
      workTo,
      probeWork: (options?: Parameters<typeof probeWork>[1]) => {
        const list = shownList();
        return list === undefined ? null : probeWork(list, options);
      },
      follows: () => shownFollows,
      threads: THREADS.map((thread) => thread.key),
      frames: landedFrames,
    };
  }, []);
  const thread = THREADS.find((candidate) => candidate.key === current)!;
  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      {/* The kit lists the threads among its states above its frame. */}
      {harnessFramed ? null : (
        <aside
          className="flex shrink-0 flex-col items-start gap-1 border-border border-r p-4"
          style={{ width: 435 }}
        >
          <p className="pb-2 text-muted-foreground text-caption">
            Switching Mates · first open waits {LATENCY_MS} ms
          </p>
          {THREADS.map((candidate) => (
            <Button
              key={candidate.key}
              data-harness-thread={candidate.key}
              aria-current={candidate.key === current ? "true" : undefined}
              onClick={() => setCurrent(candidate.key)}
              size="sm"
              variant={candidate.key === current ? "secondary" : "ghost"}
            >
              {candidate.name} · {candidate.turns} turns
            </Button>
          ))}
        </aside>
      )}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* The app's own top bar (`WorkspacePageHeader`), so the conversation
            under it stands where ChatView's does. */}
        <WorkspacePageHeader
          className="relative bg-toolbar font-medium text-body text-toolbar-foreground"
          data-chat-header
        >
          {LINE ? <LineHeader current={current} onOpen={setCurrent} /> : thread.name}
        </WorkspacePageHeader>
        {WORK ? (
          <WorkFacts>
            <Pane threadKey={current} />
          </WorkFacts>
        ) : (
          <Pane threadKey={current} />
        )}
      </main>
    </div>
  );
}

/**
 * `?work=1`: a change's card walked through its states in a real conversation. Nova's last turn
 * but one leaves change #2, and HQ's read of it moves on as the person acts on it — ready to
 * accept, accepted while its check runs, checked with the person's Merge, merging, merged, then
 * the release it goes out in. `__switchHarness.workTo(step)` stands it at a step;
 * `.probeWork()` walks every step and samples each painted frame: the card's height and top, the
 * row under it, and the room between the card and the rows beside it, so a step that cuts, or a
 * list that catches up a frame late, shows as a move.
 */
/** The stand-in composer aimed at the walk's change until × clears it. */
function HarnessAim() {
  const [aimed, setAimed] = useState(true);
  return <ComposerAim draft={aimed ? WORK_DRAFT : undefined} onClear={() => setAimed(false)} />;
}

const TITLE = "Add a /status page";
const ACCEPTED_AT = "2026-09-29T09:20:00.000Z";
const CHECKED_AT = "2026-09-29T09:23:00.000Z";
const HEAD = "4".repeat(40);

/** The Preview check of the accepted version, running or passed. */
function checkOf(state: "building" | "passed") {
  return {
    id: "preview-harness-2",
    number: WORK_PULL.number,
    repos: [{ repo: "app", head: HEAD }],
    origin: "accept" as const,
    version: 1,
    state,
    at: state === "passed" ? CHECKED_AT : ACCEPTED_AT,
    steps: [
      {
        part: "app",
        phase: state === "passed" ? ("health" as const) : ("build" as const),
        state: state === "passed" ? ("passed" as const) : ("started" as const),
      },
    ],
  };
}

const accepted = {
  acceptedVersion: {
    number: 1,
    heads: { app: HEAD },
    title: TITLE,
    acceptedAt: ACCEPTED_AT,
    acceptedBy: "dana",
  },
};

type WorkRow = ReturnType<typeof navigationStandingLiteral>;

function row(
  answer: Parameters<typeof navigationStandingLiteral>[2],
  more: Partial<WorkRow> = {},
): WorkRow {
  return {
    ...navigationStandingLiteral(WORK_PULL.number, TITLE, answer),
    repos: [{ repo: "app", hasHead: true }],
    ...more,
  };
}

/** The release a merged change goes out in, once HQ says it carries it. */
const NEXT_RELEASE: HqWork["release"] = {
  candidate: null,
  carries: null,
  gate: "open",
  reason: null,
  tag: "v1.4.0",
  inFlight: null,
  outside: null,
};

/** One step of the walk: HQ's row of the change, and the release it goes out in. */
interface WorkStep {
  readonly name: string;
  readonly row: WorkRow;
  readonly release?: HqWork["release"];
}

const WORK_STEPS: ReadonlyArray<WorkStep> = [
  { name: "ready to accept", row: row(standingLiterals.ready) },
  {
    name: "accepted, its check running",
    row: row(standingLiterals.acceptingBuilding, { previewBuild: checkOf("building") }),
  },
  {
    name: "checked, the person's Merge",
    row: row(standingLiterals.mergeableAuthor, { ...accepted, previewBuild: checkOf("passed") }),
  },
  {
    name: "merging",
    row: row(standingLiterals.mergingClaimed, { ...accepted, previewBuild: checkOf("passed") }),
  },
  {
    name: "merged",
    row: row(standingLiterals.mergedInMate, { ...accepted, previewBuild: checkOf("passed") }),
  },
  {
    name: "merged, its release named",
    row: row(standingLiterals.mergedInMate, {
      ...accepted,
      previewBuild: checkOf("passed"),
      work: {
        key: `c:${WORK_PULL.number}`,
        title: TITLE,
        state: "merged",
        stands: {
          stage: false,
          release: "carried",
          reason: null,
          liveIn: null,
          since: null,
        },
        ask: null,
      },
    }),
    release: NEXT_RELEASE,
  },
];

/** What the run's result reads of the change at `step`, as `useRunResultFacts` would. */
function workFacts(step: number, ended: boolean): ResultFacts {
  const at = WORK_STEPS[Math.max(0, Math.min(WORK_STEPS.length - 1, step))]!;
  const changes = handedChanges({
    groupId: HARNESS_APP,
    rows: [at.row],
    // Its Work is its detail record's: navigation carries none.
    ended: [changeDetailLiteral(at.row, HARNESS_APP)],
    mate: { id: "nova", name: "Nova", tint: "slate", shape: "squircle" },
    userId: "dana",
    clock: () => "09:20",
    ...(at.release === undefined ? {} : { release: at.release }),
  });
  // Its Mate at work on it (`draftAtWork`) only while Nova's turn aimed at it runs, or waiting while
  // a turn of the conversation holding its copy runs: a free message's turn in a conversation whose
  // copy is bound elsewhere leaves its Accept as HQ offers it, and so does either once it ended.
  if ((!CHANGING && !BOUND) || ended) return { changes };
  const kind = CHANGING ? ("changing" as const) : ("waits" as const);
  const atWork = changes.reading.changes.map((change) => ({ ...change, atWork: kind }));
  return { changes: { ...changes, reading: { ...changes.reading, changes: atWork } } };
}

/** Where the walk stands, and who hears it move. */
let workStep = 0;
const WORK_EVENT = "switch-harness-work";

function currentWorkStep(): number {
  return workStep;
}

function onWorkStep(hear: () => void): () => void {
  window.addEventListener(WORK_EVENT, hear);
  return () => window.removeEventListener(WORK_EVENT, hear);
}

/** Stands the card at `step`. */
function workTo(step: number): void {
  workStep = step;
  window.dispatchEvent(new Event(WORK_EVENT));
}

interface WorkFrame {
  readonly t: number;
  readonly step: number;
  readonly cardTop: number | null;
  readonly cardHeight: number | null;
  readonly underTop: number | null;
  /** The room between the card's foot and the row under it, and between the row over it and its head. */
  readonly gapUnder: number | null;
  readonly gapOver: number | null;
  readonly scrollTop: number;
}

const round = (value: number) => Math.round(value * 10) / 10;

/**
 * Walks the card from `from` through every later step, `everyMs` apart, and samples each painted
 * frame (a frame's callback, then a task: after the paint). Per step it reports the frames where
 * anything moved: the card's height, its top and the top of the row under it, frame to frame.
 */
async function probeWork(
  list: HTMLElement,
  { from = 0, everyMs = 900 }: { readonly from?: number; readonly everyMs?: number } = {},
) {
  workTo(from);
  await new Promise((resolve) => setTimeout(resolve, everyMs));
  const card = () => list.querySelector<HTMLElement>("[data-work-card]");
  const rowOf = (element: HTMLElement | null) =>
    element?.closest<HTMLElement>("[data-timeline-row-id]") ?? null;
  // The rows beside the card's, by where they stand drawn (a carried row's translate counted).
  const neighbours = () => {
    const own = rowOf(card());
    if (own === null) return { under: null, over: null };
    const box = own.getBoundingClientRect();
    const others = [...list.querySelectorAll<HTMLElement>("[data-timeline-row-id]")]
      .filter((candidate) => candidate !== own)
      .map((candidate) => candidate.getBoundingClientRect());
    const under = others.filter((rect) => rect.top >= box.top).toSorted((a, b) => a.top - b.top)[0];
    const over = others
      .filter((rect) => rect.top < box.top)
      .toSorted((a, b) => b.bottom - a.bottom)[0];
    return { under: under ?? null, over: over ?? null };
  };
  const frames: WorkFrame[] = [];
  const start = performance.now();
  let step = from;
  let changedAt = start;
  await new Promise<void>((resolve) => {
    const sample = () => {
      const now = performance.now();
      if (now - changedAt >= everyMs) {
        if (step + 1 >= WORK_STEPS.length) return resolve();
        step += 1;
        changedAt = now;
        workTo(step);
      }
      const box = card()?.getBoundingClientRect();
      const { under, over } = neighbours();
      frames.push({
        t: Math.round(now - start),
        step,
        cardTop: box === undefined ? null : round(box.top),
        cardHeight: box === undefined ? null : round(box.height),
        underTop: under === null ? null : round(under.top),
        gapUnder: under === null || box === undefined ? null : round(under.top - box.bottom),
        gapOver: over === null || box === undefined ? null : round(box.top - over.bottom),
        scrollTop: round(list.scrollTop),
      });
      requestAnimationFrame(() => setTimeout(sample, 0));
    };
    requestAnimationFrame(() => setTimeout(sample, 0));
  });
  const steps = WORK_STEPS.slice(from + 1).map((at, index) => {
    const number = from + 1 + index;
    const own = frames.filter((frame) => frame.step === number);
    const before = frames.findLast((frame) => frame.step === number - 1);
    const seq = before === undefined ? own : [before, ...own];
    const moves = seq.flatMap((frame, at) => {
      if (at === 0) return [];
      const last = seq[at - 1]!;
      const delta = (a: number | null, b: number | null) =>
        a === null || b === null ? 0 : round(b - a);
      const move = {
        ms: frame.t - seq[0]!.t,
        height: delta(last.cardHeight, frame.cardHeight),
        top: delta(last.cardTop, frame.cardTop),
        under: delta(last.underTop, frame.underTop),
        gapUnder: delta(last.gapUnder, frame.gapUnder),
        gapOver: delta(last.gapOver, frame.gapOver),
        cardHeight: frame.cardHeight,
      };
      return move.height === 0 && move.top === 0 && move.under === 0 && move.gapOver === 0
        ? []
        : [move];
    });
    const largest = (key: "height" | "top" | "under" | "gapUnder" | "gapOver") =>
      Math.max(0, ...moves.map((move) => Math.abs(move[key])));
    return {
      step: at.name,
      frames: moves.length,
      largestHeightStep: largest("height"),
      largestTopStep: largest("top"),
      largestUnderStep: largest("under"),
      // What the card's neighbours stand off it in any frame: zero when they move with it.
      largestGapUnderChange: largest("gapUnder"),
      largestGapOverChange: largest("gapOver"),
      // The row under the card moving back against the last frame's way: a late catch-up.
      underReversals: moves.filter(
        (move, at) =>
          at > 0 &&
          Math.sign(move.under) !== 0 &&
          Math.sign(moves[at - 1]!.under) === -Math.sign(move.under),
      ).length,
      moves,
    };
  });
  return { steps };
}

const NO_OPERATIONS = {} as AccountOperations;

/** `?work=1`: the change's facts as the walk stands them (`workTo`). */
function WorkFacts({ children }: { readonly children: ReactNode }) {
  const [step, setStep] = useState(currentWorkStep);
  const [ended, setEnded] = useState(runEnded);
  useEffect(() => onWorkStep(() => setStep(currentWorkStep())), []);
  useEffect(() => {
    const end = () => setEnded(true);
    window.addEventListener(ENDED_EVENT, end);
    return () => window.removeEventListener(ENDED_EVENT, end);
  }, []);
  const facts = useMemo(() => workFacts(step, ended), [step, ended]);
  // Its card's presses would act through the account: the walk presses none.
  return (
    <AccountOperationsContext value={NO_OPERATIONS}>
      <HandedResultFactsContext value={facts}>{children}</HandedResultFactsContext>
    </AccountOperationsContext>
  );
}

const inventoryRegistry = emptyInventoryRegistry();
// Every thread's runs are the engine's, as a Mate's conversations are (a send adds its own).
inventoryRegistry.set(mateEngineHostAtom, harnessEngine);

function standingMenu(state: "M-rows" | "M-app") {
  const app = { id: "postcards", name: "Postcards" };
  const changes =
    state === "M-rows"
      ? menuStandingLiterals.rows.flatMap((mate) => mate.changes)
      : menuStandingLiterals.application.map(navigationOfOverviewLiteral);
  const ids = new Set(changes.map((change) => change.mateProjectId));
  const candidates: ReadonlyArray<CandidateRow> = menuStandingLiterals.rows.flatMap(
    ({ name, projectId }) =>
      ids.has(projectId)
        ? [
            {
              key: `${projectId}:zcp`,
              presence: "known",
              group: "connected",
              environmentId: EnvironmentId.make(`env-${projectId}`),
              project: {
                id: projectId,
                name,
                status: "ACTIVE",
                tagList: ["mate"],
                hq: { appId: app.id, appName: app.name, kind: "mate", mate: { face: "" } },
              },
              service: { id: `zcp-${projectId}`, name: "zcp", status: "ACTIVE" },
            },
          ]
        : [],
  );
  const { userId, called } = menuStandingLiterals.person;
  const navigation = {
    ...NOT_READ_HQ,
    orgId: ORG,
    read: "read" as const,
    people: { [userId]: { name: called, called, clientUserId: "member-ada" } },
  };
  const seeds = [
    [
      menuTreeAtom,
      {
        ...MENU_LOADING,
        state: "known",
        groups: [{ ...app, createdAt: undefined, hiddenEnvironments: [], members: [] }],
      },
    ],
    [shownHqNavigationAtom, navigation],
    [shownHqMenuNavigationAtom, navigation],
  ] as const;
  const registry = emptyInventoryRegistry(AtomRegistry.make({ initialValues: seeds }));
  // The memory route can mount after the registry would drop an unused seed.
  for (const [atom] of seeds) registry.mount<unknown>(atom);
  const reads = registry.get(accountReadsAtom);
  if (reads === null) throw new Error("The menu fixture has no account reads");
  const noOperation = () => {
    throw new Error("The design menu has no account connection");
  };
  const account: AccountData = {
    ...reads,
    retry: () => {},
    showHq: () => {},
    moveOffers: noOperation,
    logs: null,
    readDetail: async () => false,
    revalidate: () => {},
    retryDetail: () => {},
    readAfresh: async () => "unanswered" as const,
    compare: noOperation,
  };
  const flow: SidebarProjectFlow = {
    changeStandings: changes,
    environments: new Map(),
    releaseOffered: false,
  };
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <SidebarProvider className="block" data-kit-state={`switch/${state}`}>
          <aside
            className="flex h-screen flex-col border-e border-border bg-sidebar text-sidebar-foreground"
            data-sidebar="sidebar"
            style={{ width: 435 }}
          >
            <SidebarContent>
              <div className="ps-2.25 pe-2 pt-4 pb-1">
                <SidebarZeropsTree
                  activeProjectId="wren"
                  candidates={candidates}
                  complete
                  getFlow={(groupId) => (groupId === app.id ? flow : undefined)}
                  onBrowseProjects={() => {}}
                  onSelect={() => {}}
                  timestampFormat="24-hour"
                />
              </div>
            </SidebarContent>
          </aside>
        </SidebarProvider>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  }) as unknown as AppRouter;
  return (
    <Standins registry={registry}>
      <ZeropsSessionContext value={HARNESS_VIEWER}>
        <AccountDataContext value={account}>
          <RouterProvider router={router} />
        </AccountDataContext>
      </ZeropsSessionContext>
    </Standins>
  );
}

/** The person reading, as the app's session names them: no organization chosen. */
const HARNESS_VIEWER = {
  user: { id: "dana" },
  activeOrganization: null,
} as unknown as ZeropsSessionValue;

/** The fixture's reads and grant have no live account to ask. */
function Standins({
  children,
  registry = inventoryRegistry,
}: {
  readonly children: ReactNode;
  readonly registry?: AtomRegistry.AtomRegistry;
}) {
  return <RegistryContext value={registry}>{children}</RegistryContext>;
}

// The timeline reads the address (a task's card to show): it needs a router; nothing here
// navigates.
const router = createRouter({
  routeTree: createRootRoute({ component: Harness }),
  history: createMemoryHistory({ initialEntries: ["/"] }),
});

const host = document.getElementById("design");
if (host) {
  const state = params.get("state");
  createRoot(host).render(
    <StrictMode>
      {state === "M-rows" || state === "M-app" ? (
        standingMenu(state)
      ) : (
        <Standins>
          {/* A run's report reads the viewer's projects (`TurnReport`), as the app's session gives them. */}
          <ZeropsSessionContext value={HARNESS_VIEWER}>
            <RouterProvider router={router} />
          </ZeropsSessionContext>
        </Standins>
      )}
    </StrictMode>,
  );
}
