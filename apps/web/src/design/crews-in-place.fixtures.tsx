/**
 * A Mate's crews where they are always in sight: the menu, the top bar in each of its states and
 * the crews card open, side by side on one page, so one look compares them.
 */
import type { MateBarCrewInput, MateBarSeat } from "@t3tools/client-runtime/zerops/mateBar";
import type { MateTintId } from "@t3tools/shared/brand";
import type { ReactNode } from "react";

import { AppBarView } from "~/components/chat/appBar/AppBar";
import { ProviderDriverKind } from "@t3tools/contracts";
import { CrewsCard, type CrewCardRun } from "~/components/chat/appBar/CrewsCard";
import { Popover } from "~/components/ui/popover";
import { Row as KitRow } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import {
  type CrewRowFacts,
  SidebarCrewFar,
  SidebarCrewMinis,
} from "~/components/zerops/crew/SidebarCrewMinis";
import { FaceCluster } from "~/components/zerops/primitives/FaceCluster";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { MateWorkingTime } from "~/components/zerops/SidebarMateWorkingTime";

import { crewsOf, harnessAppBar, QUIET_BAR } from "./app-bar.fixtures";
import { minutesAgo } from "./time.fixtures";

const seat = (name: string, tint: MateTintId, rest: Partial<MateBarSeat> = {}): MateBarSeat => ({
  handle: name.toLowerCase(),
  name,
  tint,
  kind: "writer",
  working: false,
  asks: false,
  chat: null,
  ...rest,
});
const crew = (
  id: string,
  name: string,
  seats: ReadonlyArray<MateBarSeat>,
  rest: Partial<MateBarCrewInput> = {},
): MateBarCrewInput => ({ id, name, seats, doing: { kind: "free" }, ...rest });
const AT_WORK = {
  kind: "at-work",
  task: null,
  draft: { number: 3 },
} as unknown as MateBarCrewInput["doing"];

const seats = (working: ReadonlyArray<string>, asks: ReadonlyArray<string> = []) =>
  (
    [
      ["Nell", "violet", "lead"],
      ["Kit", "coral", "writer"],
      ["Mira", "olive", "writer"],
      ["Theo", "rose", "writer"],
      ["Edda", "sand", "writer"],
      ["Vale", "slate", "reader"],
    ] as const
  ).map(([name, tint, kind]) =>
    seat(name, tint, { kind, working: working.includes(name), asks: asks.includes(name) }),
  );
const SHOP_CREW = (working: ReadonlyArray<string>, asks: ReadonlyArray<string> = []) =>
  crew("shop", "Shop crew", seats(working, asks), {
    doing: AT_WORK,
    progress: { done: 8, total: 21 },
  });
const SITE = crew("site", "Website crew", [
  seat("Ines", "sky", { kind: "lead" }),
  seat("Rui", "amber"),
  seat("Pax", "coral"),
]);
const SITE_ASKS = {
  ...SITE,
  seats: SITE.seats.map((each) => ({ ...each, asks: each.handle === "rui" })),
};
const DOCS = crew("docs", "Docs crew", [
  seat("Lark", "olive", { kind: "lead" }),
  seat("Opal", "rose"),
]);
const QA = crew("qa", "Test crew", [seat("Bo", "violet", { kind: "lead" }), seat("Cy", "sky")]);

const RUN: CrewCardRun = {
  pieces: [
    {
      taskId: "65",
      title: "Seed packets on the product page",
      handle: "kit",
      moves: true,
      why: null,
      time: { since: minutesAgo(6) },
    },
    {
      taskId: "67",
      title: "Delivery estimates by postcode, with the days a plant can travel",
      handle: "edda",
      moves: true,
      why: null,
      time: { since: minutesAgo(31) },
    },
    {
      taskId: "63",
      title: "Review: A photo for every plant",
      handle: "vale",
      moves: true,
      why: null,
      time: { since: minutesAgo(1) },
    },
  ],
  next: [
    { taskId: "69", title: "Remember the last address", handle: "mira" },
    { taskId: "71", title: "Gift wrapping at checkout", handle: "kit" },
    { taskId: "73", title: "Care tips under each plant", handle: "theo" },
    { taskId: "75", title: "Sort plants by light", handle: "edda" },
    { taskId: "77", title: "Say when a plant is back", handle: "mira" },
    { taskId: "79", title: "A faster first page", handle: "theo" },
  ],
  now: {
    nell: { words: "Reading the three finished pieces", since: minutesAgo(3) },
    kit: { words: "Editing src/pages/Product.tsx", since: minutesAgo(6) },
    edda: { words: "Running the tests", since: minutesAgo(11) },
    vale: { words: "Reading the changes", since: minutesAgo(1) },
  },
  still: null,
  upNext: null,
  runsOn: {
    nell: {
      driver: ProviderDriverKind.make("codex"),
      words: "Codex · GPT-6.3-Astra · High",
      model: "GPT-6.3-Astra High",
    },
    kit: {
      driver: ProviderDriverKind.make("codex"),
      words: "Codex · GPT-6.3-Astra · High",
      model: "GPT-6.3-Astra High",
    },
    edda: {
      driver: ProviderDriverKind.make("claudeAgent"),
      words: "Claude Code · Opus 5.6",
      model: "Opus 5.6",
    },
    vale: {
      driver: ProviderDriverKind.make("codex"),
      words: "Codex · GPT-6.3-Astra · High",
      model: "GPT-6.3-Astra High",
    },
  },
};

