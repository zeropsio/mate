import { expect, it } from "vite-plus/test";

import { designMates, type DesignMate } from "@t3tools/client-runtime/data/fixtures";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession, type DesignSessionStore, type FramePort } from "../designSession";
import type { DesignSource } from "../source";
import { actById, nudge, runAct, setOpacity } from "./canvasActs";

const HOME = "home.html";
const PAGE = `<title>Home</title>\n<body class="relative">\n  <h1>Hello</h1>\n  <div class="absolute top-[24px] left-[59px] size-10"></div>\n</body>\n`;

/** What the Mates do next, run when the case says: an answer, a step heard elsewhere. */
function clock() {
  const tasks: Array<() => void> = [];
  const turns = async () => {
    for (let turn = 0; turn < 40; turn += 1) await Promise.resolve();
  };
  return {
    later: (then: () => void) => void tasks.push(then),
    /** Runs the oldest waiting task, or the one at `at` among them. */
    one: async (at = 0) => {
      tasks.splice(at, 1)[0]?.();
      await turns();
    },
    waiting: () => tasks.length,
    settle: async () => {
      await turns();
      while (tasks.length > 0) {
        tasks.shift()!();
        await turns();
      }
    },
  };
}

/**
 * One canvas at `mate`, its page's frame a picture of the page as it loaded: a frame that has not
 * drawn the newest presses yet, as a live frame may lag its canvas. While `held` says so its Mate
 * tells what others save but takes nothing of hers. Not `free`: what it measures stands in the flow.
 * `late`: when the frame answers what it is asked, busy drawing others' changes; at once unless.
 */
function canvas(
  mate: DesignMate,
  held = () => false,
  free = true,
  late = (answer: () => void) => answer(),
) {
  // Her Mate away, as while it updates: it answers that it took nothing.
  const away = { kind: "failed", message: "Updating." } as const;
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    mayEdit: true,
    hands: [],
    files: mate.files(),
    assets: new Map(),
    order: { seat: mate.seat, clock: mate.clock() },
    write: (edits) => (held() ? Promise.resolve(away) : mate.write(edits)),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  const again = () => store.getState().sync(source());
  again();
  mate.listen(again);
  const frame: FramePort = {
    post: () => {},
    hit: () => Promise.resolve([]),
    looks: (nodes) =>
      new Promise((resolve) =>
        late(() =>
          resolve(
            nodes.map((node) => ({
              node,
              box: { x: 59, y: 24, width: 40, height: 40 },
              parentLayout: "flow" as const,
              position: free ? "absolute" : "static",
              style: free ? { left: "59px", top: "24px" } : { left: "auto", top: "auto" },
              declared: free ? { left: "59px", top: "24px" } : {},
              ground: null,
              parent: {
                box: { x: 0, y: 0, width: 1440, height: 800 },
                display: "block",
                flexDirection: "row",
                alignItems: "normal",
                position: "relative",
                filter: "none",
              },
            })),
          ),
        ),
      ),
    page: () => Promise.resolve(null),
    focus: () => {},
    typing: () => () => {},
    drawn: () => null,
    still: () => Promise.resolve(null),
  };
  store.getState().registerFrame(HOME, frame);
  store.getState().setHeight(HOME, 800);
  return Object.assign(store, { again });
}

const textOf = (store: DesignSessionStore) => store.getState().files.get(HOME)?.text ?? "";
const nodeOf = (store: DesignSessionStore, tag: string) =>
  [...readScreen(textOf(store)).nodes.values()].find((node) => node.tag === tag)!.id;
/**
 * Where the box stands on a page, as its classes write it; null on a side two classes set (two
 * moves met in its class list), where the page's style sheet decides.
 */
