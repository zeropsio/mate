import { expect, it } from "vite-plus/test";

import { holdsSaid } from "@t3tools/shared/design/holds";
import type { DesignText } from "@t3tools/shared/design/model";
import { diffOps, fileNow, idsOf, type IdText, type OpStep } from "@t3tools/shared/design/ops";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const HOME = "home.html";
const PAGE = `<title>Home</title>\n<body>\n  <p>X</p>\n  <p>Y</p>\n</body>\n`;
const project: IdText = { text: PAGE, ids: idsOf(PAGE, "c0") };

/** Ana's two steps at Juno: a box after X, then its words. */
const anaSteps = (): ReadonlyArray<OpStep> => {
  const seat = "juno.ana";
  const boxed = PAGE.replace("<p>X</p>\n", "<p>X</p>\n  <p>Text</p>\n");
  const insert = {
    seat,
    clock: 110,
    file: HOME,
    ops: diffOps(project, boxed, { seat, clock: 110 }),
  };
  const after = fileNow(HOME, project, [insert]).file!;
  const words = {
    seat,
    clock: 111,
    file: HOME,
    ops: diffOps(after, boxed.replace("<p>Text</p>", "<p>ana again</p>"), { seat, clock: 111 }),
  };
  return [insert, words];
};

type Event =
  | "hear"
  | "act"
  | "undo"
  | "answer"
  | "stream"
  | "save"
  | "saved"
  | "restart"
  | "reconnect";

/**
 * Ben's canvas at Mira, played in one order of what can reach it. Mira takes each write's steps as
 * it comes, tells the state it is in (`stream`) and answers the write (`answer`) one number past,
 * as the server numbers them; `save` is Ana's steps reaching Mira with Juno's save, `saved` that
 * state told. `restart`: Mira starts again, numbering anew from her first word, the whole design,
 * and a write on its way fails. `reconnect`: her word read anew, built before she took the last
 * write, what she took since told after it. Answers the canvas whether his own box stood from his act to his undo and never after,
 * and what it shows once nothing is on its way, beside what Mira holds.
 */
async function play(order: ReadonlyArray<Event>) {
  const log: OpStep[] = [];
  let version = 0;
  let revision = 0;
  const textOf = (): DesignText => {
    const done = fileNow(HOME, project, log).file!;
    return {
      file: HOME,
      revision: `r${String(++revision)}`,
      text: done.text,
      ids: [...done.ids.values()],
      holds: holdsSaid(log),
    };
  };
  // The account's store: the file at the newest state told, an answer or a change; a whole word
  // (a snapshot) as it comes.
  let held = { text: textOf(), version: 0 };
  const take = (text: DesignText, at: number) => {
    if (at >= held.version) held = { text, version: at };
  };
  let before: { text: DesignText; version: number } | null = null;
  const stream: Array<{ text: DesignText; at: number }> = [];
  type Took = ReadonlyArray<{ seat: string; clock: number }>;
  const answers: Array<{
    text: DesignText;
    at: number;
    took: Took;
    resolve: (a: unknown) => void;
  }> = [];
  const source = (): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    files: new Map([[HOME, held.text]]),
    versions: new Map([[HOME, held.version]]),
    assets: new Map(),
    mayEdit: true,
    hands: [],
    order: { seat: "mira", clock: Math.max(109, ...log.map((step) => step.clock)) },
    write: (edits) =>
      new Promise((resolve) => {
        before = { text: textOf(), version };
        // Mira takes each step once, whenever it comes.
        const took: Array<{ seat: string; clock: number }> = [];
        for (const edit of edits)
          for (const step of edit.steps ?? []) {
            if (!log.some((one) => one.seat === step.seat && one.clock === step.clock))
              log.push({ ...step, file: edit.file });
            took.push({ seat: step.seat, clock: step.clock });
          }
        const text = textOf();
        stream.push({ text, at: ++version });
        answers.push({ text, at: ++version, took, resolve: resolve as (a: unknown) => void });
      }),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const store = createDesignSession(source());
  store.getState().sync(source());
  const settle = async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  };
  const answer = () => {
    const one = answers.shift();
    if (one === undefined) return;
    take(one.text, one.at);
    one.resolve({ kind: "written", files: [held.text], took: one.took, version: one.at });
    store.getState().sync(source());
  };
  const tell = () => {
    const one = stream.shift();
    if (one === undefined) return;
    take(one.text, one.at);
    store.getState().sync(source());
  };
  const boxShown = () => store.getState().files.get(HOME)?.text.includes("ben again") === true;
  const flickers: string[] = [];
  let ana: ReadonlyArray<OpStep> = anaSteps();
  let acted = false;
  let undone = false;
  for (const event of order) {
    if (event === "hear") store.getState().hearSteps(ana, "room-ana");
    else if (event === "act") {
      const body = [...readScreen(store.getState().files.get(HOME)!.text).nodes.values()].find(
        (node) => node.tag === "body",
      )!.id;
      // The text tool: the box and its words one change, one undo takes both.
      store.getState().changeDesign({
        screen: {
          file: HOME,
          edits: [{ kind: "insert", parent: body, index: 1, html: "<p>Text</p>" }],
        },
        typing: 7,
      });
      const box = [...readScreen(store.getState().files.get(HOME)!.text).nodes.values()].filter(
        (node) => node.tag === "p",
      )[1]!.id;
      store.getState().changeDesign({
        screen: { file: HOME, edits: [{ kind: "words", node: box, runs: ["ben again"] }] },
        typing: 7,
      });
      acted = true;
    } else if (event === "undo") {
      store.getState().undoChange();
      undone = true;
    } else if (event === "stream") tell();
    else if (event === "answer") answer();
    else if (event === "restart") {
      version = 0;
      stream.length = 0;
      for (const one of answers.splice(0))
        one.resolve({ kind: "failed", message: "Updating.", again: true });
      await settle();
      held = { text: textOf(), version: ++version };
      store.getState().sync(source());
    } else if (event === "reconnect") {
      // Her word read anew was built before she took the last write: what she took since follows it.
      if (before !== null) {
        held = before;
        stream.push({ text: textOf(), at: ++version });
      }
      store.getState().sync(source());
    } else if (event === "save") {
      log.push(...ana);
      ana = [];
      stream.push({ text: textOf(), at: ++version });
    } else if (event === "saved") {
      const one = stream.pop();
      if (one !== undefined) {
        take(one.text, one.at);
        store.getState().sync(source());
      }
    }
    await settle();
    if (acted && boxShown() === undone) flickers.push(event);
  }
  // What is still on its way comes, in order, and what failed goes again.
  for (let round = 0; round < 8 && (answers.length > 0 || stream.length > 0); round += 1) {
    while (stream.length > 0) tell();
    while (answers.length > 0) {
      answer();
      await settle();
    }
    await settle();
  }
  const shown = store.getState().files.get(HOME)?.text;
  store.getState().leave();
  return { shown, mira: textOf().text, flickers };
}

