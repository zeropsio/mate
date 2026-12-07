import type { MateTaskSource } from "@t3tools/contracts";
import type { ProcessPiece, WorkProcess } from "@t3tools/client-runtime/zerops/work/processSteps";
import type { ChapterStanding, WorkCardInput } from "@t3tools/client-runtime/zerops/work/workCard";
import type { ReactElement } from "react";

import { TaskChapterView } from "~/components/zerops/MateTaskCard";
import { FoldedWorkRow, UpNextRow, WorkCard } from "~/components/zerops/process/WorkCard";

import { at, crew, dana, eddaMate, lark, pax, readerAt, theo } from "./process-block.fixtures";

/** One state's column: the chapter heads, cards and folded rows it stands, top to bottom. */
export interface WorkCardColumn {
  readonly rows: ReadonlyArray<{ readonly key: string; readonly element: ReactElement }>;
}

/** Dana reads every state at 16:40, so waits read the same on every look. */
const reader = readerAt("16:40");
const edda = eddaMate;
const work = { process: "work", mate: lark, owner: dana } as const;

const nothing = () => {};
const drop = [{ label: "Drop it…", onSelect: nothing }];
/** A crew's run: its ··· holds Stop, what ends the run. */
const stop = [{ label: "Stop", onSelect: nothing }];
/** A crew's run with every piece in: Finish above Stop, should its lead not finish it. */
const finishOrStop = [{ label: "Finish", onSelect: nothing }, ...stop];
/** Work no Draft holds yet: its ··· writes the Drop request into the composer. */
const dropAsk = [{ label: "Drop it", onSelect: nothing }];

function card(key: string, input: WorkCardInput, menu = drop) {
  return {
    key,
    element: (
      <WorkCard card={input} menu={menu} onOpen={nothing} onPress={nothing} reader={reader} />
    ),
  };
}

function folded(key: string, input: WorkCardInput) {
  return {
    key,
    element: <FoldedWorkRow card={input} onOpen={nothing} onPress={nothing} reader={reader} />,
  };
}

const upNext = (title: string) => ({
  key: title,
  element: <UpNextRow onOpen={nothing} title={title} />,
});

const boardTask = (title: string): MateTaskSource => ({ kind: "board", putBy: "u-rhea", title });

/**
 * A taken task's chapter head. `standing` is where its linked change's card stands, which the head
 * reads once HQ's record of the change is read; without one it says its Board record.
 */
function chapter(
  title: string,
  status: "working" | "review" | "merged",
  linkedStanding?: "checked" | "merged",
  standing?: ChapterStanding,
) {
  return {
    key: `chapter:${title}`,
    element: (
      <TaskChapterView
        acts={{ board: { groupId: "plant-shop", taskId: title } }}
        origin={{ words: "Put on board by Rhea", putBy: "Rhea Lind" }}
        session={{
          status,
          ...(linkedStanding === undefined ? {} : { linkedStanding }),
          taskId: title,
          stoppable: false,
          workedMs: null,
          spentUsd: null,
          change: null,
          pullRequest: null,
        }}
        standing={standing}
        task={boardTask(title)}
        text={`${title}\n\nKeep it to what a shopper sees first.`}
      />
    ),
  };
}

const footer = "Tidy the footer links";
const building = (title: string, tookMs: number): WorkCardInput => ({
  place: "chat",
  title,
  process: { ...work, at: "building", tookMs },
});

const fee: ProcessPiece = {
  id: "fee",
  title: "$4 fee in the order total",
  builder: pax,
  state: "asks",
  since: at("16:31"),
  questions: [
    {
      id: "fee-scope",
      text: "Does the $4 fee apply per plant or per order?",
      choices: ["Per plant", "Per order"],
    },
  ],
};

const crewBuilding = (feePiece: ProcessPiece): WorkCardInput => ({
  place: "chapter",
  title: "Offer gift wrapping at checkout",
  process: {
    ...work,
    crew,
    at: "building",
    plan: { at: at("14:04") },
    pieces: [
      { id: "wrap", title: "Wrap option in the cart", builder: theo, state: "running" },
      { id: "slip", title: "Wrapped mark on the packing slip", builder: edda, state: "running" },
      feePiece,
      { id: "tests", title: "Checkout tests for wrapping", builder: theo, state: "queued" },
    ],
  },
});

/**
 * Accepted, then broken against main, as HQ's record says it: its check stops failed and the step
 * is Dana's, "Ask Opal to fix it" (HQ's Work ask), where the moment alone read a check running.
 */
