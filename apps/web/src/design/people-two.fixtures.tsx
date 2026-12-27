/**
 * Two people on one design, each through their own Mate: Ada (her Mate Juno) on the left, Mira
 * (her Mate Hearth) on the right, met in the test page's room loop. Each Mate takes its canvas's
 * steps and passes them to the others late, sometimes twice and out of order; every Mate folds
 * them alike. In `typing` Mira is typing in Home's headline when Ada arrives at it; in `late`
 * steps take seconds to reach the other Mate. In `seats` Ana draws through two Mates of hers,
 * Juno and Mira, beside Ben through his: three canvases, three seats. Over each canvas its Mate's
 * link can be lost and brought back. In `rewrite` Juno's agent, its plate on the page, writes Home whole every 0.3 s.
 * In `rough` the room's link is bad: words late, some lost, a stall every three seconds. In
 * `free` the page of `rewrite`, whose things stand free, with no agent at it; in `free-late` and
 * `free-later` there, every step reaches the other Mate 1.5 s and 8 s late; in `free-back` 1.5 s,
 * and a second after each Mira's page shows the one before it again for 50 ms, as a live play's did.
 * In `bench-agent`, on the everyday acts' three boxes, Juno's agent puts a section before Box 2 and
 * takes it away every 2 s: whatever a hand holds after it is named anew under the hand.
 */

import type { DesignCanvasProps } from "~/components/zerops/designs/canvas/DesignCanvas";
import { DesignCanvas } from "~/components/zerops/designs/canvas/DesignCanvas";
import { canvasHand } from "~/components/zerops/designs/canvas/hand";
import type { DesignSessionStore } from "~/components/zerops/designs/designSession";
import type { DesignHand, DesignSource } from "~/components/zerops/designs/source";
import { Text } from "~/components/ui/text";

import { DESIGN_FILES, DESIGN_PATH, noAssets } from "./canvas.fixtures";
import { agentWritesWhole, designMates } from "@t3tools/client-runtime/data/fixtures";
import { loopRoom } from "./peopleRoom.fixtures";

export type TwoPeopleKind =
  | "both"
  | "typing"
  | "late"
  | "seats"
  | "crowd"
  | "tabs"
  | "away"
  | "notes"
  | "rewrite"
  | "rough"
  | "free"
  | "free-late"
  | "free-later"
  | "free-back"
  | "bench"
  | "bench-agent";

interface SeatAt {
  readonly name: string;
  readonly mate: string;
  readonly tint: "sky" | "rose" | "amber" | "olive";
  readonly shape: "squircle" | "gem" | "clover" | "hexagon";
  /** In the room without a canvas here. */
  readonly away?: true;
  /** Its canvas's link is lost for a while (`LOST_MS`). */
  readonly lost?: true;
}

interface Side {
  /** In the room without a canvas here. */
  readonly away: boolean;
  readonly key: string;
  readonly name: string;
  readonly mate: string;
  readonly props: DesignCanvasProps;
}

/** Who sits where: in `seats` Ana is at two Mates of hers, and Ben at his. */
const SEATS: Readonly<Record<"two" | "seats" | "crowd" | "tabs" | "away", ReadonlyArray<SeatAt>>> =
  {
    two: [
      { name: "Ada", mate: "Juno", tint: "sky", shape: "squircle" },
      { name: "Mira", mate: "Hearth", tint: "rose", shape: "gem" },
    ],
    seats: [
      { name: "Ana", mate: "Juno", tint: "sky", shape: "squircle" },
      { name: "Ana", mate: "Mira", tint: "amber", shape: "clover" },
      { name: "Ben", mate: "Hearth", tint: "rose", shape: "gem" },
    ],
    // Two canvases; the others are in the room without one: four faces beside each, "+2" past three.
    crowd: [
      { name: "Ana", mate: "Juno", tint: "sky", shape: "squircle" },
      { name: "Ben", mate: "Hearth", tint: "rose", shape: "gem" },
      { name: "Mira", mate: "Fernwood", tint: "olive", shape: "hexagon", away: true },
      { name: "Mira", mate: "Hearth", tint: "rose", shape: "gem", away: true },
      { name: "Ben", mate: "Juno", tint: "sky", shape: "squircle", away: true },
    ],
    // Ana with the design open twice at Juno: two canvases, two seats; the right one loses its link.
    tabs: [
      { name: "Ana", mate: "Juno", tint: "sky", shape: "squircle" },
      { name: "Ana", mate: "Juno", tint: "sky", shape: "squircle", lost: true },
    ],
    away: [
      { name: "Ada", mate: "Juno", tint: "sky", shape: "squircle", lost: true },
      { name: "Mira", mate: "Hearth", tint: "rose", shape: "gem" },
    ],
  };