const FEN = { name: "Fen", tint: "sky", state: "working" } as const;
const PROJECT = { name: "Garden Shop" };

function Bar({
  crews,
  state = "working",
  open = null,
}: {
  readonly crews: ReadonlyArray<MateBarCrewInput>;
  readonly state?: "working" | "idle";
  readonly open?: { readonly crewId: string; readonly handle: string } | null;
}) {
  return (
    <AppBarView
      {...harnessAppBar({ mate: { ...FEN, state } as never, project: PROJECT })}
      bar={{ ...QUIET_BAR, crew: crewsOf(crews) }}
      crewmate={open === null ? null : { ...open, said: open.handle, menu: null }}
      here={open === null ? "mate" : null}
    />
  );
}

function Scene({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="grid gap-2" data-scene={title}>
      <Text render={<h2 />} variant="meta">
        {title}
      </Text>
      {children}
    </section>
  );
}

interface MenuRow {
  readonly project: string;
  readonly mate: string;
  readonly tint: MateTintId;
  readonly line: ReactNode;
  /** Since when it works, in minutes; else its age in words. */
  readonly works?: number;
  readonly age?: string;
  readonly crew?: ReadonlyArray<MateBarSeat>;
  readonly progress?: { readonly done: number; readonly total: number };
  readonly paused?: boolean;
  /** Sevalel Mates of one project, folded: their faces. */
  readonly faces?: ReadonlyArray<readonly [string, MateTintId, boolean]>;
}
const said = (who: string, words: string) => (
  <>
    <b className="font-medium text-foreground">{`${who}:`}</b> {words}
  </>
);
const OBSERVATORY = [
  seat("Ines", "violet", { kind: "lead", working: true }),
  seat("Rui", "sky"),
  seat("Pax", "coral", { working: true }),
  seat("Moss", "olive", { working: true }),
];
const MENU: ReadonlyArray<MenuRow> = [
  {
    project: "Garden Shop",
    mate: "Fen",
    tint: "sky",
    line: said("Kit", "The seed packets stand on the page"),
    works: 52,
    crew: seats(["Kit", "Edda", "Vale"]),
    progress: { done: 8, total: 21 },
  },
  {
    project: "Observatory",
    mate: "Iris",
    tint: "slate",
    line: said("Moss", "The star map loads in one go"),
    works: 24,
    crew: OBSERVATORY,
    progress: { done: 28, total: 36 },
  },
  {
    project: "Guestbook",
    mate: "Opal",
    tint: "olive",
    line: said("Theo", "Which of the two looks do you want?"),
    works: 6,
    crew: seats(["Kit"], ["Theo"]),
    progress: { done: 2, total: 9 },
  },
  {
    project: "Shop",
    mate: "",
    tint: "rose",
    line: said("Zara", "Moving the form to the new page"),
    works: 2,
    faces: [
      ["Zara", "amber", true],
      ["Fen", "rose", false],
      ["Wren", "sky", false],
    ],
  },
  {
    project: "Waitlist",
    mate: "Zed",
    tint: "amber",
    line: "Moving the form to the new page",
    works: 2,
  },
  {
    project: "Meals",
    mate: "Juno",
    tint: "violet",
    line: "The crew is paused",
    age: "14m",
    crew: seats([]),
    progress: { done: 5, total: 12 },
    paused: true,
  },
  {
    project: "Bookshop",
    mate: "Bodhi",
    tint: "sand",
    line: "The search finds titles without accents",
    age: "3h",
    crew: [seat("Rue", "rose", { kind: "lead" }), seat("Eve", "olive"), seat("Gus", "sand")],
  },
  { project: "Giftbox", mate: "Tess", tint: "coral", line: "You chose Blue.", age: "7h" },
];

