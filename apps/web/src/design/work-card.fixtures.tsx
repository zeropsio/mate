import type { MateTaskSource } from "@t3tools/contracts";
import type { PieceProcess, WorkProcess } from "@t3tools/client-runtime/zerops/work/processSteps";
import type { WorkCardInput } from "@t3tools/client-runtime/zerops/work/workCard";
import type { Says } from "@t3tools/shared/says";
import type { ComponentProps, ReactElement } from "react";

import { HandedPieceCard } from "~/components/chat/BuilderPieceRow";
import { MergedLiveLine } from "~/components/chat/ChangeWorkCard";
import { DraftlessLeftLine } from "~/components/chat/DraftlessWorkRow";
import { TaskChapterView } from "~/components/zerops/MateTaskCard";
import { ChangeCard } from "~/components/zerops/process/ChangeCard";
import { UpNextRow } from "~/components/zerops/process/UpNextRow";

import { exampleProcess } from "@t3tools/client-runtime/zerops/work/__fixtures__/exampleWork";
import { at, crew, dana, hqStep, lark, pax, readerAt } from "./work.fixtures";

/** One state's column: the chapter heads, cards and folded rows it stands, top to bottom. */
export interface WorkCardColumn {
  readonly rows: ReadonlyArray<{ readonly key: string; readonly element: ReactElement }>;
}

/** Dana reads every state at 16:40, so waits read the same on every look. */
const reader = readerAt("16:40");
const work = { process: "work", mate: lark, owner: dana } as const;

const nothing = () => {};

/** What its path's tips name. */
const PLANT_SHOP = { app: "plant-shop" } as const;

/**
 * A piece of work's change card, open, as the conversation draws it; with no Draft yet, known by
 * its Board task or only by the request (`knownBy`).
 */
function card(key: string, input: WorkCardInput, knownBy?: "task" | "request") {
  return {
    key,
    element: (
      <ChangeCard
        facts={PLANT_SHOP}
        knownBy={knownBy}
        minimised={false}
        number={input.draft}
        onMinimised={nothing}
        onOpen={nothing}
        onPress={nothing}
        process={exampleProcess(input.process)}
        reader={reader}
        title={input.title}
        waits={"step" in input.process && input.process.step.waits}
      />
    ),
  };
}

/** A piece the builder was handed, in the builder's conversation. */
function handed(
  key: string,
  title: string,
  process: PieceProcess,
  acts: boolean,
  acceptWaits: ComponentProps<typeof HandedPieceCard>["acceptWaits"] = null,
) {
  return {
    key,
    element: (
      <HandedPieceCard
        acceptWaits={acceptWaits}
        acts={acts}
        doneAt="10:12 AM"
        mateName="Fern"
        onAccept={nothing}
        onChange={nothing}
        onOpen={nothing}
        owner="Dana Novak"
        process={process}
        title={title}
      />
    ),
  };
}

/** An older chapter's change: its change card folded to one row, as every place draws it. */
function folded(key: string, input: WorkCardInput) {
  return {
    key,
    element: (
      <ChangeCard
        facts={PLANT_SHOP}
        minimised
        number={input.draft}
        onMinimised={nothing}
        onOpen={nothing}
        onPress={nothing}
        process={exampleProcess(input.process)}
        reader={reader}
        title={input.title}
        waits={"step" in input.process && input.process.step.waits}
      />
    ),
  };
}

const upNext = (title: string, stands?: Says) => ({
  key: title,
  element: <UpNextRow crewOn={null} onOpen={nothing} stands={stands} title={title} />,
});

/** HQ's answers to why a taken task has not begun, as its Board sends them. */
const notBegun = { word: "not-begun", label: "Not begun", moving: false, since: null, seen: null };
const NOT_BEGUN_WHY: Says = {
  ...notBegun,
  line: "Lark could not begin it: Claude Code’s login on this project no longer works. Sign in again.",
  tone: "danger",
};
const NOT_BEGUN: Says = {
  ...notBegun,
  line: "Lark has it and has not begun. Tell it in the chat, or put it back.",
  tone: "warning",
};
const WAITS_FOR_UPDATE: Says = {
  word: "mate-old",
  label: "Waits for an update",
  line: "Lark gets it after its update.",
  tone: "neutral",
  moving: true,
  since: null,
  seen: null,
};

