/**
 * One crew's run read once and told in every place at once, so a look compares what each says of
 * how far it is.
 */
import type { CrewTask } from "@t3tools/contracts";
import type { ReactNode } from "react";

import { CrewTaskStill, stillCrew, stillTabLineUp } from "~/components/ask/__fixtures__/crewTask";
import type { CrewRunCardInput } from "~/components/ask/crewRunCard.logic";
import { AppBarView } from "~/components/chat/appBar/AppBar";
import { CrewsCard } from "~/components/chat/appBar/CrewsCard";
import { Card } from "~/components/ui/card";
import { Popover } from "~/components/ui/popover";
import { Text } from "~/components/ui/text";
import { CrewPulseRow } from "~/components/zerops/crew/CrewPulseRow";
import { CrewSection } from "~/components/zerops/crew/CrewSection";

import { crewsOf, harnessAppBar, QUIET_BAR } from "./app-bar.fixtures";
import {
  ALL_IN,
  CrewAtTaskStill,
  made,
  REVIEW_WAITS,
  runWith,
  SEVEN,
} from "./crew-at-task.fixtures";
import { face, line } from "./crew-line.fixtures";
import { FRAME } from "./crew-task.fixtures";
import { ON_TASK, seatsOf, workRow } from "./crews-card.fixtures";
import { MenuMateStill } from "./crews-in-place.fixtures";

const nothing = () => {};

interface Far {
  readonly run: CrewRunCardInput;
  /** Whoever of it works or asks, in the words its line says. */
  readonly words: string;
  readonly state?: "works" | "asks" | "waits";
}

const TITLES = [
  "Grid: every product on one page",
  "Pictures: three sizes of each",
  "Search: find a product by its name",
  "Product page: every picture opens and closes",
  "Filters: size, colour and price in one row",
  "Phone: the grid under a thumb",
  "Stock: nobody buys what is already gone",
  "Prices: in the shopper's currency",
  "Sort: by price and by what is new",
  "Badges: sold out and the last few",
  "Zoom: a closer look at a picture",
  "Compare: two products side by side",
];
const ASKED = "Should sold-out sizes still show in the filter, greyed out?";
const BUILDERS = ["kit", "mira", "theo", "edda", "pax"];

/** A run whose pieces stand in `states`, a builder each in turn. */
const farRun = (
  id: Parameters<typeof runWith>[0],
  states: ReadonlyArray<CrewTask["state"]>,
  working: ReadonlyArray<string>,
  /** The piece whose builder asks the person, in place of the drawn run's own. */
  asks?: { readonly piece: number; readonly by: string },
): CrewRunCardInput =>
  runWith(
    id,
    (at) => ({
      crewmates: SEVEN,
      // Nobody is in a turn while it is paused, its reviewer included.
      ...(id === "paused"
        ? {
            pulse: {
              kind: "waits" as const,
              on: "paused" as const,
              since: "2026-12-27T09:46:00.000Z",
              who: [],
            },
          }
        : {}),
      attention:
        asks === undefined
          ? []
          : at.attention.map((each) => ({
              ...each,
              handle: asks.by,
              taskId: `made-${String(asks.piece)}`,
            })),
      board: {
        tasks: states.map((state, index) =>
          made(index + 1, TITLES[index]!, BUILDERS[index % BUILDERS.length]!, state, {
            ...(state === "review" ? { reviewing: ["vale"] } : {}),
            ...(state === "blocked" ? { question: ASKED } : {}),
          }),
        ),
      },
    }),
    { working: new Set(working) },
  );

function Place({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="grid min-w-0 content-start gap-2" data-place={title}>
      <Text render={<h2 />} variant="meta">
        {title}
      </Text>
      {children}
    </section>
  );
}