const factsOf = (row: MenuRow, crew: ReadonlyArray<MateBarSeat>): CrewRowFacts => ({
  lights: {
    faces: crew.map(({ handle, tint, shape, working, asks }) => ({
      key: handle,
      tint,
      shape,
      state: asks ? ("needs" as const) : working ? ("working" as const) : ("idle" as const),
      quiet: row.progress !== undefined && !asks && !working,
    })),
    more: 0,
    moreAsks: false,
  },
  progress: row.progress,
  paused: row.paused === true,
  known: true,
  asks: false,
  words: "",
  works: undefined,
  said: undefined,
});

function MenuMate({ row }: { readonly row: MenuRow }) {
  const facts = row.crew === undefined ? undefined : factsOf(row, row.crew);
  const works = row.works !== undefined;
  return (
    <KitRow
      badges={
        facts === undefined ? undefined : (
          <>
            <SidebarCrewMinis facts={facts} />
            <SidebarCrewFar facts={facts} />
          </>
        )
      }
      lead={
        row.faces === undefined ? (
          <span className="relative flex size-9 items-center justify-center">
            <MateFace
              className="size-9"
              ring={works}
              size={32}
              state={works ? "working" : "idle"}
              tint={row.tint}
            />
          </span>
        ) : (
          <FaceCluster
            faces={row.faces.map(([key, tint, on]) => ({
              key,
              tint,
              state: on ? ("working" as const) : ("idle" as const),
            }))}
            works
          />
        )
      }
      line={row.line}
      meta={
        row.works === undefined ? (
          row.age
        ) : (
          <MateWorkingTime since={minutesAgo(row.works)} tint={row.faces?.[0]?.[1] ?? row.tint} />
        )
      }
      pressable
      render={<button type="button" />}
      size="lg"
      title={
        <>
          {row.project}
          {row.mate === "" ? null : (
            <span className="font-normal text-muted-foreground"> · {row.mate}</span>
          )}
        </>
      }
    />
  );
}

export function CrewsInPlaceScene() {
  return (
    <div className="flex min-h-screen bg-background">
      <aside
        className="flex shrink-0 flex-col gap-1 border-e border-border bg-sidebar p-2 text-sidebar-foreground [--menu-ground:var(--color-sidebar)]"
        data-sidebar="sidebar"
        style={{ width: 435 }}
      >
        {MENU.map((row) => (
          <MenuMate key={row.mate} row={row} />
        ))}
      </aside>
      <main className="grid min-w-180 flex-1 content-start gap-7 p-6">
        <Scene title="One crew at work">
          <Bar crews={[SHOP_CREW(["Nell", "Kit", "Edda", "Vale"])]} />
        </Scene>
        <Scene title="Four crews, one at work">
          <Bar crews={[SITE, SHOP_CREW(["Kit", "Edda"]), DOCS, QA]} />
        </Scene>
        <Scene title="In Kit's own conversation">
          <Bar
            crews={[SHOP_CREW(["Nell", "Kit", "Edda", "Vale"]), SITE]}
            open={{ crewId: "shop", handle: "kit" }}
          />
        </Scene>
        <Scene title="Someone asks you">
          <Bar crews={[SHOP_CREW(["Kit", "Edda"], ["Theo"]), SITE]} />
        </Scene>
        <Scene title="Paused">
          <Bar crews={[{ ...SHOP_CREW([]), paused: true }]} state="idle" />
        </Scene>
        <Scene title="At rest">
          <Bar crews={[SITE, DOCS]} state="idle" />
        </Scene>
        <Scene title="No room, and another crew asks you">
          <div className="w-110">
            <Bar crews={[SHOP_CREW(["Nell", "Kit", "Edda", "Vale"]), SITE_ASKS]} />
          </div>
        </Scene>
      </main>
      <aside className="grid w-120 shrink-0 content-start p-6">
        <Scene title="The card it opens">
          <Popover>
            <div className="w-fit overflow-hidden rounded-card bg-popover shadow-popup ring-1 ring-border">
              <CrewsCard
                crews={crewsOf([SHOP_CREW(["Nell", "Kit", "Edda", "Vale"]), SITE, DOCS, QA])!.crews}
                mateName="Fen"
                onCrew={() => {}}
                onCrewTab={() => {}}
                onFace={() => () => {}}
                rowOf={(row) => row as never}
                runs={{
                  shop: RUN,
                  site: {
                    pieces: [],
                    now: {},
                    next: [],
                    still: null,
                    upNext: "Up next, after Shop crew",
                    runsOn: {},
                  },
                }}
              />
            </div>
          </Popover>
        </Scene>
      </aside>
    </div>
  );
}

export const crewsInPlaceScenes = { together: {} } as const;