const boardTask = (title: string): MateTaskSource => ({ kind: "board", putBy: "u-rhea", title });

/** A taken task's chapter head: where the task came in, its title, who put it, its brief. */
function chapter(
  title: string,
  status: "working" | "review" | "merged",
  linkedStanding?: "checked" | "merged",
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
        task={boardTask(title)}
        text={`${title}\n\nKeep it to what a shopper sees first.`}
      />
    ),
  };
}

const footer = "tidy the footer links, the old ones go nowhere";
const building = (title: string, tookMs: number): WorkCardInput => ({
  title,
  process: { ...work, at: "building", tookMs },
});

/** Pax builds a piece on the storefront in his own conversation, its check his part's. */
const potSize = "Pot size on plant cards";
const ownPiece = (check: "waiting" | "done" | "failed", tookMs: number): WorkProcess => ({
  ...work,
  part: { builder: pax, place: "storefront", check },
  ...(check === "done" ? { at: "opening" as const } : { at: "building" as const }),
  tookMs,
});

/** A piece Pax was handed by the crew's lead, for Dana to accept. */
const wrapSlip = "Wrapped mark on the packing slip";
const handedPiece = (at: PieceProcess["at"], tookMs: number): PieceProcess => ({
  process: "piece",
  id: "slip",
  builder: pax,
  owner: dana,
  at,
  tookMs,
});

/**
 * Accepted, then broken against main, as HQ's record says it: its check stops failed and the step
 * is Dana's, "Ask Opal to fix it" (HQ's Work ask), where the moment alone read a check running.
 */