export function CrewHowFarScene({ run: drawn, words, state = "works" }: Far) {
  const pieces = (drawn.crew?.board.tasks ?? []).filter(
    (task) => task.reviews === undefined && task.state !== "discarded",
  );
  const counts = {
    done: pieces.filter((task) => task.state === "landed").length,
    review: pieces.filter((task) => task.state === "review").length,
    total: pieces.length,
  };
  // A task of one piece has no figure.
  const progress = counts.total > 1 ? counts : undefined;
  const input: CrewRunCardInput =
    drawn.crew == null || progress === undefined
      ? drawn
      : { ...drawn, crew: { ...drawn.crew, progress } };
  const card = { run: input, piecesOpen: true };
  const crew = stillCrew(card, FRAME);
  if (crew === null) return null;
  const paused = state === "waits";
  const seats = seatsOf(crew);
  const crews = crewsOf(
    [
      {
        id: "main",
        name: crew.name,
        doing: ON_TASK,
        seats,
        ...(progress === undefined ? {} : { progress }),
        ...(paused ? { paused: true as const } : {}),
      },
    ],
    { main: workRow("task", FRAME.task) },
  )!;
  const active = seats.filter((seat) => seat.working || seat.asks);
  const faces = active.length === 0 ? seats.slice(0, 1) : active;
  return (
    <div
      className="grid content-start items-start gap-8 bg-background p-6 max-sm:p-4 lg:grid-cols-[29rem_minmax(0,1fr)]"
      data-scene
    >
      <div className="grid min-w-0 content-start gap-8">
        <Place title="Menu">
          <div className="rounded-card bg-sidebar p-2 text-sidebar-foreground [--menu-ground:var(--color-sidebar)]">
            <MenuMateStill
              row={{
                project: "Shop",
                mate: FRAME.mate.name,
                tint: "slate",
                line: words,
                ...(paused ? { age: "14m" } : { works: 24 }),
                crew: seats,
                progress,
                paused,
              }}
            />
          </div>
        </Place>
        <Place title="Overview">
          <Card size="sm">
            <CrewPulseRow
              line={line(14, {
                state,
                words,
                faces: faces
                  .slice(0, 3)
                  .map((seat) =>
                    face(
                      seat.handle,
                      seat.tint,
                      seat.asks ? "needs" : seat.working ? "working" : "idle",
                    ),
                  ),
                more: Math.max(0, faces.length - 3),
                progress: progress ?? null,
              })}
            />
          </Card>
        </Place>
        <Place title="Crew tab">
          <CrewSection
            error={null}
            ghostMenu={undefined}
            line={{ kind: "work" }}
            lineUp={stillTabLineUp(seats)}
            lock={null}
            name={crew.name}
            onFace={nothing}
            onName={nothing}
            onRemoveFace={undefined}
            presses={{
              busy: false,
              mateName: FRAME.mate.name,
              give: { tasks: [], giving: null, onGive: nothing, onNewTask: nothing, held: null },
              work: {
                title: FRAME.task,
                count: null,
                meter: progress !== undefined && crew.end?.kind === "meter" ? crew.end.meter : null,
                need: null,
                onOpen: nothing,
                onAnswer: nothing,
              },
              onPutBack: null,
              onFix: nothing,
              onNeed: nothing,
              onEdit: nothing,
              onDone: nothing,
              onRemoveCrew: nothing,
              onRemove: nothing,
              onKeep: nothing,
              onCreate: nothing,
              creating: false,
              onCancel: nothing,
              asksFirst: { on: false, offered: false, onChange: nothing },
            }}
            removable={null}
          />
        </Place>
      </div>
      <div className="grid min-w-0 content-start gap-8">
        <Place title="Top bar">
          <AppBarView
            {...harnessAppBar({
              mate: {
                name: FRAME.mate.name,
                tint: "slate",
                state: paused ? "idle" : "working",
              } as never,
              project: { name: "Shop" },
            })}
            bar={{ ...QUIET_BAR, crew: crews }}
            crewmate={null}
            here="mate"
          />
        </Place>
        <Place title="The panel it opens">
          <Popover>
            <div className="w-fit max-w-full overflow-hidden rounded-card bg-popover shadow-popup ring-1 ring-border">
              <CrewsCard
                atTask={(_, row) => <CrewAtTaskStill card={card} row={row} />}
                crews={crews.crews}
                mateName={FRAME.mate.name}
                onCrew={nothing}
                onCrewTab={nothing}
                onFace={() => nothing}
                rowOf={(row) => ({ ...row, said: null, onOpen: nothing })}
                you={FRAME.you}
              />
            </div>
          </Popover>
        </Place>
        <Place title="The task's card">
          <div className="max-w-176">
            <CrewTaskStill frame={FRAME} state={card} />
          </div>
        </Place>
      </div>
    </div>
  );
}

export const crewHowFarScenes = {
  "far-nothing": {
    run: farRun(
      "working",
      ["working", "working", "queued", "queued", "queued", "queued"],
      ["kit", "mira"],
    ),
    words: "2 working",
  },
  "far-review": { run: REVIEW_WAITS, words: "Nell is working" },
  "far-some": {
    run: farRun(
      "working",
      ["landed", "landed", "review", "review", "working", "queued"],
      ["pax", "vale"],
    ),
    words: "2 working",
  },
  "far-waits": {
    run: farRun(
      "question",
      ["landed", "landed", "review", "blocked", "working", "queued"],
      ["pax", "vale"],
      { piece: 4, by: "edda" },
    ),
    words: "Edda asks you",
    state: "asks",
  },
  "far-paused": {
    run: farRun("paused", ["landed", "review", "review", "working", "queued", "queued"], []),
    words: "The crew is paused",
    state: "waits",
  },
  "far-all": { run: ALL_IN, words: "Nell is working" },
  "far-one": { run: farRun("working", ["working"], ["kit"]), words: "Kit is working" },
  "far-twelve": {
    run: farRun(
      "working",
      [
        "landed",
        "landed",
        "landed",
        "landed",
        "review",
        "review",
        "review",
        "working",
        "working",
        "working",
        "queued",
        "queued",
      ],
      ["theo", "edda", "pax", "vale"],
    ),
    words: "4 working",
  },
} satisfies Record<string, Far>;
