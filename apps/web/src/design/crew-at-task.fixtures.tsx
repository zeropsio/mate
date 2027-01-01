/**
 * A crew at its task from its own side, for every page that opens the crews' card: five who build,
 * a lead and a reviewer, on a plan with pieces in every state; and a small crew of two.
 */
import { minutesAgo } from "@t3tools/client-runtime/zerops/__fixtures__/kitClock";
import { withCrewWork } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import type { CrewTask, Crewmate } from "@t3tools/contracts";

import { type CrewTaskCardState, stillCrew } from "~/components/ask/__fixtures__/crewTask";
import { CrewAtTask } from "~/components/ask/CrewAtTask";
import type { CrewCardActions } from "~/components/ask/crewOnCard.logic";
import type { CrewRunCardInput } from "~/components/ask/crewRunCard.logic";
import { type MatePopoverRow, WorkLead } from "~/components/chat/appBar/AppBarPopovers";

import { FRAME, run } from "./crew-task.fixtures";

const nothing = () => {};

/** The run of `id` under another crew and other pieces. */
export const runWith = (
  id: Parameters<typeof run>[0],
  crew: (
    at: NonNullable<CrewRunCardInput["crew"]>,
  ) => Partial<NonNullable<CrewRunCardInput["crew"]>>,
  rest: Partial<CrewRunCardInput> = {},
): CrewRunCardInput => {
  const input = run(id);
  return { ...input, crew: withCrewWork({ ...input.crew!, ...crew(input.crew!) }), ...rest };
};

