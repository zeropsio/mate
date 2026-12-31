/**
 * The crews' card under the top bar, and beside it the same crew on its task's card in the
 * conversation: one crew read once, told from its own side and from the work's.
 */
import type {
  MateBarCrewInput,
  MateBarRow,
  MateBarSeat,
} from "@t3tools/client-runtime/zerops/mateBar";
import { ProviderDriverKind } from "@t3tools/contracts";
import type { ReactNode } from "react";

import {
  stillCrew,
  type CrewTaskCardState,
  CrewTaskScene,
  CrewTaskStill,
} from "~/components/ask/__fixtures__/crewTask";
import type { CrewOnCard } from "~/components/ask/crewOnCard.logic";
import { CrewsCard, type CrewCardRun } from "~/components/chat/appBar/CrewsCard";
import { Popover } from "~/components/ui/popover";
import { Text } from "~/components/ui/text";
import { TaskSlot } from "~/components/zerops/crew/TaskSlot";

import { crewsOf } from "./app-bar.fixtures";
import { ALL_IN, AT_WORK, CrewAtTaskStill, REVIEW_WAITS, SMALL } from "./crew-at-task.fixtures";
import { FRAME, run } from "./crew-task.fixtures";

const nothing = () => {};

export const seatsOf = (crew: CrewOnCard): ReadonlyArray<MateBarSeat> =>
  crew.seats.flatMap((seat) =>
    seat.faces.map((face) => ({
      handle: face.handle,
      name: face.name,
      tint: face.tint,
      kind: seat.kind,
      working: face.corner === "working",
      asks: face.corner === "asks",
      chat: null,
    })),
  );
export const ON_TASK = {
  kind: "at-work",
  task: null,
  draft: { number: 11 },
} as unknown as MateBarCrewInput["doing"];

const seat = (name: string, tint: MateBarSeat["tint"], kind: MateBarSeat["kind"]): MateBarSeat => ({
  handle: name.toLowerCase(),
  name,
  tint,
  kind,
  working: false,
  asks: false,
  chat: null,
});
const SITE: MateBarCrewInput = {
  id: "site",
  name: "Website crew",
  doing: { kind: "free" },
  seats: [
    seat("Ines", "sky", "lead"),
    seat("Rui", "amber", "writer"),
    seat("Bo", "coral", "writer"),
  ],
};
const DOCS: MateBarCrewInput = {
  id: "docs",
  name: "Docs crew",
  doing: { kind: "free" },
  seats: [seat("Lark", "olive", "lead"), seat("Opal", "rose", "writer")],
};
const RESTS: CrewCardRun = {
  pieces: [],
  now: {},
  still: null,
  runsOn: {},
};

const RUNS_ON = {
  driver: ProviderDriverKind.make("claudeAgent"),
  words: "Claude Code · Opus 5.6",
  name: "Opus 5.6",
  model: "Opus 5.6",
  note: "Opus 5.6",
  effort: null,
};

interface CrewsCardState {
  /** The crew at its task, as its card in the conversation reads it; `null` for one at rest. */
  readonly card: CrewTaskCardState | null;
  readonly others?: ReadonlyArray<MateBarCrewInput>;
  readonly runs?: Readonly<Record<string, CrewCardRun>>;
  readonly works?: Readonly<Record<string, MateBarRow>>;
  /** The work's side panel, in place of the crew's card. */
  readonly sheet?: boolean;
}

export const workRow = (key: string, title: string): MateBarRow => ({
  key,
  title,
  stop: 1,
  waits: false,
  knownBy: "request",
  open: { kind: "task", taskId: key },
});

function Side({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="grid min-w-0 content-start gap-2">
      <Text render={<h2 />} variant="meta">
        {title}
      </Text>
      {children}
    </section>
  );
}

export function CrewsCardScene({
  card,
  others = [],
  runs = {},
  works = { main: workRow("task", FRAME.task) },
  sheet = false,
}: CrewsCardState) {
  if (sheet && card !== null)
    return (
      <CrewTaskScene
        card={card}
        frame={FRAME}
        panel
        said="Five can build at once, so I gave it to the crew."
      />
    );
  const crew = card === null ? null : stillCrew(card, FRAME);
  const crews = crewsOf(
    [
      ...(crew === null
        ? []
        : [{ id: "main", name: crew.name, doing: ON_TASK, seats: seatsOf(crew) }]),
      ...others,
    ],
    works,
  )!.crews;
  return (
    <div className="flex min-h-screen flex-wrap content-start items-start gap-8 bg-background p-6">
      <Side title="Under the top bar">
        <Popover>
          <div className="w-fit max-w-full overflow-hidden rounded-card bg-popover shadow-popup ring-1 ring-border">
            <CrewsCard
              atTask={(_, row) =>
                card === null ? null : <CrewAtTaskStill card={card} row={row} />
              }
              crews={crews}
              mateName={FRAME.mate.name}
              onCrew={nothing}
              onCrewTab={nothing}
              onFace={() => nothing}
              resting={() => (
                <TaskSlot
                  busy={false}
                  head
                  give={{
                    tasks: [],
                    giving: null,
                    onGive: nothing,
                    onNewTask: nothing,
                    held: null,
                  }}
                  off={false}
                />
              )}
              rowOf={(row) => ({ ...row, said: null, onOpen: nothing })}
              runs={runs}
              you={FRAME.you}
            />
          </div>
        </Popover>
      </Side>
      {card === null ? null : (
        <Side title="In the conversation">
          <div className="w-176 max-w-[calc(100vw-3rem)]">
            <CrewTaskStill frame={FRAME} state={card} />
          </div>
        </Side>
      )}
    </div>
  );
}

export const crewsCardScenes = {
  "crews-at-work": { card: { run: AT_WORK } },
  "crews-asks": { card: { run: run("choice") } },
  "crews-review": { card: { run: run("review") } },
  "crews-review-waits": { card: { run: REVIEW_WAITS } },
  "crews-stopped": { card: { run: run("failed") } },
  "crews-paused": { card: { run: run("paused") } },
  "crews-planning": { card: { run: run("planning") } },
  "crews-plan": { card: { run: run("plan") } },
  "crews-long": { card: { run: run("long") } },
  "crews-all-in": { card: { run: ALL_IN } },
  "crews-small": { card: { run: SMALL } },
  "crews-sheet": { card: { run: AT_WORK }, sheet: true },
  "crews-watch": {
    card: { run: { ...AT_WORK, viewer: { kind: "reads", lock: "reads-along", owner: "Dana" } } },
  },
  "crews-several": {
    card: { run: AT_WORK },
    others: [SITE, DOCS],
    runs: { site: RESTS, docs: RESTS },
    works: {
      main: workRow("task", FRAME.task),
      site: { ...workRow("next", "Say on the home page what the shop sells"), word: "Up next" },
    },
  },
  "crews-rest": {
    card: null,
    others: [SITE],
    runs: { site: { ...RESTS, runsOn: { ines: RUNS_ON, rui: RUNS_ON, bo: RUNS_ON } } },
    works: {},
  },
} satisfies Record<string, CrewsCardState>;