/** Every order of `rest`, a repeated event counted once, `saved` only after `save`. */
const interleave = (rest: ReadonlyArray<Event>): Array<Array<Event>> => {
  if (rest.length === 0) return [[]];
  const seen = new Set<Event>();
  return rest.flatMap((event, at) => {
    if (seen.has(event) || (event === "saved" && rest.includes("save"))) return [];
    seen.add(event);
    return interleave(rest.filter((_, i) => i !== at)).map((tail) => [event, ...tail]);
  });
};

/** The orders of Ben's act and what follows, Ana's steps heard live first or never, `once` in each place. */
const ordersWith = (once: ReadonlyArray<Event>): Array<Array<Event>> => {
  const orders: Array<Array<Event>> = [];
  for (const tail of interleave(["undo", "answer", "answer", "stream", "save", "saved"]))
    for (const hear of [[], ["hear"]] as Array<Array<Event>>)
      for (let at = 0; at <= (once.length === 0 ? 0 : tail.length); at += 1)
        orders.push([...hear, "act", ...tail.slice(0, at), ...once, ...tail.slice(at)]);
  return orders;
};

/** The orders where the canvas does not end on its Mate's page, or shows his box out of its time. */
const wrongIn = async (orders: ReadonlyArray<ReadonlyArray<Event>>) => {
  const wrong: string[] = [];
  for (const order of orders) {
    const { shown, mira, flickers } = await play(order);
    if (shown !== mira || flickers.length > 0)
      wrong.push(
        `${order.join(" ")}: ${flickers.length > 0 ? `box wrong after ${flickers.join(", ")}` : `shows ${JSON.stringify(shown)}`}`,
      );
  }
  return wrong.slice(0, 5);
};

// witness: apps/web/src/components/zerops/designs/designSession.ts |           !anew; →           true;
it(
  "CNV-WINDOWTRUE: Ben makes a box with words and takes it back while Ana's box after the same element reaches his Mate only with Juno's save, his Mate perhaps starting again on the way: in every order its answers, its words and her live steps reach his canvas, his box stands from his act to his undo and never after, and once nothing is on its way his canvas shows his Mate's page; breaks: after his Mate starts again, numbering its states from one, his window calls its words old and keeps her box hidden until it is loaded anew",
  { timeout: 60_000 },
  async () => {
    expect(await wrongIn([...ordersWith([]), ...ordersWith(["restart"])])).toEqual([]);
  },
);

// witness: apps/web/src/components/zerops/designs/designSession.ts |               !holdsStep(holds, step.seat, step.clock) && →               holdsStep(holds, step.seat, step.clock) &&
it(
  "CNV-WORDBEFORE: Ben's Mate is read anew while his box and its words are on their way, its whole word built before it took his last step: in every order his box and its words stay on his canvas from his act to his undo, and once nothing is on its way it shows his Mate's page; breaks: his words vanish from his box until his Mate's next word, and come back",
  { timeout: 60_000 },
  async () => {
    expect(await wrongIn(ordersWith(["reconnect"]))).toEqual([]);
  },
);