const theme = "Sort the guestbook's entries newest first";
const brokenOnMain = {
  process: {
    ...work,
    at: "checking",
    accepted: { by: dana, at: at("14:20") },
    check: [{ name: "Preview", state: "failed" }],
    hold: {
      word: "no longer builds on main",
      failed: true,
      who: { kind: "person", person: dana },
      press: { act: "ask-to-fix", label: "Ask Opal to fix it", look: "primary" },
    },
  },
} as const satisfies Pick<WorkCardInput, "process">;

/**
 * Checked, then held by GitHub's lost connection (HQ's C13): Dana's step with Reconnect GitHub
 * where HQ asks her to reconnect, else a waiting row naming the role that may.
 */
const hours = "Show opening hours";
type GithubHold = NonNullable<Extract<WorkProcess, { at: "checked" }>["hold"]>;
const githubDisconnected = (who: GithubHold["who"]) =>
  ({
    place: "chat",
    title: hours,
    draft: 22,
    process: {
      ...work,
      at: "checked",
      accepted: { by: dana, at: at("14:20") },
      checkTookMs: 160_000,
      checkParts: 3,
      merger: { kind: "person", person: dana },
      hold: {
        word: "can’t merge · GitHub disconnected",
        failed: false,
        who,
        ...(who.kind === "person"
          ? { press: { act: "reconnect-github", label: "Reconnect GitHub…", look: "primary" } }
          : {}),
      },
    },
  }) as const satisfies WorkCardInput;

const draft = { ...work, at: "draft", site: "open-draft-site" } as const;
const sortDraft: WorkProcess = { ...draft, tookMs: 380_000, draft: 13 };

/**
 * Lark combined Dana's phone work into one Draft, #25: HQ offers Dana its Accept, and none on #21,
 * whose work #25 now holds.
 */
const phoneAccept = [{ act: "accept-draft", label: "Accept" }] as const;