const placeOf = (text: string) => {
  const classes = /<div class="([^"]*)"/u.exec(text)?.[1] ?? "";
  const length = (side: string) => {
    const tokens = classes.split(" ").filter((each) => each.startsWith(`${side}-`));
    const token = tokens.length === 1 ? tokens[0]! : null;
    if (token === null) return null;
    const free = /\[(-?\d+)px\]/u.exec(token)?.[1];
    return free === undefined ? Number(token.slice(side.length + 1)) * 4 : Number(free);
  };
  return { x: length("left"), y: length("top") };
};
const holdBox = (store: DesignSessionStore) =>
  store.getState().select({ kind: "nodes", screen: HOME, nodes: [nodeOf(store, "div")] });
const words = (store: DesignSessionStore, said: string) =>
  store.getState().changeDesign({
    screen: { file: HOME, edits: [{ kind: "words", node: nodeOf(store, "h1"), runs: [said] }] },
  });

// witness: apps/web/src/components/zerops/designs/canvas/canvasActs.ts |     const x = dx === 0 ? 0 : length("left"); →     const x = dx === 0 ? 0 : length("right");
it("CNV-HELDARROW: Ana holds → twelve times on a box at 59 px while her Mate's agent rewrites the heading between her presses: every save of the box goes on from the last, and it ends at 71 px; breaks: the press after the agent's write goes on from where the hold began, the box jumps back and presses are lost", async () => {
  const time = clock();
  const mates = designMates({ [HOME]: PAGE }, ["juno"], {
    later: time.later,
    lateMs: () => 1,
    twice: () => false,
  });
  const juno = mates.get("juno")!;
  const saved: Array<number | null> = [];
  juno.listen(() => {
    const x = placeOf(juno.files().get(HOME)?.text ?? "").x;
    if (x !== saved.at(-1)) saved.push(x);
  });
  const ana = canvas(juno);
  const agent = canvas(juno);
  holdBox(ana);
  for (let press = 1; press <= 12; press += 1) {
    await nudge(ana, 1, 0, "hold:1");
    // Her first presses are answered, then the agent writes, then the next press comes.
    if (press === 4) {
      await time.settle();
      words(agent, "Hello there");
      await time.settle();
    }
  }
  await time.settle();
  expect(placeOf(textOf(ana)).x).toBe(71);
  expect(saved).toEqual(saved.toSorted((a, b) => (a ?? 0) - (b ?? 0)));
  expect(saved.at(-1)).toBe(71);
  expect(textOf(ana)).toContain("Hello there");
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |     passed || →     false ||
it("CNV-HELDARROWORDER: Ana holds → on a box while her Mate takes nothing yet, Ben moves the box after seeing her agent's writes, and her next press, after his move reached her, stands at every Mate once hers takes it; breaks: the press joins her step from before his move, his move stands over it at every Mate and her box jumps back to where he put it", async () => {
  let held = true;
  const time = clock();
  const mates = designMates({ [HOME]: PAGE }, ["juno", "mira"], {
    later: time.later,
    lateMs: () => 1,
    twice: () => false,
  });
  const ana = canvas(mates.get("juno")!, () => held);
  const agent = canvas(mates.get("juno")!);
  const ben = canvas(mates.get("mira")!);
  holdBox(ana);
  await nudge(ana, 1, 0, "hold:1");
  await nudge(ana, 1, 0, "hold:1");
  for (const said of ["Hello 1", "Hello 2", "Hello 3"]) {
    words(agent, said);
    await time.settle();
  }
  ben.getState().changeDesign({
    screen: {
      file: HOME,
      edits: [{ kind: "style", nodes: [nodeOf(ben, "div")], set: { left: "300px" } }],
    },
  });
  await time.settle();
  expect(textOf(ana)).toContain("Hello 3");
  await nudge(ana, 1, 0, "hold:1");
  expect(placeOf(textOf(ana)).x).toBe(62);
  held = false;
  ana.again();
  await time.settle();
  for (const store of [ana, ben, agent]) expect(placeOf(textOf(store)).x).toBe(62);
});

/** The same random turns every run: a seed, not the wall clock. */
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// witness: apps/web/src/components/zerops/designs/canvas/canvasActs.ts |     const y = dy === 0 ? 0 : length("top"); →     const y = dy === 0 ? 0 : length("bottom");
it("CNV-HELDARROWANY: Ana holds an arrow, with ⇧ or without, on a box while anything arrives between her presses (her agent's write elsewhere, her saves' answers, Ben's words, Ben moving the same box): every press moves the box one step on from where her canvas showed it, and once all is heard every canvas shows the box where her presses and his moves put it; breaks: a press after a write goes on from an older place, and presses are lost", async () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const dice = random(seed);
    const time = clock();
    const mates = designMates({ [HOME]: PAGE }, ["juno", "mira"], {
      later: time.later,
      lateMs: () => 1,
      twice: () => dice() < 0.2,
    });
    const ana = canvas(mates.get("juno")!);
    const agent = canvas(mates.get("juno")!);
    const ben = canvas(mates.get("mira")!);
    holdBox(ana);
    const across = dice() < 0.5;
    const by = dice() < 0.3 ? 10 : 1;
    let benMoved = false;
    for (let press = 0; press < 12; press += 1) {
      const turns = Math.floor(dice() * 4);
      for (let turn = 0; turn < turns; turn += 1) {
        const what = dice();
        if (what < 0.15) words(agent, `Hello ${String(press)}`);
        else if (what < 0.25) words(ben, `Hi ${String(press)}`);
        else if (what < 0.3) {
          // Ben moves the box the way she holds it.
          benMoved = true;
          ben.getState().changeDesign({
            screen: {
              file: HOME,
              edits: [
                {
                  kind: "style",
                  nodes: [nodeOf(ben, "div")],
                  set: across ? { left: "300px" } : { top: "300px" },
                },
              ],
            },
          });
        } else if (time.waiting() > 0) await time.one(Math.floor(dice() * time.waiting()));
      }
      const was = placeOf(textOf(ana));
      await nudge(ana, across ? by : 0, across ? 0 : by, "hold:1");
      const now = placeOf(textOf(ana));
      if (was.x !== null && was.y !== null)
        expect(now, `seed ${String(seed)}, press ${String(press)}`).toEqual(
          across ? { x: was.x + by, y: was.y } : { x: was.x, y: was.y + by },
        );
    }
    await time.settle();
    expect(textOf(ana), `seed ${String(seed)}`).toBe(textOf(ben));
    expect(textOf(agent), `seed ${String(seed)}`).toBe(textOf(ana));
    if (!benMoved)
      expect(placeOf(textOf(ana)), `seed ${String(seed)}`).toEqual(
        across ? { x: 59 + 12 * by, y: 24 } : { x: 59, y: 24 + 12 * by },
      );
  }
});