const BUILDING = run("working").crew!;
const builder = (
  handle: string,
  displayName: string,
  tint: Crewmate["tint"],
  runsOn: Partial<Pick<Crewmate, "login" | "model" | "effort">> = {},
): Crewmate => ({
  ...BUILDING.crewmates.find((each) => each.handle === "frontend")!,
  model: "claude-opus-5-6",
  effort: "high",
  handle,
  displayName,
  tint,
  ...runsOn,
});
const CODEX = BUILDING.crewmates.find((each) => each.handle === "erik")!.login;
/** Five who build, a lead and a reviewer: the crew a long task has. */
export const SEVEN: ReadonlyArray<Crewmate> = [
  ...BUILDING.crewmates.filter((each) => each.kind === "lead"),
  builder("kit", "Kit", "coral"),
  builder("mira", "Mira", "olive", { effort: "medium" }),
  builder("theo", "Theo", "rose", { effort: "max" }),
  builder("edda", "Edda", "sand", { login: CODEX, model: null, effort: null }),
  builder("pax", "Pax", "amber", { effort: "low" }),
  { ...BUILDING.crewmates.find((each) => each.kind === "reader")!, tint: "slate" },
];
const TASK_OF = BUILDING.board.tasks.find((each) => each.id === "piece-3")!;
export const made = (
  n: number,
  title: string,
  owner: string,
  state: CrewTask["state"],
  rest: Partial<CrewTask> = {},
): CrewTask => ({
  ...TASK_OF,
  id: `made-${String(n)}`,
  number: 200 + n,
  title,
  owner,
  state,
  ...rest,
});
/** Its reviewer's own task on the piece it checks: how long the check has taken is that task's. */
const REVIEW_OF_13 = made(17, "Review: Product page", "vale", "working", {
  reviews: "made-13",
  startedAt: minutesAgo(6),
});
/** What each of them does this moment, at the piece that is theirs. */
const AT_WORK_DOING = {
  kit: { words: "Running the filter's tests", since: minutesAgo(1) },
  mira: { words: "Checking the grid on a phone's width", since: minutesAgo(2) },
  edda: { words: "Reading stock.service.ts", since: minutesAgo(1) },
  pax: { words: "Editing EmptyCart.tsx", since: minutesAgo(3) },
  vale: { words: "Running the product page's tests", since: minutesAgo(2) },
};
export const AT_WORK = runWith(
  "working",
  () => ({
    crewmates: SEVEN,
    board: {
      tasks: [
        made(1, "Grid: every product on one page", "kit", "landed"),
        made(2, "Pictures: three sizes of each", "mira", "landed"),
        made(3, "Search: find a product by its name", "theo", "landed"),
        made(4, "Zoom: a closer look at a picture", "edda", "landed"),
        made(5, "Badges: sold out and the last few", "pax", "landed"),
        made(6, "Prices: in the shopper's currency", "kit", "landed"),
        made(7, "Sort: by price and by what is new", "mira", "discarded"),
        made(8, "Compare: two products side by side", "theo", "discarded"),
        made(9, "Filters: size, colour and price in one row", "kit", "working"),
        made(10, "Phone: the grid under a thumb", "mira", "working"),
        made(11, "Stock: nobody buys what is already gone", "edda", "working"),
        made(12, "Empty pages say what to do next, then the cart as well", "pax", "working"),
        made(13, "Product page: every picture opens and closes again", "theo", "review", {
          reviewing: ["vale"],
        }),
        made(
          14,
          "Filters: what was picked last time, and a way to clear it all at once",
          "kit",
          "queued",
        ),
        made(15, "Product page: three more products under each", "theo", "queued"),
        // It waits for another builder's piece.
        made(16, "Sold out: what else to buy", "edda", "queued", { dependsOn: ["made-12"] }),
        REVIEW_OF_13,
      ],
    },
  }),
  { working: new Set(["kit", "mira", "edda", "pax", "vale"]), doing: AT_WORK_DOING },
);
const QUESTION = run("choice").crew!.attention[0]!;
const { pax: _asks, ...DOING_BUT_PAX } = AT_WORK_DOING;
/** The same crew at the same work, and one of its builders asks the reader something. */
export const ASKS = runWith(
  "working",
  () => ({
    crewmates: SEVEN,
    attention: [{ ...QUESTION, id: "question:made-12", handle: "pax", taskId: "made-12" }],
    board: {
      tasks: AT_WORK.crew!.board.tasks.map((task) =>
        task.id === "made-12"
          ? { ...task, state: "blocked" as const, question: QUESTION.text }
          : task,
      ),
    },
  }),
  { working: new Set(["kit", "mira", "edda", "vale"]), doing: DOING_BUT_PAX },
);
/** One reviewer has three built pieces: its first review waits for the lead, two are not begun. */
export const REVIEW_WAITS = runWith(
  "working",
  () => ({
    crewmates: SEVEN,
    board: {
      tasks: [
        ...["theo", "kit", "mira"].map((owner, index) =>
          made(
            index + 1,
            [
              "Product page: every picture opens and closes again",
              "Filters: size, colour and price in one row",
              "Phone: the grid under a thumb",
            ][index]!,
            owner,
            "review",
            { reviewing: ["vale"], standing: "checking" },
          ),
        ),
        made(4, "Stock: nobody buys what is already gone", "edda", "queued"),
        made(5, "Prices: in the shopper's currency", "kit", "queued", { dependsOn: ["made-1"] }),
        made(6, "Sort: by price and by what is new", "mira", "queued", { dependsOn: ["made-2"] }),
        ...[1, 2, 3].map((n) =>
          made(10 + n, `Review piece ${String(n)}`, "vale", n === 1 ? "blocked" : "queued", {
            reviews: `made-${String(n)}`,
            standing: n === 1 ? "asks-lead" : "next",
          }),
        ),
      ],
    },
  }),
  { working: new Set(["lead"]) },
);
/** Nobody's turn runs: the one thing that moves is the check of a piece its builder is done with. */
export const CHECKS_RUN = runWith(
  "working",
  () => ({
    crewmates: SEVEN.filter(({ handle }) => !["theo", "edda", "pax"].includes(handle)),
    pulse: { kind: "works" as const, since: minutesAgo(2), who: [], step: "checking" as const },
    board: {
      tasks: [
        made(1, "Grid: every product on one page", "kit", "landed"),
        made(2, "Pictures: three sizes of each", "kit", "landed"),
        made(3, "Search: find a product by its name", "kit", "landed"),
        made(
          4,
          "Filters: one order of parts, the menus, the footer and the search",
          "kit",
          "merging",
          {
            standing: "checking",
          },
        ),
        made(5, "Phone: the grid under a thumb", "mira", "queued", { dependsOn: ["made-4"] }),
        made(6, "Empty pages say what to do next", "mira", "queued"),
        made(7, "Sort: by price and by what is new", "kit", "queued"),
      ],
    },
  }),
  { working: new Set<string>() },
);
/** One of two builders is done and has not begun the next, the other's piece is being reviewed. */
export const ONE_ENDED = runWith(
  "working",
  () => ({
    crewmates: SEVEN.filter(({ handle }) => !["theo", "edda", "pax"].includes(handle)),
    board: {
      tasks: [
        made(1, "Grid: every product on one page", "kit", "landed"),
        made(2, "Pictures: three sizes of each", "mira", "landed"),
        made(3, "Search: find a product by its name", "kit", "landed"),
        made(4, "Zoom: a closer look at a picture", "mira", "landed"),
        made(5, "Badges: sold out and the last few", "kit", "landed"),
        made(6, "Prices: in the shopper's currency", "mira", "landed"),
        made(7, "Compare: two products side by side", "kit", "discarded"),
        made(13, "Product page: every picture opens and closes again", "kit", "review", {
          reviewing: ["vale"],
        }),
        made(8, "Side menu: space between the items, and three repairs", "mira", "landed"),
        made(9, "Filters: size, colour and price in one row", "kit", "queued"),
        made(10, "Phone: the grid under a thumb", "kit", "queued"),
        made(11, "Stock: nobody buys what is already gone", "mira", "queued"),
        made(12, "Empty pages say what to do next", "mira", "queued"),
        REVIEW_OF_13,
      ],
    },
  }),
  { working: new Set(["vale"]), doing: { vale: AT_WORK_DOING.vale } },
);
/** Accepted a moment ago: one of the five has begun. */
export const BEGUN = runWith(
  "working",
  () => ({
    crewmates: SEVEN,
    board: {
      tasks: [
        made(1, "Grid: every product on one page", "kit", "working"),
        made(2, "Pictures: three sizes of each", "mira", "queued"),
        made(3, "Search: find a product by its name", "theo", "queued"),
        made(4, "Zoom: a closer look at a picture", "edda", "queued"),
        made(5, "Badges: sold out and the last few", "pax", "queued"),
        made(6, "Prices: in the shopper's currency", "kit", "queued"),
        made(7, "Sort: by price and by what is new", "mira", "queued"),
        made(8, "Filters: size, colour and price in one row", "kit", "queued"),
      ],
    },
  }),
  { working: new Set(["kit"]) },
);
/** Every piece in, two taken off the plan on the way: its lead brings the task to an end. */
export const ALL_IN = runWith(
  "working",
  () => ({
    crewmates: SEVEN,
    board: {
      tasks: AT_WORK.crew!.board.tasks.filter(
        (task) => task.state === "landed" || task.state === "discarded",
      ).map((task) => ({ ...task })),
    },
  }),
  { working: new Set(["lead"]) },
);
export const SMALL = runWith(
  "working",
  (at) => ({
    crewmates: at.crewmates.filter(({ handle }) => handle === "lead" || handle === "frontend"),
    board: {
      tasks: [
        made(1, "Grid: every product on one page", "frontend", "landed"),
        made(2, "Filters: size, colour and price in one row", "frontend", "working"),
        made(3, "Empty pages say what to do next", "frontend", "queued"),
      ],
    },
  }),
  { working: new Set(["frontend"]) },
);

export const STILL_CREW_ACTIONS: CrewCardActions = {
  onPress: nothing,
  onReply: nothing,
  onMenu: nothing,
  onPiece: nothing,
  faces: FRAME.faces,
  onOpenChat: nothing,
  faceOpens: () => nothing,
};

/** The crews' card's own part of a crew at its task, in the state its run is in. */
export function CrewAtTaskStill({
  card = { run: AT_WORK },
  row,
}: {
  readonly card?: CrewTaskCardState;
  readonly row: MatePopoverRow;
}) {
  const crew = stillCrew(card, FRAME);
  return crew === null ? null : (
    <CrewAtTask
      actions={STILL_CREW_ACTIONS}
      crew={crew}
      refused={null}
      task={{ mark: <WorkLead row={row} />, title: row.title, onOpen: nothing }}
    />
  );
}