export const workCardStates = {
  "held-beside-holder": {
    rows: [
      card("phone", {
        place: "chat",
        title: "Polish the shop on phones",
        draft: 25,
        process: { ...draft, tookMs: 21 * 60_000, draft: 25, accepts: phoneAccept, mayDrop: true },
      }),
      card(
        "menu",
        {
          place: "chat",
          title: "Fold the menu into one button on phones",
          draft: 21,
          process: { ...draft, tookMs: 6 * 60_000, draft: 21, accepts: [], heldBy: 25 },
        },
        [],
      ),
    ],
  },
  "p2-asked": { rows: [card("footer", building(footer, 40_000), dropAsk)] },
  "p3-draft": {
    rows: [
      card("footer", {
        place: "chat",
        title: footer,
        draft: 11,
        process: { ...draft, tookMs: 380_000, draft: 11, mayDrop: true },
      }),
    ],
  },
  // HQ offers this reader no Drop: the step's one quiet press asks Lark, and its ··· has no Drop.
  "p3-draft-no-drop": {
    rows: [
      card(
        "footer",
        {
          place: "chat",
          title: footer,
          draft: 11,
          process: { ...draft, tookMs: 380_000, draft: 11 },
        },
        [],
      ),
    ],
  },
  "p7-taken": {
    rows: [
      chapter("Show opening hours", "working"),
      card("hours", {
        place: "chapter",
        title: "Show opening hours",
        process: { ...work, at: "building", tookMs: 40_000 },
      }),
    ],
  },
  "p8-left": {
    rows: [
      card(
        "date",
        {
          place: "chat",
          title: "Show the delivery date in the cart",
          process: { ...work, at: "left", tookMs: 192_000 },
        },
        dropAsk,
      ),
    ],
  },
  "p46-draft": {
    rows: [
      // Its Board lane says In progress; its head stands where its Draft does: Dana's Accept.
      chapter("Offer gift wrapping at checkout", "working", undefined, {
        stop: 1,
        word: "Ready to accept",
        tone: "attention",
        pulse: false,
        waits: true,
      }),
      card("wrap", {
        place: "chapter",
        title: "Offer gift wrapping at checkout",
        draft: 12,
        process: { ...draft, crew, tookMs: 38 * 60_000, draft: 12 },
      }),
    ],
  },
  // The Mate worked a task that Dana also gave its crew: the chapter holds both, the Mate's own
  // Draft and the crew's run, each its own card; the crew's plan waits on Dana's Accept, its ···
  // holds Stop.
  "crew-beside-own": {
    rows: [
      chapter("Show opening hours", "working", undefined, {
        stop: 1,
        word: "Ready to accept",
        tone: "attention",
        pulse: false,
        waits: true,
      }),
      card("hours", {
        place: "chapter",
        title: "Show opening hours",
        draft: 14,
        process: { ...draft, tookMs: 9 * 60_000, draft: 14 },
      }),
      card(
        "hours-crew",
        {
          place: "chapter",
          title: "Show opening hours",
          process: {
            ...work,
            crew,
            at: "plan",
            pieces: [
              { id: "hours-data", title: "Opening hours in the shop's settings", builder: theo },
              { id: "hours-footer", title: "Opening hours in the footer", builder: pax },
            ],
          },
        },
        stop,
      ),
    ],
  },
  // Pax built the pot size on the storefront; Lark opened #15 for it, Dana's to accept.
  "p52-draft": {
    rows: [
      card("pot", {
        place: "chat",
        title: "Pot size on plant cards",
        draft: 15,
        process: {
          ...draft,
          tookMs: 365_000,
          draft: 15,
          part: { builder: pax, place: "storefront", check: "done" },
        },
      }),
    ],
  },
  "crew-all-in": {
    rows: [
      card(
        "wrap",
        {
          place: "chapter",
          title: "Offer gift wrapping at checkout",
          process: { ...work, crew, at: "opening", plan: { at: at("14:04") }, finish: "lead" },
        },
        finishOrStop,
      ),
    ],
  },
  "p74-crew-asks": {
    rows: [
      card("wrap", crewBuilding(fee), stop),
      upNext("Remember the last address at checkout"),
      upNext("Show the pot size in the cart"),
    ],
  },
  "p76-folded": {
    rows: [
      chapter("Add a plant finder", "merged", "merged"),
      folded("finder", {
        place: "chapter",
        title: "Add a plant finder",
        draft: 10,
        process: {
          ...work,
          at: "merged",
          inMainAt: at("11:30"),
          onGithub: true,
          stage: "done",
          stageBuildMs: 84_000,
          release: { tag: "v0.4.2", state: "ready" },
        },
      }),
      chapter("Show care tips on each plant", "review", "checked"),
      folded("tips", {
        place: "chapter",
        title: "Show care tips on each plant",
        draft: 9,
        process: {
          ...work,
          at: "checked",
          accepted: { by: dana, at: at("13:20") },
          checkTookMs: 160_000,
          checkParts: 3,
          merger: { kind: "person", person: dana },
        },
      }),
      card("sort", {
        place: "chat",
        title: "Sort the plant list by price",
        draft: 13,
        process: sortDraft,
      }),
    ],
  },
  "hq-broken-on-main": {
    rows: [
      chapter(theme, "review", undefined, {
        stop: 2,
        word: "No longer builds on main",
        tone: "attention",
        pulse: false,
        waits: true,
      }),
      folded("theme", { place: "chapter", title: theme, draft: 9, ...brokenOnMain }),
      card("guest", {
        place: "chat",
        title: "Thank each guest by name once they sign",
        draft: 7,
        ...brokenOnMain,
      }),
    ],
  },
  "hq-github-disconnected": {
    rows: [card("hours", githubDisconnected({ kind: "person", person: dana }))],
  },
  "hq-github-disconnected-member": {
    rows: [card("hours", githubDisconnected({ kind: "role", words: "an Owner or Admin" }))],
  },
  "hq-any-merger": {
    rows: [
      card("tips", {
        place: "chat",
        title: "Show care tips on each plant",
        draft: 9,
        process: {
          ...work,
          at: "checked",
          accepted: { by: dana, at: at("13:20") },
          checkTookMs: 160_000,
          checkParts: 3,
          merger: { kind: "role", words: "a merger" },
        },
      }),
    ],
  },
  "p79-chat-while-crew": {
    rows: [card("button", building("Use the new button on three pages", 25_000), dropAsk)],
  },
  "p32-up-next": {
    rows: [
      card(
        "wrap",
        crewBuilding({
          id: "fee",
          title: "$4 fee in the order total",
          builder: pax,
          state: "running",
        }),
        stop,
      ),
      upNext("Remember the last address at checkout"),
    ],
  },
  // A Mate of several crews whose leads look alike: each card in the chat names its crew.
  "crew-in-chat": {
    rows: [
      card(
        "wrap",
        {
          ...crewBuilding({ ...fee, state: "running" }),
          place: "chat",
          title: "Offer gift wrapping at checkout",
        },
        stop,
      ),
      card(
        "long",
        {
          ...crewBuilding({ ...fee, state: "running" }),
          place: "chat",
          title: "Let readers mark a book as finished and keep that list for a month",
        },
        stop,
      ),
      card("draft", {
        place: "chat",
        title: "Let readers mark a book as finished and keep that list for a month",
        draft: 12,
        process: { ...draft, crew, tookMs: 38 * 60_000, draft: 12 },
      }),
    ],
  },
} satisfies Record<string, WorkCardColumn>;