/** When, in `notes`, Mira's Mate tells her of a change of hers lost and of an undo not taken. */
const NOTES_MS = [2500, 9000] as const;

/** How late a step reaches the other Mates, in ms (in `late`, slow), and how often it comes twice. */
const LATE_MS = { usual: [120, 900], slow: [2500, 4000] } as const;
/** In `free-late` and `free-later` every step reaches the other Mate this late, as a live play's did. */
const FREE_LATE_MS = { "free-late": 1500, "free-later": 8000 } as const;
const TWICE = 0.3;

/** A repeatable chance, so every run of the page goes the same way. */
function chances(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

/**
 * In `rewrite`: one page whose things all stand free, as an agent's first page does, which Juno's
 * agent writes whole every `REWRITE_MS`, a box of its own more each time and the oldest gone.
 */
const FREE_HOME = `<!doctype html>
<title>Home</title>
<meta name="viewport" content="width=1440" />
<body class="relative min-h-[900px] bg-white text-neutral-900">
  <p class="absolute left-[144px] top-[60px] text-5xl">Fresh rye, every morning</p>
</body>
`;
const REWRITE_MS = 300;
/** Juno's agent at work on Home: its plate stands on the page, where it writes. */
const AGENT_AT_WORK: DesignHand = {
  id: "juno-agent",
  name: "Juno",
  face: "sky",
  screen: "home.html",
  looking: false,
  words: null,
  by: "mate",
  of: null,
  copy: false,
  writing: false,
  waiting: false,
  conversation: "juno",
  alone: null,
};
const REWRITE_FROM_MS = 3000;
const agentLine = (n: number) =>
  `  <div class="absolute left-[1100px] top-[${String(40 + (n % 8) * 40)}px] h-[30px] w-[60px] bg-neutral-300" data-name="Agent ${String(n)}"></div>\n`;
/** In `bench`: the everyday acts' page, three grey boxes standing free on Home, as the test design. */
const BENCH_HOME = `<!doctype html>
<title>Home</title>
<meta name="viewport" content="width=1440" />
<body class="relative h-[900px] bg-white">
${[122, 504, 886].map((left, at) => `  <div class="absolute left-[${String(left)}px] top-[345px] h-[270px] w-[316px] bg-neutral-300" data-name="Box ${String(at + 1)}"></div>\n`).join("")}</body>
`;
/** Box 2's start in `BENCH_HOME`, and what Juno's agent puts before it in `bench-agent`. */
const BOX_TWO = `  <div class="absolute left-[504px]`;
const BENCH_SECTION = `  <section class="absolute left-[40px] top-[700px] h-[60px] w-[300px] bg-neutral-400" data-name="Section">Agent</section>\n`;
const BENCH_AGENT_MS = 2000;
/** `bench&row=1`: a box that lays its things out in a row, below the three, for a drop into it. */
const BENCH_ROW = `  <div class="absolute left-[122px] top-[660px] flex gap-6 p-6 h-[200px] w-[760px] bg-neutral-100" data-name="Row">
    <div class="h-[150px] w-[180px] bg-neutral-300" data-name="Item 1"></div>
    <div class="h-[150px] w-[180px] bg-neutral-300" data-name="Item 2"></div>
  </div>
`;
const pageFiles = (home: string): Record<string, string> => ({
  ...Object.fromEntries(
    Object.entries(DESIGN_FILES).filter(([file]) => file.includes("/") || !file.endsWith(".html")),
  ),
  "design.json": `${JSON.stringify({ name: "Free", places: { "home.html": { x: 0, y: 0 } } }, null, 2)}\n`,
  "home.html": home,
});
const rewriteFiles = () => pageFiles(FREE_HOME);

/** When a canvas's link is lost and back, in ms from the page's load: long enough to draw. */
const LOST_MS = [4000, 40_000] as const;

/**
 * Each seat at its own Mate, which speaks steps (`designMates`). In `tabs` Ana has the design open
 * twice at Juno, one seat each; the right canvas's link is lost for a while, as in `away` Ada's.
 */
export function twoPeople(kind: TwoPeopleKind): { readonly sides: ReadonlyArray<Side> } {
  // `?steps=0`: the room carries no steps (an HQ without them): the others wait for their Mates.
  // `?lose=2,5`: the room loses those words of steps (the 2nd and the 5th said). `?rough=1`: a bad
  // link on any state. `?seed=<n>`: the Mates' lateness and the bad link drawn from n.
  const search = new URLSearchParams(globalThis.location?.search ?? "");
  const seed = Number(search.get("seed") ?? "") || 0;
  const room = loopRoom(
    kind === "rough" || search.get("rough") === "1",
    search.get("steps") !== "0",
    new Set((search.get("lose") ?? "").split(",").filter(Boolean).map(Number)),
    11 + seed,
  );
  const chance = chances(7 + seed);
  const seats: ReadonlyArray<SeatAt> =
    kind === "seats"
      ? SEATS.seats
      : kind === "crowd"
        ? SEATS.crowd
        : kind === "tabs"
          ? SEATS.tabs
          : kind === "away"
            ? SEATS.away
            : SEATS.two;
  // `?late=<ms>`: every change that late at the other Mate, on any state (the everyday acts' too).
  const late = Number(new URLSearchParams(globalThis.location?.search ?? "").get("late"));
  const writes = Number(new URLSearchParams(globalThis.location?.search ?? "").get("writes"));
  // `?lateMax=<ms>` / `?writesMax=<ms>`: each step reaches the other Mate, and each write is answered,
  // anywhere from at once to that late (from the seed).
  const lateMax = Number(search.get("lateMax")) || 0;
  const writesMax = Number(search.get("writesMax")) || 0;
  // `?savesMax=<ms>`: each Mate saves its own steps anywhere from at once to that late; another's
  // step not saved within 45 s is let go at a Mate, as every Mate does, and comes with the save.
  const savesMax = Number(search.get("savesMax")) || 0;
  const lateMs = () => {
    if (lateMax > 0) return chance() * lateMax;
    if (late > 0) return late;
    if (kind === "free-late" || kind === "free-later") return FREE_LATE_MS[kind];
    if (kind === "free-back") return 1500;
    const [least, most] = kind === "late" ? LATE_MS.slow : LATE_MS.usual;
    return least + chance() * (most - least);
  };
  const mates = designMates(
    kind === "bench" || kind === "bench-agent"
      ? pageFiles(
          new URLSearchParams(globalThis.location?.search ?? "").get("row") === "1"
            ? BENCH_HOME.replace("</body>", `${BENCH_ROW}</body>`)
            : BENCH_HOME,
        )
      : kind === "rewrite" || kind.startsWith("free")
        ? rewriteFiles()
        : DESIGN_FILES,
    seats.map(({ mate }) => mate.toLowerCase()),
    {
      later: (then, ms) => setTimeout(then, ms),
      lateMs,
      twice: () => chance() < TWICE,
      // `?writes=<ms>`: each Mate answers its canvas's writes that late (a busy or a gone Mate).
      ...(writesMax > 0
        ? { answerMs: () => chance() * writesMax }
        : writes > 0
          ? { answerMs: writes }
          : {}),
      // `?mute=hearth`: that Mate never answers its canvas (its link cut): what it draws reaches
      // the others over the room only.
      silent: new Set((search.get("mute") ?? "").split(",").filter(Boolean)),
      withinMs: 45_000,
      // `?unsaved=hearth`: that Mate never saves its own steps; the others let them go after 45 s.
      unsaved: new Set((search.get("unsaved") ?? "").split(",").filter(Boolean)),
      ...(savesMax > 0 ? { savesMs: () => chance() * savesMax } : {}),
      // `?gather=1`: what reaches a Mate meanwhile comes to it together (a change and its undo).
      gathers: new URLSearchParams(globalThis.location?.search ?? "").get("gather") === "1",
    },
  );
  // The plays read what each Mate holds, by state, to judge that canvases and Mates agree at rest.
  const shown = globalThis as { designMates?: Record<string, typeof mates> };
  shown.designMates = { ...shown.designMates, [kind]: mates };
  const sides = seats.map(({ name, mate, tint, shape, away, lost }, at) => ({
    away: away === true,
    key: `${name}-${mate}-${String(at)}`,
    name,
    mate: mates.get(mate.toLowerCase())!,
    mateName: mate,
    /** Its link to its Mate is lost now. */
    lost: false,
    losesLink: lost === true,
    session: null as DesignSessionStore | null,
    room: room.join({
      personId: name.toLowerCase(),
      called: name,
      picture: null,
      mate: { id: mate.toLowerCase(), name: mate, tint, shape },
    }),
  }));
  // In `notes` Mira's Mate tells her what became of two changes of hers, as a Mate tells it: Ada
  // deleted the heading she had recoloured, and an undo of hers was not taken, Ada having changed
  // the line since.
  let told: NonNullable<DesignSource["clashes"]> | null = null;
  const sourceOf = (index: number): DesignSource => {
    const side = sides[index]!;
    return {
      path: DESIGN_PATH,
      state: side.lost ? "away" : "live",
      files: side.mate.files(),
      assets: noAssets,
      mayEdit: true,
      write: (edits) =>
        side.lost
          ? Promise.resolve({ kind: "failed", message: "The Mate is not reachable.", again: true })
          : side.mate.write(edits),
      order: { seat: side.mate.seat, clock: side.mate.clock() },
      putAsset: async (file) => `assets/${file.name}`,
      hands: kind === "rewrite" ? [AGENT_AT_WORK] : [],
      clashes: index === 1 ? told : null,
    };
  };
  // In `rewrite` the agent starts once a canvas shows the design: never behind another state.
  let agentStarts = () => {};
  if (kind === "rewrite") {
    const juno = mates.get("juno")!;
    let n = 0;
    const write = () => {
      n += 1;
      const line = agentLine(n);
      agentWritesWhole(juno, "home.html", (text) =>
        text.replace(agentLine(n - 3), "").replace("</body>", `${line}</body>`),
      );
      setTimeout(write, REWRITE_MS);
    };
    agentStarts = () => {
      agentStarts = () => {};
      setTimeout(write, REWRITE_FROM_MS);
    };
  }
  // In `bench-agent` Juno's agent puts a section before Box 2 and takes it away again, every
  // BENCH_AGENT_MS: everything after it is named anew under whoever holds something there.
  if (kind === "bench-agent") {
    const juno = mates.get("juno")!;
    let shown = false;
    const write = () => {
      shown = !shown;
      agentWritesWhole(juno, "home.html", (text) =>
        shown
          ? text.replace(BOX_TWO, `${BENCH_SECTION}${BOX_TWO}`)
          : text.replace(BENCH_SECTION, ""),
      );
      setTimeout(write, BENCH_AGENT_MS);
    };
    agentStarts = () => {
      agentStarts = () => {};
      setTimeout(write, REWRITE_FROM_MS);
    };
  }
  if (kind === "notes") {
    const ada = { kind: "person", id: "ada", name: "Ada" } as const;
    const mira = { kind: "person", id: "mira", name: "Mira" } as const;
    const tell =
      (seq: number, clash: NonNullable<DesignSource["clashes"]>["list"][number]) => () => {
        told = { seq, list: [clash], asides: [] };
        sides[1]!.session?.getState().sync(sourceOf(1));
      };
    const about = { file: "home.html", of: "look", tag: "h2", who: [ada], lost: [mira] } as const;
    setTimeout(tell(1, { ...about, label: "Bestsellers", kind: "gone" }), NOTES_MS[0]);
    setTimeout(tell(2, { ...about, label: "Bestsellers", kind: "since" }), NOTES_MS[1]);
  }
  if (kind === "free-back") {
    const mira = sides[1]!;
    let before = mira.mate.files();
    mira.mate.listen(() => {
      const was = before;
      before = mira.mate.files();
      setTimeout(() => {
        mira.session?.getState().sync({ ...sourceOf(1), files: was });
        setTimeout(() => mira.session?.getState().sync(sourceOf(1)), 50);
      }, 1000);
    });
  }
  sides.forEach((side, index) => {
    // A lost link hears nothing; back, it reads what its Mate shows now.
    side.mate.listen(() => {
      if (!side.lost) side.session?.getState().sync(sourceOf(index));
    });
    if (!side.losesLink) return;
    const link = (lost: boolean) => () => {
      side.lost = lost;
      side.session?.getState().sync(sourceOf(index));
    };
    setTimeout(link(true), LOST_MS[0]);
    setTimeout(link(false), LOST_MS[1]);
  });
  return {
    sides: sides.map((side, index) => ({
      away: side.away,
      key: side.key,
      name: side.name,
      mate: side.mateName,
      props: {
        source: sourceOf(index),
        mate: side.mateName,
        person: side.name,
        personId: side.name.toLowerCase(),
        room: side.room,
        onSession: (store) => {
          if (side.session === store) return;
          side.session = store;
          agentStarts();
          // Mira is in Home's headline, typing, when Ada comes to it.
          if (kind === "typing" && index === 1) {
            const unsubscribe = store.subscribe((state) => {
              if (!state.screens.every((s) => state.heights.has(s))) return;
              unsubscribe();
              setTimeout(() => {
                const heading = [...(state.tree("home.html")?.nodes.values() ?? [])].find(
                  (node) => node.tag === "h1",
                );
                if (!heading) return;
                store
                  .getState()
                  .select({ kind: "nodes", screen: "home.html", nodes: [heading.id] });
                store.getState().fitSelection();
                store.getState().setEditingText({ screen: "home.html", node: heading.id });
              }, 400);
            });
          }
        },
      },
    })),
  };
}

/** The two canvases side by side, each under its person's name. */
export function TwoPeople({ sides: all }: { readonly sides: ReadonlyArray<Side> }) {
  const sides = all.filter((side) => !side.away);
  return (
    <div
      className="grid size-full gap-px bg-border"
      style={{ gridTemplateColumns: `repeat(${sides.length}, minmax(0, 1fr))` }}
    >
      {sides.map((side) => (
        <div className="flex min-h-0 min-w-0 flex-col bg-background" key={side.key}>
          <div className="px-3 py-2">
            <Text variant="meta">
              {side.name}, through {side.mate}
            </Text>
          </div>
          <div className="flex min-h-0 flex-1">
            <DesignCanvas {...side.props} hand={canvasHand} />
          </div>
        </div>
      ))}
    </div>
  );
}