const theme = "Sort the guestbook's entries newest first";
const brokenOnMain = {
  process: {
    ...work,
    step: hqStep("checked", "no longer builds on main", { tone: "failed", waits: true }),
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

const draft = {
  ...work,
  step: hqStep("making", "ready to accept", { waits: true }),
  at: "draft",
} as const;

export const workCardStates = {
  // #10 merged and live in an earlier turn folds to its chapter break; #15 below it is ready.
  "merged-live": {
    rows: [
      {
        key: "live",
        element: <MergedLiveLine number={10} onOpen={nothing} onRelease={nothing} tag="v0.2.0" />,
      },
      card("pot", {
        title: "Pot size on plant cards",
        draft: 15,
        process: { ...draft, tookMs: 365_000, draft: 15 },
      }),
    ],
  },
  // #10 went live, a roll back took it out, and v0.2.3 brought it back.
  "merged-live-again": {
    rows: [
      {
        key: "live",
        element: (
          <MergedLiveLine again number={10} onOpen={nothing} onRelease={nothing} tag="v0.2.3" />
        ),
      },
    ],
  },
  "p2-asked": { rows: [card("footer", building(footer, 40_000), "request")] },
  "p7-taken": {
    rows: [
      chapter("Show opening hours", "working"),
      card(
        "hours",
        { title: "Show opening hours", process: { ...work, at: "building", tookMs: 40_000 } },
        "task",
      ),
    ],
  },
  "p8-left": {
    rows: [
      {
        key: "date",
        element: (
          <DraftlessLeftLine commits={0} files={3} id="date" mate="Lark" onOpenDraft={nothing} />
        ),
      },
    ],
  },
  "p46-draft": {
    rows: [
      // Its Board lane says In progress; its head stands where its Draft does: Dana's Accept.
      chapter("Offer gift wrapping at checkout", "working"),
      card("wrap", {
        title: "Offer gift wrapping at checkout",
        draft: 12,
        process: { ...draft, crew, tookMs: 38 * 60_000, draft: 12 },
      }),
    ],
  },
  // Pax built the pot size on the storefront; Lark opened #15 for it, Dana's to accept.
  "p52-draft": {
    rows: [
      card("pot", {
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
  "p76-folded": {
    rows: [
      chapter("Add a plant finder", "merged", "merged"),
      folded("finder", {
        title: "Add a plant finder",
        draft: 10,
        process: {
          ...work,
          step: hqStep("merged", "in main"),
          at: "merged",
          inMainAt: at("11:30"),
          onGithub: true,
          stage: "done",
          stageBuildMs: 84_000,
          release: { state: "ready" },
        },
      }),
      chapter("Show care tips on each plant", "review", "checked"),
      folded("tips", {
        title: "Show care tips on each plant",
        draft: 9,
        process: {
          ...work,
          step: hqStep("checked", "accepted by Dana Novak", {
            summary: "ready to merge",
            waits: true,
          }),
          at: "checked",
          accepted: { by: dana, at: at("13:20") },

          merger: { kind: "person", person: dana },
          mayMerge: true,
        },
      }),
    ],
  },
  "hq-broken-on-main": {
    rows: [chapter(theme, "review"), folded("theme", { title: theme, draft: 9, ...brokenOnMain })],
  },
  "p79-chat-while-crew": {
    rows: [card("button", building("use the new button on three pages", 25_000), "request")],
  },
  // The Mate builds one request while a task taken after it waits its turn.
  "p32-up-next": {
    rows: [
      card("button", building("use the new button on three pages", 25_000), "request"),
      upNext("Remember the last address at checkout"),
    ],
  },
  // HQ says why a taken task has not begun.
  "not-begun-why": { rows: [upNext("Remember the last address at checkout", NOT_BEGUN_WHY)] },
  "not-begun": { rows: [upNext("Remember the last address at checkout", NOT_BEGUN)] },
  "waits-for-update": {
    rows: [upNext("Remember the last address at checkout", WAITS_FOR_UPDATE)],
  },
  // Pax's own piece in his conversation: the change card before any Draft, his part's check.
  "own-piece-building": {
    rows: [card("pot", { title: potSize, process: ownPiece("waiting", 125_000) })],
  },
  "own-piece-built": {
    rows: [card("pot", { title: potSize, process: ownPiece("done", 365_000) })],
  },
  "own-piece-failed": {
    rows: [card("pot", { title: potSize, process: ownPiece("failed", 240_000) })],
  },
  // A piece the lead handed Pax: one card of the run, Accept where it waits on the reader.
  "handed-building": { rows: [handed("slip", wrapSlip, handedPiece("building", 95_000), true)] },
  "handed-stopped": { rows: [handed("slip", wrapSlip, handedPiece("stopped", 95_000), true)] },
  // Pax asked Lark for what his copy lacks of the platform: he waits, building nothing.
  "handed-waits-mate": {
    rows: [
      handed("slip", wrapSlip, { ...handedPiece("waits", 95_000), waitsFor: lark.name }, true),
    ],
  },
  "handed-review": { rows: [handed("slip", wrapSlip, handedPiece("review", 410_000), true)] },
  "handed-held": {
    rows: [
      handed("slip", wrapSlip, handedPiece("review", 410_000), true, {
        disabled: true,
        line: "Fern is working here. Accept once its turn ends.",
      }),
    ],
  },
  "handed-reviewing": {
    rows: [
      handed(
        "slip",
        wrapSlip,
        {
          ...handedPiece("review", 410_000),
          reviewer: {
            id: "ines",
            name: "Ines",
            tint: "coral",
            now: true,
            words: "Ines is reviewing it",
          },
        },
        true,
      ),
    ],
  },
  "handed-watcher": { rows: [handed("slip", wrapSlip, handedPiece("review", 410_000), false)] },
  "handed-added": { rows: [handed("slip", wrapSlip, handedPiece("done", 410_000), true)] },
} satisfies Record<string, WorkCardColumn>;