// witness: apps/web/src/components/zerops/designs/canvas/canvasActs.ts |   if (layout === "flow" && tree && parent != null && holdsWords(tree, parent)) return; →   if (layout === "row" && tree && parent != null && holdsWords(tree, parent)) return;
it("CNV-FLOWARROW: An arrow on a bold word inside a line of words moves nothing and writes no place, any way it points; on a heading in the flow it moves the heading one place on among its neighbours; breaks: the word is carried past another mark of its line and its words stand in another order", async () => {
  const LINE = `<title>Home</title>\n<body>\n  <h1>Hello</h1>\n  <p>Fresh <i>rye</i> and <b>more</b> bread</p>\n</body>\n`;
  const time = clock();
  const juno = designMates({ [HOME]: LINE }, ["juno"], {
    later: time.later,
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  const ana = canvas(juno, () => false, false);
  ana.getState().select({ kind: "nodes", screen: HOME, nodes: [nodeOf(ana, "b")] });
  const arrows = [
    [0, -1],
    [-1, 0],
    [1, 0],
    [0, 1],
    [0, -10],
  ] as const;
  for (const [hold, [dx, dy]] of arrows.entries()) {
    await nudge(ana, dx, dy, `hold:${String(hold)}`);
    await time.settle();
    expect(textOf(ana)).toBe(LINE);
  }
  ana.getState().select({ kind: "nodes", screen: HOME, nodes: [nodeOf(ana, "h1")] });
  await nudge(ana, 0, 1, "hold:5");
  await time.settle();
  expect(textOf(ana).indexOf("<h1>")).toBeGreaterThan(textOf(ana).indexOf("<p>"));
  expect(juno.files().get(HOME)?.text).toBe(textOf(ana));
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |         if (turn === null) { →         if (true) {
it("CNV-INORDER: Ana presses ⌘D on a box and ⌫ at once, while the page is busy and answers late: the copy is made and then deleted, her box stands; breaks: ⌫ deletes her box before the copy is made, and both are gone", async () => {
  const time = clock();
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: time.later,
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  const ana = canvas(juno, () => false, true, time.later);
  holdBox(ana);
  runAct(ana, actById("duplicate")!, {});
  runAct(ana, actById("delete")!, {});
  await time.settle();
  expect(textOf(ana)).toBe(PAGE);
});

/** A press of Ana's: an act, an arrow or a digit, as her keys give them. */
const press = (store: DesignSessionStore, roll: number, at: number) => {
  const acts = ["duplicate", "delete", "undo", "redo", "select-all"] as const;
  if (roll < 0.2) store.getState().inTurn(() => nudge(store, 10, 0, `hold:${String(at)}`));
  else if (roll < 0.3)
    store
      .getState()
      .inTurn(() =>
        store.getState().selection.kind === "nodes" ? setOpacity(store, 5) : undefined,
      );
  else runAct(store, actById(acts[Math.floor((roll - 0.3) / 0.14)] ?? "undo")!, {});
};

// witness: apps/web/src/components/zerops/designs/canvas/canvasActs.ts |   store.getState().inTurn(() => (act.can(store.getState()) ? act.run(store, host) : undefined)); →   const can = act.can(store.getState()); store.getState().inTurn(() => (can ? act.run(store, host) : undefined));
it("CNV-INORDERANY: Any quick presses of Ana's (copies, deletions, arrows, a see-through digit, undo, redo, choosing all) leave the page as the same presses do one by one, however late the page answers between them; breaks: a press lands on what was chosen before the act in front of it was done", async () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const rolls = Array.from({ length: 10 }, random(seed));
    const pages: string[] = [];
    for (const busy of [false, true]) {
      const dice = random(seed + 1000);
      const time = clock();
      const juno = designMates({ [HOME]: PAGE }, ["juno"], {
        later: time.later,
        lateMs: () => 1,
        twice: () => false,
      }).get("juno")!;
      const ana = busy ? canvas(juno, () => false, true, time.later) : canvas(juno);
      holdBox(ana);
      for (const [at, roll] of rolls.entries()) {
        press(ana, roll, at);
        // One by one: each done before the next; busy: the page answers whenever it does.
        if (!busy) await time.settle();
        else if (dice() < 0.3 && time.waiting() > 0)
          await time.one(Math.floor(dice() * time.waiting()));
      }
      await time.settle();
      pages.push(textOf(ana));
    }
    expect(pages[1], `seed ${String(seed)}`).toBe(pages[0]);
  }
});

// witness: apps/web/src/components/zerops/designs/canvas/canvasActs.ts |       hold, →       `${hold}:${nodes.nodes.join()}`,
it("CNV-HELDARROWONE: An arrow held on a box is one act from its press to its release, whatever lands between its presses (her agent puts a heading in before the box, which moves every element's place, and recolours the box): one ⌘Z puts the box back where the hold began, the agent's colour standing, one ⇧⌘Z where the hold ended; breaks: the hold is two acts and one ⌘Z leaves the box part of the way", async () => {
  const time = clock();
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: time.later,
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  const ana = canvas(juno);
  const agent = canvas(juno);
  holdBox(ana);
  for (let press = 1; press <= 6; press += 1) {
    await nudge(ana, 10, 0, "hold:1");
    if (press === 3) {
      agent.getState().changeDesign({
        screen: {
          file: HOME,
          edits: [
            {
              kind: "insert",
              parent: readScreen(textOf(agent)).body,
              index: 0,
              html: "<h2>New</h2>",
            },
          ],
        },
      });
      await time.settle();
      agent.getState().changeDesign({
        screen: {
          file: HOME,
          edits: [
            {
              kind: "style",
              nodes: [nodeOf(agent, "div")],
              set: { "background-color": "#e11d48" },
            },
          ],
        },
      });
      await time.settle();
    }
  }
  await time.settle();
  expect(placeOf(textOf(ana)).x).toBe(119);
  ana.getState().undoChange();
  await time.settle();
  expect(placeOf(textOf(ana)).x).toBe(59);
  expect(textOf(ana)).toContain("e11d48");
  ana.getState().redoChange();
  await time.settle();
  expect(placeOf(textOf(ana)).x).toBe(119);
});

// witness: apps/web/src/components/zerops/designs/canvas/canvasActs.ts |   if (act.now === true) { →   if (false) {
it("CNV-TOOLATONCE: R pressed while Ana's copy still waits on a busy page picks the Rectangle at once, for the stroke she starts next, and the copy is made all the same; breaks: her next stroke starts under Move, draws nothing, and the arrows after it move the page", async () => {
  const time = clock();
  const juno = designMates({ [HOME]: PAGE }, ["juno"], {
    later: time.later,
    lateMs: () => 1,
    twice: () => false,
  }).get("juno")!;
  const ana = canvas(juno, () => false, true, time.later);
  holdBox(ana);
  runAct(ana, actById("duplicate")!, {});
  runAct(ana, actById("tool-rectangle")!, {});
  expect(ana.getState().tool).toBe("rectangle");
  await time.settle();
  expect(textOf(ana).match(/<div /gu)).toHaveLength(2);
  expect(ana.getState().tool).toBe("rectangle");
});

// witness: apps/web/src/components/zerops/designs/canvas/canvasActs.ts |   const theme = known?.hold === hold ? known.theme : now; →   const theme = now;
it("CNV-HELDARROWTHEME: Ana holds ⇧→ five times on a box at left-113 (452 px on a 4 px spacing) while Ben sets the theme's spacing to 5 px after her first press: her hold reads and writes the one theme it began on, and the box ends 50 px on, at 502 px by that theme; breaks: each press reads the last one's place through the new spacing and the box ends more than 100 px off", async () => {
  const theme = `@import "tailwindcss";\n@theme {\n  --spacing: 4px;\n}\n`;
  const page = PAGE.replace(
    "absolute top-[24px] left-[59px] size-10",
    "absolute top-10 left-113 size-10",
  );
  const time = clock();
  const mates = designMates({ [HOME]: page, "theme.css": theme }, ["juno", "mira"], {
    later: time.later,
    lateMs: () => 1,
    twice: () => false,
  });
  const ana = canvas(mates.get("juno")!);
  const ben = canvas(mates.get("mira")!);
  holdBox(ana);
  for (let press = 1; press <= 5; press += 1) {
    await nudge(ana, 10, 0, "hold:1");
    if (press === 1) {
      await time.settle();
      ben.getState().changeDesign({
        files: [
          {
            file: "theme.css",
            apply: (now) => now?.replace("--spacing: 4px", "--spacing: 5px"),
            refused: "The theme changed meanwhile.",
          },
        ],
      });
      await time.settle();
    }
  }
  await time.settle();
  const box = /<div class="([^"]*)"/u.exec(textOf(ana))?.[1] ?? "";
  expect(box.split(" ").filter((each) => each.startsWith("left-"))).toEqual(["left-125.5"]);
});
